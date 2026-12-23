import "client-only"
import { requisicaoProtegida } from "@/lib/api/auth-client"
import type { components } from "@/lib/api/gerado/v1"
import type { OrigemDaSecao, OrigemUsada, TipoDocumento } from "@/lib/types"

/** O texto de outros documentos do processo reaproveitado na seção (ADR-163 do back-end, §178). */

type OrigemApi = components["schemas"]["SectionReuseResponse"]
type TipoApi = OrigemApi["sourceDocumentType"]

const PARA_API: Record<TipoDocumento, TipoApi> = {
  "Cotação": "COTACAO",
  ETP: "ETP",
  Mapa: "MAPA",
  TR: "TR",
  Edital: "EDITAL",
  Aviso: "AVISO",
  Contrato: "CONTRATO",
}

/** O documento como a tela o chama. */
export const DA_API: Record<TipoApi, TipoDocumento> = {
  COTACAO: "Cotação",
  ETP: "ETP",
  MAPA: "Mapa",
  TR: "TR",
  EDITAL: "Edital",
  AVISO: "Aviso",
  CONTRATO: "Contrato",
}

function rota(processoId: string, tipo: TipoDocumento): string {
  return `/procurement-processes/${encodeURIComponent(processoId)}/documents/${PARA_API[tipo]}`
}

function paraOrigem(origem: OrigemApi): OrigemDaSecao {
  return {
    secao: origem.sectionCode,
    documento: DA_API[origem.sourceDocumentType],
    secaoDeOrigem: origem.sourceSectionCode,
    titulo: origem.sourceTitle,
    rotulo: origem.sourceLabel,
    ...(origem.text ? { texto: origem.text } : {}),
    ...(origem.hash ? { resumo: origem.hash } : {}),
    ...(origem.copiedText ? { textoTrazido: origem.copiedText } : {}),
    lidaPelaIa: origem.readByAi,
    mudou: origem.changed,
    ...(origem.previousProcess ? { processoAnterior: origem.previousProcess } : {}),
  }
}

/** O que a gravação da seção leva das origens trazidas. */
export function origensParaApi(origens: OrigemUsada[]) {
  return origens.map((origem) => ({
    documentType: PARA_API[origem.documento],
    sectionCode: origem.secaoDeOrigem,
    hash: origem.resumo,
  }))
}

/** O que a seção pode trazer dos outros documentos, e o que já trouxe. */
export async function lerOrigensDaSecao(processoId: string, tipo: TipoDocumento, secaoId: string) {
  const origens = await requisicaoProtegida<OrigemApi[]>(
    `${rota(processoId, tipo)}/sections/${encodeURIComponent(secaoId)}/reuse`,
  )
  return origens.map(paraOrigem)
}

/** As cópias do documento cuja origem mudou depois de trazida. */
export async function lerOrigensMudadas(processoId: string, tipo: TipoDocumento) {
  return (await requisicaoProtegida<OrigemApi[]>(`${rota(processoId, tipo)}/reuse-changes`)).map(paraOrigem)
}

/** Mantém o texto da seção depois da mudança na origem: o aviso sai. */
export async function manterTextoDaOrigem(processoId: string, tipo: TipoDocumento, origem: OrigemDaSecao) {
  await requisicaoProtegida<OrigemApi[]>(
    `${rota(processoId, tipo)}/sections/${encodeURIComponent(origem.secao)}/reuse/${PARA_API[origem.documento]}/${encodeURIComponent(origem.secaoDeOrigem)}/kept`,
    { method: "PUT" },
  )
}
