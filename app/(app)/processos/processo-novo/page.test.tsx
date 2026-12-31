import { HttpResponse, http } from "msw"
import { beforeEach, describe, expect, it, vi } from "vitest"

import ProcessoNovo from "@/app/(app)/processos/processo-novo/page"
import { sessaoServidor } from "@/lib/teste/fixtures-api"
import { urlDaApi } from "@/lib/teste/handlers"
import { renderizar, screen, userEvent, waitFor } from "@/lib/teste/renderizar"
import { servidor } from "@/lib/teste/servidor-msw"

/**
 * O processo novo a partir do antigo (ADR-126 do back-end): o assistente da
 * abertura vem preenchido com os dados do antigo para revisar, com o valor
 * zerado, o número no órgão em branco e sem DFD, e um último passo escolhe os
 * pontos de atenção que o processo novo herda.
 */
const push = vi.fn()
const parametros = vi.hoisted(() => ({ atual: new URLSearchParams() }))
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
  useSearchParams: () => parametros.atual,
}))
const toast = vi.fn()
vi.mock("@/components/shared/providers", async (original) => ({
  ...(await original<typeof import("@/components/shared/providers")>()),
  useToast: () => toast,
}))

const ORGANIZACAO = sessaoServidor.organization.id
const DEPARTAMENTO_ID = "02753761-6201-45f7-a9d9-2a1abf6d4f3c"
const ANTIGO = "3f2b1a00-1111-4222-8333-000000000010"
const NOVO = "3f2b1a00-1111-4222-8333-000000000011"

const CANDIDATOS = [
  {
    key: "F:a-1",
    source: "Parecer jurídico nº 9/2026 · item 3",
    summary: "Refazer a pesquisa de preços",
    text: "Refazer a pesquisa de preços com três fontes.",
  },
  {
    key: "D:1:1",
    source: "Despacho de sugestão de arquivamento · versão 1 · item 6",
    summary: "Juntar o DFD assinado",
    text: "Juntar o DFD assinado",
  },
]

function proposta(extra: { candidates?: unknown[]; externalProtocolNumber?: string | null } = {}) {
  return {
    processId: ANTIGO,
    processNumber: "PROC-2026-000010",
    externalProtocolNumber: "externalProtocolNumber" in extra ? extra.externalProtocolNumber : "004321/2025",
    data: {
      objectDescription: "Aquisição de mobiliário escolar",
      demandObject: "Carteiras e mesas",
      modality: "ELECTRONIC_AUCTION",
      dispensationGround: null,
      dispensationForm: null,
      departmentId: DEPARTAMENTO_ID,
      departmentName: "Secretaria de Meio Ambiente",
      legalBasis: "Art. 28, I, Lei 14.133/21",
      urgency: true,
      documents: ["ETP", "TR", "EDITAL"],
      objectNature: "GOODS",
    },
    candidates: extra.candidates ?? CANDIDATOS,
  }
}

function comProposta(corpo: Record<string, unknown> = proposta(), status = 200) {
  servidor.use(
    http.get(`${urlDaApi}/procurement-processes/${ANTIGO}/restart/proposal`, () =>
      HttpResponse.json(corpo, { status }),
    ),
  )
}

function capturarAbertura(resposta: () => Response) {
  const capturado: { corpo: Record<string, unknown> | null } = { corpo: null }
  servidor.use(
    http.post(`${urlDaApi}/procurement-processes/${ANTIGO}/restart`, async ({ request }) => {
      capturado.corpo = (await request.json()) as Record<string, unknown>
      return resposta()
    }),
  )
  return capturado
}

const aberto = (pontos: number) => () =>
  HttpResponse.json({ processId: NOVO, processNumber: "PROC-2026-000011", inheritedPoints: pontos }, { status: 201 })

beforeEach(() => {
  push.mockReset()
  toast.mockReset()
  parametros.atual = new URLSearchParams({ id: ANTIGO })
  servidor.use(
    http.get(`${urlDaApi}/organizations/:id`, () => HttpResponse.json({ ...sessaoServidor.organization, version: 1 })),
    http.get(`${urlDaApi}/organizations/:id/departments`, () =>
      HttpResponse.json([
        {
          id: DEPARTAMENTO_ID,
          name: "Secretaria de Meio Ambiente",
          organizationId: ORGANIZACAO,
          acronym: null,
          active: true,
          version: 0,
        },
      ]),
    ),
  )
})

const continuar = () => screen.getByRole("button", { name: /Continuar/ })

/** Da modalidade até os pontos herdados, sem mudar nada. */
async function irAosPontos() {
  await userEvent.click(await screen.findByRole("button", { name: /Continuar/ }))
  await userEvent.click(continuar())
  await userEvent.click(continuar())
  await screen.findByRole("heading", { name: "Pontos de Atenção Herdados" })
}

describe("processo novo a partir do antigo: a chegada", () => {
  it("sem o processo antigo na rota, diz de onde abrir", () => {
    parametros.atual = new URLSearchParams()
    renderizar(<ProcessoNovo />)
    expect(screen.getByText("Abra o processo novo a partir da capa do processo antigo.")).toBeInTheDocument()
  })

  it("a recusa do servidor aparece com a mensagem dele, e o caminho de volta ao antigo", async () => {
    comProposta({ detail: "Já foi aberto um processo novo a partir deste." }, 400)
    renderizar(<ProcessoNovo />)
    expect(await screen.findByText("Já foi aberto um processo novo a partir deste.")).toBeInTheDocument()
    expect(screen.getByRole("link", { name: /Voltar ao Processo Antigo/ })).toHaveAttribute(
      "href",
      `/processos/detalhe?id=${ANTIGO}`,
    )
  })

  it("o banner diz de onde vem e o que não vem; a modalidade do antigo já vem escolhida", async () => {
    comProposta()
    renderizar(<ProcessoNovo />)
    const banner = await screen.findByText(/Os dados vêm do antigo para revisar/)
    expect(banner).toHaveTextContent(
      "Processo novo a partir do PROC-2026-000010 (nº 004321/2025 no órgão). Os dados vêm do antigo para revisar: o" +
        " valor estimado vem zerado, o número no órgão em branco, e os DFDs, cotações e documentos do antigo não vêm.",
    )
    expect(continuar()).toBeEnabled()
    expect(screen.getByText("Originado de").nextElementSibling).toHaveTextContent("PROC-2026-000010")
  })

  it("sem número no órgão no antigo, o banner não fala dele", async () => {
    comProposta(proposta({ externalProtocolNumber: null }))
    renderizar(<ProcessoNovo />)
    const banner = await screen.findByText(/Os dados vêm do antigo para revisar/)
    expect(banner).toHaveTextContent(/^Processo novo a partir do PROC-2026-000010\. Os dados/)
  })
})

describe("processo novo a partir do antigo: a identificação", () => {
  it("vem preenchida, com o valor zerado, o número em branco e sem DFD", async () => {
    comProposta()
    renderizar(<ProcessoNovo />)
    await userEvent.click(await screen.findByRole("button", { name: /Continuar/ }))

    expect(screen.getByPlaceholderText(/Modernização dos laboratórios/)).toHaveValue("Aquisição de mobiliário escolar")
    expect(screen.getByPlaceholderText(/Aquisição de 150 microcomputadores/)).toHaveValue("Carteiras e mesas")
    expect(screen.getByLabelText(/Número do Processo no Órgão/)).toHaveValue("")
    expect(screen.getByText("Opcional. O do processo novo no protocolo do órgão, nunca o do antigo.")).toBeInTheDocument()
    expect(screen.getByText("Vem zerado: a base econômica do processo novo é refeita.")).toBeInTheDocument()
    expect(screen.getByText(/Os DFDs do processo antigo não vêm/)).toBeInTheDocument()
    expect(screen.queryByPlaceholderText(/Clique para selecionar o DFD/)).not.toBeInTheDocument()
    expect(screen.getByText("Obrigatório: o processo novo abre sem DFD.")).toBeInTheDocument()
    expect(continuar()).toBeEnabled()
  })

  it("o número do antigo, com outra caixa ou espaço, não segue", async () => {
    comProposta(proposta({ externalProtocolNumber: "004321/2025-A" }))
    renderizar(<ProcessoNovo />)
    await userEvent.click(await screen.findByRole("button", { name: /Continuar/ }))
    const numero = screen.getByLabelText(/Número do Processo no Órgão/)

    await userEvent.type(numero, " 004321/2025-a ")
    await userEvent.tab()
    expect(
      screen.getByText("O processo novo precisa de outro número no órgão: 004321/2025-A é o do processo antigo."),
    ).toBeInTheDocument()
    expect(continuar()).toBeDisabled()

    await userEvent.clear(numero)
    await userEvent.type(numero, "004322/2026")
    expect(screen.queryByText(/precisa de outro número no órgão/)).not.toBeInTheDocument()
    expect(continuar()).toBeEnabled()
  })

  it("sem o objeto da demanda não segue: não há DFD que o supra", async () => {
    comProposta()
    renderizar(<ProcessoNovo />)
    await userEvent.click(await screen.findByRole("button", { name: /Continuar/ }))
    await userEvent.clear(screen.getByPlaceholderText(/Aquisição de 150 microcomputadores/))
    await userEvent.tab()

    expect(screen.getByText("Preencha o Objeto da Demanda para continuar.")).toBeInTheDocument()
    expect(continuar()).toBeDisabled()
  })
})

describe("processo novo a partir do antigo: os pontos herdados", () => {
  it("vêm todos marcados; desmarcar e marcar todos mudam a contagem e o resumo", async () => {
    comProposta()
    renderizar(<ProcessoNovo />)
    await irAosPontos()

    const primeiro = screen.getByRole("checkbox", { name: "Herdar: Refazer a pesquisa de preços" })
    const segundo = screen.getByRole("checkbox", { name: "Herdar: Juntar o DFD assinado" })
    expect(primeiro).toBeChecked()
    expect(segundo).toBeChecked()
    expect(screen.getByText("2 de 2 marcados")).toBeInTheDocument()
    expect(screen.getByText("Pontos herdados").nextElementSibling).toHaveTextContent("2 pontos de atenção herdados")
    // O texto aparece quando diz mais que o resumo; a origem sempre.
    expect(screen.getByText("Refazer a pesquisa de preços com três fontes.")).toBeInTheDocument()
    expect(screen.getByText("Despacho de sugestão de arquivamento · versão 1 · item 6")).toBeInTheDocument()
    expect(screen.getAllByText("Juntar o DFD assinado")).toHaveLength(1)

    await userEvent.click(screen.getByRole("button", { name: "Desmarcar Todos" }))
    expect(primeiro).not.toBeChecked()
    expect(segundo).not.toBeChecked()
    expect(screen.getByText("0 de 2 marcados")).toBeInTheDocument()
    expect(screen.getByText("Pontos herdados").nextElementSibling).toHaveTextContent("sem pontos de atenção herdados")

    await userEvent.click(screen.getByRole("button", { name: "Marcar Todos" }))
    expect(screen.getByText("2 de 2 marcados")).toBeInTheDocument()
    await userEvent.click(primeiro)
    expect(primeiro).not.toBeChecked()
    expect(screen.getByText("1 de 2 marcados")).toBeInTheDocument()
    expect(screen.getByText("Pontos herdados").nextElementSibling).toHaveTextContent("1 ponto de atenção herdado")
  })

  it("sem candidatos, diz que o processo novo abre sem pontos herdados, e abre", async () => {
    comProposta(proposta({ candidates: [] }))
    const capturado = capturarAbertura(aberto(0))
    renderizar(<ProcessoNovo />)
    await irAosPontos()

    expect(screen.getByText(/o processo novo abre sem pontos herdados/)).toBeInTheDocument()
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Abrir Processo Novo →" }))

    await waitFor(() => expect(push).toHaveBeenCalledWith(`/processos/detalhe?id=${NOVO}`))
    expect(capturado.corpo?.points).toEqual([])
    expect(toast).toHaveBeenCalledWith("Processo novo PROC-2026-000011 aberto, sem pontos de atenção herdados.")
  })
})

describe("processo novo a partir do antigo: a abertura", () => {
  it("leva os dados revisados, o valor zerado e os pontos na ordem da proposta, e vai à capa do novo", async () => {
    comProposta()
    const capturado = capturarAbertura(aberto(2))
    renderizar(<ProcessoNovo />)
    await userEvent.click(await screen.findByRole("button", { name: /Continuar/ }))
    await userEvent.type(screen.getByLabelText(/Número do Processo no Órgão/), " 004322/2026 ")
    await userEvent.click(continuar())
    await userEvent.click(continuar())
    await screen.findByRole("heading", { name: "Pontos de Atenção Herdados" })
    // Desmarcar e marcar de novo põe o ponto no fim da lista local; vai na ordem da proposta mesmo assim.
    await userEvent.click(screen.getByRole("checkbox", { name: "Herdar: Refazer a pesquisa de preços" }))
    await userEvent.click(screen.getByRole("checkbox", { name: "Herdar: Refazer a pesquisa de preços" }))
    await userEvent.click(screen.getByRole("button", { name: "Abrir Processo Novo →" }))

    await waitFor(() => expect(push).toHaveBeenCalledWith(`/processos/detalhe?id=${NOVO}`))
    expect(capturado.corpo).toEqual({
      objectDescription: "Aquisição de mobiliário escolar",
      demandObject: "Carteiras e mesas",
      modality: "ELECTRONIC_AUCTION",
      dispensationGround: null,
      dispensationForm: null,
      objectNature: "GOODS",
      departmentId: DEPARTAMENTO_ID,
      estimatedValue: 0,
      legalBasis: "Art. 28, I, Lei 14.133/21",
      externalProtocolNumber: "004322/2026",
      urgency: true,
      documents: ["ETP", "TR", "EDITAL"],
      points: ["F:a-1", "D:1:1"],
    })
    expect(toast).toHaveBeenCalledWith("Processo novo PROC-2026-000011 aberto, 2 pontos de atenção herdados.")
  })

  it("enquanto o servidor responde, o botão diz que está abrindo; a recusa fica na tela", async () => {
    let liberar: () => void = () => {}
    const resposta = new Promise<void>((resolver) => {
      liberar = resolver
    })
    comProposta()
    servidor.use(
      http.post(`${urlDaApi}/procurement-processes/${ANTIGO}/restart`, async () => {
        await resposta
        return HttpResponse.json({ detail: "Já foi aberto um processo novo a partir deste." }, { status: 400 })
      }),
    )
    renderizar(<ProcessoNovo />)
    await irAosPontos()
    await userEvent.click(screen.getByRole("button", { name: "Abrir Processo Novo →" }))

    expect(await screen.findByRole("button", { name: "Abrindo processo novo..." })).toBeDisabled()
    liberar()
    await waitFor(() => expect(screen.getByRole("button", { name: "Abrir Processo Novo →" })).toBeEnabled())
    expect(push).not.toHaveBeenCalled()
    expect(toast).toHaveBeenCalledWith("Já foi aberto um processo novo a partir deste.")
  })
})
