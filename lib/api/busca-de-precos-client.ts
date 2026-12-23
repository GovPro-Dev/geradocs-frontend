import "client-only";
import { requisicaoProtegida } from "@/lib/api/auth-client";
import type { components } from "@/lib/api/gerado/v1";

/**
 * A busca assistida de preços em base pública (§170; ADR-153 e ADR-154 do back-end).
 *
 * <p>O servidor da API busca, tria, guarda a cópia da consulta e confere o resultado de cada compra. A tela
 * escolhe o código, os filtros e os candidatos: não recalcula preço, não converte unidade e não decide o que
 * é compatível. As marcas da IA são sugestão, e a IA fora do ar nunca impede a busca nem a importação.
 */

type BuscaApi = components["schemas"]["PublicPriceSearchResponse"];
type CandidatoApi = components["schemas"]["PublicPriceCandidateView"];
type FonteApi = components["schemas"]["PublicPriceSourceView"];
type ImportacaoApi = components["schemas"]["PublicPriceImportResponse"];
type TriagemApi = components["schemas"]["PublicPriceTriageResponse"];
type SugestoesApi = components["schemas"]["CatalogSuggestionsResponse"];

export type TipoDoCatalogo = "MATERIAL" | "SERVICE";
export type EsferaDoOrgao = "FEDERAL" | "STATE" | "MUNICIPAL";
export type VereditoDaIa = "COMPATIBLE" | "DOUBTFUL" | "INCOMPATIBLE";

/** O que a busca aceita. Sem as datas, o servidor usa os últimos 12 meses. */
export interface FiltrosDaBusca {
  codigo: string;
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
}

export interface CandidatoDePreco {
  registro: string;
  compra: string;
  itemDaCompra: number;
  descricao: string | null;
  detalhe: string | null;
  marca: string | null;
  unidadeDaFonte: string | null;
  quantidade: number | null;
  /** O preço que entra na pesquisa: o da fonte, com o desconto quando há, em duas casas. */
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
}

export interface FonteDaBusca {
  estado: "ANSWERED" | "PARTIAL" | "UNAVAILABLE";
  /** A frase do servidor para a fonte fora do ar ou lida pela metade. */
  mensagem: string | null;
  totalNaFonte: number;
}

export interface BuscaDePrecos {
  /** A consulta de onde a importação recorta os registros. Sem ela não há o que importar. */
  consulta: string | null;
  unidadeDoItem: string | null;
  catalogo: { tipo: TipoDoCatalogo; codigo: string; nome: string | null };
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
/** A triagem aceita 50 por pedido. */
export const LOTE_DA_TRIAGEM = 50;

const VEREDITOS: readonly string[] = ["COMPATIBLE", "DOUBTFUL", "INCOMPATIBLE"];

/** O veredito que a tela não conhece fica sem marca: nada é presumido. */
function marcaDaIa(marca: { verdict: string; reason: string; note?: string | null } | undefined): MarcaDaIa | null {
  if (!marca || !VEREDITOS.includes(marca.verdict)) return null;
  return { veredito: marca.verdict as VereditoDaIa, motivo: marca.reason, nota: marca.note ?? null };
}

function candidatoDaApi(candidato: CandidatoApi): CandidatoDePreco {
  return {
    registro: candidato.recordId,
    compra: candidato.purchaseId,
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
  };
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
    triagemDisponivel: busca.triageAvailable,
    fontes: busca.sources.map(fonteDaApi),
    total: busca.totalCandidates,
    candidatos: busca.candidates.map(candidatoDaApi),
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
export async function importarPrecosPublicos(
  processoId: string,
  itemId: string,
  consulta: string,
  escolhidos: EscolhidoParaImportar[],
): Promise<ResultadoDaImportacao> {
  const resultado: ResultadoDaImportacao = { importados: 0, recusas: [], falha: null };
  for (let inicio = 0; inicio < escolhidos.length; inicio += LOTE_DA_IMPORTACAO) {
    const lote = escolhidos.slice(inicio, inicio + LOTE_DA_IMPORTACAO);
    try {
      const resposta = await requisicaoProtegida<ImportacaoApi>(rota(processoId, itemId, "public-prices/import"), {
        method: "POST",
        body: JSON.stringify({
          queryId: consulta,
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

export interface TriagemDaIa {
  /** `DONE` quando a IA respondeu. Fora disso a busca segue sem as marcas, com a frase do servidor. */
  estado: TriagemApi["state"];
  mensagem: string | null;
  vereditos: Record<string, MarcaDaIa>;
}

/** Pede à IA as marcas dos registros dados, até 50 por pedido. A IA fora do ar vem no estado, e não em erro. */
export async function triarPrecosPublicos(
  processoId: string,
  itemId: string,
  consulta: string,
  registros: string[],
): Promise<TriagemDaIa> {
  const resposta = await requisicaoProtegida<TriagemApi>(rota(processoId, itemId, "public-prices/triage"), {
    method: "POST",
    body: JSON.stringify({ queryId: consulta, recordIds: registros }),
  });
  const vereditos: Record<string, MarcaDaIa> = {};
  for (const veredito of resposta.verdicts) {
    const marca = marcaDaIa(veredito);
    if (marca) vereditos[veredito.recordId] = marca;
  }
  return { estado: resposta.state, mensagem: resposta.message ?? null, vereditos };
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

/** Refaz a conferência do resultado da compra de um preço importado. Não muda o preço. */
export async function reconferirOrigemDaColeta(processoId: string, coletaId: string): Promise<void> {
  await requisicaoProtegida<unknown>(
    `/procurement-processes/${encodeURIComponent(processoId)}/price-quotes/${encodeURIComponent(coletaId)}/origin-check`,
    { method: "PUT" },
  );
}
