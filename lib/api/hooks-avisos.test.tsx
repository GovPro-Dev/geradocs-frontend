import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { renderHook, waitFor } from "@testing-library/react"
import type { ReactNode } from "react"
import { describe, expect, it, vi } from "vitest"

import * as avisos from "@/lib/api/avisos-client"
import {
  useAvisosDoDocumento,
  useCienteDaCoerencia,
  useCienteDoAviso,
  useDeclararPublicacaoDoEdital,
  useLevarAvisoAoPainel,
} from "@/lib/api/hooks"

/** Os avisos sem IA (ADR-115 do back-end): cada resposta relê a lista do documento. */
vi.mock("@/lib/api/quadro-do-caminho-client", () => ({
  quadroDoCaminho: vi.fn(),
  declararPublicacaoDoEdital: vi.fn().mockResolvedValue({}),
}))
vi.mock("@/lib/api/avisos-client", () => ({
  lerAvisosDoDocumento: vi.fn().mockResolvedValue({ avisos: [], coerencia: [], pesquisa: [], escolhas: [] }),
  darCienciaDoAviso: vi.fn().mockResolvedValue(undefined),
  levarAvisoAoPainel: vi.fn().mockResolvedValue({ id: "ap-1" }),
  darCienciaDaCoerencia: vi.fn().mockRejectedValue(new Error("O aviso já saiu.")),
  paraAvisoDoTexto: vi.fn(),
}))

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

const AVISOS = { queryKey: ["avisos-do-documento", "p1", "ETP"] }

describe("hooks dos avisos do documento", () => {
  it("lê os avisos só com o processo e quando habilitado", async () => {
    const { wrapper } = ambiente()
    renderHook(() => useAvisosDoDocumento("", "ETP"), { wrapper })
    const { rerender } = renderHook(({ habilitado }) => useAvisosDoDocumento("p1", "ETP", habilitado), {
      wrapper,
      initialProps: { habilitado: false },
    })
    expect(avisos.lerAvisosDoDocumento).not.toHaveBeenCalled()

    rerender({ habilitado: true })
    await waitFor(() => expect(avisos.lerAvisosDoDocumento).toHaveBeenCalledWith("p1", "ETP"))
  })

  it("Ciente relê os avisos e a trilha", async () => {
    const { invalidou, wrapper } = ambiente()
    const { result } = renderHook(() => useCienteDoAviso("p1", "ETP"), { wrapper })

    await result.current.mutateAsync("k1")

    expect(avisos.darCienciaDoAviso).toHaveBeenCalledWith("p1", "ETP", "k1")
    expect(invalidou).toHaveBeenCalledWith(AVISOS)
    expect(invalidou).toHaveBeenCalledWith({ queryKey: ["trilha", "p1"] })
  })

  it("levar ao painel relê os avisos e as manifestações", async () => {
    const { invalidou, wrapper } = ambiente()
    const { result } = renderHook(() => useLevarAvisoAoPainel("p1", "ETP"), { wrapper })

    await result.current.mutateAsync("k1")

    expect(avisos.levarAvisoAoPainel).toHaveBeenCalledWith("p1", "ETP", "k1")
    expect(invalidou).toHaveBeenCalledWith(AVISOS)
    expect(invalidou).toHaveBeenCalledWith({ queryKey: ["manifestacoes", "p1"] })
  })

  it("o Ciente da coerência relê a lista também no erro", async () => {
    const { invalidou, wrapper } = ambiente()
    const { result } = renderHook(() => useCienteDaCoerencia("p1", "ETP"), { wrapper })

    await expect(result.current.mutateAsync("c1")).rejects.toThrow("O aviso já saiu.")

    expect(avisos.darCienciaDaCoerencia).toHaveBeenCalledWith("p1", "ETP", "c1")
    expect(invalidou).toHaveBeenCalledWith(AVISOS)
    expect(invalidou).toHaveBeenCalledWith({ queryKey: ["trilha", "p1"] })
  })

  it.each([["declarar", "2026-12-20"], ["desfazer", null]])(
    "%s a publicação do edital relê os avisos de todos os documentos",
    async (_nome, publicadoEm) => {
      const { invalidou, wrapper } = ambiente()
      const { result } = renderHook(() => useDeclararPublicacaoDoEdital("p1"), { wrapper })

      await result.current.mutateAsync(publicadoEm)

      expect(invalidou).toHaveBeenCalledWith({ queryKey: ["avisos-do-documento", "p1"] })
    },
  )
})
