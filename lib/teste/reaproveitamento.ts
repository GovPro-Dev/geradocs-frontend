import { HttpResponse, http } from "msw"

import { urlDaApi } from "@/lib/teste/handlers"
import { servidor } from "@/lib/teste/servidor-msw"
import type { OrigemDaSecao } from "@/lib/types"

/** As origens de uma seção, como a tela as usa e como o servidor da API as devolve (§178). */

export const RESUMO = "a".repeat(64)

export const origemDaSecao = (muda: Partial<OrigemDaSecao> = {}): OrigemDaSecao => ({
  secao: "2",
  documento: "ETP",
  secaoDeOrigem: "1",
  titulo: "Descrição da Necessidade",
  rotulo: "ETP, versão 2",
  texto: "São 120 cadeiras.",
  resumo: RESUMO,
  lidaPelaIa: false,
  mudou: false,
  ...muda,
})

export const origemApi = (muda: Record<string, unknown> = {}) => ({
  sectionCode: "2",
  sourceDocumentType: "ETP",
  sourceSectionCode: "1",
  sourceTitle: "Descrição da Necessidade",
  sourceLabel: "ETP, versão 2",
  text: "São 120 cadeiras.",
  hash: RESUMO,
  readByAi: false,
  changed: false,
  ...muda,
})

export const origemMudadaApi = (muda: Record<string, unknown> = {}) =>
  origemApi({
    text: "São 200 cadeiras.",
    copiedText: "São 120 cadeiras.",
    copiedAt: "2026-12-23T12:00:00Z",
    copiedBy: "Servidora de Compras",
    changed: true,
    ...muda,
  })

/** As origens que o servidor da API devolve, e as mantidas: devolve os endereços gravados. */
export function comOrigens(origens: Array<ReturnType<typeof origemApi>>) {
  let atuais = origens
  const mantidas: string[] = []
  const rota = `${urlDaApi}/procurement-processes/:id/documents/:tipo`
  servidor.use(
    http.get(`${rota}/sections/:secao/reuse`, ({ params }) =>
      HttpResponse.json(atuais.filter((origem) => origem.sectionCode === params.secao)),
    ),
    http.get(`${rota}/reuse-changes`, () => HttpResponse.json(atuais.filter((origem) => origem.changed))),
    http.put(`${rota}/sections/:secao/reuse/:documento/:origem/kept`, ({ params }) => {
      mantidas.push(`${String(params.tipo)}/${String(params.secao)}<${String(params.documento)}/${String(params.origem)}`)
      atuais = atuais.map((origem) => ({ ...origem, changed: false }))
      return HttpResponse.json(atuais)
    }),
  )
  return mantidas
}
