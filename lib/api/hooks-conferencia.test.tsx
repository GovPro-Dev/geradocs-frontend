import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { renderHook, waitFor } from "@testing-library/react"
import type { ReactNode } from "react"
import { beforeEach, describe, expect, it, vi } from "vitest"

import * as conferencia from "@/lib/api/conferencia-client"
import { useConferenciaDoProcesso, useJustificarDivergencia } from "@/lib/api/hooks"

/** A conferência entre os documentos (§179): só com o processo, e relida depois da justificativa. */
vi.mock("@/lib/api/conferencia-client", () => ({
  lerConferenciaDoProcesso: vi.fn().mockResolvedValue([]),
  justificarDivergencia: vi.fn().mockResolvedValue(undefined),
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
  return { invalidou, queryClient, wrapper }
}

describe("hooks da conferência do processo", () => {
  it("só lê com o processo, e relê quando um dado do processo muda", async () => {
    const { queryClient, wrapper } = ambiente()
    const { rerender } = renderHook(({ processo }) => useConferenciaDoProcesso(processo), {
      wrapper,
      initialProps: { processo: "" },
    })
    expect(conferencia.lerConferenciaDoProcesso).not.toHaveBeenCalled()
    rerender({ processo: "p1" })
    await waitFor(() => expect(conferencia.lerConferenciaDoProcesso).toHaveBeenCalledTimes(1))

    // Os avisos do processo são relidos a cada mudança de dado ou versão, e ela vai junto.
    await queryClient.invalidateQueries({ queryKey: ["avisos-do-documento", "p1"] })
    expect(conferencia.lerConferenciaDoProcesso).toHaveBeenCalledTimes(2)
  })

  it("justificar relê a conferência e a trilha, também na recusa", async () => {
    const { invalidou, wrapper } = ambiente()
    const { result } = renderHook(() => useJustificarDivergencia("p1"), { wrapper })
    await result.current.mutateAsync({ chave: "c1", texto: "Os lotes diferem." })
    expect(conferencia.justificarDivergencia).toHaveBeenCalledWith("p1", "c1", "Os lotes diferem.")
    expect(invalidou).toHaveBeenCalledWith({ queryKey: ["avisos-do-documento", "p1", "conferencia"] })
    expect(invalidou).toHaveBeenCalledWith({ queryKey: ["trilha", "p1"] })

    invalidou.mockClear()
    vi.mocked(conferencia.justificarDivergencia).mockRejectedValueOnce(new Error("Já foi corrigida."))
    await expect(result.current.mutateAsync({ chave: "c1", texto: "x" })).rejects.toThrow("Já foi corrigida.")
    expect(invalidou).toHaveBeenCalledWith({ queryKey: ["avisos-do-documento", "p1", "conferencia"] })
  })
})
