import { act, renderHook } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { useValorEstavel } from "@/lib/navegador/valor-estavel"

describe("valor estável", () => {
  afterEach(() => vi.useRealTimers())

  it("só muda depois que o valor para de mudar", () => {
    vi.useFakeTimers()
    const { result, rerender } = renderHook(({ valor }) => useValorEstavel(valor), { initialProps: { valor: "a" } })
    rerender({ valor: "ab" })
    act(() => vi.advanceTimersByTime(400))
    rerender({ valor: "abc" })
    act(() => vi.advanceTimersByTime(400))
    expect(result.current).toBe("a")
    act(() => vi.advanceTimersByTime(100))
    expect(result.current).toBe("abc")
  })
})
