import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { renderHook, waitFor } from "@testing-library/react"
import type { ReactNode } from "react"
import { describe, expect, it, vi } from "vitest"

import * as cliente from "@/lib/api/documento-externo-client"
import {
  chaves,
  useAnexarVersaoExterna,
  useDefinirEspacoExterno,
  useDefinirNumeroDaPeca,
  useEnviarDocumentosDoIncorporado,
  useEspacoExterno,
  useVersoesExternas,
} from "@/lib/api/hooks"

/** O documento feito fora, a versão 0 (ADR-105 do back-end), pelos hooks da tela. */
vi.mock("@/lib/api/documento-externo-client", () => ({
  listarVersoesExternas: vi.fn(),
  anexarVersaoExterna: vi.fn(),
  enviarDocumentosDoIncorporado: vi.fn(),
  baixarVersaoExterna: vi.fn(),
  lerEspacoExterno: vi.fn(),
  definirEspacoExterno: vi.fn(),
  definirNumeroDaPeca: vi.fn(),
}))

const PROCESSO = "3f2b1a00-1111-4222-8333-444455556666"
const ENTIDADE = "615aa89a-215e-4591-add9-0264c0b4639e"
const ESPACO = { teto: 104_857_600, ocupado: 0, restante: 104_857_600, definido: false }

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

  it("anexar manda o tipo e o arquivo, e recarrega a lista, a trilha e o espaço do órgão", async () => {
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
      JSON.stringify(["espaco-externo"]),
    ])
  })

  it("anexar a Cotação feita fora relê o valor, que deixa de ser preliminar (§199)", async () => {
    const { wrapper, invalidou } = ambiente()
    vi.mocked(cliente.anexarVersaoExterna).mockResolvedValue({ revisao: 1 } as never)
    const { result } = renderHook(() => useAnexarVersaoExterna(PROCESSO), { wrapper })
    result.current.mutate({ tipo: "Cotação", arquivo: new File(["%PDF"], "cotacao.pdf") })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    for (const queryKey of [
      chaves.valorDaContratacao(PROCESSO),
      chaves.precoDeReferencia(PROCESSO),
      chaves.conferenciaDaPesquisa(PROCESSO),
    ]) {
      expect(invalidou).toHaveBeenCalledWith({ queryKey })
    }
  })

  it("a recusa do anexo também relê o espaço: ela pode vir de um envio de outra pessoa", async () => {
    const { wrapper, invalidou } = ambiente()
    vi.mocked(cliente.anexarVersaoExterna).mockRejectedValue(new Error("Sem espaço"))
    const { result } = renderHook(() => useAnexarVersaoExterna(PROCESSO), { wrapper })
    result.current.mutate({ tipo: "ETP", arquivo: new File(["%PDF"], "etp.pdf") })

    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(invalidou.mock.calls.map((c) => JSON.stringify(c[0]?.queryKey))).toEqual([JSON.stringify(["espaco-externo"])])
  })

  it("enviar os da incorporação passa o processo recém-criado, os documentos e de onde retomar", async () => {
    const { wrapper } = ambiente()
    const resultado = { enviados: { ETP: 1 }, falhas: {} }
    vi.mocked(cliente.enviarDocumentosDoIncorporado).mockResolvedValue(resultado)
    const documentos = { dfds: [], secretariaId: "s1", versoes: { ETP: [{ arquivo: new File(["%PDF"], "etp.pdf") }] } }
    const { result } = renderHook(() => useEnviarDocumentosDoIncorporado(), { wrapper })
    result.current.mutate({ processoId: PROCESSO, documentos, jaEnviados: { TR: 2 } })

    await waitFor(() => expect(result.current.data).toEqual(resultado))
    expect(cliente.enviarDocumentosDoIncorporado).toHaveBeenCalledWith(PROCESSO, documentos, { TR: 2 })
  })

  it("depois do envio, mesmo com falha, o espaço do órgão, as versões, os DFDs e as outras peças são lidos de novo", async () => {
    const { wrapper, invalidou } = ambiente()
    vi.mocked(cliente.enviarDocumentosDoIncorporado).mockRejectedValue(new Error("Sem rede"))
    const { result } = renderHook(() => useEnviarDocumentosDoIncorporado(), { wrapper })
    result.current.mutate({ processoId: PROCESSO, documentos: { dfds: [], secretariaId: "s1", versoes: {} } })

    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(invalidou.mock.calls.map((c) => JSON.stringify(c[0]?.queryKey))).toEqual([
      JSON.stringify(["espaco-externo"]),
      JSON.stringify(chaves.versoesExternas(PROCESSO)),
      JSON.stringify(chaves.dfds(PROCESSO)),
      JSON.stringify(chaves.outrasPecas(PROCESSO)),
    ])
  })
})

describe("o número da peça (ADR-109 do back-end)", () => {
  it("corrige e recarrega a lista, a trilha, a situação da versão 0 e a errata do processo", async () => {
    const { wrapper, invalidou } = ambiente()
    vi.mocked(cliente.definirNumeroDaPeca).mockResolvedValue({} as never)
    const { result } = renderHook(() => useDefinirNumeroDaPeca(PROCESSO), { wrapper })
    result.current.mutate({ tipo: "TR", revisao: 2, peca: "17" })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(cliente.definirNumeroDaPeca).toHaveBeenCalledWith(PROCESSO, "TR", 2, "17")
    expect(invalidou.mock.calls.map((c) => JSON.stringify(c[0]?.queryKey))).toEqual([
      JSON.stringify(chaves.versoesExternas(PROCESSO)),
      JSON.stringify(chaves.trilha(PROCESSO)),
      JSON.stringify(["versao-zero", PROCESSO]),
      JSON.stringify(["comparacao-versoes", PROCESSO]),
    ])
  })

  it("a recusa não recarrega nada", async () => {
    const { wrapper, invalidou } = ambiente()
    vi.mocked(cliente.definirNumeroDaPeca).mockRejectedValue(new Error("O processo está encerrado."))
    const { result } = renderHook(() => useDefinirNumeroDaPeca(PROCESSO), { wrapper })
    result.current.mutate({ tipo: "TR", revisao: 2, peca: "17" })

    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(invalidou).not.toHaveBeenCalled()
  })
})

describe("o espaço dos documentos de fora", () => {
  it("lê o espaço da entidade, sob a chave dela", async () => {
    const { wrapper } = ambiente()
    vi.mocked(cliente.lerEspacoExterno).mockResolvedValue(ESPACO)
    const { result } = renderHook(() => useEspacoExterno(ENTIDADE), { wrapper })
    await waitFor(() => expect(result.current.data).toEqual(ESPACO))
    expect(cliente.lerEspacoExterno).toHaveBeenCalledWith(ENTIDADE)
    expect(chaves.espacoExterno(ENTIDADE)).toEqual(["espaco-externo", ENTIDADE])
  })

  it("sem entidade, não pergunta nada", () => {
    const { wrapper } = ambiente()
    vi.mocked(cliente.lerEspacoExterno).mockClear()
    const { result } = renderHook(() => useEspacoExterno(""), { wrapper })
    expect(result.current.fetchStatus).toBe("idle")
    expect(cliente.lerEspacoExterno).not.toHaveBeenCalled()
  })

  it("definir manda os megabytes e recarrega o espaço daquela entidade", async () => {
    const { wrapper, invalidou } = ambiente()
    vi.mocked(cliente.definirEspacoExterno).mockResolvedValue({ ...ESPACO, teto: 262_144_000, definido: true })
    const { result } = renderHook(() => useDefinirEspacoExterno(), { wrapper })
    result.current.mutate({ entidadeId: ENTIDADE, megabytes: 250 })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(cliente.definirEspacoExterno).toHaveBeenCalledWith(ENTIDADE, 250)
    expect(invalidou.mock.calls.map((c) => JSON.stringify(c[0]?.queryKey))).toEqual([
      JSON.stringify(chaves.espacoExterno(ENTIDADE)),
    ])
  })
})
