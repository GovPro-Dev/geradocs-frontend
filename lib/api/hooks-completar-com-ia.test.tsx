import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, renderHook } from "@testing-library/react"
import type { ReactNode } from "react"
import { describe, expect, it, vi } from "vitest"

import * as cliente from "@/lib/api/completar-com-ia-client"
import { useCompletarComIa, usePreviaDoCompletarComIa, useRegistrarCompletarComIa } from "@/lib/api/hooks"

/** O "Completar com IA" da incorporação (§161), pelos hooks do assistente. */
vi.mock("@/lib/api/completar-com-ia-client", () => ({
  previaDoCompletar: vi.fn(),
  completarComIa: vi.fn(),
  registrarCompletarComIa: vi.fn(),
}))

function wrapper({ children }: { children: ReactNode }) {
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
}

const PEDIDO = { fontes: [], campos: ["objeto" as const] }

describe("hooks do Completar com IA", () => {
  it("a prévia, o envio e o registro chamam o cliente com o que a tela manda", async () => {
    vi.mocked(cliente.previaDoCompletar).mockResolvedValue({ arquivos: [], caracteres: 0, mascarados: [], sigilosos: [] })
    vi.mocked(cliente.completarComIa).mockResolvedValue({
      arquivos: [],
      caracteres: 0,
      mascarados: [], sigilosos: [], divergencias: [],
      leitura: "l-1",
      sugestoes: [],
      faltaram: ["objeto"],
    })
    vi.mocked(cliente.registrarCompletarComIa).mockResolvedValue()

    const previa = renderHook(() => usePreviaDoCompletarComIa(), { wrapper })
    const completar = renderHook(() => useCompletarComIa(), { wrapper })
    const registrar = renderHook(() => useRegistrarCompletarComIa(), { wrapper })
    await act(async () => {
      await previa.result.current.mutateAsync(PEDIDO)
      await completar.result.current.mutateAsync({ ...PEDIDO, leitura: "l-1", ciencia: true })
      await registrar.result.current.mutateAsync({ processoId: "p-1", leitura: "l-1", campos: ["valorRef"] })
    })

    expect(cliente.previaDoCompletar).toHaveBeenCalledWith(PEDIDO)
    expect(cliente.completarComIa).toHaveBeenCalledWith({ ...PEDIDO, leitura: "l-1", ciencia: true })
    expect(cliente.registrarCompletarComIa).toHaveBeenCalledWith("p-1", "l-1", ["valorRef"])
  })
})
