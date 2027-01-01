import { HttpResponse, http } from "msw"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { ApontamentosDaSecao, type AtendimentoPendente } from "@/components/documentos/apontamentos-da-secao"
import { urlDaApi } from "@/lib/teste/handlers"
import { renderizar, screen, userEvent, waitFor, within } from "@/lib/teste/renderizar"
import { servidor } from "@/lib/teste/servidor-msw"

/**
 * Os apontamentos no editor (ADR-114 do back-end): os da seção e os do documento sem seção, marcados como o servidor
 * deixa ir; "Atender com IA" mostra a diferença antes de aplicar, e salvar oferece marcar como atendido.
 */
const avisos = vi.hoisted(() => vi.fn())
vi.mock("@/components/shared/providers", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/shared/providers")>()),
  useToast: () => avisos,
}))

beforeEach(() => avisos.mockClear())

const PROCESSO = "3f2b1a00-1111-4222-8333-444455556666"
const BASE = `${urlDaApi}/procurement-processes/${PROCESSO}`
const LISTA = `${BASE}/documents/ETP/findings`
const RASCUNHO = `${BASE}/documents/ETP/sections/4/ai-draft-with-sources`

function apontamentoApi(id: string, posicao: number, mudanca: Record<string, unknown> = {}) {
  return {
    id,
    manifestationId: "m-1",
    position: posicao,
    summary: `Resumo do item ${posicao}`,
    excerpt: `trecho do item ${posicao}`,
    sourceRevision: 1,
    targetDocument: "ETP",
    targetSectionCode: "4",
    targetSectionTitle: "Requisitos",
    conditionsProgress: false,
    origin: "MANUAL",
    status: "OPEN",
    statusLabel: "Aberto",
    version: 0,
    recordedBy: "Ana Souza",
    recordedAt: "2026-12-15T13:30:00Z",
    ...mudanca,
  }
}

const PARECER = "Parecer jurídico nº 9/2026 · Procuradoria"

function comLista(findings: Record<string, unknown>[]) {
  servidor.use(
    http.get(LISTA, () => HttpResponse.json({ findings: findings.map((item) => ({ readingCorrections: [], ...item })) })),
  )
}

const listaPadrao = () => [
  { finding: apontamentoApi("a-1", 1), manifestation: PARECER },
  {
    finding: apontamentoApi("a-2", 2),
    manifestation: PARECER,
    checkSituation: "ALREADY_IN_RECORD",
    holdBack: "A conferência diz que o documento pedido já está nos autos.",
  },
  {
    finding: apontamentoApi("a-3", 3, { targetSectionCode: null, targetSectionTitle: null }),
    manifestation: PARECER,
  },
  { finding: apontamentoApi("a-5", 5, { targetSectionCode: "5", targetSectionTitle: "Mercado" }), manifestation: PARECER },
  {
    finding: apontamentoApi("a-6", 6, {
      status: "ATTENDED",
      statusLabel: "Atendido",
      resolutionForm: "DOCUMENT_RECTIFICATION",
      resolutionFormLabel: "Retificação do documento",
    }),
    manifestation: PARECER,
  },
]

function comIa() {
  servidor.use(http.get(`${urlDaApi}/ai/status`, () => HttpResponse.json({ available: true })))
}

function montar(extra: Partial<Parameters<typeof ApontamentosDaSecao>[0]> = {}) {
  const props = {
    processoId: PROCESSO,
    tipo: "ETP" as const,
    secaoId: "4",
    texto: "O equipamento deve ter garantia.",
    pendente: null,
    atendidosNoTexto: [],
    onAtendimento: vi.fn(),
    onAplicar: vi.fn(),
    onDescartar: vi.fn(),
    onAplicarTroca: vi.fn(),
    onMarcados: vi.fn(),
    ...extra,
  }
  return { props, ...renderizar(<ApontamentosDaSecao {...props} />) }
}

const caixa = (rotulo: RegExp) => screen.getByRole("checkbox", { name: rotulo })

describe("a lista da seção", () => {
  it("mostra os da seção e os do documento, e não os de outra seção", async () => {
    comLista(listaPadrao())
    montar({ destacado: "a-3" })

    expect(await screen.findByRole("heading", { name: "Apontamentos desta seção" })).toBeInTheDocument()
    const itens = screen.getAllByRole("listitem")
    expect(itens).toHaveLength(4)
    expect(screen.queryByText("Resumo do item 5")).not.toBeInTheDocument()

    // O retido vem desmarcado com o motivo e a situação da conferência.
    expect(caixa(/item 1$/)).toBeChecked()
    expect(caixa(/item 2$/)).not.toBeChecked()
    expect(within(itens[1]!).getByText(/Vem desmarcado: A conferência diz/)).toBeInTheDocument()
    expect(within(itens[1]!).getByText("Documento já nos autos")).toBeInTheDocument()

    // O do documento: marcado, com a etiqueta e o Vincular; o destacado, com a borda do Retificar.
    expect(caixa(/item 3$/)).toBeChecked()
    expect(within(itens[2]!).getByText("Do documento")).toBeInTheDocument()
    expect(within(itens[2]!).getByRole("button", { name: "Vincular a esta seção" })).toBeInTheDocument()
    expect(itens[2]!.className).toContain("border-royal")
    expect(within(itens[0]!).queryByRole("button", { name: "Vincular a esta seção" })).not.toBeInTheDocument()

    // O resolvido: sem caixa e sem ações, com a forma.
    expect(within(itens[3]!).queryByRole("checkbox")).not.toBeInTheDocument()
    expect(within(itens[3]!).getByText("Retificação do documento")).toBeInTheDocument()
    expect(within(itens[3]!).queryByRole("button")).not.toBeInTheDocument()
  })

  it("sem apontamento não desenha nada; com erro avisa sem travar", async () => {
    const { container } = montar()
    await waitFor(() => expect(container).toBeEmptyDOMElement())

    servidor.use(http.get(LISTA, () => HttpResponse.json({ title: "x" }, { status: 500 })))
    montar({ secaoId: "4" })
    // Uma consulta nova, sob a mesma chave de outro teste, então o erro vem do servidor.
    expect(await screen.findByText(/Não foi possível ler os apontamentos/)).toBeInTheDocument()
  })

  it("todos resolvidos: diz isso e não oferece a IA", async () => {
    comLista([listaPadrao()[4]!])
    montar()
    expect(await screen.findByText("Todos os apontamentos desta seção foram resolvidos.")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Atender com IA" })).not.toBeInTheDocument()
  })
})

describe("vincular e marcar", () => {
  it("vincula o do documento a esta seção, mandando o apontamento como está", async () => {
    comLista(listaPadrao())
    let corpo: Record<string, unknown> | null = null
    servidor.use(
      http.put(`${BASE}/findings/a-3`, async ({ request }) => {
        corpo = (await request.json()) as Record<string, unknown>
        return HttpResponse.json(apontamentoApi("a-3", 3))
      }),
    )
    montar()
    await userEvent.click(await screen.findByRole("button", { name: "Vincular a esta seção" }))
    await waitFor(() => expect(avisos).toHaveBeenCalledWith(`${PARECER}, item 3 agora é desta seção.`))
    expect(corpo).toMatchObject({ targetDocument: "ETP", targetSectionCode: "4", summary: "Resumo do item 3" })
  })

  it("a recusa ao vincular e ao marcar vira aviso", async () => {
    comLista(listaPadrao())
    servidor.use(
      http.put(`${BASE}/findings/a-3`, () =>
        HttpResponse.json({ detail: "Outra pessoa mudou este apontamento." }, { status: 412 }),
      ),
      http.put(`${BASE}/findings/a-1/resolution`, () =>
        HttpResponse.json({ detail: "Sem permissão." }, { status: 403 }),
      ),
    )
    montar()
    await userEvent.click(await screen.findByRole("button", { name: "Vincular a esta seção" }))
    await waitFor(() => expect(avisos).toHaveBeenCalledTimes(1))
    const [item1] = screen.getAllByRole("listitem")
    await userEvent.click(within(item1!).getByRole("button", { name: "Marcar como atendido" }))
    await waitFor(() => expect(avisos).toHaveBeenCalledTimes(2))
  })

  it("marca como atendido por retificação, sem versão", async () => {
    comLista(listaPadrao())
    let corpo: Record<string, unknown> | null = null
    servidor.use(
      http.put(`${BASE}/findings/a-1/resolution`, async ({ request }) => {
        corpo = (await request.json()) as Record<string, unknown>
        return HttpResponse.json(apontamentoApi("a-1", 1, { status: "ATTENDED", statusLabel: "Atendido" }))
      }),
    )
    montar()
    await screen.findByRole("heading", { name: "Apontamentos desta seção" })
    const [item1] = screen.getAllByRole("listitem")
    await userEvent.click(within(item1!).getByRole("button", { name: "Marcar como atendido" }))
    await waitFor(() =>
      expect(avisos).toHaveBeenCalledWith(
        `${PARECER}, item 1 marcado como atendido. A versão sai na próxima geração.`,
      ),
    )
    expect(corpo).toMatchObject({ form: "DOCUMENT_RECTIFICATION", attendedVersion: null })
  })
})

describe("atender com IA", () => {
  it("sem modelo, o botão trava e diz por quê", async () => {
    comLista(listaPadrao())
    montar()
    const botao = await screen.findByRole("button", { name: "Atender com IA" })
    expect(botao).toBeDisabled()
    await waitFor(() => expect(botao).toHaveAccessibleDescription(/IA não configurada\./))
  })

  it("sem texto ou sem item marcado, também trava com o motivo", async () => {
    comIa()
    comLista(listaPadrao())
    const { unmount } = montar({ texto: "  " })
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Atender com IA" })).toHaveAccessibleDescription(/Escreva o texto/),
    )
    unmount()

    montar()
    await waitFor(() => expect(screen.getByRole("button", { name: "Atender com IA" })).toBeEnabled())
    await userEvent.click(caixa(/item 1$/))
    await userEvent.click(caixa(/item 3$/))
    expect(screen.getByRole("button", { name: "Atender com IA" })).toHaveAccessibleDescription(
      "Marque ao menos um apontamento.",
    )
    // Remarcar volta a liberar.
    await userEvent.click(caixa(/item 2$/))
    expect(screen.getByRole("button", { name: "Atender com IA" })).toBeEnabled()
  })

  it("manda o texto e os marcados, e entrega a revisão a quem chamou", async () => {
    comIa()
    comLista(listaPadrao())
    let corpo: Record<string, unknown> | null = null
    servidor.use(
      http.post(RASCUNHO, async ({ request }) => {
        corpo = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({
          documentType: "ETP",
          sectionCode: "4",
          content: "O equipamento deve ter garantia de 12 meses.",
          proposalId: "p-1",
          findingIds: ["a-1", "a-3"],
        })
      }),
    )
    const { props } = montar()
    await waitFor(() => expect(screen.getByRole("button", { name: "Atender com IA" })).toBeEnabled())
    await userEvent.click(screen.getByRole("button", { name: "Atender com IA" }))
    await waitFor(() => expect(props.onAtendimento).toHaveBeenCalled())
    expect(corpo).toEqual({ draft: "O equipamento deve ter garantia.", mode: "REVIEW", findingIds: ["a-1", "a-3"] })
    expect(props.onAtendimento).toHaveBeenCalledWith({
      secao: "4",
      base: "O equipamento deve ter garantia.",
      resultado: expect.objectContaining({ proposalId: "p-1", apontamentoIds: ["a-1", "a-3"] }),
    })
  })

  it("a recusa do servidor aparece junto do botão", async () => {
    comIa()
    comLista(listaPadrao())
    servidor.use(
      http.post(RASCUNHO, () =>
        HttpResponse.json({ detail: "Os apontamentos ocupam o lugar da orientação." }, { status: 400 }),
      ),
    )
    montar()
    await waitFor(() => expect(screen.getByRole("button", { name: "Atender com IA" })).toBeEnabled())
    await userEvent.click(screen.getByRole("button", { name: "Atender com IA" }))
    expect(await screen.findByText("Os apontamentos ocupam o lugar da orientação.")).toBeInTheDocument()
  })
})

describe("a revisão à espera", () => {
  const pendente = (conteudo: string, mudanca: Partial<AtendimentoPendente["resultado"]> = {}): AtendimentoPendente => ({
    secao: "4",
    base: "O equipamento deve ter garantia.",
    resultado: {
      proposalId: "p-1",
      content: conteudo,
      missingFacts: [],
      warnings: [],
      evidence: [],
      guidanceWarnings: [],
      apontamentoIds: ["a-1"],
      ...mudanca,
    },
  })

  it("mostra a diferença e os itens atendidos, trava as caixas e deixa aplicar ou descartar", async () => {
    comLista(listaPadrao())
    const atendimento = pendente("O equipamento deve ter garantia de 12 meses.", {
      missingFacts: ["Prazo de garantia não informado."],
    })
    const { props } = montar({ pendente: atendimento })
    expect(await screen.findByRole("heading", { name: "Revisão da IA para atender" })).toBeInTheDocument()
    expect(screen.getByText(`${PARECER}, item 1 · Resumo do item 1`)).toBeInTheDocument()
    expect(screen.getByText(/Incluído:/).closest("ins")).toHaveTextContent("de 12 meses")
    expect(screen.getByText(/Faltam dados para atender por completo: Prazo de garantia/)).toBeInTheDocument()
    expect(caixa(/item 1$/)).toBeDisabled()
    expect(screen.queryByRole("button", { name: "Atender com IA" })).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole("button", { name: "Aplicar ao texto" }))
    expect(props.onAplicar).toHaveBeenCalledWith(atendimento)
    await userEvent.click(screen.getByRole("button", { name: "Descartar" }))
    expect(props.onDescartar).toHaveBeenCalledWith(atendimento)
  })

  it("com a remoção marcada e sem mudança: diz que não mudou e só deixa descartar", async () => {
    comLista(listaPadrao())
    const { unmount } = montar({ pendente: pendente("O equipamento.") })
    expect((await screen.findByText(/Removido:/)).closest("del")).toBeInTheDocument()
    unmount()

    montar({ pendente: pendente("O equipamento deve ter garantia.") })
    expect(await screen.findByText(/A IA não mudou o texto/)).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Aplicar ao texto" })).not.toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Descartar" })).toBeInTheDocument()
  })

  it("a revisão de outra seção não aparece aqui", async () => {
    comLista(listaPadrao())
    montar({ pendente: { ...pendente("Outro."), secao: "5" } })
    await screen.findByRole("heading", { name: "Apontamentos desta seção" })
    expect(screen.queryByRole("heading", { name: "Revisão da IA para atender" })).not.toBeInTheDocument()
  })
})

describe("depois de salvar a revisão", () => {
  it("oferece marcar os itens atendidos, marca um por um e avisa quem chamou", async () => {
    comLista(listaPadrao())
    const marcados: string[] = []
    servidor.use(
      http.put(`${BASE}/findings/:id/resolution`, ({ params }) => {
        marcados.push(String(params.id))
        if (params.id === "a-3") return HttpResponse.json({ detail: "Outra pessoa mudou." }, { status: 412 })
        return HttpResponse.json(apontamentoApi(String(params.id), 1, { status: "ATTENDED", statusLabel: "Atendido" }))
      }),
    )
    const { props } = montar({ atendidosNoTexto: ["a-1", "a-3", "a-6"] })
    // O já resolvido (a-6) não entra.
    expect(await screen.findByText(/O texto salvo veio da revisão para atender os itens/)).toHaveTextContent(
      `${PARECER}, item 1; ${PARECER}, item 3`,
    )
    const banner = screen.getByText(/O texto salvo veio/).parentElement!
    await userEvent.click(within(banner).getByRole("button", { name: "Marcar como atendido" }))
    await waitFor(() => expect(props.onMarcados).toHaveBeenCalledWith(["a-1"]))
    expect(marcados).toEqual(["a-1", "a-3"])
    expect(avisos).toHaveBeenCalledWith(`${PARECER}, item 3: Outra pessoa mudou.`)
    expect(avisos).toHaveBeenCalledWith("Itens marcados como atendidos. A versão sai na próxima geração.")
  })

  it("com um item só fala no singular; Agora não dispensa; nenhum marcado não avisa", async () => {
    comLista(listaPadrao())
    servidor.use(
      http.put(`${BASE}/findings/:id/resolution`, () =>
        HttpResponse.json({ detail: "" }, { status: 412 }),
      ),
    )
    const { props } = montar({ atendidosNoTexto: ["a-1"] })
    expect(await screen.findByText(/para atender o item/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Agora não" }))
    expect(props.onMarcados).toHaveBeenCalledWith([])

    const banner = screen.getByText(/O texto salvo veio/).parentElement!
    await userEvent.click(within(banner).getByRole("button", { name: "Marcar como atendido" }))
    await waitFor(() => expect(avisos).toHaveBeenCalledTimes(1))
    expect(props.onMarcados).toHaveBeenCalledTimes(1)
  })

  it("sem item aberto entre os atendidos, não oferece nada", async () => {
    comLista(listaPadrao())
    montar({ atendidosNoTexto: ["a-6"] })
    await screen.findByRole("heading", { name: "Apontamentos desta seção" })
    expect(screen.queryByText(/O texto salvo veio/)).not.toBeInTheDocument()
  })
})

describe("Aplicar Onde se Lê (ADR-116 do back-end)", () => {
  const TROCA = `${BASE}/documents/ETP/sections/4/reading-corrections`
  const comPar = () => {
    const lista = listaPadrao()
    return [
      { ...lista[0]!, readingCorrections: [{ where: "garantia", read: "garantia de 12 meses" }] },
      { ...lista[2]!, readingCorrections: [{ where: "equipamento", read: "aparelho" }] },
      lista[4]!,
    ]
  }

  it("só o item aberto com par oferece a troca; a diferença aparece antes de aplicar", async () => {
    comLista(comPar())
    let corpo: Record<string, unknown> | null = null
    servidor.use(
      http.post(TROCA, async ({ request }) => {
        corpo = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({
          content: "O equipamento deve ter garantia de 12 meses.",
          appliedFindingIds: ["a-1"],
          refused: [],
        })
      }),
    )
    const { props } = montar()
    await screen.findByRole("heading", { name: "Apontamentos desta seção" })
    const [item1, item3, resolvido] = screen.getAllByRole("listitem")
    expect(within(resolvido!).queryByRole("button", { name: "Aplicar Onde se Lê" })).not.toBeInTheDocument()

    await userEvent.click(within(item1!).getByRole("button", { name: "Aplicar Onde se Lê" }))
    expect(await screen.findByRole("heading", { name: "Troca do Onde se Lê" })).toBeInTheDocument()
    expect(corpo).toEqual({ draft: "O equipamento deve ter garantia.", findingIds: ["a-1"] })
    expect(screen.getByText("Incluído:", { exact: false })).toBeInTheDocument()
    expect(screen.getByText(`${PARECER}, item 1 · Resumo do item 1`)).toBeInTheDocument()
    // Com a diferença na tela, a outra troca e a marcação esperam, e o Atender com IA dá lugar a ela.
    expect(within(item3!).queryByRole("button", { name: "Aplicar Onde se Lê" })).not.toBeInTheDocument()
    expect(caixa(/item 1$/)).toBeDisabled()
    expect(screen.queryByRole("button", { name: "Atender com IA" })).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole("button", { name: "Aplicar ao texto" }))
    expect(props.onAplicarTroca).toHaveBeenCalledWith({
      secao: "4",
      base: "O equipamento deve ter garantia.",
      troca: {
        conteudo: "O equipamento deve ter garantia de 12 meses.",
        apontamentoIds: ["a-1"],
        recusados: [],
      },
    })
    expect(screen.queryByRole("heading", { name: "Troca do Onde se Lê" })).not.toBeInTheDocument()
  })

  it("Descartar some com a diferença; o texto mudado também", async () => {
    comLista(comPar())
    servidor.use(
      http.post(TROCA, () =>
        HttpResponse.json({ content: "O aparelho deve ter garantia.", appliedFindingIds: ["a-3"], refused: [] }),
      ),
    )
    const { props, rerender } = montar()
    await screen.findByRole("heading", { name: "Apontamentos desta seção" })
    const item3 = screen.getAllByRole("listitem")[1]!
    await userEvent.click(within(item3).getByRole("button", { name: "Aplicar Onde se Lê" }))
    await userEvent.click(await screen.findByRole("button", { name: "Descartar" }))
    expect(screen.queryByRole("heading", { name: "Troca do Onde se Lê" })).not.toBeInTheDocument()
    expect(props.onAplicarTroca).not.toHaveBeenCalled()

    await userEvent.click(within(screen.getAllByRole("listitem")[1]!).getByRole("button", { name: "Aplicar Onde se Lê" }))
    expect(await screen.findByRole("heading", { name: "Troca do Onde se Lê" })).toBeInTheDocument()
    rerender(<ApontamentosDaSecao {...props} texto="Outro texto." />)
    expect(screen.queryByRole("heading", { name: "Troca do Onde se Lê" })).not.toBeInTheDocument()
  })

  it("a recusa do servidor vira aviso com o motivo, sem diferença; o erro também", async () => {
    comLista(comPar())
    servidor.use(
      http.post(TROCA, () =>
        HttpResponse.json({
          content: "O equipamento deve ter garantia.",
          appliedFindingIds: [],
          refused: [{ findingId: "a-1", item: `${PARECER}, item 1`, reason: "O trecho \"garantia\" aparece 2 vezes na seção." }],
        }),
      ),
    )
    montar()
    await screen.findByRole("heading", { name: "Apontamentos desta seção" })
    await userEvent.click(within(screen.getAllByRole("listitem")[0]!).getByRole("button", { name: "Aplicar Onde se Lê" }))
    await waitFor(() => expect(avisos).toHaveBeenCalledWith("O trecho \"garantia\" aparece 2 vezes na seção."))
    expect(screen.queryByRole("heading", { name: "Troca do Onde se Lê" })).not.toBeInTheDocument()

    servidor.use(http.post(TROCA, () => HttpResponse.json({ detail: "Este apontamento já foi resolvido." }, { status: 400 })))
    await userEvent.click(within(screen.getAllByRole("listitem")[0]!).getByRole("button", { name: "Aplicar Onde se Lê" }))
    await waitFor(() => expect(avisos).toHaveBeenCalledWith("Este apontamento já foi resolvido."))

    servidor.use(http.post(TROCA, () => HttpResponse.json({}, { status: 500 })))
    await userEvent.click(within(screen.getAllByRole("listitem")[0]!).getByRole("button", { name: "Aplicar Onde se Lê" }))
    await waitFor(() => expect(avisos).toHaveBeenCalledTimes(3))
  })
})
