/**
 * Como a seção diz que uma norma citada nela mudou (ADR-100 do back-end).
 *
 * A frase é uma só, com o dispositivo, quem alterou e a vigência: "O art. 75,
 * II, citado nesta seção, teve a redação alterada pela Lei nº 15.299, de 2026,
 * vigente desde 09/01/2027."
 */

import { dataDaNorma } from "@/lib/normas/norma"
import { normasQueAlteraram } from "@/lib/normas/norma-geral"
import type { AvisoDeNorma, SecaoDocumento } from "@/lib/types"

/** As espécies femininas: "a Portaria", "a Resolução"; as demais são "o Decreto". */
const FEMININAS = /^(lei|portaria|resolução|instrução|deliberação|medida|emenda|ordem|norma)\b/i

function feminina(norma: string): boolean {
  return FEMININAS.test(norma.trim())
}

/** A Lei 14.133 é a lei de que a plataforma trata: o dispositivo dela dispensa dizer de qual lei é. */
function daLeiGeral(norma: string): boolean {
  return norma.includes("14.133")
}

const VERBOS: Record<NonNullable<AvisoDeNorma["mudanca"]>, string> = {
  ALTERED: "teve a redação alterada",
  INCLUDED: "foi incluído",
  REVOKED: "foi revogado",
}

/**
 * A frase do aviso. A vigência diz "desde" quando já vale e "a partir de"
 * quando ainda vai valer.
 *
 * @param hoje "AAAA-MM-DD", no fuso de Brasília
 */
export function fraseDoAviso(aviso: AvisoDeNorma, hoje: string): string {
  if (aviso.origem === "orgao") {
    const a = feminina(aviso.norma)
    const citada = a ? "citada" : "citado"
    const inicio = `${a ? "A" : "O"} ${aviso.norma}, ${citada} nesta seção,`
    if (aviso.substituidaPor) {
      const pelo = feminina(aviso.substituidaPor) ? "pela" : "pelo"
      return `${inicio} foi ${a ? "substituída" : "substituído"} ${pelo} ${aviso.substituidaPor}.`
    }
    return `${inicio} foi ${a ? "revogada" : "revogado"}.`
  }
  const dispositivo = aviso.dispositivo ?? "dispositivo"
  const deQual = daLeiGeral(aviso.norma) ? "" : ` ${feminina(aviso.norma) ? "da" : "do"} ${aviso.norma}`
  const verbo = VERBOS[aviso.mudanca ?? "ALTERED"]
  const quem = aviso.alteradaPor ? ` pela ${normasQueAlteraram(aviso.alteradaPor)}` : ""
  let vigencia = ""
  if (aviso.vigenteDesde) {
    const desde = aviso.vigenteDesde <= hoje ? "vigente desde" : "vigente a partir de"
    vigencia = `, ${desde} ${dataDaNorma(aviso.vigenteDesde)}`
  }
  return `O ${dispositivo}${deQual}, citado nesta seção, ${verbo}${quem}${vigencia}.`
}

/** Comparar redações só faz sentido no aviso da lei, que traz as duas. */
export function podeComparar(aviso: AvisoDeNorma): boolean {
  return aviso.origem === "lei" && Boolean(aviso.antes || aviso.depois)
}

/** Quantos avisos de norma as seções têm: o painel do processo os conta. */
export function contarAvisos(secoes: Pick<SecaoDocumento, "avisosDeNorma">[]): number {
  return secoes.reduce((total, secao) => total + (secao.avisosDeNorma?.length ?? 0), 0)
}
