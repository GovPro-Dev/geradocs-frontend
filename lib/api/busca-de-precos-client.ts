import "client-only";
import { requisicaoProtegida } from "@/lib/api/auth-client";
import type { components } from "@/lib/api/gerado/v1";

/**
 * A busca assistida de preços em base pública (§170; ADR-153 e ADR-154 do back-end).
 *
 * <p>O servidor da API busca, tria, guarda a cópia da consulta e confere o resultado de cada compra. A tela
 * escolhe o código, os filtros e os candidatos: não recalcula preço, não converte unidade e não decide o que
 * é compatível. As marcas da IA são sugestão, e a IA fora do ar nunca impede a busca nem a importação.
 *
 * <p>A busca tem dois caminhos (§171; ADR-156 do back-end): pelo código do catálogo, no Compras.gov.br, e
 * pelo texto, no índice das compras do PNCP. O resultado dos dois tem a mesma forma, e a tela é a mesma.
 */

type BuscaApi = components["schemas"]["PublicPriceSearchResponse"];
type CandidatoApi = components["schemas"]["PublicPriceCandidateView"];
type FonteApi = components["schemas"]["PublicPriceSourceView"];
type ImportacaoApi = components["schemas"]["PublicPriceImportResponse"];
type TriagemApi = components["schemas"]["PublicPriceTriageResponse"];
type VereditoApi = Omit<components["schemas"]["PublicPriceVerdictView"], "verdict"> & { verdict: string };
type SugestoesApi = components["schemas"]["CatalogSuggestionsResponse"];
type CatalogoApi = components["schemas"]["CatalogItemsResponse"];
type SimilaresApi = components["schemas"]["SimilarPurchasesResponse"];
type SimilarApi = components["schemas"]["SimilarPurchaseCandidateView"];
type MunicipioApi = components["schemas"]["MunicipalityView"];
type ReferenciaApi = components["schemas"]["ReferenceCityResponse"];
type MunicipiosApi = components["schemas"]["MunicipalitiesResponse"];

export type TipoDoCatalogo = "MATERIAL" | "SERVICE";
export type EsferaDoOrgao = "FEDERAL" | "STATE" | "MUNICIPAL";
export type VereditoDaIa = "COMPATIBLE" | "DOUBTFUL" | "INCOMPATIBLE";
/** A que distância do município de referência da entidade a compra foi feita. */
export type Proximidade = "CITY" | "STATE" | "REGION" | "COUNTRY";

/** As bases da busca por código: o Compras.gov.br e, para saúde, o Banco de Preços em Saúde (§176). */
export type BaseDaBusca = "COMPRAS_GOV_PRICE_SEARCH" | "HEALTH_PRICE_BANK";

/** Que compras a busca por texto olha (§182): as do próprio órgão ou só as com Ata vigente. */
export type EscopoDaBusca = "OWN" | "REGISTRY";
export type AdesaoDasAtas = "ACCEPTED" | "REFUSED" | "NOT_INFORMED" | "MIXED";

/** O que a busca aceita. Sem as datas, o servidor usa os últimos 12 meses. */
export interface FiltrosDaBusca {
  /** Sem base, o servidor usa o Compras.gov.br. */
  base?: BaseDaBusca;
  codigo: string;
  tipo?: TipoDoCatalogo;
  /** Data AAAA-MM-DD. Vai sempre com `ate`. */
  de?: string;
  ate?: string;
  uf?: string;
  esfera?: EsferaDoOrgao;
}

/** O que a busca por texto aceita. Sem texto, o servidor usa a descrição do item. */
export interface FiltrosDaBuscaPorTexto {
  /** A alternativa a que se vai ligar a contratação: a busca não fica nas da pesquisa de preços (§199). */
  alternativaId?: string;
  /** Sem ele, todas as compras. */
  escopo?: EscopoDaBusca;
  texto?: string;
  tipo?: TipoDoCatalogo;
  /** Data AAAA-MM-DD. Vai sempre com `ate`. */
  de?: string;
  ate?: string;
  uf?: string;
  esfera?: EsferaDoOrgao;
}

/** A marca que a IA deu ao candidato: sugestão, com o motivo. */
export interface MarcaDaIa {
  veredito: VereditoDaIa;
  motivo: string;
  nota: string | null;
  /** Falta dado para decidir: não é dúvida da IA, é descrição que não diz. */
  indeterminado?: boolean;
  /** O dado que falta para decidir. */
  falta?: string;
  /** A marca veio de regra da plataforma, sem IA. */
  porRegra?: boolean;
}

/** Uma Ata de Registro de Preços da compra. */
export interface AtaVigente {
  controle: string;
  /** O número e o ano, como "12/2026". */
  rotulo: string;
  /** Data AAAA-MM-DD do fim da vigência. */
  ate: string;
  link: string | null;
}

/** As Atas vigentes de uma compra. O PNCP não diz em qual delas está o item. */
export interface AtasDaCompra {
  total: number;
  /** Data AAAA-MM-DD do fim de vigência mais próximo. */
  primeiroFim: string;
  /** Nula quando é uma resposta que a tela não conhece. */
  adesao: AdesaoDasAtas | null;
  /** Até 10 delas. */
  lista: AtaVigente[];
}

/** O primeiro e o último dia de Atas que o servidor já leu do PNCP. */
export interface LeituraDasAtas {
  de: string;
  ate: string;
}

export interface CandidatoDePreco {
  registro: string;
  /** O identificador da compra na base: o do Compras.gov.br ou o número de controle do PNCP. O BPS não dá um. */
  compra: string | null;
  itemDaCompra: number;
  descricao: string | null;
  detalhe: string | null;
  marca: string | null;
  unidadeDaFonte: string | null;
  quantidade: number | null;
  /** O preço que entra na pesquisa: o da fonte, com o desconto quando há. Abaixo de R$ 1,00 tem até quatro casas. */
  precoUnitario: number;
  desconto: number | null;
  /** Data AAAA-MM-DD do resultado: é a que conta para o prazo de um ano. */
  dataDoResultado: string;
  orgao: string | null;
  uf: string | null;
  municipio: string | null;
  fornecedor: string | null;
  /** As marcas da triagem por regra do servidor, pelo código: a tela rotula as que conhece. */
  marcas: string[];
  impedimentos: string[];
  importavel: boolean;
  jaImportado: boolean;
  ia: MarcaDaIa | null;
  /** A página pública da compra. Só a busca por texto traz, e só entra quando o endereço é `https`. */
  link: string | null;
  /** Só na busca por texto, e quando a entidade informou o município de referência. */
  proximidade: Proximidade | null;
  /** Quantas palavras da busca por texto a descrição tem. Nulo na busca por código. */
  palavrasCasadas: number | null;
  /** A compra é de um dos CNPJs do órgão (§182). */
  doOrgao?: true;
  /** Só quando a compra tem Ata vigente (§182). */
  atas?: AtasDaCompra;
  /** O preço que o comprador estimou para o item, quando a compra o publica (§183). */
  estimado?: number;
}

export interface Municipio {
  codigo: number;
  nome: string;
  uf: string;
}

/** O que só a busca por texto diz: as palavras procuradas, de onde a proximidade foi medida e o índice. */
export interface BuscaPorTexto {
  procurado: string;
  /** As palavras que o servidor tirou do texto, já sem acento e sem flexão. */
  palavras: string[];
  /** Quantas delas a descrição precisa ter. Menor que o total quando a busca afrouxou. */
  exigidas: number;
  perto: Municipio | null;
  /** Falso enquanto o índice não tem carga: não há o que buscar, e o servidor diz a frase. */
  indicePronto: boolean;
  mensagem: string | null;
  /** Data AAAA-MM-DD até onde a carga do índice chegou. */
  carregadoAte: string | null;
  /** O recorte que o servidor usou. Ausente em todas as compras. */
  escopo?: EscopoDaBusca;
  /** Ausente enquanto a leitura das Atas não fechou um dia. */
  atasLidas?: LeituraDasAtas;
  /**
   * Como foi a consulta direta ao PNCP, no estado que o índice não guarda (§210): respondeu, ainda responde ou
   * não respondeu agora. Ausente quando a busca saiu só do índice.
   */
  aoVivo?: "ANSWERED" | "PENDING" | "UNAVAILABLE";
  /** O estado pedido não tem preço com estas palavras, e os que vieram são de outros. */
  deOutrosEstados?: true;
}

export interface FonteDaBusca {
  estado: "ANSWERED" | "PARTIAL" | "UNAVAILABLE";
  /** A frase do servidor para a fonte fora do ar ou lida pela metade. */
  mensagem: string | null;
  totalNaFonte: number;
}

export interface BuscaDePrecos {
  /**
   * A consulta de onde a importação recorta os registros na busca por código. Sem ela não há o que importar.
   * Na busca por texto é sempre nula: o recorte é o índice.
   */
  consulta: string | null;
  unidadeDoItem: string | null;
  /** Nulo na busca por texto. */
  catalogo: { tipo: TipoDoCatalogo; codigo: string; nome: string | null } | null;
  /** Nulo na busca por código. */
  texto: BuscaPorTexto | null;
  triagemDisponivel: boolean;
  fontes: FonteDaBusca[];
  /** Quantos candidatos a busca tem, depois do filtro de esfera. Pode ser mais do que os trazidos. */
  total: number;
  candidatos: CandidatoDePreco[];
}

/** Quantos candidatos a tela pede de uma vez: o teto do servidor. */
export const MAXIMO_DE_CANDIDATOS = 500;
/** A importação aceita 10 por pedido: cada um é conferido na fonte antes de gravar. */
export const LOTE_DA_IMPORTACAO = 10;
/** A triagem aceita 50 por pedido; vai de 10 em 10 para caber no prazo da IA e as marcas chegarem aos poucos. */
export const LOTE_DA_TRIAGEM = 10;

const VEREDITOS: readonly string[] = ["COMPATIBLE", "DOUBTFUL", "INCOMPATIBLE"];

/** O veredito que a tela não conhece fica sem marca: nada é presumido. */
function marcaDaIa(marca: Pick<VereditoApi, "verdict" | "reason" | "note" | "missing"> & Partial<Pick<VereditoApi, "byRule" | "undetermined">> | undefined): MarcaDaIa | null {
  if (!marca || !VEREDITOS.includes(marca.verdict)) return null;
  return {
    veredito: marca.verdict as VereditoDaIa,
    motivo: marca.reason,
    nota: marca.note ?? null,
    ...(marca.undetermined ? { indeterminado: true } : {}),
    ...(marca.missing ? { falta: marca.missing } : {}),
    ...(marca.byRule ? { porRegra: true } : {}),
  };
}

function candidatoDaApi(candidato: CandidatoApi): CandidatoDePreco {
  return {
    registro: candidato.recordId,
    compra: candidato.purchaseId ?? null,
    itemDaCompra: candidato.itemNumber,
    descricao: candidato.description ?? null,
    detalhe: candidato.detailedDescription ?? null,
    marca: candidato.brand ?? null,
    unidadeDaFonte: candidato.sourceUnit ?? null,
    quantidade: candidato.quantity ?? null,
    precoUnitario: candidato.unitPrice,
    desconto: candidato.discountPercent ?? null,
    dataDoResultado: candidato.resultDate,
    orgao: candidato.buyerName ?? null,
    uf: candidato.buyerUf ?? null,
    municipio: candidato.buyerCity ?? null,
    fornecedor: candidato.supplierName ?? null,
    marcas: candidato.marks,
    impedimentos: candidato.blockers,
    importavel: candidato.importable,
    jaImportado: candidato.alreadyImported,
    ia: marcaDaIa(candidato.triage),
    link: null,
    proximidade: null,
    palavrasCasadas: null,
  };
}

const ADESOES: readonly string[] = ["ACCEPTED", "REFUSED", "NOT_INFORMED", "MIXED"];

function atasDaApi(atas: NonNullable<SimilarApi["registry"]>): AtasDaCompra {
  return {
    total: atas.total,
    primeiroFim: atas.firstEnd,
    adesao: ADESOES.includes(atas.adhesion) ? atas.adhesion : null,
    lista: atas.registries.map((ata) => ({
      controle: ata.ataControlNumber,
      rotulo: ata.label,
      ate: ata.validUntil,
      link: ata.link.startsWith("https://") ? ata.link : null,
    })),
  };
}

const PROXIMIDADES: readonly string[] = ["CITY", "STATE", "REGION", "COUNTRY"];

function similarDaApi(candidato: SimilarApi): CandidatoDePreco {
  return {
    registro: candidato.recordId,
    compra: candidato.controlNumber,
    itemDaCompra: candidato.itemNumber,
    descricao: candidato.description ?? null,
    detalhe: null,
    marca: null,
    unidadeDaFonte: candidato.sourceUnit ?? null,
    quantidade: candidato.quantity ?? null,
    precoUnitario: candidato.unitPrice,
    desconto: null,
    dataDoResultado: candidato.resultDate,
    orgao: candidato.buyerName,
    uf: candidato.buyerUf ?? null,
    municipio: candidato.buyerCity ?? null,
    fornecedor: candidato.supplierName ?? null,
    marcas: candidato.marks,
    impedimentos: candidato.blockers,
    importavel: candidato.importable,
    jaImportado: candidato.alreadyImported,
    ia: marcaDaIa(candidato.triage),
    link: candidato.publicLink.startsWith("https://") ? candidato.publicLink : null,
    // A proximidade que a tela não conhece fica sem marca: nada é presumido.
    proximidade:
      candidato.proximity && PROXIMIDADES.includes(candidato.proximity) ? (candidato.proximity as Proximidade) : null,
    palavrasCasadas: candidato.matchedTerms,
    ...(candidato.ownPurchase ? { doOrgao: true as const } : {}),
    ...(candidato.registry ? { atas: atasDaApi(candidato.registry) } : {}),
    ...(candidato.estimatedUnitPrice ? { estimado: candidato.estimatedUnitPrice } : {}),
  };
}

function municipioDaApi(municipio: MunicipioApi): Municipio {
  return { codigo: municipio.code, nome: municipio.name, uf: municipio.uf };
}

function fonteDaApi(fonte: FonteApi): FonteDaBusca {
  return { estado: fonte.state, mensagem: fonte.message ?? null, totalNaFonte: fonte.totalAtSource };
}

function rota(processoId: string, itemId: string, fim: string): string {
  return `/procurement-processes/${encodeURIComponent(processoId)}/items/${encodeURIComponent(itemId)}/${fim}`;
}

/** Busca os preços do código na base pública. A fonte fora do ar não é erro: vem no estado da fonte. */
export async function buscarPrecosPublicos(
  processoId: string,
  itemId: string,
  filtros: FiltrosDaBusca,
): Promise<BuscaDePrecos> {
  const parametros = new URLSearchParams({ catalogCode: filtros.codigo, size: String(MAXIMO_DE_CANDIDATOS) });
  if (filtros.base) parametros.set("base", filtros.base);
  if (filtros.tipo) parametros.set("catalogKind", filtros.tipo);
  if (filtros.de && filtros.ate) {
    parametros.set("from", filtros.de);
    parametros.set("to", filtros.ate);
  }
  if (filtros.uf) parametros.set("uf", filtros.uf);
  if (filtros.esfera) parametros.set("sphere", filtros.esfera);
  const busca = await requisicaoProtegida<BuscaApi>(rota(processoId, itemId, `public-prices?${parametros}`));
  return {
    consulta: busca.queryId ?? null,
    unidadeDoItem: busca.item.unit ?? null,
    catalogo: { tipo: busca.catalog.kind, codigo: busca.catalog.code, nome: busca.catalog.name ?? null },
    texto: null,
    triagemDisponivel: busca.triageAvailable,
    fontes: busca.sources.map(fonteDaApi),
    total: busca.totalCandidates,
    candidatos: busca.candidates.map(candidatoDaApi),
  };
}

/**
 * Busca, pelo texto, os preços das compras do PNCP guardadas no índice. Vêm primeiro os que têm todas as
 * palavras e, entre eles, os mais próximos do município de referência da entidade. O índice sem carga não é
 * erro: vem no estado, com a frase do servidor.
 */
export async function buscarPrecosPorTexto(
  processoId: string,
  itemId: string,
  filtros: FiltrosDaBuscaPorTexto,
): Promise<BuscaDePrecos> {
  const parametros = new URLSearchParams({ size: String(MAXIMO_DE_CANDIDATOS) });
  const texto = filtros.texto?.trim();
  if (texto) parametros.set("query", texto);
  if (filtros.escopo) parametros.set("scope", filtros.escopo);
  if (filtros.tipo) parametros.set("kind", filtros.tipo);
  if (filtros.de && filtros.ate) {
    parametros.set("from", filtros.de);
    parametros.set("to", filtros.ate);
  }
  if (filtros.uf) parametros.set("uf", filtros.uf);
  if (filtros.esfera) parametros.set("sphere", filtros.esfera);
  if (filtros.alternativaId) parametros.set("itemId", itemId);
  const busca = await requisicaoProtegida<SimilaresApi>(
    filtros.alternativaId
      ? `/procurement-processes/${encodeURIComponent(processoId)}/market-alternatives/${encodeURIComponent(filtros.alternativaId)}/purchase-candidates?${parametros}`
      : rota(processoId, itemId, `similar-purchases?${parametros}`),
  );
  return {
    consulta: null,
    unidadeDoItem: busca.item.unit ?? null,
    catalogo: null,
    texto: {
      procurado: busca.query,
      palavras: busca.terms,
      exigidas: busca.termsRequired,
      perto: busca.near ? municipioDaApi(busca.near) : null,
      indicePronto: busca.index.state === "READY",
      mensagem: busca.index.message ?? null,
      carregadoAte: busca.index.loadedThrough ?? null,
      ...(busca.scope ? { escopo: busca.scope } : {}),
      ...(busca.registriesSince && busca.registriesThrough
        ? { atasLidas: { de: busca.registriesSince, ate: busca.registriesThrough } }
        : {}),
      ...(busca.live ? { aoVivo: busca.live } : {}),
      ...(busca.otherStates ? { deOutrosEstados: true as const } : {}),
    },
    triagemDisponivel: busca.triageAvailable,
    fontes: [],
    total: busca.totalCandidates,
    candidatos: busca.candidates.map(similarDaApi),
  };
}

export interface EscolhidoParaImportar {
  registro: string;
  /** A declaração de que a unidade da fonte equivale à do item, quando elas diferem. */
  equivalenciaDeclarada: boolean;
}

export interface ResultadoDaImportacao {
  importados: number;
  recusas: { registro: string; mensagem: string }[];
  /** Preenchida quando um lote não chegou ao servidor: os anteriores já estão gravados. */
  falha: string | null;
}

/**
 * Importa os escolhidos, 10 por pedido, um pedido por vez.
 *
 * <p>O lote que falha não desfaz os anteriores, que já estão na pesquisa: por isso a falha volta no
 * resultado, com a conta do que entrou, em vez de virar exceção.
 */
async function importarEmLotes(
  caminho: string,
  consulta: string | null,
  escolhidos: EscolhidoParaImportar[],
): Promise<ResultadoDaImportacao> {
  const resultado: ResultadoDaImportacao = { importados: 0, recusas: [], falha: null };
  for (let inicio = 0; inicio < escolhidos.length; inicio += LOTE_DA_IMPORTACAO) {
    const lote = escolhidos.slice(inicio, inicio + LOTE_DA_IMPORTACAO);
    try {
      const resposta = await requisicaoProtegida<ImportacaoApi>(caminho, {
        method: "POST",
        body: JSON.stringify({
          ...(consulta ? { queryId: consulta } : {}),
          candidates: lote.map((escolhido) => ({
            recordId: escolhido.registro,
            unitEquivalenceDeclared: escolhido.equivalenciaDeclarada,
          })),
        }),
      });
      resultado.importados += resposta.imported.length;
      resultado.recusas.push(
        ...resposta.refused.map((recusa) => ({ registro: recusa.recordId, mensagem: recusa.message })),
      );
    } catch (erro) {
      resultado.falha = erro instanceof Error && erro.message.trim() !== "" ? erro.message : "A importação parou.";
      break;
    }
  }
  return resultado;
}

/** Importa os escolhidos da busca por código, recortados da consulta guardada. */
export function importarPrecosPublicos(
  processoId: string,
  itemId: string,
  consulta: string,
  escolhidos: EscolhidoParaImportar[],
): Promise<ResultadoDaImportacao> {
  return importarEmLotes(rota(processoId, itemId, "public-prices/import"), consulta, escolhidos);
}

/**
 * Importa os escolhidos da busca por texto. O servidor confere cada um no PNCP antes de gravar: o
 * cancelado e o que mudou de preço voltam como recusa, e o PNCP fora do ar não impede.
 */
export function importarPrecosDoIndice(
  processoId: string,
  itemId: string,
  escolhidos: EscolhidoParaImportar[],
): Promise<ResultadoDaImportacao> {
  return importarEmLotes(rota(processoId, itemId, "similar-purchases/import"), null, escolhidos);
}

export interface TriagemDaIa {
  /** `DONE` quando a IA respondeu. Fora disso a busca segue sem as marcas, com a frase do servidor. */
  estado: TriagemApi["state"];
  mensagem: string | null;
  vereditos: Record<string, MarcaDaIa>;
}

async function triar(caminho: string, corpo: object): Promise<TriagemDaIa> {
  const resposta = await requisicaoProtegida<TriagemApi>(caminho, { method: "POST", body: JSON.stringify(corpo) });
  const vereditos: Record<string, MarcaDaIa> = {};
  for (const veredito of resposta.verdicts) {
    const marca = marcaDaIa(veredito);
    if (marca) vereditos[veredito.recordId] = marca;
  }
  return { estado: resposta.state, mensagem: resposta.message ?? null, vereditos };
}

/** Pede à IA as marcas dos registros dados, até 50 por pedido. A IA fora do ar vem no estado, e não em erro. */
export function triarPrecosPublicos(
  processoId: string,
  itemId: string,
  consulta: string,
  registros: string[],
): Promise<TriagemDaIa> {
  return triar(rota(processoId, itemId, "public-prices/triage"), { queryId: consulta, recordIds: registros });
}

/** O mesmo, para os registros da busca por texto. */
export function triarPrecosDoIndice(processoId: string, itemId: string, registros: string[]): Promise<TriagemDaIa> {
  return triar(rota(processoId, itemId, "similar-purchases/triage"), { recordIds: registros });
}

export interface SugestaoDeCodigo {
  tipo: TipoDoCatalogo;
  codigo: string;
  nome: string;
  descricao: string;
  ativo: boolean;
  /** Quantos preços o código tem na base em 12 meses. Nulo quando a base ainda não foi consultada. */
  precos: number | null;
}

export interface SugestoesDeCodigo {
  itens: SugestaoDeCodigo[];
  /** Falso enquanto o catálogo não foi carregado: sem ele não há o que sugerir, e o código é digitado. */
  catalogoCarregado: boolean;
  /** A base pública ainda está respondendo: ler de novo em instantes traz mais contagens. */
  usoPendente: boolean;
}

/** Os códigos do catálogo que casam com a descrição do item, ou com o texto dado, com o uso real de cada um. */
export async function sugerirCodigosDoCatalogo(
  processoId: string,
  itemId: string,
  texto?: string,
): Promise<SugestoesDeCodigo> {
  const consulta = texto && texto.trim() !== "" ? `?${new URLSearchParams({ query: texto.trim() })}` : "";
  const resposta = await requisicaoProtegida<SugestoesApi>(rota(processoId, itemId, `catalog-suggestions${consulta}`));
  return {
    itens: resposta.items.map((item) => ({
      tipo: item.kind,
      codigo: item.code,
      nome: item.name,
      descricao: item.description,
      ativo: item.active,
      precos: item.priceRecords ?? null,
    })),
    catalogoCarregado: resposta.mirror.some((espelho) => espelho.items > 0),
    usoPendente: resposta.usagePending === true,
  };
}

export type ItemDoCatalogo = Pick<SugestaoDeCodigo, "tipo" | "codigo" | "nome" | "descricao">;

export interface AchadosNoCatalogo {
  itens: ItemDoCatalogo[];
  /** Os catálogos que esta instalação ainda não carregou: sobre eles a busca vazia não diz nada. */
  semCarga: TipoDoCatalogo[];
}

/** O servidor recusa a busca no catálogo com mais de 200 caracteres. */
const MAXIMO_DA_BUSCA_NO_CATALOGO = 200;

/**
 * Procura no catálogo espelhado pelo texto (§199). Não depende de processo nem de item gravado, e não consulta a base
 * pública: serve ao item da demanda, onde o código é só sugerido.
 */
export async function procurarNoCatalogo(texto: string, tipo?: TipoDoCatalogo): Promise<AchadosNoCatalogo> {
  const parametros = new URLSearchParams({ query: texto.trim().slice(0, MAXIMO_DA_BUSCA_NO_CATALOGO).trim() });
  if (tipo) parametros.set("kind", tipo);
  const resposta = await requisicaoProtegida<CatalogoApi>(`/catalog-items?${parametros}`);
  return {
    itens: resposta.items.map((item) => ({
      tipo: item.kind,
      codigo: item.code,
      nome: item.name,
      descricao: item.description,
    })),
    semCarga: (["MATERIAL", "SERVICE"] as const).filter(
      (catalogo) => !resposta.mirror.some((espelho) => espelho.kind === catalogo && espelho.items > 0),
    ),
  };
}

/** O que o servidor da API respondeu a uma reconferência (§199). */
export interface Reconferencia {
  /** A base não respondeu, e o preço segue sem conferência. */
  semResposta: boolean;
  /**
   * Quando a origem foi conferida. Igual à de antes, a base também não respondeu: o servidor manteve a última
   * resposta dela, a que invalidou o preço.
   */
  conferidaEm: string | null;
}

/** Refaz a conferência do resultado da compra de um preço importado. Não muda o preço. */
export async function reconferirOrigemDaColeta(processoId: string, coletaId: string): Promise<Reconferencia> {
  const coleta = await requisicaoProtegida<{ origin?: { checkStatus?: string; checkedAt?: string } | null }>(
    `/procurement-processes/${encodeURIComponent(processoId)}/price-quotes/${encodeURIComponent(coletaId)}/origin-check`,
    { method: "PUT" },
  );
  return {
    semResposta: coleta.origin?.checkStatus === "UNAVAILABLE",
    conferidaEm: coleta.origin?.checkedAt ?? null,
  };
}

/**
 * O município de onde a entidade mede a proximidade das compras, na busca por texto. Nulo enquanto ninguém
 * informou: a busca funciona igual, só não ordena por distância.
 */
export async function lerMunicipioDeReferencia(): Promise<Municipio | null> {
  const resposta = await requisicaoProtegida<ReferenciaApi>("/price-search/reference-city");
  return resposta.city ? municipioDaApi(resposta.city) : null;
}

/** Informa ou troca o município de referência da entidade. Qualquer servidor dela pode. */
export async function trocarMunicipioDeReferencia(codigo: number): Promise<Municipio | null> {
  const resposta = await requisicaoProtegida<ReferenciaApi>("/price-search/reference-city", {
    method: "PUT",
    body: JSON.stringify({ cityCode: codigo }),
  });
  return resposta.city ? municipioDaApi(resposta.city) : null;
}

/** Os municípios do IBGE cujo nome casa com o texto. O servidor pede ao menos duas letras. */
export async function procurarMunicipios(texto: string): Promise<Municipio[]> {
  const resposta = await requisicaoProtegida<MunicipiosApi>(
    `/price-search/municipalities?${new URLSearchParams({ query: texto.trim() })}`,
  );
  return resposta.items.map(municipioDaApi);
}
