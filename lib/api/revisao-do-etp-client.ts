import { requisicaoProtegida } from "@/lib/api/auth-client"
import type { components } from "@/lib/api/gerado/v1"

/** A revisão do ETP inteiro (decisão 205; ADR-196 do back-end). Só `revisarEtp` chama a IA. */

type RespostaApi = components["schemas"]["EtpReviewResponse"]
export type GravidadeDoApontamento = components["schemas"]["EtpReviewPoint"]["severity"]
export type SituacaoDoApontamento = components["schemas"]["EtpReviewPoint"]["status"]

export interface ApontamentoDaRevisao {
  id: string
  secaoId: string
  trecho: string
  problema: string
  porQue?: string
  gravidade: GravidadeDoApontamento
  correcao?: string
  /** As outras seções envolvidas. */
  afetadas: string[]
  situacao: SituacaoDoApontamento
  /** Por que o servidor o afastou. */
  motivo?: string
}

export interface RevisaoDoEtp {
  /** Vazio enquanto ninguém revisou. */
  revisadoEm?: string
  apontamentos: ApontamentoDaRevisao[]
  /** As seções sem apontamento. Sem `verificado`, a IA não disse o que conferiu. */
  secoes: { id: string; titulo: string; verificado?: string; alterada: boolean }[]
}

function daApi(resposta: RespostaApi): RevisaoDoEtp {
  return {
    revisadoEm: resposta.reviewedAt ?? undefined,
    apontamentos: resposta.points.map((ponto) => ({
      id: ponto.id,
      secaoId: ponto.sectionCode,
      trecho: ponto.quote,
      problema: ponto.problem,
      porQue: ponto.reason || undefined,
      gravidade: ponto.severity,
      correcao: ponto.correction ?? undefined,
      afetadas: ponto.affectedSections,
      situacao: ponto.status,
      motivo: ponto.dismissal ?? undefined,
    })),
    secoes: resposta.sections.map((secao) => ({
      id: secao.sectionCode,
      titulo: secao.title,
      verificado: secao.verified ?? undefined,
      alterada: secao.changed,
    })),
  }
}

const rota = (processoId: string) => `/procurement-processes/${encodeURIComponent(processoId)}/etp-review`

export async function buscarRevisaoDoEtp(processoId: string) {
  return daApi(await requisicaoProtegida<RespostaApi>(rota(processoId)))
}

export async function revisarEtp(processoId: string) {
  return daApi(await requisicaoProtegida<RespostaApi>(rota(processoId), { method: "POST" }))
}

/** Com motivo, afasta o apontamento; sem motivo, ele volta a valer. */
export async function afastarApontamento(processoId: string, id: string, motivo?: string) {
  const destino = `${rota(processoId)}/points/${encodeURIComponent(id)}/dismissal`
  return daApi(
    await requisicaoProtegida<RespostaApi>(
      destino,
      motivo === undefined
        ? { method: "DELETE" }
        : { method: "PUT", body: JSON.stringify({ justification: motivo }) },
    ),
  )
}
