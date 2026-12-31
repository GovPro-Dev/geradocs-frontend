import { HttpResponse, http } from "msw"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { RevisaoDoDocumento } from "@/components/documentos/revisao-do-etp"
import { processoApi } from "@/lib/teste/fixtures-api"
import { urlDaApi } from "@/lib/teste/handlers"
import { renderizar, screen, userEvent, waitFor, within } from "@/lib/teste/renderizar"
import { servidor } from "@/lib/teste/servidor-msw"
import type { SecaoDocumento } from "@/lib/types"

const toast = vi.hoisted(() => vi.fn())
vi.mock("@/components/shared/providers", () => ({ useToast: () => toast }))

const secao = (id: string, titulo: string, conteudo = "Texto."): SecaoDocumento => ({
  id, titulo, status: "Completo", obrigatoria: true, conteudo, origem: "catalogo",
})
const SECOES = [secao("5", "Levantamento de Mercado"), secao("7", "Descrição da Solução"), secao("9", "Resultados")]
const ponto = {
  id: "p1", sectionCode: "7", quote: "A aquisição dos veículos", problem: "A escolha foi locar.", reason: "Muda o preço.",
  severity: "CRITICAL", correction: "Decida entre locar e comprar.", affectedSections: ["5", "20"], status: "OPEN",
  dismissal: null,
}
const revisada = {
  reviewedAt: "2026-12-30T15:00:00Z",
  points: [ponto],
  sections: [
    { sectionCode: "5", title: "Levantamento de Mercado", verified: "Três alternativas comparadas.", changed: false },
    { sectionCode: "9", title: "Resultados", verified: null, changed: false },
  ],
}
const vazia = { reviewedAt: null, points: [], sections: [] }
const rota = `${urlDaApi}/procurement-processes/:id/etp-review`
let pedidos: { metodo: string; corpo?: unknown }[] = []

function comServidor(inicial: object, { depois = revisada as object, falha = false, encerrado = false, ia = true } = {}) {
  const responder = (metodo: string) => async ({ request }: { request: Request }) => {
    pedidos.push({ metodo, corpo: metodo === "PUT" ? await request.json() : undefined })
    return falha ? HttpResponse.json({ detail: "Recusado." }, { status: 400 }) : HttpResponse.json(depois)
  }
  servidor.use(
    http.get(`${urlDaApi}/ai/status`, () => HttpResponse.json({ available: ia })),
    http.get(`${urlDaApi}/procurement-processes/:id`, () =>
      HttpResponse.json({ ...processoApi, ...(encerrado ? { closedAt: "2026-12-20T12:00:00Z" } : {}) }),
    ),
    http.get(rota, () => HttpResponse.json(inicial)),
    http.post(rota, responder("POST")),
    http.put(`${rota}/points/:ponto/dismissal`, responder("PUT")),
    http.delete(`${rota}/points/:ponto/dismissal`, responder("DELETE")),
  )
}
const abrir = vi.fn()
const mostrar = (secoes = SECOES) =>
  renderizar(<RevisaoDoDocumento processoId={processoApi.id} tipo="ETP" secoes={secoes} onAbrirSecao={abrir} />)

beforeEach(() => {
  pedidos = []
  toast.mockClear()
  abrir.mockClear()
})

describe("revisão do ETP inteiro (decisão 205)", () => {
  it("revisa numa chamada só e mostra o apontamento e o que foi verificado", async () => {
    comServidor(vazia)
    mostrar()
    const botao = await screen.findByRole("button", { name: "Revisar com IA" })
    await waitFor(() => expect(botao).toBeEnabled())
    await userEvent.click(botao)

    const item = await screen.findByRole("article", { name: "Descrição da Solução" })
    expect(within(item).getByText("Crítico")).toBeInTheDocument()
    expect(item).toHaveTextContent("Decida entre locar e comprar.")
    expect(item).toHaveTextContent("Também envolve: Levantamento de Mercado, Seção 20.")
    expect(screen.getByRole("status")).toHaveTextContent("1 apontamento em aberto")
    expect(screen.getByText(/Três alternativas comparadas/)).toBeInTheDocument()
    expect(screen.getByText(/a IA não disse o que verificou/)).toBeInTheDocument()
    expect(pedidos).toHaveLength(1)
    await userEvent.click(within(item).getByRole("button", { name: "Abrir Seção" }))
    expect(abrir).toHaveBeenCalledWith("7")
  })

  it("afasta com o motivo e reabre", async () => {
    comServidor(revisada, {
      depois: { ...revisada, points: [{ ...ponto, status: "DISMISSED", dismissal: "É outro lote." }] },
    })
    mostrar()
    await userEvent.click(await screen.findByRole("button", { name: "Não Se Aplica" }))
    const confirmar = screen.getByRole("button", { name: "Afastar Apontamento" })
    expect(confirmar).toBeDisabled()
    expect(confirmar).toHaveAccessibleDescription(/Escreva o motivo/)
    await userEvent.type(screen.getByLabelText("Por que não se aplica"), " É outro lote. ")
    await userEvent.click(confirmar)

    expect(await screen.findByText("Afastado")).toBeInTheDocument()
    expect(screen.getByText("Motivo do afastamento: É outro lote.")).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Reabrir Apontamento" }))
    await waitFor(() =>
      expect(pedidos).toEqual([{ metodo: "PUT", corpo: { justification: "É outro lote." } }, { metodo: "DELETE" }]),
    )
  })

  it("o texto alterado pede nova revisão", async () => {
    comServidor({
      ...revisada,
      points: [{ ...ponto, status: "TEXT_CHANGED", correction: null, reason: "", affectedSections: [] }],
      sections: [{ ...revisada.sections[0], changed: true }],
    })
    mostrar()
    expect(await screen.findByText("Texto Alterado")).toBeInTheDocument()
    expect(screen.getByText(/Revise de novo antes de concluir/)).toBeInTheDocument()
    expect(screen.getByText(/o texto mudou depois da revisão/)).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Não Se Aplica" })).not.toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Revisar de Novo" })).toBeInTheDocument()
  })

  it("a recusa do servidor vira aviso, e cancelar fecha o motivo", async () => {
    comServidor(revisada, { falha: true })
    mostrar()
    await userEvent.click(await screen.findByRole("button", { name: "Não Se Aplica" }))
    await userEvent.type(screen.getByLabelText("Por que não se aplica"), "Motivo")
    await userEvent.click(screen.getByRole("button", { name: "Afastar Apontamento" }))
    await waitFor(() => expect(toast).toHaveBeenCalledWith("Recusado."))
    await userEvent.click(screen.getByRole("button", { name: "Cancelar" }))
    expect(screen.queryByLabelText("Por que não se aplica")).not.toBeInTheDocument()

    toast.mockClear()
    await userEvent.click(screen.getByRole("button", { name: "Revisar de Novo" }))
    await waitFor(() => expect(toast).toHaveBeenCalledWith("Recusado."))
  })

  it("diz por que o botão não revisa", async () => {
    comServidor(vazia, { ia: false })
    const { unmount } = mostrar()
    const botao = await screen.findByRole("button", { name: "Revisar com IA" })
    await waitFor(() => expect(botao).toHaveAccessibleDescription("Nenhum modelo de IA configurado nesta instalação."))
    unmount()

    comServidor(vazia)
    const semTexto = mostrar([secao("1", "Necessidade", "")])
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Revisar com IA" })).toHaveAccessibleDescription("Nenhuma seção escrita."),
    )
    semTexto.unmount()

    comServidor(revisada, { encerrado: true })
    mostrar()
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /Revisar/ })).toHaveAccessibleDescription("O processo está encerrado."),
    )
    expect(await screen.findByRole("button", { name: "Abrir Seção" })).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Não Se Aplica" })).not.toBeInTheDocument()
  })

  it("a falha ao carregar é dita", async () => {
    comServidor(vazia)
    servidor.use(http.get(rota, () => HttpResponse.json({ detail: "x" }, { status: 500 })))
    mostrar()
    expect(await screen.findByRole("alert", {}, { timeout: 5000 })).toHaveTextContent("Não foi possível carregar")
  })

  it("nos outros documentos usa o endereço do documento e o nome dele (decisão 213)", async () => {
    const doDocumento = `${urlDaApi}/procurement-processes/:id/documents/:documento/review`
    const chamados: string[] = []
    servidor.use(
      http.get(`${urlDaApi}/ai/status`, () => HttpResponse.json({ available: true })),
      http.get(`${urlDaApi}/procurement-processes/:id`, () => HttpResponse.json(processoApi)),
      http.get(doDocumento, () => HttpResponse.json(vazia)),
      http.post(doDocumento, ({ params }) => {
        chamados.push(String(params.documento))
        return HttpResponse.json(revisada)
      }),
    )
    renderizar(<RevisaoDoDocumento processoId={processoApi.id} tipo="Edital" secoes={SECOES} onAbrirSecao={abrir} />)
    expect(screen.getByRole("heading", { name: "Revisão do Edital com IA" })).toBeInTheDocument()
    const botao = await screen.findByRole("button", { name: "Revisar com IA" })
    await waitFor(() => expect(botao).toBeEnabled())
    await userEvent.click(botao)
    expect(await screen.findByRole("article", { name: "Descrição da Solução" })).toBeInTheDocument()
    expect(chamados).toEqual(["EDITAL"])
  })
})
