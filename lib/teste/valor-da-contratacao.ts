import { HttpResponse, http } from "msw"

import { urlDaApi } from "@/lib/teste/handlers"
import { servidor } from "@/lib/teste/servidor-msw"

/** O valor da contratação, o sigilo e os exemplos de mercado como o servidor da API os devolve (§175). */

export function comValorDaContratacao(
  amount: number,
  source: "DECLARED" | "NONE" | "PRICE_RESEARCH",
  extras: { preliminary?: boolean } = {},
) {
  servidor.use(
    http.get(`${urlDaApi}/procurement-processes/:id/contract-value`, () =>
      HttpResponse.json({ amount, source, declared: amount, declaredDiffers: false, preliminary: false, ...extras }),
    ),
  )
}

export const sigiloApi = (reason: string) => ({
  confidential: true,
  reason,
  author: "Servidora de Compras",
  decidedAt: "2026-12-23T12:00:00Z",
})

/** O sigilo do processo, que muda com as gravações. Devolve os corpos gravados; `null` é a retirada. */
export function comOrcamentoSigiloso(inicial: string | null = "Mercado concentrado.") {
  let atual = inicial
  const gravacoes: Array<string | null> = []
  const rota = `${urlDaApi}/procurement-processes/:id/confidential-budget`
  const resposta = () => HttpResponse.json(atual === null ? { confidential: false } : sigiloApi(atual))
  servidor.use(
    http.get(rota, resposta),
    http.put(rota, async ({ request }) => {
      atual = ((await request.json()) as { reason: string }).reason
      gravacoes.push(atual)
      return resposta()
    }),
    http.delete(rota, () => {
      atual = null
      gravacoes.push(null)
      return resposta()
    }),
  )
  return gravacoes
}

export function comExemplosDeMercado(count: number, text: string) {
  servidor.use(
    http.get(`${urlDaApi}/procurement-processes/:id/market-examples`, () => HttpResponse.json({ count, text })),
  )
}
