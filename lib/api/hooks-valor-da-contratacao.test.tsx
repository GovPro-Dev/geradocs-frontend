import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, renderHook, waitFor } from "@testing-library/react"
import { HttpResponse, http } from "msw"
import type { ReactNode } from "react"
import { describe, expect, it, vi } from "vitest"

import {
  useAtualizarProcesso,
  useDeclararEstimativa,
  useDeclararIndiceDeAtualizacao,
  useExemplosDeMercado,
  useGerarDocumento,
  useValorDaContratacao,
} from "@/lib/api/hooks"
import { processoApi } from "@/lib/teste/fixtures-api"
import { urlDaApi } from "@/lib/teste/handlers"
import { referenciaApi } from "@/lib/teste/preco-de-referencia"
import { servidor } from "@/lib/teste/servidor-msw"
import { comExemplosDeMercado } from "@/lib/teste/valor-da-contratacao"

/** O valor que a capa e os documentos leem é relido sempre que alguma gravação pode mudá-lo (§175). */
const PROCESSO = processoApi.id

function ambiente() {
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  return {
    cliente,
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={cliente}>{children}</QueryClientProvider>
    ),
  }
}

/** Cada leitura devolve um valor maior: a tela mostra o da última. */
function comValorQueMuda() {
  let leituras = 0
  servidor.use(
    http.get(`${urlDaApi}/procurement-processes/:id/contract-value`, () => {
      leituras += 1
      return HttpResponse.json({
        amount: leituras * 1000,
        source: "PRICE_RESEARCH",
        declared: 0,
        declaredDiffers: true,
      })
    }),
  )
}

describe("o valor da contratação nas telas", () => {
  it("é relido quando o valor do processo é editado", async () => {
    comValorQueMuda()
    const { result } = renderHook(
      () => ({ valor: useValorDaContratacao(PROCESSO), gravacao: useAtualizarProcesso() }),
      { wrapper: ambiente().wrapper },
    )
    await waitFor(() => expect(result.current.valor.data?.valor).toBe(1000))
    act(() => result.current.gravacao.mutate({ id: PROCESSO, valorEstimado: "10,00" }))
    await waitFor(() => expect(result.current.valor.data?.valor).toBe(2000))
  })

  it("é relido quando o índice de atualização troca", async () => {
    comValorQueMuda()
    servidor.use(
      http.put(`${urlDaApi}/procurement-processes/:id/price-estimation/update-index`, () =>
        HttpResponse.json(referenciaApi()),
      ),
    )
    const { result } = renderHook(
      () => ({ valor: useValorDaContratacao(PROCESSO), gravacao: useDeclararIndiceDeAtualizacao(PROCESSO) }),
      { wrapper: ambiente().wrapper },
    )
    await waitFor(() => expect(result.current.valor.data?.valor).toBe(1000))
    act(() => result.current.gravacao.mutate("IPCA"))
    await waitFor(() => expect(result.current.valor.data?.valor).toBe(2000))
  })

  it("é relido depois da Cotação concluída, que fixa o valor do processo", async () => {
    comValorQueMuda()
    const { result } = renderHook(
      () => ({ valor: useValorDaContratacao(PROCESSO), geracao: useGerarDocumento() }),
      { wrapper: ambiente().wrapper },
    )
    await waitFor(() => expect(result.current.valor.data?.valor).toBe(1000))
    act(() => result.current.geracao.mutate({ processoId: PROCESSO, tipo: "Cotação" }))
    await waitFor(() => expect(result.current.valor.data?.valor).toBe(2000))
  })

  it("o preço que muda relê as seções da Cotação, que podem ter ficado com o preço antigo, e a lista (§189)", async () => {
    servidor.use(
      http.put(`${urlDaApi}/procurement-processes/:id/price-estimation/update-index`, () =>
        HttpResponse.json(referenciaApi()),
      ),
      http.put(`${urlDaApi}/procurement-processes/:id/price-estimation`, () => HttpResponse.json(processoApi)),
    )
    const { wrapper, cliente } = ambiente()
    const releu = vi.spyOn(cliente, "invalidateQueries")
    const { result } = renderHook(
      () => ({ indice: useDeclararIndiceDeAtualizacao(PROCESSO), forma: useDeclararEstimativa() }),
      { wrapper },
    )
    const relidas = () => releu.mock.calls.map(([filtro]) => filtro?.queryKey)
    for (const gravar of [
      () => result.current.indice.mutateAsync("INPC"),
      () => result.current.forma.mutateAsync({ processoId: PROCESSO, metodo: "media" }),
    ]) {
      releu.mockClear()
      await act(async () => void (await gravar()))
      expect(relidas()).toContainEqual(["secoes", PROCESSO, "Cotação"])
      expect(relidas()).toContainEqual(["processos"])
    }
  })

  it("sem processo aberto nada é pedido, e os exemplos vêm prontos para a seção", async () => {
    comExemplosDeMercado(1, "tabela")
    const { result } = renderHook(
      () => ({ vazio: useExemplosDeMercado(""), exemplos: useExemplosDeMercado(PROCESSO) }),
      { wrapper: ambiente().wrapper },
    )
    await waitFor(() => expect(result.current.exemplos.data).toEqual({ quantidade: 1, texto: "tabela" }))
    expect(result.current.vazio.fetchStatus).toBe("idle")
  })
})
