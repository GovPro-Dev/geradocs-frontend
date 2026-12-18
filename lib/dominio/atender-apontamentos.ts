import type { EstadoDaIa } from "@/lib/api/hooks"
import type { Apontamento, ApontamentoDoDocumento, ApontamentoInput } from "@/lib/types"

/**
 * Atender apontamentos no editor (ADR-114 do back-end): quais itens a seção mostra, quais vêm marcados e por que o
 * "Atender com IA" não pode seguir. Quem decide continua sendo o servidor, que confere tudo de novo.
 */

/** Quantos itens vão num pedido, como no servidor. */
export const LIMITE_DE_APONTAMENTOS = 15

/** O apontamento como o formulário de correção o envia, agora preso à seção. */
export function entradaDoApontamento(apontamento: Apontamento, secaoCodigo: string): ApontamentoInput {
  return {
    resumo: apontamento.resumo,
    trecho: apontamento.trecho,
    pagina: apontamento.pagina ?? null,
    documentoAlvo: apontamento.documentoAlvo ?? null,
    secaoAlvo: secaoCodigo,
    condicionaSeguimento: apontamento.condicionaSeguimento,
  }
}

/** Os itens desta seção e os do documento sem seção, que aparecem em todas. */
export function apontamentosDaSecao(itens: ApontamentoDoDocumento[], secaoCodigo: string): ApontamentoDoDocumento[] {
  return itens.filter((item) => {
    const secao = item.apontamento.secaoAlvo?.codigo
    return secao === undefined || secao === secaoCodigo
  })
}

export function abertos(itens: ApontamentoDoDocumento[]): ApontamentoDoDocumento[] {
  return itens.filter((item) => item.apontamento.situacao === "aberto")
}

/**
 * As seções que o modo "Atender Apontamentos" da etapa final percorre (ADR-116 do back-end), na ordem do documento:
 * as que têm item aberto que vem marcado, com esses itens até o limite do pedido.
 */
export function secoesApontadas(
  itens: ApontamentoDoDocumento[],
  secoes: { id: string }[],
): { secaoId: string; itens: ApontamentoDoDocumento[] }[] {
  const marcaveis = abertos(itens).filter((item) => item.motivoDesmarcado === undefined)
  return secoes
    .map((secao) => ({
      secaoId: secao.id,
      itens: marcaveis
        .filter((item) => item.apontamento.secaoAlvo?.codigo === secao.id)
        .slice(0, LIMITE_DE_APONTAMENTOS),
    }))
    .filter((secao) => secao.itens.length > 0)
}

/** Os itens abertos do documento sem seção: ficam fora do modo, porque não há seção para conferir. */
export function abertosSemSecao(itens: ApontamentoDoDocumento[]): ApontamentoDoDocumento[] {
  return abertos(itens).filter((item) => item.apontamento.secaoAlvo === undefined)
}

/** Os abertos sem motivo para ficar de fora, até o limite do pedido. */
export function marcadosDeInicio(itens: ApontamentoDoDocumento[]): string[] {
  return abertos(itens)
    .filter((item) => item.motivoDesmarcado === undefined)
    .slice(0, LIMITE_DE_APONTAMENTOS)
    .map((item) => item.apontamento.id)
}

/** O rótulo do item na tela: "Parecer jurídico nº 9/2026 · Procuradoria, item 3". */
export function rotuloDoItem(item: ApontamentoDoDocumento): string {
  return `${item.manifestacao}, item ${item.apontamento.ordem}`
}

/** Por que o "Atender com IA" não segue agora; nulo quando segue. */
export function motivoParaNaoAtender(estado: EstadoDaIa, texto: string, marcados: number): string | null {
  if (estado === "verificando") return "Verificando a IA..."
  if (estado === "sem-modelo") return "Nenhum modelo de IA configurado nesta instalação."
  if (estado === "sem-teto") return "A IA não está liberada para esta entidade. Fale com o administrador da plataforma."
  if (texto.trim() === "") return "Escreva o texto da seção antes: a IA revisa o que já está escrito."
  if (marcados === 0) return "Marque ao menos um apontamento."
  if (marcados > LIMITE_DE_APONTAMENTOS) {
    return `Marque até ${LIMITE_DE_APONTAMENTOS} apontamentos por vez. Atenda os outros depois.`
  }
  return null
}

/**
 * O detalhe que a geração traz pronto (ADR-114): só quando o servidor escolheu a natureza e o campo continua vazio.
 * O que o servidor escreveu nunca é trocado.
 */
export function detalhePreenchido(detalheAtual: string, sugestao: string | undefined): string | null {
  if (!sugestao || detalheAtual.trim() !== "") return null
  return sugestao
}
