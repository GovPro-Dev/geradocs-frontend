import { describe, expect, it, vi } from "vitest"

import { Paginacao } from "@/components/shared/paginacao"
import { render, screen, userEvent } from "@/lib/teste/renderizar"

describe("Paginacao", () => {
  it("com uma página só, não aparece", () => {
    const { container } = render(<Paginacao pagina={1} totalPaginas={1} onPagina={() => {}} />)
    expect(container).toBeEmptyDOMElement()
  })

  it("com muitas páginas, mostra as vizinhas, a primeira e a última, e não um botão por página", () => {
    // A lista de processos de um órgão grande tem quase duzentas páginas: um
    // botão para cada uma estourava a largura do cartão.
    render(<Paginacao pagina={90} totalPaginas={193} onPagina={() => {}} />)
    const paginas = screen.getAllByRole("button", { name: /^Página \d+$/ }).map((botao) => botao.textContent)
    expect(paginas).toEqual(["1", "89", "90", "91", "193"])
    expect(screen.getByRole("button", { name: "Página 90" })).toHaveAttribute("aria-current", "page")
    expect(screen.getByRole("button", { name: "Página 89" })).not.toHaveAttribute("aria-current")
  })

  it("leva à página clicada, à anterior e à próxima", async () => {
    const onPagina = vi.fn()
    render(<Paginacao pagina={3} totalPaginas={5} onPagina={onPagina} />)
    await userEvent.click(screen.getByRole("button", { name: "Página 5" }))
    expect(onPagina).toHaveBeenLastCalledWith(5)
    await userEvent.click(screen.getByRole("button", { name: "Página anterior" }))
    expect(onPagina).toHaveBeenLastCalledWith(2)
    await userEvent.click(screen.getByRole("button", { name: "Próxima página" }))
    expect(onPagina).toHaveBeenLastCalledWith(4)
  })

  it("na primeira não há anterior, e na última não há próxima", async () => {
    const onPagina = vi.fn()
    const { rerender } = render(<Paginacao pagina={1} totalPaginas={3} onPagina={onPagina} />)
    const anterior = screen.getByRole("button", { name: "Página anterior" })
    expect(anterior).toHaveAttribute("aria-disabled", "true")
    await userEvent.click(anterior)

    rerender(<Paginacao pagina={3} totalPaginas={3} onPagina={onPagina} />)
    const proxima = screen.getByRole("button", { name: "Próxima página" })
    expect(proxima).toHaveAttribute("aria-disabled", "true")
    await userEvent.click(proxima)

    expect(onPagina).not.toHaveBeenCalled()
  })
})
