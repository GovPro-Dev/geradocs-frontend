/** O que o paginador mostra em cada posição: o número da página ou uma lacuna. */
export type MarcaDePagina = number | "lacuna-antes" | "lacuna-depois"

/**
 * As páginas que o paginador oferece: a primeira, a última e as vizinhas da
 * atual, com uma lacuna onde há mais de uma página escondida.
 *
 * Um botão por página servia a meia dúzia de páginas. O órgão com mais de mil
 * processos tinha quase duzentos botões, que saíam do cartão.
 */
export function paginasVisiveis(atual: number, total: number): MarcaDePagina[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1)
  let inicio = Math.max(2, Math.min(atual - 1, total - 4))
  let fim = Math.min(total - 1, Math.max(atual + 1, 5))
  // Lacuna de uma página só não poupa nada: mostra a página.
  if (inicio === 3) inicio = 2
  if (fim === total - 2) fim = total - 1
  const meio = Array.from({ length: fim - inicio + 1 }, (_, i) => inicio + i)
  return [
    1,
    ...(inicio > 2 ? (["lacuna-antes"] as const) : []),
    ...meio,
    ...(fim < total - 1 ? (["lacuna-depois"] as const) : []),
    total,
  ]
}
