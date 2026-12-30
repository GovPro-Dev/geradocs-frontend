/**
 * A pesquisa de preços: da série coletada ao preço de referência.
 *
 * <p>A <b>IN SEGES/ME nº 65/2021</b> é a referência aqui. É federal: o município só a segue se a
 * adotou ou se usa recurso da União. O Art. 3º diz o que a
 * pesquisa precisa conter — caracterização das fontes, série de preços, método
 * estatístico e memória de cálculo. O Art. 6º diz como tratar os preços: média,
 * mediana ou menor valor, "desde que o cálculo incida sobre um conjunto de três
 * ou mais preços".
 *
 * <p>O que este módulo <b>não</b> faz é decidir o que descartar. O Art. 6º, § 2º
 * admite desconsiderar valores inexequíveis, inconsistentes ou excessivamente
 * elevados, mas o § 3º exige que o critério seja "fundamentado e descrito no
 * processo" — ou seja, é do servidor, e não da plataforma. O que a plataforma
 * faz é <b>apontar o que merece exame</b> e dizer que o critério precisa ser
 * escrito.
 *
 * <p>Desde a §166, o servidor tira o preço do cálculo com o motivo, sem apagá-lo:
 * a série, a análise e o preço de referência contam só os preços considerados, e
 * o desconsiderado segue na pesquisa, com o motivo. Os números da série (menor,
 * maior, média, mediana, variação, série curta e preço destoante), o preço de
 * referência e o total são calculados pelo servidor da API
 * ({@link PrecoDeReferencia}): este módulo agrupa as coletas e escreve os números,
 * sem refazer conta nenhuma. A conta da tela, em ponto flutuante, saía um centavo
 * diferente da do servidor na mesma Cotação.
 */

import type {
  ColetaDePreco,
  ItemDaReferencia,
  PrecoDeReferencia,
  SerieDePrecos,
  TipoDaFonte,
} from "@/lib/api/procurement-client"
import type { ConferenciaDaPesquisa } from "@/lib/api/conferencia-da-pesquisa-client"
import type { PedidoDeCotacao } from "@/lib/api/pesquisa-direta-client"
import { linhasDaPesquisaDireta } from "@/lib/dominio/pesquisa-direta"
import { semCpf } from "@/lib/dominio/coleta-de-preco"
import { valeAHoraDoAcesso } from "@/lib/dominio/fonte-publicada"
import {
  formatBRL,
  formatData,
  formatDataHora,
  formatNumeroBR,
  formatPrecoUnitario,
  parseValorBR,
} from "@/lib/format"
import type { MetodoDaEstimativa } from "@/lib/types"

import { justificativaDaRegra, linhaDeAcordo, menosQueOMinimo, temAchado } from "./conferencia-da-pesquisa"
import { tabelaEmTexto } from "./tabela"
import { linhasDoTeto } from "./teto-da-cmed"

/** "2000" vira "2.000" e "12.5" vira "12,5": a quantidade como o documento escreve. */
function formatQuantidade(quantidade: number): string {
  return quantidade.toLocaleString("pt-BR", { maximumFractionDigits: 3 })
}

/** O mesmo tipo da estimativa do processo (ADR-051 do back-end). */
export type MetodoDeApuracao = MetodoDaEstimativa

export const ROTULO_DO_METODO: Record<MetodoDeApuracao, string> = {
  media: "Média dos preços obtidos",
  mediana: "Mediana dos preços obtidos",
  menor: "Menor dos preços obtidos",
}

/**
 * Os parâmetros prioritários: incisos I e II do Art. 23, § 1º (IN SEGES/ME nº 65/2021, Art. 5º, § 1º).
 *
 * <p>O tipo vem classificado do servidor da API. Antes a tela procurava "§ 1º, I" no texto do
 * fundamento, o que casava também com os incisos II, III e IV: toda fonte da lista virava
 * prioritária (§166).
 */
export function ehPrioritaria(tipo: TipoDaFonte): boolean {
  return tipo === "sistema-oficial" || tipo === "contratacao-similar"
}

/** Se alguma coleta veio de um parâmetro prioritário. */
export function usouFontePrioritaria(coletas: ColetaDePreco[]): boolean {
  return coletas.some((c) => ehPrioritaria(c.tipoDaFonte))
}

/** O inciso do Art. 23, § 1º, de cada tipo de fonte; `outra` não tem. */
export const INCISO_DO_TIPO: Record<TipoDaFonte, string | null> = {
  "sistema-oficial": "I",
  "contratacao-similar": "II",
  "referencia-publicada": "III",
  fornecedor: "IV",
  "notas-fiscais": "V",
  outra: null,
}

/** O preço que o servidor tirou do cálculo: o motivo sempre existe. */
export type ColetaDesconsiderada = ColetaDePreco & { desconsiderada: NonNullable<ColetaDePreco["desconsiderada"]> }

function foiDesconsiderada(coleta: ColetaDePreco): coleta is ColetaDesconsiderada {
  return coleta.desconsiderada != null
}

export interface ItemPesquisado {
  itemId: string
  /** A descrição como ela foi pesquisada. */
  item: string
  /** Todos os preços coletados, considerados ou não: é o que a pesquisa registrou. */
  coletas: ColetaDePreco[]
  /** Os que o servidor tirou do cálculo, com o motivo. */
  desconsideradas: ColetaDesconsiderada[]
  /**
   * Os números da série dos preços considerados, como o servidor da API os calculou. Nula quando
   * nenhum preço do item entra no cálculo, e também enquanto a tela não tem o cálculo do servidor.
   */
  serie: SerieDePrecos | null
  /**
   * Os preços que o servidor apontou como distantes da mediana: para exame, não para descarte
   * automático. O percentual não é critério legal, é triagem (PriceReference.DEVIATION_FOR_REVIEW
   * do back-end): quem decide o descarte é o servidor do órgão, e o § 3º exige que ele escreva por quê.
   */
  paraExame: ColetaDePreco[]
  /**
   * Menos de três preços considerados: o Art. 6º só admite isso com justificativa (§ 5º). Quem conta
   * é o servidor da API; o item sem série não tem preço considerado, e também não chega a três.
   * Sem o cálculo do servidor a tela não afirma nada.
   */
  serieCurta: boolean
}

/** O `trim()` do Java: tira das pontas todo caractere até U+0020, e só eles. */
function aparadaComoNoServidor(texto: string): string {
  let inicio = 0
  let fim = texto.length
  while (inicio < fim && texto.charCodeAt(inicio) <= 0x20) inicio++
  while (fim > inicio && texto.charCodeAt(fim - 1) <= 0x20) fim--
  return texto.slice(inicio, fim)
}

/** O `\s` do Java: espaço, tabulação, quebra de linha, tabulação vertical, avanço de página e retorno de carro. */
const ESPACOS_NO_SERVIDOR = /[ \t\n\v\f\r]+/g

/**
 * A chave que liga o item da pesquisa ao do DFD: a do servidor da API, caractere a caractere.
 *
 * <p>Lá ela é `description.trim().toLowerCase(Locale.ROOT).replaceAll("\\s+", " ")` (DemandItem.key do
 * back-end). O `trim()` e o `\s` do JavaScript pegam também o espaço rígido (NBSP) e os demais espaços
 * Unicode, que o Java deixa como estão: com eles a tela juntava dois itens que o servidor mantém
 * separados, e o preço de um aparecia no outro. Acento não é normalizado, nem lá nem aqui.
 */
export function chaveDoItem(descricao: string): string {
  return aparadaComoNoServidor(descricao).toLowerCase().replace(ESPACOS_NO_SERVIDOR, " ")
}

/** A unidade como o servidor da API a compara: em maiúsculas e sem os espaços (PriceReference.normalized do back-end). */
function unidadeComparadaNoServidor(unidade: string): string {
  return unidade.toUpperCase().replace(ESPACOS_NO_SERVIDOR, "")
}

/** O que a correção de um preço faz com a unidade dele: sai de `de` (nula quando não há) e passa a `para`. */
export interface AjusteDaUnidade {
  de: string | null
  para: string
}

/**
 * A troca de unidade que a correção de um preço grava, ou `null` quando a unidade fica como está.
 *
 * <p>O servidor da API só apura o item com todos os preços considerados na unidade dele: o preço sem
 * unidade registrada (coleta antiga) e o que ficou em outra unidade viram a pendência
 * `unidade-diferente`. A correção desses preços vai sem unidade, e o servidor grava a do item
 * (ProcurementProcessStoreAdapter.quoteUnit do back-end). Nada é convertido: a tela avisa, e quem
 * corrige confere o valor.
 *
 * <p>A comparação é a do servidor (PriceReference.sameUnit). Item fora da demanda consolidada, ou
 * sem unidade, não tem unidade a emprestar: o preço segue com a dele.
 *
 * <p>O item que as secretarias pediram em unidades diferentes (não somável) também não tem: a
 * consolidação mostra a unidade da primeira secretaria, mas o item do processo fica sem unidade, e a
 * correção enviada em branco apagaria a do preço. Sem ajuste, a correção reenvia a unidade que o
 * preço tem.
 *
 * @param unidadeDoPreco a unidade gravada no preço; vazia quando ele não tem
 * @param itemDaDemanda  o item na demanda consolidada, com a unidade e se a quantidade soma entre as
 *                       secretarias; ausente quando o item saiu dela
 */
export function ajusteDaUnidade(
  unidadeDoPreco: string,
  itemDaDemanda: { unidade: string; somavel: boolean } | undefined,
): AjusteDaUnidade | null {
  if (itemDaDemanda === undefined || !itemDaDemanda.somavel) return null
  const doItem = unidadeComparadaNoServidor(itemDaDemanda.unidade)
  if (doItem === "") return null
  const doPreco = unidadeComparadaNoServidor(unidadeDoPreco)
  if (doPreco === doItem) return null
  return { de: doPreco === "" ? null : unidadeDoPreco.trim(), para: itemDaDemanda.unidade.trim() }
}

/** O aviso do formulário de correção quando salvar troca a unidade do preço. */
export function avisoDoAjusteDaUnidade(ajuste: AjusteDaUnidade): string {
  return ajuste.de === null
    ? `Este preço não tem unidade registrada. Ao salvar, passa a valer por ${ajuste.para}: confira o valor.`
    : `Este preço foi registrado por ${ajuste.de}. O item está em ${ajuste.para}.`
        + ` Ao salvar, o preço passa a valer por ${ajuste.para}: confira o valor.`
}

/** A demanda sem itens, dita igual nos painéis de quantidades, de valor e da Cotação. */
export const SEM_ITENS_NOS_DFDS = "Nenhum item nos DFDs. Cadastre na Demanda Consolidada."

/** A frase da consulta em erro e, quando o erro traz mensagem, ela em seguida. */
export function fraseDoErro(frase: string, erro: Error): string {
  const mensagem = erro.message.trim()
  return mensagem === "" ? frase : `${frase} ${mensagem}`
}

/**
 * A série agrupada por item, com os números que o servidor da API calculou para cada um.
 *
 * <p>Agrupar é o que permite a análise crítica: o Art. 6º compara preços do
 * <b>mesmo</b> item, e uma lista única misturaria resma de papel com caneta.
 *
 * <p>A tela só agrupa e separa os desconsiderados. Menor, maior, média, mediana, variação, série
 * curta e preço destoante vêm do preço de referência do servidor (§166), item a item: o item que
 * saiu da demanda também vem nele, com a série.
 *
 * @param referencia o cálculo do servidor; ausente enquanto ele carrega ou quando a consulta falha,
 *                   e aí nenhum item tem série, destoante ou marca de série curta
 */
export function porItem(coletas: ColetaDePreco[], referencia?: PrecoDeReferencia): ItemPesquisado[] {
  const doServidor = new Map<string, ItemDaReferencia>(referencia?.itens.map((item) => [item.itemId, item]))
  // O grupo guarda a descrição da primeira coleta: o agrupamento é pelo item,
  // mas o que vai ao documento é como a pessoa escreveu.
  const grupos = new Map<string, { itemId: string; item: string; coletas: ColetaDePreco[] }>()
  for (const coleta of coletas) {
    const chave = coleta.itemId
    const grupo = grupos.get(chave)
    if (grupo) grupo.coletas.push(coleta)
    else grupos.set(chave, { itemId: coleta.itemId, item: coleta.item, coletas: [coleta] })
  }
  return [...grupos.values()]
    .map(({ itemId, item, coletas: doItem }) => {
      const calculado = doServidor.get(itemId)
      const serie = calculado?.serie ?? null
      return {
        itemId,
        item,
        coletas: doItem,
        desconsideradas: doItem.filter(foiDesconsiderada),
        serie,
        paraExame: serie === null ? [] : doItem.filter((c) => serie.destoantes.includes(c.id)),
        serieCurta: calculado !== undefined && (serie === null || serie.curta),
      }
    })
    .sort((a, b) => a.item.localeCompare(b.item, "pt-BR"))
}

/**
 * O item com menos preços do que a norma do processo pede e ainda sem justificativa (§199.4). A norma do órgão pode
 * pedir dois ou cinco. Sem a conferência, vale a série curta que o servidor aponta no preço de referência.
 */
export function pedeMaisPrecos(item: ItemPesquisado, conferencia?: ConferenciaDaPesquisa): boolean {
  if (!conferencia || item.serie === null) return item.serieCurta
  return (
    item.serie.precos < conferencia.norma.parametros.minimoDePrecos
    && justificativaDaRegra(conferencia, "BELOW_MINIMUM", item.itemId) === null
  )
}

/** O mês como o documento o escreve: "2026-03" vira "03/2026". O que não é mês sai como veio. */
export function mesPorExtenso(mes: string): string {
  const partes = /^(\d{4})-(\d{2})$/.exec(mes)
  return partes ? `${partes[2]}/${partes[1]}` : mes
}

/** O valor que entra na série: o atualizado pelo índice quando houve atualização, senão o coletado (§173). */
export function valorNaSerie(coleta: ColetaDePreco): number {
  return coleta.atualizacao?.valorAtualizado ?? parseValorBR(coleta.valorUnitario)
}

/** O fator da atualização com as seis casas do servidor. */
function fatorPorExtenso(fator: number): string {
  return fator.toFixed(6).replace(".", ",")
}

/** A atualização de um preço dita numa linha, para a tela (§173). */
export function fraseDaAtualizacao(atualizacao: NonNullable<ColetaDePreco["atualizacao"]>): string {
  return (
    `Atualizado pelo ${atualizacao.indice} de ${mesPorExtenso(atualizacao.mesBase)} a`
    + ` ${mesPorExtenso(atualizacao.mesFinal)}: ${formatPrecoUnitario(atualizacao.valorAtualizado)}`
    + ` (fator ${fatorPorExtenso(atualizacao.fator)})`
  )
}

/** A linha que registra um preço tirado do cálculo, com o motivo como o servidor o escreveu. */
function linhaDoDesconsiderado(item: string, coleta: ColetaDesconsiderada): string {
  const motivo = coleta.desconsiderada.motivo.trim()
  // A mesma frase do servidor da API (PriceResearchContextAssembler.desconsiderado).
  return (
    `Preço do item ${item} desconsiderado no cálculo: ${formatPrecoUnitario(parseValorBR(coleta.valorUnitario))}`
    + ` (${coleta.fonte}). Motivo: ${motivo.endsWith(".") ? motivo : `${motivo}.`}`
  )
}

/** O texto do servidor do órgão fechando a frase. */
function comPonto(texto: string): string {
  const aparado = texto.trim()
  return /[.!?]$/.test(aparado) ? aparado : `${aparado}.`
}

/** As fontes efetivamente consultadas, sem repetição e na ordem em que aparecem. */
export function fontesConsultadas(coletas: ColetaDePreco[]): string[] {
  return [...new Set(coletas.map((c) => c.fonte.trim()))].filter((f) => f !== "")
}

/**
 * A tabela das fontes, uma linha por fonte: o fundamento que o servidor da API deu à coleta e quantos preços
 * vieram dela (§199). Sem nenhum fundamento, a coluna não aparece.
 */
function tabelaDasFontes(coletas: ColetaDePreco[]): string {
  const comFundamento = coletas.some((c) => c.baseLegal)
  const linhas = new Map<string, { fonte: string; fundamento: string; precos: number }>()
  for (const coleta of coletas) {
    const fonte = coleta.fonte.trim()
    if (fonte === "") continue
    const fundamento = coleta.baseLegal ?? ""
    const chave = `${fonte}\n${fundamento}`
    linhas.set(chave, { fonte, fundamento, precos: (linhas.get(chave)?.precos ?? 0) + 1 })
  }
  return tabelaEmTexto([
    ["Fonte", ...(comFundamento ? ["Fundamento legal"] : []), "Preços coletados"],
    ...[...linhas.values()].map((l) => [l.fonte, ...(comFundamento ? [l.fundamento] : []), String(l.precos)]),
  ])
}

/** Quem deu os preços, quando a fonte identificou alguém. */
export function fornecedoresIdentificados(coletas: ColetaDePreco[]): string[] {
  return [
    ...new Set(
      coletas
        .filter((c) => (c.fornecedor ?? "").trim() !== "")
        .map((c) =>
          c.documentoDoFornecedor
            ? `${c.fornecedor} (${c.documentoDoFornecedor})`
            : String(c.fornecedor),
        ),
    ),
  ]
}

/**
 * O parágrafo das fontes consultadas — Cotação, seção 2 (Art. 23, § 1º).
 *
 * <p>Cita as fontes efetivamente usadas e os fornecedores identificados. Quando
 * a pesquisa não tocou nos parâmetros prioritários, deixa a justificativa em
 * colchetes, para o órgão cujo regulamento os preferir: a prioridade é do Art. 5º, § 1º da IN, que é federal.
 */
export function textoDasFontes(
  coletas: ColetaDePreco[],
  /** Se alguma das fontes usadas é um dos parâmetros prioritários (incisos I e II). */
  usouPrioritaria: boolean,
  /**
   * A conferência do servidor da API (§172). Com ela, a justificativa dos parâmetros prioritários é a que o
   * servidor do órgão gravou, item a item, e só aparece onde a norma do processo a pede.
   */
  conferencia?: ConferenciaDaPesquisa,
  /** Os pedidos de cotação do processo (§174): os enviados entram com o envio, o prazo e o desfecho. */
  pedidos: PedidoDeCotacao[] = [],
): string {
  const fornecedores = fornecedoresIdentificados(coletas)
  const escolha = justificativaDaRegra(conferencia, "SUPPLIER_CHOICE", null)
  const poucos = justificativaDaRegra(conferencia, "DIRECT_FEWER_THAN_THREE", null)
  return semCpf([
    "A pesquisa de preços foi realizada com base nos parâmetros do Art. 23, § 1º, da"
      + " Lei 14.133/21, tendo sido consultadas as seguintes fontes:",
    tabelaDasFontes(coletas),
    ...(fornecedores.length > 0
      ? [
          "Foram identificados os seguintes fornecedores consultados:\n"
            + fornecedores.map((f) => `- ${f}`).join("\n"),
        ]
      : []),
    ...linhasDaPesquisaDireta(pedidos),
    ...(conferencia
      ? [
          ...conferencia.achados
            .filter((achado) => achado.regra === "PRIORITY_SOURCES")
            .map((achado) =>
              achado.justificativa
                ? `${achado.item}: os parâmetros dos incisos I e II do Art. 23, § 1º, não foram utilizados.`
                  + ` Justificativa: ${comPonto(achado.justificativa.texto)}`
                : `${achado.item}: [Justificar por que os parâmetros dos incisos I e II do Art. 23, § 1º (sistemas`
                  + ` oficiais de preços e contratações similares da Administração), não foram utilizados.]`,
            ),
          ...(temAchado(conferencia, "SUPPLIER_CHOICE", null)
            ? [
                escolha !== null
                  ? `Escolha dos fornecedores consultados na pesquisa direta: ${comPonto(escolha)}`
                  : "[Justificar a escolha dos fornecedores consultados na pesquisa direta.]",
              ]
            : []),
          ...(temAchado(conferencia, "DIRECT_FEWER_THAN_THREE", null)
            ? [
                poucos !== null
                  ? `Consulta a menos de três fornecedores na pesquisa direta: ${comPonto(poucos)}`
                  : "[Justificar a consulta a menos de três fornecedores na pesquisa direta.]",
              ]
            : []),
        ]
      : usouPrioritaria
        ? []
        : [
            "[Se o regulamento de pesquisa de preços do órgão der preferência aos parâmetros dos"
              + " incisos I e II do Art. 23, § 1º (sistemas oficiais de preços e contratações similares"
              + " da Administração), justificar por que não foram utilizados.]",
          ]),
  ].join("\n"))
}

/**
 * De que contratação veio cada preço importado (§199). Fica numa segunda tabela: na da série, as colunas a mais
 * não caberiam na folha. O item e o valor ligam uma linha à outra.
 */
function contratacoesDeOrigem(itens: ItemPesquisado[]): string[] {
  const linhas = itens.flatMap((item) =>
    item.coletas.flatMap(({ origem, valorUnitario }) =>
      origem
        ? [
            [
              item.item,
              formatPrecoUnitario(parseValorBR(valorUnitario)),
              origem.orgao ?? "",
              [origem.municipio, origem.uf].filter(Boolean).join("/"),
              origem.numeroDeControle ?? "",
              formatData(origem.dataDoResultado),
              origem.consultadaEm ? formatDataHora(origem.consultadaEm) : "",
            ],
          ]
        : [],
    ),
  )
  // O Banco de Preços em Saúde guarda a data da compra, e não a do resultado.
  const comDataDaCompra = itens.some((item) => item.coletas.some((c) => c.origem?.base === "HEALTH_PRICE_BANK"))
  return linhas.length === 0
    ? []
    : [
        "Os preços importados das bases públicas são destas contratações:",
        tabelaEmTexto([
          [
            "Item",
            "Valor unitário",
            "Comprador",
            "Município/UF",
            "Número de controle",
            comDataDaCompra ? "Data do resultado ou da compra" : "Data do resultado",
            "Data da consulta",
          ],
          ...linhas,
        ]),
      ]
}

/**
 * O parágrafo da série de preços: Cotação, seção 3 (Art. 23, § 1º).
 *
 * <p>É a "série de preços coletados" que o Art. 3º da IN exige que conste do
 * documento da pesquisa, item a item, com a fonte, a data e quem deu o preço.
 */
export function textoDaSerie(itens: ItemPesquisado[]): string {
  // Em tabela (§100): é o mapa de preços que o controle confere linha a linha.
  // A coluna da validade só entra quando alguma proposta a declarou.
  const comValidade = itens.some((item) => item.coletas.some((c) => c.validaAte))
  // A série lista tudo o que foi coletado. A coluna da situação só entra quando
  // algum preço saiu do cálculo, e o motivo vem depois da tabela.
  const comDesconsiderado = itens.some((item) => item.desconsideradas.length > 0)
  // A coluna do valor atualizado só entra quando o índice do processo mexeu em algum preço (§173).
  const [atualizacao] = itens.flatMap((item) => item.coletas.flatMap((c) => (c.atualizacao ? [c.atualizacao] : [])))
  const comAtualizacao = atualizacao !== undefined
  const linhas = itens.flatMap((item) =>
    item.coletas.map((c) => [
      item.item,
      c.fonte,
      c.fornecedor ? `${c.fornecedor}${c.documentoDoFornecedor ? ` (${c.documentoDoFornecedor})` : ""}` : "",
      // No sítio e na mídia a hora do acesso faz parte da identificação da fonte (IN 65/2021, Art. 5º, III).
      valeAHoraDoAcesso(c.referencia) ? formatDataHora(c.coletadoEm) : formatData(c.coletadoEm),
      ...(comValidade ? [c.validaAte ? formatData(c.validaAte) : ""] : []),
      formatPrecoUnitario(parseValorBR(c.valorUnitario)),
      ...(comAtualizacao ? [c.atualizacao ? formatPrecoUnitario(c.atualizacao.valorAtualizado) : ""] : []),
      ...(comDesconsiderado ? [c.desconsiderada ? "Desconsiderado" : "Considerado"] : []),
    ]),
  )
  return semCpf([
    "Os preços a seguir foram obtidos das fontes consultadas, com a identificação da"
      + " origem e a data da coleta, na forma do Art. 23 da Lei nº 14.133/2021:",
    tabelaEmTexto([
      [
        "Item",
        "Fonte",
        "Fornecedor",
        "Data da coleta",
        ...(comValidade ? ["Válida até"] : []),
        "Valor unitário",
        ...(comAtualizacao ? ["Valor atualizado"] : []),
        ...(comDesconsiderado ? ["Situação"] : []),
      ],
      ...linhas,
    ]),
    ...(atualizacao !== undefined
      ? [
          `O preço de base pública de mês anterior ao da pesquisa foi atualizado pelo ${atualizacao.indice}`
            + " até o mês da pesquisa (Lei nº 14.133/2021, Art. 23, § 1º, I e II): é o valor atualizado que entra"
            + " no cálculo. A memória da atualização está na seção do preço de referência.",
        ]
      : []),
    ...contratacoesDeOrigem(itens),
    ...itens.flatMap((item) => item.desconsideradas.map((c) => linhaDoDesconsiderado(item.item, c))),
  ].join("\n"))
}

/**
 * O parágrafo da análise crítica — Cotação, seção 4 (Art. 6º da IN).
 *
 * <p>O § 4º torna a análise crítica <b>obrigatória</b>, "especialmente" quando
 * há grande variação. O que a plataforma escreve é o retrato: quantos preços,
 * qual a variação, quais destoam. O juízo sobre descartar fica em colchetes,
 * porque o § 3º exige critério "fundamentado e descrito no processo" — e quem o
 * fundamenta é quem responde pelos autos.
 *
 * <p>Os números são os da série do servidor da API ({@link porItem}): o texto não calcula, e
 * escreve o mesmo valor que a seção 5, o ETP, o TR e a capa do processo mostram.
 */
export function textoDaAnaliseCritica(
  itens: ItemPesquisado[],
  /**
   * A conferência do servidor da API (§172). Com ela, o mínimo de preços é o da norma do processo, a
   * justificativa é a que o servidor do órgão gravou e, quando a norma pede aprovação, o texto termina com a
   * linha "De acordo". Sem ela vale o retrato de antes, com os colchetes.
   */
  conferencia?: ConferenciaDaPesquisa,
): string {
  // A variação vem do servidor com uma casa; o texto a escreve como ele (PriceResearchContextAssembler.percentual).
  const umaCasa = (valor: number) => `${valor.toFixed(1).replace(".", ",")}%`
  // Um preço só não varia: "0,0%" lê-se como série homogênea. A mesma regra do servidor (ADR-190).
  const percentual = (serie: SerieDePrecos) => (serie.precos === 1 ? "" : umaCasa(serie.variacaoPercentual))
  // A coluna só existe quando o servidor mandou o coeficiente de algum item.
  const comCoeficiente = itens.some((item) => item.serie?.coeficienteDeVariacao !== undefined)
  const coeficiente = (serie: SerieDePrecos) =>
    serie.coeficienteDeVariacao === undefined ? "" : umaCasa(serie.coeficienteDeVariacao)
  const abaixoDoMinimo = (item: ItemPesquisado) =>
    conferencia ? temAchado(conferencia, "BELOW_MINIMUM", item.itemId) : item.serieCurta
  const justificativaDoMinimo = (item: ItemPesquisado) =>
    justificativaDaRegra(conferencia, "BELOW_MINIMUM", item.itemId)
  const justificativaDoDestoante = (item: ItemPesquisado) =>
    justificativaDaRegra(conferencia, "DEVIATING_KEPT", item.itemId)
  const justificativaDaOrigem = (item: ItemPesquisado) =>
    justificativaDaRegra(conferencia, "ORIGIN_NOT_VALID", item.itemId)
  // O retrato vai em tabela; o que pede juízo de quem assina vai em parágrafo,
  // item a item, porque colchete dentro de célula some na leitura.
  const notas = itens.flatMap((item) => [
    ...item.desconsideradas.map((c) => linhaDoDesconsiderado(item.item, c)),
    ...(abaixoDoMinimo(item)
      ? [
          justificativaDoMinimo(item) !== null
            ? `${item.item}: apuração sobre menos preços que o mínimo da norma.`
              + ` Justificativa: ${comPonto(String(justificativaDoMinimo(item)))}`
            : `${item.item}: [Justificar a apuração sobre conjunto de ${menosQueOMinimo(conferencia)}, na forma`
              + ` do regulamento de pesquisa de preços do órgão.]`,
        ]
      : []),
    ...(item.paraExame.length > 0
      ? [
          `${item.item}: preços que destoam da mediana e merecem exame: `
            + item.paraExame.map((c) => `${formatPrecoUnitario(valorNaSerie(c))} (${c.fonte})`).join("; ")
            + (justificativaDoDestoante(item) !== null
              ? `. Mantidos na série. Justificativa: ${comPonto(String(justificativaDoDestoante(item)))}`
              : `. [Descrever, de forma fundamentada, o critério adotado para mantê-los ou`
                + ` desconsiderá-los.]`),
        ]
      : []),
    // As palavras do assunto são as do servidor da API (JustificationsAnnex): por elas ele sabe que a
    // justificativa já está no texto e não a repete no anexo (§199).
    ...(conferencia && temAchado(conferencia, "ORIGIN_NOT_VALID", item.itemId)
      ? [
          justificativaDaOrigem(item) !== null
            ? `${item.item}: preços que deixaram de valer na origem e seguem na série.`
              + ` Justificativa: ${comPonto(String(justificativaDaOrigem(item)))}`
            : `${item.item}: [Justificar os preços que deixaram de valer na origem e seguem na série,`
              + " ou desconsiderá-los.]",
        ]
      : []),
    // O aviso de dispersão é do servidor: a frase dele já traz o coeficiente.
    ...(conferencia?.achados ?? [])
      .filter((achado) => achado.regra === "HIGH_VARIATION" && achado.itemId === item.itemId)
      .map((achado) => `${item.item}: ${achado.mensagem}`),
  ])
  return semCpf([
    // A mesma frase do servidor (PriceResearchContextAssembler.ABERTURA_DA_ANALISE_CRITICA, §146).
    "Procedeu-se à análise crítica dos preços obtidos, na forma do Art. 23 da Lei nº 14.133/2021:",
    tabelaEmTexto([
      ["Item", "Preços", "Menor", "Maior", "Média", "Mediana", "Variação", ...(comCoeficiente ? ["Coef. de Variação"] : [])],
      // Item com todos os preços desconsiderados não tem série: a linha diz zero, sem estatística.
      ...itens.map((item) =>
        item.serie === null
          ? [item.item, "0", "", "", "", "", "", ...(comCoeficiente ? [""] : [])]
          : [
              item.item,
              String(item.serie.precos),
              formatPrecoUnitario(item.serie.menor),
              formatPrecoUnitario(item.serie.maior),
              formatPrecoUnitario(item.serie.media),
              formatPrecoUnitario(item.serie.mediana),
              percentual(item.serie),
              ...(comCoeficiente ? [coeficiente(item.serie)] : []),
            ],
      ),
    ]),
    ...notas,
    ...(conferencia?.linhaDeAcordo ? [linhaDeAcordo(conferencia)] : []),
  ].join("\n"))
}

/**
 * As pendências que a tela rotula: as do contrato e "outra", a que esta versão da tela não conhece
 * (servidor da API mais novo). A união compila com "outra" já no tipo do contrato ou ainda fora dele,
 * e nos dois casos o mapa sem um dos rótulos não compila.
 */
type PendenciaRotulada = NonNullable<ItemDaReferencia["pendencia"]> | "outra"

/** O item do DFD que a solução escolhida trocou por outro (§181): não é pendência, só não se compra. */
export const SUBSTITUIDO_NA_SOLUCAO = "substituído na solução escolhida"

/** O que falta para um item ter preço de referência, dito ao servidor. */
export const PENDENCIA_DO_ITEM: Record<PendenciaRotulada, string> = {
  "sem-precos": "sem preço considerado",
  "sem-metodo": "forma de cálculo não declarada",
  "nao-somavel": "quantidade não somável na demanda consolidada",
  // O servidor da API dá esta pendência ao preço considerado sem unidade registrada (coleta antiga)
  // e ao que está em unidade diferente da do item (PriceReference.pending do back-end).
  "unidade-diferente": "preço sem unidade ou em unidade diferente da do item",
  "fora-da-demanda": "fora do que se cota",
  outra: "Pendência na pesquisa de preços",
}

/**
 * O parágrafo da metodologia e do preço de referência — Cotação, seção 5.
 *
 * <p>Traz o método aplicado, o preço apurado por item e o total. É a "memória de
 * cálculo do valor estimado" que o Art. 3º da IN exige, e é dela que a estimativa do
 * ETP (Art. 18, § 1º, VI) e a do TR (Art. 6º, XXIII, 'i') passam a sair.
 *
 * <p>Os números vêm do servidor da API (§166): o texto não calcula. Assim o total
 * escrito é o mesmo que o ETP, o TR e a capa do processo mostram.
 */
export function textoDoPrecoDeReferencia(
  referencia: PrecoDeReferencia,
  /**
   * As coletas e a conferência do servidor da API (§173). Com elas a memória traz a atualização de cada preço
   * pelo índice do processo e, quando a atualização foi dispensada, a justificativa gravada.
   *
   * <p>Os `substituidos` são os itens que a solução escolhida trocou por outros (§181): estão na demanda e não se
   * compram, e por isso saem da memória com os preços deles.
   */
  pesquisa?: {
    coletas?: ColetaDePreco[]
    conferencia?: ConferenciaDaPesquisa
    substituidos?: ReadonlySet<string>
  },
): string {
  const seCompra = (item: { itemId: string }) => !pesquisa?.substituidos?.has(item.itemId)
  const itens = referencia.itens.filter(seCompra)
  // A forma que a tela não sabe nomear está declarada: os números do servidor valem, e nada é pedido.
  if (referencia.metodo == null && !referencia.formaDesconhecida) return textoSemMetodoDeclarado(itens)
  const linhas = itens.map((item) => [
    item.descricao,
    String(item.considerados),
    item.precoUnitario == null ? "" : formatPrecoUnitario(item.precoUnitario),
    item.quantidade == null ? "" : formatQuantidade(item.quantidade),
    item.subtotal == null ? "" : formatBRL(item.subtotal),
  ])
  return semCpf([
    // A frase do método é a que a estimativa relê (metodoDeclarado): fica fora da tabela.
    // Sem o nome da forma (servidor da API mais novo), o texto abre sem a frase que a estimativa relê.
    referencia.metodo == null
      ? "Os preços de referência foram apurados pela forma de cálculo declarada no processo, na forma do"
        + " Art. 23 da Lei nº 14.133/2021:"
      : `Adotou-se como método de apuração a ${ROTULO_DO_METODO[referencia.metodo].toLowerCase()},`
        + " na forma do Art. 23 da Lei nº 14.133/2021, resultando nos seguintes preços"
        + " de referência:",
    tabelaEmTexto([
      ["Item", "Preços", "Preço unitário", "Quantidade", "Valor total"],
      ...linhas,
      ["Total", "", "", "", formatBRL(referencia.total)],
    ]),
    ...itens.flatMap((item) =>
      item.subtotal == null && item.pendencia != null
        ? [`${item.descricao}: [${PENDENCIA_A_RESOLVER[item.pendencia]}]`]
        : [],
    ),
    `Preço de referência total da contratação: ${formatBRL(referencia.total)}.`,
    ...memoriaDaAtualizacao((pesquisa?.coletas ?? []).filter(seCompra), pesquisa?.conferencia),
    ...linhasDoTeto(itens, pesquisa?.conferencia),
  ].join("\n"))
}

/**
 * A memória da atualização dos preços pelo índice (§173): de cada preço considerado que o servidor da API
 * atualizou, o valor coletado, os dois meses com o número-índice de cada um, o fator e o valor atualizado.
 * Com a atualização dispensada, a justificativa gravada, ou o pedido dela entre colchetes.
 */
function memoriaDaAtualizacao(coletas: ColetaDePreco[], conferencia?: ConferenciaDaPesquisa): string[] {
  const numeroIndice = (valor: number) => formatNumeroBR(valor)
  // Cada preço considerado com a atualização dele: o par evita reler um campo opcional linha a linha.
  const atualizadas = coletas.flatMap((c) =>
    c.atualizacao !== undefined && c.desconsiderada === null ? [{ coleta: c, atualizacao: c.atualizacao }] : [],
  )
  const [primeira] = atualizadas
  const dispensa = conferencia !== undefined && temAchado(conferencia, "PRICE_UPDATE_OFF", null)
  const justificativa = justificativaDaRegra(conferencia, "PRICE_UPDATE_OFF", null)
  return [
    ...(primeira !== undefined
      ? [
          `Os preços de base pública de mês anterior ao da pesquisa foram atualizados pelo`
            + ` ${primeira.atualizacao.indice} (IBGE), pela razão entre o número-índice do mês final e o do`
            + " mês do preço (Lei nº 14.133/2021, Art. 23, § 1º, I e II):",
          tabelaEmTexto([
            ["Item", "Fonte", "Valor coletado", "Mês do preço (índice)", "Mês final (índice)", "Fator", "Valor atualizado"],
            ...atualizadas.map(({ coleta, atualizacao }) => [
              coleta.item,
              coleta.fonte,
              formatPrecoUnitario(parseValorBR(coleta.valorUnitario)),
              `${mesPorExtenso(atualizacao.mesBase)} (${numeroIndice(atualizacao.indiceBase)})`,
              `${mesPorExtenso(atualizacao.mesFinal)} (${numeroIndice(atualizacao.indiceFinal)})`,
              fatorPorExtenso(atualizacao.fator),
              formatPrecoUnitario(atualizacao.valorAtualizado),
            ]),
          ]),
        ]
      : []),
    ...(dispensa
      ? [
          justificativa !== null
            ? `Os preços de base pública entraram sem atualização pelo índice. Justificativa: ${comPonto(justificativa)}`
            : "[Justificar por que os preços de base pública de mês anterior ao da pesquisa entraram sem atualização"
              + " pelo índice, ou escolher o índice de atualização.]",
        ]
      : []),
    ...(conferencia?.achados ?? [])
      .filter((achado) => achado.regra === "PRICE_UPDATE_UNAVAILABLE")
      .map((achado) => achado.mensagem),
  ]
}

/** O que o texto pede ao servidor quando um item fica sem valor total. */
const PENDENCIA_A_RESOLVER: Record<PendenciaRotulada, string> = {
  "sem-precos": "Registrar ao menos um preço considerado para este item.",
  "sem-metodo": "Declarar a forma de cálculo da estimativa.",
  // As secretarias pediram o item em unidades diferentes: a quantidade existe, só não soma.
  "nao-somavel": "Igualar a unidade deste item entre os DFDs das secretarias.",
  // O caminho é o "Corrigir" de Preços Coletados, que grava o preço na unidade do item (ajusteDaUnidade).
  "unidade-diferente":
    "Corrigir cada preço sem unidade ou em outra unidade em Preços Coletados: ao salvar, ele passa a valer"
    + " pela unidade do item.",
  // O item nem está na demanda: não há quantidade a informar enquanto ele não voltar a ela.
  // Saiu dos DFDs ou era de outra solução (§181), que nenhuma secretaria pediu: mandar incluí-lo podia ser falso.
  "fora-da-demanda": "Conferir se este item ainda se compra: ele não está entre os itens que se cotam.",
  outra: "Conferir os preços deste item em Preços Coletados.",
}

/**
 * A memória de cálculo enquanto a forma de cálculo não foi declarada (§138).
 *
 * <p>Antes, sem declaração, o texto saía "Adotou-se como método de apuração a média", e
 * essa frase virava a forma de cálculo do processo quando o ETP a relia — o servidor
 * nunca tinha escolhido. Agora o texto traz o preço de cada item pelas três formas que o
 * Art. 6º admite e deixa a declaração entre colchetes, sem a frase que a estimativa relê.
 */
function textoSemMetodoDeclarado(itens: ItemDaReferencia[]): string {
  return [
    "A forma de cálculo da estimativa ainda não foi declarada no processo. Os preços"
      + " apurados por item, em cada forma de cálculo admitida, são:",
    tabelaEmTexto([
      ["Item", "Preços", "Média", "Mediana", "Menor preço"],
      ...itens.map((item) => [
        item.descricao,
        String(item.considerados),
        item.serie ? formatPrecoUnitario(item.serie.media) : "",
        item.serie ? formatPrecoUnitario(item.serie.mediana) : "",
        item.serie ? formatPrecoUnitario(item.serie.menor) : "",
      ]),
    ]),
    "[Declarar a forma de cálculo da estimativa (média, mediana ou menor preço) e registrar o preço"
      + " de referência de cada item e o total.]",
  ].join("\n")
}

/** A linha que a memória de cálculo guarda — e de onde o método volta. */
export const PREFIXO_DO_METODO = "Adotou-se como método de apuração a"

/**
 * O método escolhido, lido da memória de cálculo já gravada.
 *
 * <p>Mesma escolha da fonte de pesquisa (§70): o método não tem armazenamento
 * próprio, ele **é** o texto da seção. Guardá-lo em outro lugar criaria um
 * segundo registro da mesma decisão, e os dois divergiriam.
 */
export function metodoDeclarado(memoria: string): MetodoDeApuracao | null {
  const linha = memoria.split("\n").find((l) => l.trim().startsWith(PREFIXO_DO_METODO))
  if (!linha) return null
  const texto = linha.toLowerCase()
  for (const metodo of ["mediana", "menor", "media"] as MetodoDeApuracao[]) {
    if (texto.includes(ROTULO_DO_METODO[metodo].toLowerCase())) return metodo
  }
  return null
}
