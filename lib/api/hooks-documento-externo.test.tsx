import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { renderHook, waitFor } from "@testing-library/react"
import type { ReactNode } from "react"
import { describe, expect, it, vi } from "vitest"

import * as cliente from "@/lib/api/documento-externo-client"
import { chaves, useAnexarVersaoExterna, useAnexarVersoesExternas, useVersoesExternas } from "@/lib/api/hooks"

/** O documento feito fora, a versão 0 (ADR-105 do back-end), pelos hooks da tela. */
vi.mock("@/lib/api/documento-externo-client", () => ({
  listarVersoesExternas: vi.fn(),
  anexarVersaoExterna: vi.fn(),
  anexarVersoesExternas: vi.fn(),
  baixarVersaoExterna: vi.fn(),
}))

const PROCESSO = "3f2b1a00-1111-4222-8333-444455556666"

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

describe("documentos de fora", () => {
  it("a lista pede as revisões do processo, sob a chave dele", async () => {
    const { wrapper } = ambiente()
    vi.mocked(cliente.listarVersoesExternas).mockResolvedValue([])
    const { result } = renderHook(() => useVersoesExternas(PROCESSO), { wrapper })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(cliente.listarVersoesExternas).toHaveBeenCalledWith(PROCESSO)
    expect(chaves.versoesExternas(PROCESSO)).toEqual(["versoes-externas", PROCESSO])
  })

  it("sem processo, não pergunta nada", () => {
    const { wrapper } = ambiente()
    vi.mocked(cliente.listarVersoesExternas).mockClear()
    const { result } = renderHook(() => useVersoesExternas(""), { wrapper })
    expect(result.current.fetchStatus).toBe("idle")
    expect(cliente.listarVersoesExternas).not.toHaveBeenCalled()
  })

  it("anexar manda o tipo e o arquivo, e recarrega a lista e a trilha", async () => {
    const { wrapper, invalidou } = ambiente()
    vi.mocked(cliente.anexarVersaoExterna).mockResolvedValue({ revisao: 1 } as never)
    const arquivo = new File(["%PDF"], "etp.pdf")
    const { result } = renderHook(() => useAnexarVersaoExterna(PROCESSO), { wrapper })
    result.current.mutate({ tipo: "ETP", arquivo, autor: "Maria" })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(cliente.anexarVersaoExterna).toHaveBeenCalledWith(PROCESSO, "ETP", { tipo: "ETP", arquivo, autor: "Maria" })
    const chavesInvalidadas = invalidou.mock.calls.map((c) => JSON.stringify(c[0]?.queryKey))
    expect(chavesInvalidadas).toEqual([
      JSON.stringify(chaves.versoesExternas(PROCESSO)),
      JSON.stringify(chaves.trilha(PROCESSO)),
    ])
  })

  it("anexar os do assistente passa o processo recém-criado e os anexos", async () => {
    const { wrapper } = ambiente()
    vi.mocked(cliente.anexarVersoesExternas).mockResolvedValue({ anexados: ["ETP"], falhas: [] })
    const anexos = [{ tipo: "ETP" as const, arquivo: new File(["%PDF"], "etp.pdf") }]
    const { result } = renderHook(() => useAnexarVersoesExternas(), { wrapper })
    result.current.mutate({ processoId: PROCESSO, anexos })

    await waitFor(() => expect(result.current.data).toEqual({ anexados: ["ETP"], falhas: [] }))
    expect(cliente.anexarVersoesExternas).toHaveBeenCalledWith(PROCESSO, anexos)
  })
})
