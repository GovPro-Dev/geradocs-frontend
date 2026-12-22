import { encerraOProcesso, ROTULO_DO_DESFECHO } from "@/lib/dominio/despacho"
import { apontamentosAbertosPorExtenso } from "@/lib/dominio/manifestacao"
import { formatData } from "@/lib/format"
import type { Processo } from "@/lib/types"

/**
 * O peso de cada aviso: pede ação (apontamento, condiciona, sugerido,
 * saneamento) ou só conta como o processo terminou (encerrado).
 */
export type TomDoAviso = "apontamento" | "condiciona" | "sugerido" | "saneamento" | "encerrado"

export interface AvisoDaSituacao {
  texto: string
  /** O resto do aviso, que pode ir para a linha de baixo sem partir o texto. */
  complemento?: string
  tom: TomDoAviso
  dica?: string
}

/**
 * O que acompanha o status do processo, em texto, no painel: os apontamentos
 * abertos (ADR-120 do back-end) e a situação diante do arquivamento (ADR-123 e
 * ADR-125). No processo concluído, os apontamentos ficam de fora: só se
 * respondem depois de reaberto, e no painel não pedem nada. A decisão que o
 * encerrou continua, porque diz como ele terminou.
 */
export function avisosDaSituacao(
  processo: Pick<Processo, "status" | "apontamentosAbertos" | "arquivamentoSugeridoEm" | "decisaoDaAutoridade">,
): AvisoDaSituacao[] {
  const avisos: AvisoDaSituacao[] = []
  const abertos = processo.apontamentosAbertos
  if (processo.status !== "concluido" && abertos && abertos.total > 0) {
    const { total, condicionantes } = abertos
    avisos.push(
      condicionantes === 0
        ? { texto: apontamentosAbertosPorExtenso(total), tom: "apontamento" }
        : {
            texto: `${apontamentosAbertosPorExtenso(total)},`,
            complemento: condicionantes === 1 ? "1 condiciona" : `${condicionantes} condicionam`,
            tom: "condiciona",
          },
    )
  }
  if (processo.arquivamentoSugeridoEm) {
    avisos.push({
      texto: "Arquivamento sugerido",
      tom: "sugerido",
      dica: `Despacho de sugestão de arquivamento desde ${formatData(processo.arquivamentoSugeridoEm)}`,
    })
  } else if (processo.decisaoDaAutoridade) {
    const { desfecho, registradaEm } = processo.decisaoDaAutoridade
    avisos.push({
      texto: ROTULO_DO_DESFECHO[desfecho],
      tom: encerraOProcesso(desfecho) ? "encerrado" : "saneamento",
      dica: `Decisão da autoridade registrada em ${formatData(registradaEm)}`,
    })
  }
  return avisos
}
