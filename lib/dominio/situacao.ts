import { encerraOProcesso, ROTULO_DO_DESFECHO } from "@/lib/dominio/despacho"
import { apontamentosAbertosPorExtenso, condicionantesPorExtenso } from "@/lib/dominio/manifestacao"
import { formatData } from "@/lib/format"
import type { Processo } from "@/lib/types"

/** O peso de cada aviso: todos pedem ação de alguém. */
export type TomDoAviso = "apontamento" | "condiciona" | "sugerido" | "saneamento"

export interface AvisoDaSituacao {
  texto: string
  /** O resto do aviso, que pode ir para a linha de baixo sem partir o texto. */
  complemento?: string
  tom: TomDoAviso
  /** O que o aviso quer dizer, para quem passa o mouse ou usa leitor de tela. */
  dica: string
}

const DE_ONDE_VEM = "Pontos de pareceres, de despachos ou do processo anterior ainda não resolvidos. Clique para responder."
const O_QUE_E_CONDICAO = "É condição o que o parecer exige para o processo seguir; o GeraDocs avisa, mas não trava."

/**
 * O aviso dos apontamentos abertos (ADR-120 do back-end), o mesmo na lista e no
 * alto do processo. No processo concluído não há aviso: eles só se respondem
 * depois de reaberto, e ali não pedem nada.
 */
export function avisoDosApontamentos(
  processo: Pick<Processo, "status" | "apontamentosAbertos">,
): AvisoDaSituacao | null {
  const abertos = processo.apontamentosAbertos
  if (processo.status === "concluido" || !abertos || abertos.total === 0) return null
  const { total, condicionantes } = abertos
  return condicionantes === 0
    ? { texto: apontamentosAbertosPorExtenso(total), tom: "apontamento", dica: DE_ONDE_VEM }
    : {
        texto: `${apontamentosAbertosPorExtenso(total)},`,
        complemento: condicionantesPorExtenso(condicionantes),
        tom: "condiciona",
        dica: `${DE_ONDE_VEM} ${O_QUE_E_CONDICAO}`,
      }
}

/**
 * Como a autoridade encerrou o processo (ADR-125 do back-end): "Revogado",
 * "Anulado" ou "Arquivado". Toma o lugar de "Concluído", que em verde dava a
 * contratação por bem-sucedida (§163). Nulo quando terminou normalmente ou
 * segue em andamento.
 */
export function desfechoQueEncerrou(
  processo: Pick<Processo, "status" | "decisaoDaAutoridade">,
): { rotulo: string; dica: string } | null {
  const decisao = processo.decisaoDaAutoridade
  if (processo.status !== "concluido" || !decisao || !encerraOProcesso(decisao.desfecho)) return null
  return {
    rotulo: ROTULO_DO_DESFECHO[decisao.desfecho],
    dica: `Encerrado sem contratação, por decisão da autoridade registrada em ${formatData(decisao.registradaEm)}`,
  }
}

/**
 * O que acompanha o status na lista, em texto: os apontamentos abertos e a
 * situação diante do arquivamento (ADR-123 e ADR-125 do back-end).
 */
export function avisosDaSituacao(
  processo: Pick<Processo, "status" | "apontamentosAbertos" | "arquivamentoSugeridoEm" | "decisaoDaAutoridade">,
): AvisoDaSituacao[] {
  const avisos: AvisoDaSituacao[] = []
  const apontamentos = avisoDosApontamentos(processo)
  if (apontamentos) avisos.push(apontamentos)
  if (processo.arquivamentoSugeridoEm) {
    avisos.push({
      texto: "Arquivamento sugerido",
      tom: "sugerido",
      dica: `Despacho de sugestão de arquivamento desde ${formatData(processo.arquivamentoSugeridoEm)}`,
    })
  } else if (processo.decisaoDaAutoridade?.desfecho === "SANITATION") {
    avisos.push({
      texto: ROTULO_DO_DESFECHO.SANITATION,
      tom: "saneamento",
      dica: `Decisão da autoridade registrada em ${formatData(processo.decisaoDaAutoridade.registradaEm)}`,
    })
  }
  return avisos
}
