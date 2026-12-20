import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, renderHook } from "@testing-library/react"
import type { ReactNode } from "react"
import { describe, expect, it, vi } from "vitest"

import * as cliente from "@/lib/api/leitura-client"
import { useLerDocumento } from "@/lib/api/hooks"

/** A leitura sem guardar (ADR-142 do back-end), pelo hook do assistente. */
vi.mock("@/lib/api/leitura-client", () => ({ lerDocumento: vi.fn() }))

function wrapper({ children }: { children: ReactNode }) {
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
}

describe("useLerDocumento", () => {
  it("lê cada arquivo e devolve a leitura de cada um, ao mesmo tempo", async () => {
    vi.mocked(cliente.lerDocumento).mockImplementation(async (arquivo) => ({ tipo: arquivo.name }) as never)
    const { result } = renderHook(() => useLerDocumento(), { wrapper })
    const tr = new File(["%PDF"], "TR")
    const etp = new File(["%PDF"], "ETP")
    let lidas: unknown[] = []
    await act(async () => {
      lidas = await Promise.all([result.current.mutateAsync(tr), result.current.mutateAsync(etp)])
    })
    expect(lidas).toEqual([{ tipo: "TR" }, { tipo: "ETP" }])
    expect(cliente.lerDocumento).toHaveBeenCalledWith(tr)
    expect(cliente.lerDocumento).toHaveBeenCalledWith(etp)
  })
})
