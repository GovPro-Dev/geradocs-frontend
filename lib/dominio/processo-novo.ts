/**
 * O processo novo a partir do antigo (ADR-126 do back-end): quando a capa
 * oferece abrir, o que o assistente cobra antes de mandar e como a abertura se
 * diz. O servidor confere tudo de novo.
 */

import { encerraOProcesso } from "@/lib/dominio/despacho"
import { problemaNoNumeroNoOrgao } from "@/lib/dominio/processo"
import type { Processo } from "@/lib/types"

/**
 * Só o processo encerrado pela decisão da autoridade que encerra (arquivado,
 * revogado ou anulado) abre processo novo, e só um.
 */
export function podeAbrirProcessoNovo(processo: Pick<Processo, "decisaoDaAutoridade" | "processoNovo">): boolean {
  return (
    processo.decisaoDaAutoridade !== undefined &&
    encerraOProcesso(processo.decisaoDaAutoridade.desfecho) &&
    processo.processoNovo === undefined
  )
}

/**
 * O número no órgão do processo novo: opcional, como no processo comum, mas
 * nunca o do antigo, sem diferença de caixa nem de espaço nas pontas. É o caso
 * que o plano quer evitar: o número antigo copiado ao despacho novo.
 */
export function problemaNoNumeroDoProcessoNovo(valor: string, doAntigo: string | undefined): string | null {
  const limpo = valor.trim()
  if (doAntigo !== undefined && limpo !== "" && limpo.toLowerCase() === doAntigo.trim().toLowerCase()) {
    return `O processo novo precisa de outro número no órgão: ${doAntigo.trim()} é o do processo antigo.`
  }
  return problemaNoNumeroNoOrgao(valor)
}

/** Quantos pontos de atenção o processo novo herdou, por extenso, como a trilha diz. */
export function pontosHerdadosPorExtenso(quantos: number): string {
  if (quantos === 0) return "sem pontos de atenção herdados"
  return quantos === 1 ? "1 ponto de atenção herdado" : `${quantos} pontos de atenção herdados`
}
