import { HttpResponse, http } from "msw"
import { describe, expect, it, vi } from "vitest"

import { DadosDoOrgao } from "@/components/documentos/dados-do-orgao"
import { urlDaApi } from "@/lib/teste/handlers"
import { renderizar, screen, userEvent, waitFor } from "@/lib/teste/renderizar"
import { servidor } from "@/lib/teste/servidor-msw"

const viagens = {
  dado: "Viagens por dia",
  porQue: "define a quantidade",
  quemInforma: "setor de transporte",
  ondeAchar: "controle de saídas",
}
const garagem = { dado: "Vagas na garagem", porQue: "", quemInforma: "", ondeAchar: "" }

describe("dados que só o órgão tem (decisão 202)", () => {
  it("diz o motivo e onde achar, e leva à IA só o que foi respondido", async () => {
    servidor.use(http.get(`${urlDaApi}/ai/status`, () => HttpResponse.json({ available: true })))
    const usar = vi.fn()
    renderizar(<DadosDoOrgao dados={[viagens, garagem]} orientacao="Seja breve." gerando={false} onResolver={vi.fn()} onUsarRespostas={usar} />)

    expect(screen.getByRole("heading", { name: "2 Dados que Só o Órgão Tem" })).toBeVisible()
    expect(screen.getByText("Quem informa: setor de transporte. Onde achar: controle de saídas.")).toBeVisible()
    expect(screen.queryByRole("button", { name: "Gerar com as Respostas" })).not.toBeInTheDocument()

    await userEvent.type(screen.getByLabelText(/Viagens por dia/), "12")
    const gerar = screen.getByRole("button", { name: "Gerar com as Respostas" })
    await waitFor(() => expect(gerar).toBeEnabled())
    await userEvent.click(gerar)
    expect(usar).toHaveBeenCalledWith("Seja breve.\nViagens por dia: 12.")
  })

  it("dá por resolvido um dado de cada vez, e sem dado some", async () => {
    const resolver = vi.fn()
    renderizar(<DadosDoOrgao dados={[garagem]} orientacao="Seja breve." gerando onResolver={resolver} onUsarRespostas={vi.fn()} />)
    await userEvent.click(screen.getByRole("button", { name: /Já Está Resolvido\s*: Vagas na garagem/ }))
    expect(resolver).toHaveBeenCalledWith("Vagas na garagem")

    const { container } = renderizar(
      <DadosDoOrgao dados={[]} orientacao="Seja breve." gerando={false} onResolver={vi.fn()} onUsarRespostas={vi.fn()} />,
    )
    expect(container).toBeEmptyDOMElement()
  })

  it("sem IA na instalação, explica por que não gera", async () => {
    servidor.use(http.get(`${urlDaApi}/ai/status`, () => HttpResponse.json({ available: false })))
    renderizar(
      <DadosDoOrgao dados={[garagem]} orientacao="" gerando={false} onResolver={vi.fn()} onUsarRespostas={vi.fn()} />,
    )
    await userEvent.type(screen.getByLabelText(/Vagas na garagem/), "4")
    expect(await screen.findByText(/Nenhum modelo de IA configurado/)).toBeVisible()
    expect(screen.getByRole("button", { name: "Gerar com as Respostas" })).toBeDisabled()
  })
})
