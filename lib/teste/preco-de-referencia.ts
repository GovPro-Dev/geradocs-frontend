import { HttpResponse, http } from "msw"

import { urlDaApi } from "@/lib/teste/handlers"
import { servidor } from "@/lib/teste/servidor-msw"

/**
 * O preço de referência como o servidor da API o devolve (§166).
 *
 * <p>O cálculo é do servidor: a tela só o lê. O teste diz o que o servidor devolveu e
 * confere o que a tela mostrou, sem refazer a conta.
 */
export const itemDaReferenciaApi = (extras: Record<string, unknown> = {}) => ({
  itemId: "item-papel-a4",
  description: "Papel A4",
  unit: "RESMA",
  quantity: 100,
  quotes: 3,
  considered: 3,
  series: {
    count: 3,
    lowest: 20,
    highest: 40,
    mean: 30,
    median: 30,
    variationPercent: 100,
    shortSeries: false,
    deviatingQuoteIds: [],
  },
  unitPrice: 30,
  subtotal: 3000,
  pending: null,
  ...extras,
})

/** Um item, três preços, média de R$ 30,00 em 100 resmas: R$ 3.000,00. */
export const referenciaApi = (extras: Record<string, unknown> = {}) => ({
  method: "MEAN",
  items: [itemDaReferenciaApi()],
  total: 3000,
  complete: true,
  ...extras,
})

/** Com preços e sem forma de cálculo declarada: a série existe, o preço de referência não. */
export const referenciaSemMetodoApi = (extras: Record<string, unknown> = {}) => ({
  method: null,
  items: [itemDaReferenciaApi({ unitPrice: null, subtotal: null, pending: "NO_METHOD" })],
  total: 0,
  complete: false,
  ...extras,
})

/**
 * Faz a consulta do preço de referência responder o que o teste diz. Uma função é chamada a
 * cada consulta: serve ao teste em que a resposta muda depois de uma gravação.
 */
export function comPrecoDeReferencia(resposta: object | (() => object)) {
  servidor.use(
    http.get(`${urlDaApi}/procurement-processes/:id/price-reference`, () =>
      HttpResponse.json(typeof resposta === "function" ? resposta() : resposta),
    ),
  )
}
