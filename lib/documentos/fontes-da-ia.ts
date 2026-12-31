import type { OrigemDaSecao, SecaoDocumento, TipoDocumento } from "@/lib/types"

/**
 * O que a IA lê para redigir uma seção, dito como o servidor da API o faz (§199).
 *
 * <p>Prometer mais do que a IA viu leva a pessoa a confiar numa conferência que não houve; dizer menos esconde o que
 * foi lido. Estas fontes espelham `DocumentAuthoringUseCases.prepareSection` do back-end (`usesPriceResearch`,
 * `usesPcaFacts`, as seções de origem e as normas). As outras seções do mesmo documento e a base incorporada também
 * vão, quando existem, e ficam fora da frase: a base usada aparece junto do rascunho.
 */

/** Vale em toda seção: as normas são as do órgão e as gerais que tratam do assunto. */
export const FONTES_PADRAO = "no DFD, no processo e nas normas"

const PESQUISA = "na pesquisa de preços"
const ALTERNATIVAS = "nas alternativas de mercado"

export interface LeituraDaIa {
  /** O documento segue um modelo, da AGU ou do órgão: a seção é achada pelo assunto, e não pelo código. */
  comModelo: boolean
  /** O orçamento sigiloso tira os preços do documento que o fornecedor lê. */
  semOrcamento: boolean
  /** O que os outros documentos e os dados do processo oferecem à seção. */
  origens: readonly OrigemDaSecao[]
  /** A pesquisa tem contratação semelhante para o levantamento de mercado do ETP. */
  comExemplos?: boolean
}

type SecaoLida = Pick<SecaoDocumento, "id" | "assuntos" | "textoDaMinuta">

/**
 * Os assuntos que decidem a leitura, na Estrutura GeraDocs. O servidor da API só manda os assuntos nas seções de modelo
 * (`estrutura-geradocs-assuntos.json` do back-end). Nela, o edital não tem seção de orçamento.
 */
const ASSUNTOS_DA_ESTRUTURA_PROPRIA: Partial<Record<TipoDocumento, Readonly<Record<string, string>>>> = {
  TR: { "2": "NECESSIDADE", "9": "ESTIMATIVA_DO_VALOR" },
  Aviso: { "3": "VALOR_ESTIMADO" },
}

/** Onde a pesquisa de preços vai à IA: pelo código no ETP e na Cotação, pelo assunto nos demais. */
const COM_PESQUISA: Partial<Record<TipoDocumento, readonly string[]>> = {
  ETP: ["6"],
  "Cotação": ["2", "3", "4", "5"],
  TR: ["ESTIMATIVA_DO_VALOR"],
  Edital: ["ORCAMENTO", "VALOR_ESTIMADO"],
  Aviso: ["ORCAMENTO", "VALOR_ESTIMADO"],
}

const COM_PCA: Partial<Record<TipoDocumento, readonly string[]>> = { ETP: ["2"], TR: ["NECESSIDADE"] }

const NO_DOCUMENTO: Record<TipoDocumento, string> = {
  "Cotação": "na Cotação",
  ETP: "no ETP",
  Mapa: "no Mapa de Riscos",
  TR: "no TR",
  Edital: "no Edital",
  Aviso: "no Aviso",
  Contrato: "no Contrato",
}

/** O dado do processo que ocupa o lugar da seção de origem, pelo código dele. Os dos DFDs já estão na frase. */
const DO_DADO: ReadonlyMap<string, string | null> = new Map([
  ["ENTREGA", null],
  ["SRP", null],
  ["COMPARACAO", ALTERNATIVAS],
  ["SOLUCAO", ALTERNATIVAS],
  ["FORNECEDOR", PESQUISA],
  ["PROPOSTA", PESQUISA],
  ["CMED", PESQUISA],
])

/** Quanto de cada origem vai ao pedido, e quanto vai ao todo (`SourceSectionsForAi`). */
const MAXIMO_POR_ORIGEM = 4_000
const MAXIMO_DAS_ORIGENS = 12_000

function daOrigem({ documento, secaoDeOrigem }: OrigemDaSecao): string | null {
  const dado = DO_DADO.get(secaoDeOrigem)
  return dado === undefined ? NO_DOCUMENTO[documento] : dado
}

/** As origens que cabem no pedido. A do processo anterior só se traz à mão: a IA não a lê. */
function lidas(origens: readonly OrigemDaSecao[]): OrigemDaSecao[] {
  let total = 0
  return origens.filter((origem) => {
    if (!origem.texto || origem.processoAnterior) return false
    const tamanho = Math.min(origem.texto.length, MAXIMO_POR_ORIGEM)
    if (total + tamanho > MAXIMO_DAS_ORIGENS) return false
    total += tamanho
    return true
  })
}

function chavesDa(tipo: TipoDocumento, secao: SecaoLida, comModelo: boolean): string[] {
  const proprio = comModelo ? undefined : ASSUNTOS_DA_ESTRUTURA_PROPRIA[tipo]?.[secao.id]
  return tipo === "ETP" || tipo === "Cotação" ? [secao.id] : (secao.assuntos ?? (proprio ? [proprio] : []))
}

/** A seção trata de valor, e a IA a escreve com a pesquisa de preços do processo. */
export function usaPesquisaDePrecos(tipo: TipoDocumento, secao: SecaoLida, comModelo: boolean): boolean {
  return chavesDa(tipo, secao, comModelo).some((chave) => COM_PESQUISA[tipo]?.includes(chave))
}

/** As fontes da seção, prontas para "Rascunho com base ...". */
export function fontesDaIa(
  tipo: TipoDocumento | undefined,
  secao: SecaoLida | undefined,
  { comModelo, semOrcamento, origens, comExemplos = false }: LeituraDaIa,
): string {
  if (!tipo || !secao) return FONTES_PADRAO
  const chaves = chavesDa(tipo, secao, comModelo)
  const esta = (onde: Partial<Record<TipoDocumento, readonly string[]>>) =>
    chaves.some((chave) => onde[tipo]?.includes(chave))
  const noMercado = tipo === "ETP" && secao.id === "5"

  const dasOrigens = lidas(origens).map(daOrigem)
  const comPesquisa = (usaPesquisaDePrecos(tipo, secao, comModelo) && !semOrcamento) || (noMercado && comExemplos) || dasOrigens.includes(PESQUISA)
  const fontes = [
    "no DFD",
    ...(esta(COM_PCA) ? ["no PCA"] : []),
    ...(noMercado || dasOrigens.includes(ALTERNATIVAS) ? [ALTERNATIVAS] : []),
    ...(comPesquisa ? [PESQUISA] : []),
    // A Cotação é a própria pesquisa: com ela dita, repeti-la só alonga a frase.
    ...dasOrigens.filter((fonte) => fonte !== null && !(comPesquisa && fonte === NO_DOCUMENTO["Cotação"])),
    ...(secao.textoDaMinuta ? ["na minuta"] : []),
    "no processo",
  ]
  return `${[...new Set(fontes)].join(", ")} e nas normas`
}
