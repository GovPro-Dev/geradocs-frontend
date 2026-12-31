import { act, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { Providers, useToast } from "@/components/shared/providers"

function Botao() {
  const showToast = useToast()
  return <button onClick={() => showToast("Seção salva.")}>Avisar</button>
}

describe("aviso da aplicação", () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it("aparece e some sozinho, e um aviso novo recomeça a contagem", () => {
    render(<Providers><Botao /></Providers>)
    fireEvent.click(screen.getByRole("button"))
    act(() => void vi.advanceTimersByTime(3000))
    fireEvent.click(screen.getByRole("button"))
    act(() => void vi.advanceTimersByTime(3000))
    expect(screen.getByRole("status")).toHaveTextContent("Seção salva.")
    act(() => void vi.advanceTimersByTime(200))
    expect(screen.queryByRole("status")).not.toBeInTheDocument()
  })

  it("não deixa temporizador para trás quando sai de cena", () => {
    const { unmount } = render(<Providers><Botao /></Providers>)
    const antes = vi.getTimerCount()
    fireEvent.click(screen.getByRole("button"))
    expect(vi.getTimerCount()).toBe(antes + 1)
    const limpar = vi.spyOn(globalThis, "clearTimeout")
    unmount()
    expect(limpar).toHaveBeenCalled()
    expect(screen.queryByRole("status")).not.toBeInTheDocument()
  })
})
