import type { FaixaDePreco, PrecosDaAlternativa } from "@/lib/api/contratacoes-da-alternativa-client"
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

/** Os itens que podem ter contratação ligada, sem repetir: os que se cotam, os dos DFDs e os da própria alternativa. */
export function itensParaLigar<T extends { id: string }>(...listas: readonly (readonly T[])[]): T[] {
  return [...new Map(listas.flat().toReversed().map((item) => [item.id, item])).values()].toReversed()
}
