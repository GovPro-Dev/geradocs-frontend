/**
 * O documento retificado fora da plataforma depois da v1 (ADR-117 do
 * back-end): qual revisão se confere, como cada uma está e o que falta para
 * confirmar a versão nova. A tela só mostra; o servidor confere de novo.
 */

import { formatContagemBR } from "@/lib/format"
import type { ComparacaoDaRetificacao, RetificacaoExterna } from "@/lib/types"

/** O tamanho do detalhe que o servidor aceita: a nota cita o arquivo depois dele. */
export const DETALHE_MAXIMO_DA_RETIFICACAO = 1500

export type SituacaoDaRevisao =
  | { tipo: "confirmada"; rotulo: string }
  | { tipo: "sem-texto"; rotulo: string }
  | { tipo: "desatualizada"; rotulo: string }
  | { tipo: "a-conferir"; rotulo: string }

/** Como a revisão está diante da versão vigente. */
export function situacaoDaRevisao(revisao: RetificacaoExterna, versaoVigente: number): SituacaoDaRevisao {
  if (revisao.virouAVersao !== undefined) return { tipo: "confirmada", rotulo: `Virou a v${revisao.virouAVersao}` }
  if (!revisao.temTexto) return { tipo: "sem-texto", rotulo: "Sem texto para dividir" }
  if (revisao.sobreAVersao !== versaoVigente) {
    return { tipo: "desatualizada", rotulo: `Enviada sobre a v${revisao.sobreAVersao}` }
  }
  return { tipo: "a-conferir", rotulo: "A conferir" }
}

/**
 * A versão vigente que a tela considera: a do documento ou, se maior, a que
 * alguma revisão já virou. Logo depois da confirmação a lista nova pode chegar
 * antes do documento lido de novo, e a revisão anterior não pode voltar a
 * parecer a conferir sobre a versão que já passou.
 */
export function versaoVigenteDoRetificado(versaoDoDocumento: number, revisoes: RetificacaoExterna[]): number {
  return revisoes.reduce((maior, revisao) => Math.max(maior, revisao.virouAVersao ?? 0), versaoDoDocumento)
}

/** A revisão que a tela confere: a mais nova enviada sobre a versão vigente, com texto e ainda não confirmada. */
export function revisaoParaConferir(
  revisoes: RetificacaoExterna[],
  versaoVigente: number,
): RetificacaoExterna | undefined {
  return revisoes
    .filter((revisao) => situacaoDaRevisao(revisao, versaoVigente).tipo === "a-conferir")
    .reduce<RetificacaoExterna | undefined>(
      (maisNova, revisao) => (maisNova === undefined || revisao.revisao > maisNova.revisao ? revisao : maisNova),
      undefined,
    )
}

/** O que impede confirmar a versão nova; `null` quando está tudo dito. */
export function faltaNaConfirmacao({
  comparacao,
  natureza,
  detalhe,
  aceitouORascunho,
}: {
  comparacao: ComparacaoDaRetificacao
  natureza: string | null
  detalhe: string
  aceitouORascunho: boolean
}): string | null {
  if (!comparacao.arquivoMudaAlgo) {
    return `O arquivo tem o mesmo texto da v${comparacao.versaoVigente} nas seções que recebe: não há o que retificar.`
  }
  if (natureza === null) return "Diga se a retificação é erro material ou alteração substancial."
  if (detalhe.trim() === "") return "Descreva o que está sendo retificado."
  if (detalhe.trim().length > DETALHE_MAXIMO_DA_RETIFICACAO) {
    return `O detalhe precisa ter no máximo ${formatContagemBR(DETALHE_MAXIMO_DA_RETIFICACAO)} caracteres.`
  }
  if (comparacao.alteracoesDoRascunho.length > 0 && !aceitouORascunho) {
    return "Marque que aceita como ficam as seções com alteração do rascunho."
  }
  return null
}

/** As seções que a versão nova muda, sem as iguais à vigente. */
export function secoesQueMudam(comparacao: ComparacaoDaRetificacao) {
  return comparacao.secoes.filter((secao) => secao.situacao !== "igual")
}
