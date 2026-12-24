/**
 * Os avisos que o servidor devolve com o rascunho da IA, separados pelo que pedem de quem redige.
 *
 * O aviso de referência federal (ADR-079 e ADR-091 do back-end) aponta norma ou sistema da União que ficou no texto
 * de um órgão municipal: quem redige precisa vê-lo sem abrir nada. Ele ia para a lista recolhida "fontes não
 * integradas", com o nome errado, e no teste de tela em produção de 10/12/2026 ninguém o viu.
 */
const INICIO_DO_AVISO_FEDERAL = "O texto traz referência do âmbito federal"
/** O que a IA não trouxe nas duas tentativas: a frase do servidor ou o item que se compra (ADR-168 do back-end). */
const INICIO_DO_QUE_FICOU_DE_FORA = "A IA deixou de fora"

export interface AvisosDoRascunho {
  /** Referência federal que ficou no texto e o que a IA deixou de fora: aparecem logo abaixo da seção. */
  aVista: string[]
  /** Os demais avisos da preparação, como as fontes que não entraram no pedido. */
  demais: string[]
}

export function separarAvisosDoRascunho(avisos: readonly string[]): AvisosDoRascunho {
  const ehAVista = (aviso: string) =>
    aviso.startsWith(INICIO_DO_AVISO_FEDERAL) || aviso.startsWith(INICIO_DO_QUE_FICOU_DE_FORA)
  return { aVista: avisos.filter(ehAVista), demais: avisos.filter((aviso) => !ehAVista(aviso)) }
}

/**
 * O aviso depois de "Gerar com IA". Quando o texto volta igual ao que já estava na seção, dizer "Rascunho gerado"
 * faz parecer que a IA revisou e aprovou o texto. No reteste de 15/12/2026, sete em cada dez gerações sobre texto
 * existente voltaram iguais e a tela não avisava (C-67, ADR-108 do back-end). As linhas em branco não contam.
 */
export function avisoDaGeracao(antes: string, depois: string): string {
  const normalizar = (texto: string) => texto.replace(/\r/g, "").replace(/\n\s*\n/g, "\n").trim()
  if (normalizar(antes) !== "" && normalizar(antes) === normalizar(depois)) {
    return "A IA não encontrou o que mudar: o texto da seção ficou como estava."
  }
  return "Rascunho gerado. Revise os fatos e as lacunas antes de salvar."
}
