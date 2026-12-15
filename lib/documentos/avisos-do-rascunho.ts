/**
 * Os avisos que o servidor devolve com o rascunho da IA, separados pelo que pedem de quem redige.
 *
 * O aviso de referência federal (ADR-079 e ADR-091 do back-end) aponta norma ou sistema da União que ficou no texto
 * de um órgão municipal: quem redige precisa vê-lo sem abrir nada. Ele ia para a lista recolhida "fontes não
 * integradas", com o nome errado, e no teste de tela em produção de 10/12/2026 ninguém o viu.
 */
const INICIO_DO_AVISO_FEDERAL = "O texto traz referência do âmbito federal"

export interface AvisosDoRascunho {
  /** Referências federais que ficaram no texto: aparecem logo abaixo da seção. */
  federais: string[]
  /** Os demais avisos da preparação, como as fontes que não entraram no pedido. */
  demais: string[]
}

export function separarAvisosDoRascunho(avisos: readonly string[]): AvisosDoRascunho {
  const federais = avisos.filter((aviso) => aviso.startsWith(INICIO_DO_AVISO_FEDERAL))
  return { federais, demais: avisos.filter((aviso) => !aviso.startsWith(INICIO_DO_AVISO_FEDERAL)) }
}
