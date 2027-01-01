/**
 * Os itens da pesquisa de preços como a tela os lista (§218): cada um com a sua situação, e os que têm pendência
 * primeiro. Nada aqui calcula preço nem decide regra: quem aponta é o servidor da API.
 */
import type { ConferenciaDaPesquisa } from "@/lib/api/conferencia-da-pesquisa-client"
import { achadosDasRegras, menosQueOMinimo } from "@/lib/dominio/conferencia-da-pesquisa"
import { pedeMaisPrecos, type ItemPesquisado } from "@/lib/dominio/pesquisa-de-precos"
import { formatPrecoUnitario } from "@/lib/format"

export interface ItemDaLista {
  itemId: string
  item: string
  /** Nulo no item que ainda não tem preço coletado. */
  pesquisado: ItemPesquisado | null
}

/** Os itens com preço e, depois deles, os que se cotam e ainda não têm nenhum. */
export function itensDaLista(
  pesquisados: readonly ItemPesquisado[],
  cotados: readonly { id: string; descricao: string }[],
): ItemDaLista[] {
  const comPreco = new Set(pesquisados.map(({ itemId }) => itemId))
  return [
    ...pesquisados.map((pesquisado) => ({ itemId: pesquisado.itemId, item: pesquisado.item, pesquisado })),
    ...cotados.filter(({ id }) => !comPreco.has(id)).map(({ id, descricao }) => ({ itemId: id, item: descricao, pesquisado: null })),
  ]
}

export interface SituacaoDoItem {
  rotulo: string
  pendente: boolean
}

/** O que o item pede agora, dito uma vez: a primeira pendência dele, na ordem em que se resolve. */
export function situacaoDoItem(
  { itemId, pesquisado }: ItemDaLista,
  regras: readonly string[],
  conferencia?: ConferenciaDaPesquisa,
): SituacaoDoItem {
  if (pesquisado === null) return { rotulo: "Sem preço", pendente: true }
  if (pesquisado.desconsideradas.length === pesquisado.coletas.length) {
    return { rotulo: "Nenhum preço no cálculo", pendente: true }
  }
  if (pedeMaisPrecos(pesquisado, conferencia)) {
    return { rotulo: `${menosQueOMinimo(conferencia).replace("menos", "Menos")}: justifique`, pendente: true }
  }
  const exame = pesquisado.paraExame.length
  if (exame > 0) return { rotulo: exame === 1 ? "1 preço a examinar" : `${exame} preços a examinar`, pendente: true }
  const aConferir = conferencia
    ? achadosDasRegras(conferencia, regras).some((achado) => achado.itemId === itemId && !achado.justificativa)
    : false
  return aConferir ? { rotulo: "Conferir", pendente: true } : { rotulo: "Pronto", pendente: false }
}

/** Quantos preços o item tem e, com o cálculo do servidor, a mediana deles. */
export function resumoDoItem({ pesquisado }: ItemDaLista): string | undefined {
  if (pesquisado === null) return undefined
  const quantos = pesquisado.coletas.length === 1 ? "1 preço" : `${pesquisado.coletas.length} preços`
  return pesquisado.serie ? `${quantos} · mediana ${formatPrecoUnitario(pesquisado.serie.mediana)}` : quantos
}

/** Os itens que estavam pendentes ao abrir a tela vêm primeiro; a ordem não muda enquanto se resolve. */
export function pendentesPrimeiro<T extends { itemId: string | null }>(itens: readonly T[], pendentes: ReadonlySet<string>): T[] {
  const ordem = ({ itemId }: T) => (itemId !== null && pendentes.has(itemId) ? 0 : 1)
  return itens.toSorted((a, b) => ordem(a) - ordem(b))
}
