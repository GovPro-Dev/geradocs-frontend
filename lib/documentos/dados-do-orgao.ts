/**
 * O que só o órgão sabe e a IA pediu ao redigir a seção (decisão 202; ADR-192 do back-end).
 */

import type { EstadoDaIa } from "@/lib/api/hooks"
import { LIMITE_DA_ORIENTACAO, sobraDaOrientacao } from "@/lib/documentos/orientacao"
import type { DadoDoOrgao } from "@/lib/types"

/** Os que ainda faltam: os da seção gravada ou, com rascunho da IA à espera, os dele, que salvar vai aceitar. */
export function dadosPendentes(
  gravados: DadoDoOrgao[] | undefined,
  doRascunho: DadoDoOrgao[] | undefined,
  rascunhoPendente: boolean,
  resolvidos: string[],
): DadoDoOrgao[] {
  const itens = (rascunhoPendente ? doRascunho : gravados) ?? []
  return itens.filter((item) => !resolvidos.includes(item.dado))
}

/** As respostas como orientação à IA, uma por linha, depois da que a pessoa já tinha escrito. */
export function orientacaoComRespostas(orientacao: string, respostas: { dado: string; resposta: string }[]): string {
  return [orientacao.trim(), ...respostas.map(({ dado, resposta }) => `${dado}: ${resposta.trim()}.`)]
    .filter((linha) => linha !== "")
    .join("\n")
    .replaceAll("..", ".")
}

/** "Quem informa: setor de transporte. Onde achar: controle de saídas." */
export function origemDoDado(dado: DadoDoOrgao): string {
  return [
    ...(dado.quemInforma ? [`Quem informa: ${dado.quemInforma}.`] : []),
    ...(dado.ondeAchar ? [`Onde achar: ${dado.ondeAchar}.`] : []),
  ].join(" ")
}

/** Por que o "Gerar com as Respostas" não segue agora; nulo quando segue. */
export function motivoParaNaoUsar(estado: EstadoDaIa, orientacao: string): string | null {
  if (estado === "verificando") return "Verificando a IA..."
  if (estado === "sem-modelo") return "Nenhum modelo de IA configurado nesta instalação."
  if (estado === "sem-teto") return "A IA não está liberada para esta entidade. Fale com o administrador da plataforma."
  const passou = -sobraDaOrientacao(orientacao)
  return passou > 0
    ? `As respostas e a orientação passam ${passou} do limite de ${LIMITE_DA_ORIENTACAO} caracteres. Encurte-as.`
    : null
}
