import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { renderHook, waitFor } from "@testing-library/react"
import type { ReactNode } from "react"
import { describe, expect, it, vi } from "vitest"

import * as autoria from "@/lib/api/authoring-client"
import * as cliente from "@/lib/api/manifestacoes-client"
import {
  chaves,
  useApontamentosDoDocumento,
  useAtenderComIa,
  useMarcarComoAtendido,
  useVincularASecao,
} from "@/lib/api/hooks"
import type { Apontamento } from "@/lib/types"

/** Atender apontamentos no editor (ADR-114 do back-end), pelos hooks da tela. */
vi.mock("@/lib/api/manifestacoes-client", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/api/manifestacoes-client")>()
  return Object.fromEntries(Object.keys(real).map((nome) => [nome, vi.fn()]))
})
vi.mock("@/lib/api/authoring-client", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/api/authoring-client")>()
  return Object.fromEntries(Object.keys(real).map((nome) => [nome, vi.fn()]))
})

const PROCESSO = "3f2b1a00-1111-4222-8333-444455556666"
const MANIFESTACAO = "7a1c2b00-2222-4333-8444-555566667777"

const APONTAMENTO: Apontamento = {
  id: "9b3d4e00-3333-4444-8555-666677778888",
  manifestacaoId: MANIFESTACAO,
  ordem: 1,
  resumo: "Incluir a memória",
  trecho: "justificativa do quantitativo",
  revisaoDeOrigem: 1,
  pagina: 3,
  documentoAlvo: "ETP",
  condicionaSeguimento: true,
  origem: "manual",
  situacao: "aberto",
  situacaoRotulo: "Aberto",
  versao: 2,
  registradoPor: "Ana Souza",
  registradoEm: "2026-12-15T13:30:00Z",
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

const RECARREGA = [
  JSON.stringify(chaves.manifestacoes(PROCESSO)),
  JSON.stringify(chaves.apontamentosDosDocumentos(PROCESSO)),
  JSON.stringify(chaves.manifestacao(PROCESSO, MANIFESTACAO)),
]

describe("a lista do documento", () => {
  it("pede os apontamentos sob a chave do documento, e espera o processo", async () => {
    const { wrapper } = ambiente()
    vi.mocked(cliente.listarApontamentosDoDocumento).mockResolvedValue({ itens: [], herdadosAbertos: 0 })
    const { result } = renderHook(() => useApontamentosDoDocumento(PROCESSO, "ETP"), { wrapper })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(cliente.listarApontamentosDoDocumento).toHaveBeenCalledWith(PROCESSO, "ETP")
    expect(chaves.apontamentosDoDocumento(PROCESSO, "ETP")).toEqual([
      "apontamentos-do-documento",
      PROCESSO,
      "ETP",
    ])

    vi.mocked(cliente.listarApontamentosDoDocumento).mockClear()
    const vazio = renderHook(() => useApontamentosDoDocumento("", "ETP"), { wrapper })
    expect(vazio.result.current.fetchStatus).toBe("idle")
    expect(cliente.listarApontamentosDoDocumento).not.toHaveBeenCalled()
  })
})

describe("atender com IA", () => {
  it("manda o texto e os itens, e não recarrega nada: a proposta espera o servidor", async () => {
    const { wrapper, invalidadas } = ambiente()
    vi.mocked(autoria.atenderApontamentosComIa).mockResolvedValue({ content: "Revisado." } as never)
    const { result } = renderHook(() => useAtenderComIa(PROCESSO, "ETP"), { wrapper })
    result.current.mutate({ secaoId: "4", texto: "Atual.", apontamentoIds: ["a-1"] })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(autoria.atenderApontamentosComIa).toHaveBeenCalledWith(PROCESSO, "ETP", "4", "Atual.", ["a-1"])
    expect(result.current.data).toEqual({ content: "Revisado." })
    expect(invalidadas()).toEqual([])
  })
})

describe("marcar e vincular", () => {
  it("marca como atendido por retificação, com a versão vazia, e recarrega", async () => {
    const { wrapper, invalidadas } = ambiente()
    vi.mocked(cliente.atenderApontamento).mockResolvedValue({} as never)
    const { result } = renderHook(() => useMarcarComoAtendido(PROCESSO), { wrapper })
    result.current.mutate(APONTAMENTO)
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(cliente.atenderApontamento).toHaveBeenCalledWith(
      PROCESSO,
      APONTAMENTO.id,
      { forma: "DOCUMENT_RECTIFICATION", nota: "", versaoQueAtendeu: null },
      2,
    )
    expect(invalidadas()).toEqual(expect.arrayContaining(RECARREGA))
  })

  it("vincula à seção com o resto do apontamento como está, e recarrega mesmo na recusa", async () => {
    const { wrapper, invalidadas } = ambiente()
    vi.mocked(cliente.corrigirApontamento).mockRejectedValue(new Error("Outra pessoa mudou este apontamento."))
    const { result } = renderHook(() => useVincularASecao(PROCESSO), { wrapper })
    result.current.mutate({ apontamento: APONTAMENTO, secaoCodigo: "4" })
    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(cliente.corrigirApontamento).toHaveBeenCalledWith(
      PROCESSO,
      APONTAMENTO.id,
      {
        resumo: "Incluir a memória",
        trecho: "justificativa do quantitativo",
        pagina: 3,
        documentoAlvo: "ETP",
        secaoAlvo: "4",
        condicionaSeguimento: true,
      },
      2,
    )
    expect(invalidadas()).toEqual(expect.arrayContaining(RECARREGA))
  })
})
