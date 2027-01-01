import { HttpResponse, http } from "msw"
import { describe, expect, it, vi } from "vitest"

import { documentosConsultados } from "@/lib/documentos/avisos-do-rascunho"
import { documentoApi, secaoApi } from "@/lib/teste/fixtures-api"
import { urlDaApi } from "@/lib/teste/handlers"
import { servidor } from "@/lib/teste/servidor-msw"

/**
 * O mapeamento entre o contrato e o vocabulário da interface.
 *
 * As **regras** — o que trava a geração, o que vira parágrafo de dispensa —
 * moram no servidor desde o Bloco 9. O que se testa aqui é a tradução: usar
 * `sectionCode` e `required` nas telas espalharia inglês pela interface e
 * amarraria os componentes ao formato do contrato.
 */
async function carregarClienteLimpo() {
  vi.resetModules()
  return import("@/lib/api/authoring-client")
}

const PROCESSO = documentoApi.processId

describe("abrir documento", () => {
  it("traduz o vocabulário do contrato para o da interface", async () => {
    const { abrirDocumento } = await carregarClienteLimpo()

    const documento = await abrirDocumento(PROCESSO, "ETP")

    expect(documento.tipo).toBe("ETP")
    expect(documento.secoes[0]?.id).toBe("1")
    expect(documento.secoes[0]?.obrigatoria).toBe(true)
    expect(documento.secoes[0]?.fundamentoLegal).toContain("Art. 18")
  })

  /*
    O que a próxima versão imprime antes da primeira seção (ADR-059 do
    back-end): a tela mostra na prévia, e diz quando o objeto que vai ao papel
    é a descrição do processo, e não o Objeto da Demanda.
  */
  it("traduz a abertura do documento, e diz quando o objeto vem da descrição", async () => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/documents/:tipo`, () =>
        HttpResponse.json({
          ...documentoApi,
          opening: {
            title: "ESTUDO TÉCNICO PRELIMINAR",
            introduction: "O presente documento caracteriza a primeira etapa.",
            processNumber: "PROC-2026-000006",
            objectText: "Aquisição de materiais de expediente",
            objectSource: "OBJECT_DESCRIPTION",
          },
        }),
      ),
    )
    const { abrirDocumento } = await carregarClienteLimpo()

    expect((await abrirDocumento(PROCESSO, "ETP")).abertura).toEqual({
      titulo: "ESTUDO TÉCNICO PRELIMINAR",
      introducao: "O presente documento caracteriza a primeira etapa.",
      processo: "PROC-2026-000006",
      objeto: "Aquisição de materiais de expediente",
      objetoDaDescricao: true,
    })
  })

  it("nas minutas da AGU a abertura é só o título; sem ela, nada", async () => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/documents/:tipo`, () =>
        HttpResponse.json({
          ...documentoApi,
          documentType: "EDITAL",
          opening: {
            title: "EDITAL DE LICITAÇÃO",
            introduction: null,
            processNumber: null,
            objectText: null,
            objectSource: "DEMAND_OBJECT",
          },
        }),
      ),
    )
    const { abrirDocumento } = await carregarClienteLimpo()

    expect((await abrirDocumento(PROCESSO, "Edital")).abertura).toEqual({
      titulo: "EDITAL DE LICITAÇÃO",
      objetoDaDescricao: false,
    })

    // Servidor anterior à abertura: o campo não existe, e a prévia segue como era.
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/documents/:tipo`, () => HttpResponse.json(documentoApi)),
    )
    expect((await abrirDocumento(PROCESSO, "ETP")).abertura).toBeUndefined()
  })

  it("o status da seção vem do que o servidor considera resolvido", async () => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/documents/:tipo`, () =>
        HttpResponse.json({
          ...documentoApi,
          sections: [secaoApi("1", 1, true, "Necessidade descrita."), secaoApi("2", 2, false)],
        }),
      ),
    )
    const { abrirDocumento } = await carregarClienteLimpo()

    const documento = await abrirDocumento(PROCESSO, "ETP")

    // Quem decide o que está resolvido é o servidor; a interface só traduz para
    // o vocabulário que as telas já usam.
    expect(documento.secoes[0]?.status).toBe("Completo")
    expect(documento.secoes[1]?.status).toBe("Não iniciado")
  })

  it("ordena pela posição do catálogo, não pela ordem do banco", async () => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/documents/:tipo`, () =>
        HttpResponse.json({
          ...documentoApi,
          sections: [secaoApi("3", 3, true), secaoApi("1", 1, true), secaoApi("2", 2, false)],
        }),
      ),
    )
    const { abrirDocumento } = await carregarClienteLimpo()

    // É a ordem em que o documento sai impresso.
    expect((await abrirDocumento(PROCESSO, "ETP")).secoes.map((s) => s.id)).toEqual(["1", "2", "3"])
  })

  it("traz a justificativa de dispensa quando existe, e a omite quando não", async () => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/documents/:tipo`, () =>
        HttpResponse.json({
          ...documentoApi,
          sections: [secaoApi("2", 2, false, "", "Item único, sem métrica.")],
        }),
      ),
    )
    const { abrirDocumento } = await carregarClienteLimpo()

    const documento = await abrirDocumento(PROCESSO, "ETP")

    expect(documento.secoes[0]?.justificativaDispensa).toBe("Item único, sem métrica.")
  })

  it("traduz o tipo de documento para o formato do contrato", async () => {
    let rota = ""
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/documents/:tipo`, ({ request }) => {
        rota = new URL(request.url).pathname
        return HttpResponse.json(documentoApi)
      }),
    )
    const { abrirDocumento } = await carregarClienteLimpo()

    await abrirDocumento(PROCESSO, "Cotação")

    // "Cotação" com acento na URL quebraria a rota; o contrato usa COTACAO.
    expect(rota).toContain("/documents/COTACAO")
  })
})

describe("salvar seção", () => {
  it("envia conteúdo e justificativa no formato do contrato", async () => {
    let corpo: Record<string, unknown> = {}
    servidor.use(
      http.put(
        `${urlDaApi}/procurement-processes/:id/documents/:tipo/sections/:secao`,
        async ({ request }) => {
          corpo = (await request.json()) as Record<string, unknown>
          return HttpResponse.json(documentoApi)
        },
      ),
    )
    const { salvarSecao } = await carregarClienteLimpo()

    await salvarSecao(PROCESSO, "ETP", "2", "", "Item único, sem métrica.")

    expect(corpo.content).toBe("")
    expect(corpo.dispensationJustification).toBe("Item único, sem métrica.")
  })
})

describe("gerar texto da seção", () => {
  it("devolve o texto proposto, sem gravá-lo", async () => {
    let gravou = false
    servidor.use(
      http.put(`${urlDaApi}/procurement-processes/:id/documents/:tipo/sections/:secao`, () => {
        gravou = true
        return HttpResponse.json(documentoApi)
      }),
    )
    const { gerarTextoDaSecao } = await carregarClienteLimpo()

    const texto = await gerarTextoDaSecao(PROCESSO, "ETP", "1")

    // Quem decide se aquilo entra no documento é quem assina.
    expect(texto).toBe("Texto proposto pelo servidor.")
    expect(gravou).toBe(false)
  })

  it("os avisos da curadoria da orientação voltam à parte dos avisos da seção (§91)", async () => {
    servidor.use(
      http.post(`${urlDaApi}/procurement-processes/:id/documents/:tipo/sections/:secao/ai-draft-with-sources`, () =>
        HttpResponse.json({
          documentType: "ETP", sectionCode: "1", content: "Texto.",
          warnings: ["Aviso da seção."], guidanceWarnings: ["Marca só com justificativa."],
        }),
      ),
    )
    const { gerarRascunhoDaSecaoComFontes } = await carregarClienteLimpo()

    expect(await gerarRascunhoDaSecaoComFontes(PROCESSO, "ETP", "1", "", "Indicar a marca.")).toMatchObject({
      warnings: ["Aviso da seção."],
      guidanceWarnings: ["Marca só com justificativa."],
    })
  })

  it("o que já está escrito vai junto — e branco não vira rascunho", async () => {
    let corpo: Record<string, unknown> | undefined
    servidor.use(
      http.post(
        `${urlDaApi}/procurement-processes/:id/documents/:tipo/sections/:secao/generate`,
        async ({ request }) => {
          corpo = (await request.json()) as Record<string, unknown>
          return HttpResponse.json({ text: "Texto proposto." })
        },
      ),
    )
    const { gerarTextoDaSecao } = await carregarClienteLimpo()

    // Pedir ajuda não pode custar o que já foi feito: rascunho da plataforma ou
    // texto do servidor, o modelo parte dele.
    await gerarTextoDaSecao(PROCESSO, "ETP", "1", "A rede tem 30 escolas.")
    expect(corpo?.draft).toBe("A rede tem 30 escolas.")

    // Espaços não são rascunho: mandá-los seria dizer ao modelo que há algo.
    await gerarTextoDaSecao(PROCESSO, "ETP", "1", "   ")
    expect(corpo?.draft).toBeNull()

    await gerarTextoDaSecao(PROCESSO, "ETP", "1")
    expect(corpo?.draft).toBeNull()
    expect(corpo).not.toHaveProperty("mode")

    // Na revisão, o texto é o que se revisa, e o modo vai declarado (§87).
    await gerarTextoDaSecao(PROCESSO, "ETP", "1", "Texto a revisar.", "revisao")
    expect(corpo).toEqual({ draft: "Texto a revisar.", mode: "REVIEW" })
  })

  it("a revisão devolve os documentos incorporados consultados, vazia quando o servidor não manda (§159)", async () => {
    let evidence: object[] | undefined = [
      { source: "Processo", fact: "Modalidade: pregão" },
      { source: "Documento incorporado", fact: "TR, revisão 2 (vigente), p. 3" },
    ]
    const corpos: unknown[] = []
    servidor.use(
      http.post(
        `${urlDaApi}/procurement-processes/:id/documents/:tipo/sections/:secao/ai-draft-with-sources`,
        async ({ request }) => {
          corpos.push(await request.json())
          return HttpResponse.json({
            documentType: "ETP", sectionCode: "1", content: "Texto revisto.", proposalId: "p-1",
            missingFacts: ["Prazo de entrega"], warnings: ["Virou lacuna a frase."], ...(evidence ? { evidence } : {}),
          })
        },
      ),
    )
    const { revisarSecaoComFontes } = await carregarClienteLimpo()

    const revisada = await revisarSecaoComFontes(PROCESSO, "ETP", "1", "Texto.")
    expect(revisada).toMatchObject({
      content: "Texto revisto.", proposalId: "p-1", missingFacts: ["Prazo de entrega"], warnings: ["Virou lacuna a frase."],
    })
    expect(documentosConsultados(revisada)).toEqual(["TR, revisão 2 (vigente), p. 3"])
    evidence = undefined
    expect(documentosConsultados(await revisarSecaoComFontes(PROCESSO, "ETP", "1", "Texto."))).toEqual([])
    // Sem apontamento, o pedido não leva o campo: é a revisão de sempre (§87).
    expect(corpos[0]).toEqual({ draft: "Texto.", mode: "REVIEW" })
  })
})

describe("rascunho com fontes de qualquer seção", () => {
  it("preserva seção e documento da rota e devolve lacunas sem salvar", async () => {
    let gravou = false
    servidor.use(
      http.post(`${urlDaApi}/procurement-processes/:id/documents/:tipo/sections/:secao/ai-draft-with-sources`, () =>
        HttpResponse.json({
          documentType: "TR", sectionCode: "1", content: "Texto para revisão.",
          missingFacts: ["Preço não informado."],
          evidence: [{ source: "Processo", fact: "Objeto cadastrado." }],
        }),
      ),
      http.put(`${urlDaApi}/procurement-processes/:id/documents/:tipo/sections/:secao`, () => {
        gravou = true
        return HttpResponse.json(documentoApi)
      }),
    )
    const { gerarRascunhoDaSecaoComFontes } = await carregarClienteLimpo()
    const resultado = await gerarRascunhoDaSecaoComFontes(PROCESSO, "TR", "1", "texto anterior")
    expect(resultado).toEqual({
      content: "Texto para revisão.", missingFacts: ["Preço não informado."],
      evidence: [{ source: "Processo", fact: "Objeto cadastrado." }], warnings: [], guidanceWarnings: [],
    })
    expect(gravou).toBe(false)
  })

  it("recusa resposta de outra seção antes de mostrá-la no editor", async () => {
    servidor.use(
      http.post(`${urlDaApi}/procurement-processes/:id/documents/:tipo/sections/:secao/ai-draft-with-sources`, () =>
        HttpResponse.json({ documentType: "TR", sectionCode: "2", content: "Texto de outra seção." }),
      ),
    )
    const { gerarRascunhoDaSecaoComFontes } = await carregarClienteLimpo()
    await expect(gerarRascunhoDaSecaoComFontes(PROCESSO, "TR", "1", ""))
      .rejects.toThrow(/rascunho válido para esta seção/)
  })

  it("preserva aviso de fonte não integrada sem apresentá-lo como fato ausente", async () => {
    servidor.use(
      http.post(`${urlDaApi}/procurement-processes/:id/documents/:tipo/sections/:secao/ai-draft-with-sources`, () =>
        HttpResponse.json({
          documentType: "ETP", sectionCode: "6", content: "Valor pendente de pesquisa.",
          missingFacts: [], warnings: ["Preços referenciais não integram o contexto enviado à IA."],
          evidence: [],
        }),
      ),
    )
    const { gerarRascunhoDaSecaoComFontes } = await carregarClienteLimpo()
    const resultado = await gerarRascunhoDaSecaoComFontes(PROCESSO, "ETP", "6", "")
    expect(resultado.warnings).toEqual(["Preços referenciais não integram o contexto enviado à IA."])
    expect(resultado.missingFacts).toEqual([])
  })
})

describe("a orientação do servidor na redação com fontes (ADR-068)", () => {
  it("vai junto só quando há, no mesmo pedido que traz o rascunho, e não grava a seção", async () => {
    const corpos: Record<string, unknown>[] = []
    let gravou = false
    servidor.use(
      http.post(
        `${urlDaApi}/procurement-processes/:id/documents/ETP/sections/1/ai-draft-with-sources`,
        async ({ request }) => {
          corpos.push((await request.json()) as Record<string, unknown>)
          return HttpResponse.json({
            documentType: "ETP", sectionCode: "1", content: "Rascunho da necessidade.",
            missingFacts: ["Problema não informado."], evidence: [{ source: "DFD 1", fact: "10 notebooks" }],
            sectionsRead: [
              { document: "TR", sectionCode: "TC3", title: "Requisitos", hash: "h", partial: true },
              { document: "NOVO", sectionCode: "1", title: "Outro", hash: "h", partial: false },
            ],
          })
        },
      ),
      http.put(`${urlDaApi}/procurement-processes/:id/documents/ETP/sections/1`, () => {
        gravou = true
        return HttpResponse.json(documentoApi)
      }),
    )
    const { gerarRascunhoDaSecaoComFontes } = await carregarClienteLimpo()

    expect(await gerarRascunhoDaSecaoComFontes(PROCESSO, "ETP", "1", "Texto atual.")).toEqual({
      content: "Rascunho da necessidade.", missingFacts: ["Problema não informado."],
      warnings: [], evidence: [{ source: "DFD 1", fact: "10 notebooks" }], guidanceWarnings: [],
      // O documento que a tela não conhece fica de fora.
      secoesLidas: [{ tipo: "TR", secaoId: "TC3", titulo: "Requisitos", parcial: true }],
    })
    await gerarRascunhoDaSecaoComFontes(PROCESSO, "ETP", "1", "Texto.", "Enfatizar lotes.")
    await gerarRascunhoDaSecaoComFontes(PROCESSO, "ETP", "1", "Texto.", "   ")

    expect(corpos).toEqual([
      { draft: "Texto atual." },
      { draft: "Texto.", guidance: "Enfatizar lotes." },
      { draft: "Texto." },
    ])
    expect(gravou).toBe(false)
  })

  it("rejeita resposta vazia ou de outra seção", async () => {
    const rota = `${urlDaApi}/procurement-processes/:id/documents/ETP/sections/1/ai-draft-with-sources`
    servidor.use(http.post(rota, () => HttpResponse.json({ documentType: "TR", sectionCode: "2", content: "Texto errado." })))
    const { gerarRascunhoDaSecaoComFontes } = await carregarClienteLimpo()
    await expect(gerarRascunhoDaSecaoComFontes(PROCESSO, "ETP", "1", "")).rejects.toThrow("rascunho válido")

    servidor.use(http.post(rota, () => HttpResponse.json({ documentType: "ETP", sectionCode: "1", content: "   " })))
    await expect(gerarRascunhoDaSecaoComFontes(PROCESSO, "ETP", "1", " ")).rejects.toThrow("rascunho válido")
  })
})

describe("atender apontamentos com IA (ADR-114)", () => {
  it("manda o texto em revisão com os itens, e a proposta volta ligada a eles", async () => {
    const corpos: Record<string, unknown>[] = []
    servidor.use(
      http.post(
        `${urlDaApi}/procurement-processes/:id/documents/ETP/sections/4/ai-draft-with-sources`,
        async ({ request }) => {
          corpos.push((await request.json()) as Record<string, unknown>)
          return HttpResponse.json({
            documentType: "ETP", sectionCode: "4", content: "Texto revisado.", proposalId: "p-7",
            findingIds: ["a-1", "a-2"],
          })
        },
      ),
    )
    const { atenderApontamentosComIa } = await carregarClienteLimpo()

    expect(await atenderApontamentosComIa(PROCESSO, "ETP", "4", "Texto atual.", ["a-1", "a-2"])).toEqual({
      proposalId: "p-7", content: "Texto revisado.", missingFacts: [], warnings: [], evidence: [],
      guidanceWarnings: [], apontamentoIds: ["a-1", "a-2"],
    })
    expect(corpos).toEqual([{ draft: "Texto atual.", mode: "REVIEW", findingIds: ["a-1", "a-2"] }])
  })

  it("lista vazia de itens não vira campo, e resposta de outra seção é recusada", async () => {
    const rota = `${urlDaApi}/procurement-processes/:id/documents/ETP/sections/4/ai-draft-with-sources`
    servidor.use(
      http.post(rota, () =>
        HttpResponse.json({ documentType: "ETP", sectionCode: "4", content: "Texto.", findingIds: [] }),
      ),
    )
    const { atenderApontamentosComIa } = await carregarClienteLimpo()
    expect(await atenderApontamentosComIa(PROCESSO, "ETP", "4", "Texto.", ["a-1"])).not.toHaveProperty(
      "apontamentoIds",
    )

    servidor.use(http.post(rota, () => HttpResponse.json({ documentType: "ETP", sectionCode: "5", content: "Texto." })))
    await expect(atenderApontamentosComIa(PROCESSO, "ETP", "4", "Texto.", ["a-1"])).rejects.toThrow("rascunho válido")
  })
})

describe("concluir documento", () => {
  it("devolve a versão e o corpo que o servidor congelou", async () => {
    servidor.use(
      http.post(`${urlDaApi}/procurement-processes/:id/documents/:tipo/finalize`, () =>
        HttpResponse.json({
          ...documentoApi,
          finalized: true,
          currentVersion: 2,
          body: [
            { sectionCode: "1", title: "Seção 1", text: "Necessidade.", dispensed: false },
            { sectionCode: "2", title: "Seção 2", text: "Dispensado...", dispensed: true },
          ],
        }),
      ),
    )
    const { concluirDocumento } = await carregarClienteLimpo()

    const documento = await concluirDocumento(PROCESSO, "ETP")

    // A versão vem do servidor: contá-la aqui faria duas abas divergirem sobre
    // qual é a versão vigente.
    expect(documento.versao).toBe(2)
    expect(documento.concluido).toBe(true)
    expect(documento.corpo[1]?.dispensada).toBe(true)
  })
})

describe("histórico de versões", () => {
  it("traduz nota, data e o texto congelado", async () => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/documents/:tipo/versions`, () =>
        HttpResponse.json([
          {
            version: 2,
            note: "Retificação (Erro material): Valor trocado.",
            generatedAt: "2026-08-22T12:00:00-03:00",
            body: [{ sectionCode: "1", title: "Seção 1", text: "Necessidade.", dispensed: false }],
          },
        ]),
      ),
    )
    const { historicoDeVersoes, corpoDaVersaoVigente } = await carregarClienteLimpo()

    const historico = await historicoDeVersoes(PROCESSO, "ETP")
    expect(historico[0]?.versao).toBe(2)
    expect(historico[0]?.nota).toContain("Erro material")

    // O corpo é o congelado da versão vigente, não o rascunho de agora.
    expect((await corpoDaVersaoVigente(PROCESSO, "ETP"))[0]?.texto).toBe("Necessidade.")
  })

  it("documento nunca gerado não tem corpo nem histórico", async () => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/documents/:tipo/versions`, () =>
        HttpResponse.json([]),
      ),
    )
    const { historicoDeVersoes, corpoDaVersaoVigente } = await carregarClienteLimpo()

    // Não há retrato de algo que não aconteceu — e a tela precisa de uma lista
    // vazia, não de um erro.
    expect(await historicoDeVersoes(PROCESSO, "ETP")).toEqual([])
    expect(await corpoDaVersaoVigente(PROCESSO, "ETP")).toEqual([])
  })

  it("a retificação vai ao servidor com a natureza traduzida", async () => {
    let corpo: Record<string, unknown> = {}
    servidor.use(
      http.post(
        `${urlDaApi}/procurement-processes/:id/documents/:tipo/finalize`,
        async ({ request }) => {
          corpo = (await request.json()) as Record<string, unknown>
          return HttpResponse.json({ ...documentoApi, finalized: true, currentVersion: 2 })
        },
      ),
    )
    const { concluirDocumento } = await carregarClienteLimpo()

    await concluirDocumento(PROCESSO, "ETP", {
      motivo: "alteracao_substancial",
      detalhe: "Prazo alterado.",
    })

    expect(corpo.rectificationKind).toBe("SUBSTANTIAL_CHANGE")
    expect(corpo.rectificationDetail).toBe("Prazo alterado.")
  })
})

/** Quem elaborou e o ato normativo (ADR-044 do back-end). */
describe("elaboração na conclusão", () => {
  function capturar() {
    const corpos: Record<string, unknown>[] = []
    servidor.use(
      http.post(`${urlDaApi}/procurement-processes/:id/documents/:tipo/finalize`, async ({ request }) => {
        corpos.push((await request.json()) as Record<string, unknown>)
        return HttpResponse.json({ ...documentoApi, finalized: true, currentVersion: 1 })
      }),
    )
    return corpos
  }

  it("sem elaboração não envia nada: o servidor usa quem conclui e mantém o ato", async () => {
    const corpos = capturar()
    const { concluirDocumento } = await carregarClienteLimpo()

    await concluirDocumento(PROCESSO, "ETP")

    expect(corpos[0]).toEqual({})
  })

  it("envia outra pessoa, a norma do acervo ou o ato digitado", async () => {
    const corpos = capturar()
    const { concluirDocumento } = await carregarClienteLimpo()

    await concluirDocumento(PROCESSO, "ETP", undefined, {
      responsavel: { nome: "José Pereira", cpf: "52998224725" },
      ato: { normaId: "n-1" },
    })
    await concluirDocumento(PROCESSO, "Edital", undefined, { ato: { citacao: "10.210/2025" } })
    await concluirDocumento(PROCESSO, "TR", undefined, { responsavel: { servidorId: "u-jose" } })

    // O colega do órgão vai pelo id: o CPF inteiro dele não passa pela tela.
    expect(corpos[2]).toEqual({ preparedByUserId: "u-jose" })
    expect(corpos[0]).toEqual({
      preparedByName: "José Pereira",
      preparedByCpf: "52998224725",
      legalActRegulationId: "n-1",
    })
    expect(corpos[1]).toEqual({ legalActCitation: "10.210/2025" })
  })

  it("a versão traz quem elaborou e o ato — ou nada, nas anteriores", async () => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/documents/:tipo/versions`, () =>
        HttpResponse.json([
          {
            version: 2,
            note: "Regeração",
            generatedAt: "2026-10-14T12:00:00Z",
            contentHash: "a".repeat(64),
            preparedBy: { name: "Maria Costa", cpf: "***.982.247-**" },
            legalActCitation: "Portaria nº 77/2026",
            body: [],
          },
          { version: 1, note: "Geração inicial", generatedAt: "2026-10-01T12:00:00Z", contentHash: "b".repeat(64), body: [] },
        ]),
      ),
    )
    const { versoesComTexto } = await carregarClienteLimpo()

    const [atual, anterior] = await versoesComTexto(PROCESSO, "ETP")
    expect(atual?.responsavel).toEqual({ nome: "Maria Costa", cpf: "***.982.247-**" })
    expect(atual?.atoNormativo).toBe("Portaria nº 77/2026")
    expect(anterior?.responsavel).toBeNull()
    expect(anterior?.atoNormativo).toBeNull()
  })

  it("cada versão traz o próprio texto, com hash e seções traduzidas", async () => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/documents/:tipo/versions`, () =>
        HttpResponse.json([
          {
            version: 1,
            note: "Geração inicial",
            generatedAt: "2026-08-22T12:00:00-03:00",
            contentHash: "a".repeat(64),
            body: [
              { sectionCode: "1", title: "Necessidade", text: "Texto da v1.", dispensed: false },
              { sectionCode: "3", title: "Requisitos", text: "", dispensed: true },
            ],
          },
        ]),
      ),
    )
    const { versoesComTexto } = await carregarClienteLimpo()

    // É o texto de cada versão que responde "o que estava escrito antes" —
    // a pergunta que antecede a retificação e que a errata cita.
    const [versao] = await versoesComTexto(PROCESSO, "ETP")
    expect(versao?.hash).toBe("a".repeat(64))
    expect(versao?.corpo).toEqual([
      { id: "1", titulo: "Necessidade", texto: "Texto da v1.", dispensada: false },
      { id: "3", titulo: "Requisitos", texto: "", dispensada: true },
    ])
  })

  it("o anexo dos comprovantes da Cotação chega sem número, na versão e no texto vigente (§173)", async () => {
    const ANEXO = {
      sectionCode: "ANEXO_COMPROVANTES",
      title: "Anexo: Comprovantes dos Preços",
      text: "Item: Papel A4",
      dispensed: false,
      headingNumber: "",
    }
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/documents/:tipo/versions`, () =>
        HttpResponse.json([
          {
            version: 1,
            note: "Geração inicial",
            generatedAt: "2026-12-22T12:00:00-03:00",
            contentHash: "a".repeat(64),
            body: [{ sectionCode: "5", title: "Preço de Referência", text: "Memória.", dispensed: false, headingNumber: "5" }, ANEXO],
          },
        ]),
      ),
    )
    const { versoesComTexto, corpoDaVersaoVigente, ANEXO_DOS_COMPROVANTES } = await carregarClienteLimpo()
    const anexoNaTela = {
      id: ANEXO_DOS_COMPROVANTES,
      titulo: "Anexo: Comprovantes dos Preços",
      texto: "Item: Papel A4",
      dispensada: false,
      // Vazio é "sem número": sem ele a prévia imprimiria o código do bloco antes do título.
      numero: "",
    }

    const [versao] = await versoesComTexto(PROCESSO, "Cotação")
    expect(versao?.corpo).toEqual([
      { id: "5", titulo: "Preço de Referência", texto: "Memória.", dispensada: false },
      anexoNaTela,
    ])
    expect((await corpoDaVersaoVigente(PROCESSO, "Cotação")).at(-1)).toEqual(anexoNaTela)
  })
})

describe("a Cotação com a pesquisa mudada depois de escrita (§199)", () => {
  it("diz em cada seção se o texto é de antes dos preços de hoje", async () => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/documents/:tipo`, () =>
        HttpResponse.json({
          ...documentoApi,
          outdatedPriceSections: ["Seção 2"],
          sections: documentoApi.sections.map((secao) => ({ ...secao, pricesOutdated: secao.sectionCode === "2" })),
        }),
      ),
    )
    const { abrirDocumento } = await carregarClienteLimpo()
    const { secoes } = await abrirDocumento(PROCESSO, "Cotação")
    expect(secoes.filter((secao) => secao.precosDesatualizados).map((secao) => secao.titulo)).toEqual(["Seção 2"])
    expect(secoes[0]).not.toHaveProperty("precosDesatualizados")
  })

  it("os blocos depois das seções vêm na ordem do arquivo, com as justificativas antes dos outros anexos", async () => {
    const { BLOCOS_DEPOIS_DAS_SECOES } = await carregarClienteLimpo()
    expect(BLOCOS_DEPOIS_DAS_SECOES).toEqual([
      "ANEXO_JUSTIFICATIVAS",
      "ANEXO_PESQUISA_DIRETA",
      "ANEXO_COMPROVANTES",
      "ORCAMENTO_SIGILOSO",
    ])
  })
})

describe("comparação entre versões", () => {
  it("traduz o diff e a errata para o vocabulário da interface", async () => {
    servidor.use(
      http.get(
        `${urlDaApi}/procurement-processes/:id/documents/:tipo/versions/comparison`,
        ({ request }) => {
          const url = new URL(request.url)
          return HttpResponse.json({
            from: Number(url.searchParams.get("from")),
            to: Number(url.searchParams.get("to")),
            sections: [
              {
                sectionCode: "1",
                title: "Necessidade",
                change: "UNCHANGED",
                previousText: "Igual.",
                currentText: "Igual.",
              },
              {
                sectionCode: "4",
                title: "Prazo",
                change: "CHANGED",
                previousText: "30 dias.",
                currentText: "45 dias.",
              },
            ],
            errata: [
              { sectionCode: "4", title: "Prazo", ondeSeLe: "30 dias.", leiaSe: "45 dias." },
            ],
          })
        },
      ),
    )
    const { compararVersoes } = await carregarClienteLimpo()

    const comparacao = await compararVersoes(PROCESSO, "ETP", 1, 2)

    expect(comparacao.de).toBe(1)
    expect(comparacao.para).toBe(2)
    // O diff traz tudo, para quem quer conferir seção a seção...
    expect(comparacao.secoes.map((s) => s.mudanca)).toEqual(["UNCHANGED", "CHANGED"])
    expect(comparacao.secoes[1]?.textoAnterior).toBe("30 dias.")
    // ...e a errata, só o que mudou.
    expect(comparacao.errata).toHaveLength(1)
    expect(comparacao.errata[0]?.leiaSe).toBe("45 dias.")
  })
})

describe("a v1 diante da versão 0 feita fora (ADR-109)", () => {
  it("a errata da versão 0 traz a revisão, a peça e a página de cada entrada", async () => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/documents/:tipo/versions/comparison`, () =>
        HttpResponse.json({
          from: 0,
          to: 1,
          sections: [],
          errata: [
            { sectionCode: "4", title: "Prazo", ondeSeLe: "30 dias.", leiaSe: "45 dias.", originalPage: 3 },
            { sectionCode: "5", title: "Foro", ondeSeLe: undefined, leiaSe: "Vitória.", originalPage: null },
          ],
          originalRevision: 2,
          originalPieceNumber: "000016",
        }),
      ),
    )
    const { compararVersoes } = await carregarClienteLimpo()

    const comparacao = await compararVersoes(PROCESSO, "ETP", 0, 1)

    expect(comparacao.original).toEqual({ revisao: 2, peca: "000016" })
    expect(comparacao.errata).toEqual([
      { id: "4", titulo: "Prazo", ondeSeLe: "30 dias.", leiaSe: "45 dias.", paginaDoOriginal: 3 },
      { id: "5", titulo: "Foro", ondeSeLe: undefined, leiaSe: "Vitória." },
    ])
  })

  it("sem peça informada, a errata da versão 0 cita só a revisão", async () => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/documents/:tipo/versions/comparison`, () =>
        HttpResponse.json({ from: 0, to: 1, sections: [], errata: [], originalRevision: 1, originalPieceNumber: null }),
      ),
    )
    const { compararVersoes } = await carregarClienteLimpo()
    expect((await compararVersoes(PROCESSO, "ETP", 0, 1)).original).toEqual({ revisao: 1 })
  })

  it("a situação da versão 0 vem no vocabulário da tela, com e sem versão 0", async () => {
    const respostas = [
      {
        revision: 2,
        pieceNumber: "17",
        choiceRequired: true,
        incorporationBlockedReason: "A v1 não tem o mesmo texto da versão 0 em: Prazo. Conclua como retificação.",
        differences: ["Prazo"],
        errataAvailable: true,
        pagesAvailable: true,
      },
      {
        revision: null,
        pieceNumber: null,
        choiceRequired: false,
        incorporationBlockedReason: null,
        differences: [],
        errataAvailable: false,
        pagesAvailable: false,
      },
    ]
    let url = ""
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/documents/:tipo/version-zero`, ({ request }) => {
        url = request.url
        return HttpResponse.json(respostas.shift())
      }),
    )
    const { situacaoDaVersaoZero } = await carregarClienteLimpo()

    expect(await situacaoDaVersaoZero(PROCESSO, "TR")).toEqual({
      revisao: 2,
      peca: "17",
      escolhaExigida: true,
      incorporacaoBloqueada: "A v1 não tem o mesmo texto da versão 0 em: Prazo. Conclua como retificação.",
      diferencas: ["Prazo"],
      errataDisponivel: true,
      paginasDisponiveis: true,
    })
    expect(url).toBe(`${urlDaApi}/procurement-processes/${PROCESSO}/documents/TR/version-zero`)
    expect(await situacaoDaVersaoZero(PROCESSO, "TR")).toEqual({
      escolhaExigida: false,
      diferencas: [],
      errataDisponivel: false,
      paginasDisponiveis: false,
    })
  })

  it("a incorporação vai como `incorporation: true`; sem ela, não vai nada", async () => {
    const corpos: Record<string, unknown>[] = []
    servidor.use(
      http.post(`${urlDaApi}/procurement-processes/:id/documents/:tipo/finalize`, async ({ request }) => {
        corpos.push((await request.json()) as Record<string, unknown>)
        return HttpResponse.json({ ...documentoApi, finalized: true, currentVersion: 1 })
      }),
    )
    const { concluirDocumento } = await carregarClienteLimpo()

    await concluirDocumento(PROCESSO, "ETP", undefined, undefined, true)
    await concluirDocumento(PROCESSO, "ETP", undefined, undefined, false)

    expect(corpos).toEqual([{ incorporation: true }, {}])
  })
})

describe("seções criadas pelo servidor", () => {
  it("traduz a origem e omite fundamento e orientação", async () => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/documents/:tipo`, () =>
        HttpResponse.json({
          ...documentoApi,
          sections: [
            {
              sectionCode: "2.1",
              position: 3,
              title: "Memória de cálculo",
              required: false,
              origin: "AD_HOC",
              content: "",
              resolved: false,
            },
          ],
        }),
      ),
    )
    const { abrirDocumento } = await carregarClienteLimpo()

    const secao = (await abrirDocumento(PROCESSO, "ETP")).secoes[0]

    // A lei não conhece esta seção: fundamento e orientação simplesmente não
    // existem nela, e inventá-los seria mentir sobre o que a norma diz.
    expect(secao?.origem).toBe("servidor")
    expect(secao?.fundamentoLegal).toBeUndefined()
    expect(secao?.hint).toBeUndefined()
  })

  it("acrescentar envia título, âncora e tipo", async () => {
    let corpo: Record<string, unknown> = {}
    servidor.use(
      http.post(`${urlDaApi}/procurement-processes/:id/documents/:tipo/sections`, async ({ request }) => {
        corpo = (await request.json()) as Record<string, unknown>
        return HttpResponse.json(documentoApi)
      }),
    )
    const { acrescentarSecao } = await carregarClienteLimpo()

    await acrescentarSecao(PROCESSO, "ETP", "Memória de cálculo", "2", true)

    expect(corpo).toEqual({
      title: "Memória de cálculo",
      anchorSectionCode: "2",
      nested: true,
    })
  })

  it("excluir e reordenar falam com as rotas certas", async () => {
    let excluida = ""
    let ordem: unknown = null
    servidor.use(
      http.delete(
        `${urlDaApi}/procurement-processes/:id/documents/:tipo/sections/:secao`,
        ({ request }) => {
          excluida = new URL(request.url).pathname
          return HttpResponse.json(documentoApi)
        },
      ),
      http.put(
        `${urlDaApi}/procurement-processes/:id/documents/:tipo/sections-order`,
        async ({ request }) => {
          ordem = ((await request.json()) as Record<string, unknown>).sectionCodesInOrder
          return HttpResponse.json(documentoApi)
        },
      ),
    )
    const { excluirSecao, reordenarSecoes } = await carregarClienteLimpo()

    await excluirSecao(PROCESSO, "ETP", "2.1")
    await reordenarSecoes(PROCESSO, "ETP", ["2.2", "2.1"])

    expect(excluida).toContain("/sections/2.1")
    expect(ordem).toEqual(["2.2", "2.1"])
  })

  it("renomear manda o título novo para a rota da seção", async () => {
    let caminho = ""
    let corpo: unknown
    servidor.use(
      http.put(
        `${urlDaApi}/procurement-processes/:id/documents/:tipo/sections/:secao/title`,
        async ({ request }) => {
          caminho = new URL(request.url).pathname
          corpo = await request.json()
          return HttpResponse.json(documentoApi)
        },
      ),
    )
    const { renomearSecao } = await carregarClienteLimpo()

    const documento = await renomearSecao(PROCESSO, "ETP", "1+1", "Memória de cálculo")

    expect(caminho).toContain("/sections/1%2B1/title")
    expect(corpo).toEqual({ title: "Memória de cálculo" })
    expect(documento.tipo).toBe("ETP")
  })
})

/** Os tópicos que os contextos da contratação exigem (ADR-061 do back-end). */
describe("tópicos do contexto da contratação", () => {
  const topicoApi = {
    code: "CONVENCAO_COLETIVA",
    title: "Convenção ou Acordo Coletivo de Trabalho Aplicável",
    legalBasis: "Art. 135, II, Lei 14.133/21",
    hint: "Indique a convenção.",
    anchorSectionCode: "3",
    contexts: ["Serviço com Condutor de Veículo"],
  }

  it("traduz os tópicos, diz onde o incluído está e marca a seção que veio dele", async () => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/documents/:tipo`, () =>
        HttpResponse.json({
          ...documentoApi,
          sections: [
            secaoApi("3", 3, false),
            {
              sectionCode: "3.1",
              position: 4,
              title: topicoApi.title,
              legalBasis: topicoApi.legalBasis,
              hint: topicoApi.hint,
              required: false,
              origin: "AD_HOC",
              content: "",
              resolved: false,
              parentSectionCode: "3",
            },
            {
              sectionCode: "3.2",
              position: 5,
              title: "Memória de cálculo",
              required: false,
              origin: "AD_HOC",
              content: "",
              resolved: false,
            },
          ],
          contextTopics: [
            { ...topicoApi, sectionCode: "3.1" },
            { ...topicoApi, code: "HABILITACAO_DO_CONDUTOR", title: "Habilitação", sectionCode: null },
          ],
        }),
      ),
    )
    const { abrirDocumento } = await carregarClienteLimpo()

    const documento = await abrirDocumento(PROCESSO, "ETP")

    expect(documento.topicosDoContexto).toEqual([
      {
        codigo: "CONVENCAO_COLETIVA",
        titulo: "Convenção ou Acordo Coletivo de Trabalho Aplicável",
        fundamentoLegal: "Art. 135, II, Lei 14.133/21",
        orientacao: "Indique a convenção.",
        ancora: "3",
        contextos: ["Serviço com Condutor de Veículo"],
        secao: "3.1",
      },
      {
        codigo: "HABILITACAO_DO_CONDUTOR",
        titulo: "Habilitação",
        fundamentoLegal: "Art. 135, II, Lei 14.133/21",
        orientacao: "Indique a convenção.",
        ancora: "3",
        contextos: ["Serviço com Condutor de Veículo"],
      },
    ])
    // O tópico tem fundamento do catálogo curado; a criada à mão, não.
    expect(documento.secoes.find((s) => s.id === "3.1")).toMatchObject({
      origem: "servidor",
      doContexto: true,
      fundamentoLegal: "Art. 135, II, Lei 14.133/21",
    })
    expect(documento.secoes.find((s) => s.id === "3.2")?.doContexto).toBeUndefined()
    // O subtópico diz a seção-mãe; a seção do catálogo não tem mãe.
    expect(documento.secoes.find((s) => s.id === "3.1")?.secaoPai).toBe("3")
    expect(documento.secoes.find((s) => s.id === "3")?.secaoPai).toBeUndefined()
  })

  it("documento sem contexto confirmado não tem tópico", async () => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/documents/:tipo`, () => HttpResponse.json(documentoApi)),
    )
    const { abrirDocumento } = await carregarClienteLimpo()

    expect((await abrirDocumento(PROCESSO, "ETP")).topicosDoContexto).toEqual([])
  })

  it("incluir o tópico fala com a rota do tópico", async () => {
    let caminho = ""
    servidor.use(
      http.post(`${urlDaApi}/procurement-processes/:id/documents/:tipo/context-topics/:codigo`, ({ request }) => {
        caminho = new URL(request.url).pathname
        return HttpResponse.json({ ...documentoApi, contextTopics: [{ ...topicoApi, sectionCode: "3.1" }] })
      }),
    )
    const { incluirTopicoDoContexto } = await carregarClienteLimpo()

    const documento = await incluirTopicoDoContexto(PROCESSO, "ETP", "CONVENCAO_COLETIVA")

    expect(caminho).toContain("/documents/ETP/context-topics/CONVENCAO_COLETIVA")
    expect(documento.topicosDoContexto[0]?.secao).toBe("3.1")
  })
})

/**
 * A minuta da AGU como estrutura do documento (§85, ADR-052 do back-end).
 */
describe("modelo de estrutura", () => {
  const comMinuta = {
    ...documentoApi,
    documentType: "EDITAL",
    currentVersion: 1,
    sections: [
      {
        ...secaoApi("PC00", 1, true, "Torna-se público."),
        number: "",
        topics: ["PREAMBULO"],
        modelText: "Torna-se público que...",
        modelNotes: ["Nota explicativa: adapte."],
      },
      { ...secaoApi("PC12", 2, false), number: "12", topics: ["DOTACAO"], modelText: null, modelNotes: [] },
      { ...secaoApi("PC12.1", 3, false), origin: "AD_HOC", number: "12.1", topics: [] },
    ],
    body: [
      { sectionCode: "PC00", title: "Preâmbulo", text: "Torna-se público.", dispensed: false, headingNumber: "" },
      { sectionCode: "7", title: "Antiga", text: "Texto.", dispensed: false, headingNumber: "7" },
    ],
    structureModel: { code: "AGU-EDITAL-PC", version: "2025-11", title: "Minuta AGU", publishedIn: "nov/2025" },
    structureTitle: "Minuta AGU: Pregão (nov/2025)",
    availableModels: [
      {
        code: "AGU-EDITAL-PC",
        version: "2025-11",
        title: "Minuta AGU: Pregão",
        description: "Menor preço.",
        publishedIn: "nov/2025",
        sectionCount: 17,
        current: true,
      },
    ],
    modelChoiceRequired: false,
    rectificationRequired: true,
    otherModelTexts: [
      { sectionCode: "12", title: "Da Dotação Orçamentária", content: "02.01.", targetSectionCode: "PC12" },
      { sectionCode: "14", title: "Da Matriz de Riscos", content: "Riscos.", targetSectionCode: null },
    ],
  }

  it("traz a minuta, o número, os assuntos, o texto e as notas, e liga o painel pelo assunto", async () => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/documents/:tipo`, () => HttpResponse.json(comMinuta)),
    )
    const { abrirDocumento } = await carregarClienteLimpo()

    const documento = await abrirDocumento(PROCESSO, "Edital")

    expect(documento.estrutura).toEqual({ titulo: "Minuta AGU: Pregão (nov/2025)", codigoDoModelo: "AGU-EDITAL-PC" })
    expect(documento.modelos).toEqual([
      {
        codigo: "AGU-EDITAL-PC",
        versao: "2025-11",
        titulo: "Minuta AGU: Pregão",
        descricao: "Menor preço.",
        publicadoEm: "nov/2025",
        quantidadeDeSecoes: 17,
        atual: true,
        doOrgao: false,
      },
    ])
    expect(documento.retificacaoExigida).toBe(true)
    expect(documento.escolhaDeModeloPendente).toBe(false)
    expect(documento.textosDeOutroModelo).toEqual([
      { secao: "12", titulo: "Da Dotação Orçamentária", texto: "02.01.", secaoAlvo: "PC12" },
      { secao: "14", titulo: "Da Matriz de Riscos", texto: "Riscos." },
    ])
    expect(documento.secoes[0]).toMatchObject({
      numero: "",
      assuntos: ["PREAMBULO"],
      textoDaMinuta: "Torna-se público que...",
      notasDaMinuta: ["Nota explicativa: adapte."],
    })
    // O código da minuta não está no catálogo da tela: é o assunto que liga o painel.
    expect(documento.secoes[1]?.painel).toBe("dotacao")
    expect(documento.secoes[1]?.textoDaMinuta).toBeUndefined()
    expect(documento.secoes[2]?.painel).toBeUndefined()
    expect(documento.corpo[0]?.numero).toBe("")
    // Número igual ao código é o da Estrutura GeraDocs: não vira campo.
    expect(documento.corpo[1]?.numero).toBeUndefined()
  })

  it("traz o afastamento da minuta, as justificativas, o modelo do órgão e a versão nova (§88)", async () => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/documents/:tipo`, () =>
        HttpResponse.json({
          ...comMinuta,
          sections: [
            {
              ...comMinuta.sections[0],
              modelDeviation: { clauses: 3, missing: ["1.5. O critério de julgamento..."] },
              modelDeviationJustification: "Lei municipal.",
            },
            { ...comMinuta.sections[1], modelDeviation: null, modelDeviationJustification: null },
          ],
          structureModel: { ...comMinuta.structureModel, source: "Órgão", justification: "Lei 1.234/2024." },
          availableModels: [{ ...comMinuta.availableModels[0], source: "Órgão" }],
          modelJustificationRequired: true,
          modelJustification: "Iniciado antes das minutas.",
          newerModel: { code: "AGU-EDITAL-PC", version: "2026-04", title: "Minuta AGU", publishedIn: "abr/2026" },
        }),
      ),
    )
    const { abrirDocumento } = await carregarClienteLimpo()

    const documento = await abrirDocumento(PROCESSO, "Edital")

    expect(documento.secoes[0]).toMatchObject({
      desvioDaMinuta: { clausulas: 3, faltam: ["1.5. O critério de julgamento..."] },
      justificativaDoDesvio: "Lei municipal.",
    })
    expect(documento.secoes[1]?.desvioDaMinuta).toBeUndefined()
    expect(documento.secoes[1]?.justificativaDoDesvio).toBeUndefined()
    expect(documento.modelos[0]?.doOrgao).toBe(true)
    expect(documento.justificativaDoModelo).toEqual({
      pedida: true,
      texto: "Iniciado antes das minutas.",
      doModelo: "Lei 1.234/2024.",
    })
    expect(documento.versaoMaisNova).toEqual({
      codigo: "AGU-EDITAL-PC",
      versao: "2026-04",
      titulo: "Minuta AGU",
      publicadoEm: "abr/2026",
    })
  })

  it("os avisos de norma alterada viram os da tela, e manter vai à rota do aviso (ADR-100)", async () => {
    let pedido: { metodo: string; url: string } | undefined
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/documents/:tipo`, () =>
        HttpResponse.json({
          ...comMinuta,
          sections: [
            {
              ...comMinuta.sections[0],
              regulationNotices: [
                {
                  id: "a1",
                  source: "GENERAL_REGULATION",
                  regulationLabel: "Lei nº 14.133/2021",
                  provision: "art. 75, II",
                  change: "ALTERED",
                  before: "II - antes;",
                  after: "II - depois;",
                  amendedBy: "Lei nº 15.299, de 2026",
                  validFrom: "2027-01-09",
                },
                {
                  id: "a2",
                  source: "ORGANIZATION_REGULATION",
                  regulationLabel: "Decreto nº 9.378, de 01/02/2023",
                  replacedBy: "Decreto nº 10.210, de 01/02/2023",
                },
                { id: "a3", source: "GENERAL_REGULATION", regulationLabel: "Lei nº 14.133/2021", change: "ANNOTATION" },
              ],
            },
            { ...comMinuta.sections[1], regulationNotices: [] },
          ],
        }),
      ),
      http.put(
        `${urlDaApi}/procurement-processes/:id/documents/:tipo/sections/:secao/regulation-notices/:aviso/kept`,
        ({ request }) => {
          pedido = { metodo: request.method, url: new URL(request.url).pathname }
          return HttpResponse.json(comMinuta)
        },
      ),
    )
    const { abrirDocumento, manterDianteDoAviso } = await carregarClienteLimpo()

    const documento = await abrirDocumento(PROCESSO, "Edital")

    expect(documento.secoes[0]?.avisosDeNorma).toEqual([
      {
        id: "a1",
        origem: "lei",
        norma: "Lei nº 14.133/2021",
        dispositivo: "art. 75, II",
        mudanca: "ALTERED",
        antes: "II - antes;",
        depois: "II - depois;",
        alteradaPor: "Lei nº 15.299, de 2026",
        vigenteDesde: "2027-01-09",
      },
      {
        id: "a2",
        origem: "orgao",
        norma: "Decreto nº 9.378, de 01/02/2023",
        substituidaPor: "Decreto nº 10.210, de 01/02/2023",
      },
      // Mudança que a tela não conhece fica sem tipo, e não quebra.
      { id: "a3", origem: "lei", norma: "Lei nº 14.133/2021" },
    ])
    expect(documento.secoes[1]?.avisosDeNorma).toBeUndefined()

    expect((await manterDianteDoAviso(PROCESSO, "Edital", "PC 01", "a1")).tipo).toBe("Edital")
    expect(pedido).toEqual({
      metodo: "PUT",
      url: expect.stringMatching(/\/documents\/EDITAL\/sections\/PC%2001\/regulation-notices\/a1\/kept$/),
    })
  })

  it("as justificativas vão às rotas delas, e em branco retiram", async () => {
    const pedidos: { url: string; corpo: unknown }[] = []
    servidor.use(
      http.put(`${urlDaApi}/procurement-processes/:id/documents/:tipo/model-justification`, async ({ request }) => {
        pedidos.push({ url: new URL(request.url).pathname, corpo: await request.json() })
        return HttpResponse.json(comMinuta)
      }),
      http.put(
        `${urlDaApi}/procurement-processes/:id/documents/:tipo/sections/:secao/model-deviation`,
        async ({ request }) => {
          pedidos.push({ url: new URL(request.url).pathname, corpo: await request.json() })
          return HttpResponse.json(comMinuta)
        },
      ),
    )
    const { justificarDesvio, justificarModelo } = await carregarClienteLimpo()

    expect((await justificarModelo(PROCESSO, "Edital", "Motivo.")).tipo).toBe("Edital")
    await justificarDesvio(PROCESSO, "Edital", "PC01", "")

    expect(pedidos).toEqual([
      { url: expect.stringMatching(/\/documents\/EDITAL\/model-justification$/), corpo: { text: "Motivo." } },
      { url: expect.stringMatching(/\/sections\/PC01\/model-deviation$/), corpo: { text: "" } },
    ])
  })

  it("sem minuta, a Estrutura GeraDocs, sem escolha nem textos guardados", async () => {
    const { abrirDocumento } = await carregarClienteLimpo()

    const documento = await abrirDocumento(PROCESSO, "ETP")

    expect(documento.estrutura).toEqual({ titulo: "Estrutura GeraDocs (Lei 14.133/21)" })
    expect(documento.modelos).toEqual([])
    expect(documento.escolhaDeModeloPendente).toBe(false)
    expect(documento.retificacaoExigida).toBe(false)
    expect(documento.textosDeOutroModelo).toEqual([])
    expect(documento.justificativaDoModelo).toEqual({ pedida: false })
    expect(documento.versaoMaisNova).toBeUndefined()
    expect(documento.secoes[0]?.numero).toBeUndefined()
  })

  it("a prévia e a troca falam com as rotas do modelo", async () => {
    let pedido: { metodo: string; url: string; corpo?: unknown } | undefined
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/documents/:tipo/structure-model/preview`, ({ request }) => {
        pedido = { metodo: "GET", url: request.url }
        return HttpResponse.json({
          kept: ["Do Objeto"],
          merged: [],
          blank: ["Dos Recursos"],
          unplaced: ["Da Dotação"],
          restored: ["Da Habilitação"],
        })
      }),
      http.put(`${urlDaApi}/procurement-processes/:id/documents/:tipo/structure-model`, async ({ request }) => {
        pedido = { metodo: "PUT", url: request.url, corpo: await request.json() }
        return HttpResponse.json(comMinuta)
      }),
    )
    const { previaDaTrocaDeModelo, trocarModeloDoDocumento } = await carregarClienteLimpo()

    expect(await previaDaTrocaDeModelo(PROCESSO, "Edital", "AGU-EDITAL-TP")).toEqual({
      mantidas: ["Do Objeto"],
      reunidas: [],
      emBranco: ["Dos Recursos"],
      semLugar: ["Da Dotação"],
      restauradas: ["Da Habilitação"],
    })
    expect(pedido?.url).toContain("/documents/EDITAL/structure-model/preview?code=AGU-EDITAL-TP")

    const trocado = await trocarModeloDoDocumento(PROCESSO, "Edital", "AGU-EDITAL-TP")
    expect(pedido).toMatchObject({ metodo: "PUT", corpo: { code: "AGU-EDITAL-TP" } })
    expect(trocado.estrutura.codigoDoModelo).toBe("AGU-EDITAL-PC")
  })
})

describe("propostas de IA (ADR-066)", () => {
  it("o rascunho traz o id da proposta, para salvar ou rejeitar depois", async () => {
    servidor.use(
      http.post(`${urlDaApi}/procurement-processes/:id/documents/:tipo/sections/:secao/ai-draft-with-sources`, () =>
        HttpResponse.json({ documentType: "ETP", sectionCode: "4", content: "Texto.", proposalId: "p-1" }),
      ),
    )
    const { gerarRascunhoDaSecaoComFontes } = await carregarClienteLimpo()

    expect((await gerarRascunhoDaSecaoComFontes(PROCESSO, "ETP", "4", "")).proposalId).toBe("p-1")
  })

  it("a redação com orientação também devolve o id da proposta", async () => {
    servidor.use(
      http.post(`${urlDaApi}/procurement-processes/:id/documents/:tipo/sections/:secao/ai-draft-with-sources`, () =>
        HttpResponse.json({ documentType: "ETP", sectionCode: "1", content: "Texto.", proposalId: "p-2" }),
      ),
    )
    const { gerarRascunhoDaSecaoComFontes } = await carregarClienteLimpo()

    expect(
      (await gerarRascunhoDaSecaoComFontes(PROCESSO, "ETP", "1", "", "Ênfase nas escolas rurais.")).proposalId,
    ).toBe("p-2")
  })

  it("salvar a seção leva a proposta de onde o texto veio, e só quando veio de uma", async () => {
    const corpos: Record<string, unknown>[] = []
    servidor.use(
      http.put(`${urlDaApi}/procurement-processes/:id/documents/:tipo/sections/:secao`, async ({ request }) => {
        corpos.push((await request.json()) as Record<string, unknown>)
        return HttpResponse.json(documentoApi)
      }),
    )
    const { salvarSecao } = await carregarClienteLimpo()

    await salvarSecao(PROCESSO, "ETP", "1", "Texto.", undefined, "p-1")
    await salvarSecao(PROCESSO, "ETP", "1", "Texto.")

    expect(corpos[0]).toMatchObject({ content: "Texto.", aiProposalId: "p-1" })
    expect(corpos[1]).not.toHaveProperty("aiProposalId")
  })

  it("completar pede o modo COMPLETE e as sugestões da IA voltam à parte do texto (ADR 188)", async () => {
    let corpo: Record<string, unknown> | undefined
    servidor.use(
      http.post(
        `${urlDaApi}/procurement-processes/:id/documents/:tipo/sections/:secao/ai-draft-with-sources`,
        async ({ request }) => {
          corpo = (await request.json()) as Record<string, unknown>
          return HttpResponse.json({
            documentType: "ETP", sectionCode: "3", content: "Festa.\n- 150 mesas.", proposalId: "p-3",
            suggestions: ["150 mesas."],
            missingData: [{ what: "Convidados", why: "define as mesas", who: "cerimonial", where: "lista" }],
          })
        },
      ),
    )
    const { gerarRascunhoDaSecaoComFontes } = await carregarClienteLimpo()

    const rascunho = await gerarRascunhoDaSecaoComFontes(PROCESSO, "ETP", "3", "Festa.", undefined, "completar")

    expect(corpo).toMatchObject({ draft: "Festa.", mode: "COMPLETE" })
    expect(rascunho.sugestoes).toEqual(["150 mesas."])
    // O que só o órgão sabe vem fora do texto (decisão 202).
    expect(rascunho.dadosQueFaltam).toEqual([
      { dado: "Convidados", porQue: "define as mesas", quemInforma: "cerimonial", ondeAchar: "lista" },
    ])
  })

  it("melhorar pede o modo REVIEW", async () => {
    let corpo: unknown
    servidor.use(
      http.post(
        `${urlDaApi}/procurement-processes/:id/documents/:tipo/sections/:secao/ai-draft-with-sources`,
        async ({ request }) => {
          corpo = await request.json()
          return HttpResponse.json({ documentType: "ETP", sectionCode: "3", content: "Festa.", proposalId: "p-3" })
        },
      ),
    )
    const { gerarRascunhoDaSecaoComFontes } = await carregarClienteLimpo()
    await gerarRascunhoDaSecaoComFontes(PROCESSO, "ETP", "3", "Festa.", undefined, "melhorar")
    expect(corpo).toMatchObject({ draft: "Festa.", mode: "REVIEW" })
  })

  it("salvar leva as sugestões conferidas, e a seção traz as que faltam conferir (ADR 188)", async () => {
    const corpos: Record<string, unknown>[] = []
    servidor.use(
      http.put(`${urlDaApi}/procurement-processes/:id/documents/:tipo/sections/:secao`, async ({ request }) => {
        corpos.push((await request.json()) as Record<string, unknown>)
        return HttpResponse.json({
          ...documentoApi,
          sections: documentoApi.sections.map((secao, i) => (i === 0 ? { ...secao, aiSuggestions: ["300 cadeiras."] } : secao)),
        })
      }),
    )
    const { salvarSecao } = await carregarClienteLimpo()

    const documento = await salvarSecao(PROCESSO, "ETP", "1", "Texto.", undefined, undefined, [], ["150 mesas."])
    await salvarSecao(PROCESSO, "ETP", "1", "Texto.")

    expect(corpos[0]).toMatchObject({ confirmedSuggestions: ["150 mesas."] })
    expect(corpos[1]).not.toHaveProperty("confirmedSuggestions")
    expect(documento.secoes[0]?.sugestoesDaIa).toEqual(["300 cadeiras."])
    expect(documento.secoes[1]).not.toHaveProperty("sugestoesDaIa")
  })

  it("lê o estado das seções do ETP e manda a aprovação e a validação técnica (ADR-191 do back-end)", async () => {
    const corpos: Record<string, unknown>[] = []
    const verificadas = [
      { state: "VALIDATED", issues: [], reopenedBy: [] },
      {
        state: "PENDING_ORGANIZATION_DATA",
        issues: [{ kind: "UNFILLED_FIELD", passage: "[data]", message: "Preencha." }, { kind: "MISSING_DATA", message: "Informe." },
          { kind: "UNCONFIRMED_SUGGESTION", passage: "150 mesas", message: "Confira." }],
        reopenedBy: ["1"],
        technicalReview: "Setor de TI",
      },
    ]
    const resposta = (objectIssue: string | null) => ({
      ...documentoApi,
      sections: [secaoApi("1", 1, true, "Texto."), secaoApi("2", 2, false, "Texto [data].")].map((secao, i) => ({
        ...secao,
        verification: verificadas[i],
      })),
      verification: { complete: false, conclusion: "NOT_DEMONSTRATED", objectIssue, pending: [] },
    })
    servidor.use(
      http.put(`${urlDaApi}/procurement-processes/:id/documents/:tipo/sections/:secao`, async ({ request }) => {
        corpos.push((await request.json()) as Record<string, unknown>)
        return HttpResponse.json(resposta(corpos.length === 1 ? "O objeto não corresponde." : null))
      }),
    )
    const { salvarSecao } = await carregarClienteLimpo()

    const documento = await salvarSecao(PROCESSO, "ETP", "1", "Texto.", undefined, undefined, [], [], { aprovar: true })
    const semObjeto = await salvarSecao(PROCESSO, "ETP", "1", "Texto.", undefined, undefined, [], [], { validacaoTecnica: "", dadosResolvidos: ["Convidados"] })

    expect(corpos[0]).toMatchObject({ approve: true })
    expect(corpos[0]).not.toHaveProperty("technicalReview")
    expect(corpos[0]).not.toHaveProperty("resolvedData")
    expect(corpos[1]).toMatchObject({ technicalReview: "", resolvedData: ["Convidados"] })
    expect(corpos[1]).not.toHaveProperty("approve")
    expect(documento.verificacao).toEqual({ completo: false, objeto: "O objeto não corresponde." })
    expect(semObjeto.verificacao).toEqual({ completo: false })
    // Escrita, mas à espera de dado: não conta como concluída.
    expect(documento.secoes.map((secao) => secao.status)).toEqual(["Completo", "Em revisão"])
    expect(documento.secoes[1]?.verificacao).toEqual({
      estado: "PENDING_ORGANIZATION_DATA",
      motivos: [{ trecho: "[data]", mensagem: "Preencha." }, { mensagem: "Informe." },
        { trecho: "150 mesas", mensagem: "Confira.", sugestaoDaIa: true }],
      reabertaPor: ["1"],
      validacaoTecnica: "Setor de TI",
    })
  })

  it("lê a proposta pendente da seção e devolve nada quando não há (204)", async () => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/documents/:tipo/sections/:secao/ai-proposal`, ({ params }) =>
        params.secao === "4"
          ? HttpResponse.json({
              documentType: "ETP", sectionCode: "4", content: "Rascunho pendente.", proposalId: "p-9",
              missingFacts: ["Sem histórico de consumo."], warnings: [],
              evidence: [{ source: "DFD", fact: "1.200 pacotes" }], guidanceWarnings: [],
            })
          : new HttpResponse(null, { status: 204 }),
      ),
    )
    const { lerPropostaPendenteDaSecao } = await carregarClienteLimpo()

    expect(await lerPropostaPendenteDaSecao(PROCESSO, "ETP", "4")).toEqual({
      proposalId: "p-9", content: "Rascunho pendente.", missingFacts: ["Sem histórico de consumo."], warnings: [],
      evidence: [{ source: "DFD", fact: "1.200 pacotes" }], guidanceWarnings: [],
    })
    expect(await lerPropostaPendenteDaSecao(PROCESSO, "ETP", "1")).toBeNull()
  })

  it("uma proposta restaurada sem lacunas, avisos nem evidências volta com listas vazias", async () => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/documents/:tipo/sections/:secao/ai-proposal`, () =>
        HttpResponse.json({ content: "Só o texto.", proposalId: "p-3" }),
      ),
    )
    const { lerPropostaPendenteDaSecao } = await carregarClienteLimpo()

    expect(await lerPropostaPendenteDaSecao(PROCESSO, "ETP", "4")).toEqual({
      proposalId: "p-3", content: "Só o texto.", missingFacts: [], warnings: [], evidence: [], guidanceWarnings: [],
    })
  })

  it("rejeitar manda o motivo só quando há motivo", async () => {
    const corpos: Record<string, unknown>[] = []
    servidor.use(
      http.post(
        `${urlDaApi}/procurement-processes/:id/documents/:tipo/sections/:secao/ai-proposals/:proposta/reject`,
        async ({ request }) => {
          corpos.push((await request.json()) as Record<string, unknown>)
          return new HttpResponse(null, { status: 204 })
        },
      ),
    )
    const { rejeitarPropostaDeIa } = await carregarClienteLimpo()

    await rejeitarPropostaDeIa(PROCESSO, "ETP", "4", "p-1", "  Não reflete a necessidade.  ")
    await rejeitarPropostaDeIa(PROCESSO, "ETP", "4", "p-2")

    expect(corpos).toEqual([{ reason: "Não reflete a necessidade." }, {}])
  })
})

describe("quando o servidor recusa a geração por IA", () => {
  const rotaDaGeracao = `${urlDaApi}/procurement-processes/:id/documents/:tipo/sections/:secao/ai-draft-with-sources`

  function recusa(status: number, code: string, detail: string, cabecalhos?: Record<string, string>) {
    servidor.use(
      http.post(
        rotaDaGeracao,
        () =>
          HttpResponse.json(
            { title: "Recusada", status, detail, code },
            { status, headers: { "Content-Type": "application/problem+json", ...cabecalhos } },
          ),
      ),
    )
  }

  it("geração em andamento (429): a mensagem do servidor chega inteira, com o código para a tela decidir", async () => {
    recusa(429, "AI_BUSY", "Já existe uma geração em andamento para esta seção. Aguarde alguns segundos.", {
      "Retry-After": "3",
    })
    const { gerarRascunhoDaSecaoComFontes } = await carregarClienteLimpo()

    await expect(gerarRascunhoDaSecaoComFontes(PROCESSO, "ETP", "1", "Texto.")).rejects.toMatchObject({
      status: 429,
      code: "AI_BUSY",
      message: "Já existe uma geração em andamento para esta seção. Aguarde alguns segundos.",
    })
  })

  it("teto do mês esgotado (402) e IA não configurada (503) também chegam com o código e o motivo", async () => {
    const { gerarRascunhoDaSecaoComFontes } = await carregarClienteLimpo()

    recusa(402, "AI_BUDGET_EXHAUSTED", "O teto de IA do mês acabou. A escrita manual segue disponível.")
    await expect(gerarRascunhoDaSecaoComFontes(PROCESSO, "ETP", "1", "")).rejects.toMatchObject({
      status: 402,
      code: "AI_BUDGET_EXHAUSTED",
      message: expect.stringContaining("escrita manual"),
    })

    recusa(503, "AI_PROVIDER_NOT_CONFIGURED", "A IA não está configurada neste ambiente.")
    await expect(gerarRascunhoDaSecaoComFontes(PROCESSO, "ETP", "1", "")).rejects.toMatchObject({
      status: 503,
      code: "AI_PROVIDER_NOT_CONFIGURED",
    })
  })

  it("o 429 da geração não é tratado como bloqueio de login nem derruba a sessão", async () => {
    recusa(429, "AI_BUSY", "Já existe uma geração em andamento.")
    const { gerarRascunhoDaSecaoComFontes } = await carregarClienteLimpo()

    const erro = await gerarRascunhoDaSecaoComFontes(PROCESSO, "ETP", "1", "").catch((falha: unknown) => falha)

    expect(erro).toMatchObject({ status: 429 })
    // Quem pediu continua autenticado: o servidor só pede para esperar.
    servidor.use(
      http.post(rotaDaGeracao, () => HttpResponse.json({ documentType: "ETP", sectionCode: "1", content: "Texto." })),
    )
    expect(await gerarRascunhoDaSecaoComFontes(PROCESSO, "ETP", "1", "")).toMatchObject({ content: "Texto." })
  })
})

describe("a divisão do documento feito fora (ADR-107 e ADR-129)", () => {
  const rotaDaDivisao = `${urlDaApi}/procurement-processes/${PROCESSO}/documents/TR/external-versions/2/segmentation`

  const propostaApi = {
    documentType: "TR",
    revision: 2,
    structureTitle: "Termo de Referência",
    modelCode: "AGU-TR-SERVICOS",
    modelVersion: "2026-05",
    text: "PREFEITURA\n1. CONDIÇÕES\nTexto\nAssinado\n5. FORO\nForo",
    sections: [],
    segments: [
      { kind: "UNPLACED", start: 0, end: 11, block: 0, reason: "PREAMBLE" },
      { kind: "SECTION", start: 11, end: 29, block: 1, heading: "1. CONDIÇÕES", sectionCode: "TS01", matchedBy: "TITLE" },
      { kind: "STAMP", start: 29, end: 38, block: 0 },
      { kind: "UNPLACED", start: 38, end: 50, block: 2, heading: "5. FORO", reason: "NO_SECTION" },
      { kind: "UNPLACED", start: 50, end: 50, block: 3, reason: "SECTION_TAKEN" },
      { kind: "UNPLACED", start: 50, end: 50, block: 4, reason: "DIVERGENT" },
      { kind: "UNPLACED", start: 50, end: 50, block: 5, reason: "AMBIGUOUS" },
    ],
    documentSections: [
      { code: "TS01", title: "Condições Gerais", anchor: true, written: false },
      { code: "AH-1", title: "Observações", anchor: false, written: true },
    ],
    warnings: [
      {
        key: "v0:INTERNAL_PENDING:abc",
        kind: "INTERNAL_PENDING",
        kindLabel: "Pendência interna",
        pending: true,
        start: 12,
        end: 20,
        subject: "verificar",
        sentence: "Verificar com o setor.",
      },
    ],
  }

  it("a proposta pede a minuta escolhida e traduz trechos e seções", async () => {
    let pedido = ""
    servidor.use(
      http.post(rotaDaDivisao, ({ request }) => {
        pedido = request.url
        return HttpResponse.json(propostaApi)
      }),
    )
    const { proporDivisao } = await carregarClienteLimpo()

    const proposta = await proporDivisao(PROCESSO, "TR", 2, "AGU-TR-SERVICOS")

    expect(new URL(pedido).searchParams.get("modelCode")).toBe("AGU-TR-SERVICOS")
    expect(proposta).toEqual({
      tipo: "TR",
      revisao: 2,
      estrutura: "Termo de Referência",
      codigoDoModelo: "AGU-TR-SERVICOS",
      texto: propostaApi.text,
      trechos: [
        { inicio: 0, fim: 11, bloco: 0, tipo: "sem-lugar", motivo: "preambulo" },
        { inicio: 11, fim: 29, bloco: 1, tipo: "secao", titulo: "1. CONDIÇÕES", secao: "TS01" },
        { inicio: 29, fim: 38, bloco: 0, tipo: "carimbo" },
        { inicio: 38, fim: 50, bloco: 2, tipo: "sem-lugar", titulo: "5. FORO", motivo: "sem-secao" },
        { inicio: 50, fim: 50, bloco: 3, tipo: "sem-lugar", motivo: "secao-ocupada" },
        { inicio: 50, fim: 50, bloco: 4, tipo: "sem-lugar", motivo: "divergente" },
        { inicio: 50, fim: 50, bloco: 5, tipo: "sem-lugar", motivo: "empate" },
      ],
      secoes: [
        { codigo: "TS01", titulo: "Condições Gerais", ancora: true, escrita: false },
        { codigo: "AH-1", titulo: "Observações", ancora: false, escrita: true },
      ],
      avisos: [
        {
          chave: "v0:INTERNAL_PENDING:abc",
          tipo: "pendencia",
          tipoRotulo: "Pendência interna",
          vaiAoPainel: true,
          assunto: "verificar",
          frase: "Verificar com o setor.",
        },
      ],
    })
  })

  it("sem minuta escolhida, a proposta vai sem consulta e sem o código do modelo", async () => {
    let pedido = ""
    servidor.use(
      http.post(rotaDaDivisao, ({ request }) => {
        pedido = request.url
        return HttpResponse.json({ ...propostaApi, modelCode: undefined, modelVersion: undefined })
      }),
    )
    const { proporDivisao } = await carregarClienteLimpo()

    const proposta = await proporDivisao(PROCESSO, "TR", 2)

    expect(new URL(pedido).search).toBe("")
    expect(proposta).not.toHaveProperty("codigoDoModelo")
  })

  it("a confirmação manda cada destino no vocabulário do contrato e devolve o documento", async () => {
    let corpo: unknown
    servidor.use(
      http.put(rotaDaDivisao, async ({ request }) => {
        corpo = await request.json()
        return HttpResponse.json({ ...documentoApi, documentType: "TR" })
      }),
    )
    const { confirmarDivisao } = await carregarClienteLimpo()

    const documento = await confirmarDivisao(PROCESSO, "TR", 2, {
      codigoDoModelo: "AGU-TR-SERVICOS",
      substituir: true,
      destinos: [
        { bloco: 0, destino: { tipo: "fora" } },
        { bloco: 1, destino: { tipo: "secao", secao: "TS01" } },
        { bloco: 2, destino: { tipo: "nova", ancora: "TS01" } },
      ],
    })

    expect(corpo).toEqual({
      modelCode: "AGU-TR-SERVICOS",
      replaceExisting: true,
      choices: [
        { block: 0, destination: "OUT" },
        { block: 1, destination: "SECTION", sectionCode: "TS01" },
        { block: 2, destination: "NEW_SECTION", anchorSectionCode: "TS01" },
      ],
    })
    expect(documento.tipo).toBe("TR")
  })

  it("sem minuta, a confirmação não manda o código; a recusa do servidor chega com o código dela", async () => {
    let corpo: unknown
    servidor.use(
      http.put(rotaDaDivisao, async ({ request }) => {
        corpo = await request.json()
        return HttpResponse.json(
          { status: 409, code: "SECTIONS_ALREADY_WRITTEN", detail: "As seções Observações já têm texto." },
          { status: 409 },
        )
      }),
    )
    const { confirmarDivisao } = await carregarClienteLimpo()

    await expect(
      confirmarDivisao(PROCESSO, "TR", 2, { substituir: false, destinos: [{ bloco: 0, destino: { tipo: "fora" } }] }),
    ).rejects.toMatchObject({ status: 409, code: "SECTIONS_ALREADY_WRITTEN" })
    expect(corpo).toEqual({ replaceExisting: false, choices: [{ block: 0, destination: "OUT" }] })
  })

  it("as partes do texto antes do primeiro título vão com o começo de cada uma (ADR-110)", async () => {
    let corpo: unknown
    servidor.use(
      http.put(rotaDaDivisao, async ({ request }) => {
        corpo = await request.json()
        return HttpResponse.json({ ...documentoApi, documentType: "TR" })
      }),
    )
    const { confirmarDivisao } = await carregarClienteLimpo()

    await confirmarDivisao(PROCESSO, "TR", 2, {
      substituir: false,
      destinos: [
        { bloco: 0, destino: { tipo: "fora" } },
        { bloco: 0, inicio: 20, destino: { tipo: "secao", secao: "TS01" } },
        { bloco: 0, inicio: 40, destino: { tipo: "nova", ancora: "TS01" } },
        { bloco: 0, inicio: 60, destino: { tipo: "fora" } },
      ],
    })

    expect(corpo).toEqual({
      replaceExisting: false,
      choices: [
        { block: 0, destination: "OUT" },
        { block: 0, start: 20, destination: "SECTION", sectionCode: "TS01" },
        { block: 0, start: 40, destination: "NEW_SECTION", anchorSectionCode: "TS01" },
        { block: 0, start: 60, destination: "OUT" },
      ],
    })
  })
})

describe("sugestão da IA na divisão (ADR-110 do back-end)", () => {
  const rotaDaIa = `${urlDaApi}/procurement-processes/${PROCESSO}/documents/TR/external-versions/2/segmentation/ai`

  it("a prévia traz o que iria, com os dados que a máscara tira, e a minuta na consulta", async () => {
    let consulta = ""
    servidor.use(
      http.post(`${rotaDaIa}/preview`, ({ request }) => {
        consulta = new URL(request.url).search
        return HttpResponse.json({
          revision: 2,
          calls: 1,
          maxCalls: 3,
          maxCallLength: 60000,
          blocks: [
            {
              block: 0,
              start: 0,
              end: 50,
              length: 48,
              detections: [
                { kind: "CPF", value: "111.444.777-35" },
                { kind: "EMAIL", value: "a@b.com.br" },
                { kind: "PHONE", value: "(27) 3333-4444" },
                { kind: "OAB", value: "OAB/ES 12.345" },
              ],
            },
            { block: 3, heading: "5. DO FORO", start: 90, end: 120, length: 30, detections: [] },
          ],
          leftOut: [3],
        })
      }),
    )
    const { previaDaIaNaDivisao } = await carregarClienteLimpo()

    const previa = await previaDaIaNaDivisao(PROCESSO, "TR", 2, "AGU-TR-SERVICOS")

    expect(consulta).toBe("?modelCode=AGU-TR-SERVICOS")
    expect(previa).toEqual({
      revisao: 2,
      chamadas: 1,
      maxChamadas: 3,
      tamanhoDaChamada: 60000,
      blocos: [
        {
          bloco: 0,
          inicio: 0,
          fim: 50,
          tamanho: 48,
          dados: [
            { tipo: "cpf", valor: "111.444.777-35" },
            { tipo: "email", valor: "a@b.com.br" },
            { tipo: "telefone", valor: "(27) 3333-4444" },
            { tipo: "oab", valor: "OAB/ES 12.345" },
          ],
        },
        { bloco: 3, titulo: "5. DO FORO", inicio: 90, fim: 120, tamanho: 30, dados: [] },
      ],
      foraDoEnvio: [3],
    })
  })

  it("o envio leva a ciência e os trechos tirados, e traz as sugestões no formato da conferência", async () => {
    const corpos: unknown[] = []
    servidor.use(
      http.post(`${rotaDaIa}/suggestions`, async ({ request }) => {
        corpos.push(await request.json())
        return HttpResponse.json({
          revision: 2,
          suggestions: [
            { block: 0, destination: "OUT", reason: "Cabeçalho." },
            { block: 0, start: 30, destination: "SECTION", sectionCode: "TS01", reason: "Necessidade." },
            { block: 3, destination: "SECTION", sectionCode: "TS02", reason: "Foro." },
          ],
          sent: [0, 3],
          leftOut: [],
          truncated: [3],
          unplaced: [
            { block: 0, start: 40, cause: "NOT_READ" },
            { block: 5, cause: "SUBJECT_CONFLICT" },
          ],
        })
      }),
    )
    const { sugerirDivisaoComIa } = await carregarClienteLimpo()

    const resultado = await sugerirDivisaoComIa(PROCESSO, "TR", 2, {
      codigoDoModelo: "AGU-TR-SERVICOS",
      tirados: [5],
      ciencia: true,
    })
    await sugerirDivisaoComIa(PROCESSO, "TR", 2, { tirados: [], ciencia: false })

    expect(corpos).toEqual([
      { modelCode: "AGU-TR-SERVICOS", excludedBlocks: [5], acknowledged: true },
      { excludedBlocks: [], acknowledged: false },
    ])
    expect(resultado).toEqual({
      revisao: 2,
      sugestoes: [
        { bloco: 0, destino: { tipo: "fora" }, motivo: "Cabeçalho." },
        { bloco: 0, inicio: 30, destino: { tipo: "secao", secao: "TS01" }, motivo: "Necessidade." },
        { bloco: 3, destino: { tipo: "secao", secao: "TS02" }, motivo: "Foro." },
      ],
      enviados: [0, 3],
      foraDoEnvio: [],
      cortados: [3],
      paraColocar: [
        { bloco: 0, inicio: 40, causa: "nao_lido" },
        { bloco: 5, causa: "assunto_de_outra" },
      ],
    })
  })

  it("a recusa do servidor chega com o código dela", async () => {
    servidor.use(
      http.post(`${rotaDaIa}/suggestions`, () =>
        HttpResponse.json({ status: 503, code: "AI_PROVIDER_UNAVAILABLE", detail: "Sem IA." }, { status: 503 }),
      ),
    )
    const { sugerirDivisaoComIa } = await carregarClienteLimpo()
    await expect(sugerirDivisaoComIa(PROCESSO, "TR", 2, { tirados: [], ciencia: true })).rejects.toMatchObject({
      status: 503,
    })
  })
})
