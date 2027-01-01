import { requisicaoProtegida } from "@/lib/api/auth-client"
import type { components } from "@/lib/api/gerado/v1"
import type { TipoDocumento } from "@/lib/types"

/** A revisão do documento inteiro (decisões 205 e 213; ADR-196 e ADR-226 do back-end). Só `revisarDocumento` chama a IA. */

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

export interface RevisaoDoDocumento {
  /** Vazio enquanto ninguém revisou. */
  revisadoEm?: string
  apontamentos: ApontamentoDaRevisao[]
  /** As seções sem apontamento. Sem `verificado`, a IA não disse o que conferiu. */
  secoes: { id: string; titulo: string; verificado?: string; alterada: boolean }[]
}

function daApi(resposta: RespostaApi): RevisaoDoDocumento {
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

/** Os documentos que têm a revisão do documento inteiro, com o nome na API. */
const NA_API = { ETP: "ETP", TR: "TR", Edital: "EDITAL", Aviso: "AVISO", Contrato: "CONTRATO" } as const
export type DocumentoRevisavel = keyof typeof NA_API

export function temRevisaoInteira(tipo: TipoDocumento): tipo is DocumentoRevisavel {
  return tipo in NA_API
}

/** A do ETP segue no endereço dela (ADR-196). */
const rota = (processoId: string, tipo: DocumentoRevisavel) => {
  const processo = `/procurement-processes/${encodeURIComponent(processoId)}`
  return tipo === "ETP" ? `${processo}/etp-review` : `${processo}/documents/${NA_API[tipo]}/review`
}

export async function buscarRevisaoDoDocumento(processoId: string, tipo: DocumentoRevisavel) {
  return daApi(await requisicaoProtegida<RespostaApi>(rota(processoId, tipo)))
}

export async function revisarDocumento(processoId: string, tipo: DocumentoRevisavel) {
  return daApi(await requisicaoProtegida<RespostaApi>(rota(processoId, tipo), { method: "POST" }))
}

/** Com motivo, afasta o apontamento; sem motivo, ele volta a valer. */
export async function afastarApontamento(processoId: string, tipo: DocumentoRevisavel, id: string, motivo?: string) {
  const destino = `${rota(processoId, tipo)}/points/${encodeURIComponent(id)}/dismissal`
  return daApi(
    await requisicaoProtegida<RespostaApi>(
      destino,
      motivo === undefined
        ? { method: "DELETE" }
        : { method: "PUT", body: JSON.stringify({ justification: motivo }) },
    ),
  )
}
