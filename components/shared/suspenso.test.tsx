import { describe, expect, it, vi } from "vitest"

import { Dica, MenuDeAcoes } from "@/components/shared/suspenso"
import { render, screen, userEvent } from "@/lib/teste/renderizar"

describe("dica", () => {
  it("abre e fecha no clique, dizendo ao leitor de tela em que pé está", async () => {
    render(<Dica rotulo="Variáveis">A explicação.</Dica>)
    const botao = screen.getByRole("button", { name: "Variáveis" })
    expect(botao).toHaveAttribute("aria-expanded", "false")
    expect(screen.queryByText("A explicação.")).not.toBeInTheDocument()

    await userEvent.click(botao)
    expect(botao).toHaveAttribute("aria-expanded", "true")
    expect(document.getElementById(botao.getAttribute("aria-controls") ?? "")).toHaveTextContent("A explicação.")
    await userEvent.click(botao)
    expect(screen.queryByText("A explicação.")).not.toBeInTheDocument()
  })

  it("fecha no Esc, devolvendo o foco, no clique fora e quando o foco sai; clicar dentro não fecha", async () => {
    render(
      <>
        <Dica rotulo="Variáveis">A explicação.</Dica>
        <button type="button">Outro</button>
      </>,
    )
    const botao = screen.getByRole("button", { name: "Variáveis" })
    await userEvent.click(botao)
    await userEvent.click(screen.getByText("A explicação."))
    await userEvent.keyboard("a")
    expect(screen.getByText("A explicação.")).toBeInTheDocument()
    await userEvent.keyboard("{Escape}")
    expect(screen.queryByText("A explicação.")).not.toBeInTheDocument()
    expect(botao).toHaveFocus()

    await userEvent.click(botao)
    await userEvent.click(document.body)
    expect(screen.queryByText("A explicação.")).not.toBeInTheDocument()

    await userEvent.click(botao)
    await userEvent.tab()
    expect(screen.getByRole("button", { name: "Outro" })).toHaveFocus()
    expect(screen.queryByText("A explicação.")).not.toBeInTheDocument()
  })
})

describe("menu de ações", () => {
  it("escolher fecha o menu e executa a ação; a desligada não executa", async () => {
    const editar = vi.fn()
    const excluir = vi.fn()
    render(
      <MenuDeAcoes
        rotulo="Ações do decreto"
        acoes={[
          { rotulo: "Editar", aoEscolher: editar },
          { rotulo: "Excluir", aoEscolher: excluir, perigo: true, desligada: true },
        ]}
      />,
    )
    await userEvent.click(screen.getByRole("button", { name: "Ações do decreto" }))
    await userEvent.click(screen.getByRole("button", { name: "Excluir" }))
    expect(excluir).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole("button", { name: "Editar" }))
    expect(editar).toHaveBeenCalledOnce()
    expect(screen.queryByRole("button", { name: "Editar" })).not.toBeInTheDocument()
  })
})
