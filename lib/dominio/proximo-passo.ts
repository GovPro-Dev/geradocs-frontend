import type { TipoDocumento } from "@/lib/types"

/** Em que ponto está um documento do processo, na ordem dos cartões da capa. */
export interface PontoDoDocumento {
  tipo: TipoDocumento
  situacao: "falta-adicionar" | "por-comecar" | "em-andamento" | "pronto-para-gerar" | "gerado"
}

export type ProximoPasso =
  | { acao: "documento"; tipo: TipoDocumento; situacao: Exclude<PontoDoDocumento["situacao"], "gerado"> }
  | { acao: "itens" }
  | { acao: "apontamentos" }
  | { acao: "encerrar" }

/**
 * O próximo passo do processo em andamento (decisão 215): um só, na ordem dos cartões. Orienta, e nada trava.
 *
 * <p>A Cotação precisa dos itens da demanda. No processo que ainda não começou, o passo é cadastrá-los; no que já anda
 * por outro documento, ela fica para quando houver itens.
 */
export function proximoPasso({
  documentos,
  temItens,
  apontamentosAbertos,
}: {
  documentos: PontoDoDocumento[]
  temItens: boolean
  apontamentosAbertos: number
}): ProximoPasso | null {
  if (documentos.length === 0) return null
  const porFazer = documentos.flatMap(({ tipo, situacao }) => (situacao === "gerado" ? [] : [{ tipo, situacao }]))
  const semItens = !temItens && porFazer.some((ponto) => ponto.tipo === "Cotação")
  const naoComecou = documentos.every(({ situacao }) => situacao === "por-comecar" || situacao === "falta-adicionar")
  if (semItens && naoComecou) return { acao: "itens" }
  const proximo = porFazer.find((ponto) => !(semItens && ponto.tipo === "Cotação")) ?? porFazer[0]
  if (proximo) return { acao: "documento", ...proximo }
  return apontamentosAbertos > 0 ? { acao: "apontamentos" } : { acao: "encerrar" }
}
