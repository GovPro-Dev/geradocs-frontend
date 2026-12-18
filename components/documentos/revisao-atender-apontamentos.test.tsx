import { HttpResponse, http } from "msw"
import { describe, expect, it } from "vitest"

import { RevisaoComIa } from "@/components/documentos/revisao-com-ia"
import { MOTIVO_DO_LIMITE_ESGOTADO } from "@/lib/api/limite-da-ia"
import { LIMITE_DO_TEXTO_PARA_A_IA } from "@/lib/documentos/orientacao"
import { documentoApi } from "@/lib/teste/fixtures-api"
import { urlDaApi } from "@/lib/teste/handlers"
import { renderizar, screen, userEvent, waitFor, within } from "@/lib/teste/renderizar"
import { servidor } from "@/lib/teste/servidor-msw"
import type { SecaoDocumento } from "@/lib/types"

/**
 * O modo "Atender Apontamentos" da revisão final (ADR-116 do back-end): só as seções apontadas; a troca literal do
 * "onde se lê" primeiro, a IA para o que sobra; nada grava sem "Aceitar", e aceitar oferece marcar os atendidos.
 */
const PROCESSO = documentoApi.processId
const BASE = `${urlDaApi}/procurement-processes/${PROCESSO}`
const PARECER = "Parecer jurídico nº 9/2026 · Procuradoria"

const secao = (id: string, conteudo: string): SecaoDocumento => ({
  id,
  titulo: `Seção ${id}`,
  status: conteudo ? "Completo" : "Não iniciado",
  obrigatoria: true,
  conteudo,
  origem: "catalogo",
})

function item(id: string, posicao: number, secaoCodigo: string | null, extra: Record<string, unknown> = {}) {
  const { finding, ...resto } = extra as { finding?: Record<string, unknown> }
  return {
    finding: {
      id,
      manifestationId: "m-1",
      position: posicao,
      summary: `Resumo do item ${posicao}`,
      excerpt: `trecho do item ${posicao}`,
      sourceRevision: 1,
      targetDocument: "ETP",
      targetSectionCode: secaoCodigo,
      targetSectionTitle: secaoCodigo ? `Seção ${secaoCodigo}` : null,
      conditionsProgress: false,
      origin: "MANUAL",
      status: "OPEN",
      statusLabel: "Aberto",
      version: 0,
      recordedBy: "Ana Souza",
      recordedAt: "2026-12-15T13:30:00Z",
      ...finding,
    },
    manifestation: PARECER,
    readingCorrections: [],
    ...resto,
  }
}

const par = (where: string, read: string) => ({ readingCorrections: [{ where, read }] })

const SECOES = [
  secao("1", "O prazo de 30 dias corre da assinatura."),
  secao("2", "Texto da seção dois."),
  secao("3", ""),
  secao("4", "Sem apontamento."),
]

const LISTA = [
  item("a-1", 1, "1", par("30 dias", "60 dias")),
  item("a-2", 2, "1"),
  item("a-3", 3, "2", par("Secretaria de Finanças", "Secretaria de Administração")),
  item("a-4", 4, "3"),
  item("a-5", 5, null),
  item("a-6", 6, "1", { holdBack: "A conferência diz que o documento pedido já está nos autos." }),
  item("a-7", 7, "2", { finding: { status: "ATTENDED", statusLabel: "Atendido" } }),
]

type Pedido = { secao: string; corpo: Record<string, unknown> }

function comServidor({
  lista = LISTA,
  ia = true,
  trocas = {} as Record<string, (corpo: Record<string, unknown>) => Response>,
  revisoes = {} as Record<string, (corpo: Record<string, unknown>) => Response>,
} = {}) {
  const literais: Pedido[] = []
  const revistas: Pedido[] = []
  const salvos: Record<string, unknown>[] = []
  const rejeitadas: string[] = []
  const marcados: string[] = []
  servidor.use(
    http.get(`${urlDaApi}/ai/status`, () => HttpResponse.json({ available: ia })),
    http.get(`${BASE}/documents/ETP/findings`, () => HttpResponse.json({ findings: lista })),
    http.post(`${BASE}/documents/ETP/sections/:secao/reading-corrections`, async ({ request, params }) => {
      const corpo = (await request.json()) as Record<string, unknown>
      literais.push({ secao: String(params.secao), corpo })
      const resposta = trocas[String(params.secao)]
      return resposta ? resposta(corpo) : HttpResponse.json({ content: corpo.draft, appliedFindingIds: [], refused: [] })
    }),
    http.post(`${BASE}/documents/ETP/sections/:secao/ai-draft-with-sources`, async ({ request, params }) => {
      const corpo = (await request.json()) as Record<string, unknown>
      revistas.push({ secao: String(params.secao), corpo })
      const resposta = revisoes[String(params.secao)]
      return resposta
        ? resposta(corpo)
        : HttpResponse.json({ documentType: "ETP", sectionCode: String(params.secao), content: corpo.draft })
    }),
    http.post(`${BASE}/documents/ETP/sections/:secao/ai-proposals/:proposta/reject`, ({ params }) => {
      rejeitadas.push(String(params.proposta))
      return new HttpResponse(null, { status: 204 })
    }),
    http.put(`${BASE}/documents/ETP/sections/:secao`, async ({ request }) => {
      salvos.push((await request.json()) as Record<string, unknown>)
      return HttpResponse.json(documentoApi)
    }),
    http.put(`${BASE}/findings/:id/resolution`, ({ params }) => {
      marcados.push(String(params.id))
      return HttpResponse.json(item(String(params.id), 1, "1").finding)
    }),
  )
  return { literais, revistas, salvos, rejeitadas, marcados }
}

const revisaoDaIa = (secaoCodigo: string, conteudo: string, extra: Record<string, unknown> = {}) => () =>
  HttpResponse.json({ documentType: "ETP", sectionCode: secaoCodigo, content: conteudo, ...extra })

async function atender(secoes = SECOES) {
  renderizar(<RevisaoComIa processoId={PROCESSO} tipo="ETP" secoes={secoes} />)
  const botao = await screen.findByRole("button", { name: "Atender Apontamentos" })
  await waitFor(() => expect(botao).toBeEnabled())
  await userEvent.click(botao)
  await screen.findByRole("status")
}

describe("Atender Apontamentos na revisão final", () => {
  it("troca o literal, manda o resto à IA sobre o texto trocado e diz o que não foi atendido", async () => {
    const chamadas = comServidor({
      trocas: {
        "1": () =>
          HttpResponse.json({ content: "O prazo de 60 dias corre da assinatura.", appliedFindingIds: ["a-1"], refused: [] }),
        "2": () =>
          HttpResponse.json({
            content: "Texto da seção dois.",
            appliedFindingIds: [],
            refused: [{ findingId: "a-3", item: `${PARECER}, item 3`, reason: "O trecho \"Secretaria de Finanças\" não está na seção." }],
          }),
      },
      revisoes: {
        "1": revisaoDaIa("1", "O prazo de 60 dias corre da assinatura do contrato.", { proposalId: "p-1", findingIds: ["a-2"] }),
        "2": revisaoDaIa("2", "Texto da seção dois.", { proposalId: "p-2", findingIds: ["a-3"] }),
      },
    })
    await atender()

    // Só as seções apontadas, cada uma com os seus itens marcados: o retido, o resolvido e o sem seção ficam fora.
    expect(chamadas.literais).toEqual([
      { secao: "1", corpo: { draft: "O prazo de 30 dias corre da assinatura.", findingIds: ["a-1"] } },
      { secao: "2", corpo: { draft: "Texto da seção dois.", findingIds: ["a-3"] } },
    ])
    expect(chamadas.revistas.map((p) => [p.secao, p.corpo.draft, p.corpo.findingIds])).toEqual([
      ["1", "O prazo de 60 dias corre da assinatura.", ["a-2"]],
      ["2", "Texto da seção dois.", ["a-3"]],
    ])
    // A IA não mudou a seção 2: a proposta dela é recusada na hora.
    await waitFor(() => expect(chamadas.rejeitadas).toEqual(["p-2"]))

    expect(screen.getByRole("status")).toHaveTextContent("1 com sugestão · 2 sem alteração")
    const sugestao = screen.getByRole("heading", { name: "Seção 1" }).closest("article")!
    expect(within(sugestao).getByText(`Trocado pelo Onde se Lê: ${PARECER}, item 1`)).toBeInTheDocument()
    expect(within(sugestao).getByText(`Atendido pela IA: ${PARECER}, item 2`)).toBeInTheDocument()
    expect(screen.getByText(`Seção 2, ${PARECER}, item 3: O trecho "Secretaria de Finanças" não está na seção.`)).toBeInTheDocument()
    expect(
      screen.getByText(`Seção 3, ${PARECER}, item 4: Escreva o texto da seção antes: a IA revisa o que já está escrito.`),
    ).toBeInTheDocument()
    expect(screen.getByText(/1 apontamento aberto é do documento, sem seção/)).toBeInTheDocument()

    // Aceitar salva com a proposta da IA e oferece marcar os dois itens.
    await userEvent.click(within(sugestao).getByRole("button", { name: "Aceitar" }))
    await waitFor(() =>
      expect(chamadas.salvos).toEqual([
        expect.objectContaining({ content: "O prazo de 60 dias corre da assinatura do contrato.", aiProposalId: "p-1" }),
      ]),
    )
    expect(await screen.findByText(/veio da revisão para atender os itens/)).toHaveTextContent(
      `${PARECER}, item 1; ${PARECER}, item 2`,
    )
    await userEvent.click(screen.getByRole("button", { name: "Marcar como atendido" }))
    await waitFor(() => expect(chamadas.marcados).toEqual(["a-1", "a-2"]))
  })

  it("só a troca literal: aceitar salva sem proposta; descartar a da IA a recusa", async () => {
    const chamadas = comServidor({
      lista: [item("a-1", 1, "1", par("30 dias", "60 dias")), item("a-3", 3, "2")],
      trocas: {
        "1": () =>
          HttpResponse.json({ content: "O prazo de 60 dias corre da assinatura.", appliedFindingIds: ["a-1"], refused: [] }),
      },
      revisoes: { "2": revisaoDaIa("2", "Texto revisto da seção dois.", { proposalId: "p-9", findingIds: ["a-3"] }) },
    })
    await atender()
    expect(screen.getByRole("status")).toHaveTextContent("2 com sugestão · 0 sem alteração")
    // A seção sem item com par não pede troca literal.
    expect(chamadas.literais.map((p) => p.secao)).toEqual(["1"])

    const primeira = screen.getByRole("heading", { name: "Seção 1" }).closest("article")!
    expect(within(primeira).queryByText(/Atendido pela IA/)).not.toBeInTheDocument()
    await userEvent.click(within(primeira).getByRole("button", { name: "Aceitar" }))
    await waitFor(() => expect(chamadas.salvos).toHaveLength(1))
    expect(chamadas.salvos[0]).not.toHaveProperty("aiProposalId")

    const segunda = screen.getByRole("heading", { name: "Seção 2" }).closest("article")!
    await userEvent.click(within(segunda).getByRole("button", { name: "Descartar" }))
    await waitFor(() => expect(chamadas.rejeitadas).toEqual(["p-9"]))
    expect(screen.queryByRole("heading", { name: "Seção 2" })).not.toBeInTheDocument()

    // "Agora não" fecha a oferta de marcar.
    await userEvent.click(await screen.findByRole("button", { name: "Agora não" }))
    expect(screen.queryByText(/veio da revisão para atender/)).not.toBeInTheDocument()
  })

  it("sem modelo de IA, a troca literal segue e os outros itens dizem por quê", async () => {
    const chamadas = comServidor({
      ia: false,
      trocas: {
        "1": () =>
          HttpResponse.json({ content: "O prazo de 60 dias corre da assinatura.", appliedFindingIds: ["a-1"], refused: [] }),
      },
    })
    renderizar(<RevisaoComIa processoId={PROCESSO} tipo="ETP" secoes={SECOES} />)
    await waitFor(() => expect(screen.getByRole("button", { name: "Revisar com IA" })).toBeDisabled())
    const botao = await screen.findByRole("button", { name: "Atender Apontamentos" })
    await waitFor(() => expect(botao).toBeEnabled())
    await userEvent.click(botao)
    await screen.findByRole("status")

    expect(chamadas.revistas).toEqual([])
    expect(screen.getByText(`Seção 1, ${PARECER}, item 2: Nenhum modelo de IA configurado nesta instalação.`)).toBeInTheDocument()
    // Sem recusa da troca, vale o motivo da IA.
    expect(screen.getByText(`Seção 2, ${PARECER}, item 3: Nenhum modelo de IA configurado nesta instalação.`)).toBeInTheDocument()
    expect(screen.getByRole("heading", { name: "Seção 1" })).toBeInTheDocument()
  })

  it("o limite do plano para a IA nas seções seguintes; o erro da IA vira motivo do item", async () => {
    const chamadas = comServidor({
      lista: [item("a-1", 1, "1"), item("a-2", 2, "2"), item("a-3", 3, "4")],
      revisoes: {
        "1": () => HttpResponse.json({ detail: "A IA falhou." }, { status: 503 }),
        "2": () => HttpResponse.json({ code: "AI_BUDGET_EXHAUSTED", detail: "Acabou." }, { status: 402 }),
      },
    })
    await atender()
    expect(chamadas.revistas.map((p) => p.secao)).toEqual(["1", "2"])
    expect(screen.getByText(`Seção 1, ${PARECER}, item 1: A IA falhou.`)).toBeInTheDocument()
    expect(screen.getByText(`Seção 2, ${PARECER}, item 2: ${MOTIVO_DO_LIMITE_ESGOTADO}`)).toBeInTheDocument()
    expect(screen.getByText(`Seção 4, ${PARECER}, item 3: ${MOTIVO_DO_LIMITE_ESGOTADO}`)).toBeInTheDocument()
    expect(screen.getByRole("status")).toHaveTextContent("0 com sugestão · 3 sem alteração")
  })

  it("a troca que falha conta a seção como não revisada; a seção grande não vai à IA", async () => {
    const grande = `O prazo de 30 dias. ${"a".repeat(LIMITE_DO_TEXTO_PARA_A_IA)}`
    const chamadas = comServidor({
      lista: [item("a-1", 1, "1", par("30 dias", "60 dias")), item("a-2", 2, "1"), item("a-3", 3, "2", par("dois", "2"))],
      trocas: {
        "1": () => HttpResponse.json({ content: grande.replace("30", "60"), appliedFindingIds: ["a-1"], refused: [] }),
        "2": () => HttpResponse.json({ detail: "Este apontamento já foi resolvido." }, { status: 400 }),
      },
    })
    await atender([secao("1", grande), secao("2", "Texto da seção dois.")])
    expect(chamadas.revistas).toEqual([])
    expect(screen.getByText(new RegExp(`Seção 1, ${PARECER}, item 2: A seção passa de`))).toBeInTheDocument()
    expect(screen.getByText(/Não foi possível revisar: Seção 2\. Este apontamento já foi resolvido\./)).toBeInTheDocument()
    expect(screen.getByRole("status")).toHaveTextContent("1 com sugestão · 0 sem alteração · 1 não revisada")
  })

  it("a IA que não muda nem registra proposta: o item fica com o motivo, sem recusa a fazer", async () => {
    const chamadas = comServidor({ lista: [item("a-1", 1, "1")] })
    await atender()
    expect(chamadas.rejeitadas).toEqual([])
    expect(screen.getByText(`Seção 1, ${PARECER}, item 1: A IA não mudou o texto. Retifique à mão no editor.`)).toBeInTheDocument()
  })

  it("sem item em seção, o botão diz por quê; sem item aberto, nem aparece", async () => {
    comServidor({ lista: [item("a-5", 5, null)] })
    const { unmount } = renderizar(<RevisaoComIa processoId={PROCESSO} tipo="ETP" secoes={SECOES} />)
    const botao = await screen.findByRole("button", { name: "Atender Apontamentos" })
    expect(botao).toBeDisabled()
    expect(botao).toHaveAccessibleDescription("Nenhum apontamento aberto e marcado está numa seção do documento.")
    expect(screen.getByText(/1 apontamento aberto é do documento/)).toBeInTheDocument()
    unmount()

    comServidor({ lista: [item("a-5", 5, null), item("a-8", 8, null)] })
    const segundo = renderizar(<RevisaoComIa processoId={PROCESSO} tipo="ETP" secoes={SECOES} />)
    expect(await screen.findByText(/2 apontamentos abertos são do documento/)).toBeInTheDocument()
    segundo.unmount()

    comServidor({ lista: [item("a-7", 7, "2", { finding: { status: "ATTENDED", statusLabel: "Atendido" } })] })
    renderizar(<RevisaoComIa processoId={PROCESSO} tipo="ETP" secoes={SECOES} />)
    await waitFor(() => expect(screen.getByRole("button", { name: "Revisar com IA" })).toBeEnabled())
    expect(screen.queryByRole("button", { name: "Atender Apontamentos" })).not.toBeInTheDocument()
  })
})
