/**
 * O estado das seções do ETP e o que falta para concluí-lo (decisão 200; ADR-191 do back-end).
 *
 * Quem confere e decide é o servidor da API: aqui ficam só os rótulos e as contas que a tela mostra.
 */

import type { EstadoDaSecao, SecaoDocumento, StatusDocumento, VerificacaoDaSecao } from "@/lib/types"

export const ESTADO_DA_SECAO_LABEL: Record<EstadoDaSecao, string> = {
  NOT_STARTED: "Não iniciada",
  DRAFT: "Em elaboração",
  PENDING_ORGANIZATION_DATA: "Aguarda dado do órgão",
  PENDING_TECHNICAL_VALIDATION: "Aguarda validação técnica",
  REOPENED: "Reaberta",
  VALIDATED: "Validada",
  JUSTIFIED_ABSENCE: "Ausência justificada",
}

/** O status que a trilha pinta. Só a validada e a ausência justificada contam como concluídas. */
export function statusDoEstado(estado: EstadoDaSecao): StatusDocumento {
  switch (estado) {
    case "VALIDATED":
    case "JUSTIFIED_ABSENCE":
      return "Completo"
    case "NOT_STARTED":
      return "Não iniciado"
    case "DRAFT":
      return "Em andamento"
    default:
      return "Em revisão"
  }
}

/** A solução escolhida no levantamento de mercado: a única origem que não é seção. */
const SOLUCAO = "SOLUTION"

/** "Estimativa das Quantidades" ou "a solução escolhida", para dizer o que mudou depois da aprovação. */
export function origensDaReabertura(verificacao: VerificacaoDaSecao, secoes: SecaoDocumento[]): string[] {
  return verificacao.reabertaPor.map((codigo) =>
    codigo === SOLUCAO
      ? "a solução escolhida no levantamento"
      : (secoes.find((secao) => secao.id === codigo)?.titulo ?? `seção ${codigo}`),
  )
}

/** "5 de 13 validadas, 3 aguardam dado do órgão, 5 em elaboração". Nulo fora do ETP. */
export function resumoDaVerificacao(secoes: SecaoDocumento[]): string | null {
  if (!secoes.some((secao) => secao.verificacao)) return null
  const contar = (...estados: EstadoDaSecao[]) =>
    secoes.filter((secao) => secao.verificacao && estados.includes(secao.verificacao.estado)).length
  const partes = [`${contar("VALIDATED", "JUSTIFIED_ABSENCE")} de ${secoes.length} validadas`]
  const incluir = (quantas: number, uma: string, varias: string) => {
    if (quantas > 0) partes.push(`${quantas} ${quantas === 1 ? uma : varias}`)
  }
  incluir(contar("REOPENED"), "reaberta", "reabertas")
  incluir(contar("PENDING_ORGANIZATION_DATA"), "aguarda dado do órgão", "aguardam dado do órgão")
  incluir(contar("PENDING_TECHNICAL_VALIDATION"), "aguarda validação técnica", "aguardam validação técnica")
  incluir(contar("DRAFT"), "em elaboração", "em elaboração")
  incluir(contar("NOT_STARTED"), "não iniciada", "não iniciadas")
  return partes.join(", ")
}

/** Uma seção que impede a conclusão do ETP, com os motivos em frases. */
export interface PendenciaDaSecao {
  id: string
  titulo: string
  estado: EstadoDaSecao
  motivos: string[]
}

/**
 * As seções que faltam, na ordem do documento. A criada pelo servidor e deixada em branco não entra: ela não sai no
 * documento e não o impede.
 */
export function pendenciasDaVerificacao(secoes: SecaoDocumento[]): PendenciaDaSecao[] {
  return secoes.flatMap((secao) => {
    const verificacao = secao.verificacao
    if (!verificacao || statusDoEstado(verificacao.estado) === "Completo") return []
    if (secao.origem === "servidor" && verificacao.estado === "NOT_STARTED") return []
    return [{ id: secao.id, titulo: secao.titulo, estado: verificacao.estado, motivos: motivosDaSecao(secao, verificacao, secoes) }]
  })
}

function motivosDaSecao(secao: SecaoDocumento, verificacao: VerificacaoDaSecao, secoes: SecaoDocumento[]): string[] {
  const motivos = [
    ...(verificacao.reabertaPor.length > 0
      ? [`Mudou depois da aprovação: ${origensDaReabertura(verificacao, secoes).join(", ")}.`]
      : []),
    ...(verificacao.validacaoTecnica ? [`Falta validar: ${verificacao.validacaoTecnica}`] : []),
    ...new Set(verificacao.motivos.map((motivo) => motivo.mensagem)),
  ]
  if (motivos.length > 0) return motivos
  if (verificacao.estado !== "NOT_STARTED") return ["Falta a sua aprovação."]
  return [secao.obrigatoria ? "Falta preencher." : "Preencha ou dispense com justificativa."]
}
