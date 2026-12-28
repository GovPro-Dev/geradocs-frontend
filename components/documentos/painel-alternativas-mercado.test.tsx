import { HttpResponse, http } from "msw"
import { describe, expect, it, beforeEach, vi } from "vitest"

import { PainelAlternativasMercado } from "@/components/documentos/painel-alternativas-mercado"
import { urlDaApi } from "@/lib/teste/handlers"
import { cleanup, renderizar, screen, userEvent, waitFor } from "@/lib/teste/renderizar"
import { servidor } from "@/lib/teste/servidor-msw"

const toast = vi.hoisted(() => vi.fn())
vi.mock("@/components/shared/providers", () => ({ useToast: () => toast }))

type AlternativaDaApi = {
  id: string
  name: string
  description: string
  advantages?: string | null
  disadvantages?: string | null
  sourceReference?: string | null
  selected: boolean
}

describe("PainelAlternativasMercado", () => {
  beforeEach(() => toast.mockReset())

  it("explica a lacuna quando ainda não existe pesquisa", async () => {
    servidor.use(http.get(`${urlDaApi}/procurement-processes/:id/market-alternatives`, () => HttpResponse.json([])))
    renderizar(<PainelAlternativasMercado processoId="processo" />)
    expect(await screen.findByText(/Nenhuma alternativa cadastrada/)).toBeInTheDocument()
  })

  it("registra alternativa real e apresenta a solução escolhida", async () => {
    let values: AlternativaDaApi[] = []
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/market-alternatives`, () => HttpResponse.json(values)),
      http.post(`${urlDaApi}/procurement-processes/:id/market-alternatives`, async ({ request }) => {
        const body = (await request.json()) as Omit<AlternativaDaApi, "id">
        values = [{ id: "alt-1", ...body }]
        return HttpResponse.json(values[0], { status: 201 })
      }),
    )
    renderizar(<PainelAlternativasMercado processoId="processo" />)
    await userEvent.click(await screen.findByRole("button", { name: "Adicionar Alternativa" }))
    await userEvent.type(screen.getByRole("textbox", { name: /Nome da alternativa/ }), "Compra")
    await userEvent.type(screen.getByRole("textbox", { name: /Descrição da solução/ }), "Aquisição definitiva")
    await userEvent.click(screen.getByText("Solução escolhida pela Administração"))
    await userEvent.click(screen.getByRole("button", { name: "Registrar Alternativa" }))
    await waitFor(() => expect(screen.getByText(/Compra · Solução Escolhida/)).toBeInTheDocument())
    expect(window.sessionStorage.getItem("geradocs:rascunho:alternativas:processo")).toBeNull()
  })

  it("a alternativa digitada volta aberta depois de atualizar; descartar a apaga (decisão 150)", async () => {
    servidor.use(http.get(`${urlDaApi}/procurement-processes/:id/market-alternatives`, () => HttpResponse.json([])))
    renderizar(<PainelAlternativasMercado processoId="processo" />)
    await userEvent.click(await screen.findByRole("button", { name: "Adicionar Alternativa" }))
    await userEvent.type(screen.getByRole("textbox", { name: /Nome da alternativa/ }), "Locação")
    cleanup()

    renderizar(<PainelAlternativasMercado processoId="processo" />)
    await waitFor(() => expect(screen.getByRole("textbox", { name: /Nome da alternativa/ })).toHaveValue("Locação"))
    await userEvent.click(screen.getByRole("button", { name: "Descartar o recuperado" }))
    expect(screen.getByRole("textbox", { name: /Nome da alternativa/ })).toHaveValue("")
    expect(window.sessionStorage.getItem("geradocs:rascunho:alternativas:processo")).toBeNull()
  })

  it("marca como escolhida uma alternativa já cadastrada, sem mudar o resto dela (decisão 189)", async () => {
    const base = { description: "Descrição", advantages: "Rápida", disadvantages: null, sourceReference: null }
    let values: AlternativaDaApi[] = [
      { id: "alt-1", name: "Compra", ...base, selected: true },
      { id: "alt-2", name: "Locação", ...base, selected: false },
    ]
    let corpo: unknown
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/market-alternatives`, () => HttpResponse.json(values)),
      http.put(`${urlDaApi}/procurement-processes/:id/market-alternatives/alt-2`, async ({ request }) => {
        corpo = await request.json()
        values = values.map((item) => ({ ...item, selected: item.id === "alt-2" }))
        return HttpResponse.json(values[1])
      }),
    )
    renderizar(<PainelAlternativasMercado processoId="processo" />)
    await userEvent.click(await screen.findByRole("button", { name: "Escolher Esta Solução Locação" }))
    expect(await screen.findByText(/Locação · Solução Escolhida/)).toBeInTheDocument()
    expect(toast).toHaveBeenCalledWith("Locação é a solução escolhida.")
    expect(corpo).toMatchObject({ name: "Locação", description: "Descrição", advantages: "Rápida", selected: true })
  })

  it("diz por que a escolha não foi registrada", async () => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/market-alternatives`, () =>
        HttpResponse.json([{ id: "alt-1", name: "Compra", description: "Descrição", selected: false }]),
      ),
      http.put(`${urlDaApi}/procurement-processes/:id/market-alternatives/alt-1`, () =>
        HttpResponse.json({ detail: "O processo está encerrado." }, { status: 400 }),
      ),
    )
    renderizar(<PainelAlternativasMercado processoId="processo" />)
    await userEvent.click(await screen.findByRole("button", { name: /Escolher Esta Solução/ }))
    await waitFor(() => expect(toast).toHaveBeenCalledWith("O processo está encerrado."))
  })
})
