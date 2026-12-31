import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { renderHook, waitFor } from "@testing-library/react"
import type { ReactNode } from "react"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { useManterTextoDaOrigem, useOrigensDaSecao, useOrigensMudadas } from "@/lib/api/hooks"
import * as reaproveitamento from "@/lib/api/reaproveitamento-client"
import { origemDaSecao } from "@/lib/teste/reaproveitamento"

/** O texto de outro documento na seção (§178): só pergunta com processo e seção, e relê depois da decisão. */
vi.mock("@/lib/api/reaproveitamento-client", () => ({
  lerOrigensDaSecao: vi.fn().mockResolvedValue([]),
  lerOrigensMudadas: vi.fn().mockResolvedValue([]),
  manterTextoDaOrigem: vi.fn().mockResolvedValue(undefined),
  origensParaApi: vi.fn(),
}))

beforeEach(() => vi.clearAllMocks())

function ambiente() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } },
  })
  const invalidou = vi.spyOn(queryClient, "invalidateQueries")
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  )
  return { invalidou, wrapper }
}

describe("hooks do reaproveitamento entre documentos", () => {
  it("lê as origens da seção só com processo e seção", async () => {
    const { wrapper } = ambiente()
    renderHook(() => useOrigensDaSecao("", "TR", "2"), { wrapper })
    const { rerender } = renderHook(({ secao }: { secao: string | null }) => useOrigensDaSecao("p1", "TR", secao), {
      wrapper,
      initialProps: { secao: null as string | null },
    })
    expect(reaproveitamento.lerOrigensDaSecao).not.toHaveBeenCalled()

    rerender({ secao: "2" })
    await waitFor(() => expect(reaproveitamento.lerOrigensDaSecao).toHaveBeenCalledWith("p1", "TR", "2"))
  })

  it("lê as origens que mudaram só com o processo", async () => {
    const { wrapper } = ambiente()
    const { rerender } = renderHook(({ processo }) => useOrigensMudadas(processo, "TR"), {
      wrapper,
      initialProps: { processo: "" },
    })
    expect(reaproveitamento.lerOrigensMudadas).not.toHaveBeenCalled()

    rerender({ processo: "p1" })
    await waitFor(() => expect(reaproveitamento.lerOrigensMudadas).toHaveBeenCalledWith("p1", "TR"))
  })

  it("manter o texto relê as origens e a trilha, também na recusa", async () => {
    const { invalidou, wrapper } = ambiente()
    const { result } = renderHook(() => useManterTextoDaOrigem("p1", "TR"), { wrapper })
    const origem = origemDaSecao({ mudou: true })

    await result.current.mutateAsync(origem)
    expect(reaproveitamento.manterTextoDaOrigem).toHaveBeenCalledWith("p1", "TR", origem)
    expect(invalidou).toHaveBeenCalledWith({ queryKey: ["origens-das-secoes", "p1"] })
    expect(invalidou).toHaveBeenCalledWith({ queryKey: ["trilha", "p1"] })

    invalidou.mockClear()
    vi.mocked(reaproveitamento.manterTextoDaOrigem).mockRejectedValueOnce(new Error("A origem já saiu."))
    await expect(result.current.mutateAsync(origem)).rejects.toThrow("A origem já saiu.")
    expect(invalidou).toHaveBeenCalledWith({ queryKey: ["origens-das-secoes", "p1"] })
  })
})
