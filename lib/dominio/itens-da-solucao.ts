import type { DemandaConsolidada, ItemConsolidado } from "@/lib/api/procurement-client"
import { tabelaEmTexto } from "@/lib/dominio/tabela"
import { formatNumeroBR, parseValorBR } from "@/lib/format"

/**
 * O que se compra na solução escolhida (§181; ADR-166 do back-end).
 *
 * <p>O DFD pede toner; a solução escolhida pode ser pagar por página impressa. Quem se cota é a página. O que
 * confere a conta e diz o que falta é o servidor da API: a tela mostra.
 */
export interface ItemDaSolucao {
  id: string
  descricao: string
  unidade: string
  quantidade: number
  codigoCatalogo?: string
  /** A conta que leva da quantidade do DFD à do item: "40 × 2.500 = 100.000". */
  conta?: string
  /** Os itens dos DFDs que ele substitui, com o total de quando a conta foi feita. */
  substitui: { itemId: string; descricao: string; total: number; unidade?: string }[]
  /** O que a conta tem a conferir, em frase pronta do servidor da API. */
  avisos: string[]
  /** Os números da conta que não vêm dos DFDs. */
  premissas: string[]
}

/** O que a IA propõe. Sem quantidade, `falta` diz o que informar. */
export interface ItemProposto {
  descricao: string
  unidade: string
  quantidade?: number
  conta?: string
  substitui: string[]
  falta?: string
  /** De onde saiu cada número da conta que não é da demanda. */
  origens?: OrigemDoNumero[]
}

export interface OrigemDoNumero {
  numero: string
  trecho: string
}

/** Uma linha do formulário, como a pessoa a digita. */
export interface LinhaDaSolucao {
  descricao: string
  unidade: string
  quantidade: string
  codigoCatalogo: string
  conta: string
  substitui: string[]
  falta?: string
  origens?: OrigemDoNumero[]
}

export const LINHA_VAZIA: LinhaDaSolucao = {
  descricao: "",
  unidade: "",
  quantidade: "",
  codigoCatalogo: "",
  conta: "",
  substitui: [],
}

/** As linhas do que está gravado. O item do DFD que saiu da demanda não volta marcado: não há o que substituir. */
export function linhasDosItens(itens: readonly ItemDaSolucao[], naDemanda: readonly string[]): LinhaDaSolucao[] {
  return itens.map((item) => ({
    descricao: item.descricao,
    unidade: item.unidade,
    quantidade: formatNumeroBR(item.quantidade),
    codigoCatalogo: item.codigoCatalogo ?? "",
    conta: item.conta ?? "",
    substitui: item.substitui.map((s) => s.itemId).filter((id) => naDemanda.includes(id)),
  }))
}

/** As linhas sem a marca do item que saiu dos DFDs: ela não aparece na tela, e o servidor da API recusaria a lista. */
export function soComItensDaDemanda(linhas: readonly LinhaDaSolucao[], naDemanda: readonly string[]): LinhaDaSolucao[] {
  return linhas.map((linha) => ({ ...linha, substitui: linha.substitui.filter((id) => naDemanda.includes(id)) }))
}

export function linhasDaProposta(itens: readonly ItemProposto[]): LinhaDaSolucao[] {
  return itens.map((item) => ({
    descricao: item.descricao,
    unidade: item.unidade,
    quantidade: item.quantidade == null ? "" : formatNumeroBR(item.quantidade),
    codigoCatalogo: "",
    conta: item.conta ?? "",
    substitui: item.substitui,
    ...(item.falta ? { falta: item.falta } : {}),
    ...(item.origens ? { origens: item.origens } : {}),
  }))
}

/** Por que ainda não dá para salvar; nulo quando dá. A lista vazia salva: volta a cotar os itens dos DFDs. */
export function oQueFaltaNasLinhas(linhas: readonly LinhaDaSolucao[]): string | null {
  for (const [posicao, linha] of linhas.entries()) {
    const qual = linhas.length === 1 ? "do item" : `do item ${posicao + 1}`
    if (linha.descricao.trim() === "") return `Informe a descrição ${qual}.`
    if (linha.unidade.trim() === "") return `Informe a unidade ${qual}.`
    if (parseValorBR(linha.quantidade) <= 0) return `Informe a quantidade ${qual}.`
  }
  return null
}

type DemandaECompra = Pick<DemandaConsolidada, "itens" | "itensCotados">

/** Os itens dos DFDs que a solução escolhida substitui: seguem na demanda e não se cotam. */
export function itensSubstituidos({ itens, itensCotados }: DemandaECompra): ReadonlySet<string> {
  const cotados = new Set(itensCotados.map((item) => item.id))
  return new Set(itens.map((item) => item.id).filter((id) => !cotados.has(id)))
}

/**
 * O que se cota e os DFDs não pediram assim. O item da solução pode ser também item de um DFD, com o mesmo id e
 * outra quantidade: vale a dela.
 */
export function cotadosDaSolucao({ itens, itensCotados }: DemandaECompra): ItemConsolidado[] {
  const pedido = new Map(itens.map((item) => [item.id, item.total]))
  return itensCotados.filter((item) => pedido.get(item.id) !== item.total)
}

/** Se a solução escolhida compra outra coisa que não a demanda dos DFDs. */
export function compraDifereDaDemanda(demanda: DemandaECompra): boolean {
  return itensSubstituidos(demanda).size > 0 || cotadosDaSolucao(demanda).length > 0
}

/** Um item do que se compra. `quantidade` é nula quando as secretarias o pediram em unidades diferentes. */
export interface ItemDaCompra {
  descricao: string
  quantidade: number | null
  unidade: string
  noLugarDe: string
  conta: string
}

/** Tudo o que se compra: os itens dos DFDs que continuam e os da solução, estes com o que substituem e a conta. */
export function itensDaCompra(
  daSolucao: readonly ItemDaSolucao[],
  cotados: readonly ItemConsolidado[],
): ItemDaCompra[] {
  return cotados.map((cotado) => {
    const item = daSolucao.find((candidato) => candidato.id === cotado.id)
    return {
      descricao: cotado.descricao,
      quantidade: cotado.somavel ? cotado.total : null,
      unidade: cotado.unidade,
      noLugarDe: item?.substitui.map((s) => s.descricao).join(", ") ?? "",
      conta: item?.conta ?? "",
    }
  })
}

/** A solução na memória das quantidades do ETP e do TR: tudo o que se compra, com a conta do que mudou. */
export function conversaoDaSolucao(nome: string, compra: readonly ItemDaCompra[]): string {
  return [
    `Na solução escolhida (${nome}), as quantidades a contratar são:`,
    tabelaEmTexto([
      ["Item", "Quantidade", "Unidade", "No lugar de", "Conta"],
      ...compra.map((item) => [
        item.descricao,
        ...(item.quantidade === null ? ["não somável", ""] : [formatNumeroBR(item.quantidade), item.unidade]),
        item.noLugarDe,
        item.conta,
      ]),
    ]),
  ].join("\n")
}
