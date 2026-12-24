import { semLinhasEmBranco } from "@/lib/dominio/tabela"
import type { OrigemDaSecao } from "@/lib/types"

/** O texto de outro documento do processo reaproveitado na seção (§178). */

/** O texto da origem já está na seção: oferecê-lo de novo só o repetiria. */
export function jaEstaNoTexto(texto: string, trecho: string): boolean {
  return semLinhasEmBranco(texto).includes(semLinhasEmBranco(trecho).trim())
}

/**
 * As origens que a seção pode trazer agora: com texto, e com um texto que ela ainda não tem. A cópia que mudou tem o
 * próprio aviso, que troca o trecho antigo: oferecê-la aqui deixaria os dois na seção (§188).
 */
export function origensParaTrazer(origens: OrigemDaSecao[], texto: string): OrigemDaSecao[] {
  return origens.filter(
    (origem) =>
      origem.texto !== undefined && !(origem.mudou && !origem.lidaPelaIa) && !jaEstaNoTexto(texto, origem.texto),
  )
}

/**
 * O texto da seção com a origem trazida de novo: no lugar do trecho antigo, se ele está inteiro na seção; ao fim, se
 * o servidor já o mudou. O que ele escreveu em volta fica.
 */
export function comAOrigemDeNovo(texto: string, antigo: string, novo: string): string {
  const atual = semLinhasEmBranco(texto)
  const trecho = semLinhasEmBranco(antigo).trim()
  const inicio = trecho === "" ? -1 : atual.indexOf(trecho)
  if (inicio < 0) return semLinhasEmBranco(`${atual}\n${novo}`).trim()
  return atual.slice(0, inicio) + semLinhasEmBranco(novo).trim() + atual.slice(inicio + trecho.length)
}
