/**
 * A busca assistida de preços (§170): o que a tela diz e decide sobre os candidatos que o servidor da API
 * devolveu.
 *
 * <p>Nada aqui calcula preço nem converte unidade. As regras são as da tela: que período pedir, que código
 * propor primeiro, o que dá para marcar, o que falta para importar e como contar o resultado.
 */

import type {
  BuscaPorTexto,
  CandidatoDePreco,
  MarcaDaIa,
  Municipio,
  Proximidade,
  ResultadoDaImportacao,
  TipoDoCatalogo,
} from "@/lib/api/busca-de-precos-client"
import type { ColetaDePreco } from "@/lib/api/procurement-client"
import { formatContagemBR } from "@/lib/format"

/**
 * Os caminhos da busca (§171). Pelo código só aparece o que passou pelo Compras.gov.br; pelo texto aparecem as
 * compras de qualquer ente publicadas no PNCP. O Banco de Preços em Saúde (§176) também é por código, e só tem
 * material: medicamento, insumo e equipamento de saúde.
 */
export type ModoDaBusca = "CODIGO" | "TEXTO" | "SAUDE"

export const MODOS_DA_BUSCA: { key: ModoDaBusca; label: string }[] = [
  { key: "CODIGO", label: "Pelo Código do Catálogo" },
  { key: "TEXTO", label: "Pelo Texto, no PNCP" },
  { key: "SAUDE", label: "Banco de Preços em Saúde" },
]

/** O servidor lê os primeiros 300 caracteres do texto da busca. */
export const MAXIMO_DO_TEXTO_DA_BUSCA = 300

/** Os períodos da busca. A IN SEGES/ME nº 65/2021, Art. 5º, I, conta um ano: a tela não oferece mais. */
export const PERIODOS_DA_BUSCA = [
  { value: "12", label: "Últimos 12 meses" },
  { value: "6", label: "Últimos 6 meses" },
  { value: "3", label: "Últimos 3 meses" },
] as const

export const ESFERAS_DA_BUSCA = [
  { value: "", label: "Todas as esferas" },
  { value: "MUNICIPAL", label: "Municipal" },
  { value: "STATE", label: "Estadual" },
  { value: "FEDERAL", label: "Federal" },
] as const

const UFS = "AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(" ")

export const UFS_DA_BUSCA = [{ value: "", label: "Todo o país" }, ...UFS.map((uf) => ({ value: uf, label: uf }))]

export const TIPOS_DO_CATALOGO = [
  { value: "MATERIAL", label: "Material" },
  { value: "SERVICE", label: "Serviço" },
] as const

/**
 * As datas do período pedido. Doze meses vai sem datas: é o padrão do servidor da API, e é a busca que
 * ele usa para saber quantos preços o código tem.
 *
 * @param hoje data AAAA-MM-DD de Brasília
 */
export function janelaDoPeriodo(meses: string, hoje: string): { de?: string; ate?: string } {
  if (meses !== "6" && meses !== "3") return {}
  const ano = Number(hoje.slice(0, 4))
  const mes = Number(hoje.slice(5, 7))
  const dia = Number(hoje.slice(8, 10))
  const inicio = new Date(Date.UTC(ano, mes - 1 - Number(meses), 1))
  // O dia que o mês de início não tem (31 em mês de 30) vira o último dele.
  const ultimo = new Date(Date.UTC(inicio.getUTCFullYear(), inicio.getUTCMonth() + 1, 0)).getUTCDate()
  inicio.setUTCDate(Math.min(dia, ultimo))
  return { de: inicio.toISOString().slice(0, 10), ate: hoje }
}

/** As bases em que se busca pelo código do catálogo: o CATMAT é o mesmo nas duas. */
const BASES_POR_CODIGO: readonly string[] = ["COMPRAS_GOV_PRICE_SEARCH", "HEALTH_PRICE_BANK"]

/**
 * O código por onde a busca do item começa: o que a demanda informou e, sem ele, o do preço importado
 * mais recente do item. O código não é gravado no item: a cotação não altera a demanda.
 */
export function codigoInicial(
  item: { id: string; codigoCatalogo?: string },
  coletas: readonly ColetaDePreco[],
): { codigo: string; tipo?: TipoDoCatalogo } | null {
  const doItem = item.codigoCatalogo?.trim()
  if (doItem) return { codigo: doItem }
  // O código de um preço do índice do PNCP pode ser de outro catálogo: só o da busca por código é proposto.
  const importadas = coletas
    .filter(
      (coleta) =>
        coleta.itemId === item.id &&
        coleta.origem !== undefined &&
        BASES_POR_CODIGO.includes(coleta.origem.base) &&
        coleta.origem.codigoCatalogo,
    )
    .sort((a, b) => b.registradaEm.localeCompare(a.registradaEm))
  const origem = importadas[0]?.origem
  if (!origem?.codigoCatalogo) return null
  return { codigo: origem.codigoCatalogo, ...(origem.tipoDoCatalogo ? { tipo: origem.tipoDoCatalogo } : {}) }
}

/** O código do catálogo tem de 1 a 9 dígitos. */
export function codigoValido(codigo: string): boolean {
  return /^\d{1,9}$/.test(codigo.trim())
}

/**
 * Quantos preços a busca achou, como o resumo diz. Nulo quando não veio preço e alguma base não respondeu:
 * a tela não afirma zero sobre o que ela não conseguiu ler.
 */
export function contagemDaBusca(total: number, estadosDasFontes: readonly string[]): string | null {
  if (total === 0 && estadosDasFontes.some((estado) => estado !== "ANSWERED")) return null
  return total === 1 ? "1 preço encontrado." : `${formatContagemBR(total)} preços encontrados.`
}

/** De quanto em quanto tempo a sugestão é relida enquanto a base pública ainda responde. */
export const ESPERA_DO_USO_MS = 4000
/** Quantas vezes a sugestão é relida sozinha: passa de um minuto, que é o prazo da base no servidor. */
export const MAXIMO_DE_RELEITURAS = 20

/**
 * Quando reler sem o servidor pedir a sugestão de código, a de fornecedores e a busca no PNCP: enquanto a base
 * estiver respondendo, até o teto de releituras. Falso para de reler.
 */
export function intervaloDaSugestao(pendente: boolean | undefined, leituras: number): number | false {
  return pendente === true && leituras <= MAXIMO_DE_RELEITURAS ? ESPERA_DO_USO_MS : false
}

/** Quantos preços o código tem na base, como a sugestão diz. */
export function usoDoCodigo(precos: number | null): string {
  if (precos === null) return "Preços ainda não contados"
  if (precos === 0) return "Nenhum preço em 12 meses"
  return precos === 1 ? "1 preço em 12 meses" : `${formatContagemBR(precos)} preços em 12 meses`
}

const ROTULO_DA_MARCA: ReadonlyMap<string, string> = new Map([
  ["HIGHEST_DISCOUNT", "Maior desconto"],
  ["JUDICIAL_PURCHASE", "Compra por ordem judicial"],
  ["NATURAL_PERSON_SUPPLIER", "Fornecedor pessoa física"],
  ["NO_UNIT", "Sem unidade na fonte"],
  ["PRICE_FAR_FROM_ESTIMATE", "Preço distante do estimado na compra"],
  ["PRICE_FAR_FROM_OTHERS", "Preço distante dos demais"],
  ["PRICE_ROUNDED_BY_SOURCE", "Preço arredondado pela fonte"],
  ["QUANTITY_ONE", "Quantidade 1"],
  ["REPEATED_ITEM_IN_PURCHASE", "Item repetido na compra"],
  ["RESULT_BEFORE_PUBLICATION", "Resultado anterior à publicação"],
  ["RESULT_DATE_OUTSIDE_WINDOW", "Resultado fora do período"],
  ["UNIT_DIFFERS_FROM_ITEM", "Unidade diferente da do item"],
  ["UNIT_WITHOUT_SIZE", "Unidade sem tamanho"],
])

const ROTULO_DO_IMPEDIMENTO: ReadonlyMap<string, string> = new Map([
  ["INVALID_DISCOUNT", "Desconto inválido na fonte"],
  ["PRICE_ABOVE_LIMIT", "Preço acima do que a pesquisa aceita"],
  ["PRICE_BELOW_ONE_CENT", "Preço abaixo do que a pesquisa aceita"],
])

/** Os rótulos dos códigos que a tela conhece. O servidor mais novo pode mandar um que ela ainda não sabe dizer. */
function rotulos(mapa: ReadonlyMap<string, string>, codigos: readonly string[]): string[] {
  return codigos.map((codigo) => mapa.get(codigo)).filter((rotulo) => rotulo !== undefined)
}

/** As marcas do candidato que a tela sabe dizer. A que ela não conhece não aparece. */
export function marcasDoCandidato(candidato: Pick<CandidatoDePreco, "marcas">): string[] {
  return rotulos(ROTULO_DA_MARCA, candidato.marcas)
}

/** Por que o candidato não pode ser importado. */
export function impedimentosDoCandidato(
  candidato: Pick<CandidatoDePreco, "impedimentos" | "importavel" | "jaImportado">,
): string[] {
  if (candidato.jaImportado) return ["Já está na pesquisa"]
  const conhecidos = rotulos(ROTULO_DO_IMPEDIMENTO, candidato.impedimentos)
  return conhecidos.length > 0 || candidato.importavel ? conhecidos : ["Não pode ser importado"]
}

const ROTULO_DO_VEREDITO: Readonly<Record<MarcaDaIa["veredito"], string>> = {
  COMPATIBLE: "compatível",
  DOUBTFUL: "duvidoso",
  INCOMPATIBLE: "incompatível",
}

const TOM_DO_VEREDITO = { COMPATIBLE: "success", DOUBTFUL: "warning", INCOMPATIBLE: "danger" } as const

const ROTULO_DO_MOTIVO: ReadonlyMap<string, string> = new Map([
  ["DIFFERENT_SPECIFICATION", "outra especificação"],
  ["DIFFERENT_UNIT", "outra unidade"],
  ["KIT_OR_BUNDLE", "kit ou conjunto"],
  ["DIFFERENT_SCOPE", "outro escopo"],
  ["COMPATIBLE_PRODUCT", "similar, e não o original"],
  ["INSUFFICIENT_DESCRIPTION", "descrição insuficiente"],
])

/** De onde veio a marca: a regra da plataforma decide sem IA. */
export function origemDaMarca(ia: Pick<MarcaDaIa, "porRegra">): string {
  return ia.porRegra ? "Regra" : "IA"
}

/** A etiqueta da marca: o veredito e, quando não é compatível, o motivo que a tela conhece. */
export function etiquetaDaIa(ia: MarcaDaIa): { texto: string; tom: "success" | "warning" | "danger" } {
  if (ia.indeterminado) return { texto: `${origemDaMarca(ia)}: falta dado para decidir`, tom: "warning" }
  const motivo = ia.veredito === "COMPATIBLE" ? undefined : ROTULO_DO_MOTIVO.get(ia.motivo)
  return {
    texto: `${origemDaMarca(ia)}: ${ROTULO_DO_VEREDITO[ia.veredito]}${motivo ? `, ${motivo}` : ""}`,
    tom: TOM_DO_VEREDITO[ia.veredito],
  }
}

/** Dá para marcar o candidato para importar. A marca da IA não impede: quem decide é o servidor. */
export function selecionavel(candidato: Pick<CandidatoDePreco, "importavel" | "jaImportado">): boolean {
  return candidato.importavel && !candidato.jaImportado
}

const ORDEM_DO_VEREDITO = { COMPATIBLE: 0, DOUBTFUL: 2, INCOMPATIBLE: 3 } as const

/**
 * Os compatíveis primeiro, e no fim os incompatíveis (§218). O que ainda não tem marca fica no meio, e entre iguais
 * vale a ordem do servidor. Com `fixa`, a lista que a pessoa já está marcando não muda de lugar.
 */
export function compativeisPrimeiro<T extends Pick<CandidatoDePreco, "registro" | "ia">>(
  candidatos: readonly T[],
  vereditos: Readonly<Record<string, MarcaDaIa>>,
  fixa: readonly string[] | null = null,
): T[] {
  const ordem = (candidato: T) => {
    const marca = candidato.ia ?? vereditos[candidato.registro]
    if (!marca) return 1
    return marca.indeterminado ? ORDEM_DO_VEREDITO.DOUBTFUL : ORDEM_DO_VEREDITO[marca.veredito]
  }
  const lugar = new Map(fixa?.map((registro, indice) => [registro, indice]))
  const fixo = ({ registro }: T) => lugar.get(registro) ?? lugar.size
  return candidatos.toSorted((a, b) => fixo(a) - fixo(b) || (lugar.has(a.registro) ? 0 : ordem(a) - ordem(b)))
}

/** O candidato cuja unidade na fonte difere da do item: só entra com a equivalência declarada. */
export function pedeEquivalencia(candidato: Pick<CandidatoDePreco, "marcas">): boolean {
  return candidato.marcas.includes("UNIT_DIFFERS_FROM_ITEM")
}

/** As unidades da fonte, sem repetir, dos candidatos que pedem a declaração de equivalência. */
export function unidadesADeclarar(candidatos: readonly Pick<CandidatoDePreco, "marcas" | "unidadeDaFonte">[]): string[] {
  const unidades = candidatos.filter(pedeEquivalencia).map((candidato) => candidato.unidadeDaFonte ?? "sem unidade")
  return [...new Set(unidades)]
}

/** O que falta para importar, dito pelo botão travado. Nulo quando nada falta. */
export function impedimentoDaImportacao(
  escolhidos: readonly Pick<CandidatoDePreco, "marcas" | "unidadeDaFonte">[],
  declarou: boolean,
): string | null {
  if (escolhidos.length === 0) return "Marque os preços que entram na pesquisa."
  if (!declarou && escolhidos.some(pedeEquivalencia)) return "Declare a equivalência das unidades para importar."
  return null
}

/** O que a importação fez, em uma frase: quantos entraram, quantos o servidor recusou e se ela parou. */
export function resumoDaImportacao(resultado: ResultadoDaImportacao): string {
  const partes = [
    resultado.importados === 1 ? "1 preço importado." : `${resultado.importados} preços importados.`,
    ...(resultado.recusas.length === 1 ? ["1 recusado."] : []),
    ...(resultado.recusas.length > 1 ? [`${resultado.recusas.length} recusados.`] : []),
    ...(resultado.falha ? [`A importação parou: ${resultado.falha}`] : []),
  ]
  return partes.join(" ")
}

/**
 * Os registros que ainda vão à IA: os que estão à vista, sem marca e ainda não pedidos, até o lote.
 *
 * <p>O que já foi pedido não volta: a IA pode não saber avaliar um candidato, e pedir de novo a cada
 * mudança da tela gastaria o limite da entidade sem trazer marca.
 */
export function pendentesDeTriagem(
  aVista: readonly Pick<CandidatoDePreco, "registro" | "ia">[],
  vereditos: Readonly<Record<string, MarcaDaIa>>,
  pedidos: ReadonlySet<string>,
  lote: number,
): string[] {
  return aVista
    .filter((candidato) => !candidato.ia && !Object.hasOwn(vereditos, candidato.registro) && !pedidos.has(candidato.registro))
    .slice(0, lote)
    .map((candidato) => candidato.registro)
}

/** As palavras que o servidor da API não procura no catálogo. */
const VAZIAS_NO_CATALOGO = new Set(["das", "dos", "para", "com", "por", "uma", "nos", "nas"])

/** Se o texto tem o que procurar no catálogo: uma palavra com três letras ou um número. Sem isso o servidor recusa. */
export function procuravelNoCatalogo(texto: string): boolean {
  return texto
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .some((palavra) => /\d/.test(palavra) || (palavra.length >= 3 && !VAZIAS_NO_CATALOGO.has(palavra)))
}

/** O texto por onde a busca por texto do item começa: a descrição dele, até o que o servidor lê. */
export function textoInicial(descricao: string): string {
  return descricao.trim().slice(0, MAXIMO_DO_TEXTO_DA_BUSCA)
}

/** O município como a tela o escreve. */
export function nomeDoMunicipio(municipio: Pick<Municipio, "nome" | "uf">): string {
  return `${municipio.nome} (${municipio.uf})`
}

/** A procura de município pede ao menos duas letras, como o servidor. */
export function municipioProcuravel(texto: string): boolean {
  return texto.trim().length >= 2
}

const ROTULO_DA_PROXIMIDADE: Readonly<Record<Proximidade, string | null>> = {
  CITY: "Mesmo município",
  STATE: "Mesma UF",
  REGION: "Mesma região",
  COUNTRY: null,
}

/** A etiqueta de proximidade da compra. A do resto do país não leva etiqueta. */
export function etiquetaDaProximidade(proximidade: Proximidade | null): string | null {
  return proximidade ? ROTULO_DA_PROXIMIDADE[proximidade] : null
}

/**
 * O aviso de que a busca por texto afrouxou: com poucos preços com todas as palavras, o servidor aceita os
 * que têm parte delas, e a descrição de cada um precisa ser conferida. Nulo quando todas foram exigidas.
 */
export function avisoDeAfrouxamento(texto: Pick<BuscaPorTexto, "palavras" | "exigidas">): string | null {
  const total = texto.palavras.length
  if (texto.exigidas >= total) return null
  return `Poucos preços têm as ${total} palavras da busca. Vieram também os que têm ${texto.exigidas} delas: confira a descrição de cada um.`
}

/** Quantas palavras da busca o candidato tem, dito só quando faltou alguma. */
export function casamentoParcial(
  candidato: Pick<CandidatoDePreco, "palavrasCasadas">,
  palavras: number,
): string | null {
  const casadas = candidato.palavrasCasadas
  if (casadas === null || casadas >= palavras) return null
  return `${casadas} de ${palavras} palavras`
}

/** O órgão comprador como a linha do candidato o escreve. Na busca por texto o município vai junto. */
export function orgaoDoCandidato(
  candidato: Pick<CandidatoDePreco, "orgao" | "uf" | "municipio">,
  comMunicipio: boolean,
): string {
  if (!candidato.orgao) return "Órgão não informado"
  const lugar = [comMunicipio ? candidato.municipio : null, candidato.uf].filter(Boolean).join("/")
  return lugar ? `${candidato.orgao} (${lugar})` : candidato.orgao
}
