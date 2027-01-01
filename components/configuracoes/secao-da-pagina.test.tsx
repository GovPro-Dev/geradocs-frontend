import { useContext, useEffect } from "react"
import { afterEach, describe, expect, it } from "vitest"

import { SecaoDaPagina } from "@/components/configuracoes/secao-da-pagina"
import { AbrirOBloco } from "@/lib/navegador/rascunho-local"
import { irParaSecao } from "@/lib/navegador/ir-para-secao"
import { act, render, screen, userEvent } from "@/lib/teste/renderizar"

afterEach(() => window.history.replaceState(null, "", "/"))

describe("SecaoDaPagina", () => {
  it("a seção leva o nome do título e a âncora que os atalhos usam", () => {
    render(
      <SecaoDaPagina id="normas" titulo="Normas" descricao="As normas do órgão." acoes={<button type="button">Nova Norma</button>}>
        <p>Conteúdo</p>
      </SecaoDaPagina>,
    )
    const secao = screen.getByRole("region", { name: "Normas" })
    expect(secao).toHaveAttribute("id", "normas")
    expect(screen.getByRole("heading", { level: 2, name: "Normas" })).toBeInTheDocument()
    expect(screen.getByText("As normas do órgão.")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Nova Norma" })).toBeInTheDocument()
    expect(screen.getByText("Conteúdo")).toBeInTheDocument()
  })

  it("sem descrição nem ação, só o título e o conteúdo", () => {
    const { container } = render(
      <SecaoDaPagina id="timbre" titulo="Timbre">
        <span>Conteúdo</span>
      </SecaoDaPagina>,
    )
    expect(container.querySelector("p")).toBeNull()
    expect(container.querySelector("button")).toBeNull()
  })

  describe("recolhida (§220)", () => {
    const botao = () => screen.getByRole("button", { name: "Normas" })
    const Secao = ({ abrir }: { abrir?: boolean }) => (
      <SecaoDaPagina id="normas" titulo="Normas" descricao="As normas do órgão." recolhida abrir={abrir}>
        <input aria-label="Ementa" />
      </SecaoDaPagina>
    )

    it("nasce fechada, abre no clique e guarda o que foi digitado ao fechar", async () => {
      render(<Secao />)
      expect(botao()).toHaveAttribute("aria-expanded", "false")
      expect(screen.getByText("As normas do órgão.")).toBeVisible()
      expect(screen.getByLabelText("Ementa")).not.toBeVisible()
      await userEvent.click(botao())
      await userEvent.type(screen.getByLabelText("Ementa"), "texto")
      await userEvent.click(botao())
      expect(screen.getByLabelText("Ementa")).not.toBeVisible()
      expect(screen.getByLabelText("Ementa")).toHaveValue("texto")
    })

    it("abre pela âncora do endereço, e só pela dela", () => {
      render(<Secao />)
      act(() => irParaSecao("timbre"))
      expect(botao()).toHaveAttribute("aria-expanded", "false")
      act(() => irParaSecao("normas"))
      expect(botao()).toHaveAttribute("aria-expanded", "true")
    })

    it("abre quando a página pede, e a pessoa ainda pode fechar", async () => {
      const { rerender } = render(<Secao />)
      rerender(<Secao abrir />)
      expect(botao()).toHaveAttribute("aria-expanded", "true")
      await userEvent.click(botao())
      expect(botao()).toHaveAttribute("aria-expanded", "false")
      rerender(<Secao />)
      expect(botao()).toHaveAttribute("aria-expanded", "false")
    })

    it("abre quando o que está dentro pede, como o rascunho recuperado", () => {
      function Rascunho() {
        const abrir = useContext(AbrirOBloco)
        useEffect(() => abrir?.(), [abrir])
        return null
      }
      render(
        <SecaoDaPagina id="normas" titulo="Normas" recolhida>
          <Rascunho />
        </SecaoDaPagina>,
      )
      expect(botao()).toHaveAttribute("aria-expanded", "true")
    })
  })
})
