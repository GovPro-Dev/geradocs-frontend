import { describe, expect, it } from "vitest"

import { SiglasDoMenu } from "@/components/layout/siglas-do-menu"
import { render, screen, userEvent } from "@/lib/teste/renderizar"

const botao = () => screen.getByRole("button", { name: "O Que Dizem as Siglas" })
const quadro = () => screen.queryByRole("region", { name: "Significado das siglas" })

describe("as siglas no menu", () => {
  it("abre com o significado e fecha no Esc, com o foco de volta no botão", async () => {
    render(<SiglasDoMenu />)
    expect(quadro()).not.toBeInTheDocument()
    await userEvent.click(botao())
    expect(quadro()).toHaveTextContent("ETPEstudo Técnico Preliminar")
    await userEvent.keyboard("a{Escape}")
    expect(quadro()).not.toBeInTheDocument()
    expect(botao()).toHaveFocus()
  })

  it("fecha no clique fora, e não no clique dentro", async () => {
    render(
      <>
        <SiglasDoMenu />
        <p>Fora</p>
      </>,
    )
    await userEvent.click(botao())
    await userEvent.click(screen.getByText("Estudo Técnico Preliminar"))
    expect(quadro()).toBeInTheDocument()
    await userEvent.click(screen.getByText("Fora"))
    expect(quadro()).not.toBeInTheDocument()
  })
})
