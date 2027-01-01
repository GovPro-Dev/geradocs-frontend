import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"

const ANTES = "2026-12-20T12:00:00Z"

/** Módulo novo a cada vez: o que foi fechado só fica no navegador. */
async function componente() {
  vi.resetModules()
  return (await import("./onde-fica-agora")).OndeFicaAgora
}

afterEach(() => {
  vi.restoreAllMocks()
  window.localStorage.clear()
})

describe("onde fica agora (§224)", () => {
  it("aparece uma vez a quem já usava e, fechado, não volta", async () => {
    const Aviso = await componente()
    const { unmount } = render(<Aviso tela="editor" criadoEm={ANTES} />)
    expect(screen.getByText(/num botão só em cada seção/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Fechar Aviso" }))
    expect(screen.queryByText(/num botão só/)).not.toBeInTheDocument()
    unmount()

    const DeNovo = await componente()
    render(
      <>
        <DeNovo tela="editor" criadoEm={ANTES} />
        <DeNovo tela="precos" criadoEm={ANTES} />
      </>,
    )
    expect(screen.queryByText(/num botão só/)).not.toBeInTheDocument()
    // Cada tela tem o seu aviso.
    expect(screen.getByText(/na linha dele/)).toBeInTheDocument()
  })

  it("não aparece em processo aberto depois da mudança nem sem a data", async () => {
    const Aviso = await componente()
    const { container } = render(
      <>
        <Aviso tela="processo" criadoEm="2027-01-02T12:00:00Z" />
        <Aviso tela="processo" criadoEm="" />
      </>,
    )
    expect(container).toBeEmptyDOMElement()
  })

  it("fecha mesmo com o armazenamento bloqueado", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("bloqueado")
    })
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("bloqueado")
    })
    const Aviso = await componente()
    render(<Aviso tela="processo" criadoEm={ANTES} />)
    await userEvent.click(screen.getByRole("button", { name: "Fechar Aviso" }))
    expect(screen.queryByText(/ao clicar no bloco/)).not.toBeInTheDocument()
  })
})
