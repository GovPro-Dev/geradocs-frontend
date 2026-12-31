/**
 * O limite da orientação do servidor à IA (§91). O servidor confere de novo,
 * depois de normalizar; este é só o contador da tela. Eram 500 caracteres até
 * a §108 (ADR-073 do back-end).
 */
export const LIMITE_DA_ORIENTACAO = 1000

/** Quantos caracteres ainda cabem; negativo quando passou. */
export function sobraDaOrientacao(texto: string): number {
  return LIMITE_DA_ORIENTACAO - texto.trim().replace(/\s+/g, " ").length
}

/**
 * O maior texto de seção que a IA lê (ADR 132), sem contar a tabela grande, que
 * a plataforma monta e a IA não recebe (ADR-168 do back-end). Passado dele, o "Gerar com IA" voltava
 * `400 Existem campos inválidos` — visto no TR e no Edital de serviços, em que a
 * minuta da AGU de uma seção chega a 36 mil caracteres. Era 20.000 até a §144 e
 * 30.000 até a §145, que trouxe essa minuta (36.298) para dentro do limite.
 */
export const LIMITE_DO_TEXTO_PARA_A_IA = 40_000

/** O maior texto de seção que o servidor grava e o pedido à IA aceita, com as tabelas. */
const LIMITE_DA_SECAO = 100_000

/**
 * Quantos caracteres contam no limite da IA. O texto que só passa por causa das
 * linhas de tabela vai ao servidor da API, que sabe qual tabela é dele e diz, em
 * frase, quando outra não couber.
 */
export function tamanhoParaAIa(texto: string | undefined): number {
  const inteiro = texto?.length ?? 0
  if (!texto || inteiro <= LIMITE_DO_TEXTO_PARA_A_IA || inteiro > LIMITE_DA_SECAO) return inteiro
  return texto
    .split("\n")
    .filter((linha) => !linha.includes(" | "))
    .join("\n").length
}

/** O texto da seção passou do que a IA lê. */
export function textoGrandeDemaisParaAIa(texto: string | undefined): boolean {
  return tamanhoParaAIa(texto) > LIMITE_DO_TEXTO_PARA_A_IA
}
