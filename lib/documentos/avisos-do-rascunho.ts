/**
 * Os avisos que o servidor devolve com o rascunho da IA, separados pelo que pedem de quem redige.
 *
 * O aviso de referência federal (ADR-079 e ADR-091 do back-end) aponta norma ou sistema da União que ficou no texto
 * de um órgão municipal: quem redige precisa vê-lo sem abrir nada. Ele ia para a lista recolhida "fontes não
 * integradas", com o nome errado, e no teste de tela em produção de 10/12/2026 ninguém o viu.
 */
const INICIO_DOS_AVISOS_A_VISTA = [
  "O texto traz referência do âmbito federal",
  // ADR-168 do back-end: o que faltou, a frase sem registro que virou lacuna e a citação ao ETP que a IA não leu.
  "A IA deixou de fora",
  "Virou lacuna",
  "O texto cita o ETP",
  // ADR-190 do back-end: o fato do processo que a plataforma pôs no texto, o que confere e o que ainda se decide.
  "Acrescentado pela plataforma",
  "Confira",
  "Divergência aberta",
  "Falta decidir para esta seção",
]

export interface AvisosDoRascunho {
  /** O que pede conferência antes de salvar: aparece logo abaixo da seção. */
  aVista: string[]
  /** Os demais avisos da preparação, como as fontes que não entraram no pedido. */
  demais: string[]
}

export function separarAvisosDoRascunho(avisos: readonly string[]): AvisosDoRascunho {
  const ehAVista = (aviso: string) => INICIO_DOS_AVISOS_A_VISTA.some((inicio) => aviso.startsWith(inicio))
  return { aVista: avisos.filter(ehAVista), demais: avisos.filter((aviso) => !ehAVista(aviso)) }
}

/** A fonte com que o servidor marca cada trecho de documento incorporado consultado (ADR-143 do back-end). */
export const DOCUMENTO_INCORPORADO = "Documento incorporado"

/** Os documentos incorporados que a IA consultou (§159), que vêm entre os dados de origem. */
export function documentosConsultados({ evidence }: { evidence: readonly { source: string; fact: string }[] }): string[] {
  return evidence.filter((item) => item.source === DOCUMENTO_INCORPORADO).map((item) => item.fact)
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
