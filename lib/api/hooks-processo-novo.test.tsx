import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, renderHook, waitFor } from "@testing-library/react"
import type { ReactNode } from "react"
import { describe, expect, it, vi } from "vitest"

import * as cliente from "@/lib/api/procurement-client"
import { chaves, useAbrirProcessoNovo, usePropostaDoProcessoNovo } from "@/lib/api/hooks"
import type { AberturaDoProcessoNovo } from "@/lib/types"

/** O processo novo a partir do antigo (ADR-126 do back-end), pelos hooks da tela. */
vi.mock("@/lib/api/procurement-client", async (original) => ({
  ...(await original<typeof import("@/lib/api/procurement-client")>()),
  propostaDoProcessoNovo: vi.fn(),
  abrirProcessoNovo: vi.fn(),
}))

const ANTIGO = "3f2b1a00-1111-4222-8333-444455556666"

/** Em constante: o gitleaks lê `secretaria: "<uuid>"` como credencial (ver procurement-client.test.ts). */
const DEPARTAMENTO_ID = "8a7b6c5d-4e3f-4a2b-9c8d-7e6f5a4b3c2d"

const abertura: AberturaDoProcessoNovo = {
  objeto: "Aquisição de material",
  modalidade: "Pregão Eletrônico",
  secretaria: DEPARTAMENTO_ID,
  valorEstimado: 0,
  urgente: false,
  documentos: [],
  pontos: ["D:1:1"],
}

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

describe("o processo novo a partir do antigo", () => {
  it("a proposta pede o processo antigo, sob chave própria, e sem id não pergunta nada", async () => {
    const { wrapper } = ambiente()
    vi.mocked(cliente.propostaDoProcessoNovo).mockResolvedValue({} as never)
    const { result } = renderHook(() => usePropostaDoProcessoNovo(ANTIGO), { wrapper })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(cliente.propostaDoProcessoNovo).toHaveBeenCalledWith(ANTIGO)
    expect(chaves.propostaDoProcessoNovo(ANTIGO)).toEqual(["proposta-do-processo-novo", ANTIGO])

    vi.mocked(cliente.propostaDoProcessoNovo).mockClear()
    const vazio = renderHook(() => usePropostaDoProcessoNovo(""), { wrapper })
    expect(vazio.result.current.fetchStatus).toBe("idle")
    expect(cliente.propostaDoProcessoNovo).not.toHaveBeenCalled()
  })

  it("a proposta recusada não é repetida: a mensagem do servidor vai direto para a tela", async () => {
    const { wrapper } = ambiente()
    vi.mocked(cliente.propostaDoProcessoNovo).mockClear()
    vi.mocked(cliente.propostaDoProcessoNovo).mockRejectedValue(new Error("Já foi aberto um processo novo a partir deste."))
    const { result } = renderHook(() => usePropostaDoProcessoNovo(ANTIGO), { wrapper })
    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(result.current.error?.message).toBe("Já foi aberto um processo novo a partir deste.")
    expect(cliente.propostaDoProcessoNovo).toHaveBeenCalledTimes(1)
  })

  it("abrir manda os dados ao antigo e relê a proposta, o antigo, a trilha, as decisões, a lista e o painel, também na recusa", async () => {
    const { wrapper, invalidadas } = ambiente()
    vi.mocked(cliente.abrirProcessoNovo).mockResolvedValueOnce({
      processoId: "novo",
      numero: "PROC-2026-000011",
      pontosHerdados: 1,
    })
    vi.mocked(cliente.abrirProcessoNovo).mockRejectedValueOnce(new Error("Já foi aberto um processo novo a partir deste."))
    const { result } = renderHook(() => useAbrirProcessoNovo(ANTIGO), { wrapper })

    await act(async () => {
      await expect(result.current.mutateAsync(abertura)).resolves.toEqual({
        processoId: "novo",
        numero: "PROC-2026-000011",
        pontosHerdados: 1,
      })
    })
    expect(cliente.abrirProcessoNovo).toHaveBeenCalledWith(ANTIGO, abertura)
    const esperadas = [
      chaves.propostaDoProcessoNovo(ANTIGO),
      chaves.processo(ANTIGO),
      chaves.trilha(ANTIGO),
      chaves.decisoesDaAutoridade(ANTIGO),
      ["processos"],
      chaves.estatisticas,
    ].map((chave) => JSON.stringify(chave))
    expect(invalidadas()).toEqual(esperadas)

    await act(async () => {
      await expect(result.current.mutateAsync(abertura)).rejects.toThrow("Já foi aberto")
    })
    expect(invalidadas()).toEqual([...esperadas, ...esperadas])
  })
})
