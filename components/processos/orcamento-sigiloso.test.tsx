import { HttpResponse, http } from "msw"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { OrcamentoSigilosoDoProcesso } from "@/components/processos/orcamento-sigiloso"
import { urlDaApi } from "@/lib/teste/handlers"
import { cleanup, renderizar, screen, userEvent, waitFor } from "@/lib/teste/renderizar"
import { servidor } from "@/lib/teste/servidor-msw"
import { comOrcamentoSigiloso } from "@/lib/teste/valor-da-contratacao"

/** O orçamento sigiloso na capa do processo (Art. 24, Lei 14.133/21; §175). */
const PROCESSO = "3f2b1a00-1111-4222-8333-444455556666"
const toast = vi.fn()
vi.mock("@/components/shared/providers", async (original) => ({
  ...(await original<typeof import("@/components/shared/providers")>()),
  useToast: () => toast,
}))

const campo = (somenteLeitura = false) => (
  <OrcamentoSigilosoDoProcesso processoId={PROCESSO} somenteLeitura={somenteLeitura} />
)

beforeEach(() => {
  window.sessionStorage.clear()
  toast.mockClear()
})

describe("orçamento sigiloso do processo", () => {
  it("nasce público, só grava com justificativa e volta a ser público", async () => {
    const gravacoes = comOrcamentoSigiloso(null)
    renderizar(campo())
    expect(await screen.findByText("Orçamento público.")).toBeInTheDocument()

    await userEvent.click(screen.getByRole("button", { name: "Tornar Sigiloso" }))
    const gravar = screen.getByRole("button", { name: "Gravar Sigilo" })
    expect(gravar).toBeDisabled()
    expect(gravar).toHaveAccessibleDescription(/Escreva a justificativa.*maior desconto/)
    await userEvent.type(screen.getByLabelText(/Justificativa do Sigilo/), "  Mercado concentrado.  ")
    expect(gravar).toHaveAccessibleDescription(/fica nos autos e não sai no documento/)
    await userEvent.click(gravar)

    expect(await screen.findByText(/o TR, o edital e o aviso saem sem o valor/)).toBeInTheDocument()
    expect(screen.getByText("Mercado concentrado.")).toBeInTheDocument()
    expect(screen.getByText(/Servidora de Compras · 23\/12\/2026/)).toBeInTheDocument()

    await userEvent.click(screen.getByRole("button", { name: "Tornar Público" }))
    expect(await screen.findByText("Orçamento público.")).toBeInTheDocument()
    expect(gravacoes).toEqual(["Mercado concentrado.", null])
  })

  it("corrige a justificativa a partir da gravada, recusa a longa demais e deixa cancelar", async () => {
    const gravacoes = comOrcamentoSigiloso("Mercado concentrado.")
    renderizar(campo())
    await userEvent.click(await screen.findByRole("button", { name: "Corrigir Justificativa" }))
    const texto = screen.getByLabelText(/Justificativa do Sigilo/)
    expect(texto).toHaveValue("Mercado concentrado.")
    await userEvent.clear(texto)
    await userEvent.click(texto)
    await userEvent.paste("x".repeat(1001))
    expect(screen.getByRole("button", { name: "Gravar Sigilo" })).toHaveAccessibleDescription(/até 1\.000 caracteres/)
    expect(screen.getByRole("button", { name: "Gravar Sigilo" })).toBeDisabled()
    await userEvent.click(screen.getByRole("button", { name: "Cancelar" }))
    expect(screen.queryByLabelText(/Justificativa do Sigilo/)).not.toBeInTheDocument()
    expect(gravacoes).toEqual([])
  })

  it("o texto não gravado volta depois de atualizar a página", async () => {
    comOrcamentoSigiloso(null)
    renderizar(campo())
    await userEvent.click(await screen.findByRole("button", { name: "Tornar Sigiloso" }))
    await userEvent.type(screen.getByLabelText(/Justificativa do Sigilo/), "Poucos fornecedores")
    cleanup()
    renderizar(campo())
    const campoDeVolta = await screen.findByLabelText(/Justificativa do Sigilo/)
    // O campo abre e, no desenho seguinte, recebe o texto guardado.
    await waitFor(() => expect(campoDeVolta).toHaveValue("Poucos fornecedores"))
  })

  it("a recusa do servidor mantém o texto e diz o motivo", async () => {
    comOrcamentoSigiloso(null)
    servidor.use(
      http.put(`${urlDaApi}/procurement-processes/:id/confidential-budget`, () =>
        HttpResponse.json({ title: "Regra de negócio inválida", status: 400, detail: "Processo encerrado." }, { status: 400 }),
      ),
    )
    renderizar(campo())
    await userEvent.click(await screen.findByRole("button", { name: "Tornar Sigiloso" }))
    await userEvent.type(screen.getByLabelText(/Justificativa do Sigilo/), "Motivo")
    await userEvent.click(screen.getByRole("button", { name: "Gravar Sigilo" }))
    await waitFor(() => expect(toast).toHaveBeenCalledWith("Processo encerrado."))
    expect(screen.getByLabelText(/Justificativa do Sigilo/)).toHaveValue("Motivo")
  })

  it("o processo encerrado só lê, e o erro de leitura não é dito como público", async () => {
    comOrcamentoSigiloso()
    renderizar(campo(true))
    expect(await screen.findByText("Mercado concentrado.")).toBeInTheDocument()
    expect(screen.queryByRole("button")).not.toBeInTheDocument()
    cleanup()

    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/confidential-budget`, () =>
        HttpResponse.json({ status: 500 }, { status: 500 }),
      ),
    )
    renderizar(campo())
    expect(
      await screen.findByText(/Não foi possível ler se o orçamento/, {}, { timeout: 5000 }),
    ).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByText("Orçamento público.")).not.toBeInTheDocument())
  })
})
