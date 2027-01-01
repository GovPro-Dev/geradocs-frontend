import { HttpResponse, http } from "msw"
import { useEffect, useState } from "react"
import { describe, expect, it, vi } from "vitest"

import { RevisaoComIa } from "@/components/documentos/revisao-com-ia"
import { documentoApi } from "@/lib/teste/fixtures-api"
import { urlDaApi } from "@/lib/teste/handlers"
import { renderizar, screen, userEvent, waitFor, within } from "@/lib/teste/renderizar"
import { servidor } from "@/lib/teste/servidor-msw"
import type { SecaoDocumento } from "@/lib/types"

const { toast } = vi.hoisted(() => ({ toast: vi.fn() }))
vi.mock("@/components/shared/providers", () => ({ useToast: () => toast }))

const PROCESSO = documentoApi.processId

const secao = (id: string, conteudo: string): SecaoDocumento => ({
  id,
  titulo: `Seção ${id}`,
  status: conteudo ? "Completo" : "Não iniciado",
  obrigatoria: true,
  conteudo,
  origem: "catalogo",
})

/** Responde à revisão com o texto do mapa; grava os pedidos e o que foi salvo. */
function comRevisao(respostas: Record<string, string | null>, espera?: Promise<void>) {
  const pedidos: { secao: string; corpo: unknown }[] = []
  const salvos: unknown[] = []
  servidor.use(
    http.get(`${urlDaApi}/ai/status`, () => HttpResponse.json({ available: true })),
    http.post(
      `${urlDaApi}/procurement-processes/:id/documents/:tipo/sections/:secao/ai-draft-with-sources`,
      async ({ request, params }) => {
        pedidos.push({ secao: String(params.secao), corpo: await request.json() })
        if (espera) await espera
        const texto = respostas[String(params.secao)]
        return texto == null
          ? HttpResponse.json({ detail: "A IA não está disponível." }, { status: 503 })
          : HttpResponse.json({ documentType: params.tipo, sectionCode: params.secao, content: texto })
      },
    ),
    http.put(`${urlDaApi}/procurement-processes/:id/documents/:tipo/sections/:secao`, async ({ request }) => {
      salvos.push(await request.json())
      return HttpResponse.json(documentoApi)
    }),
  )
  return { pedidos, salvos }
}

/**
 * A revisão da IA na etapa final (§87): seção por seção, a sugestão marcada
 * sobre o texto, e nada gravado sem aceitar.
 */
describe("revisão com IA", () => {
  it("sem seção escrita, o botão diz por que não revisa", async () => {
    comRevisao({})
    renderizar(<RevisaoComIa processoId={PROCESSO} tipo="ETP" secoes={[secao("1", "")]} />)

    const botao = screen.getByRole("button", { name: "Revisar com IA" })
    expect(botao).toBeDisabled()
    await waitFor(() => expect(botao).toHaveAccessibleDescription("Nenhuma seção escrita."))
  })

  it("sem modelo de IA, o motivo aparece antes do clique", async () => {
    servidor.use(http.get(`${urlDaApi}/ai/status`, () => HttpResponse.json({ available: false })))
    renderizar(<RevisaoComIa processoId={PROCESSO} tipo="ETP" secoes={[secao("1", "Texto.")]} />)

    const botao = screen.getByRole("button", { name: "Revisar com IA" })
    expect(botao).toHaveAccessibleDescription("Verificando a IA...")
    await waitFor(() =>
      expect(botao).toHaveAccessibleDescription("Nenhum modelo de IA configurado nesta instalação."),
    )
    expect(botao).toBeDisabled()
  })

  it("a sugestão que mexe numa tabela vem com o aviso de conferir os números (§101)", async () => {
    comRevisao({
      "1": "Memória revista.\n\nItem | Total\nPapel | R$ 11,00",
      "2": "Texto revisto.\n\nA | B\n1 | 2",
    })
    renderizar(
      <RevisaoComIa
        processoId={PROCESSO}
        tipo="ETP"
        secoes={[secao("1", "Memória.\n\nItem | Total\nPapel | R$ 10,00"), secao("2", "Texto.\n\nA | B\n1 | 2")]}
      />,
    )

    await waitFor(() => expect(screen.getByRole("button", { name: "Revisar com IA" })).toBeEnabled())
    await userEvent.click(screen.getByRole("button", { name: "Revisar com IA" }))

    expect(await screen.findByRole("status")).toHaveTextContent("2 com sugestão")
    // Só a seção 1 teve o número da tabela mudado; a 2 manteve a tabela igual.
    expect(screen.getAllByText(/alterou ou tirou 1 tabela/)).toHaveLength(1)
  })

  it("no documento com revisão inteira, melhorar seção a seção fica em Mais Opções (§216)", async () => {
    comRevisao({ "1": "Texto um revisado." })
    renderizar(<RevisaoComIa processoId={PROCESSO} tipo="Edital" complementar secoes={[secao("1", "Texto um.")]} />)

    expect(screen.queryByRole("button", { name: /com IA/ })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Mais Opções" }))
    expect(screen.getByRole("heading", { name: "Melhorar o Texto das Seções" })).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole("button", { name: "Melhorar com IA" })).toBeEnabled())
    await userEvent.click(screen.getByRole("button", { name: "Melhorar com IA" }))
    expect(await screen.findByRole("status")).toHaveTextContent("1 com sugestão")
    expect(screen.getByRole("button", { name: "Melhorar de Novo" })).toBeEnabled()
  })

  it("revisa só as escritas, marca a sugestão e grava só ao aceitar", async () => {
    const { pedidos, salvos } = comRevisao({ "1": "Texto um revisado.", "2": "Texto  dois." })
    renderizar(
      <RevisaoComIa
        processoId={PROCESSO}
        tipo="ETP"
        secoes={[secao("1", "Texto um."), secao("2", "Texto dois."), secao("3", "  ")]}
      />,
    )

    await waitFor(() => expect(screen.getByRole("button", { name: "Revisar com IA" })).toBeEnabled())
    await userEvent.click(screen.getByRole("button", { name: "Revisar com IA" }))

    expect(await screen.findByRole("status")).toHaveTextContent("1 com sugestão · 1 sem alteração · 1 sem texto")
    // A seção vazia fica fora, e a tela diz (teste de tela em produção, 10/12/2026). Qual é, está em "falta preencher".
    expect(screen.getByRole("status")).toHaveTextContent("1 sem texto, fora da revisão")
    expect(pedidos).toEqual([
      { secao: "1", corpo: { draft: "Texto um.", mode: "REVIEW" } },
      { secao: "2", corpo: { draft: "Texto dois.", mode: "REVIEW" } },
    ])
    expect(screen.getByRole("heading", { name: "Seção 1" })).toBeInTheDocument()
    expect(screen.getByText("revisado.", { exact: false, selector: "ins" })).toBeInTheDocument()
    expect(screen.getByText("um.", { exact: false, selector: "del" })).toBeInTheDocument()
    expect(salvos).toEqual([])
    // Sem documento incorporado, a sugestão não fala em consulta (§159).
    expect(screen.queryByText("Consultou:")).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole("button", { name: "Aceitar" }))

    await waitFor(() => expect(salvos).toEqual([expect.objectContaining({ content: "Texto um revisado." })]))
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Seção 1" })).not.toBeInTheDocument())
    expect(screen.getByRole("button", { name: "Revisar de Novo" })).toBeInTheDocument()
  })

  it("a sugestão diz os documentos incorporados que a IA consultou (§159)", async () => {
    servidor.use(
      http.get(`${urlDaApi}/ai/status`, () => HttpResponse.json({ available: true })),
      http.post(`${urlDaApi}/procurement-processes/:id/documents/:tipo/sections/:secao/ai-draft-with-sources`, () =>
        HttpResponse.json({
          documentType: "ETP",
          sectionCode: "1",
          content: "Texto revisto.",
          evidence: [
            { source: "Processo", fact: "Modalidade: pregão" },
            { source: "Documento incorporado", fact: "TR, revisão 2 (vigente), p. 3" },
            { source: "Documento incorporado", fact: "Parecer «Parecer 12/2025», p. 1" },
          ],
        }),
      ),
    )
    renderizar(<RevisaoComIa processoId={PROCESSO} tipo="ETP" secoes={[secao("1", "Texto.")]} />)

    await waitFor(() => expect(screen.getByRole("button", { name: "Revisar com IA" })).toBeEnabled())
    await userEvent.click(screen.getByRole("button", { name: "Revisar com IA" }))

    const consulta = await screen.findByText("Consultou:")
    expect(consulta.parentElement).toHaveTextContent(
      "Consultou: TR, revisão 2 (vigente), p. 3; Parecer «Parecer 12/2025», p. 1",
    )
  })

  it("descartar tira a sugestão sem gravar", async () => {
    const { salvos } = comRevisao({ "1": "Outro texto." })
    renderizar(<RevisaoComIa processoId={PROCESSO} tipo="ETP" secoes={[secao("1", "Texto.")]} />)

    await waitFor(() => expect(screen.getByRole("button", { name: "Revisar com IA" })).toBeEnabled())
    await userEvent.click(screen.getByRole("button", { name: "Revisar com IA" }))
    await userEvent.click(await screen.findByRole("button", { name: "Descartar" }))

    expect(screen.queryByRole("heading", { name: "Seção 1" })).not.toBeInTheDocument()
    expect(salvos).toEqual([])
  })

  it("a seção que falhou é dita, e as outras seguem", async () => {
    comRevisao({ "1": null, "2": "Texto dois." })
    renderizar(
      <RevisaoComIa processoId={PROCESSO} tipo="ETP" secoes={[secao("1", "Texto um."), secao("2", "Texto dois.")]} />,
    )

    await waitFor(() => expect(screen.getByRole("button", { name: "Revisar com IA" })).toBeEnabled())
    await userEvent.click(screen.getByRole("button", { name: "Revisar com IA" }))

    expect(await screen.findByText(/Não foi possível revisar: Seção 1\./)).toBeInTheDocument()
    expect(screen.getByRole("status")).toHaveTextContent("1 não revisada")
    expect(screen.getByRole("status")).toHaveTextContent("0 com sugestão · 1 sem alteração")
  })

  it("a seção de 36,3 mil caracteres, como a TS07 do TR de serviços, é revisada (§145)", async () => {
    const { pedidos } = comRevisao({ "1": "a".repeat(36_298) })
    renderizar(<RevisaoComIa processoId={PROCESSO} tipo="TR" secoes={[secao("1", "a".repeat(36_298))]} />)

    await waitFor(() => expect(screen.getByRole("button", { name: "Revisar com IA" })).toBeEnabled())
    await userEvent.click(screen.getByRole("button", { name: "Revisar com IA" }))

    await waitFor(() => expect(pedidos.map((p) => p.secao)).toEqual(["1"]))
    expect(screen.queryByText(/Revise à mão/)).not.toBeInTheDocument()
  })

  it("a seção maior que o limite da IA fica de fora, com o motivo, sem pedido ao servidor", async () => {
    // Exploratório em produção (02/12/2026): a seção da minuta escrita pela IA com 20,2 mil caracteres voltava
    // "Existem campos inválidos." na revisão.
    const { pedidos } = comRevisao({ "2": "Texto dois." })
    renderizar(
      <RevisaoComIa
        processoId={PROCESSO}
        tipo="TR"
        secoes={[secao("1", "a".repeat(40_001)), secao("2", "Texto dois.")]}
      />,
    )

    await waitFor(() => expect(screen.getByRole("button", { name: "Revisar com IA" })).toBeEnabled())
    await userEvent.click(screen.getByRole("button", { name: "Revisar com IA" }))

    expect(await screen.findByText(/Seção 1 tem 40\.001 caracteres\. Revise à mão/)).toBeInTheDocument()
    expect(screen.getByText(/a IA revisa seções de até 40\.000/)).toBeInTheDocument()
    expect(screen.queryByText(/Existem campos inválidos/)).not.toBeInTheDocument()
    expect(pedidos.map((p) => p.secao)).toEqual(["2"])
    expect(screen.getByRole("status")).toHaveTextContent("0 com sugestão · 1 sem alteração")
  })

  it("parar interrompe depois da seção em andamento", async () => {
    let liberar = () => {}
    const espera = new Promise<void>((resolve) => (liberar = resolve))
    const { pedidos } = comRevisao({ "1": "Texto um.", "2": "Texto dois." }, espera)
    renderizar(
      <RevisaoComIa processoId={PROCESSO} tipo="ETP" secoes={[secao("1", "Texto um."), secao("2", "Texto dois.")]} />,
    )

    await waitFor(() => expect(screen.getByRole("button", { name: "Revisar com IA" })).toBeEnabled())
    await userEvent.click(screen.getByRole("button", { name: "Revisar com IA" }))
    expect(await screen.findByText("Revisando 1 de 2: Seção 1")).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Parar" }))
    liberar()

    // O andamento também é um status: o resumo só fica quando ele sai.
    await waitFor(() => expect(screen.queryByText(/^Revisando/)).not.toBeInTheDocument())
    expect(screen.getByRole("status")).toHaveTextContent("0 com sugestão · 1 sem alteração")
    expect(pedidos).toHaveLength(1)
  })

  it("com o limite de IA do plano esgotado, a revisão para na hora e diz por quê (§109)", async () => {
    const pedidos: string[] = []
    servidor.use(
      http.get(`${urlDaApi}/ai/status`, () => HttpResponse.json({ available: true })),
      http.post(`${urlDaApi}/procurement-processes/:id/documents/:tipo/sections/:secao/ai-draft-with-sources`, ({ params }) => {
        pedidos.push(String(params.secao))
        return HttpResponse.json(
          { title: "Orçamento de IA indisponível", status: 402, detail: "O orçamento acabou.", code: "AI_BUDGET_EXHAUSTED" },
          { status: 402, headers: { "Content-Type": "application/problem+json" } },
        )
      }),
    )
    renderizar(
      <RevisaoComIa
        processoId={PROCESSO}
        tipo="ETP"
        secoes={[secao("1", "Texto um."), secao("2", "Texto dois."), secao("3", "Texto três.")]}
      />,
    )

    await waitFor(() => expect(screen.getByRole("button", { name: "Revisar com IA" })).toBeEnabled())
    await userEvent.click(screen.getByRole("button", { name: "Revisar com IA" }))

    expect(
      await screen.findByText(/Não foi possível revisar: Seção 1\. O limite de IA do plano contratado acabou/),
    ).toBeInTheDocument()
    // As outras seções seriam recusadas igual: nenhum pedido a mais.
    expect(pedidos).toEqual(["1"])
  })

  it("enquanto revisa, a IA aparece trabalhando nas cores da marca, com a seção da vez", async () => {
    let liberar = () => {}
    const espera = new Promise<void>((resolve) => (liberar = resolve))
    comRevisao({ "1": "Texto um." }, espera)
    renderizar(<RevisaoComIa processoId={PROCESSO} tipo="ETP" secoes={[secao("1", "Texto um.")]} />)

    await waitFor(() => expect(screen.getByRole("button", { name: "Revisar com IA" })).toBeEnabled())
    await userEvent.click(screen.getByRole("button", { name: "Revisar com IA" }))
    const status = await screen.findByRole("status")
    expect(status).toHaveTextContent("Revisando 1 de 1: Seção 1")
    expect(status).toHaveClass("ia-aura")
    expect(status.querySelector('[data-marca="carregando"]')).not.toBeNull()
    liberar()
    await waitFor(() => expect(screen.queryByText(/^Revisando/)).not.toBeInTheDocument())
  })
})

/**
 * O que a revisão não pode calar (§199): o apontamento aberto que ela não atende, o que faltou à IA e a sugestão feita
 * com o texto que uma seção de apoio já não tem.
 */
describe("a sugestão com o que ela não resolve", () => {
  type Resposta = { content: string; [campo: string]: unknown }

  /** As seções como o editor as passa: o que se aceita volta gravado na lista. */
  function Tela({ iniciais }: { iniciais: SecaoDocumento[] }) {
    const [secoes, setSecoes] = useState(iniciais)
    useEffect(() => {
      gravado.avisar = (id, conteudo) => setSecoes((atuais) => atuais.map((s) => (s.id === id ? { ...s, conteudo } : s)))
    }, [])
    return <RevisaoComIa processoId={PROCESSO} tipo="ETP" secoes={secoes} />
  }
  const gravado: { avisar?: (id: string, conteudo: string) => void } = {}

  function comIa(responder: (secao: string, corpo: Record<string, unknown>, vez: number) => Resposta | null, achados: object[] = []) {
    const pedidos: { secao: string; corpo: Record<string, unknown> }[] = []
    const salvos: Record<string, unknown>[] = []
    const rejeitadas: string[] = []
    const DOC = `${urlDaApi}/procurement-processes/:id/documents/ETP`
    servidor.use(
      http.get(`${urlDaApi}/ai/status`, () => HttpResponse.json({ available: true })),
      http.get(`${DOC}/findings`, () => HttpResponse.json({ findings: achados })),
      http.post(`${DOC}/sections/:secao/ai-draft-with-sources`, async ({ request, params }) => {
        const pedido = { secao: String(params.secao), corpo: (await request.json()) as Record<string, unknown> }
        pedidos.push(pedido)
        const resposta = responder(pedido.secao, pedido.corpo, pedidos.filter((p) => p.secao === pedido.secao).length)
        return resposta
          ? HttpResponse.json({
              documentType: "ETP",
              sectionCode: pedido.secao,
              sectionsRead: ["1", "2", "3"]
                .filter((codigo) => codigo !== pedido.secao)
                .map((codigo) => ({ document: "ETP", sectionCode: codigo, title: `Seção ${codigo}`, hash: "h", partial: false })),
              ...resposta,
            })
          : HttpResponse.json({ detail: "A IA não respondeu." }, { status: 503 })
      }),
      http.post(`${DOC}/sections/:secao/ai-proposals/:proposta/reject`, ({ params }) => {
        rejeitadas.push(String(params.proposta))
        return new HttpResponse(null, { status: 204 })
      }),
      http.put(`${DOC}/sections/:secao`, async ({ request, params }) => {
        const corpo = (await request.json()) as Record<string, unknown>
        salvos.push(corpo)
        gravado.avisar?.(String(params.secao), String(corpo.content))
        return HttpResponse.json(documentoApi)
      }),
    )
    return { pedidos, salvos, rejeitadas }
  }

  async function revisar(...secoes: SecaoDocumento[]) {
    renderizar(<Tela iniciais={secoes} />)
    const botao = screen.getByRole("button", { name: "Revisar com IA" })
    await waitFor(() => expect(botao).toBeEnabled())
    await userEvent.click(botao)
    await screen.findByText(/com sugestão/)
  }

  const quadro = (id: string) => within(screen.getByRole("heading", { name: `Seção ${id}` }).closest("article")!)

  const apontamento = (id: string, secaoCodigo: string, extras: object = {}) => ({
    finding: {
      id, manifestationId: "m-1", position: 1, summary: "Resumo", excerpt: "trecho", sourceRevision: 1, targetDocument: "ETP",
      targetSectionCode: secaoCodigo, targetSectionTitle: `Seção ${secaoCodigo}`, conditionsProgress: false, origin: "MANUAL",
      status: "OPEN", statusLabel: "Aberto", version: 0, recordedBy: "Ana Souza", recordedAt: "2026-12-15T13:30:00Z",
    },
    manifestation: "Parecer jurídico nº 9/2026 · Procuradoria",
    readingCorrections: [],
    ...extras,
  })

  it("mostra as informações ausentes e os avisos junto da sugestão, o que pede conferência em destaque", async () => {
    comIa(() => ({
      content: "Texto revisto.",
      missingFacts: ["Quantidade por secretaria", "Prazo de entrega", "Local de entrega"],
      warnings: [
        "Virou lacuna a frase sem registro no processo: \"entrega em 5 dias\".",
        "O PCA não foi anexado.",
      ],
    }))
    await revisar(secao("1", "Texto."))
    const sugestao = quadro("1")
    expect(sugestao.getByText(/^Virou lacuna a frase sem registro/)).toBeInTheDocument()
    expect(sugestao.getByText("Informações ausentes:").parentElement).toHaveTextContent(
      "Informações ausentes: Quantidade por secretaria; Prazo de entrega; Local de entrega",
    )
    expect(sugestao.getByText("Avisos:").parentElement).toHaveTextContent("Avisos: O PCA não foi anexado.")
  })

  // O servidor da API não registra proposta na revisão, só ao atender apontamentos (ADR-066 e ADR-114).
  it("a revisão não tem proposta: aceita só o texto, e descartar não recusa nada", async () => {
    const chamadas = comIa((id) => ({ content: id === "3" ? "Três." : `Novo ${id}.` }))
    await revisar(secao("1", "Um."), secao("2", "Dois."), secao("3", "Três."))
    await userEvent.click(quadro("1").getByRole("button", { name: "Aceitar" }))
    await waitFor(() => expect(chamadas.salvos).toEqual([expect.objectContaining({ content: "Novo 1." })]))
    expect(chamadas.salvos[0]).not.toHaveProperty("aiProposalId")
    await userEvent.click(quadro("2").getByRole("button", { name: "Descartar" }))
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Seção 2" })).not.toBeInTheDocument())
    expect(chamadas.rejeitadas).toEqual([])
  })

  it("o atender de uma seção só aceita com a proposta da IA, e descartar a recusa", async () => {
    const chamadas = comIa(
      (id, corpo) =>
        corpo.findingIds
          ? { content: `Atendido ${id}.`, findingIds: corpo.findingIds, proposalId: `atende-${id}` }
          : { content: `Novo ${id}.` },
      [apontamento("a-1", "1"), apontamento("a-2", "2")],
    )
    await revisar(secao("1", "Um."), secao("2", "Dois."))
    for (const id of ["1", "2"]) {
      await userEvent.click(await quadro(id).findByRole("button", { name: `Atender Apontamentos em Seção ${id}` }))
      await waitFor(() => expect(quadro(id).getByText(/Atendido pela IA:/)).toBeInTheDocument())
    }
    await userEvent.click(quadro("1").getByRole("button", { name: "Aceitar" }))
    await waitFor(() => expect(chamadas.salvos).toEqual([expect.objectContaining({ content: "Atendido 1.", aiProposalId: "atende-1" })]))
    await userEvent.click(quadro("2").getByRole("button", { name: "Descartar" }))
    await waitFor(() => expect(chamadas.rejeitadas).toEqual(["atende-2"]))
  })

  it("ao atender, os avisos dos apontamentos vêm em destaque, sem repetir", async () => {
    const marca = "Indicação de marca só com justificativa técnica no processo (Art. 41, I, Lei 14.133/21)."
    const lacuna = 'Virou lacuna a frase sem registro no processo: "entrega em 5 dias".'
    comIa(
      (_id, corpo) =>
        corpo.findingIds
          ? {
              content: "Atendido.", findingIds: corpo.findingIds, proposalId: "atende-1",
              guidanceWarnings: [marca, lacuna], warnings: [lacuna, marca, "O PCA não foi anexado."],
            }
          : { content: "Novo." },
      [apontamento("a-1", "1")],
    )
    await revisar(secao("1", "Um."))
    await userEvent.click(await quadro("1").findByRole("button", { name: "Atender Apontamentos em Seção 1" }))
    expect(await quadro("1").findByText(marca)).toBeInTheDocument()
    expect(quadro("1").getAllByText(lacuna)).toHaveLength(1)
    expect(quadro("1").getByText("Avisos:").parentElement).toHaveTextContent(/^Avisos: O PCA não foi anexado\.$/)
    expect(quadro("1").getByRole("button", { name: "Aceitar" })).toBeEnabled()
  })

  it("aceitar uma seção de apoio marca as outras como desatualizadas; refazer é só daquela, com o texto novo", async () => {
    const chamadas = comIa((id, _corpo, vez) => ({
      content: id === "1" ? "Prazo de 15 dias." : `Conforme o prazo de ${vez === 1 ? 30 : 15} dias, ${id}.`,
    }))
    await revisar(secao("1", "Prazo de 30 dias."), secao("2", "Dois."), secao("3", "Três."))
    expect(screen.queryByText("Desatualizada")).not.toBeInTheDocument()

    await userEvent.click(quadro("1").getByRole("button", { name: "Aceitar" }))
    await waitFor(() => expect(screen.getAllByText("Desatualizada")).toHaveLength(2))
    const segunda = quadro("2")
    expect(segunda.getByText("A IA leu Seção 1 antes da mudança.")).toBeInTheDocument()
    // O aviso não trava: a sugestão ainda pode ser aceita.
    expect(segunda.getByRole("button", { name: "Aceitar" })).toBeEnabled()

    await userEvent.click(segunda.getByRole("button", { name: "Refazer Seção 2" }))
    await waitFor(() => expect(quadro("2").getByText(/15 dias/, { selector: "ins" })).toBeInTheDocument())
    // O botão saiu da tela: o foco ficou na sugestão refeita.
    expect(screen.getByRole("heading", { name: "Seção 2" }).closest("article")).toHaveFocus()
    expect(quadro("2").queryByText("Desatualizada")).not.toBeInTheDocument()
    expect(quadro("3").getByText("Desatualizada")).toBeInTheDocument()
    expect(chamadas.pedidos.map((p) => p.secao)).toEqual(["1", "2", "3", "2"])

    await userEvent.click(quadro("2").getByRole("button", { name: "Aceitar" }))
    await waitFor(() => expect(chamadas.salvos.at(-1)).toMatchObject({ content: "Conforme o prazo de 15 dias, 2." }))
  })

  it("a sugestão que está sendo aceita não se diz desatualizada enquanto as seções são relidas", async () => {
    comIa((id) => ({ content: `Novo ${id}.` }))
    let liberar = () => {}
    const espera = new Promise<void>((resolve) => (liberar = resolve))
    servidor.use(
      http.put(`${urlDaApi}/procurement-processes/:id/documents/ETP/sections/1`, async () => {
        // O texto novo chega à tela antes de o salvamento terminar, como no editor.
        gravado.avisar?.("1", "Novo 1.")
        await espera
        return HttpResponse.json(documentoApi)
      }),
    )
    await revisar(secao("1", "Um."), secao("2", "Dois."))
    await userEvent.click(quadro("1").getByRole("button", { name: "Aceitar" }))

    await waitFor(() => expect(quadro("2").getByText("Desatualizada")).toBeInTheDocument())
    expect(quadro("1").queryByText("Desatualizada")).not.toBeInTheDocument()
    liberar()
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Seção 1" })).not.toBeInTheDocument())
    expect(quadro("2").getByText("Desatualizada")).toBeInTheDocument()
  })

  it("o refazer que falha mantém a sugestão e diz por quê; o que não muda nada a tira", async () => {
    comIa((id, _corpo, vez) => {
      if (id === "1") return { content: "Novo um." }
      if (vez === 1) return { content: "Novo dois." }
      return vez === 2 ? null : { content: "Dois." }
    })
    await revisar(secao("1", "Um."), secao("2", "Dois."))
    await userEvent.click(quadro("1").getByRole("button", { name: "Aceitar" }))
    await userEvent.click(await quadro("2").findByRole("button", { name: "Refazer Seção 2" }))
    await waitFor(() => expect(toast).toHaveBeenCalledWith("A IA não respondeu."))
    await userEvent.click(await quadro("2").findByRole("button", { name: "Refazer Seção 2" }))
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Seção 2" })).not.toBeInTheDocument())
    expect(screen.getByText(/com sugestão/)).toHaveTextContent("0 com sugestão · 1 sem alteração")
    expect(toast).toHaveBeenLastCalledWith("A IA não mudou Seção 2.")
  })

  it("a seção com apontamento aberto é dita, na sugestão e na que ficou sem alteração, e atende só ela", async () => {
    const chamadas = comIa(
      (id, corpo) =>
        corpo.findingIds
          ? { content: `Atendido ${id}.`, findingIds: corpo.findingIds, proposalId: `atende-${id}` }
          : { content: id === "1" ? "Novo um." : "Dois." },
      [apontamento("a-1", "1"), apontamento("a-2", "2"), apontamento("a-3", "2", { holdBack: "Já está nos autos." })],
    )
    await revisar(secao("1", "Um."), secao("2", "Dois."), secao("3", "  "))
    expect(await quadro("1").findByText(/1 apontamento aberto nesta seção, que esta revisão não atende\./)).toBeInTheDocument()
    expect(screen.getByText(/Sem alteração, mas com apontamento aberto: Seção 2\./)).toBeInTheDocument()

    await userEvent.click(screen.getByRole("button", { name: "Atender Apontamentos em Seção 2" }))
    expect(await screen.findByRole("heading", { name: "Seção 2" })).toBeInTheDocument()
    expect(quadro("2").getByText(/Atendido pela IA:/)).toBeInTheDocument()
    expect(screen.queryByText(/Sem alteração, mas com apontamento aberto/)).not.toBeInTheDocument()
    // A sugestão da seção 1 segue na tela.
    expect(quadro("1").getByText(/Novo/, { selector: "ins" })).toBeInTheDocument()

    await userEvent.click(quadro("1").getByRole("button", { name: "Atender Apontamentos em Seção 1" }))
    await waitFor(() => expect(quadro("1").getByText(/Atendido/, { selector: "ins" })).toBeInTheDocument())
    expect(chamadas.pedidos.map((p) => [p.secao, p.corpo.findingIds])).toEqual([
      ["1", undefined], ["2", undefined], ["2", ["a-2"]], ["1", ["a-1"]],
    ])
    expect(screen.getAllByRole("heading", { level: 4 }).map((h) => h.textContent)).toEqual(["Seção 1", "Seção 2"])
  })

  it("o atender que não muda nada, ou que falha, não tira a revisão que já estava ali", async () => {
    let falha = true
    const chamadas = comIa(
      (_id, corpo) => {
        if (!corpo.findingIds) return { content: "Novo um." }
        return falha ? null : { content: "Um.", proposalId: "atende-1" }
      },
      [apontamento("a-1", "1")],
    )
    await revisar(secao("1", "Um."))
    const atender = { name: "Atender Apontamentos em Seção 1" }
    await userEvent.click(await quadro("1").findByRole("button", atender))
    await waitFor(() => expect(toast).toHaveBeenLastCalledWith("A IA não respondeu."))
    expect(quadro("1").getByText(/Novo/, { selector: "ins" })).toBeInTheDocument()

    falha = false
    await userEvent.click(quadro("1").getByRole("button", atender))
    await waitFor(() => expect(toast).toHaveBeenLastCalledWith("A IA não mudou Seção 1."))
    expect(screen.getByText(/item 1: A IA não mudou o texto\. Retifique à mão no editor\./)).toBeInTheDocument()
    // A proposta do atender não muda nada e é recusada: o texto da revisão é aceito sem ela.
    expect(chamadas.rejeitadas).toEqual(["atende-1"])
    await userEvent.click(quadro("1").getByRole("button", { name: "Aceitar" }))
    await waitFor(() => expect(chamadas.salvos).toHaveLength(1))
    expect(chamadas.salvos[0]).toMatchObject({ content: "Novo um." })
    expect(chamadas.salvos[0]).not.toHaveProperty("aiProposalId")
  })

  it("só com apontamento que não vem marcado, manda ao editor em vez de oferecer o botão", async () => {
    comIa(() => ({ content: "Novo." }), [apontamento("a-1", "1", { holdBack: "Já está nos autos." })])
    await revisar(secao("1", "Um."))
    expect(await quadro("1").findByText(/1 apontamento aberto nesta seção.*Atenda no editor\./)).toBeInTheDocument()
    expect(quadro("1").queryByRole("button", { name: /^Atender/ })).not.toBeInTheDocument()
  })
})
