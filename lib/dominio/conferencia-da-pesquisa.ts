import type {
  AchadoDaPesquisa,
  ConferenciaDaPesquisa,
  EscolhaDaNorma,
  NormaQueVale,
  ParametrosDaNorma,
  TipoDaNorma,
} from "@/lib/api/conferencia-da-pesquisa-client"

/**
 * O que a tela diz da conferência da pesquisa de preços (§172).
 *
 * <p>As regras e os números são do servidor da API. Aqui só há frase: como a norma se descreve, o que o
 * formulário da norma aceita e que achado aparece em que seção da Cotação.
 */

/** O limite da justificativa, o mesmo do servidor. */
export const MAXIMO_DA_JUSTIFICATIVA = 2000

export const ROTULO_DO_TIPO_DA_NORMA: Record<TipoDaNorma, string> = {
  IN_65: "IN SEGES/ME nº 65/2021",
  ORGANIZATION: "Norma do órgão",
  LAW_ONLY: "Lei nº 14.133/2021",
}

const plural = (quantos: number, um: string, varios: string) => `${quantos} ${quantos === 1 ? um : varios}`

/** Os parâmetros da norma numa linha, na ordem em que a pesquisa os usa. */
export function fraseDosParametros(parametros: ParametrosDaNorma): string {
  return [
    `mínimo de ${plural(parametros.minimoDePrecos, "preço", "preços")} por item`,
    `contratação similar de até ${plural(parametros.mesesDaSimilar, "mês", "meses")}`,
    `orçamento de fornecedor de até ${plural(parametros.mesesDoOrcamento, "mês", "meses")}`,
    parametros.aprovacaoAbaixoDoMinimo
      ? "aprovação da autoridade abaixo do mínimo"
      : "sem aprovação da autoridade abaixo do mínimo",
    ...(parametros.mesesDeValidade
      ? [`pesquisa concluída vale por ${plural(parametros.mesesDeValidade, "mês", "meses")}`]
      : []),
  ].join(" · ")
}

const POR_EXTENSO = ["", "um", "dois", "três", "quatro", "cinco", "seis", "sete", "oito", "nove", "dez"]

/** O mínimo da norma do processo, por extenso (§199.4). Sem a conferência, vale o da IN 65. */
export function menosQueOMinimo(conferencia?: ConferenciaDaPesquisa): string {
  const minimo = conferencia?.norma.parametros.minimoDePrecos ?? 3
  return `menos de ${POR_EXTENSO[minimo] ?? minimo} ${minimo === 1 ? "preço" : "preços"}`
}

/** Por que a norma vale, quando há o que dizer além do nome dela. */
export function fraseDoMotivo(norma: NormaQueVale): string | null {
  switch (norma.motivo) {
    case "DEFAULT":
      return "Já vem com o GeraDocs e vale até o órgão escolher outra norma."
    case "UNION_TRANSFER":
      return "O processo usa recurso da União por transferência voluntária: vale a Instrução Normativa 65 (art. 1º, § 2º)."
    case "REGULATION_NOT_IN_FORCE":
      return norma.citacaoDaNormaDoOrgao
        ? `${norma.citacaoDaNormaDoOrgao} não está mais em vigor: vale a Instrução Normativa 65 até o órgão escolher outra norma.`
        : "A norma escolhida saiu do acervo: vale a Instrução Normativa 65 até o órgão escolher outra norma."
    case "REGULATION_REPLACED":
      return norma.citacaoDaSubstituida
        ? `${norma.citacaoDaSubstituida}: norma substituída por ${norma.citacaoDaNormaDoOrgao}, que passou a valer nesta pesquisa. Os prazos e o mínimo do quadro foram mantidos.`
        : null
    case "CONFIGURED":
      return null
  }
}

/** O que o formulário da norma guarda enquanto a coordenação digita. */
export interface FormularioDaNorma {
  tipo: TipoDaNorma
  normaDoOrgaoId: string
  minimoDePrecos: string
  mesesDaSimilar: string
  mesesDoOrcamento: string
  aprovacaoAbaixoDoMinimo: boolean
  /** A norma não dá prazo à pesquisa inteira (§199): o campo dos meses fica desabilitado (§227). */
  semPrazoProprio: boolean
  mesesDeValidade: string
}

/** O formulário a partir do que a entidade escolheu; sem escolha, a IN 65 com os parâmetros dela. */
export function formularioDaNorma(escolhida: ParametrosDaNorma | null): FormularioDaNorma {
  return {
    tipo: escolhida?.tipo ?? "IN_65",
    normaDoOrgaoId: escolhida?.normaDoOrgaoId ?? "",
    minimoDePrecos: String(escolhida?.minimoDePrecos ?? 3),
    mesesDaSimilar: String(escolhida?.mesesDaSimilar ?? 12),
    mesesDoOrcamento: String(escolhida?.mesesDoOrcamento ?? 6),
    aprovacaoAbaixoDoMinimo: escolhida?.aprovacaoAbaixoDoMinimo ?? true,
    semPrazoProprio: !escolhida?.mesesDeValidade,
    mesesDeValidade: String(escolhida?.mesesDeValidade ?? ""),
  }
}

export interface ErrosDaNorma {
  normaDoOrgaoId?: string
  minimoDePrecos?: string
  mesesDaSimilar?: string
  mesesDoOrcamento?: string
  mesesDeValidade?: string
}

const inteiroEntre = (texto: string, minimo: number, maximo: number): number | null => {
  if (!/^\d{1,2}$/.test(texto.trim())) return null
  const numero = Number(texto.trim())
  return numero >= minimo && numero <= maximo ? numero : null
}

/** O que falta no formulário. Só a norma do órgão tem parâmetros a conferir: os tetos são os da lei. */
export function errosDaNorma(formulario: FormularioDaNorma): ErrosDaNorma {
  if (formulario.tipo !== "ORGANIZATION") return {}
  return {
    ...(formulario.normaDoOrgaoId === "" ? { normaDoOrgaoId: "Escolha a norma do órgão." } : {}),
    ...(inteiroEntre(formulario.minimoDePrecos, 1, 10) === null ? { minimoDePrecos: "De 1 a 10 preços." } : {}),
    ...(inteiroEntre(formulario.mesesDaSimilar, 1, 12) === null
      ? { mesesDaSimilar: "De 1 a 12 meses (Lei 14.133/21, art. 23, § 1º, II)." }
      : {}),
    ...(inteiroEntre(formulario.mesesDoOrcamento, 1, 6) === null
      ? { mesesDoOrcamento: "De 1 a 6 meses (Lei 14.133/21, art. 23, § 1º, IV)." }
      : {}),
    ...(!formulario.semPrazoProprio && inteiroEntre(formulario.mesesDeValidade, 1, 12) === null
      ? { mesesDeValidade: "De 1 a 12 meses, ou marque Sem prazo próprio." }
      : {}),
  }
}

/** A escolha como vai ao servidor. Só chame com o formulário sem erros. */
export function escolhaDaNorma(formulario: FormularioDaNorma): EscolhaDaNorma {
  if (formulario.tipo !== "ORGANIZATION") return { tipo: formulario.tipo }
  return {
    tipo: formulario.tipo,
    normaDoOrgaoId: formulario.normaDoOrgaoId,
    minimoDePrecos: Number(formulario.minimoDePrecos.trim()),
    mesesDaSimilar: Number(formulario.mesesDaSimilar.trim()),
    mesesDoOrcamento: Number(formulario.mesesDoOrcamento.trim()),
    aprovacaoAbaixoDoMinimo: formulario.aprovacaoAbaixoDoMinimo,
    ...(!formulario.semPrazoProprio ? { mesesDeValidade: Number(formulario.mesesDeValidade.trim()) } : {}),
  }
}

/** As regras que cada seção da Cotação mostra: o achado aparece onde o servidor o resolve. */
export const REGRAS_DAS_FONTES = [
  "PRIORITY_SOURCES",
  "SUPPLIER_CHOICE",
  "SIMILAR_CONTRACT_OLD",
  "DIRECT_QUOTE_OLD",
  "INVOICE_BASE",
] as const
// As duas dos pedidos de cotação (§174) ficam no quadro da pesquisa direta, que é onde se resolvem.
export const REGRAS_DA_PESQUISA_DIRETA = [
  "DIRECT_FEWER_THAN_THREE",
  "REQUEST_WITHOUT_OUTCOME",
  // As dos fornecedores (§199): resolvem-se consultando outro, ou conferindo a modalidade do processo.
  "SAME_COMPANY_SUPPLIERS",
  "SOLE_SOURCE_COMPETITION",
] as const
export const REGRAS_DAS_COLETAS = [
  "ITEM_NOT_PRICED",
  "NO_SUPPORT_DOCUMENT",
  // As das fontes complementares (§176): resolvem-se corrigindo ou desconsiderando a coleta.
  "REFERENCE_NOT_IDENTIFIED",
  "PUBLISHED_REFERENCE_OLD",
  "POSSIBLE_SAME_PURCHASE",
  // Todo o preço vem da Ata que se quer aderir (§182): resolve-se coletando outra fonte.
  "PRICE_FROM_CHOSEN_REGISTRY",
  // As da origem e do fornecedor (§199): reconferir, corrigir, desconsiderar ou justificar o preço do item.
  "ORIGIN_NOT_VALID",
  "ORIGIN_NOT_CHECKED",
  "SUPPLIER_NOT_IDENTIFIED",
] as const
export const REGRAS_DA_ANALISE = ["BELOW_MINIMUM", "DEVIATING_KEPT", "HIGH_VARIATION"] as const
// As duas da atualização pelo índice (§173) ficam junto do campo do índice, que é onde se resolvem.
export const REGRAS_DO_PRECO_DE_REFERENCIA = [
  "PANEL_ABOVE_MEDIAN",
  // O teto da CMED (§176) fica junto do quadro em que é informado.
  "ABOVE_CMED_CEILING",
  "CEILING_NOT_COMPARED",
  "PRICE_UPDATE_OFF",
  "PRICE_UPDATE_UNAVAILABLE",
] as const

const DAS_SECOES: readonly string[] = [
  ...REGRAS_DAS_FONTES,
  ...REGRAS_DA_PESQUISA_DIRETA,
  ...REGRAS_DAS_COLETAS,
  ...REGRAS_DA_ANALISE,
  ...REGRAS_DO_PRECO_DE_REFERENCIA,
  // A forma de cálculo é pedida pela seção do preço de referência, com o campo dela.
  "NO_METHOD",
]

/** Os achados das regras pedidas, na ordem do servidor. */
export function achadosDasRegras(conferencia: ConferenciaDaPesquisa, regras: readonly string[]): AchadoDaPesquisa[] {
  return conferencia.achados.filter((achado) => regras.includes(achado.regra))
}

/**
 * Os achados de regra que esta versão da tela não conhece (servidor da API mais novo). Aparecem na seção do
 * preço de referência, para que nada que impede a versão final fique sem ser mostrado.
 */
export function achadosDeRegraDesconhecida(conferencia: ConferenciaDaPesquisa): AchadoDaPesquisa[] {
  return conferencia.achados.filter((achado) => !DAS_SECOES.includes(achado.regra))
}

/** O achado dito numa linha: o item, quando há, e a mensagem do servidor. */
export function linhaDoAchado(achado: AchadoDaPesquisa): string {
  return achado.item ? `${achado.item}: ${achado.mensagem}` : achado.mensagem
}

/** A justificativa gravada de uma regra para um item, se houver. */
export function justificativaDaRegra(
  conferencia: ConferenciaDaPesquisa | undefined,
  regra: string,
  itemId: string | null,
): string | null {
  const achado = conferencia?.achados.find((a) => a.regra === regra && a.itemId === itemId)
  return achado?.justificativa?.texto ?? null
}

/** Se a conferência tem o achado da regra para o item. */
export function temAchado(conferencia: ConferenciaDaPesquisa, regra: string, itemId: string | null): boolean {
  return conferencia.achados.some((a) => a.regra === regra && a.itemId === itemId)
}

/** Quantas pendências a etapa final lista antes de resumir as outras. */
const PENDENCIAS_LISTADAS = 5

/** O que ainda impede a versão final, para a etapa de revisão: as primeiras, e quantas mais. */
export function pendenciasDaVersaoFinal(conferencia: ConferenciaDaPesquisa): string[] {
  const emAberto = conferencia.achados.filter((achado) => achado.emAberto).map(linhaDoAchado)
  const resto = emAberto.length - PENDENCIAS_LISTADAS
  return resto > 0 ? [...emAberto.slice(0, PENDENCIAS_LISTADAS), `E mais ${resto}.`] : emAberto
}

/** A linha que a autoridade assina quando o item fica abaixo do mínimo e a norma pede aprovação. */
export function linhaDeAcordo(conferencia: ConferenciaDaPesquisa): string {
  const minimo = conferencia.norma.parametros.minimoDePrecos
  return (
    `De acordo com a pesquisa com menos de ${plural(minimo, "preço", "preços")}, pela justificativa acima`
    + ` (${conferencia.norma.rotulo}).\n\nAutoridade competente: ______________________________`
  )
}
