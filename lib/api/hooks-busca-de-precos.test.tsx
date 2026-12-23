import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, renderHook, waitFor } from "@testing-library/react"
import { HttpResponse, http } from "msw"
import type { ReactNode } from "react"
import { describe, expect, it, vi } from "vitest"

import {
  useBuscaDePrecos,
  useColetasDoProcesso,
  useImportarPrecos,
  usePrecoDeReferencia,
  useReconferirOrigem,
  useSugestoesDeCodigo,
  useTriarPrecos,
} from "@/lib/api/hooks"
import { ESPERA_DO_USO_MS } from "@/lib/dominio/busca-de-precos"
import { urlDaApi } from "@/lib/teste/handlers"
import { referenciaApi } from "@/lib/teste/preco-de-referencia"
import { servidor } from "@/lib/teste/servidor-msw"

/**
 * A busca assistida nos hooks da tela (§170).
 *
 * O cliente é o de verdade e o servidor é o MSW. O que se cobra é quando a busca sai, e que a importação e
 * a reconferência não deixem na tela a pesquisa de antes: as coletas, o preço de referência e a busca em
 * tela voltam ao servidor.
 */
const PROCESSO = "3f2b1a00-1111-4222-8333-444455556666"
const ITEM = "a1b2c3d4-0000-4111-8222-333344445555"
const CONSULTA = "c0c0c0c0-0000-4111-8222-333344445555"
const DO_ITEM = `${urlDaApi}/procurement-processes/:id/items/:item`

function ambiente() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } },
  })
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  )
  return { wrapper }
}

const buscaApi = (extras: Record<string, unknown> = {}) => ({
  queryId: CONSULTA,
  item: { id: ITEM, description: "Papel A4", unit: "RESMA" },
  catalog: { kind: "MATERIAL", code: "461819", fromItem: false, known: true },
  from: "2025-12-22",
  to: "2026-12-22",
  triageAvailable: false,
  sources: [],
  page: 0,
  size: 500,
  totalCandidates: 0,
  candidates: [],
  ...extras,
})

/** A rota da busca, contando os pedidos. */
function comBusca() {
  const pedidos: string[] = []
  servidor.use(
    http.get(`${DO_ITEM}/public-prices`, ({ request, params }) => {
      pedidos.push(`${String(params.item)}?${new URL(request.url).searchParams.get("catalogCode")}`)
      return HttpResponse.json(buscaApi({ totalCandidates: pedidos.length }))
    }),
  )
  return pedidos
}

/** As leituras que a importação manda refazer, contando as consultas de cada uma. */
function comAPesquisa() {
  const consultas = { coletas: 0, referencia: 0, trilha: 0 }
  servidor.use(
    http.get(`${urlDaApi}/procurement-processes/:id/price-quotes`, () => {
      consultas.coletas += 1
      return HttpResponse.json([])
    }),
    http.get(`${urlDaApi}/procurement-processes/:id/price-reference`, () => {
      consultas.referencia += 1
      return HttpResponse.json(referenciaApi())
    }),
  )
  return consultas
}

describe("busca de preços", () => {
  it("não sai sem filtros nem sem item; sai com os dois, e de novo a cada vez", async () => {
    const pedidos = comBusca()
    const { wrapper } = ambiente()
    const { result, rerender } = renderHook(
      (props: { item: string; codigo: string | null; vez: number }) =>
        useBuscaDePrecos(PROCESSO, props.item, props.codigo ? { codigo: props.codigo } : null, props.vez),
      { wrapper, initialProps: { item: ITEM, codigo: null as string | null, vez: 0 } },
    )

    expect(result.current.fetchStatus).toBe("idle")
    rerender({ item: "", codigo: "461819", vez: 1 })
    expect(result.current.fetchStatus).toBe("idle")
    expect(pedidos).toEqual([])

    rerender({ item: ITEM, codigo: "461819", vez: 1 })
    await waitFor(() => expect(result.current.data?.total).toBe(1))
    expect(result.current.data?.consulta).toBe(CONSULTA)

    // O mesmo filtro, outra vez: o clique em Buscar volta ao servidor.
    rerender({ item: ITEM, codigo: "461819", vez: 2 })
    await waitFor(() => expect(result.current.data?.total).toBe(2))
    expect(pedidos).toEqual([`${ITEM}?461819`, `${ITEM}?461819`])
  })

  it("a recusa do servidor não é tentada de novo", async () => {
    let pedidos = 0
    servidor.use(
      http.get(`${DO_ITEM}/public-prices`, () => {
        pedidos += 1
        return HttpResponse.json({ status: 400, detail: "Informe se o código é de material ou de serviço." }, { status: 400 })
      }),
    )
    const { wrapper } = ambiente()
    const { result } = renderHook(() => useBuscaDePrecos(PROCESSO, ITEM, { codigo: "99" }, 1), { wrapper })

    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(pedidos).toBe(1)
  })
})

describe("sugestões de código", () => {
  it("só sai quando ligada e com item, com o texto procurado", async () => {
    const pedidos: string[] = []
    servidor.use(
      http.get(`${DO_ITEM}/catalog-suggestions`, ({ request }) => {
        pedidos.push(new URL(request.url).search)
        return HttpResponse.json({ query: "x", items: [], mirror: [{ kind: "MATERIAL", items: 10 }] })
      }),
    )
    const { wrapper } = ambiente()
    const { result, rerender } = renderHook(
      (props: { item: string; texto: string; ligada: boolean }) =>
        useSugestoesDeCodigo(PROCESSO, props.item, props.texto, props.ligada),
      { wrapper, initialProps: { item: ITEM, texto: "", ligada: false } },
    )

    expect(result.current.fetchStatus).toBe("idle")
    rerender({ item: "", texto: "", ligada: true })
    expect(result.current.fetchStatus).toBe("idle")

    rerender({ item: ITEM, texto: "", ligada: true })
    await waitFor(() => expect(result.current.data?.catalogoCarregado).toBe(true))
    rerender({ item: ITEM, texto: "papel sulfite", ligada: true })
    await waitFor(() => expect(pedidos).toEqual(["", "?query=papel+sulfite"]))
  })
})

describe("sugestão de código com a base pública ainda respondendo", () => {
  it("relê sozinha enquanto o uso está pendente, e para quando ele chega", async () => {
    const respostas = [true, true, false]
    let pedidos = 0
    servidor.use(
      http.get(`${DO_ITEM}/catalog-suggestions`, () => {
        const pendente = respostas[Math.min(pedidos, respostas.length - 1)]
        pedidos += 1
        return HttpResponse.json({
          query: "x",
          items: [],
          usagePending: pendente,
          mirror: [{ kind: "MATERIAL", items: 347425 }],
        })
      }),
    )
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"], shouldAdvanceTime: true })
    try {
      const { wrapper } = ambiente()
      const { result } = renderHook(() => useSugestoesDeCodigo(PROCESSO, ITEM, "", true), { wrapper })

      await waitFor(() => expect(result.current.data?.usoPendente).toBe(true))
      expect(pedidos).toBe(1)
      // Antes do intervalo nada sai.
      await act(async () => {
        await vi.advanceTimersByTimeAsync(ESPERA_DO_USO_MS - 500)
      })
      expect(pedidos).toBe(1)

      await act(async () => {
        await vi.advanceTimersByTimeAsync(600)
      })
      await waitFor(() => expect(pedidos).toBe(2))
      await act(async () => {
        await vi.advanceTimersByTimeAsync(ESPERA_DO_USO_MS + 100)
      })
      await waitFor(() => expect(result.current.data?.usoPendente).toBe(false))
      expect(pedidos).toBe(3)

      // Com o uso completo a tela para de perguntar.
      await act(async () => {
        await vi.advanceTimersByTimeAsync(ESPERA_DO_USO_MS * 3)
      })
      expect(pedidos).toBe(3)
    } finally {
      vi.useRealTimers()
    }
  })
})

describe("importar os preços escolhidos", () => {
  it("relê as coletas, o preço de referência e a busca em tela", async () => {
    const consultas = comAPesquisa()
    const buscas = comBusca()
    const corpos: unknown[] = []
    servidor.use(
      http.post(`${DO_ITEM}/public-prices/import`, async ({ request }) => {
        corpos.push(await request.json())
        return HttpResponse.json({ imported: [{ id: "coleta" }], refused: [] })
      }),
    )
    const { wrapper } = ambiente()
    const { result } = renderHook(
      () => ({
        coletas: useColetasDoProcesso(PROCESSO),
        referencia: usePrecoDeReferencia(PROCESSO),
        busca: useBuscaDePrecos(PROCESSO, ITEM, { codigo: "461819" }, 1),
        importar: useImportarPrecos(PROCESSO),
      }),
      { wrapper },
    )
    await waitFor(() => expect(result.current.busca.isSuccess).toBe(true))
    await waitFor(() => expect(result.current.coletas.isSuccess && result.current.referencia.isSuccess).toBe(true))
    expect([consultas.coletas, consultas.referencia, buscas.length]).toEqual([1, 1, 1])

    act(() =>
      result.current.importar.mutate({
        itemId: ITEM,
        consulta: CONSULTA,
        escolhidos: [{ registro: "9869147", equivalenciaDeclarada: true }],
      }),
    )

    await waitFor(() => expect(result.current.importar.data).toEqual({ importados: 1, recusas: [], falha: null }))
    expect(corpos).toEqual([
      { queryId: CONSULTA, candidates: [{ recordId: "9869147", unitEquivalenceDeclared: true }] },
    ])
    await waitFor(() => expect([consultas.coletas, consultas.referencia, buscas.length]).toEqual([2, 2, 2]))
  })
})

describe("marcas da IA e reconferência", () => {
  it("a triagem vai com a consulta e os registros, e devolve o estado", async () => {
    let corpo: unknown = null
    let soltar = () => {}
    const segura = new Promise<void>((resolver) => {
      soltar = resolver
    })
    servidor.use(
      http.post(`${DO_ITEM}/public-prices/triage`, async ({ request }) => {
        corpo = await request.json()
        await segura
        return HttpResponse.json({ state: "DISABLED", message: "A triagem está desligada.", verdicts: [] })
      }),
    )
    const { wrapper } = ambiente()
    const { result } = renderHook(() => useTriarPrecos(PROCESSO), { wrapper })

    expect(result.current.triando).toBe(false)
    let resposta: Promise<unknown> = Promise.resolve()
    act(() => {
      resposta = result.current.triar({ itemId: ITEM, consulta: CONSULTA, registros: ["1", "2"] })
    })

    // Em curso enquanto a resposta não chega, e livre de novo depois dela.
    await waitFor(() => expect(result.current.triando).toBe(true))
    soltar()
    await expect(resposta).resolves.toEqual({
      estado: "DISABLED",
      mensagem: "A triagem está desligada.",
      vereditos: {},
    })
    await waitFor(() => expect(result.current.triando).toBe(false))
    expect(corpo).toEqual({ queryId: CONSULTA, recordIds: ["1", "2"] })
  })

  it("reconferir relê as coletas e o preço de referência", async () => {
    const consultas = comAPesquisa()
    const pedidos: string[] = []
    servidor.use(
      http.put(`${urlDaApi}/procurement-processes/:id/price-quotes/:coleta/origin-check`, ({ params }) => {
        pedidos.push(String(params.coleta))
        return HttpResponse.json({ id: "coleta-1" })
      }),
    )
    const { wrapper } = ambiente()
    const { result } = renderHook(
      () => ({
        coletas: useColetasDoProcesso(PROCESSO),
        referencia: usePrecoDeReferencia(PROCESSO),
        reconferir: useReconferirOrigem(PROCESSO),
      }),
      { wrapper },
    )
    await waitFor(() => expect(result.current.coletas.isSuccess && result.current.referencia.isSuccess).toBe(true))

    act(() => result.current.reconferir.mutate("coleta-1"))

    await waitFor(() => expect([consultas.coletas, consultas.referencia]).toEqual([2, 2]))
    expect(pedidos).toEqual(["coleta-1"])
  })
})
