import { HttpResponse, http } from "msw"

import { urlDaApi } from "@/lib/teste/handlers"
import { servidor } from "@/lib/teste/servidor-msw"

/** As divergências do processo, como o servidor da API as devolve (§179). */

export const CHAVE = "c".repeat(64)

export const divergenciaApi = (muda: Record<string, unknown> = {}) => ({
  key: CHAVE,
  subject: "TERM",
  subjectLabel: "vigência do contrato",
  statements: [
    { documentType: "TR", sectionCode: "8", sectionTitle: "Vigência", value: "12 meses", sentence: "A vigência é de 12 meses." },
    {
      documentType: "CONTRATO",
      sectionCode: "3",
      sectionTitle: "Vigência e Prorrogação",
      value: "24 meses",
      sentence: "Vigência de 24 meses.",
    },
  ],
  ...muda,
})

/** O que o servidor da API devolve, e as justificativas gravadas. */
export function comDivergencias(divergencias: Array<ReturnType<typeof divergenciaApi>>) {
  let atuais: Array<Record<string, unknown>> = divergencias
  const gravadas: Array<{ chave: string; texto: string }> = []
  const rota = `${urlDaApi}/procurement-processes/:id/check`
  servidor.use(
    http.get(rota, () => HttpResponse.json(atuais)),
    http.put(`${rota}/:chave/justification`, async ({ params, request }) => {
      const { reason } = (await request.json()) as { reason: string }
      gravadas.push({ chave: String(params.chave), texto: reason })
      atuais = atuais.map((divergencia) =>
        divergencia.key === params.chave
          ? {
              ...divergencia,
              justification: reason ? { reason, at: "2026-12-23T16:00:00Z", by: "Servidora de Compras" } : undefined,
            }
          : divergencia,
      )
      return HttpResponse.json(atuais)
    }),
  )
  return gravadas
}
