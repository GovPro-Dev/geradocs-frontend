import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { renderHook, waitFor } from "@testing-library/react"
import type { ReactNode } from "react"
import { describe, expect, it, vi } from "vitest"

import * as cliente from "@/lib/api/outras-pecas-client"
import {
  chaves,
  useAnexarOutraPeca,
  useCorrigirOutraPeca,
  useOutrasPecas,
  useRetirarOutraPeca,
} from "@/lib/api/hooks"

/** As outras peças dos autos (ADR-141 do back-end), pelos hooks da tela. */
vi.mock("@/lib/api/outras-pecas-client", () => ({
  listarOutrasPecas: vi.fn(),
  anexarOutraPeca: vi.fn(),
  corrigirOutraPeca: vi.fn(),
  retirarOutraPeca: vi.fn(),
  baixarOutraPeca: vi.fn(),
}))

const PROCESSO = "3f2b1a00-1111-4222-8333-444455556666"
const DADOS = { especie: "Parecer" as const, nome: "Parecer jurídico" }

function ambiente() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } },
  })
  const invalidou = vi.spyOn(queryClient, "invalidateQueries")
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  )
  const invalidadas = () => invalidou.mock.calls.map((c) => JSON.stringify(c[0]?.queryKey))
  return { invalidadas, wrapper }
}

describe("as outras peças dos autos", () => {
  it("a lista pede as peças do processo, sob a chave dele", async () => {
    const { wrapper } = ambiente()
    vi.mocked(cliente.listarOutrasPecas).mockResolvedValue([])
    const { result } = renderHook(() => useOutrasPecas(PROCESSO), { wrapper })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(cliente.listarOutrasPecas).toHaveBeenCalledWith(PROCESSO)
    expect(chaves.outrasPecas(PROCESSO)).toEqual(["outras-pecas", PROCESSO])
  })

  it("sem processo, não pergunta nada", () => {
    const { wrapper } = ambiente()
    vi.mocked(cliente.listarOutrasPecas).mockClear()
    const { result } = renderHook(() => useOutrasPecas(""), { wrapper })
    expect(result.current.fetchStatus).toBe("idle")
    expect(cliente.listarOutrasPecas).not.toHaveBeenCalled()
  })

  it("anexar manda o arquivo e os dados, e recarrega a lista, a trilha e o espaço do órgão", async () => {
    const { wrapper, invalidadas } = ambiente()
    vi.mocked(cliente.anexarOutraPeca).mockResolvedValue({} as never)
    const arquivo = new File(["%PDF"], "parecer.pdf")
    const { result } = renderHook(() => useAnexarOutraPeca(PROCESSO), { wrapper })
    result.current.mutate({ arquivo, dados: DADOS })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(cliente.anexarOutraPeca).toHaveBeenCalledWith(PROCESSO, arquivo, DADOS)
    expect(invalidadas()).toEqual([
      JSON.stringify(chaves.outrasPecas(PROCESSO)),
      JSON.stringify(chaves.trilha(PROCESSO)),
      JSON.stringify(["espaco-externo"]),
    ])
  })

  it("a recusa do anexo também relê o espaço: ela pode vir de um envio de outra pessoa", async () => {
    const { wrapper, invalidadas } = ambiente()
    vi.mocked(cliente.anexarOutraPeca).mockRejectedValue(new Error("Sem espaço"))
    const { result } = renderHook(() => useAnexarOutraPeca(PROCESSO), { wrapper })
    result.current.mutate({ arquivo: new File(["%PDF"], "p.pdf"), dados: DADOS })

    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(invalidadas()).toEqual([JSON.stringify(["espaco-externo"])])
  })

  it("corrigir manda a versão lida e recarrega a trilha e a lista", async () => {
    const { wrapper, invalidadas } = ambiente()
    vi.mocked(cliente.corrigirOutraPeca).mockResolvedValue({} as never)
    const { result } = renderHook(() => useCorrigirOutraPeca(PROCESSO), { wrapper })
    result.current.mutate({ pecaId: "p1", versao: 3, dados: DADOS })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(cliente.corrigirOutraPeca).toHaveBeenCalledWith(PROCESSO, "p1", 3, DADOS)
    expect(invalidadas()).toEqual([
      JSON.stringify(chaves.trilha(PROCESSO)),
      JSON.stringify(chaves.outrasPecas(PROCESSO)),
    ])
  })

  it("a correção recusada relê a lista, para mostrar o que a outra pessoa mudou", async () => {
    const { wrapper, invalidadas } = ambiente()
    vi.mocked(cliente.corrigirOutraPeca).mockRejectedValue(new Error("Outra pessoa mudou"))
    const { result } = renderHook(() => useCorrigirOutraPeca(PROCESSO), { wrapper })
    result.current.mutate({ pecaId: "p1", versao: 0, dados: DADOS })

    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(invalidadas()).toEqual([JSON.stringify(chaves.outrasPecas(PROCESSO))])
  })

  it("retirar manda a versão e o motivo, e recarrega a trilha, o espaço e a lista", async () => {
    const { wrapper, invalidadas } = ambiente()
    vi.mocked(cliente.retirarOutraPeca).mockResolvedValue({} as never)
    const { result } = renderHook(() => useRetirarOutraPeca(PROCESSO), { wrapper })
    result.current.mutate({ pecaId: "p1", versao: 1, motivo: "Anexada por engano" })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(cliente.retirarOutraPeca).toHaveBeenCalledWith(PROCESSO, "p1", 1, "Anexada por engano")
    expect(invalidadas()).toEqual([
      JSON.stringify(chaves.trilha(PROCESSO)),
      JSON.stringify(["espaco-externo"]),
      JSON.stringify(chaves.outrasPecas(PROCESSO)),
    ])
  })
})
