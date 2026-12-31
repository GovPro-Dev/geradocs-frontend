import "client-only"
import { requisicaoProtegida } from "@/lib/api/auth-client"
import type { components } from "@/lib/api/gerado/v1"
import { DA_API } from "@/lib/api/reaproveitamento-client"
import type { DivergenciaDoProcesso } from "@/lib/types"

/** A Conferência do Processo: onde os documentos não dizem a mesma coisa (ADR-164 do back-end, §179). */

type DivergenciaApi = components["schemas"]["ProcessCheckResponse"]

const rota = (processoId: string) => `/procurement-processes/${encodeURIComponent(processoId)}/check`

function paraDivergencia(divergencia: DivergenciaApi): DivergenciaDoProcesso {
  const { justification: justificativa } = divergencia
  return {
    chave: divergencia.key,
    assunto: divergencia.subjectLabel,
    ...(divergencia.item ? { item: divergencia.item } : {}),
    lados: divergencia.statements.map((lado) => ({
      ...(lado.documentType ? { documento: DA_API[lado.documentType] } : {}),
      ...(lado.sectionCode ? { secao: lado.sectionCode } : {}),
      ...(lado.sectionTitle ? { titulo: lado.sectionTitle } : {}),
      valor: lado.value,
      frase: lado.sentence,
    })),
    ...(justificativa
      ? {
          justificativa: {
            texto: justificativa.reason,
            em: justificativa.at,
            ...(justificativa.by ? { por: justificativa.by } : {}),
          },
        }
      : {}),
  }
}

export async function lerConferenciaDoProcesso(processoId: string): Promise<DivergenciaDoProcesso[]> {
  return (await requisicaoProtegida<DivergenciaApi[]>(rota(processoId))).map(paraDivergencia)
}

/** Guarda por que a divergência fica como está; o texto em branco retira a justificativa. */
export async function justificarDivergencia(processoId: string, chave: string, texto: string) {
  await requisicaoProtegida<DivergenciaApi[]>(`${rota(processoId)}/${encodeURIComponent(chave)}/justification`, {
    method: "PUT",
    body: JSON.stringify({ reason: texto }),
  })
}
