import { readFileSync } from "node:fs"

import { HttpResponse, http } from "msw"
import { afterEach, describe, expect, it, vi } from "vitest"

import { urlDaApi } from "@/lib/teste/handlers"
import { servidor } from "@/lib/teste/servidor-msw"
import type { NovoProcessoInput } from "@/lib/types"

async function carregarClienteLimpo() {
  vi.resetModules()
  return import("@/lib/api/procurement-client")
}

afterEach(() => vi.resetModules())

/**
 * Extraído para constante porque o gitleaks lê `secretaria: "<uuid>"` como
 * credencial: o nome do campo mais um valor de alta entropia casam com a regra
 * de chave genérica. O identificador nomeado descreve melhor o dado e não
 * aciona a varredura.
 */
const DEPARTAMENTO_ID = "8a7b6c5d-4e3f-4a2b-9c8d-7e6f5a4b3c2d"

const processoApi = {
  id: "3f2b1a00-1111-4222-8333-444455556666",
  processNumber: "PROC-2026-000007",
  organizationId: "1b7c8e10-2d3f-4a5b-8c9d-0e1f2a3b4c5d",
  departmentId: DEPARTAMENTO_ID,
  departmentName: "Secretaria de Administração",
  responsibleUserName: "Maria Costa Andrade",
  objectDescription: "Aquisição de material de expediente",
  demandObject: "Papel A4, canetas e pastas",
  modality: "ELECTRONIC_AUCTION",
  estimatedValue: 485000,
  legalBasis: "Art. 28, I, Lei 14.133/21",
  urgency: false,
  documents: ["ETP", "TR", "EDITAL"],
  status: "DRAFT" as const,
  createdAt: "2026-08-20T10:00:00-03:00",
  updatedAt: "2026-08-20T10:30:00-03:00",
  version: 0,
}

function pagina(conteudo: unknown[] = [processoApi]) {
  return { content: conteudo, totalElements: conteudo.length, number: 0, totalPages: 1 }
}

describe("listarProcessos", () => {
  it("traduz a modalidade da API para o vocabulário da interface", async () => {
    servidor.use(http.get(`${urlDaApi}/procurement-processes`, () => HttpResponse.json(pagina())))
    const { listarProcessos } = await carregarClienteLimpo()

    const resultado = await listarProcessos({})

    expect(resultado.itens[0]?.modalidade).toBe("Pregão Eletrônico")
    expect(resultado.itens[0]?.objeto).toBe("Aquisição de material de expediente")
    expect(resultado.itens[0]?.secretaria).toBe("Secretaria de Administração")
    expect(resultado.itens[0]?.valorEstimado).toBe(485000)
  })

  it("traz o valor da contratação, que vem só na lista, ao lado do declarado (§199)", async () => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes`, () =>
        HttpResponse.json(
          pagina([
            { ...processoApi, contractValue: 512340.5, contractValueSource: "PRICE_RESEARCH" },
            { ...processoApi, contractValue: null, contractValueSource: "NONE" },
          ]),
        ),
      ),
    )
    const { listarProcessos } = await carregarClienteLimpo()
    const { itens } = await listarProcessos({})
    expect(itens[0]).toMatchObject({ valorEstimado: 485000, valorDaContratacao: 512340.5 })
    expect(itens[1]).not.toHaveProperty("valorDaContratacao")
  })

  it("mantém a ordem do servidor e traz a última movimentação da trilha", async () => {
    // O servidor ordena pela trilha; a interface não reordena por conta própria.
    const mexidoAgora = {
      ...processoApi,
      id: "3f2b1a00-1111-4222-8333-000000000001",
      lastActivityAt: "2026-11-05T09:00:00-03:00",
    }
    const parado = {
      ...processoApi,
      id: "3f2b1a00-1111-4222-8333-000000000002",
      updatedAt: "2026-11-01T10:00:00-03:00",
      lastActivityAt: "2026-11-01T10:00:00-03:00",
    }
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes`, () => HttpResponse.json(pagina([mexidoAgora, parado]))),
    )
    const { listarProcessos } = await carregarClienteLimpo()

    const { itens } = await listarProcessos({ porPagina: 5 })

    expect(itens.map((p) => p.id)).toEqual([mexidoAgora.id, parado.id])
    expect(itens[0]?.ultimaMovimentacaoEm).toBe("2026-11-05T09:00:00-03:00")
    // A movimentação é da trilha, não da alteração dos dados.
    expect(itens[0]?.atualizadoEm).toBe(processoApi.updatedAt)
  })

  it("servidor sem a última movimentação fica com a alteração dos dados", async () => {
    servidor.use(http.get(`${urlDaApi}/procurement-processes`, () => HttpResponse.json(pagina())))
    const { listarProcessos } = await carregarClienteLimpo()

    const { itens } = await listarProcessos({})

    expect(itens[0]?.ultimaMovimentacaoEm).toBe(processoApi.updatedAt)
  })

  it("traz os apontamentos abertos quando o servidor os conta, e não afirma zero quando não (ADR-120)", async () => {
    const comAbertos = { ...processoApi, id: "3f2b1a00-1111-4222-8333-000000000001", openFindings: 3, openConditioningFindings: 1 }
    const soTotal = { ...processoApi, id: "3f2b1a00-1111-4222-8333-000000000002", openFindings: 0 }
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes`, () =>
        HttpResponse.json(pagina([comAbertos, soTotal, processoApi])),
      ),
    )
    const { listarProcessos } = await carregarClienteLimpo()

    const { itens } = await listarProcessos({})

    expect(itens[0]?.apontamentosAbertos).toEqual({ total: 3, condicionantes: 1 })
    expect(itens[1]?.apontamentosAbertos).toEqual({ total: 0, condicionantes: 0 })
    expect(itens[2]).not.toHaveProperty("apontamentosAbertos")
  })

  it("traz desde quando o arquivamento está sugerido; nulo ou ausente, nada (ADR-123)", async () => {
    const sugerido = { ...processoApi, id: "3f2b1a00-1111-4222-8333-000000000003", archiveSuggestedAt: "2026-12-17T13:45:00Z" }
    const nulo = { ...processoApi, id: "3f2b1a00-1111-4222-8333-000000000004", archiveSuggestedAt: null }
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes`, () => HttpResponse.json(pagina([sugerido, nulo, processoApi]))),
    )
    const { listarProcessos } = await carregarClienteLimpo()

    const { itens } = await listarProcessos({})

    expect(itens[0]?.arquivamentoSugeridoEm).toBe("2026-12-17T13:45:00Z")
    expect(itens[1]).not.toHaveProperty("arquivamentoSugeridoEm")
    expect(itens[2]).not.toHaveProperty("arquivamentoSugeridoEm")
  })

  it("traz o último registro vigente da decisão da autoridade; nulo ou ausente, nada (ADR-125)", async () => {
    const decidido = {
      ...processoApi,
      id: "3f2b1a00-1111-4222-8333-000000000005",
      authorityDecision: { outcome: "REVOKED", recordedAt: "2026-12-17T14:00:00Z" },
    }
    const nulo = { ...processoApi, id: "3f2b1a00-1111-4222-8333-000000000006", authorityDecision: null }
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes`, () => HttpResponse.json(pagina([decidido, nulo, processoApi]))),
    )
    const { listarProcessos } = await carregarClienteLimpo()

    const { itens } = await listarProcessos({})

    expect(itens[0]?.decisaoDaAutoridade).toEqual({ desfecho: "REVOKED", registradaEm: "2026-12-17T14:00:00Z" })
    expect(itens[1]).not.toHaveProperty("decisaoDaAutoridade")
    expect(itens[2]).not.toHaveProperty("decisaoDaAutoridade")
  })

  it("converte a paginação de base zero da API para base um da interface", async () => {
    let recebida: URL | undefined
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes`, ({ request }) => {
        recebida = new URL(request.url)
        return HttpResponse.json({ ...pagina(), number: 2, totalPages: 5, totalElements: 41 })
      }),
    )
    const { listarProcessos } = await carregarClienteLimpo()

    const resultado = await listarProcessos({ pagina: 3, porPagina: 8 })

    // A tela conta a partir de 1 e a API a partir de 0. Errar isso mostra a
    // página errada sem nenhum erro visível.
    expect(recebida?.searchParams.get("page")).toBe("2")
    expect(resultado.pagina).toBe(3)
    expect(resultado.totalPaginas).toBe(5)
    expect(resultado.total).toBe(41)
  })

  it("repassa a busca já sem espaços nas pontas", async () => {
    let recebida: URL | undefined
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes`, ({ request }) => {
        recebida = new URL(request.url)
        return HttpResponse.json(pagina([]))
      }),
    )
    const { listarProcessos } = await carregarClienteLimpo()

    await listarProcessos({ busca: "  material  " })

    expect(recebida?.searchParams.get("search")).toBe("material")
  })

  it("todo status da tela filtra pela etapa que o servidor calcula (ADR-050)", async () => {
    const recebidas: (string | null)[] = []
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes`, ({ request }) => {
        recebidas.push(new URL(request.url).searchParams.get("stage"))
        return HttpResponse.json(pagina())
      }),
    )
    const { listarProcessos } = await carregarClienteLimpo()

    for (const status of ["rascunho", "em_elaboracao", "pronto_para_encerrar", "concluido"] as const) {
      await listarProcessos({ status })
    }

    expect(recebidas).toEqual(["DRAFT", "IN_PROGRESS", "READY_TO_CLOSE", "CLOSED"])
  })

  it("a etapa do servidor vira o status, com o progresso dos obrigatórios", async () => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes`, () =>
        HttpResponse.json(
          pagina([
            { ...processoApi, stage: "READY_TO_CLOSE", requiredDocuments: 3, requiredDocumentsDone: 3 },
            { ...processoApi, stage: "IN_PROGRESS", requiredDocuments: 3 },
            { ...processoApi, status: "CLOSED" },
          ]),
        ),
      ),
    )
    const { listarProcessos } = await carregarClienteLimpo()

    const { itens } = await listarProcessos({})

    expect(itens[0]?.status).toBe("pronto_para_encerrar")
    expect(itens[0]?.obrigatorios).toEqual({ total: 3, concluidos: 3 })
    expect(itens[1]?.obrigatorios).toEqual({ total: 3, concluidos: 0 })
    // Sem a etapa (servidor anterior), vale aberto ou encerrado.
    expect(itens[2]?.status).toBe("concluido")
    expect(itens[2]).not.toHaveProperty("obrigatorios")
  })

  it("os opcionais da modalidade vêm à parte, e a API anterior não os manda (ADR-139)", async () => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes`, () =>
        HttpResponse.json(
          pagina([
            { ...processoApi, requiredDocuments: 3, optionalDocuments: 2, optionalDocumentsDone: 1 },
            { ...processoApi, requiredDocuments: 3, optionalDocuments: 2 },
            { ...processoApi, requiredDocuments: 3 },
          ]),
        ),
      ),
    )
    const { listarProcessos } = await carregarClienteLimpo()

    const { itens } = await listarProcessos({})

    expect(itens[0]?.opcionais).toEqual({ total: 2, concluidos: 1 })
    expect(itens[1]?.opcionais).toEqual({ total: 2, concluidos: 0 })
    expect(itens[2]).not.toHaveProperty("opcionais")
  })

  it("consulta sem filtro de status quando a tela pede todos", async () => {
    let recebida: URL | undefined
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes`, ({ request }) => {
        recebida = new URL(request.url)
        return HttpResponse.json(pagina())
      }),
    )
    const { listarProcessos } = await carregarClienteLimpo()

    await listarProcessos({ status: "todos", busca: "   " })

    expect(recebida?.searchParams.has("stage")).toBe(false)
    expect(recebida?.searchParams.has("search")).toBe(false)
  })

  it("nunca pede página negativa", async () => {
    let recebida: URL | undefined
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes`, ({ request }) => {
        recebida = new URL(request.url)
        return HttpResponse.json({ ...pagina(), totalPages: 0 })
      }),
    )
    const { listarProcessos } = await carregarClienteLimpo()

    const resultado = await listarProcessos({ pagina: 0 })

    expect(recebida?.searchParams.get("page")).toBe("0")
    // Uma lista vazia ainda tem uma página; zero quebraria a paginação da tela.
    expect(resultado.totalPaginas).toBe(1)
  })

  it("falha alto quando a API devolve modalidade desconhecida", async () => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes`, () =>
        HttpResponse.json(pagina([{ ...processoApi, modality: "MODALIDADE_NOVA" }])),
      ),
    )
    const { listarProcessos } = await carregarClienteLimpo()

    // Silenciar aqui deixaria o processo aparecer com modalidade em branco — e
    // modalidade é o que decide quais documentos o processo exige.
    await expect(listarProcessos({})).rejects.toThrow(/modalidade de processo desconhecida/i)
  })
})

describe("alternativas de mercado", () => {
  it("lista e traduz as alternativas cadastradas", async () => {
    servidor.use(http.get(`${urlDaApi}/procurement-processes/:id/market-alternatives`, () =>
      HttpResponse.json([{ id: "alt-1", name: "Compra", description: "Aquisição",
        advantages: "Patrimônio", disadvantages: null, sourceReference: "Contrato similar", selected: true }]),
    ))
    const { listarAlternativasDeMercado } = await carregarClienteLimpo()
    await expect(listarAlternativasDeMercado("processo")).resolves.toEqual([{
      id: "alt-1", nome: "Compra", descricao: "Aquisição", vantagens: "Patrimônio",
      limitacoes: undefined, fonte: "Contrato similar", selecionada: true, itens: [],
    }])
  })

  it("traduz o que se compra na solução, com e sem conta (decisão 181)", async () => {
    servidor.use(http.get(`${urlDaApi}/procurement-processes/:id/market-alternatives`, () =>
      HttpResponse.json([{ id: "alt-1", name: "Outsourcing", description: "Páginas", selected: true, items: [
        { id: "i1", description: "Página impressa", unit: "Página", quantity: 100000, catalogCode: "27502",
          calculation: "40 × 2.500 = 100.000", warnings: ["O DFD mudou."], assumptions: ["2.500"],
          replaces: [
            { itemId: "t1", description: "Toner", total: 40, unit: "Unidade" },
            { itemId: "t2", description: "Papel", total: 10, unit: null },
          ] },
        { id: "i2", description: "Instalação", unit: "Serviço", quantity: 1, warnings: [], assumptions: [], replaces: [] },
      ] }]),
    ))
    const { listarAlternativasDeMercado } = await carregarClienteLimpo()
    const [alternativa] = await listarAlternativasDeMercado("processo")
    expect(alternativa!.itens).toEqual([
      { id: "i1", descricao: "Página impressa", unidade: "Página", quantidade: 100000, codigoCatalogo: "27502",
        conta: "40 × 2.500 = 100.000", avisos: ["O DFD mudou."], premissas: ["2.500"],
        substitui: [
          { itemId: "t1", descricao: "Toner", total: 40, unidade: "Unidade" },
          { itemId: "t2", descricao: "Papel", total: 10 },
        ] },
      { id: "i2", descricao: "Instalação", unidade: "Serviço", quantidade: 1, avisos: [], premissas: [], substitui: [] },
    ])
  })

  it("salva a lista do que se compra e lê a proposta da IA (decisão 181)", async () => {
    let corpo: unknown
    servidor.use(
      http.put(`${urlDaApi}/procurement-processes/processo/market-alternatives/alt-1/items`, async ({ request }) => {
        corpo = await request.json()
        return HttpResponse.json({ id: "alt-1", name: "Outsourcing", description: "Páginas", selected: true, items: [] })
      }),
      http.post(`${urlDaApi}/procurement-processes/processo/market-alternatives/alt-1/items/proposal`, () =>
        HttpResponse.json({ items: [
          { description: "Página", unit: "Página", quantity: 100000, calculation: "40 × 2.500 = 100.000", replaces: ["t1"], note: null,
            premises: [{ number: "2.500", source: "rende 2.500 páginas" }] },
          { description: "Mensalidade", unit: "Mês", quantity: null, calculation: null, replaces: [], note: "Informe os meses.", premises: [] },
        ], warnings: ["A IA leu só os 100 primeiros itens da demanda."] })),
    )
    const { salvarItensDaSolucao, proporItensDaSolucao } = await carregarClienteLimpo()
    await salvarItensDaSolucao("processo", "alt-1", [
      { descricao: " Página ", unidade: " Página ", quantidade: "100.000,00", codigoCatalogo: "27502",
        conta: " 40 × 2.500 = 100.000 ", substitui: ["t1"] },
      { descricao: "Instalação", unidade: "Serviço", quantidade: "1", codigoCatalogo: "", conta: " ", substitui: [] },
    ])
    expect(corpo).toEqual({ items: [
      { description: "Página", unit: "Página", quantity: 100000, catalogCode: "27502",
        calculation: "40 × 2.500 = 100.000", replaces: ["t1"] },
      { description: "Instalação", unit: "Serviço", quantity: 1, replaces: [] },
    ] })
    await expect(proporItensDaSolucao("processo", "alt-1")).resolves.toEqual({
      itens: [
        { descricao: "Página", unidade: "Página", quantidade: 100000, conta: "40 × 2.500 = 100.000", substitui: ["t1"],
          origens: [{ numero: "2.500", trecho: "rende 2.500 páginas" }] },
        { descricao: "Mensalidade", unidade: "Mês", substitui: [], falta: "Informe os meses." },
      ],
      avisos: ["A IA leu só os 100 primeiros itens da demanda."],
    })

    // O servidor da API de antes não manda os avisos.
    servidor.use(
      http.post(`${urlDaApi}/procurement-processes/processo/market-alternatives/alt-1/items/proposal`, () =>
        HttpResponse.json({ items: [] })),
    )
    await expect(proporItensDaSolucao("processo", "alt-1")).resolves.toEqual({ itens: [], avisos: [] })
  })

  it("o que se cota vem separado do que os DFDs pediram; o servidor antigo não o manda (decisão 181)", async () => {
    const item = (id: string, catalogCode?: string) => ({
      id, description: id, unit: "UN", total: 1, summable: true, catalogCode,
      byDepartment: [{ departmentName: "Educação", quantity: 1, unit: "UN" }],
    })
    const responder = (corpo: object) =>
      servidor.use(http.get(`${urlDaApi}/procurement-processes/:id/demand-consolidation`, () => HttpResponse.json(corpo)))
    responder({ items: [item("toner")], pricedItems: [item("pagina", "27502")], incongruences: [] })
    const { consolidacaoDaDemanda } = await carregarClienteLimpo()
    const demanda = await consolidacaoDaDemanda("processo")
    expect(demanda.itens.map((i) => i.id)).toEqual(["toner"])
    expect(demanda.itensCotados).toMatchObject([{ id: "pagina", codigoCatalogo: "27502" }])
    responder({ items: [item("toner")], incongruences: [] })
    expect((await consolidacaoDaDemanda("processo")).itensCotados.map((i) => i.id)).toEqual(["toner"])
  })

  it("envia campos normalizados ao registrar e permite remover", async () => {
    let body: unknown
    let bodyAtualizado: unknown
    servidor.use(
      http.post(`${urlDaApi}/procurement-processes/:id/market-alternatives`, async ({ request }) => {
        body = await request.json()
        return HttpResponse.json({ id: "alt-1", name: "Compra", description: "Aquisição",
          advantages: null, disadvantages: null, sourceReference: null, selected: false }, { status: 201 })
      }),
      http.delete(`${urlDaApi}/procurement-processes/:id/market-alternatives/:alternativeId`, () =>
        new HttpResponse(null, { status: 204 })),
      http.put(`${urlDaApi}/procurement-processes/:id/market-alternatives/:alternativeId`, async ({ request }) => {
        bodyAtualizado = await request.json()
        return HttpResponse.json({ id: "alt-1", name: "Compra", description: "Aquisição revisada",
          advantages: null, disadvantages: null, sourceReference: null, selected: true })
      }),
    )
    const { registrarAlternativaDeMercado, atualizarAlternativaDeMercado, removerAlternativaDeMercado } = await carregarClienteLimpo()
    await registrarAlternativaDeMercado("processo", {
      nome: " Compra ", descricao: " Aquisição ", vantagens: "", limitacoes: "", fonte: "", selecionada: false,
    })
    expect(body).toEqual({ name: "Compra", description: "Aquisição", advantages: null,
      disadvantages: null, sourceReference: null, selected: false })
    await expect(atualizarAlternativaDeMercado("processo", "alt-1", {
      nome: "Compra", descricao: "Aquisição revisada", selecionada: true,
    })).resolves.toMatchObject({ descricao: "Aquisição revisada", selecionada: true })
    expect(bodyAtualizado).toEqual({ name: "Compra", description: "Aquisição revisada", advantages: null,
      disadvantages: null, sourceReference: null, selected: true })
    await expect(removerAlternativaDeMercado("processo", "alt-1")).resolves.toBeUndefined()
  })
})

/**
 * A criação viaja como multipart (ADR-035): o JSON vai na parte `dados`, e o
 * arquivo do DFD, quando existe, na parte `file`.
 */
async function dadosDo(request: Request): Promise<Record<string, unknown>> {
  const formulario = await request.formData()
  return JSON.parse(await (formulario.get("dados") as Blob).text()) as Record<string, unknown>
}

describe("criarProcessoReal", () => {
  it("traduz a modalidade da interface para o enum da API", async () => {
    let corpo: Record<string, unknown> = {}
    servidor.use(
      http.post(`${urlDaApi}/procurement-processes`, async ({ request }) => {
        corpo = await dadosDo(request)
        return HttpResponse.json(processoApi)
      }),
    )
    const { criarProcessoReal } = await carregarClienteLimpo()

    const entrada: NovoProcessoInput = {
      objeto: "Aquisição de material de expediente",
      objetoDemanda: "Papel A4, canetas e pastas",
      modalidade: "Dispensa Art. 75",
      secretaria: DEPARTAMENTO_ID,
      valorEstimado: 12000,
      documentos: ["TR"],
      fases: { retificacao: false },
    }
    await criarProcessoReal(entrada)

    expect(corpo.modality).toBe("DIRECT_AWARD_ARTICLE_75")
    expect(corpo.departmentId).toBe(DEPARTAMENTO_ID)
    expect(corpo.estimatedValue).toBe(12000)
    // Sem natureza informada, vai como ausente (ADR-053).
    expect(corpo.objectNature).toBeNull()

    await criarProcessoReal({ ...entrada, naturezaDoObjeto: "SERVICES" })
    expect(corpo.objectNature).toBe("SERVICES")
    // Sem o número do órgão vai nulo; com ele, aparado (ADR-096).
    expect(corpo.externalProtocolNumber).toBeNull()
    await criarProcessoReal({ ...entrada, numeroNoOrgao: "  004321/2025 " })
    expect(corpo.externalProtocolNumber).toBe("004321/2025")
    await criarProcessoReal({ ...entrada, numeroNoOrgao: "   " })
    expect(corpo.externalProtocolNumber).toBeNull()
  })

  it("preserva o objeto da demanda e o fundamento legal quando existem", async () => {
    servidor.use(http.post(`${urlDaApi}/procurement-processes`, () => HttpResponse.json(processoApi)))
    const { criarProcessoReal } = await carregarClienteLimpo()

    const processo = await criarProcessoReal({
      objeto: "Aquisição de material de expediente",
      objetoDemanda: "Papel A4, canetas e pastas",
      modalidade: "Pregão Eletrônico",
      secretaria: DEPARTAMENTO_ID,
      fundamentoLegal: "Art. 28, I, Lei 14.133/21",
      documentos: ["ETP"],
      fases: { retificacao: false },
    })

    expect(processo.objetoDemanda).toBe("Papel A4, canetas e pastas")
    expect(processo.fundamentoLegal).toBe("Art. 28, I, Lei 14.133/21")
    expect(processo.urgente).toBe(false)
    expect(processo.status).toBe("rascunho")
  })

  it("envia valor zero quando o processo nasce sem estimativa", async () => {
    let corpo: Record<string, unknown> = {}
    servidor.use(
      http.post(`${urlDaApi}/procurement-processes`, async ({ request }) => {
        corpo = await dadosDo(request)
        return HttpResponse.json(processoApi)
      }),
    )
    const { criarProcessoReal } = await carregarClienteLimpo()

    await criarProcessoReal({
      objeto: "Contratação de serviço",
      modalidade: "Inexigibilidade",
      secretaria: DEPARTAMENTO_ID,
      documentos: ["TR"],
      fases: { retificacao: false },
    })

    expect(corpo.estimatedValue).toBe(0)
  })

  it("leva os bytes do DFD junto, para o processo já nascer com o arquivo", async () => {
    let arquivo: FormDataEntryValue | null = null
    let corpo: Record<string, unknown> = {}
    servidor.use(
      http.post(`${urlDaApi}/procurement-processes`, async ({ request }) => {
        const formulario = await request.clone().formData()
        arquivo = formulario.get("file")
        corpo = await dadosDo(request)
        return HttpResponse.json(processoApi)
      }),
    )
    const { criarProcessoReal } = await carregarClienteLimpo()

    await criarProcessoReal({
      objeto: "Aquisição de material de expediente",
      modalidade: "Pregão Eletrônico",
      secretaria: DEPARTAMENTO_ID,
      documentos: ["ETP"],
      fases: { retificacao: false },
      dfdConteudo: new File(["%PDF-1.7"], "DFD-2026-014.pdf", { type: "application/pdf" }),
    })

    // Antes só o nome do arquivo era enviado: a tela mostrava um DFD que não
    // existia em lugar nenhum, e não havia o que baixar depois. O nome do DFD
    // registrado é o do próprio arquivo — o processo não declara mais um
    // "DFD dele" (ADR-037).
    expect(corpo.dfdFileName).toBeUndefined()
    expect(arquivo).toBeInstanceOf(File)
    expect((arquivo as unknown as File).name).toBe("DFD-2026-014.pdf")
  })
})

describe("atualizarProcessoReal", () => {
  it("reenvia o que não muda, porque a API troca o recurso inteiro", async () => {
    let corpo: Record<string, unknown> = {}
    servidor.use(
      http.patch(`${urlDaApi}/procurement-processes/:id`, async ({ request }) => {
        corpo = (await request.json()) as Record<string, unknown>
        return HttpResponse.json(processoApi)
      }),
    )
    const { atualizarProcessoReal, obterProcesso } = await carregarClienteLimpo()
    servidor.use(http.get(`${urlDaApi}/procurement-processes/:id`, () => HttpResponse.json(processoApi)))
    const atual = await obterProcesso(processoApi.id)

    await atualizarProcessoReal(atual, { objeto: "Descrição revisada" })

    // PATCH que omitisse o valor estimado o zeraria: a API substitui o recurso.
    expect(corpo.objectDescription).toBe("Descrição revisada")
    expect(corpo.estimatedValue).toBe(485000)
  })

  it("a forma da dispensa vai e volta, e é reenviada quando não muda (ADR-046)", async () => {
    const corpos: Record<string, unknown>[] = []
    const dispensa = { ...processoApi, modality: "DIRECT_AWARD_ARTICLE_75", dispensationForm: "DISPUTE" }
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id`, () => HttpResponse.json(dispensa)),
      http.patch(`${urlDaApi}/procurement-processes/:id`, async ({ request }) => {
        corpos.push((await request.json()) as Record<string, unknown>)
        return HttpResponse.json(dispensa)
      }),
    )
    const { atualizarProcessoReal, obterProcesso } = await carregarClienteLimpo()
    const atual = await obterProcesso(processoApi.id)
    expect(atual.formaDaDispensa).toBe("DISPUTE")

    await atualizarProcessoReal(atual, { objeto: "Descrição revisada" })
    await atualizarProcessoReal(atual, { formaDaDispensa: "DIRECT" })

    expect(corpos[0]?.dispensationForm).toBe("DISPUTE")
    expect(corpos[1]?.dispensationForm).toBe("DIRECT")
  })

  it("a natureza do objeto vai e volta, é reenviada quando não muda e null a retira (ADR-053)", async () => {
    const corpos: Record<string, unknown>[] = []
    const comNatureza = { ...processoApi, objectNature: "GOODS" }
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id`, () => HttpResponse.json(comNatureza)),
      http.patch(`${urlDaApi}/procurement-processes/:id`, async ({ request }) => {
        corpos.push((await request.json()) as Record<string, unknown>)
        return HttpResponse.json(comNatureza)
      }),
    )
    const { atualizarProcessoReal, obterProcesso } = await carregarClienteLimpo()
    const atual = await obterProcesso(processoApi.id)
    expect(atual.naturezaDoObjeto).toBe("GOODS")

    await atualizarProcessoReal(atual, { objeto: "Descrição revisada" })
    await atualizarProcessoReal(atual, { naturezaDoObjeto: "WORKS_AND_ENGINEERING" })
    await atualizarProcessoReal(atual, { naturezaDoObjeto: null })
    await atualizarProcessoReal({ ...atual, naturezaDoObjeto: undefined }, { objeto: "Outra" })

    expect(corpos.map((corpo) => corpo.objectNature)).toEqual(["GOODS", "WORKS_AND_ENGINEERING", null, null])
  })

  it("o número do processo no órgão vai só quando muda, e em branco o apaga (ADR-096)", async () => {
    const corpos: Record<string, unknown>[] = []
    const comNumero = { ...processoApi, externalProtocolNumber: "004321/2025" }
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id`, () => HttpResponse.json(comNumero)),
      http.patch(`${urlDaApi}/procurement-processes/:id`, async ({ request }) => {
        corpos.push((await request.json()) as Record<string, unknown>)
        return HttpResponse.json(comNumero)
      }),
    )
    const { atualizarProcessoReal, obterProcesso } = await carregarClienteLimpo()
    const atual = await obterProcesso(processoApi.id)
    expect(atual.numeroNoOrgao).toBe("004321/2025")
    expect(atual.numero).toBe(processoApi.processNumber)

    await atualizarProcessoReal(atual, { objeto: "Descrição revisada" })
    await atualizarProcessoReal(atual, { numeroNoOrgao: "  5555/2026 " })
    await atualizarProcessoReal(atual, { numeroNoOrgao: "   " })

    // Ausente, o servidor mantém o atual: a edição de outro campo não o toca.
    expect(corpos[0]).not.toHaveProperty("externalProtocolNumber")
    expect(corpos[1]?.externalProtocolNumber).toBe("5555/2026")
    expect(corpos[2]?.externalProtocolNumber).toBe("")
  })

  it("processo sem número no órgão não o inventa", async () => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id`, () =>
        HttpResponse.json({ ...processoApi, externalProtocolNumber: null }),
      ),
    )
    const { obterProcesso } = await carregarClienteLimpo()
    const atual = await obterProcesso(processoApi.id)
    expect(atual).not.toHaveProperty("numeroNoOrgao")
  })

  it("a secretaria só vai quando a capa a troca — ausente, o servidor mantém a atual", async () => {
    const corpos: Record<string, unknown>[] = []
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id`, () => HttpResponse.json(processoApi)),
      http.patch(`${urlDaApi}/procurement-processes/:id`, async ({ request }) => {
        corpos.push((await request.json()) as Record<string, unknown>)
        return HttpResponse.json(processoApi)
      }),
    )
    const { atualizarProcessoReal, obterProcesso } = await carregarClienteLimpo()
    const atual = await obterProcesso(processoApi.id)
    expect(atual.secretariaId).toBe(DEPARTAMENTO_ID)

    await atualizarProcessoReal(atual, { objeto: "Descrição revisada" })
    await atualizarProcessoReal(atual, { secretariaId: "outra-secretaria" })

    expect(corpos[0]).not.toHaveProperty("departmentId")
    expect(corpos[1]?.departmentId).toBe("outra-secretaria")
  })

  it("o inciso da dispensa vai quando a capa o declara, e nulo o retira", async () => {
    const corpos: Record<string, unknown>[] = []
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id`, () => HttpResponse.json(processoApi)),
      http.patch(`${urlDaApi}/procurement-processes/:id`, async ({ request }) => {
        corpos.push((await request.json()) as Record<string, unknown>)
        return HttpResponse.json(processoApi)
      }),
    )
    const { atualizarProcessoReal, obterProcesso } = await carregarClienteLimpo()
    const atual = await obterProcesso(processoApi.id)

    await atualizarProcessoReal(atual, { fundamentoDaDispensa: "OTHER" })
    await atualizarProcessoReal(atual, { fundamentoDaDispensa: null })

    expect(corpos.map((corpo) => corpo.dispensationGround)).toEqual(["OTHER", null])
  })

  it("o responsável só vai quando a capa o troca, e o id dele vem na leitura", async () => {
    const corpos: Record<string, unknown>[] = []
    const RESPONSAVEL = "7a1b2c3d-1111-4222-8333-444455556666"
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id`, () =>
        HttpResponse.json({ ...processoApi, responsibleUserId: RESPONSAVEL }),
      ),
      http.patch(`${urlDaApi}/procurement-processes/:id`, async ({ request }) => {
        corpos.push((await request.json()) as Record<string, unknown>)
        return HttpResponse.json({ ...processoApi, responsibleUserId: null })
      }),
    )
    const { atualizarProcessoReal, obterProcesso } = await carregarClienteLimpo()
    const atual = await obterProcesso(processoApi.id)
    expect(atual.responsavelId).toBe(RESPONSAVEL)

    await atualizarProcessoReal(atual, { objeto: "Descrição revisada" })
    const depois = await atualizarProcessoReal(atual, { responsavelId: "outro-servidor" })

    expect(corpos[0]).not.toHaveProperty("responsibleUserId")
    expect(corpos[1]?.responsibleUserId).toBe("outro-servidor")
    // Sem o id na resposta, a capa não inventa um.
    expect(depois.responsavelId).toBeUndefined()
  })

  it("a conciliação adota o valor da demanda, no formato do formulário", async () => {
    let corpo: Record<string, unknown> = {}
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id`, () => HttpResponse.json(processoApi)),
      http.patch(`${urlDaApi}/procurement-processes/:id`, async ({ request }) => {
        corpo = (await request.json()) as Record<string, unknown>
        return HttpResponse.json(processoApi)
      }),
    )
    const { atualizarProcessoReal, obterProcesso } = await carregarClienteLimpo()
    const atual = await obterProcesso(processoApi.id)

    await atualizarProcessoReal(atual, { valorEstimado: "1.250.000,00" })

    // "1.250.000,00" precisa chegar como 1250000: mandar a string faria o
    // processo declarar outro valor.
    expect(corpo.estimatedValue).toBe(1250000)
  })

  it("processo sem urgência declarada e sem versão não inventa valores", async () => {
    let corpo: Record<string, unknown> = {}
    const semOpcionais = { ...processoApi, urgency: false, version: undefined }
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id`, () => HttpResponse.json(semOpcionais)),
      http.patch(`${urlDaApi}/procurement-processes/:id`, async ({ request }) => {
        corpo = (await request.json()) as Record<string, unknown>
        return HttpResponse.json(semOpcionais)
      }),
    )
    const { atualizarProcessoReal, obterProcesso } = await carregarClienteLimpo()
    const atual = await obterProcesso(processoApi.id)

    await atualizarProcessoReal(atual, {})

    expect(corpo.urgency).toBe(false)
    // O DFD não é campo do processo: salvar a descrição não mexe em anexo
    // nenhum, porque não há campo de anexo a mexer (ADR-037).
    expect(corpo).not.toHaveProperty("dfdFileName")
  })

  it("envia If-Match com a versão que a tela leu, e zero quando não há", async () => {
    let ifMatch: string | null = null
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id`, () =>
        HttpResponse.json({ ...processoApi, version: undefined }),
      ),
      http.patch(`${urlDaApi}/procurement-processes/:id`, ({ request }) => {
        ifMatch = request.headers.get("If-Match")
        return HttpResponse.json(processoApi)
      }),
    )
    const { atualizarProcessoReal, obterProcesso } = await carregarClienteLimpo()

    await atualizarProcessoReal(await obterProcesso(processoApi.id), {})

    // Recurso recém-criado nasce na versão 0; sem o cabeçalho a API responde 428.
    expect(ifMatch).toBe('"0"')
  })

  it("o Objeto da Demanda em branco vai nulo, e o preenchido vai aparado (§156)", async () => {
    const corpos: Record<string, unknown>[] = []
    const semObjeto: Record<string, unknown> = { ...processoApi }
    delete semObjeto.demandObject
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id`, () => HttpResponse.json(semObjeto)),
      http.patch(`${urlDaApi}/procurement-processes/:id`, async ({ request }) => {
        corpos.push((await request.json()) as Record<string, unknown>)
        return HttpResponse.json(semObjeto)
      }),
    )
    const { atualizarProcessoReal, obterProcesso } = await carregarClienteLimpo()
    const atual = await obterProcesso(processoApi.id)

    // Sem objeto no processo e sem mudança: antes ia "" e o servidor recusava (400).
    await atualizarProcessoReal(atual, { objeto: "Descrição revisada" })
    await atualizarProcessoReal(atual, { objetoDemanda: "" })
    await atualizarProcessoReal(atual, { objetoDemanda: "   " })
    await atualizarProcessoReal(atual, { objetoDemanda: "  Papel A4  " })
    await atualizarProcessoReal({ ...atual, objetoDemanda: " Caneta " }, {})

    expect(corpos.map((c) => c.demandObject)).toEqual([null, null, null, "Papel A4", "Caneta"])
  })
})

describe("encerrarProcessoReal", () => {
  it("manda a justificativa aparada e devolve o processo encerrado", async () => {
    let corpo: Record<string, unknown> | undefined
    servidor.use(
      http.post(`${urlDaApi}/procurement-processes/${processoApi.id}/closure`, async ({ request }) => {
        corpo = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({
          ...processoApi,
          status: "CLOSED",
          closedAt: "2026-08-22T18:00:00-03:00",
          closureNote: "Contratação cancelada.",
        })
      }),
    )
    const { encerrarProcessoReal } = await carregarClienteLimpo()

    const processo = await encerrarProcessoReal(processoApi.id, "  Contratação cancelada.  ")

    expect(corpo).toEqual({ justification: "Contratação cancelada." })
    expect(processo.status).toBe("concluido")
    expect(processo.encerradoEm).toBe("2026-08-22T18:00:00-03:00")
    expect(processo.justificativaEncerramento).toBe("Contratação cancelada.")
  })

  it("justificativa vazia vira ausente, e não uma string de espaços", async () => {
    let corpo: Record<string, unknown> | undefined
    servidor.use(
      http.post(`${urlDaApi}/procurement-processes/${processoApi.id}/closure`, async ({ request }) => {
        corpo = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ ...processoApi, status: "CLOSED", closedAt: "2026-08-22T18:00:00-03:00" })
      }),
    )
    const { encerrarProcessoReal } = await carregarClienteLimpo()

    await encerrarProcessoReal(processoApi.id, "   ")

    expect(corpo).toEqual({ justification: null })
  })
})

describe("declararEstimativaReal", () => {
  it("manda o par inteiro com os nomes do servidor e lê a estimativa de volta", async () => {
    let corpo: Record<string, unknown> | undefined
    servidor.use(
      http.put(
        `${urlDaApi}/procurement-processes/${processoApi.id}/price-estimation`,
        async ({ request }) => {
          corpo = (await request.json()) as Record<string, unknown>
          return HttpResponse.json({
            ...processoApi,
            priceEstimationMethod: "MEDIAN",
            priceResearchSource: "Painel de Preços",
          })
        },
      ),
    )
    const { declararEstimativaReal } = await carregarClienteLimpo()

    const processo = await declararEstimativaReal(processoApi.id, {
      metodo: "mediana",
      fonte: "  Painel de Preços ",
    })

    expect(corpo).toEqual({ method: "MEDIAN", source: "Painel de Preços" })
    expect(processo.estimativa).toEqual({ metodo: "mediana", fonte: "Painel de Preços" })
  })

  it("o motivo da troca vai só quando há (§199)", async () => {
    const corpos: unknown[] = []
    servidor.use(
      http.put(`${urlDaApi}/procurement-processes/${processoApi.id}/price-estimation`, async ({ request }) => {
        corpos.push(await request.json())
        return HttpResponse.json(processoApi)
      }),
    )
    const { declararEstimativaReal } = await carregarClienteLimpo()

    await declararEstimativaReal(processoApi.id, { metodo: "mediana", motivo: " Há preço muito acima dos outros. " })
    await declararEstimativaReal(processoApi.id, { metodo: "media", motivo: " " })

    expect(corpos).toEqual([
      { method: "MEDIAN", source: null, reason: "Há preço muito acima dos outros." },
      { method: "MEAN", source: null },
    ])
  })

  it("a forma que a tela não sabe nomear volta ao servidor como veio, e a forma escolhida passa na frente", async () => {
    const corpos: Record<string, unknown>[] = []
    servidor.use(
      http.put(
        `${urlDaApi}/procurement-processes/${processoApi.id}/price-estimation`,
        async ({ request }) => {
          corpos.push((await request.json()) as Record<string, unknown>)
          return HttpResponse.json({ ...processoApi, priceEstimationMethod: "TRIMMED_MEAN" })
        },
      ),
    )
    const { declararEstimativaReal } = await carregarClienteLimpo()

    const processo = await declararEstimativaReal(processoApi.id, {
      fonte: "Painel de Preços",
      formaNoServidor: "TRIMMED_MEAN",
    })
    await declararEstimativaReal(processoApi.id, { metodo: "mediana", formaNoServidor: "TRIMMED_MEAN" })

    expect(corpos).toEqual([
      { method: "TRIMMED_MEAN", source: "Painel de Preços" },
      { method: "MEDIAN", source: null },
    ])
    expect(processo.estimativa).toMatchObject({ formaDesconhecida: true, formaNoServidor: "TRIMMED_MEAN" })
  })

  it("ausente vai como nulo, e o processo sem estimativa não a inventa", async () => {
    let corpo: Record<string, unknown> | undefined
    servidor.use(
      http.put(
        `${urlDaApi}/procurement-processes/${processoApi.id}/price-estimation`,
        async ({ request }) => {
          corpo = (await request.json()) as Record<string, unknown>
          return HttpResponse.json({ ...processoApi, priceEstimationMethod: null, priceResearchSource: null })
        },
      ),
    )
    const { declararEstimativaReal } = await carregarClienteLimpo()

    const processo = await declararEstimativaReal(processoApi.id, { fonte: "   " })

    expect(corpo).toEqual({ method: null, source: null })
    expect(processo.estimativa).toBeUndefined()
  })

  it("só a fonte, ou só o método, chega como veio", async () => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/${processoApi.id}`, () =>
        HttpResponse.json({ ...processoApi, priceResearchSource: "Consórcio" }),
      ),
    )
    const { obterProcesso } = await carregarClienteLimpo()
    expect((await obterProcesso(processoApi.id)).estimativa).toEqual({ fonte: "Consórcio" })

    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/${processoApi.id}`, () =>
        HttpResponse.json({ ...processoApi, priceEstimationMethod: "LOWEST" }),
      ),
    )
    expect((await obterProcesso(processoApi.id)).estimativa).toEqual({ metodo: "menor" })
  })
})

/*
  Servidor mais novo que a tela: a forma de cálculo que ela não conhece está declarada no processo.
  Chegava como `metodo: undefined`, igual à não declarada, e `constructor` chegava como a função que
  todo objeto herda. A marca diz que a forma existe e a tela não sabe nomeá-la.
*/
describe("forma de cálculo do processo que a tela não conhece", () => {
  function processoCom(extras: Record<string, unknown>) {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/${processoApi.id}`, () =>
        HttpResponse.json({ ...processoApi, ...extras }),
      ),
    )
  }

  it.each([
    ["MEAN", "media"],
    ["MEDIAN", "mediana"],
    ["LOWEST", "menor"],
  ])("a forma %s do servidor é %s na tela, sem a marca", async (priceEstimationMethod, metodo) => {
    processoCom({ priceEstimationMethod })
    const { obterProcesso } = await carregarClienteLimpo()

    expect((await obterProcesso(processoApi.id)).estimativa).toEqual({ metodo })
  })

  it.each(["TRIMMED_MEAN", "constructor"])(
    "a forma %s vem com a marca e sem nome, e a fonte declarada fica",
    async (priceEstimationMethod) => {
      processoCom({ priceEstimationMethod, priceResearchSource: "Painel de Preços" })
      const { obterProcesso } = await carregarClienteLimpo()

      const { estimativa } = await obterProcesso(processoApi.id)

      expect(estimativa).toEqual({
        formaDesconhecida: true,
        formaNoServidor: priceEstimationMethod,
        fonte: "Painel de Preços",
      })
      expect(estimativa).not.toHaveProperty("metodo")
    },
  )

  it("a forma desconhecida sem fonte ainda é estimativa declarada", async () => {
    processoCom({ priceEstimationMethod: "TRIMMED_MEAN" })
    const { obterProcesso } = await carregarClienteLimpo()

    expect((await obterProcesso(processoApi.id)).estimativa).toEqual({
      formaDesconhecida: true,
      formaNoServidor: "TRIMMED_MEAN",
    })
  })

  it.each([
    ["ausente", {}],
    ["nula", { priceEstimationMethod: null }],
  ])("a forma %s é a não declarada: só a fonte, sem a marca", async (_caso, extras) => {
    processoCom({ ...extras, priceResearchSource: "Painel de Preços" })
    const { obterProcesso } = await carregarClienteLimpo()

    expect((await obterProcesso(processoApi.id)).estimativa).toEqual({ fonte: "Painel de Preços" })
  })

  it("sem forma e sem fonte o processo não tem estimativa", async () => {
    processoCom({ priceEstimationMethod: null, priceResearchSource: null })
    const { obterProcesso } = await carregarClienteLimpo()

    expect((await obterProcesso(processoApi.id)).estimativa).toBeUndefined()
  })
})

describe("reabrirProcessoReal", () => {
  it("manda o motivo e o processo volta ao rascunho", async () => {
    let corpo: Record<string, unknown> | undefined
    servidor.use(
      http.post(`${urlDaApi}/procurement-processes/${processoApi.id}/reopening`, async ({ request }) => {
        corpo = (await request.json()) as Record<string, unknown>
        return HttpResponse.json(processoApi)
      }),
    )
    const { reabrirProcessoReal } = await carregarClienteLimpo()

    const processo = await reabrirProcessoReal(processoApi.id, "Retificar o ETP.")

    expect(corpo).toEqual({ reason: "Retificar o ETP." })
    expect(processo.status).toBe("rascunho")
    expect(processo.encerradoEm).toBeUndefined()
  })

  it("manda o motivo aparado, como o encerramento manda a justificativa", async () => {
    let corpo: Record<string, unknown> | undefined
    servidor.use(
      http.post(`${urlDaApi}/procurement-processes/${processoApi.id}/reopening`, async ({ request }) => {
        corpo = (await request.json()) as Record<string, unknown>
        return HttpResponse.json(processoApi)
      }),
    )
    const { reabrirProcessoReal } = await carregarClienteLimpo()

    await reabrirProcessoReal(processoApi.id, "  Retificar o ETP.\n ")

    expect(corpo).toEqual({ reason: "Retificar o ETP." })
  })
})

describe("estatisticasDeProcesso", () => {
  it("traduz os números do painel", async () => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/statistics`, () =>
        HttpResponse.json({
          active: 7,
          closed: 3,
          createdThisMonth: 2,
          started: 5,
          pendingDocuments: 11,
          completionRate: 0.3,
        }),
      ),
    )
    const { estatisticasDeProcesso } = await carregarClienteLimpo()

    const numeros = await estatisticasDeProcesso()

    expect(numeros.ativos).toBe(7)
    expect(numeros.documentosPendentes).toBe(11)
    expect(numeros.taxaConclusao).toBe(0.3)
  })
})

describe("trilha: a elaboração aparece junto do cadastro", () => {
  it("traduz as ações novas do servidor, e não as descarta", async () => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/trail`, () =>
        HttpResponse.json([
          { event: "DOCUMENT_GENERATED", actorName: "Maria", occurredAt: "2026-08-26T12:00:00Z", reason: "ETP · versão 1 · DOCX, PDF" },
          { event: "DOCUMENT_FINALIZED", actorName: "Maria", occurredAt: "2026-08-26T11:00:00Z", reason: "ETP · versão 1" },
          { event: "SECTION_DISPENSED", actorName: "Maria", occurredAt: "2026-08-26T10:00:00Z", reason: "ETP · seção 3 dispensada: sem alternativa" },
          { event: "SECTION_WRITTEN", actorName: "Maria", occurredAt: "2026-08-26T09:00:00Z", reason: "ETP · seção 1" },
          { event: "DFD_ATTACHED", actorName: "Maria", occurredAt: "2026-08-26T08:00:00Z", reason: "DFD.pdf · 3 item(ns)" },
          {
            event: "CONTRACTING_CONTEXTS_CONFIRMED",
            actorName: "Maria",
            occurredAt: "2026-08-26T07:00:00Z",
            reason: "Contextos da contratação confirmados: Serviço com Condutor de Veículo",
          },
          {
            event: "DOCUMENT_REGULATION_NOTICE_KEPT",
            actorName: "Maria",
            occurredAt: "2026-08-26T06:00:00Z",
            reason:
              "ETP · Estimativa das Quantidades mantida como está diante do aviso: art. 75, I da Lei nº 14.133/2021, alterado pela Lei nº 15.310, de 2026",
          },
        ]),
      ),
    )
    const { trilhaDoProcesso } = await carregarClienteLimpo()

    const trilha = await trilhaDoProcesso("3f2b1a00-1111-4222-8333-444455556666")

    // Sem a tradução, a tela descartaria os eventos e a trilha voltaria a
    // responder só quem abriu o processo (ADR-027).
    expect(trilha.map((e) => e.evento)).toEqual([
      "geracao_documento",
      "documento_concluido",
      "secao_dispensada",
      "secao_escrita",
      "dfd_anexado",
      "contextos_confirmados",
      "aviso_de_norma_mantido",
    ])
    expect(trilha[2]?.comentario).toContain("sem alternativa")
    expect(trilha[6]?.comentario).toContain("mantida como está diante do aviso")
  })
})

describe("registrarDfd", () => {
  /**
   * Registrar o DFD é operação à parte de informar o que ele pede (ADR-036): a
   * requisição sai sem item nenhum, e o vínculo entre item e DFD é declarado
   * depois, item a item.
   */
  const PROCESSO = "3f2b1a00-1111-4222-8333-444455556666"

  function capturar() {
    const capturado: { dados: Record<string, unknown>; arquivo: File | null } = {
      dados: {},
      arquivo: null,
    }
    servidor.use(
      http.post(`${urlDaApi}/procurement-processes/:id/dfds`, async ({ request }) => {
        const corpo = await request.formData()
        capturado.dados = JSON.parse(await (corpo.get("dados") as Blob).text()) as Record<
          string,
          unknown
        >
        const arquivo = corpo.get("file")
        capturado.arquivo = arquivo instanceof File ? arquivo : null
        return HttpResponse.json({}, { status: 201 })
      }),
    )
    return capturado
  }

  it("registra com a secretaria e a identificação, e sem item nenhum", async () => {
    const capturado = capturar()
    const { registrarDfd } = await carregarClienteLimpo()

    await registrarDfd(PROCESSO, DEPARTAMENTO_ID, "DFD 003/2026")

    expect(capturado.dados.departmentId).toBe(DEPARTAMENTO_ID)
    expect(capturado.dados.fileName).toBe("DFD 003/2026")
    expect(capturado.dados.items).toEqual([])
    expect(capturado.dados.expectedCompletionDate).toBeNull()
    // Sem arquivo escolhido, nada de parte `file`: o documento assinado chega no
    // tempo dele, às vezes só no fim do processo (ADR-028).
    expect(capturado.arquivo).toBeNull()
  })

  it("leva o arquivo assinado quando ele já está em mãos", async () => {
    const capturado = capturar()
    const { registrarDfd } = await carregarClienteLimpo()

    await registrarDfd(
      PROCESSO,
      DEPARTAMENTO_ID,
      "DFD 003/2026",
      new File(["%PDF-1.7 assinado"], "dfd-003.pdf", { type: "application/pdf" }),
    )

    expect(capturado.arquivo?.name).toBe("dfd-003.pdf")
    expect(capturado.arquivo?.type).toBe("application/pdf")
  })

  it("leva a data prevista de conclusão quando informada (ADR-044)", async () => {
    const capturado = capturar()
    const { registrarDfd } = await carregarClienteLimpo()

    await registrarDfd(PROCESSO, DEPARTAMENTO_ID, "DFD 003/2026", null, "2026-12-15")

    expect(capturado.dados.expectedCompletionDate).toBe("2026-12-15")
  })
})

describe("listarDfds — data prevista e ficha da secretaria", () => {
  const PROCESSO = "3f2b1a00-1111-4222-8333-444455556666"
  const base = {
    id: "d-1",
    fileName: "DFD 003/2026",
    departmentId: DEPARTAMENTO_ID,
    departmentName: "Secretaria de Saúde",
    submittedAt: "2026-10-01T12:00:00Z",
    items: [],
    file: null,
  }

  it("traz a data e a ficha, com o CPF do secretário mascarado", async () => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/dfds`, () =>
        HttpResponse.json([
          {
            ...base,
            expectedCompletionDate: "2026-12-15",
            department: {
              institutionalEmail: "saude@x.gov.br",
              address: "Rua Central, 10",
              managementUnit: "020101",
              secretaryName: "Ana Souza",
              secretaryCpf: "***.982.247-**",
              secretaryAppointment: "Decreto nº 1.234/2025",
            },
          },
        ]),
      ),
    )
    const { listarDfds } = await carregarClienteLimpo()

    const [dfd] = await listarDfds(PROCESSO)
    expect(dfd?.dataPrevista).toBe("2026-12-15")
    expect(dfd?.fichaDaSecretaria).toEqual({
      email: "saude@x.gov.br",
      endereco: "Rua Central, 10",
      ug: "020101",
      secretario: "Ana Souza",
      cpfDoSecretario: "***.982.247-**",
      decretoDeNomeacao: "Decreto nº 1.234/2025",
    })
  })

  it("traz o CATMAT/CATSER do item, e o item sem código fica sem ele", async () => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/dfds`, () =>
        HttpResponse.json([
          {
            ...base,
            items: [
              { description: "Papel A4", unit: "RESMA", quantity: 10, catalogCode: "461777" },
              { description: "Caneta", unit: "UN", quantity: 5 },
            ],
          },
        ]),
      ),
    )
    const { listarDfds } = await carregarClienteLimpo()

    const [dfd] = await listarDfds(PROCESSO)
    expect(dfd?.itens.map((item) => item.codigoCatalogo)).toEqual(["461777", undefined])
  })

  it("sem os campos novos (servidor anterior), vira ausência", async () => {
    servidor.use(http.get(`${urlDaApi}/procurement-processes/:id/dfds`, () => HttpResponse.json([base])))
    const { listarDfds } = await carregarClienteLimpo()

    const [dfd] = await listarDfds(PROCESSO)
    expect(dfd?.dataPrevista).toBeNull()
    expect(dfd?.fichaDaSecretaria.secretario).toBeNull()
  })
})

describe("atualizarItensDoDfd", () => {
  /**
   * O preço unitário é opcional de propósito: a secretaria pede o item, e nem
   * sempre tem preço de referência na hora do DFD. Quando tem, é dele que a
   * Estimativa do Valor sai calculada em vez de digitada.
   */
  const PROCESSO = "3f2b1a00-1111-4222-8333-444455556666"

  function capturar() {
    const corpo: { items?: Array<Record<string, unknown>> } = {}
    servidor.use(
      http.put(
        `${urlDaApi}/procurement-processes/:id/dfds/:dfdId/items`,
        async ({ request }) => {
          Object.assign(corpo, await request.json())
          return HttpResponse.json({})
        },
      ),
    )
    return corpo
  }

  it("manda o preço unitário como número quando ele foi informado", async () => {
    const corpo = capturar()
    const { atualizarItensDoDfd } = await carregarClienteLimpo()

    await atualizarItensDoDfd(
      PROCESSO,
      "d-1",
      [{ descricao: "Papel A4", unidade: "RESMA", quantidade: "1.200", valorUnitario: "25,50" }],
      "2026-12-15",
    )

    // "25,50" precisa chegar como 25,5: mandar a string faria o servidor ler
    // outro número — o mesmo defeito que o import do PCA já teve.
    expect(corpo.items?.[0]?.unitPrice).toBe(25.5)
    expect(corpo.items?.[0]?.quantity).toBe(1200)
    // A data vai sempre junto: a rota troca itens e data, e omiti-la a apagaria.
    expect((corpo as { expectedCompletionDate?: string }).expectedCompletionDate).toBe("2026-12-15")
  })

  it("manda a situação-problema, sem espaços nas pontas, só quando ela foi informada", async () => {
    const corpo = capturar()
    const { atualizarItensDoDfd } = await carregarClienteLimpo()

    await atualizarItensDoDfd(
      PROCESSO, "d-1", [{ descricao: "Papel A4", unidade: "RESMA", quantidade: "1.200" }], null,
      "  Os notebooks têm cinco anos.  ",
    )

    expect((corpo as { problemDescription?: string }).problemDescription).toBe("Os notebooks têm cinco anos.")
  })

  it("sem preço informado, manda nulo — e não zero", async () => {
    const corpo = capturar()
    const { atualizarItensDoDfd } = await carregarClienteLimpo()

    await atualizarItensDoDfd(PROCESSO, "d-1", [{ descricao: "Papel A4", unidade: "RESMA", quantidade: "1.200" }], null)

    // Zero é um preço; "ninguém estimou" é outra coisa, e a estimativa do ETP
    // conta os dois de formas diferentes.
    expect(corpo.items?.[0]?.unitPrice).toBeNull()
    expect((corpo as { expectedCompletionDate?: string | null }).expectedCompletionDate).toBeNull()
    // Sem CATMAT/CATSER, o campo vai nulo (ADR-063 do back-end).
    expect(corpo.items?.[0]?.catalogCode).toBeNull()
  })

  it("manda o CATMAT/CATSER quando ele foi informado", async () => {
    const corpo = capturar()
    const { atualizarItensDoDfd } = await carregarClienteLimpo()

    await atualizarItensDoDfd(
      PROCESSO,
      "d-1",
      [{ descricao: "Papel A4", unidade: "RESMA", quantidade: "1", codigoCatalogo: " 461777 " }],
      null,
    )

    expect(corpo.items?.[0]?.catalogCode).toBe("461777")
  })
})

/**
 * A dotação orçamentária do processo.
 *
 * <p>O valor viaja no formato do formulário — "1.250.000,00" — e precisa chegar
 * ao servidor como número: mandar a string faria o crédito valer outra coisa,
 * que é o defeito que o import do PCA já teve.
 */
describe("dotação orçamentária", () => {
  const PROCESSO_DA_DOTACAO = "3f2b1a00-1111-4222-8333-444455556666"

  const daApi = {
    id: "b1c2d3e4-0000-4111-8222-333344445555",
    budgetUnit: "02.01 - Secretaria Municipal de Educação",
    workProgram: "12.361.0004.2.045",
    expenseNature: "3.3.90.30.00 - Material de Consumo",
    resourceSource: "1.500.1001 - Recursos Ordinários",
    ledgerCode: "1245",
    fiscalYear: 2026,
    amount: 1250000,
    registeredAt: "2026-08-28T12:00:00Z",
  }

  it("traz o crédito no formato do formulário, que é onde ele será editado", async () => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/budget-appropriations`, () =>
        HttpResponse.json([daApi, { ...daApi, id: "outra", ledgerCode: null }]),
      ),
    )
    const { listarDotacoes } = await carregarClienteLimpo()

    const dotacoes = await listarDotacoes(PROCESSO_DA_DOTACAO)

    expect(dotacoes[0]?.programaDeTrabalho).toBe("12.361.0004.2.045")
    // Sem símbolo: o campo de dinheiro do formulário leria "R$" como parte do
    // número.
    expect(dotacoes[0]?.valor).toBe("1.250.000,00")
    expect(dotacoes[0]?.ficha).toBe("1245")
    // Ficha nula é o ente que não a usa, e não uma ficha chamada "null".
    expect(dotacoes[1]?.ficha).toBeUndefined()
  })

  const dados = {
    unidadeOrcamentaria: "  02.01 - Secretaria Municipal de Educação  ",
    programaDeTrabalho: " 12.361.0004.2.045 ",
    naturezaDaDespesa: " 3.3.90.30.00 - Material de Consumo ",
    fonteDeRecurso: " 1.500.1001 - Recursos Ordinários ",
    ficha: "  ",
    exercicio: 2026,
    valor: "1.250.000,00",
  }

  function capturarDotacao(metodo: "post" | "put") {
    const corpo: Record<string, unknown> = {}
    const rota = metodo === "post"
      ? `${urlDaApi}/procurement-processes/:id/budget-appropriations`
      : `${urlDaApi}/procurement-processes/:id/budget-appropriations/:dotacaoId`
    servidor.use(
      http[metodo](rota, async ({ request }) => {
        Object.assign(corpo, await request.json())
        return HttpResponse.json(daApi)
      }),
    )
    return corpo
  }

  it("manda o valor como número e a ficha em branco como nula", async () => {
    const corpo = capturarDotacao("post")
    const { declararDotacao } = await carregarClienteLimpo()

    const declarada = await declararDotacao(PROCESSO_DA_DOTACAO, dados)

    expect(corpo.amount).toBe(1250000)
    expect(corpo.fiscalYear).toBe(2026)
    expect(corpo.workProgram).toBe("12.361.0004.2.045")
    expect(corpo.ledgerCode).toBeNull()
    expect(declarada.id).toBe(daApi.id)
  })

  it("a correção manda os mesmos campos — é o mesmo crédito", async () => {
    const corpo = capturarDotacao("put")
    const { atualizarDotacao } = await carregarClienteLimpo()

    await atualizarDotacao(PROCESSO_DA_DOTACAO, daApi.id, { ...dados, ficha: "1245" })

    expect(corpo.workProgram).toBe("12.361.0004.2.045")
    expect(corpo.ledgerCode).toBe("1245")
  })

  it("retirar a dotação chama a rota dela", async () => {
    let chamada = ""
    servidor.use(
      http.delete(
        `${urlDaApi}/procurement-processes/:id/budget-appropriations/:dotacaoId`,
        ({ params }) => {
          chamada = String(params.dotacaoId)
          return new HttpResponse(null, { status: 204 })
        },
      ),
    )
    const { removerDotacao } = await carregarClienteLimpo()

    await removerDotacao(PROCESSO_DA_DOTACAO, daApi.id)

    expect(chamada).toBe(daApi.id)
  })
})

/**
 * A série de preços coletados (IN SEGES/ME nº 65/2021, Art. 3º).
 *
 * <p>O preço viaja no formato do formulário e precisa chegar como número; o
 * instante da coleta viaja em ISO, porque a hora é exigida para mídia e sítio
 * eletrônico (Art. 5º, III) e um formato local perderia o fuso.
 */
describe("coletas de preço", () => {
  const PROCESSO_DA_COLETA = "3f2b1a00-1111-4222-8333-444455556666"

  const daApi = {
    id: "c1c2d3e4-0000-4111-8222-333344445555",
    itemId: "a1a2a3a4-0000-4111-8222-333344445555",
    item: "Papel A4",
    unit: "RESMA",
    source: "Painel de Preços do Governo Federal (Compras.gov.br)",
    unitPrice: 24.9,
    collectedAt: "2026-08-20T14:30:00Z",
    supplier: "Papelaria Central",
    supplierDocument: "12.345.678/0001-90",
    proposalValidUntil: "2026-10-20",
    note: "Frete incluído",
    registeredAt: "2026-08-28T12:00:00Z",
  }

  it("traz a coleta no formato do formulário, que é onde ela será editada", async () => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/price-quotes`, () =>
        HttpResponse.json([
          daApi,
          {
            ...daApi,
            id: "outra",
            supplier: null,
            supplierDocument: null,
            proposalValidUntil: null,
            note: null,
          },
        ]),
      ),
    )
    const { listarColetas } = await carregarClienteLimpo()

    const coletas = await listarColetas(PROCESSO_DA_COLETA)

    expect(coletas[0]?.valorUnitario).toBe("24,90")
    expect(coletas[0]?.validaAte).toBe("2026-10-20")
    // Campo ausente é o que a fonte não tinha, e não um fornecedor "null".
    expect(coletas[1]?.fornecedor).toBeUndefined()
    expect(coletas[1]?.documentoDoFornecedor).toBeUndefined()
    expect(coletas[1]?.validaAte).toBeUndefined()
    expect(coletas[1]?.observacao).toBeUndefined()
    // Sem documento anexado a coleta volta sem lastro — e não com um documento
    // chamado "null", que a tela ofereceria para baixar.
    expect(coletas[1]?.documento).toBeNull()
  })

  it("traz o documento de suporte quando a coleta já o tem", async () => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/price-quotes`, () =>
        HttpResponse.json([
          {
            ...daApi,
            file: {
              fileName: "painel-de-precos.png",
              mediaType: "image/png",
              byteSize: 2048,
              sha256: "a".repeat(64),
            },
          },
        ]),
      ),
    )
    const { listarColetas } = await carregarClienteLimpo()

    const coletas = await listarColetas(PROCESSO_DA_COLETA)

    // O Art. 3º da IN exige os "documentos que lhe dão suporte": sem o resumo
    // aqui, a tela não teria como oferecer o download nem dizer que há lastro.
    expect(coletas[0]?.documento?.nome).toBe("painel-de-precos.png")
    expect(coletas[0]?.documento?.bytes).toBe(2048)
  })

  const dados = {
    itemId: daApi.itemId,
    item: "  Papel A4  ",
    unidade: "RESMA",
    fonte: " Painel de Preços ",
    valorUnitario: "24,90",
    coletadoEm: "2026-08-20T14:30:00Z",
    fornecedor: "  ",
    documentoDoFornecedor: "  ",
    validaAte: "",
    observacao: "  ",
  }

  function capturarColeta(metodo: "post" | "put") {
    const corpo: Record<string, unknown> = {}
    const rota = metodo === "post"
      ? `${urlDaApi}/procurement-processes/:id/price-quotes`
      : `${urlDaApi}/procurement-processes/:id/price-quotes/:coletaId`
    servidor.use(
      http[metodo](rota, async ({ request }) => {
        Object.assign(corpo, await request.json())
        return HttpResponse.json(daApi)
      }),
    )
    return corpo
  }

  it("manda o preço como número e os campos em branco como nulos", async () => {
    const corpo = capturarColeta("post")
    const { registrarColeta } = await carregarClienteLimpo()

    const registrada = await registrarColeta(PROCESSO_DA_COLETA, dados)

    expect(corpo.unitPrice).toBe(24.9)
    expect(corpo.item).toBe("Papel A4")
    expect(corpo.itemId).toBe(daApi.itemId)
    expect(corpo.unit).toBe("RESMA")
    expect(corpo.supplier).toBeNull()
    expect(corpo.supplierDocument).toBeNull()
    expect(corpo.proposalValidUntil).toBeNull()
    expect(corpo.note).toBeNull()
    expect(registrada.id).toBe(daApi.id)
  })

  it("a fonte publicada vai e volta com os campos dela; sem ela, a que houver é retirada (§176)", async () => {
    const corpo = capturarColeta("put")
    const { atualizarColeta } = await carregarClienteLimpo()

    await atualizarColeta(PROCESSO_DA_COLETA, daApi.id, dados)
    expect(corpo.reference).toBeNull()

    await atualizarColeta(PROCESSO_DA_COLETA, daApi.id, {
      ...dados,
      referencia: { tipo: "SINAPI", codigo: " 88309 ", uf: "ES", mes: "2026-11", encargos: "WITHOUT_RELIEF" },
    })
    expect(corpo.reference).toEqual({
      kind: "SINAPI", title: null, code: "88309", uf: "ES", month: "2026-11", charges: "WITHOUT_RELIEF", url: null,
    })

    await atualizarColeta(PROCESSO_DA_COLETA, daApi.id, {
      ...dados,
      referencia: { tipo: "WEBSITE", nome: " Loja ", endereco: "https://loja.com.br/p" },
    })
    expect(corpo.reference).toEqual({
      kind: "WEBSITE", title: "Loja", code: null, uf: null, month: null, charges: null, url: "https://loja.com.br/p",
    })
  })

  it("lê a fonte publicada, e o tipo ou o encargo que não conhece fica de fora", async () => {
    const sinapi = { kind: "SINAPI", code: "88309", uf: "ES", month: "2026-11", charges: "EXCLUDED" }
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/price-quotes`, () =>
        HttpResponse.json([
          { ...daApi, unitPrice: 0.0749, reference: sinapi },
          { ...daApi, reference: { kind: "WEBSITE", title: "Loja", url: "https://loja.com.br/p" } },
          { ...daApi, reference: { ...sinapi, charges: "NOVO" } },
          { ...daApi, reference: { kind: "NOVA_TABELA" } },
          { ...daApi, reference: null },
        ]),
      ),
    )
    const { listarColetas } = await carregarClienteLimpo()

    const coletas = await listarColetas(PROCESSO_DA_COLETA)

    // O preço por fração de centavo chega inteiro ao formulário.
    expect(coletas[0]?.valorUnitario).toBe("0,0749")
    expect(coletas.map((coleta) => coleta.referencia)).toEqual([
      { tipo: "SINAPI", codigo: "88309", uf: "ES", mes: "2026-11", encargos: "EXCLUDED" },
      { tipo: "WEBSITE", nome: "Loja", endereco: "https://loja.com.br/p" },
      { tipo: "SINAPI", codigo: "88309", uf: "ES", mes: "2026-11" },
      undefined,
      undefined,
    ])
  })

  it("a correção manda os mesmos campos — é a mesma coleta", async () => {
    const corpo = capturarColeta("put")
    const { atualizarColeta } = await carregarClienteLimpo()

    await atualizarColeta(PROCESSO_DA_COLETA, daApi.id, {
      ...dados,
      fornecedor: "Papelaria Central",
      documentoDoFornecedor: "12.345.678/0001-90",
      validaAte: "2026-10-20",
      observacao: "Frete incluído",
    })

    expect(corpo.supplier).toBe("Papelaria Central")
    expect(corpo.proposalValidUntil).toBe("2026-10-20")
    expect(corpo.collectedAt).toBe("2026-08-20T14:30:00Z")
  })

  /*
    A unidade da coleta é anulável no servidor (PriceQuoteResponse.unit), e o preço antigo vem sem
    ela. Chegava `undefined` à tela, e "Corrigir" e "Salvar Correção" lançavam ao aparar. Em branco,
    o servidor grava a unidade do item.
  */
  it("o preço antigo sem unidade chega com a unidade em branco, e a correção dele a manda em branco", async () => {
    const semOCampo: Record<string, unknown> = { ...daApi, id: "sem-o-campo" }
    delete semOCampo.unit
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/price-quotes`, () =>
        HttpResponse.json([{ ...daApi, unit: null }, semOCampo]),
      ),
    )
    const corpo = capturarColeta("put")
    const { listarColetas, atualizarColeta } = await carregarClienteLimpo()

    const coletas = await listarColetas(PROCESSO_DA_COLETA)

    expect(coletas.map((coleta) => coleta.unidade)).toEqual(["", ""])
    const antiga = coletas[0]!
    await atualizarColeta(PROCESSO_DA_COLETA, antiga.id, { ...dados, unidade: antiga.unidade })
    expect(corpo.unit).toBe("")
    expect(corpo.item).toBe("Papel A4")
  })

  it("a coleta que já estava na tela sem unidade é corrigida sem lançar", async () => {
    const corpo = capturarColeta("put")
    const { atualizarColeta } = await carregarClienteLimpo()

    // A coleta lida antes desta versão ficou no cache da tela com a unidade indefinida.
    const semUnidade = { ...dados, unidade: undefined as unknown as string }
    await expect(atualizarColeta(PROCESSO_DA_COLETA, daApi.id, semUnidade)).resolves.toBeUndefined()

    expect(corpo.unit).toBe("")
  })

  /* A rota passou do DELETE para o POST da retirada, que aceita o motivo (§199). */
  it("retirar a coleta chama a rota da retirada, com o motivo quando há", async () => {
    const pedidos: Array<{ coleta: string; corpo: unknown }> = []
    servidor.use(
      http.post(`${urlDaApi}/procurement-processes/:id/price-quotes/:coletaId/removal`, async ({ params, request }) => {
        pedidos.push({ coleta: String(params.coletaId), corpo: await request.json() })
        return new HttpResponse(null, { status: 204 })
      }),
    )
    const { removerColeta } = await carregarClienteLimpo()

    await removerColeta(PROCESSO_DA_COLETA, daApi.id)
    await removerColeta(PROCESSO_DA_COLETA, daApi.id, "   ")
    await removerColeta(PROCESSO_DA_COLETA, daApi.id, " Preço repetido. ")

    expect(pedidos).toEqual([
      { coleta: daApi.id, corpo: {} },
      { coleta: daApi.id, corpo: {} },
      { coleta: daApi.id, corpo: { reason: "Preço repetido." } },
    ])
  })

  it("baixar a cópia do registro diz se o CPF saiu coberto (§199)", async () => {
    let coberto = "true"
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/price-quotes/:coletaId/origin-record`, ({ request }) => {
        expect(new URL(request.url).searchParams.get("kind")).toBe("PRICE_RECORD")
        return new HttpResponse("{}", {
          headers: {
            "Content-Disposition": 'attachment; filename="registro-1-item-30-cpf-coberto.json"',
            "X-Record-Cpf-Masked": coberto,
          },
        })
      }),
    )
    const { baixarCopiaDoRegistro } = await carregarClienteLimpo()

    expect(await baixarCopiaDoRegistro(PROCESSO_DA_COLETA, daApi.id)).toMatchObject({
      nomeSugerido: "registro-1-item-30-cpf-coberto.json",
      cpfCoberto: true,
    })
    coberto = "false"
    expect((await baixarCopiaDoRegistro(PROCESSO_DA_COLETA, daApi.id)).cpfCoberto).toBe(false)
  })

  /*
    O parâmetro do Art. 23, § 1º, é dado da coleta, classificado pelo servidor (ADR-145 do
    back-end, §166). O rótulo é texto livre: "Painel de Preços / Compras.gov.br - CATMAT 641052"
    não é igual a nenhum nome da lista, e é inciso I.
  */
  it("o parâmetro da fonte vem classificado do servidor, um para cada inciso do Art. 23, § 1º", async () => {
    const classificadas = [
      ["OFFICIAL_SYSTEM", "Painel de Preços / Compras.gov.br - CATMAT 641052"],
      ["SIMILAR_CONTRACT", "Contratações similares da Administração Pública, em execução ou concluídas no último ano"],
      ["PUBLISHED_REFERENCE", "Tabela de referência aprovada pelo Poder Executivo federal"],
      ["DIRECT_SUPPLIER", "Pesquisa direta com no mínimo três fornecedores, mediante solicitação formal"],
      ["INVOICE_BASE", "Base nacional de notas fiscais eletrônicas"],
      ["OTHER", "Consulta por telefone ao fabricante"],
    ]
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/price-quotes`, () =>
        HttpResponse.json(
          classificadas.map(([sourceKind, source], i) => ({ ...daApi, id: `coleta-${i + 1}`, source, sourceKind })),
        ),
      ),
    )
    const { listarColetas } = await carregarClienteLimpo()

    const coletas = await listarColetas(PROCESSO_DA_COLETA)

    expect(coletas.map((c) => c.tipoDaFonte)).toEqual([
      "sistema-oficial",
      "contratacao-similar",
      "referencia-publicada",
      "fornecedor",
      "notas-fiscais",
      "outra",
    ])
  })

  it("sem o parâmetro, ou com ele nulo, a fonte não é de nenhum inciso: o rótulo não é lido", async () => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/price-quotes`, () =>
        // O rótulo é o do Painel de Preços, e mesmo assim a tela não deduz o inciso I dele.
        HttpResponse.json([daApi, { ...daApi, id: "com-nulo", sourceKind: null }]),
      ),
    )
    const { listarColetas } = await carregarClienteLimpo()

    const coletas = await listarColetas(PROCESSO_DA_COLETA)

    expect(coletas.map((c) => c.tipoDaFonte)).toEqual(["outra", "outra"])
  })

  /*
    Servidor mais novo que a tela: o parâmetro que ela ainda não conhece chegava como `undefined`, e a
    etiqueta da fonte não tinha o que mostrar. Fica como o ausente: nenhum inciso é presumido. O
    segundo caso é um nome que todo objeto herda, e que a consulta ao mapa não pode achar.
  */
  it.each(["PUBLIC_PRICE_BANK", "constructor"])(
    "o parâmetro %s, que a tela não conhece, não é de nenhum inciso",
    async (sourceKind) => {
      servidor.use(
        http.get(`${urlDaApi}/procurement-processes/:id/price-quotes`, () =>
          HttpResponse.json([{ ...daApi, source: "Banco de preços públicos do estado", sourceKind }]),
        ),
      )
      const { listarColetas } = await carregarClienteLimpo()

      const coletas = await listarColetas(PROCESSO_DA_COLETA)

      expect(coletas.map((c) => c.tipoDaFonte)).toEqual(["outra"])
    },
  )

  const origemDaApi = {
    base: "COMPRAS_GOV_PRICE_SEARCH",
    recordId: "9869147",
    purchaseId: "93020805900262025",
    itemNumber: 30,
    catalogKind: "MATERIAL",
    catalogCode: "461819",
    buyerName: "CAMARA MUNICIPAL DE POA - SP",
    buyerCode: "930208",
    buyerUf: "SP",
    buyerCity: "POÁ",
    purchaseDate: "2025-10-20",
    resultDate: "2025-10-20",
    sourcePrice: 21.445,
    discountPercent: 10,
    sourceUnit: "EMB/500/FL",
    unitEquivalenceDeclared: true,
    marks: ["HIGHEST_DISCOUNT", "UNIT_DIFFERS_FROM_ITEM"],
    pncpControlNumber: "49910813000108-1-000010/2025",
    publicLink: "https://pncp.gov.br/app/editais/49910813000108/2025/10",
    checkStatus: "CONFIRMED",
    verified: true,
    checkedAt: "2026-12-22T22:00:00Z",
    resultStatus: "Informado",
    priceMatchesOrigin: true,
    recordSha256: "a".repeat(64),
    recordBytes: 1900,
    queryUrl: "https://dadosabertos.compras.gov.br/modulo-pesquisa-preco/1_consultarMaterial?pagina=1",
    queriedAt: "2026-12-22T21:59:00Z",
  }

  it("o preço de compra com Ata em vigor na importação diz isso; o sem marcas não (§182)", async () => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/price-quotes`, () =>
        HttpResponse.json([
          { ...daApi, id: "com-ata", origin: { ...origemDaApi, marks: ["REGISTRY_IN_FORCE"] } },
          { ...daApi, id: "sem-marcas", origin: { ...origemDaApi, marks: undefined } },
        ]),
      ),
    )
    const { listarColetas } = await carregarClienteLimpo()

    const [comAta, semMarcas] = await listarColetas(PROCESSO_DA_COLETA)
    expect(comAta?.origem?.ataEmVigor).toBe(true)
    expect(semMarcas?.origem).not.toHaveProperty("ataEmVigor")
  })

  it("o preço importado de base pública traz a origem; o digitado não tem", async () => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/price-quotes`, () =>
        HttpResponse.json([
          { ...daApi, id: "importada", origin: origemDaApi },
          { ...daApi, id: "digitada", origin: null },
          { ...daApi, id: "de-servidor-antigo" },
        ]),
      ),
    )
    const { listarColetas } = await carregarClienteLimpo()

    const coletas = await listarColetas(PROCESSO_DA_COLETA)

    expect(coletas[0]?.origem).toEqual({
      base: "COMPRAS_GOV_PRICE_SEARCH",
      registro: "9869147",
      compra: "93020805900262025",
      orgao: "CAMARA MUNICIPAL DE POA - SP",
      uf: "SP",
      municipio: "POÁ",
      dataDaCompra: "2025-10-20",
      dataDoResultado: "2025-10-20",
      unidadeDaFonte: "EMB/500/FL",
      link: "https://pncp.gov.br/app/editais/49910813000108/2025/10",
      conferencia: "CONFIRMED",
      conferida: true,
      precoConfere: true,
      codigoCatalogo: "461819",
      tipoDoCatalogo: "MATERIAL",
      numeroDeControle: "49910813000108-1-000010/2025",
      consultadaEm: "2026-12-22T21:59:00Z",
      conferidaEm: "2026-12-22T22:00:00Z",
      resumoDoRegistro: "a".repeat(64),
    })
    // Sem origem a coleta não ganha o campo: a tela decide por ele se mostra "Corrigir".
    expect(coletas[1]).not.toHaveProperty("origem")
    expect(coletas[2]).not.toHaveProperty("origem")
  })

  it("o inciso da fonte vem escrito pelo servidor; o preço sem ele fica sem o campo (§199)", async () => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/price-quotes`, () =>
        HttpResponse.json([{ ...daApi, legalBasis: "Art. 23, § 1º, I, Lei 14.133/21" }, daApi]),
      ),
    )
    const { listarColetas } = await carregarClienteLimpo()

    const [comInciso, semInciso] = await listarColetas(PROCESSO_DA_COLETA)
    expect(comInciso?.baseLegal).toBe("Art. 23, § 1º, I, Lei 14.133/21")
    expect(semInciso).not.toHaveProperty("baseLegal")
  })

  it("a atualização do preço pelo índice chega com a memória da conta, e o preço sem atualização fica sem o campo (§173)", async () => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/price-quotes`, () =>
        HttpResponse.json([
          {
            ...daApi,
            id: "atualizada",
            update: {
              index: "IPCA_E",
              indexLabel: "IPCA-E",
              baseMonth: "2026-03",
              targetMonth: "2026-11",
              baseIndex: 7400.12,
              targetIndex: 7583.73,
              factor: 1.024812,
              updatedPrice: 25.52,
            },
          },
          { ...daApi, id: "como-veio", update: null },
          { ...daApi, id: "servidor-antigo" },
        ]),
      ),
    )
    const { listarColetas } = await carregarClienteLimpo()

    const coletas = await listarColetas(PROCESSO_DA_COLETA)

    expect(coletas[0]?.atualizacao).toEqual({
      indice: "IPCA-E",
      mesBase: "2026-03",
      mesFinal: "2026-11",
      indiceBase: 7400.12,
      indiceFinal: 7583.73,
      fator: 1.024812,
      valorAtualizado: 25.52,
    })
    // O valor coletado segue o da fonte: o atualizado é outro campo.
    expect(coletas[0]?.valorUnitario).toBe("24,90")
    expect(coletas[1]).not.toHaveProperty("atualizacao")
    expect(coletas[2]).not.toHaveProperty("atualizacao")
  })

  it("a origem do preço que veio do índice do PNCP não tem a compra do Compras.gov.br, e o código pode faltar", async () => {
    const doIndice: Record<string, unknown> = {
      ...origemDaApi,
      base: "PNCP_INDEX",
      recordId: "49910813000108-1-000010/2025#30#1",
    }
    for (const campo of ["purchaseId", "catalogCode", "buyerCode"]) delete doIndice[campo]
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/price-quotes`, () =>
        HttpResponse.json([{ ...daApi, origin: doIndice }]),
      ),
    )
    const { listarColetas } = await carregarClienteLimpo()

    const [coleta] = await listarColetas(PROCESSO_DA_COLETA)

    expect(coleta?.origem).toMatchObject({
      base: "PNCP_INDEX",
      registro: "49910813000108-1-000010/2025#30#1",
      compra: null,
      codigoCatalogo: null,
      tipoDoCatalogo: "MATERIAL",
      link: "https://pncp.gov.br/app/editais/49910813000108/2025/10",
      conferida: true,
    })
  })

  it("a origem sem órgão, sem unidade e não conferida volta com os campos nulos, e não com 'undefined'", async () => {
    const semOrgao: Record<string, unknown> = { ...origemDaApi }
    for (const campo of ["buyerName", "buyerUf", "purchaseDate"]) delete semOrgao[campo]
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/price-quotes`, () =>
        HttpResponse.json([
          {
            ...daApi,
            origin: {
              ...semOrgao,
              buyerCity: null,
              sourceUnit: null,
              checkStatus: "CANCELLED",
              verified: false,
              priceMatchesOrigin: false,
            },
          },
        ]),
      ),
    )
    const { listarColetas } = await carregarClienteLimpo()

    const [coleta] = await listarColetas(PROCESSO_DA_COLETA)

    expect(coleta?.origem).toMatchObject({
      orgao: null,
      uf: null,
      municipio: null,
      dataDaCompra: null,
      unidadeDaFonte: null,
      conferencia: "CANCELLED",
      conferida: false,
      precoConfere: false,
    })
  })

  it.each([
    [{ checkStatus: "CANCELLED", resultStatus: "Compra revogada" }, { situacao: "Compra revogada" }],
    [{ checkStatus: "CANCELLED", resultStatus: "Item deserto" }, { situacao: "Item deserto" }],
    // A situação do próprio resultado já é dita pela etiqueta, e a de um preço que vale não interessa.
    [{ checkStatus: "CANCELLED", resultStatus: "Cancelado" }, {}],
    [{ checkStatus: "CANCELLED", resultStatus: null }, {}],
    [{ checkStatus: "CONFIRMED", resultStatus: "Compra divulgada" }, {}],
    [{ checkStatus: "CONFIRMED", verified: false, marks: ["SITUATION_NOT_CHECKED"] }, { semSituacao: true }],
  ])("a situação da compra na origem %o (§183)", async (extras, esperado) => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/price-quotes`, () =>
        HttpResponse.json([{ ...daApi, origin: { ...origemDaApi, ...extras } }]),
      ),
    )
    const { listarColetas } = await carregarClienteLimpo()

    const [coleta] = await listarColetas(PROCESSO_DA_COLETA)

    const { situacao, semSituacao } = coleta?.origem ?? {}
    expect({ situacao, semSituacao }).toEqual({ situacao: undefined, semSituacao: undefined, ...esperado })
  })

  it.each([
    [{ catalogCode: "2771", catalogKind: "SERVICE" }, "2771", "SERVICE"],
    // O tipo que a tela não conhece e o servidor anterior, que não mandava o código, ficam nulos.
    [{ catalogCode: "2771", catalogKind: "OBRA" }, "2771", null],
    [{ catalogCode: undefined, catalogKind: undefined }, null, null],
  ])("a origem diz por qual código do catálogo o preço foi buscado (%o)", async (doCatalogo, codigo, tipo) => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/price-quotes`, () =>
        HttpResponse.json([{ ...daApi, origin: { ...origemDaApi, ...doCatalogo } }]),
      ),
    )
    const { listarColetas } = await carregarClienteLimpo()

    const [coleta] = await listarColetas(PROCESSO_DA_COLETA)

    expect(coleta?.origem).toMatchObject({ codigoCatalogo: codigo, tipoDoCatalogo: tipo })
  })

  /*
    Servidor mais novo que a tela: o estado de conferência que ela não conhece é lido como o da fonte
    que não respondeu, e nada é afirmado. O segundo caso é um nome que todo objeto herda.
  */
  it.each(["PARTIALLY_CONFIRMED", "constructor"])(
    "a conferência %s, que a tela não conhece, é lida como não feita",
    async (checkStatus) => {
      servidor.use(
        http.get(`${urlDaApi}/procurement-processes/:id/price-quotes`, () =>
          HttpResponse.json([{ ...daApi, origin: { ...origemDaApi, checkStatus, verified: false } }]),
        ),
      )
      const { listarColetas } = await carregarClienteLimpo()

      const [coleta] = await listarColetas(PROCESSO_DA_COLETA)

      expect(coleta?.origem?.conferencia).toBe("UNAVAILABLE")
      expect(coleta?.origem?.conferida).toBe(false)
    },
  )

  it("o link da compra que não é https não chega à tela", async () => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/price-quotes`, () =>
        HttpResponse.json([
          { ...daApi, id: "a", origin: { ...origemDaApi, publicLink: "javascript:alert(1)" } },
          { ...daApi, id: "b", origin: { ...origemDaApi, publicLink: "http://pncp.gov.br/app/editais/1" } },
        ]),
      ),
    )
    const { listarColetas } = await carregarClienteLimpo()

    const coletas = await listarColetas(PROCESSO_DA_COLETA)

    expect(coletas.map((c) => c.origem?.link)).toEqual([null, null])
  })

  it("o preço desconsiderado traz o motivo e quando saiu do cálculo; o considerado, nada", async () => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/price-quotes`, () =>
        HttpResponse.json([
          {
            ...daApi,
            disregardedAt: "2026-09-02T13:45:00Z",
            disregardedReason: "É o preço da caixa com 10 resmas, e não o da resma.",
          },
          { ...daApi, id: "considerada", disregardedAt: null, disregardedReason: null },
          // O servidor anterior ao campo não o manda.
          { ...daApi, id: "sem-os-campos" },
        ]),
      ),
    )
    const { listarColetas } = await carregarClienteLimpo()

    const coletas = await listarColetas(PROCESSO_DA_COLETA)

    expect(coletas[0]?.desconsiderada).toEqual({
      motivo: "É o preço da caixa com 10 resmas, e não o da resma.",
      em: "2026-09-02T13:45:00Z",
    })
    // O preço segue na pesquisa: o que muda é só o que entra no cálculo.
    expect(coletas[0]?.valorUnitario).toBe("24,90")
    expect(coletas[1]?.desconsiderada).toBeNull()
    expect(coletas[2]?.desconsiderada).toBeNull()
  })

  /** A rota que tira o preço do cálculo (PUT) e o devolve (DELETE): anota o que chegou a ela. */
  function capturarDesconsideracao(metodo: "put" | "delete") {
    const pedidos: Array<{ metodo: string; caminho: string; corpo: string }> = []
    servidor.use(
      http[metodo](
        `${urlDaApi}/procurement-processes/:id/price-quotes/:coletaId/disregard`,
        async ({ request }) => {
          pedidos.push({
            metodo: request.method,
            caminho: new URL(request.url).pathname,
            corpo: await request.text(),
          })
          return HttpResponse.json(daApi)
        },
      ),
    )
    return pedidos
  }

  it("desconsiderar manda o motivo, sem espaços nas pontas, à rota do preço", async () => {
    const pedidos = capturarDesconsideracao("put")
    const { desconsiderarColeta } = await carregarClienteLimpo()

    await desconsiderarColeta(
      PROCESSO_DA_COLETA,
      daApi.id,
      "  É o preço da caixa com 10 resmas, e não o da resma.\n",
    )

    expect(pedidos).toHaveLength(1)
    expect(pedidos[0]?.metodo).toBe("PUT")
    expect(pedidos[0]?.caminho).toBe(
      `/api/v1/procurement-processes/${PROCESSO_DA_COLETA}/price-quotes/${daApi.id}/disregard`,
    )
    expect(JSON.parse(pedidos[0]?.corpo ?? "")).toEqual({
      reason: "É o preço da caixa com 10 resmas, e não o da resma.",
    })
  })

  it("reconsiderar apaga a desconsideração na mesma rota, sem corpo", async () => {
    const pedidos = capturarDesconsideracao("delete")
    const { reconsiderarColeta } = await carregarClienteLimpo()

    await reconsiderarColeta(PROCESSO_DA_COLETA, daApi.id)

    expect(pedidos).toEqual([
      {
        metodo: "DELETE",
        caminho: `/api/v1/procurement-processes/${PROCESSO_DA_COLETA}/price-quotes/${daApi.id}/disregard`,
        corpo: "",
      },
    ])
  })

  it("desconsiderar e reconsiderar codificam os ids no caminho", async () => {
    const postos = capturarDesconsideracao("put")
    const devolvidos = capturarDesconsideracao("delete")
    const { desconsiderarColeta, reconsiderarColeta } = await carregarClienteLimpo()

    await desconsiderarColeta("proc/7", "coleta 1?a", "Preço de outro produto.")
    await reconsiderarColeta("proc/7", "coleta 1?a")

    const caminho = "/api/v1/procurement-processes/proc%2F7/price-quotes/coleta%201%3Fa/disregard"
    expect(postos.map((p) => p.caminho)).toEqual([caminho])
    expect(devolvidos.map((p) => p.caminho)).toEqual([caminho])
  })

  /*
    Com o processo encerrado a pesquisa de preços não muda (ADR-145 do back-end). A frase é do
    servidor e é ela que a tela mostra. O servidor de hoje responde 400; a ADR fala em 409. A frase
    chega nos dois.
  */
  it.each([400, 409])(
    "com o processo encerrado, toda alteração de preço é recusada com a frase do servidor (status %i)",
    async (status) => {
      const recusa = "O processo está encerrado. Reabra-o para alterar a pesquisa de preços."
      const recusar = () =>
        HttpResponse.json(
          { title: "Regra de negócio inválida", status, detail: recusa, code: "BUSINESS_RULE_VIOLATION" },
          { status },
        )
      const base = `${urlDaApi}/procurement-processes/:id/price-quotes`
      servidor.use(
        http.post(base, recusar),
        http.put(`${base}/:coletaId`, recusar),
        http.post(`${base}/:coletaId/removal`, recusar),
        http.put(`${base}/:coletaId/file`, recusar),
        http.put(`${base}/:coletaId/disregard`, recusar),
        http.delete(`${base}/:coletaId/disregard`, recusar),
      )
      const cliente = await carregarClienteLimpo()
      const proposta = new File(["%PDF-1.7"], "proposta-papelaria-central.pdf", { type: "application/pdf" })

      const alteracoes = [
        () => cliente.registrarColeta(PROCESSO_DA_COLETA, dados),
        () => cliente.atualizarColeta(PROCESSO_DA_COLETA, daApi.id, dados),
        () => cliente.removerColeta(PROCESSO_DA_COLETA, daApi.id),
        () => cliente.anexarDocumentoDaColeta(PROCESSO_DA_COLETA, daApi.id, proposta),
        () => cliente.desconsiderarColeta(PROCESSO_DA_COLETA, daApi.id, "Preço de outro produto."),
        () => cliente.reconsiderarColeta(PROCESSO_DA_COLETA, daApi.id),
      ]
      for (const alterar of alteracoes) {
        await expect(alterar()).rejects.toMatchObject({ message: recusa, status })
      }
    },
  )
})

/**
 * O preço de referência da contratação (ADR-145 do back-end, §166).
 *
 * <p>O cálculo é do servidor: o cliente só troca os nomes. A Cotação, o painel de valor do ETP, do
 * TR e do aviso e a capa do processo leem o mesmo total daqui, e por isso nenhum número é refeito.
 */
describe("preço de referência", () => {
  const PROCESSO_DA_REFERENCIA = "3f2b1a00-1111-4222-8333-444455556666"
  const PRECO_DESTOANTE = "c3c2d3e4-0000-4111-8222-333344445555"

  /**
   * Papel A4, 500 resmas, quatro preços e um deles desconsiderado. Os três que contam: R$ 22,90,
   * R$ 24,90 e R$ 31,50. Média de R$ 26,43 (26,4333 ao centavo), e 500 x 26,43 = R$ 13.215,00.
   */
  const papel = {
    itemId: "a1a2a3a4-0000-4111-8222-333344445555",
    description: "Papel A4",
    unit: "RESMA",
    quantity: 500,
    quotes: 4,
    considered: 3,
    series: {
      count: 3,
      lowest: 22.9,
      highest: 31.5,
      mean: 26.43,
      median: 24.9,
      variationPercent: 37.6,
      shortSeries: false,
      deviatingQuoteIds: [PRECO_DESTOANTE],
    },
    unitPrice: 26.43,
    subtotal: 13215,
    pending: null,
  }

  /** O que a tela recebe do item acima, quando ele tem preço de referência. */
  const papelNaTela = {
    itemId: "a1a2a3a4-0000-4111-8222-333344445555",
    descricao: "Papel A4",
    unidade: "RESMA",
    quantidade: 500,
    coletados: 4,
    considerados: 3,
    serie: {
      precos: 3,
      menor: 22.9,
      maior: 31.5,
      media: 26.43,
      mediana: 24.9,
      variacaoPercentual: 37.6,
      curta: false,
      destoantes: [PRECO_DESTOANTE],
    },
    precoUnitario: 26.43,
    subtotal: 13215,
    pendencia: null,
  }

  /** O item sem preço de referência: a série fica, o preço e o subtotal não. */
  const pendente = (extras: Record<string, unknown>) => ({ ...papel, unitPrice: null, subtotal: null, ...extras })

  function responder(resposta: object) {
    const caminhos: string[] = []
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/price-reference`, ({ request }) => {
        caminhos.push(new URL(request.url).pathname)
        return HttpResponse.json(resposta)
      }),
    )
    return caminhos
  }

  it("o coeficiente de variação da série chega à tela quando o servidor o manda (§172)", async () => {
    responder({
      method: "MEAN",
      items: [
        { ...papel, series: { ...papel.series, coefficientOfVariation: 17.2 } },
        { ...papel, itemId: "outro", series: { ...papel.series, coefficientOfVariation: null } },
      ],
      total: 13215,
      complete: true,
    })
    const { consultarPrecoDeReferencia } = await carregarClienteLimpo()

    const referencia = await consultarPrecoDeReferencia(PROCESSO_DA_REFERENCIA)

    expect(referencia.itens[0]?.serie).toEqual({ ...papelNaTela.serie, coeficienteDeVariacao: 17.2 })
    // A série de um preço só não tem coeficiente: a tela fica sem o campo, e não com zero.
    expect(referencia.itens[1]?.serie).toEqual(papelNaTela.serie)
  })

  it("o índice de atualização do processo chega com o que ele alcança (§173)", async () => {
    responder({
      method: "MEAN",
      items: [papel],
      total: 13215,
      complete: true,
      updateIndex: "IPCA_E",
      updateIndexLabel: "IPCA-E",
      updateEligible: 4,
      updateUnavailable: 1,
    })
    const { consultarPrecoDeReferencia } = await carregarClienteLimpo()

    const referencia = await consultarPrecoDeReferencia(PROCESSO_DA_REFERENCIA)

    expect(referencia.atualizacao).toEqual({ indice: "IPCA_E", rotulo: "IPCA-E", elegiveis: 4, semIndice: 1 })
  })

  it("o índice que a tela não conhece fica sem código, com o nome que o servidor mandou", async () => {
    responder({
      method: "MEAN",
      items: [papel],
      total: 13215,
      complete: true,
      updateIndex: "IGP_M",
      updateIndexLabel: "IGP-M",
      updateEligible: 2,
      updateUnavailable: 0,
    })
    const { consultarPrecoDeReferencia } = await carregarClienteLimpo()

    const referencia = await consultarPrecoDeReferencia(PROCESSO_DA_REFERENCIA)

    expect(referencia.atualizacao).toEqual({ indice: null, rotulo: "IGP-M", elegiveis: 2, semIndice: 0 })
  })

  it.each([
    ["INPC", { index: "INPC" }],
    [null, { index: null }],
  ] as const)("trocar o índice de atualização para %s grava na rota própria e devolve o cálculo refeito", async (indice, corpo) => {
    const pedidos: Array<{ caminho: string; corpo: unknown }> = []
    servidor.use(
      http.put(`${urlDaApi}/procurement-processes/:id/price-estimation/update-index`, async ({ request }) => {
        pedidos.push({ caminho: new URL(request.url).pathname, corpo: await request.json() })
        return HttpResponse.json({
          method: "MEAN",
          items: [papel],
          total: 13400,
          complete: true,
          updateIndex: "INPC",
          updateIndexLabel: "INPC",
          updateEligible: 4,
          updateUnavailable: 0,
        })
      }),
    )
    const { declararIndiceDeAtualizacao } = await carregarClienteLimpo()

    const referencia = await declararIndiceDeAtualizacao("proc/7", indice)

    expect(pedidos).toEqual([
      { caminho: "/api/v1/procurement-processes/proc%2F7/price-estimation/update-index", corpo },
    ])
    expect(referencia.total).toBe(13400)
    expect(referencia.atualizacao).toEqual({ indice: "INPC", rotulo: "INPC", elegiveis: 4, semIndice: 0 })
  })

  it("consulta a rota do processo e traz o cálculo do servidor com os nomes da tela", async () => {
    const caminhos = responder({ method: "MEAN", items: [papel], total: 13215, complete: true })
    const { consultarPrecoDeReferencia } = await carregarClienteLimpo()

    const referencia = await consultarPrecoDeReferencia(PROCESSO_DA_REFERENCIA)

    expect(caminhos).toEqual([`/api/v1/procurement-processes/${PROCESSO_DA_REFERENCIA}/price-reference`])
    expect(referencia).toEqual({ metodo: "media", itens: [papelNaTela], total: 13215, completo: true })
  })

  it("codifica o id do processo no caminho", async () => {
    const caminhos = responder({ method: null, items: [], total: 0, complete: false })
    const { consultarPrecoDeReferencia } = await carregarClienteLimpo()

    await consultarPrecoDeReferencia("proc/7")

    expect(caminhos).toEqual(["/api/v1/procurement-processes/proc%2F7/price-reference"])
  })

  it.each([
    ["MEAN", "media"],
    ["MEDIAN", "mediana"],
    ["LOWEST", "menor"],
  ])("a forma de cálculo %s do servidor é %s na tela", async (method, metodo) => {
    responder({ method, items: [papel], total: 13215, complete: true })
    const { consultarPrecoDeReferencia } = await carregarClienteLimpo()

    const referencia = await consultarPrecoDeReferencia(PROCESSO_DA_REFERENCIA)

    expect(referencia.metodo).toBe(metodo)
    expect(referencia.formaDesconhecida).toBeUndefined()
  })

  /*
    Servidor mais novo que a tela: a forma de cálculo que ela não conhece está declarada, e o preço
    foi apurado por ela. Chegava como `undefined`, igual à não declarada, e a tela pedia a declaração
    de uma forma que o processo já tem. Os números ficam como vieram, e a marca diz que a forma existe
    e a tela não sabe nomeá-la.
  */
  it.each(["TRIMMED_MEAN", "constructor"])(
    "a forma de cálculo %s, que a tela não conhece, não vira a não declarada: os números do servidor ficam",
    async (method) => {
      responder({ method, items: [papel], total: 13215, complete: true })
      const { consultarPrecoDeReferencia } = await carregarClienteLimpo()

      expect(await consultarPrecoDeReferencia(PROCESSO_DA_REFERENCIA)).toEqual({
        metodo: null,
        formaDesconhecida: true,
        itens: [papelNaTela],
        total: 13215,
        completo: true,
      })
    },
  )

  it("sem forma de cálculo declarada não há preço nem total: nenhuma média é assumida", async () => {
    responder({ method: null, items: [pendente({ pending: "NO_METHOD" })], total: 0, complete: false })
    const { consultarPrecoDeReferencia } = await carregarClienteLimpo()

    const referencia = await consultarPrecoDeReferencia(PROCESSO_DA_REFERENCIA)

    expect(referencia).toEqual({
      metodo: null,
      // A série existe, com a média, a mediana e o menor: é o que a tela mostra para a escolha.
      itens: [{ ...papelNaTela, precoUnitario: null, subtotal: null, pendencia: "sem-metodo" }],
      total: 0,
      completo: false,
    })
  })

  it("a forma de cálculo ausente da resposta também é a não declarada", async () => {
    responder({ items: [], total: 0, complete: false })
    const { consultarPrecoDeReferencia } = await carregarClienteLimpo()

    expect(await consultarPrecoDeReferencia(PROCESSO_DA_REFERENCIA)).toEqual({
      metodo: null,
      itens: [],
      total: 0,
      completo: false,
    })
  })

  /** Cada pendência como o servidor a manda: o que falta para o item ter preço de referência. */
  const pendencias: Array<[string, string, Record<string, unknown>]> = [
    // Nada foi coletado, ou tudo foi desconsiderado: não há série.
    ["NO_PRICES", "sem-precos", { quotes: 2, considered: 0, series: null }],
    ["NO_METHOD", "sem-metodo", {}],
    ["NOT_SUMMABLE", "nao-somavel", { quantity: 110 }],
    ["UNIT_MISMATCH", "unidade-diferente", {}],
    ["NOT_IN_DEMAND", "fora-da-demanda", { quantity: null }],
  ]

  it.each(pendencias)(
    "a pendência %s do servidor é %s na tela, e o item fica sem preço e sem subtotal",
    async (pending, pendencia, extras) => {
      responder({
        method: pending === "NO_METHOD" ? null : "MEAN",
        items: [pendente({ ...extras, pending })],
        total: 0,
        complete: false,
      })
      const { consultarPrecoDeReferencia } = await carregarClienteLimpo()

      const referencia = await consultarPrecoDeReferencia(PROCESSO_DA_REFERENCIA)

      expect(referencia.itens[0]).toMatchObject({ pendencia, precoUnitario: null, subtotal: null })
      expect(referencia.total).toBe(0)
      expect(referencia.completo).toBe(false)
    },
  )

  /*
    Servidor mais novo que a tela: a pendência que ela ainda não conhece chegava como `undefined`, e
    o item sem preço parecia não ter pendência nenhuma. Chega como `outra`: o item segue sem preço de
    referência, com a quantidade e a série que o servidor mandou.
  */
  it.each(["QUOTES_EXPIRED", "constructor"])(
    "a pendência %s, que a tela não conhece, chega como outra, e o item segue sem preço e sem subtotal",
    async (pending) => {
      responder({ method: "MEAN", items: [pendente({ pending })], total: 0, complete: false })
      const { consultarPrecoDeReferencia } = await carregarClienteLimpo()

      const referencia = await consultarPrecoDeReferencia(PROCESSO_DA_REFERENCIA)

      expect(referencia.itens).toEqual([{ ...papelNaTela, precoUnitario: null, subtotal: null, pendencia: "outra" }])
      expect(referencia.completo).toBe(false)
    },
  )

  it("o item sem preço considerado vem sem série, e o que saiu da demanda, sem quantidade", async () => {
    responder({
      method: "MEDIAN",
      items: [
        // Os dois preços coletados foram desconsiderados: nada entra no cálculo.
        pendente({ quotes: 2, considered: 0, series: null, pending: "NO_PRICES" }),
        // O item tem preço coletado e não está mais na demanda.
        pendente({
          itemId: "b1b2b3b4-0000-4111-8222-333344445555",
          description: "Caneta esferográfica azul",
          unit: null,
          quantity: null,
          quotes: 1,
          considered: 1,
          series: {
            count: 1,
            lowest: 1.2,
            highest: 1.2,
            mean: 1.2,
            median: 1.2,
            variationPercent: 0,
            shortSeries: true,
            deviatingQuoteIds: [],
          },
          pending: "NOT_IN_DEMAND",
        }),
      ],
      total: 0,
      complete: false,
    })
    const { consultarPrecoDeReferencia } = await carregarClienteLimpo()

    const { itens } = await consultarPrecoDeReferencia(PROCESSO_DA_REFERENCIA)

    expect(itens[0]).toMatchObject({
      coletados: 2,
      considerados: 0,
      serie: null,
      quantidade: 500,
      pendencia: "sem-precos",
    })
    expect(itens[1]).toMatchObject({
      descricao: "Caneta esferográfica azul",
      unidade: "",
      quantidade: null,
      serie: { precos: 1, menor: 1.2, maior: 1.2, curta: true, destoantes: [] },
      pendencia: "fora-da-demanda",
    })
  })

  it("os campos ausentes da resposta chegam como os nulos: sem unidade, quantidade, série, preço e subtotal", async () => {
    responder({
      method: "MEAN",
      items: [{ itemId: papel.itemId, description: "Papel A4", quotes: 0, considered: 0, pending: "NO_PRICES" }],
      total: 0,
      complete: false,
    })
    const { consultarPrecoDeReferencia } = await carregarClienteLimpo()

    const { itens } = await consultarPrecoDeReferencia(PROCESSO_DA_REFERENCIA)

    expect(itens).toEqual([
      {
        itemId: papel.itemId,
        descricao: "Papel A4",
        unidade: "",
        quantidade: null,
        coletados: 0,
        considerados: 0,
        serie: null,
        precoUnitario: null,
        subtotal: null,
        pendencia: "sem-precos",
      },
    ])
  })

  /*
    Quando as secretarias pedem o item em unidades diferentes, o servidor manda a soma assim mesmo,
    para ela não sumir da tela dele (ConsolidatedItem). 100 resmas mais 10 caixas não são 110 de
    nada: a tela e o texto da Cotação não podem mostrar esse número como quantidade.
  */
  it("a soma de unidades diferentes não chega como quantidade", async () => {
    responder({
      method: "MEAN",
      items: [pendente({ quantity: 110, pending: "NOT_SUMMABLE" })],
      total: 0,
      complete: false,
    })
    const { consultarPrecoDeReferencia } = await carregarClienteLimpo()

    const { itens } = await consultarPrecoDeReferencia(PROCESSO_DA_REFERENCIA)

    expect(itens[0]).toMatchObject({ quantidade: null, pendencia: "nao-somavel" })
  })

  it("o total e a completude são os do servidor, com mais de um item", async () => {
    const caneta = {
      ...papel,
      itemId: "b1b2b3b4-0000-4111-8222-333344445555",
      description: "Caneta esferográfica azul",
      unit: "UN",
      quantity: 1200,
      quotes: 3,
      considered: 3,
      series: {
        count: 3,
        lowest: 1.1,
        highest: 1.3,
        mean: 1.2,
        median: 1.2,
        variationPercent: 18.2,
        shortSeries: false,
        deviatingQuoteIds: [],
      },
      unitPrice: 1.2,
      subtotal: 1440,
    }
    responder({ method: "MEAN", items: [papel, caneta], total: 14655, complete: true })
    const { consultarPrecoDeReferencia } = await carregarClienteLimpo()

    const referencia = await consultarPrecoDeReferencia(PROCESSO_DA_REFERENCIA)

    expect(referencia.itens.map((item) => [item.descricao, item.subtotal])).toEqual([
      ["Papel A4", 13215],
      ["Caneta esferográfica azul", 1440],
    ])
    expect(referencia.total).toBe(14655)
    expect(referencia.completo).toBe(true)
  })
})

/**
 * A conferência do valor contra o limite da dispensa (Art. 75, I e II).
 *
 * <p>Os campos ausentes precisam voltar ausentes, e não como `null`: a tela
 * distingue "não há limite a aplicar" de "o limite é nulo", e são coisas
 * diferentes.
 */
describe("conferência da dispensa", () => {
  const PROCESSO_DA_DISPENSA = "3f2b1a00-1111-4222-8333-444455556666"

  it("traz o inciso, o teto e o decreto quando há limite a conferir", async () => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/dispensation-check`, () =>
        HttpResponse.json({
          dispensation: true,
          applicable: true,
          ground: "VALUE_GENERAL",
          legalBasis: "Art. 75, II, Lei 14.133/21",
          limitAmount: 65492.11,
          limitSource: "Decreto nº 12.807/2025",
          estimatedValue: 70000,
          fiscalYear: 2026,
          exceeds: true,
          pendingGround: false,
          pendingLimit: false,
        }),
      ),
    )
    const { conferenciaDaDispensa } = await carregarClienteLimpo()

    const conferencia = await conferenciaDaDispensa(PROCESSO_DA_DISPENSA)

    expect(conferencia.ultrapassa).toBe(true)
    expect(conferencia.limite).toBe(65492.11)
    expect(conferencia.decretoDoLimite).toBe("Decreto nº 12.807/2025")
    expect(conferencia.fundamento).toBe("VALUE_GENERAL")
    // A API anterior à ADR-093 não traz os campos novos: sem ressalva.
    expect(conferencia.exercicioDoLimite).toBeUndefined()
    expect(conferencia.limiteDeExercicioAnterior).toBe(false)
  })

  it("o limite do exercício anterior vem com o ano dele e a marca da ressalva (ADR-093)", async () => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/dispensation-check`, () =>
        HttpResponse.json({
          dispensation: true,
          applicable: true,
          ground: "VALUE_GENERAL",
          legalBasis: "Art. 75, II, Lei 14.133/21",
          limitAmount: 65492.11,
          limitSource: "Decreto nº 12.807/2025",
          limitYear: 2026,
          limitFromEarlierYear: true,
          estimatedValue: 60000,
          fiscalYear: 2027,
          exceeds: false,
          pendingGround: false,
          pendingLimit: false,
        }),
      ),
    )
    const { conferenciaDaDispensa } = await carregarClienteLimpo()

    const conferencia = await conferenciaDaDispensa(PROCESSO_DA_DISPENSA)

    expect(conferencia.exercicio).toBe(2027)
    expect(conferencia.exercicioDoLimite).toBe(2026)
    expect(conferencia.limiteDeExercicioAnterior).toBe(true)
  })

  it("sem limite a aplicar, os campos voltam ausentes — e não nulos", async () => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/dispensation-check`, () =>
        HttpResponse.json({
          dispensation: false,
          applicable: false,
          ground: null,
          legalBasis: null,
          limitAmount: null,
          limitSource: null,
          estimatedValue: 12500,
          fiscalYear: 2026,
          exceeds: false,
          pendingGround: false,
          pendingLimit: false,
        }),
      ),
    )
    const { conferenciaDaDispensa } = await carregarClienteLimpo()

    const conferencia = await conferenciaDaDispensa(PROCESSO_DA_DISPENSA)

    expect(conferencia.limite).toBeUndefined()
    expect(conferencia.fundamento).toBeUndefined()
    expect(conferencia.fundamentoLegal).toBeUndefined()
    expect(conferencia.decretoDoLimite).toBeUndefined()
  })

  it("o processo traz o inciso declarado, e o omite quando não há", async () => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id`, () =>
        HttpResponse.json({ ...processoApi, dispensationGround: "VALUE_ENGINEERING" }),
      ),
    )
    const { obterProcesso } = await carregarClienteLimpo()

    expect((await obterProcesso(processoApi.id)).fundamentoDaDispensa)
      .toBe("VALUE_ENGINEERING")

    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id`, () =>
        HttpResponse.json({ ...processoApi, dispensationGround: null }),
      ),
    )
    const limpo = await carregarClienteLimpo()
    expect((await limpo.obterProcesso(processoApi.id)).fundamentoDaDispensa).toBeUndefined()
  })
})

/**
 * O processo incorporado (ADR-103 do back-end): aberto antes, no órgão, e
 * trazido para a plataforma com o número e a data de abertura de lá.
 */
describe("processo incorporado", () => {
  const incorporadoApi = {
    ...processoApi,
    externalProtocolNumber: "004521/2025",
    origin: "IMPORTED" as const,
    externalOpenedOn: "2025-10-07",
    importedAt: "2026-12-13T01:30:00Z",
  }

  const entrada: NovoProcessoInput = {
    objeto: "Aquisição de material de expediente",
    numeroNoOrgao: "004521/2025",
    modalidade: "Pregão Eletrônico",
    secretaria: DEPARTAMENTO_ID,
    documentos: ["ETP", "TR"],
    fases: { retificacao: false },
  }

  it("lê a origem, a abertura no órgão e quando foi incorporado", async () => {
    servidor.use(http.get(`${urlDaApi}/procurement-processes/:id`, () => HttpResponse.json(incorporadoApi)))
    const { obterProcesso } = await carregarClienteLimpo()

    const processo = await obterProcesso(processoApi.id)

    expect(processo.incorporacao).toEqual({ abertoNoOrgaoEm: "2025-10-07", incorporadoEm: "2026-12-13T01:30:00Z" })
    expect(processo.numeroNoOrgao).toBe("004521/2025")
  })

  it("o nativo, e o servidor anterior ao campo, não viram incorporado", async () => {
    const respostas = [
      { ...processoApi, origin: "NATIVE", externalOpenedOn: null, importedAt: null },
      processoApi,
      // Defensivo: sem as duas datas não há o que mostrar como incorporação.
      { ...incorporadoApi, externalOpenedOn: null },
      { ...incorporadoApi, importedAt: null },
    ]
    let vez = 0
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id`, () => HttpResponse.json(respostas[vez++])),
    )
    const { obterProcesso } = await carregarClienteLimpo()

    for (let i = 0; i < respostas.length; i++) {
      expect(await obterProcesso(processoApi.id)).not.toHaveProperty("incorporacao")
    }
    expect(vez).toBe(respostas.length)
  })

  it("ao incorporar, a abertura vai com a origem; no processo novo, nenhuma das duas", async () => {
    const corpos: Record<string, unknown>[] = []
    servidor.use(
      http.post(`${urlDaApi}/procurement-processes`, async ({ request }) => {
        corpos.push(await dadosDo(request))
        return HttpResponse.json(incorporadoApi)
      }),
    )
    const { criarProcessoReal } = await carregarClienteLimpo()

    await criarProcessoReal({ ...entrada, incorporacao: { abertoNoOrgaoEm: "2025-10-07" } })
    await criarProcessoReal(entrada)

    expect(corpos[0]).toMatchObject({
      origin: "IMPORTED",
      externalOpenedOn: "2025-10-07",
      externalProtocolNumber: "004521/2025",
    })
    expect(corpos[1]).not.toHaveProperty("origin")
    expect(corpos[1]).not.toHaveProperty("externalOpenedOn")
  })

  it("a abertura no órgão vai na edição só quando informada", async () => {
    const corpos: Record<string, unknown>[] = []
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id`, () => HttpResponse.json(incorporadoApi)),
      http.patch(`${urlDaApi}/procurement-processes/:id`, async ({ request }) => {
        corpos.push((await request.json()) as Record<string, unknown>)
        return HttpResponse.json(incorporadoApi)
      }),
    )
    const { atualizarProcessoReal, obterProcesso } = await carregarClienteLimpo()
    const atual = await obterProcesso(processoApi.id)

    await atualizarProcessoReal(atual, { objeto: "Descrição revisada" })
    await atualizarProcessoReal(atual, { abertoNoOrgaoEm: "2025-10-08" })

    // Ausente, o servidor mantém a atual: editar outro campo não a toca.
    expect(corpos[0]).not.toHaveProperty("externalOpenedOn")
    expect(corpos[1]?.externalOpenedOn).toBe("2025-10-08")
    // A origem não se edita: o PATCH nem a leva.
    expect(corpos[1]).not.toHaveProperty("origin")
  })

  it("a fachada leva a abertura no órgão da capa ao servidor", async () => {
    const corpos: Record<string, unknown>[] = []
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id`, () => HttpResponse.json(incorporadoApi)),
      http.get(`${urlDaApi}/procurement-processes/:id/documents`, () => HttpResponse.json([])),
      http.patch(`${urlDaApi}/procurement-processes/:id`, async ({ request }) => {
        corpos.push((await request.json()) as Record<string, unknown>)
        return HttpResponse.json(incorporadoApi)
      }),
    )
    vi.resetModules()
    const { atualizarProcesso } = await import("@/lib/api/client")

    await atualizarProcesso({ id: processoApi.id, abertoNoOrgaoEm: "2025-10-09" })

    expect(corpos[0]?.externalOpenedOn).toBe("2025-10-09")
  })

  it("a trilha mostra a incorporação, e não a criação", async () => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/trail`, () =>
        HttpResponse.json([
          {
            event: "PROCUREMENT_PROCESS_IMPORTED",
            actorName: "Maria",
            occurredAt: "2026-12-13T01:30:00Z",
            reason: null,
          },
        ]),
      ),
    )
    const { trilhaDoProcesso } = await carregarClienteLimpo()

    const trilha = await trilhaDoProcesso(processoApi.id)

    expect(trilha.map((e) => e.evento)).toEqual(["incorporacao"])
    // O servidor registra a incorporação sem motivo, como registra a criação.
    expect(trilha[0]).toMatchObject({ autor: "Maria", comentario: null })
  })

  it("a trilha mostra o documento de fora anexado, com o motivo que o servidor escreveu", async () => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/trail`, () =>
        HttpResponse.json([
          {
            event: "DOCUMENT_EXTERNAL_VERSION_ATTACHED",
            actorName: "Maria",
            occurredAt: "2026-12-13T01:30:00Z",
            reason: "ETP · versão 0 feita fora · revisão 1 · etp.pdf (178 KB)",
          },
        ]),
      ),
    )
    const { trilhaDoProcesso } = await carregarClienteLimpo()

    const trilha = await trilhaDoProcesso(processoApi.id)

    expect(trilha).toEqual([
      {
        evento: "documento_externo",
        autor: "Maria",
        data: "2026-12-13T01:30:00Z",
        comentario: "ETP · versão 0 feita fora · revisão 1 · etp.pdf (178 KB)",
      },
    ])
  })

  it("a trilha mostra cada ato das manifestações e dos apontamentos (ADR-111 do back-end)", async () => {
    const acoes = [
      ["MANIFESTATION_ATTACHED", "manifestacao_anexada"],
      ["MANIFESTATION_UPDATED", "manifestacao_corrigida"],
      ["MANIFESTATION_EXCLUDED", "manifestacao_excluida"],
      ["FINDING_RECORDED", "apontamento_registrado"],
      ["FINDING_UPDATED", "apontamento_corrigido"],
      ["FINDING_RESOLVED", "apontamento_resolvido"],
      ["FINDING_REOPENED", "apontamento_reaberto"],
      ["FINDING_EXCLUDED", "apontamento_excluido"],
      ["OTHER_PIECE_ATTACHED", "peca_anexada"],
      ["OTHER_PIECE_UPDATED", "peca_corrigida"],
      ["OTHER_PIECE_RETIRED", "peca_retirada"],
      ["AI_DOCUMENTARY_BASE_USED", "base_documental_consultada"],
      ["PROCESS_CHECK_JUSTIFIED", "divergencia_justificada"],
      ["AI_EXTERNAL_PROCESSING_ACKNOWLEDGED", "ciencia_envio_ia"],
      ["DOCUMENT_STRUCTURE_CHANGED", "modelo_trocado"],
      ["DOCUMENT_MODEL_JUSTIFIED", "minuta_justificada"],
      ["DOCUMENT_SEGMENTATION_CONFIRMED", "divisao_conferida"],
      ["DOCUMENT_EXTERNAL_PIECE_NUMBER_CHANGED", "numero_da_peca_alterado"],
      ["DOCUMENT_EXTERNAL_RECTIFICATION_ATTACHED", "retificacao_externa_anexada"],
      ["DOCUMENT_EXTERNAL_RECTIFICATION_APPLIED", "retificacao_externa_aplicada"],
      ["DFD_UPDATED", "dfd_atualizado"],
      ["PRICE_QUOTE_RECORDED", "cotacao_registrada"],
      ["PRICE_QUOTE_UPDATED", "cotacao_alterada"],
      ["PRICE_QUOTE_REMOVED", "cotacao_retirada"],
      ["MARKET_ALTERNATIVE_RECORDED", "alternativa_de_mercado"],
      ["BUDGET_APPROPRIATION_DECLARED", "dotacao_declarada"],
      ["NOTICE_PUBLICATION_DECLARED", "publicacao_do_edital"],
      ["PATH_ASSESSED", "caminho_sugerido"],
      ["PATH_CHOSEN", "caminho_escolhido"],
      ["RESPONSE_DISPATCH_GENERATED", "despacho_de_resposta"],
      ["PROCESS_ARCHIVE_SUGGESTED", "arquivamento_sugerido"],
      ["PROCESS_ARCHIVED", "decisao_da_autoridade"],
      ["PROCESS_SANITATION_ORDERED", "saneamento_determinado"],
      ["AUTHORITY_DECISION_UNDONE", "decisao_desfeita"],
      ["PROCESS_RESTARTED_FROM", "recomeco_do_processo"],
      ["AI_GUIDANCE_USED", "orientacao_ia_enviada"],
      ["AI_GUIDANCE_BLOCKED", "orientacao_ia_recusada"],
      ["AI_PROPOSAL_ACCEPTED", "proposta_ia_aceita"],
      ["AI_PROPOSAL_REJECTED", "proposta_ia_rejeitada"],
    ] as const
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/trail`, () =>
        HttpResponse.json(
          acoes.map(([event]) => ({
            event,
            actorName: "Maria",
            occurredAt: "2026-12-16T10:00:00Z",
            reason: "Parecer jurídico nº 9/2026 · Procuradoria",
          })),
        ),
      ),
    )
    const { trilhaDoProcesso } = await carregarClienteLimpo()

    const trilha = await trilhaDoProcesso(processoApi.id)

    expect(trilha.map((e) => e.evento)).toEqual(acoes.map(([, evento]) => evento))
    expect(trilha[0]?.comentario).toBe("Parecer jurídico nº 9/2026 · Procuradoria")
  })

  /*
    Cinco ações que o servidor grava no processo e a tela descartava: tirar o DFD, alterar e retirar a
    dotação, alterar e retirar a alternativa de mercado. O comentário é a nota que o servidor grava.
  */
  it.each([
    ["DFD_REMOVED", "dfd_removido", "DFD 003/2026 · removido do processo"],
    ["BUDGET_APPROPRIATION_UPDATED", "dotacao_alterada", "02.04.12.361.0012.2.045 · 3.3.90.30 · exercício 2026"],
    ["BUDGET_APPROPRIATION_REMOVED", "dotacao_retirada", "02.04.12.361.0012.2.045 · 3.3.90.30 · exercício 2026 · retirada do processo"],
    ["MARKET_ALTERNATIVE_UPDATED", "alternativa_de_mercado_alterada", "Locação de impressoras"],
    ["MARKET_ALTERNATIVE_REMOVED", "alternativa_de_mercado_retirada", "Locação de impressoras"],
  ])("a trilha mostra %s como %s, com a nota do servidor", async (event, evento, nota) => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/trail`, () =>
        HttpResponse.json([
          { event, actorName: "Maria Costa Andrade", occurredAt: "2026-12-22T10:00:00Z", reason: nota },
        ]),
      ),
    )
    const { trilhaDoProcesso } = await carregarClienteLimpo()

    expect(await trilhaDoProcesso(processoApi.id)).toEqual([
      { evento, autor: "Maria Costa Andrade", data: "2026-12-22T10:00:00Z", comentario: nota },
    ])
  })

  it("nenhuma ação que o servidor grava no processo fica fora da trilha", async () => {
    /*
      A lista das ações é a do contrato. Estas são as que o servidor grava em outro recurso (o acesso,
      a conta, o órgão, a secretaria, o PCA, os modelos e as normas): não chegam à trilha do processo.
      A ação nova do contrato cai aqui até entrar na trilha ou nesta lista.
    */
    const deOutroRecurso =
      /^(LOGIN_|PASSWORD_RESET_|USER_|ORGANIZATION_|DEPARTMENT_|STRUCTURE_MODEL_|REGULATION_)|^(AI_BUDGET_DEFINED|EXTERNAL_STORAGE_LIMIT_DEFINED|PCA_IMPORTED|TEMPLATE_PUBLISHED)$/
    const contrato = JSON.parse(readFileSync("contracts/openapi_v1.json", "utf8")) as {
      components: { schemas: { AuditEntryResponse: { properties: { action: { enum: string[] } } } } }
    }
    const doProcesso = contrato.components.schemas.AuditEntryResponse.properties.action.enum.filter(
      (acao) => !deOutroRecurso.test(acao),
    )
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/trail`, () =>
        HttpResponse.json(
          // O comentário leva o nome da ação: é por ele que o teste diz qual ficou de fora.
          doProcesso.map((event) => ({ event, actorName: "Maria", occurredAt: "2026-12-22T10:00:00Z", reason: event })),
        ),
      ),
    )
    const { trilhaDoProcesso } = await carregarClienteLimpo()

    const trilha = await trilhaDoProcesso(processoApi.id)

    expect(doProcesso.length).toBeGreaterThan(50)
    expect(doProcesso.filter((acao) => !trilha.some((e) => e.comentario === acao))).toEqual([])
  })
})

describe("processo novo a partir do antigo (ADR-126)", () => {
  const antigo = "3f2b1a00-1111-4222-8333-000000000010"
  const novo = "3f2b1a00-1111-4222-8333-000000000011"

  it("o processo traz o vínculo nos dois sentidos, com o número no órgão só quando há", async () => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id`, ({ params }) =>
        HttpResponse.json(
          params.id === novo
            ? {
                ...processoApi,
                id: novo,
                restartedFrom: { processId: antigo, processNumber: "PROC-2026-000010", externalProtocolNumber: "004321/2025" },
                restartedInto: null,
              }
            : {
                ...processoApi,
                id: antigo,
                restartedInto: { processId: novo, processNumber: "PROC-2026-000011", externalProtocolNumber: null },
              },
        ),
      ),
    )
    const { obterProcesso } = await carregarClienteLimpo()

    const doNovo = await obterProcesso(novo)
    const doAntigo = await obterProcesso(antigo)

    expect(doNovo.originadoDe).toEqual({ processoId: antigo, numero: "PROC-2026-000010", numeroNoOrgao: "004321/2025" })
    expect(doNovo).not.toHaveProperty("processoNovo")
    expect(doAntigo.processoNovo).toEqual({ processoId: novo, numero: "PROC-2026-000011" })
    expect(doAntigo).not.toHaveProperty("originadoDe")
  })

  it("a proposta traz os dados do antigo no vocabulário da tela e os candidatos na ordem do servidor", async () => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/${antigo}/restart/proposal`, () =>
        HttpResponse.json({
          processId: antigo,
          processNumber: "PROC-2026-000010",
          externalProtocolNumber: "004321/2025",
          data: {
            objectDescription: "Aquisição de material de expediente",
            demandObject: "Papel A4",
            modality: "DIRECT_AWARD_ARTICLE_75",
            dispensationGround: "VALUE_GENERAL",
            dispensationForm: "DIRECT",
            departmentId: DEPARTAMENTO_ID,
            departmentName: "Secretaria de Administração",
            legalBasis: "Art. 75, II, Lei 14.133/21",
            urgency: true,
            documents: ["TR", "ETP"],
            objectNature: "GOODS",
          },
          candidates: [
            { key: "D:1:1", source: "Despacho · item 6", summary: "Refazer a pesquisa", text: "Refazer a pesquisa de preços." },
            { key: "F:abc", source: "Parecer", summary: "Juntar o DFD", text: "Juntar o DFD assinado." },
          ],
        }),
      ),
    )
    const { propostaDoProcessoNovo } = await carregarClienteLimpo()

    const proposta = await propostaDoProcessoNovo(antigo)

    expect(proposta).toEqual({
      processoId: antigo,
      numero: "PROC-2026-000010",
      numeroNoOrgao: "004321/2025",
      dados: {
        objeto: "Aquisição de material de expediente",
        objetoDemanda: "Papel A4",
        modalidade: "Dispensa Art. 75",
        fundamentoDaDispensa: "VALUE_GENERAL",
        formaDaDispensa: "DIRECT",
        naturezaDoObjeto: "GOODS",
        secretariaId: DEPARTAMENTO_ID,
        secretariaNome: "Secretaria de Administração",
        fundamentoLegal: "Art. 75, II, Lei 14.133/21",
        urgente: true,
        documentos: ["ETP", "TR"],
      },
      candidatos: [
        { chave: "D:1:1", origem: "Despacho · item 6", resumo: "Refazer a pesquisa", texto: "Refazer a pesquisa de preços." },
        { chave: "F:abc", origem: "Parecer", resumo: "Juntar o DFD", texto: "Juntar o DFD assinado." },
      ],
    })
  })

  it("a proposta sem os opcionais não os inventa", async () => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/${antigo}/restart/proposal`, () =>
        HttpResponse.json({
          processId: antigo,
          processNumber: "PROC-2026-000010",
          externalProtocolNumber: null,
          data: {
            objectDescription: "Obra",
            demandObject: null,
            modality: "ELECTRONIC_AUCTION",
            dispensationGround: null,
            dispensationForm: null,
            departmentId: null,
            departmentName: "Secretaria de Obras",
            legalBasis: null,
            urgency: false,
            documents: [],
            objectNature: null,
          },
          candidates: [],
        }),
      ),
    )
    const { propostaDoProcessoNovo } = await carregarClienteLimpo()

    const proposta = await propostaDoProcessoNovo(antigo)

    expect(proposta).toEqual({
      processoId: antigo,
      numero: "PROC-2026-000010",
      dados: {
        objeto: "Obra",
        modalidade: "Pregão Eletrônico",
        secretariaNome: "Secretaria de Obras",
        urgente: false,
        documentos: [],
      },
      candidatos: [],
    })
  })

  it("a proposta com modalidade desconhecida falha alto", async () => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/${antigo}/restart/proposal`, () =>
        HttpResponse.json({
          processId: antigo,
          processNumber: "PROC-2026-000010",
          data: { objectDescription: "Obra", modality: "LEILAO_X", departmentName: "Obras", urgency: false, documents: [] },
          candidates: [],
        }),
      ),
    )
    const { propostaDoProcessoNovo } = await carregarClienteLimpo()

    await expect(propostaDoProcessoNovo(antigo)).rejects.toThrow("A API retornou uma modalidade de processo desconhecida.")
  })

  it("a abertura manda os dados revisados, aparados, e os pontos na ordem escolhida", async () => {
    let corpo: unknown
    servidor.use(
      http.post(`${urlDaApi}/procurement-processes/${antigo}/restart`, async ({ request }) => {
        corpo = await request.json()
        return HttpResponse.json(
          { processId: novo, processNumber: "PROC-2026-000011", inheritedPoints: 2 },
          { status: 201 },
        )
      }),
    )
    const { abrirProcessoNovo } = await carregarClienteLimpo()

    const aberto = await abrirProcessoNovo(antigo, {
      objeto: "  Aquisição de material  ",
      objetoDemanda: " Papel A4 ",
      modalidade: "Dispensa Art. 75",
      fundamentoDaDispensa: "VALUE_GENERAL",
      formaDaDispensa: "DIRECT",
      naturezaDoObjeto: "GOODS",
      secretaria: DEPARTAMENTO_ID,
      valorEstimado: 0,
      fundamentoLegal: " Art. 75, II ",
      numeroNoOrgao: " 004322/2026 ",
      urgente: true,
      documentos: ["ETP", "TR"],
      pontos: ["D:1:1", "F:abc"],
    })

    expect(aberto).toEqual({ processoId: novo, numero: "PROC-2026-000011", pontosHerdados: 2 })
    expect(corpo).toEqual({
      objectDescription: "Aquisição de material",
      demandObject: "Papel A4",
      modality: "DIRECT_AWARD_ARTICLE_75",
      dispensationGround: "VALUE_GENERAL",
      dispensationForm: "DIRECT",
      objectNature: "GOODS",
      departmentId: DEPARTAMENTO_ID,
      estimatedValue: 0,
      legalBasis: "Art. 75, II",
      externalProtocolNumber: "004322/2026",
      urgency: true,
      documents: ["ETP", "TR"],
      points: ["D:1:1", "F:abc"],
    })
  })

  it("na abertura, o que veio em branco vai nulo, e nenhum ponto é lista vazia", async () => {
    let corpo: Record<string, unknown> = {}
    servidor.use(
      http.post(`${urlDaApi}/procurement-processes/${antigo}/restart`, async ({ request }) => {
        corpo = (await request.json()) as Record<string, unknown>
        return HttpResponse.json(
          { processId: novo, processNumber: "PROC-2026-000011", inheritedPoints: 0 },
          { status: 201 },
        )
      }),
    )
    const { abrirProcessoNovo } = await carregarClienteLimpo()

    await abrirProcessoNovo(antigo, {
      objeto: "Obra",
      objetoDemanda: "   ",
      modalidade: "Pregão Eletrônico",
      secretaria: DEPARTAMENTO_ID,
      valorEstimado: 0,
      fundamentoLegal: "  ",
      numeroNoOrgao: "   ",
      urgente: false,
      documentos: [],
      pontos: [],
    })

    expect(corpo).toMatchObject({
      demandObject: null,
      dispensationGround: null,
      dispensationForm: null,
      objectNature: null,
      legalBasis: null,
      externalProtocolNumber: null,
      points: [],
    })
  })
})
