import type { FaixaDePreco, PrecosDaAlternativa } from "@/lib/api/contratacoes-da-alternativa-client"
import type { AlternativaDeMercado, DemandaConsolidada } from "@/lib/api/procurement-client"
import { formatPrecoUnitario } from "@/lib/format"

/** O que a tela diz das contratações ligadas a uma alternativa do estudo de mercado (§188). */

const CONFERIR = { texto: "Situação a conferir", tom: "neutral" } as const

const SITUACOES: ReadonlyMap<string, { texto: string; tom: "success" | "warning" | "neutral" }> = new Map([
  ["VALID", { texto: "Válida no PNCP", tom: "success" }],
  ["NOT_INFORMED", { texto: "O PNCP não respondeu: confira", tom: "warning" }],
  ["NO_LONGER_VALID", { texto: "Não vale mais, fora da faixa", tom: "warning" }],
])

/** Como está a contratação. A situação antiga, ou a que a tela não conhece, é para conferir. */
export const situacaoDaContratacao = (situacao: string) => SITUACOES.get(situacao) ?? CONFERIR

/** A faixa de um item numa unidade: "R$ 21,00 a R$ 24,90 · 2 contratações". Nula sem valor, com o orçamento sigiloso. */
export function textoDaFaixa({ menor, maior, contratacoes }: FaixaDePreco, comOrigem: boolean): string | null {
  if (menor === null || maior === null) return null
  const valores = menor === maior ? formatPrecoUnitario(menor) : `${formatPrecoUnitario(menor)} a ${formatPrecoUnitario(maior)}`
  const quantas = contratacoes === 1 ? "1 contratação" : `${contratacoes} contratações`
  return `${valores} · ${quantas}${comOrigem ? ", com a de origem" : ""}`
}

/** Se a faixa conta a compra de onde a alternativa nasceu, que a lista não repete. */
export function contaAOrigem({ contratacoes }: PrecosDaAlternativa, faixa: FaixaDePreco): boolean {
  return contratacoes.some(
    ({ id, itemId, unidade, situacao }) =>
      id === null && itemId === faixa.itemId && unidade === faixa.unidade && situacao !== "NO_LONGER_VALID",
  )
}

/**
 * Se a alternativa compra algo que não se cota agora: o item próprio dela, ou o da demanda que outra solução escolhida
 * substituiu. Os da escolhida são os que se cotam.
 */
export function temItemForaDaCotacao(
  { itens, selecionada }: Pick<AlternativaDeMercado, "itens" | "selecionada">,
  demanda: Pick<DemandaConsolidada, "itens" | "itensCotados">,
): boolean {
  const cotados = new Set(demanda.itensCotados.map(({ id }) => id))
  return !selecionada && [...itens, ...demanda.itens].some(({ id }) => !cotados.has(id))
}
