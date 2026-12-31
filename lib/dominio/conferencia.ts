import { CATALOGO } from "@/lib/documentos/catalogo"
import type { ConferenciaDoApontamento, FatosDosAutos, SituacaoDaConferencia } from "@/lib/types"

/**
 * A conferência dos apontamentos (ADR-113 do back-end): o que a tela diz de
 * cada situação. A linguagem nunca julga o parecer: diz que o pedido e a norma
 * não batem num ponto, e quem decide é o servidor.
 */

/** Quantos itens uma conferência leva: com mais abertos, vão os primeiros e o resto fica de fora. */
export const MAX_ITENS_DA_CONFERENCIA = 15

export const ROTULO_DA_CONFERENCIA: Record<SituacaoDaConferencia, string> = {
  sem_divergencia: "Sem divergência encontrada",
  nos_autos: "Documento já nos autos",
  no_texto: "Já está no texto",
  possivel_divergencia: "Possível divergência com norma",
  indeterminada: "Indeterminada",
}

export const TOM_DA_CONFERENCIA: Record<SituacaoDaConferencia, "success" | "info" | "warning" | "neutral"> = {
  sem_divergencia: "success",
  nos_autos: "info",
  no_texto: "info",
  possivel_divergencia: "warning",
  indeterminada: "neutral",
}

/** "art. 22, § 3º": o artigo da citação com o dispositivo, para a frase "o pedido e ... não batem". */
export function dispositivoDaNorma(norma: NonNullable<ConferenciaDoApontamento["norma"]>): string {
  const artigo = /\bart\.\s*\d+[º°]?(?:-[A-Z])?/i.exec(norma.citacao)?.[0]
  const base = artigo ?? norma.citacao
  return norma.dispositivo ? `${base}, ${norma.dispositivo}` : base
}

/** A frase da possível divergência, sem juízo: "O pedido e o art. 22, § 3º, não batem neste ponto." */
export function fraseDaDivergencia(norma: NonNullable<ConferenciaDoApontamento["norma"]>): string {
  const dispositivo = dispositivoDaNorma(norma)
  const artigo = /^art\./i.test(dispositivo) ? `o ${dispositivo}` : dispositivo
  return `O pedido e ${artigo}, não batem neste ponto.`
}

/** O que o código achou nos autos, em frases curtas; vazio quando não achou nada. */
export function frasesDosFatos(fatos: FatosDosAutos): string[] {
  const frases = fatos.documentosNosAutos.map(
    (d) => `${CATALOGO[d.documento].titulo} já está no processo (${d.onde}).`,
  )
  if (fatos.dotacaoNosAutos) frases.push("A dotação orçamentária já está informada no processo.")
  for (const peca of fatos.outrasPecas) frases.push(`Já está nos autos: ${peca}.`)
  for (const outro of fatos.parecidosAtendidos) {
    frases.push(`Item parecido já atendido: item ${outro.ordem} de ${outro.manifestacao}.`)
  }
  return frases
}
