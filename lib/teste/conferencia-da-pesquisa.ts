import { HttpResponse, http } from "msw"

import { conferenciaNeutraApi, urlDaApi } from "@/lib/teste/handlers"
import { servidor } from "@/lib/teste/servidor-msw"

/**
 * A conferência da pesquisa de preços e a norma da entidade como o servidor da API as devolve (§172).
 *
 * <p>As regras são do servidor: o teste diz o que ele devolveu e confere o que a tela mostrou.
 */
export const parametrosDaIn65Api = conferenciaNeutraApi.norm.parameters

export const normaQueValeApi = (extras: Record<string, unknown> = {}) => ({ ...conferenciaNeutraApi.norm, ...extras })

/** Os oito elementos; os pendentes vão pelo número. O VIII só se aplica com pesquisa direta. */
export const elementosApi = (pendentes: string[] = [], comPesquisaDireta = false) =>
  conferenciaNeutraApi.elements.map((elemento) => ({
    ...elemento,
    applicable: elemento.number !== "VIII" || comPesquisaDireta,
    pending: pendentes.includes(String(elemento.number)),
  }))

/** Um achado: por padrão, o item abaixo do mínimo de preços, em aberto. */
export const achadoApi = (extras: Record<string, unknown> = {}) => ({
  rule: "BELOW_MINIMUM",
  level: "JUSTIFY",
  element: "VI",
  legalBasis: "IN 65/2021, art. 6º, § 5º",
  itemId: "item-papel-a4",
  item: "Papel A4",
  message: "2 preços considerados; a norma pede ao menos 3. Busque mais preços ou justifique.",
  open: true,
  justification: null,
  ...extras,
})

/** A pesquisa sem nada a resolver, pela IN 65. */
export const conferenciaApi = (extras: Record<string, unknown> = {}) => ({ ...conferenciaNeutraApi, ...extras })

/** A pesquisa com achados em aberto: não conclui. */
export const conferenciaComAchadosApi = (achados: object[], extras: Record<string, unknown> = {}) =>
  conferenciaApi({ canFinalize: false, elements: elementosApi(["VI"]), findings: achados, ...extras })

export const normaDaPesquisaApi = (extras: Record<string, unknown> = {}) => ({
  configured: null,
  effective: normaQueValeApi(),
  ...extras,
})

/** Faz a consulta da conferência responder o que o teste diz; a função é chamada a cada consulta. */
export function comConferenciaDaPesquisa(resposta: object | (() => object)) {
  servidor.use(
    http.get(`${urlDaApi}/procurement-processes/:id/price-research/compliance`, () =>
      HttpResponse.json(typeof resposta === "function" ? resposta() : resposta),
    ),
  )
}

/** A conferência que o servidor não entregou: as seções seguem sem ela. */
export function comConferenciaDaPesquisaEmErro() {
  servidor.use(
    http.get(`${urlDaApi}/procurement-processes/:id/price-research/compliance`, () =>
      HttpResponse.json({ message: "Falha" }, { status: 500 }),
    ),
  )
}

export function comNormaDaPesquisa(resposta: object) {
  servidor.use(http.get(`${urlDaApi}/price-search/research-norm`, () => HttpResponse.json(resposta)))
}
