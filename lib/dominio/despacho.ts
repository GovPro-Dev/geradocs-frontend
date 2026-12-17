/**
 * O despacho de resposta (ADR-118 do back-end): o texto que a pessoa confirma
 * e o quadro de atendimento congelado em cada versão.
 */

/** O teto do servidor para o texto, contado sobre o texto aparado. */
export const TEXTO_DO_DESPACHO_MAXIMO = 20_000

/** O texto cabe no servidor? */
export function problemaNoTextoDoDespacho(texto: string): string | null {
  const aparado = texto.trim()
  if (aparado === "") return "Escreva o texto do despacho antes de confirmar."
  return aparado.length > TEXTO_DO_DESPACHO_MAXIMO ? "O texto do despacho passa de 20.000 caracteres." : null
}

/**
 * O quadro guardado em texto, em cabeçalho e linhas. O servidor separa as
 * células por " | " e troca a barra vertical de dentro delas pela comum, então
 * a divisão nunca parte uma célula.
 */
export function celulasDoQuadro(quadro: string): { cabecalho: string[]; linhas: string[][] } {
  const [cabecalho = "", ...linhas] = quadro.split("\n")
  return {
    cabecalho: cabecalho.split(" | "),
    linhas: linhas.filter((linha) => linha.trim() !== "").map((linha) => linha.split(" | ")),
  }
}

/** A situação dos itens numa frase: "2 de 3 itens em aberto" ou "Os 3 itens estão resolvidos". */
export function situacaoDosItens(abertos: number, total: number): string {
  if (abertos === 0) return total === 1 ? "O item está resolvido" : `Os ${total} itens estão resolvidos`
  return `${abertos} de ${total} ${total === 1 ? "item" : "itens"} em aberto`
}

/**
 * Os trechos que o despacho de sugestão de arquivamento deixa para o servidor
 * escrever (ADR-123 do back-end). Enquanto um deles estiver no texto, o
 * despacho não vai à autoridade; outro colchete qualquer passa.
 */
export const MARCADORES_DA_SUGESTAO = [
  "[Diga por que a retificação não basta.]",
  "[Liste as orientações para o processo novo.]",
] as const

/** O que impede a confirmação do despacho de sugestão, ou null. As mesmas regras do servidor. */
export function problemaNaSugestaoDeArquivamento(texto: string): string | null {
  const problema = problemaNoTextoDoDespacho(texto)
  if (problema) return problema
  const marcador = MARCADORES_DA_SUGESTAO.find((m) => texto.includes(m))
  return marcador ? `Preencha o trecho ${marcador} antes de confirmar: o despacho vai à autoridade.` : null
}
