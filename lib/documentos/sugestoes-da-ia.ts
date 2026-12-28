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
  for (const sugestao of sugestoes) {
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
  if (partes.length === 0 || partes[0] === "") return null
  const achado = new RegExp(partes.join("\\s+"), "i").exec(texto)
  return achado ? { inicio: achado.index, fim: achado.index + achado[0].length } : null
}
