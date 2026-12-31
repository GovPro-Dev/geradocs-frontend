import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, renderHook, waitFor } from "@testing-library/react"
import { HttpResponse, http } from "msw"
import type { ReactNode } from "react"
import { describe, expect, it } from "vitest"

import {
  useAlternativasDeMercado,
  useBuscaDePrecos,
  useCnpjsDoOrgao,
  useExemplosDeMercado,
  useOrigensDasAlternativas,
  useSalvarCnpjsDoOrgao,
  useTrocarMunicipioDeReferencia,
  useUsarComoAlternativa,
} from "@/lib/api/hooks"
import { urlDaApi } from "@/lib/teste/handlers"
import { servidor } from "@/lib/teste/servidor-msw"

/** As Atas e as compras do órgão nos hooks da tela (§182): quando saem e o que mandam reler. */
const PROCESSO = "3f2b1a00-1111-4222-8333-444455556666"
const ITEM = "a1b2c3d4-0000-4111-8222-333344445555"

function ambiente() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } },
  })
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  )
  return wrapper
}

const origem = {
  alternativeId: "alt-1",
  kind: "PREVIOUS_PURCHASE",
  purchaseControlNumber: "11320964000133-1-000050/2026",
  buyerName: "MUNICIPIO DE TESTE",
  purchaseLink: "https://pncp.gov.br/app/editais/11320964000133/2026/50",
  checkStatus: "CONFIRMED",
  checkedAt: "2026-12-23T12:00:00Z",
  items: [],
  notices: [],
}

describe("CNPJs do órgão", () => {
  it("só são lidos quando ligados; a troca vale na hora e relê a busca em tela", async () => {
    let buscas = 0
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/items/:item/similar-purchases`, () => {
        buscas += 1
        return HttpResponse.json({
          item: { id: ITEM, description: "Gás" },
          query: "gás",
          terms: ["gas"],
          termsRequired: 1,
          triageAvailable: false,
          index: { state: "READY" },
          totalCandidates: 0,
          candidates: [],
        })
      }),
      http.put(`${urlDaApi}/price-search/own-buyers`, () =>
        HttpResponse.json({ buyers: [{ cnpj: "11320964000133", purchases: 1 }], suggestions: [], max: 60 }),
      ),
    )
    const { result, rerender } = renderHook(
      ({ ligada }: { ligada: boolean }) => ({
        cnpjs: useCnpjsDoOrgao(ligada),
        busca: useBuscaDePrecos(PROCESSO, ITEM, { escopo: "OWN" }, 1),
        salvar: useSalvarCnpjsDoOrgao(),
      }),
      { wrapper: ambiente(), initialProps: { ligada: false } },
    )
    await waitFor(() => expect(buscas).toBe(1))
    expect(result.current.cnpjs.fetchStatus).toBe("idle")
    rerender({ ligada: true })
    await waitFor(() => expect(result.current.cnpjs.data?.informados).toEqual([]))

    await act(() => result.current.salvar.mutateAsync(["11320964000133"]))

    await waitFor(() => expect(result.current.cnpjs.data?.informados).toHaveLength(1))
    await waitFor(() => expect(buscas).toBe(2))
  })

  it("a troca relê as contratações semelhantes do ETP, que dizem quais são do próprio órgão", async () => {
    let texto = "de outros órgãos"
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/market-examples`, () => HttpResponse.json({ count: 1, text: texto })),
      http.put(`${urlDaApi}/price-search/own-buyers`, () => {
        texto = "do próprio órgão"
        return HttpResponse.json({ buyers: [], suggestions: [], max: 60 })
      }),
    )
    const { result } = renderHook(
      () => ({ exemplos: useExemplosDeMercado(PROCESSO), salvar: useSalvarCnpjsDoOrgao() }),
      { wrapper: ambiente() },
    )
    await waitFor(() => expect(result.current.exemplos.data?.texto).toBe("de outros órgãos"))

    await act(() => result.current.salvar.mutateAsync(["11320964000133"]))

    await waitFor(() => expect(result.current.exemplos.data?.texto).toBe("do próprio órgão"))
  })

  it("trocar o município relê as sugestões, que são os órgãos dele", async () => {
    let sugestoes: object[] = []
    servidor.use(
      http.get(`${urlDaApi}/price-search/own-buyers`, () => HttpResponse.json({ buyers: [], suggestions: sugestoes, max: 60 })),
      http.put(`${urlDaApi}/price-search/reference-city`, () => {
        sugestoes = [{ cnpj: "27142058000126", name: "FUNDO DE TESTE", sphere: "M", purchases: 40 }]
        return HttpResponse.json({ city: { code: 3205309, name: "Vitória", uf: "ES" } })
      }),
    )
    const { result } = renderHook(
      () => ({ cnpjs: useCnpjsDoOrgao(true), trocar: useTrocarMunicipioDeReferencia() }),
      { wrapper: ambiente() },
    )
    await waitFor(() => expect(result.current.cnpjs.data?.sugestoes).toEqual([]))

    await act(() => result.current.trocar.mutateAsync(3205309))

    await waitFor(() => expect(result.current.cnpjs.data?.sugestoes).toHaveLength(1))
  })
})

describe("compra como alternativa", () => {
  it("sem processo ou desligada, a origem não é lida", () => {
    const { result } = renderHook(
      () => [useOrigensDasAlternativas("", true), useOrigensDasAlternativas(PROCESSO, false)],
      { wrapper: ambiente() },
    )
    expect(result.current.map((query) => query.fetchStatus)).toEqual(["idle", "idle"])
  })

  it("criada, relê as alternativas e de onde elas saíram", async () => {
    let criada = false
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/alternative-sources`, () => HttpResponse.json(criada ? [origem] : [])),
      http.get(`${urlDaApi}/procurement-processes/:id/market-alternatives`, () =>
        HttpResponse.json(criada ? [{ id: "alt-1", name: "Repetir", description: "x", selected: false }] : []),
      ),
      http.post(`${urlDaApi}/procurement-processes/:id/items/:item/similar-purchases/alternative`, () => {
        criada = true
        return HttpResponse.json(origem, { status: 201 })
      }),
    )
    const { result } = renderHook(
      () => ({
        origens: useOrigensDasAlternativas(PROCESSO, true),
        alternativas: useAlternativasDeMercado(PROCESSO),
        usar: useUsarComoAlternativa(PROCESSO),
      }),
      { wrapper: ambiente() },
    )
    await waitFor(() => expect(result.current.origens.data).toEqual([]))

    await act(() => result.current.usar.mutateAsync({ itemId: ITEM, registro: "r1", ata: null }))

    await waitFor(() => expect(result.current.origens.data).toHaveLength(1))
    await waitFor(() => expect(result.current.alternativas.data).toHaveLength(1))
  })
})
