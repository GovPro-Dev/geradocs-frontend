import { describe, expect, it } from "vitest"

import { TituloDaPagina } from "@/components/layout/titulo-da-pagina"
import { render, screen } from "@/lib/teste/renderizar"

describe("TituloDaPagina", () => {
  it("o título é o h1 da página, com a descrição e as ações ao lado", () => {
    render(
      <TituloDaPagina titulo="Equipe" descricao="As secretarias e as pessoas.">
        <button type="button">Nova Secretaria</button>
      </TituloDaPagina>,
    )
    expect(screen.getByRole("heading", { level: 1, name: "Equipe" })).toBeVisible()
    expect(screen.getByText("As secretarias e as pessoas.")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Nova Secretaria" })).toBeInTheDocument()
  })

  it("só o título, sem descrição nem ações", () => {
    const { container } = render(<TituloDaPagina titulo="Meu Perfil" />)
    expect(screen.getByRole("heading", { level: 1, name: "Meu Perfil" })).toBeInTheDocument()
    expect(container.querySelector("p")).toBeNull()
  })

  it("oculto, fica só para o leitor de tela", () => {
    render(<TituloDaPagina titulo="Editor de Documento: ETP" oculto />)
    expect(screen.getByRole("heading", { level: 1, name: "Editor de Documento: ETP" })).toHaveClass("sr-only")
  })
})
