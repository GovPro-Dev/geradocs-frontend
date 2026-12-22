import { describe, expect, it } from "vitest"

import { SecaoDaPagina } from "@/components/configuracoes/secao-da-pagina"
import { render, screen } from "@/lib/teste/renderizar"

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
})
