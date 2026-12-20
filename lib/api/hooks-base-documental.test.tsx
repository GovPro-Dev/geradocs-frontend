import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { renderHook, waitFor } from "@testing-library/react"
import type { ReactNode } from "react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { ApiError } from "@/lib/api/auth-client"
import * as authoring from "@/lib/api/authoring-client"
import * as cliente from "@/lib/api/base-documental-client"
import { CIENCIA_PENDENTE, registrarPedidoDeCiencia } from "@/lib/api/ciencia-da-base"
import * as api from "@/lib/api/client"
import {
  chaves,
  useAtenderComIa,
  useBaseDocumental,
  useBuscarNaBaseDocumental,
  useDarCienciaDaBaseDocumental,
  useGerarRascunhoDaSecao,
  useRevisarSecao,
} from "@/lib/api/hooks"

/** A base documental pelos hooks da tela (§159; ADR-143 do back-end). */
vi.mock("@/lib/api/base-documental-client", () => ({
  obterBaseDocumental: vi.fn(),
  buscarNaBaseDocumental: vi.fn(),
  darCienciaDaBaseDocumental: vi.fn(),
  baixarDocumentoIncorporado: vi.fn(),
}))

vi.mock("@/lib/api/authoring-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/authoring-client")>()),
  gerarRascunhoDaSecaoComFontes: vi.fn(),
  atenderApontamentosComIa: vi.fn(),
}))

vi.mock("@/lib/api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/client")>()),
  revisarSecao: vi.fn(),
}))

const PROCESSO = "3f2b1a00-1111-4222-8333-444455556666"
const BASE = { documentos: [], codigo: "abc", cienciaPendente: false }
const pedeCiencia = () => new ApiError("Dê ciência.", 409, CIENCIA_PENDENTE)

function ambiente() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } },
  })
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  )
  return { queryClient, wrapper }
}

let retirar: () => void = () => {}
afterEach(() => {
  retirar()
  vi.clearAllMocks()
})

describe("a base documental", () => {
  it("lê a base do processo sob a chave dele", async () => {
    const { wrapper } = ambiente()
    vi.mocked(cliente.obterBaseDocumental).mockResolvedValue(BASE)
    const { result } = renderHook(() => useBaseDocumental(PROCESSO), { wrapper })
    await waitFor(() => expect(result.current.data).toEqual(BASE))
    expect(cliente.obterBaseDocumental).toHaveBeenCalledWith(PROCESSO)
    expect(chaves.baseDocumental(PROCESSO)).toEqual(["base-documental", PROCESSO])
  })

  it("sem processo, ou desligada, não pergunta nada", () => {
    const { wrapper } = ambiente()
    const sem = renderHook(() => useBaseDocumental(""), { wrapper })
    const desligada = renderHook(() => useBaseDocumental(PROCESSO, false), { wrapper })
    expect(sem.result.current.fetchStatus).toBe("idle")
    expect(desligada.result.current.fetchStatus).toBe("idle")
    expect(cliente.obterBaseDocumental).not.toHaveBeenCalled()
  })

  it("a busca manda o processo e o texto", async () => {
    const { wrapper } = ambiente()
    vi.mocked(cliente.buscarNaBaseDocumental).mockResolvedValue([])
    const { result } = renderHook(() => useBuscarNaBaseDocumental(PROCESSO), { wrapper })
    result.current.mutate("prazo")
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(cliente.buscarNaBaseDocumental).toHaveBeenCalledWith(PROCESSO, "prazo")
  })

  it("a ciência grava a base devolvida no lugar da lida antes", async () => {
    const { wrapper, queryClient } = ambiente()
    const gravou = vi.spyOn(queryClient, "setQueryData")
    const ciente = { ...BASE, cienteEm: "2026-12-20T12:00:00Z" }
    vi.mocked(cliente.darCienciaDaBaseDocumental).mockResolvedValue(ciente)
    const { result } = renderHook(() => useDarCienciaDaBaseDocumental(PROCESSO), { wrapper })
    result.current.mutate("abc")
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(cliente.darCienciaDaBaseDocumental).toHaveBeenCalledWith(PROCESSO, "abc")
    expect(gravou).toHaveBeenCalledWith(chaves.baseDocumental(PROCESSO), ciente)
  })
})

describe("as redações com IA pedem a ciência e refazem", () => {
  it("Gerar com IA: pergunta pelo processo e, com a ciência, entrega o rascunho", async () => {
    const { wrapper } = ambiente()
    const perguntar = vi.fn().mockResolvedValue(true)
    retirar = registrarPedidoDeCiencia(perguntar)
    vi.mocked(authoring.gerarRascunhoDaSecaoComFontes)
      .mockRejectedValueOnce(pedeCiencia())
      .mockResolvedValueOnce({ content: "rascunho" } as never)

    const { result } = renderHook(() => useGerarRascunhoDaSecao(PROCESSO, "TR"), { wrapper })
    result.current.mutate({ secaoId: "1", rascunho: "", orientacao: "" })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(perguntar).toHaveBeenCalledWith(PROCESSO)
    expect(authoring.gerarRascunhoDaSecaoComFontes).toHaveBeenCalledTimes(2)
  })

  it("Revisar: sem a ciência, para com o motivo", async () => {
    const { wrapper } = ambiente()
    retirar = registrarPedidoDeCiencia(() => Promise.resolve(false))
    vi.mocked(api.revisarSecao).mockRejectedValue(pedeCiencia())

    const { result } = renderHook(() => useRevisarSecao(PROCESSO, "TR"), { wrapper })
    result.current.mutate({ secaoId: "1", texto: "texto" })

    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(result.current.error?.message).toBe("Sem a ciência dos documentos incorporados, a IA não redige esta seção.")
    expect(api.revisarSecao).toHaveBeenCalledTimes(1)
  })

  it("Atender com IA: pergunta e refaz", async () => {
    const { wrapper } = ambiente()
    const perguntar = vi.fn().mockResolvedValue(true)
    retirar = registrarPedidoDeCiencia(perguntar)
    vi.mocked(authoring.atenderApontamentosComIa)
      .mockRejectedValueOnce(pedeCiencia())
      .mockResolvedValueOnce({ content: "texto" } as never)

    const { result } = renderHook(() => useAtenderComIa(PROCESSO, "ETP"), { wrapper })
    result.current.mutate({ secaoId: "1", texto: "texto", apontamentoIds: ["a"] })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(perguntar).toHaveBeenCalledTimes(1)
    expect(authoring.atenderApontamentosComIa).toHaveBeenCalledTimes(2)
  })
})
