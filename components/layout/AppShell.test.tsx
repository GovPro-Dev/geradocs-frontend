import { describe, expect, it, vi } from "vitest"

import AppShell from "@/components/layout/AppShell"
import { renderizar, screen, userEvent } from "@/lib/teste/renderizar"

vi.mock("next/navigation", () => ({
  usePathname: () => "/processos",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}))

describe("AppShell", () => {
  it("não há barra superior: sem título de rota, busca nem Novo Processo fora da página (§163)", async () => {
    renderizar(
      <AppShell>
        <h1>Conteúdo da página</h1>
      </AppShell>,
    )
    expect(await screen.findByRole("link", { name: "Processos" })).toBeInTheDocument()
    expect(screen.queryByRole("banner")).not.toBeInTheDocument()
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument()
    expect(screen.queryByPlaceholderText(/Buscar/)).not.toBeInTheDocument()
    expect(screen.queryByRole("link", { name: /Novo Processo/ })).not.toBeInTheDocument()
    // O único h1 é o da página.
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1)
    expect(screen.getByRole("main")).toContainElement(screen.getByRole("heading", { level: 1 }))
  })

  it("abaixo de 1024px, a faixa com o hambúrguer abre o menu, e o fundo o fecha", async () => {
    const { container } = renderizar(
      <AppShell>
        <p>Conteúdo</p>
      </AppShell>,
    )
    const abrir = screen.getByRole("button", { name: "Abrir menu de navegação" })
    expect(abrir.parentElement).toHaveClass("lg:hidden")
    const menu = container.querySelector("aside") as HTMLElement
    expect(menu).toHaveClass("-translate-x-full")

    await userEvent.click(abrir)
    expect(menu).toHaveClass("translate-x-0")

    const fundo = container.querySelector('[aria-hidden="true"].fixed') as HTMLElement
    await userEvent.click(fundo)
    expect(menu).toHaveClass("-translate-x-full")
  })

  it("navegar pelo menu aberto o fecha", async () => {
    const { container } = renderizar(
      <AppShell>
        <p>Conteúdo</p>
      </AppShell>,
    )
    await userEvent.click(screen.getByRole("button", { name: "Abrir menu de navegação" }))
    await userEvent.click(await screen.findByRole("link", { name: "Documentos" }))
    expect(container.querySelector("aside")).toHaveClass("-translate-x-full")
  })
})
