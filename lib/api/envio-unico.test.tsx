import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, renderHook, waitFor } from "@testing-library/react"
import type { ReactNode } from "react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { mesmoEnvio, type OpcoesDoEnvioUnico, useMutation } from "@/lib/api/envio-unico"

/**
 * O envio repetido (auditoria do plano de processos externos): o duplo clique
 * chamava o `mutate` duas vezes antes de o botão ficar desligado, e o servidor
 * gravava em dobro.
 */
function montar<TVariables>(opcoes: OpcoesDoEnvioUnico<string, Error, TVariables, unknown>) {
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  )
  return renderHook(() => useMutation(opcoes), { wrapper })
}

afterEach(() => onlineManager.setOnline(true))

describe("o envio repetido", () => {
  it("o mesmo envio, em curso, não sai de novo; os avisos da chamada que saiu chegam uma vez", async () => {
    const enviar = vi.fn(async (dados: { objeto: string; documentos: string[] }) => dados.objeto)
    const { result } = montar({ mutationFn: enviar })
    const deuCerto = vi.fn()

    act(() => {
      result.current.mutate({ objeto: "Reforma", documentos: ["ETP", "TR"] }, { onSuccess: deuCerto })
      result.current.mutate({ objeto: "Reforma", documentos: ["ETP", "TR"] }, { onSuccess: deuCerto })
    })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(enviar).toHaveBeenCalledTimes(1)
    expect(deuCerto).toHaveBeenCalledTimes(1)
  })

  it("envio diferente segue, e o que terminou pode sair de novo", async () => {
    const enviar = vi.fn(async (id: string) => id)
    const { result } = montar({ mutationFn: enviar })

    act(() => {
      result.current.mutate("item-1")
      result.current.mutate("item-2")
    })
    await waitFor(() => expect(enviar).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(result.current.isPending).toBe(false))

    act(() => result.current.mutate("item-1"))
    await waitFor(() => expect(enviar).toHaveBeenCalledTimes(3))
  })

  it("sem variáveis, o segundo clique também não sai", async () => {
    const enviar = vi.fn(async () => "feito")
    const { result } = montar<void>({ mutationFn: enviar })

    act(() => {
      result.current.mutate()
      result.current.mutate()
    })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(enviar).toHaveBeenCalledTimes(1)
  })

  it("os avisos da própria mutação seguem valendo", async () => {
    const terminou = vi.fn()
    const { result } = montar({ mutationFn: async (id: string) => id, onSettled: terminou })

    act(() => result.current.mutate("item-1"))

    await waitFor(() => expect(terminou).toHaveBeenCalledTimes(1))
    expect(terminou.mock.calls[0]?.slice(0, 3)).toEqual(["item-1", null, "item-1"])
  })

  it("uma vez só: o que deu certo não sai de novo; o recusado sai", async () => {
    let recusar = true
    const enviar = vi.fn(async (objeto: string) => {
      if (recusar) throw new Error("recusado")
      return objeto
    })
    const { result } = montar({ mutationFn: enviar, umaVezSo: true })

    act(() => result.current.mutate("Reforma"))
    await waitFor(() => expect(result.current.isError).toBe(true))

    recusar = false
    act(() => result.current.mutate("Reforma"))
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(enviar).toHaveBeenCalledTimes(2)

    act(() => result.current.mutate("Reforma"))
    await act(async () => {
      await new Promise((pronto) => setTimeout(pronto, 20))
    })
    expect(enviar).toHaveBeenCalledTimes(2)
  })

  it("sem rede, o envio em espera conta como em curso: o clique repetido não enfileira outro", async () => {
    onlineManager.setOnline(false)
    const enviar = vi.fn(async (objeto: string) => objeto)
    const { result } = montar({ mutationFn: enviar })

    act(() => {
      result.current.mutate("Reforma")
    })
    await waitFor(() => expect(result.current.isPaused).toBe(true))
    act(() => result.current.mutate("Reforma"))

    act(() => onlineManager.setOnline(true))
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(enviar).toHaveBeenCalledTimes(1)
  })
})

describe("o mesmo envio", () => {
  it("valores iguais, inclusive NaN, são o mesmo; diferentes, não", () => {
    expect(mesmoEnvio("a", "a")).toBe(true)
    expect(mesmoEnvio(Number.NaN, Number.NaN)).toBe(true)
    expect(mesmoEnvio(undefined, undefined)).toBe(true)
    expect(mesmoEnvio("a", "b")).toBe(false)
    expect(mesmoEnvio(1, "1")).toBe(false)
    expect(mesmoEnvio(null, {})).toBe(false)
    expect(mesmoEnvio({}, null)).toBe(false)
  })

  it("listas com o mesmo conteúdo, na mesma ordem", () => {
    expect(mesmoEnvio(["ETP", { secao: 1 }], ["ETP", { secao: 1 }])).toBe(true)
    expect(mesmoEnvio(["ETP"], ["ETP", "TR"])).toBe(false)
    expect(mesmoEnvio(["ETP", "TR"], ["TR", "ETP"])).toBe(false)
    expect(mesmoEnvio(["ETP"], { 0: "ETP" })).toBe(false)
    expect(mesmoEnvio({ 0: "ETP" }, ["ETP"])).toBe(false)
  })

  it("objetos com as mesmas chaves e valores, em qualquer ordem e em qualquer nível", () => {
    expect(mesmoEnvio({ a: 1, b: { c: [2] } }, { b: { c: [2] }, a: 1 })).toBe(true)
    expect(mesmoEnvio({ a: 1, b: { c: [2] } }, { a: 1, b: { c: [3] } })).toBe(false)
    expect(mesmoEnvio({ a: 1 }, { a: 1, b: 2 })).toBe(false)
    expect(mesmoEnvio({ a: undefined }, { b: undefined })).toBe(false)
    const semPrototipo = Object.assign(Object.create(null) as Record<string, unknown>, { a: 1 })
    expect(mesmoEnvio(semPrototipo, { a: 1 })).toBe(true)
  })

  it("arquivo e objeto que não é simples só pela mesma referência", () => {
    const arquivo = new File(["conteúdo"], "parecer.pdf", { type: "application/pdf" })
    expect(mesmoEnvio({ arquivo }, { arquivo })).toBe(true)
    expect(mesmoEnvio(arquivo, new File(["conteúdo"], "parecer.pdf", { type: "application/pdf" }))).toBe(false)
    expect(mesmoEnvio(new Date(0), new Date(0))).toBe(false)
  })
})
