import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { renderHook, waitFor } from "@testing-library/react"
import type { ReactNode } from "react"
import { describe, expect, it, vi } from "vitest"

import * as cliente from "@/lib/api/authoring-client"
import {
  chaves,
  useConfirmarDivisao,
  usePreviaDaIaNaDivisao,
  usePropostaDeDivisao,
  useSugerirDivisaoComIa,
} from "@/lib/api/hooks"
import type { DocumentoEmElaboracao } from "@/lib/api/authoring-client"
import type { PreviaDaIaNaDivisao, PropostaDeDivisao, SugestoesDaIaNaDivisao } from "@/lib/types"

/** A divisão do documento feito fora (ADR-107 e ADR-129 do back-end), pelos hooks da tela. */
vi.mock("@/lib/api/authoring-client", async (original) => ({
  ...(await original<typeof import("@/lib/api/authoring-client")>()),
  proporDivisao: vi.fn(),
  confirmarDivisao: vi.fn(),
  previaDaIaNaDivisao: vi.fn(),
  sugerirDivisaoComIa: vi.fn(),
}))

const PROCESSO = "3f2b1a00-1111-4222-8333-444455556666"
const PROPOSTA = { tipo: "TR", revisao: 2, trechos: [], secoes: [] } as unknown as PropostaDeDivisao

function ambiente() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } },
  })
  const invalidou = vi.spyOn(queryClient, "invalidateQueries")
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  )
  return { queryClient, invalidou, wrapper }
}

describe("a proposta de divisão", () => {
  it("pede a revisão com a minuta escolhida", async () => {
    const { wrapper } = ambiente()
    vi.mocked(cliente.proporDivisao).mockResolvedValue(PROPOSTA)
    const { result } = renderHook(() => usePropostaDeDivisao(PROCESSO, "TR", 2, "AGU-TR-SERVICOS", true), { wrapper })

    await waitFor(() => expect(result.current.data).toBe(PROPOSTA))
    expect(cliente.proporDivisao).toHaveBeenCalledWith(PROCESSO, "TR", 2, "AGU-TR-SERVICOS")
  })

  it("sem minuta, pede sem ela", async () => {
    const { wrapper } = ambiente()
    vi.mocked(cliente.proporDivisao).mockResolvedValue(PROPOSTA)
    const { result } = renderHook(() => usePropostaDeDivisao(PROCESSO, "ETP", 1, undefined, true), { wrapper })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(cliente.proporDivisao).toHaveBeenLastCalledWith(PROCESSO, "ETP", 1, undefined)
  })

  it("enquanto a minuta não foi escolhida, ou sem processo, não pergunta nada", () => {
    const { wrapper } = ambiente()
    vi.mocked(cliente.proporDivisao).mockClear()
    const semMinuta = renderHook(() => usePropostaDeDivisao(PROCESSO, "TR", 2, undefined, false), { wrapper })
    const semProcesso = renderHook(() => usePropostaDeDivisao("", "TR", 2, undefined, true), { wrapper })

    expect(semMinuta.result.current.fetchStatus).toBe("idle")
    expect(semProcesso.result.current.fetchStatus).toBe("idle")
    expect(cliente.proporDivisao).not.toHaveBeenCalled()
  })

  it("a recusa não é tentada de novo", async () => {
    const { wrapper } = ambiente()
    vi.mocked(cliente.proporDivisao).mockClear()
    vi.mocked(cliente.proporDivisao).mockRejectedValue(new Error("O arquivo não tem texto."))
    const { result } = renderHook(() => usePropostaDeDivisao(PROCESSO, "TR", 2, undefined, true), { wrapper })

    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(cliente.proporDivisao).toHaveBeenCalledTimes(1)
  })
})

describe("a confirmação da divisão", () => {
  it("põe o documento no cache do editor e recarrega revisões, trilha e processo", async () => {
    const { wrapper, invalidou, queryClient } = ambiente()
    const gravou = vi.spyOn(queryClient, "setQueryData")
    const documento = { tipo: "TR", secoes: [] } as unknown as DocumentoEmElaboracao
    vi.mocked(cliente.confirmarDivisao).mockResolvedValue(documento)
    const confirmacao = { substituir: false, destinos: [{ bloco: 0, destino: { tipo: "fora" as const } }] }
    const { result } = renderHook(() => useConfirmarDivisao(PROCESSO, "TR", 2), { wrapper })
    result.current.mutate(confirmacao)

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(cliente.confirmarDivisao).toHaveBeenCalledWith(PROCESSO, "TR", 2, confirmacao)
    expect(gravou).toHaveBeenCalledWith(chaves.secoes(PROCESSO, "TR"), documento)
    expect(invalidou.mock.calls.map((c) => JSON.stringify(c[0]?.queryKey))).toEqual([
      JSON.stringify(chaves.versoesExternas(PROCESSO)),
      JSON.stringify(chaves.trilha(PROCESSO)),
      JSON.stringify(chaves.processo(PROCESSO)),
      JSON.stringify(["processos"]),
      JSON.stringify(["versao-zero", PROCESSO]),
    ])
  })

  it("a recusa não mexe em nada", async () => {
    const { wrapper, invalidou, queryClient } = ambiente()
    const gravou = vi.spyOn(queryClient, "setQueryData")
    vi.mocked(cliente.confirmarDivisao).mockRejectedValue(new Error("As seções já têm texto."))
    const { result } = renderHook(() => useConfirmarDivisao(PROCESSO, "TR", 2), { wrapper })
    result.current.mutate({ substituir: false, destinos: [] })

    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(gravou).not.toHaveBeenCalled()
    expect(invalidou).not.toHaveBeenCalled()
  })
})

describe("a sugestão da IA na divisão (ADR-110 do back-end)", () => {
  it("a prévia pede a revisão com a minuta, sem invalidar nada", async () => {
    const { wrapper, invalidou } = ambiente()
    const previa = { revisao: 2, blocos: [] } as unknown as PreviaDaIaNaDivisao
    vi.mocked(cliente.previaDaIaNaDivisao).mockResolvedValue(previa)
    const { result } = renderHook(() => usePreviaDaIaNaDivisao(PROCESSO, "TR", 2), { wrapper })

    result.current.mutate("AGU-TR-SERVICOS")
    await waitFor(() => expect(result.current.data).toBe(previa))
    expect(cliente.previaDaIaNaDivisao).toHaveBeenCalledWith(PROCESSO, "TR", 2, "AGU-TR-SERVICOS")
    expect(invalidou).not.toHaveBeenCalled()
  })

  it("o envio leva a ciência e os tirados, e não invalida nada: a sugestão não grava", async () => {
    const { wrapper, invalidou } = ambiente()
    const sugestoes = { revisao: 2, sugestoes: [] } as unknown as SugestoesDaIaNaDivisao
    vi.mocked(cliente.sugerirDivisaoComIa).mockResolvedValue(sugestoes)
    const { result } = renderHook(() => useSugerirDivisaoComIa(PROCESSO, "ETP", 1), { wrapper })

    result.current.mutate({ tirados: [3], ciencia: true })
    await waitFor(() => expect(result.current.data).toBe(sugestoes))
    expect(cliente.sugerirDivisaoComIa).toHaveBeenCalledWith(PROCESSO, "ETP", 1, { tirados: [3], ciencia: true })
    expect(invalidou).not.toHaveBeenCalled()
  })
})
