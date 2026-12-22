import { describe, expect, it } from "vitest"

import { render, screen } from "@/lib/teste/renderizar"

import NotFound from "./not-found"

describe("Página não encontrada", () => {
  it("oferece o início (a página da GovPro) e a entrada do sistema", () => {
    render(<NotFound />)
    expect(screen.getByRole("heading", { name: "Página Não Encontrada" })).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Ir para o Início" })).toHaveAttribute("href", "/")
    // O login leva cada perfil à sua primeira tela (§163).
    expect(screen.getByRole("link", { name: "Ir para o Sistema" })).toHaveAttribute("href", "/login")
  })
})
