import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, renderHook, waitFor } from "@testing-library/react"
import { HttpResponse, http } from "msw"
import type { ReactNode } from "react"
import { beforeEach, describe, expect, it, vi } from "vitest"

import {
  useAtualizarAlternativaDeMercado,
  useAtualizarDotacao,
  useDeclararDotacao,
  useRegistrarAlternativaDeMercado,
  useRemoverAlternativaDeMercado,
  useRemoverDfd,
  useRemoverDotacao,
  useProporItensDaSolucao,
  useSalvarItensDaSolucao,
} from "@/lib/api/hooks"
import { processoApi } from "@/lib/teste/fixtures-api"
import { urlDaApi } from "@/lib/teste/handlers"
import { servidor } from "@/lib/teste/servidor-msw"

/** A demanda, a dotação e a solução que mudam relêem os avisos dos documentos que citam o dado antigo (§177). */
const PROCESSO = processoApi.id
const RAIZ = `${urlDaApi}/procurement-processes/:id`

function ambiente() {
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  const invalidou = vi.spyOn(cliente, "invalidateQueries")
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={cliente}>{children}</QueryClientProvider>
  )
  return { invalidou, wrapper }
}

const CREDITO = {
  id: "d1", budgetUnit: "Educação", workProgram: "12.361", expenseNature: "3.3.90.30", resourceSource: "1500",
  ledgerCode: "357", fiscalYear: 2027, amount: 9000, declaredAt: "2026-12-23T12:00:00Z",
}
const SOLUCAO = {
  id: "s1", name: "Locação", description: "Locação mensal", advantages: null, disadvantages: null,
  sourceReference: null, selected: true, createdAt: "2026-12-23T12:00:00Z", updatedAt: "2026-12-23T12:00:00Z",
}
const DADOS_DA_SOLUCAO = {
  nome: "Locação", descricao: "Locação mensal", selecionada: true,
}
const DADOS_DA_DOTACAO = {
  unidadeOrcamentaria: "Educação", programaDeTrabalho: "12.361", naturezaDaDespesa: "3.3.90.30", fonteDeRecurso: "1500",
  ficha: "357", exercicio: 2027, valor: "9.000,00",
}

beforeEach(() => {
  servidor.use(
    http.post(`${RAIZ}/budget-appropriations`, () => HttpResponse.json(CREDITO, { status: 201 })),
    http.put(`${RAIZ}/budget-appropriations/:d`, () => HttpResponse.json(CREDITO)),
    http.delete(`${RAIZ}/budget-appropriations/:d`, () => new HttpResponse(null, { status: 204 })),
    http.post(`${RAIZ}/market-alternatives`, () => HttpResponse.json(SOLUCAO, { status: 201 })),
    http.put(`${RAIZ}/market-alternatives/:a`, () => HttpResponse.json(SOLUCAO)),
    http.put(`${RAIZ}/market-alternatives/:a/items`, () => HttpResponse.json(SOLUCAO)),
    http.post(`${RAIZ}/market-alternatives/:a/items/proposal`, () => HttpResponse.json({ items: [] })),
    http.delete(`${RAIZ}/market-alternatives/:a`, () => new HttpResponse(null, { status: 204 })),
    http.delete(`${RAIZ}/dfds/:d`, () => new HttpResponse(null, { status: 204 })),
  )
})

describe("o que muda no processo relê os avisos dos documentos", () => {
  it.each([
    ["dotação declarada", () => { const m = useDeclararDotacao(PROCESSO); return () => m.mutateAsync(DADOS_DA_DOTACAO) }],
    ["dotação corrigida", () => {
      const m = useAtualizarDotacao(PROCESSO)
      return () => m.mutateAsync({ dotacaoId: "d1", dados: DADOS_DA_DOTACAO })
    }],
    ["dotação retirada", () => { const m = useRemoverDotacao(PROCESSO); return () => m.mutateAsync("d1") }],
    ["solução registrada", () => {
      const m = useRegistrarAlternativaDeMercado(PROCESSO)
      return () => m.mutateAsync(DADOS_DA_SOLUCAO)
    }],
    ["solução corrigida", () => {
      const m = useAtualizarAlternativaDeMercado(PROCESSO)
      return () => m.mutateAsync({ id: "s1", dados: DADOS_DA_SOLUCAO })
    }],
    ["solução retirada", () => { const m = useRemoverAlternativaDeMercado(PROCESSO); return () => m.mutateAsync("s1") }],
    ["itens da solução", () => {
      const m = useSalvarItensDaSolucao(PROCESSO)
      return () => m.mutateAsync({ alternativaId: "s1", linhas: [] })
    }],
    ["DFD retirado", () => { const m = useRemoverDfd(PROCESSO); return () => m.mutateAsync("f1") }],
  ] as [string, () => () => Promise<unknown>][])("%s", async (_nome, usar) => {
    const { invalidou, wrapper } = ambiente()
    const { result } = renderHook(usar, { wrapper })
    await act(async () => {
      await result.current()
    })
    await waitFor(() => expect(invalidou).toHaveBeenCalledWith({ queryKey: ["avisos-do-documento", PROCESSO] }))
  })

  it("a solução que muda relê o que se cota e o preço; a proposta da IA não relê nada (decisão 181)", async () => {
    const { invalidou, wrapper } = ambiente()
    const { result } = renderHook(
      () => ({ salvar: useSalvarItensDaSolucao(PROCESSO), propor: useProporItensDaSolucao(PROCESSO) }),
      { wrapper },
    )
    await act(async () => {
      expect(await result.current.propor.mutateAsync("s1")).toEqual({ itens: [], avisos: [] })
    })
    const relidas = () => invalidou.mock.calls.map(([filtro]) => JSON.stringify(filtro?.queryKey))
    expect(relidas().some((chave) => chave.includes(PROCESSO))).toBe(false)
    await act(async () => {
      await result.current.salvar.mutateAsync({ alternativaId: "s1", linhas: [] })
    })
    for (const chave of ["consolidacao-demanda", "alternativas", "preco-de-referencia"]) {
      expect(relidas().some((relida) => relida.includes(chave)), chave).toBe(true)
    }
  })

  it("o DFD que muda relê também o limite da dispensa e o painel de caminhos", async () => {
    const { invalidou, wrapper } = ambiente()
    const { result } = renderHook(() => useRemoverDfd(PROCESSO), { wrapper })
    await act(async () => {
      await result.current.mutateAsync("f1")
    })
    const chaves = invalidou.mock.calls.map(([filtro]) => JSON.stringify(filtro?.queryKey))
    expect(chaves.some((chave) => chave.includes("dispensa"))).toBe(true)
    expect(chaves.some((chave) => chave.includes("caminho"))).toBe(true)
  })
})
