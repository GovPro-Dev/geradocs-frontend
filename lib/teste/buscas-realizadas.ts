import { HttpResponse, http } from "msw"

import { urlDaApi } from "@/lib/teste/handlers"
import { servidor } from "@/lib/teste/servidor-msw"

/** Uma busca de preço já feita, como o servidor da API a devolve (§199): o papel, sem nenhum preço achado. */
export const buscaRealizadaApi = (extras: Record<string, unknown> = {}) => ({
  itemId: "item-papel-a4",
  item: "Papel A4",
  source: "COMPRAS_GOV_PRICE_SEARCH",
  sourceLabel: "Compras.gov.br",
  catalogKind: "MATERIAL",
  query: "461819",
  uf: "ES",
  sphere: "MUNICIPAL",
  scope: null,
  from: "2025-12-24",
  to: "2026-12-24",
  state: "ANSWERED",
  found: 0,
  searchedBy: "Ana Souza",
  searchedAt: "2026-12-24T15:00:00Z",
  ...extras,
})

/** Faz a rota das buscas responder o que o teste diz; a função é chamada a cada consulta. */
export function comBuscasRealizadas(resposta: object[] | (() => object[])) {
  servidor.use(
    http.get(`${urlDaApi}/procurement-processes/:id/price-research/searches`, () =>
      HttpResponse.json({ searches: typeof resposta === "function" ? resposta() : resposta }),
    ),
  )
}
