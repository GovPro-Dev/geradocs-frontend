import { HttpResponse, http } from "msw"
import { beforeEach, describe, expect, it, vi } from "vitest"

import ConferirDivisao from "@/app/(app)/processos/conferir-divisao/page"
import { documentoApi, processoApi } from "@/lib/teste/fixtures-api"
import { urlDaApi } from "@/lib/teste/handlers"
import { renderizar, screen, userEvent, waitFor } from "@/lib/teste/renderizar"
import { servidor } from "@/lib/teste/servidor-msw"

/**
 * A tela da conferência (ADR-129 do back-end): acha a revisão vigente, pede a
 * minuta quando há mais de uma, divide e, confirmada, segue para o editor ou
 * para o próximo documento da incorporação.
 */
const push = vi.fn()
const naoEncontrada = vi.fn(() => {
  throw new Error("NEXT_NOT_FOUND")
})
let consulta = new URLSearchParams()
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
  useSearchParams: () => consulta,
  notFound: () => naoEncontrada(),
}))
const toast = vi.fn()
vi.mock("@/components/shared/providers", async (original) => ({
  ...(await original<typeof import("@/components/shared/providers")>()),
  useToast: () => toast,
}))

const PROCESSO = "3f2b1a00-1111-4222-8333-444455556666"
const BASE = `${urlDaApi}/procurement-processes/${PROCESSO}`

function versao(tipo: string, extra: Record<string, unknown> = {}) {
  return {
    documentType: tipo,
    revision: 2,
    current: true,
    fileName: `${tipo}.docx`,
    mediaType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    byteSize: 2048,
    sha256: "0".repeat(64),
    textAvailable: true,
    attachedBy: "Ana Souza",
    attachedAt: "2026-12-13T01:30:00Z",
    ...extra,
  }
}

const PROPOSTA = {
  documentType: "ETP",
  revision: 2,
  structureTitle: "Estudo Técnico Preliminar",
  text: "1. DESCRIÇÃO DA NECESSIDADE\nA merenda acabou.",
  sections: [],
  segments: [{ kind: "SECTION", start: 0, end: 45, block: 1, heading: "1. DESCRIÇÃO DA NECESSIDADE", sectionCode: "1" }],
  documentSections: [{ code: "1", title: "Descrição da Necessidade", anchor: true, written: false }],
  warnings: [] as unknown[],
}

function abrir(parametros: Record<string, string>) {
  consulta = new URLSearchParams(parametros)
  renderizar(<ConferirDivisao />)
}

function comVersoes(lista: unknown[]) {
  servidor.use(http.get(`${BASE}/external-documents`, () => HttpResponse.json(lista)))
}

function comProposta(tipo: string, resposta: () => Response = () => HttpResponse.json(PROPOSTA)) {
  const pedidos: string[] = []
  servidor.use(
    http.post(`${BASE}/documents/${tipo}/external-versions/2/segmentation`, ({ request }) => {
      pedidos.push(request.url)
      return resposta()
    }),
  )
  return pedidos
}

function comConfirmacao(tipo: string) {
  servidor.use(
    http.put(`${BASE}/documents/${tipo}/external-versions/2/segmentation`, () =>
      HttpResponse.json({ ...documentoApi, documentType: tipo }),
    ),
  )
}

beforeEach(() => {
  push.mockReset()
  toast.mockReset()
  naoEncontrada.mockClear()
})

describe("conferir a divisão", () => {
  it("divide a revisão vigente e, confirmada fora do assistente, abre o editor", async () => {
    comVersoes([versao("ETP", { current: false, revision: 1 }), versao("ETP"), versao("TR")])
    comProposta("ETP")
    comConfirmacao("ETP")
    abrir({ id: PROCESSO, tipo: "etp" })

    expect(await screen.findByRole("heading", { name: "Conferir Divisão do ETP" })).toBeInTheDocument()
    expect(await screen.findByText(/Versão 0 · revisão 2 · ETP\.docx · 2,0 KB/)).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Baixar ETP.docx, revisão 2" })).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Voltar ao Processo" })).toHaveAttribute(
      "href",
      `/processos/detalhe?id=${PROCESSO}`,
    )
    // Fora do assistente não há fila para seguir.
    expect(screen.queryByRole("button", { name: /Conferir Depois/ })).not.toBeInTheDocument()

    await userEvent.click(await screen.findByRole("button", { name: "Confirmar Divisão" }))

    await waitFor(() => expect(push).toHaveBeenCalledWith(`/processos/documento?id=${PROCESSO}&tipo=etp`))
    expect(toast).toHaveBeenCalledWith("Divisão conferida. O texto do ETP está no rascunho.")
  })

  it("no assistente, segue para o próximo da fila, confirmando ou deixando para depois", async () => {
    comVersoes([versao("COTACAO"), versao("ETP")])
    comProposta("COTACAO", () => HttpResponse.json({ ...PROPOSTA, documentType: "COTACAO" }))
    comConfirmacao("COTACAO")
    abrir({ id: PROCESSO, tipo: "cotacao", fila: "etp" })

    expect(await screen.findByRole("heading", { name: "Conferir Divisão da Cotação" })).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Conferir Depois e Seguir para o ETP" }))
    expect(push).toHaveBeenLastCalledWith(`/processos/conferir-divisao?id=${PROCESSO}&tipo=etp&fila=`)

    await userEvent.click(await screen.findByRole("button", { name: "Confirmar Divisão" }))
    await waitFor(() => expect(toast).toHaveBeenCalledWith("Divisão conferida. O texto da Cotação está no rascunho."))
    expect(push).toHaveBeenLastCalledWith(`/processos/conferir-divisao?id=${PROCESSO}&tipo=etp&fila=`)
  })

  it("os avisos do texto da versão 0 aparecem acima da divisão e não travam a confirmação", async () => {
    comVersoes([versao("ETP")])
    comProposta("ETP", () =>
      HttpResponse.json({
        ...PROPOSTA,
        warnings: [
          {
            key: "v0:UNFILLED_MARKER:1",
            kind: "UNFILLED_MARKER",
            kindLabel: "Marcador não preenchido",
            pending: true,
            start: 0,
            end: 5,
            subject: "[XX]",
            sentence: "A merenda de [XX] acabou.",
          },
        ],
      }),
    )
    comConfirmacao("ETP")
    let ciente = ""
    servidor.use(
      http.post(`${BASE}/documents/ETP/warnings/:chave/acknowledge`, ({ params }) => {
        ciente = String(params.chave)
        return new HttpResponse(null, { status: 204 })
      }),
    )
    abrir({ id: PROCESSO, tipo: "etp" })

    expect(await screen.findByRole("heading", { name: "Avisos do Texto (1)" })).toBeInTheDocument()
    expect(screen.getByText(/A merenda de \[XX\] acabou\./)).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Ciente" }))
    await waitFor(() => expect(screen.queryByRole("heading", { name: /Avisos do Texto/ })).not.toBeInTheDocument())
    expect(ciente).toBe("v0:UNFILLED_MARKER:1")

    await userEvent.click(screen.getByRole("button", { name: "Confirmar Divisão" }))
    await waitFor(() => expect(push).toHaveBeenCalledWith(`/processos/documento?id=${PROCESSO}&tipo=etp`))
  })

  it("no último da fila, deixar para depois leva ao processo; slug desconhecido na fila é ignorado", async () => {
    comVersoes([versao("ETP")])
    comProposta("ETP")
    abrir({ id: PROCESSO, tipo: "etp", fila: "inexistente" })

    await userEvent.click(await screen.findByRole("button", { name: "Conferir Depois" }))
    expect(push).toHaveBeenCalledWith(`/processos/detalhe?id=${PROCESSO}`)
  })

  it("com mais de uma minuta, divide na escolhida", async () => {
    comVersoes([versao("TR")])
    servidor.use(
      http.get(`${BASE}/documents/TR`, () =>
        HttpResponse.json({
          ...documentoApi,
          documentType: "TR",
          modelChoiceRequired: true,
          availableModels: [
            { code: "AGU-TR-COMPRAS", version: "2026-05", title: "TR de Compras", description: "Bens", publishedIn: "2026-05", sectionCount: 10, current: true, source: "AGU" },
            { code: "AGU-TR-SERVICOS", version: "2026-05", title: "TR de Serviços", description: "Serviços", publishedIn: "2026-05", sectionCount: 12, current: true, source: "AGU" },
          ],
        }),
      ),
    )
    const pedidos = comProposta("TR", () => HttpResponse.json({ ...PROPOSTA, documentType: "TR", modelCode: "AGU-TR-SERVICOS" }))
    abrir({ id: PROCESSO, tipo: "tr" })

    expect(await screen.findByText(/O TR tem mais de uma minuta/)).toBeInTheDocument()
    const dividir = screen.getByRole("button", { name: "Dividir Nesta Minuta" })
    expect(dividir).toBeDisabled()
    expect(dividir).toHaveAccessibleDescription("Escolha uma das minutas.")
    expect(pedidos).toEqual([])

    await userEvent.click(screen.getByText("TR de Serviços"))
    expect(dividir).toBeEnabled()
    await userEvent.click(dividir)

    expect(await screen.findByRole("button", { name: "Confirmar Divisão" })).toBeInTheDocument()
    expect(new URL(pedidos[0]!).searchParams.get("modelCode")).toBe("AGU-TR-SERVICOS")
  })

  it("o arquivo sem texto não se divide", async () => {
    comVersoes([versao("ETP", { textAvailable: false })])
    const pedidos = comProposta("ETP")
    abrir({ id: PROCESSO, tipo: "etp" })

    expect(await screen.findByText(/Arquivo sem texto para ler\./)).toHaveTextContent("e o ETP se escreve no editor")
    expect(pedidos).toEqual([])
  })

  it("sem documento feito fora daquele tipo, diz que não há o que dividir", async () => {
    comVersoes([versao("ETP", { current: false })])
    abrir({ id: PROCESSO, tipo: "etp" })
    expect(await screen.findByText("Este processo não tem ETP feito fora para dividir.")).toBeInTheDocument()
  })

  it("concorda o gênero quando falta a Cotação", async () => {
    comVersoes([])
    abrir({ id: PROCESSO, tipo: "cotacao" })
    expect(await screen.findByText("Este processo não tem Cotação feita fora para dividir.")).toBeInTheDocument()
  })

  it("a falha da lista, do documento ou da proposta aparece com nova tentativa", async () => {
    servidor.use(
      http.get(`${BASE}/external-documents`, () =>
        HttpResponse.json({ status: 500, detail: "Falhou a lista." }, { status: 500 }),
      ),
    )
    abrir({ id: PROCESSO, tipo: "etp" })
    expect(await screen.findByText("Falhou a lista.")).toBeInTheDocument()
  })

  it("a falha do documento aparece", async () => {
    comVersoes([versao("ETP")])
    servidor.use(
      http.get(`${BASE}/documents/ETP`, () =>
        HttpResponse.json({ status: 403, detail: "Sem acesso ao documento." }, { status: 403 }),
      ),
    )
    abrir({ id: PROCESSO, tipo: "etp" })
    expect(await screen.findByText("Sem acesso ao documento.")).toBeInTheDocument()
  })

  it("a recusa da proposta aparece", async () => {
    comVersoes([versao("ETP")])
    comProposta("ETP", () =>
      HttpResponse.json({ status: 409, detail: "A revisão 2 não é mais a vigente." }, { status: 409 }),
    )
    abrir({ id: PROCESSO, tipo: "etp" })
    expect(await screen.findByText("A revisão 2 não é mais a vigente.")).toBeInTheDocument()
  })

  it("tipo desconhecido é página não encontrada", () => {
    consulta = new URLSearchParams({ id: PROCESSO, tipo: "nada" })
    expect(() => renderizar(<ConferirDivisao />)).toThrow()
    expect(naoEncontrada).toHaveBeenCalled()
  })
})

describe("o processo encerrado (decisão 183)", () => {
  it("no lugar do que grava, fica o aviso com o caminho para reabrir", async () => {
    servidor.use(
      http.get(BASE, () =>
        HttpResponse.json({ ...processoApi, id: PROCESSO, status: "CLOSED", closedAt: "2026-12-20T12:00:00Z" }),
      ),
      http.get(`${BASE}/documents/ETP`, () => HttpResponse.json(documentoApi)),
    )
    consulta = new URLSearchParams({ id: PROCESSO, tipo: "etp" })
    renderizar(<ConferirDivisao />)
    expect(await screen.findByRole("link", { name: "Abrir o Processo" })).toHaveAttribute(
      "href",
      expect.stringContaining("#reabrir-processo"),
    )
    expect(screen.queryByRole("button")).not.toBeInTheDocument()
  })
})
