import { problemaNoApontamento, problemaNosDadosDaManifestacao } from "@/lib/dominio/manifestacao"
import type { ApontamentoInput, DadosDaManifestacao, ParagrafoDaLeitura } from "@/lib/types"

/**
 * A leitura da manifestação pela IA (ADR-112 do back-end): as mesmas contas do
 * servidor, para a prévia dizer antes do envio quantas chamadas vão e o que fica
 * de fora. Quem decide continua sendo o servidor.
 */

/** Entre parágrafos seguidos, só a quebra; entre parágrafos com outros tirados no meio, o marcador do salto. */
const CONSECUTIVOS = "\n\n"
const SALTO = "\n\n[…]\n\n"

/** O limite de apontamentos que uma confirmação grava de uma vez, como no servidor. */
export const MAX_APONTAMENTOS_DA_LEITURA = 15

/**
 * Como os parágrafos marcados se dividem nas chamadas, cortando sempre entre
 * parágrafos, e quais não cabem nelas.
 *
 * @param enviados os parágrafos que vão, na ordem do texto, com o texto já mascarado
 */
export function chamadasDaLeitura(
  enviados: ReadonlyArray<Pick<ParagrafoDaLeitura, "indice" | "texto">>,
  tamanhoDaChamada: number,
  maxChamadas: number,
): { chamadas: number; foraDoEnvio: number[] } {
  let chamadas = 0
  let atual = 0
  let pedacos = 0
  let anterior: number | null = null
  for (const [posicao, paragrafo] of enviados.entries()) {
    let juncao = anterior === null ? 0 : anterior + 1 === paragrafo.indice ? CONSECUTIVOS.length : SALTO.length
    if (pedacos > 0 && atual + juncao + paragrafo.texto.length > tamanhoDaChamada) {
      chamadas++
      if (chamadas === maxChamadas) {
        return { chamadas, foraDoEnvio: enviados.slice(posicao).map((p) => p.indice) }
      }
      atual = 0
      pedacos = 0
      juncao = 0
    }
    atual += juncao + paragrafo.texto.length
    pedacos++
    anterior = paragrafo.indice
  }
  return { chamadas: pedacos > 0 ? chamadas + 1 : chamadas, foraDoEnvio: [] }
}

/**
 * O primeiro problema da confirmação, ou `null` quando pode subir.
 *
 * @param texto o texto da revisão lida, em que cada trecho é conferido
 */
export function problemaNaConfirmacaoDaLeitura(
  itens: ReadonlyArray<{ numero: number; apontamento: ApontamentoInput }>,
  homologacao: DadosDaManifestacao | null,
  texto: string,
): string | null {
  if (itens.length === 0 && homologacao === null) return "Marque ao menos um apontamento para registrar."
  if (itens.length > MAX_APONTAMENTOS_DA_LEITURA) {
    return `A leitura registra até ${MAX_APONTAMENTOS_DA_LEITURA} apontamentos de cada vez.`
  }
  for (const item of itens) {
    const problema = problemaNoApontamento(item.apontamento, texto)
    if (problema) return `Proposta ${item.numero}: ${problema}`
  }
  if (homologacao) {
    const problema = problemaNosDadosDaManifestacao(homologacao)
    if (problema) return `Homologação: ${problema}`
  }
  return null
}
