/**
 * As sugestões da IA que o servidor ainda não conferiu (ADR 188; ADR-174 do back-end).
 *
 * A IA marca com "Sugestão:" o que propõe sem base no processo. O servidor da API tira o rótulo do texto e manda o
 * trecho à parte; a tela o destaca até alguém conferir. Conferir é marcar "Conferi" ou editar o trecho: o texto
 * mudado já é de quem assina. A conta é a mesma do servidor da API, para a tela e o arquivo dizerem o mesmo.
 */

function normalizado(texto: string): string {
  return texto.trim().replace(/\s+/g, " ").toLowerCase()
}

/** As sugestões ainda no texto como a IA propôs, sem repetição e sem as conferidas, na ordem em que vieram. */
export function sugestoesPendentes(sugestoes: readonly string[], texto: string, conferidas: readonly string[] = []): string[] {
  if (!texto.trim()) return []
  const corpo = normalizado(texto)
  const feitas = new Set(conferidas.map(normalizado))
  const vistas = new Set<string>()
  const pendentes: string[] = []
  for (const sugestao of sugestoes.filter((texto) => texto.trim() !== "")) {
    const chave = normalizado(sugestao)
    if (!chave || feitas.has(chave) || vistas.has(chave) || !corpo.includes(chave)) continue
    vistas.add(chave)
    pendentes.push(sugestao)
  }
  return pendentes
}

/** Onde o trecho está no texto, para selecioná-lo no campo; nulo quando ele já não está como veio. */
export function trechoNoTexto(texto: string, sugestao: string): { inicio: number; fim: number } | null {
  const inicio = texto.indexOf(sugestao)
  if (inicio >= 0) return { inicio, fim: inicio + sugestao.length }
  // O editor junta as linhas em branco e o espaço pode ter mudado: procura sem diferenciar espaço.
  const partes = sugestao.trim().split(/\s+/).map((parte) => parte.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
  if (partes[0] === "") return null
  const achado = new RegExp(partes.join("\\s+"), "i").exec(texto)
  return achado ? { inicio: achado.index, fim: achado.index + achado[0].length } : null
}

export interface MarcaNoTexto {
  inicio: number
  fim: number
  sugestao: string
}

/** As sugestões na ordem em que aparecem no texto. */
export function sugestoesEmOrdem(texto: string, sugestoes: readonly string[]): string[] {
  const posicao = (sugestao: string) => trechoNoTexto(texto, sugestao)?.inicio ?? texto.length
  return [...new Set(sugestoes)].toSorted((a, b) => posicao(a) - posicao(b))
}

/**
 * Onde marcar as sugestões no texto, em ordem e sem uma por cima da outra (decisão 216). A explicação igual em três
 * itens é uma sugestão só, e as três ficam marcadas. A que está dentro de outra ganha a marca quando é a `atual`.
 */
export function marcasNoTexto(texto: string, sugestoes: readonly string[], atual: string | null = null): MarcaNoTexto[] {
  const achadas: MarcaNoTexto[] = []
  for (const sugestao of sugestoes.filter((texto) => texto.trim() !== "")) {
    let desde = 0
    for (;;) {
      const trecho = trechoNoTexto(texto.slice(desde), sugestao)
      if (!trecho) break
      achadas.push({ inicio: desde + trecho.inicio, fim: desde + trecho.fim, sugestao })
      desde += trecho.fim
    }
  }
  const primeiro = (marca: MarcaNoTexto) => (marca.sugestao === atual ? 0 : 1)
  // Começando juntas, fica a mais longa: a menor está dentro dela.
  achadas.sort((a, b) => primeiro(a) - primeiro(b) || a.inicio - b.inicio || b.fim - a.fim)
  const marcas: MarcaNoTexto[] = []
  for (const marca of achadas) {
    if (!marcas.some((outra) => marca.inicio < outra.fim && outra.inicio < marca.fim)) marcas.push(marca)
  }
  return marcas.toSorted((a, b) => a.inicio - b.inicio)
}
