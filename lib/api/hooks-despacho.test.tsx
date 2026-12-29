import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, renderHook, waitFor } from "@testing-library/react"
import type { ReactNode } from "react"
import { describe, expect, it, vi } from "vitest"

import * as cliente from "@/lib/api/manifestacoes-client"
import {
  chaves,
  useConfirmarDespacho,
  useDespachos,
  usePropostaDoDespacho,
  useRedigirDespachoComIa,
} from "@/lib/api/hooks"

/** O despacho de resposta (ADR-118 do back-end), pelos hooks da tela. */
vi.mock("@/lib/api/manifestacoes-client", () => ({
  propostaDoDespacho: vi.fn(),
  listarDespachos: vi.fn(),
  confirmarDespacho: vi.fn(),
  redigirDespachoComIa: vi.fn(),
}))

const PROCESSO = "3f2b1a00-1111-4222-8333-444455556666"
const MANIFESTACAO = "7a1c2b00-2222-4333-8444-555566667777"

function ambiente() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } },
  })
  const invalidou = vi.spyOn(queryClient, "invalidateQueries")
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  )
  const invalidadas = () => invalidou.mock.calls.map((c) => JSON.stringify(c[0]?.queryKey))
  return { wrapper, invalidadas }
}

describe("o despacho de resposta", () => {
  it("a proposta e a lista pedem a manifestação certa, sob chaves próprias", async () => {
    const { wrapper } = ambiente()
    vi.mocked(cliente.propostaDoDespacho).mockResolvedValue({} as never)
    vi.mocked(cliente.listarDespachos).mockResolvedValue([])
    const proposta = renderHook(() => usePropostaDoDespacho(PROCESSO, MANIFESTACAO, true), { wrapper })
    const lista = renderHook(() => useDespachos(PROCESSO, MANIFESTACAO), { wrapper })
    await waitFor(() => expect(proposta.result.current.isSuccess).toBe(true))
    await waitFor(() => expect(lista.result.current.isSuccess).toBe(true))
    expect(cliente.propostaDoDespacho).toHaveBeenCalledWith(PROCESSO, MANIFESTACAO)
    expect(cliente.listarDespachos).toHaveBeenCalledWith(PROCESSO, MANIFESTACAO)
    expect(chaves.despachos(PROCESSO, MANIFESTACAO)).toEqual(["despachos", PROCESSO, MANIFESTACAO])
    expect(chaves.propostaDoDespacho(PROCESSO, MANIFESTACAO)).toEqual(["proposta-do-despacho", PROCESSO, MANIFESTACAO])
  })

  it("sem processo, sem manifestação ou fechada, não pergunta nada", () => {
    const { wrapper } = ambiente()
    vi.mocked(cliente.propostaDoDespacho).mockClear()
    vi.mocked(cliente.listarDespachos).mockClear()
    const casos = [
      renderHook(() => usePropostaDoDespacho("", MANIFESTACAO, true), { wrapper }),
      renderHook(() => usePropostaDoDespacho(PROCESSO, "", true), { wrapper }),
      renderHook(() => usePropostaDoDespacho(PROCESSO, MANIFESTACAO, false), { wrapper }),
      renderHook(() => useDespachos("", MANIFESTACAO), { wrapper }),
      renderHook(() => useDespachos(PROCESSO, ""), { wrapper }),
    ]
    for (const r of casos) expect(r.result.current.fetchStatus).toBe("idle")
    expect(cliente.propostaDoDespacho).not.toHaveBeenCalled()
    expect(cliente.listarDespachos).not.toHaveBeenCalled()
  })

  it("confirmar manda o texto e a versão, e relê a lista e a trilha, também na recusa", async () => {
    const { wrapper, invalidadas } = ambiente()
    vi.mocked(cliente.confirmarDespacho).mockResolvedValueOnce({} as never)
    vi.mocked(cliente.confirmarDespacho).mockRejectedValueOnce(new Error("versão velha"))
    const { result } = renderHook(() => useConfirmarDespacho(PROCESSO, MANIFESTACAO), { wrapper })

    await act(() => result.current.mutateAsync({ texto: "DO: Secretaria", versaoEsperada: 1, cienteDoSigilo: false }))
    await act(async () => {
      await expect(result.current.mutateAsync({ texto: "outro", versaoEsperada: 1, cienteDoSigilo: false })).rejects.toThrow("versão velha")
    })

    expect(cliente.confirmarDespacho).toHaveBeenCalledWith(PROCESSO, MANIFESTACAO, "DO: Secretaria", 1, false)
    // A oferta da juntada também muda: a versão nova é a que entra (ADR-120).
    const esperadas = [
      JSON.stringify(["despachos", PROCESSO, MANIFESTACAO]),
      JSON.stringify(["despachos-da-juntada", PROCESSO]),
      JSON.stringify(chaves.trilha(PROCESSO)),
    ]
    expect(invalidadas()).toEqual([...esperadas, ...esperadas])
  })

  it("redigir com IA pede a manifestação certa e relê a trilha, também na recusa", async () => {
    const { wrapper, invalidadas } = ambiente()
    vi.mocked(cliente.redigirDespachoComIa).mockResolvedValueOnce({ texto: "redigido" } as never)
    vi.mocked(cliente.redigirDespachoComIa).mockRejectedValueOnce(new Error("A IA não respondeu."))
    const { result } = renderHook(() => useRedigirDespachoComIa(PROCESSO, MANIFESTACAO), { wrapper })

    await act(async () => {
      expect(await result.current.mutateAsync()).toEqual({ texto: "redigido" })
    })
    await act(async () => {
      await expect(result.current.mutateAsync()).rejects.toThrow("A IA não respondeu.")
    })

    expect(cliente.redigirDespachoComIa).toHaveBeenCalledWith(PROCESSO, MANIFESTACAO)
    const trilha = JSON.stringify(chaves.trilha(PROCESSO))
    expect(invalidadas()).toEqual([trilha, trilha])
  })
})
