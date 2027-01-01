import { describe, expect, it } from "vitest"

import { LinhaRecolhivel } from "@/components/shared/linha-recolhivel"
import { render, screen, userEvent } from "@/lib/teste/renderizar"

/** O item de uma lista longa (§218): abre ao clicar e não perde o que foi digitado ao fechar. */
const linha = (abrir = false) => (
  <LinhaRecolhivel titulo="Papel A4" resumo="2 preços" etiqueta={<span>Pendente</span>} abrir={abrir}>
    <input aria-label="Justificativa" />
  </LinhaRecolhivel>
)

describe("linha que abre ao clicar", () => {
  it("fechada, mostra o nome, o resumo e a situação, e não monta o conteúdo", () => {
    render(linha())
    expect(screen.getByRole("button", { name: "Papel A4" })).toHaveAttribute("aria-expanded", "false")
    expect(screen.getByText("2 preços")).toBeInTheDocument()
    expect(screen.getByText("Pendente")).toBeInTheDocument()
    expect(screen.queryByLabelText("Justificativa")).not.toBeInTheDocument()
  })

  it("fechar e abrir de novo guarda o que foi digitado", async () => {
    render(linha())
    const botao = screen.getByRole("button", { name: "Papel A4" })
    await userEvent.click(botao)
    await userEvent.type(screen.getByRole("textbox", { name: "Justificativa" }), "Só dois atendem.")
    await userEvent.click(botao)
    expect(screen.queryByRole("textbox", { name: "Justificativa" })).not.toBeInTheDocument()
    await userEvent.click(botao)
    expect(screen.getByRole("textbox", { name: "Justificativa" })).toHaveValue("Só dois atendem.")
  })

  it("o atalho abre a linha, e ela pode ser fechada mesmo assim", async () => {
    const { rerender } = render(linha())
    rerender(linha(true))
    const botao = screen.getByRole("button", { name: "Papel A4" })
    expect(botao).toHaveAttribute("aria-expanded", "true")
    await userEvent.click(botao)
    expect(botao).toHaveAttribute("aria-expanded", "false")
    rerender(linha(false))
    expect(botao).toHaveAttribute("aria-expanded", "false")
    rerender(linha(true))
    expect(botao).toHaveAttribute("aria-expanded", "true")
  })
})
