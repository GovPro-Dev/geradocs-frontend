import "client-only";
import { requisicaoProtegida } from "@/lib/api/auth-client";
import type { components } from "@/lib/api/gerado/v1";
import type { MetodoDaEstimativa } from "@/lib/types";

/**
 * A conferência da pesquisa de preços e a norma que a entidade segue (§172; ADR-157 do back-end).
 *
 * <p>O servidor da API confere a pesquisa contra a norma e diz o que trava, o que pede justificativa e o que
 * só avisa. A tela mostra o que ele achou e grava a justificativa do servidor: não refaz conta nem regra.
 * Nada aqui espera outra pessoa, e só a versão final da Cotação é impedida.
 */

type ConferenciaApi = components["schemas"]["ResearchComplianceResponse"];
type AchadoApi = components["schemas"]["ResearchFinding"];
type NormaApi = components["schemas"]["ResearchNormResponse"];
type NormaQueValeApi = components["schemas"]["EffectiveNormView"];
type TetoApi = components["schemas"]["MedicineCeilingView"];
type ParametrosApi = components["schemas"]["NormParameters"];

export type TipoDaNorma = "IN_65" | "ORGANIZATION" | "LAW_ONLY";
export type MotivoDaNorma =
  "DEFAULT" | "CONFIGURED" | "UNION_TRANSFER" | "REGULATION_NOT_IN_FORCE" | "REGULATION_REPLACED";
export type NivelDaRegra = "BLOCK" | "JUSTIFY" | "WARN";

export interface ParametrosDaNorma {
  tipo: TipoDaNorma;
  /** A norma do órgão escolhida; nula na IN 65 e na lei. */
  normaDoOrgaoId: string | null;
  minimoDePrecos: number;
  mesesDaSimilar: number;
  mesesDoOrcamento: number;
  aprovacaoAbaixoDoMinimo: boolean;
  /** Por quantos meses a pesquisa concluída vale, quando a norma do órgão diz (§189). */
  mesesDeValidade?: number;
}

export interface NormaQueVale {
  /** Como a norma se cita: "IN SEGES/ME nº 65/2021", "Lei nº 14.133/2021" ou a citação da norma do órgão. */
  rotulo: string;
  motivo: MotivoDaNorma;
  /** A norma do órgão escolhida, mesmo que tenha deixado de valer. */
  citacaoDaNormaDoOrgao: string | null;
  /** A norma escolhida que a de agora substituiu; nula nos outros casos. */
  citacaoDaSubstituida?: string | null;
  parametros: ParametrosDaNorma;
}

export interface NormaDaPesquisa {
  /** O que a entidade escolheu; nulo enquanto ninguém escolheu. */
  escolhida: ParametrosDaNorma | null;
  vigente: NormaQueVale;
}

export interface EscolhaDaNorma {
  tipo: TipoDaNorma;
  normaDoOrgaoId?: string;
  minimoDePrecos?: number;
  mesesDaSimilar?: number;
  mesesDoOrcamento?: number;
  aprovacaoAbaixoDoMinimo?: boolean;
  mesesDeValidade?: number;
}

export interface JustificativaDaRegra {
  texto: string;
  /** Quem escreveu; nulo se a pessoa saiu do cadastro. */
  autor: string | null;
  em: string;
}

export interface AchadoDaPesquisa {
  /** O código da regra, como o servidor a nomeia: vai de volta com a justificativa. */
  regra: string;
  nivel: NivelDaRegra;
  /** O elemento do art. 3º da IN 65, de I a VIII. */
  elemento: string;
  baseLegal: string;
  /** Nulos na regra do processo. */
  itemId: string | null;
  item: string | null;
  mensagem: string;
  /** Se ainda impede a versão final. */
  emAberto: boolean;
  justificativa: JustificativaDaRegra | null;
}

export interface ElementoDaPesquisa {
  numero: string;
  titulo: string;
  aplicavel: boolean;
  pendente: boolean;
}

/**
 * O teto de preço de um medicamento na compra pública: o PMVG da lista da CMED (§176; ADR-161 do back-end). É
 * limite, e não preço praticado: não entra na conta. O teto por unidade é o servidor da API que calcula.
 */
export interface TetoDaCmed {
  itemId: string;
  /** O registro na Anvisa, quando informado. */
  registro: string | null;
  apresentacao: string;
  precoDaEmbalagem: number;
  unidadesPorEmbalagem: number;
  tetoPorUnidade: number;
  /** Data AAAA-MM-DD de publicação da lista. */
  dataDaLista: string;
  /** Falso quando a unidade do item ou a quantidade contradiz a apresentação: o achado da conferência diz por quê. */
  comparado: boolean;
}

/** O que o servidor do órgão copia da lista da CMED. */
export type DadosDoTeto = Omit<TetoDaCmed, "itemId" | "tetoPorUnidade" | "comparado">;

export interface ConferenciaDaPesquisa {
  norma: NormaQueVale;
  /** Se o processo usa recurso da União por transferência voluntária; nulo enquanto ninguém respondeu. */
  recursoDaUniao: boolean | null;
  metodoSugerido: MetodoDaEstimativa | null;
  /** Se o relatório leva a linha "De acordo" para a autoridade assinar. */
  linhaDeAcordo: boolean;
  podeConcluir: boolean;
  elementos: ElementoDaPesquisa[];
  achados: AchadoDaPesquisa[];
  /** O teto da CMED de cada item em que ele foi informado. */
  tetos: TetoDaCmed[];
}

const METODOS: Record<NonNullable<ConferenciaApi["suggestedMethod"]>, MetodoDaEstimativa> = {
  MEAN: "media",
  MEDIAN: "mediana",
  LOWEST: "menor",
};

const NIVEIS: readonly NivelDaRegra[] = ["BLOCK", "JUSTIFY", "WARN"];
const TIPOS: readonly TipoDaNorma[] = ["IN_65", "ORGANIZATION", "LAW_ONLY"];
const MOTIVOS: readonly MotivoDaNorma[] = [
  "DEFAULT",
  "CONFIGURED",
  "UNION_TRANSFER",
  "REGULATION_NOT_IN_FORCE",
  "REGULATION_REPLACED",
];

function parametrosDaApi(parametros: ParametrosApi): ParametrosDaNorma {
  return {
    // O tipo que a tela não conhece (servidor da API mais novo) é lido pelos parâmetros, como norma do órgão.
    tipo: (TIPOS as readonly string[]).includes(parametros.kind) ? parametros.kind : "ORGANIZATION",
    normaDoOrgaoId: parametros.regulationId ?? null,
    minimoDePrecos: parametros.minimumPrices,
    mesesDaSimilar: parametros.similarContractMonths,
    mesesDoOrcamento: parametros.directQuoteMonths,
    aprovacaoAbaixoDoMinimo: parametros.approvalWhenBelowMinimum,
    ...(parametros.researchValidityMonths ? { mesesDeValidade: parametros.researchValidityMonths } : {}),
  };
}

function normaQueValeDaApi(norma: NormaQueValeApi): NormaQueVale {
  return {
    rotulo: norma.label,
    // O motivo desconhecido não tem frase própria: a tela mostra só a norma.
    motivo: (MOTIVOS as readonly string[]).includes(norma.reason) ? norma.reason : "CONFIGURED",
    citacaoDaNormaDoOrgao: norma.regulationCitation ?? null,
    citacaoDaSubstituida: norma.replacedCitation ?? null,
    parametros: parametrosDaApi(norma.parameters),
  };
}

function achadoDaApi(achado: AchadoApi): AchadoDaPesquisa {
  return {
    regra: achado.rule,
    // O nível desconhecido segue o que o servidor diz do achado: em aberto impede, fechado só avisa.
    nivel: (NIVEIS as readonly string[]).includes(achado.level) ? achado.level : achado.open ? "BLOCK" : "WARN",
    elemento: achado.element,
    baseLegal: achado.legalBasis,
    itemId: achado.itemId ?? null,
    item: achado.item ?? null,
    mensagem: achado.message,
    emAberto: achado.open,
    justificativa: achado.justification
      ? {
          texto: achado.justification.text,
          autor: achado.justification.author ?? null,
          em: achado.justification.at,
        }
      : null,
  };
}

export function conferenciaDaApi(resposta: ConferenciaApi): ConferenciaDaPesquisa {
  const sugerido = resposta.suggestedMethod;
  return {
    norma: normaQueValeDaApi(resposta.norm),
    recursoDaUniao: resposta.unionVoluntaryTransfer ?? null,
    metodoSugerido: sugerido && Object.hasOwn(METODOS, sugerido) ? METODOS[sugerido] : null,
    linhaDeAcordo: resposta.approvalLine,
    podeConcluir: resposta.canFinalize,
    elementos: resposta.elements.map((elemento) => ({
      numero: elemento.number,
      titulo: elemento.title,
      aplicavel: elemento.applicable,
      pendente: elemento.pending,
    })),
    achados: resposta.findings.map(achadoDaApi),
    // O servidor da API anterior à etapa dos tetos não manda a lista.
    tetos: ((resposta.ceilings as TetoApi[] | undefined) ?? []).map(tetoDaApi),
  };
}

function tetoDaApi(teto: TetoApi): TetoDaCmed {
  return {
    itemId: teto.itemId,
    registro: teto.registration ?? null,
    apresentacao: teto.presentation,
    precoDaEmbalagem: teto.packagePrice,
    unidadesPorEmbalagem: teto.unitsPerPackage,
    tetoPorUnidade: teto.unitCeiling,
    dataDaLista: teto.listDate,
    // O servidor da API anterior comparava sempre.
    comparado: teto.compared !== false,
  };
}

function normaDaApi(resposta: NormaApi): NormaDaPesquisa {
  return {
    escolhida: resposta.configured ? parametrosDaApi(resposta.configured) : null,
    vigente: normaQueValeDaApi(resposta.effective),
  };
}

const rotaDaPesquisa = (processoId: string) =>
  `/procurement-processes/${encodeURIComponent(processoId)}/price-research`;

/** O que a pesquisa de preços do processo ainda pede, pela norma que vale nele. */
export async function consultarConferenciaDaPesquisa(processoId: string): Promise<ConferenciaDaPesquisa> {
  return conferenciaDaApi(await requisicaoProtegida<ConferenciaApi>(`${rotaDaPesquisa(processoId)}/compliance`));
}

/** Grava a justificativa de uma regra; com o texto vazio, retira a que houver. */
export async function justificarRegraDaPesquisa(
  processoId: string,
  entrada: { regra: string; itemId: string | null; texto: string },
): Promise<ConferenciaDaPesquisa> {
  return conferenciaDaApi(
    await requisicaoProtegida<ConferenciaApi>(`${rotaDaPesquisa(processoId)}/justifications`, {
      method: "PUT",
      body: JSON.stringify({
        rule: entrada.regra,
        ...(entrada.itemId ? { itemId: entrada.itemId } : {}),
        text: entrada.texto,
      }),
    }),
  );
}

/** Grava se o processo usa recurso da União por transferência voluntária; nulo volta a "não respondido". */
export async function responderRecursoDaUniao(
  processoId: string,
  resposta: boolean | null,
): Promise<ConferenciaDaPesquisa> {
  return conferenciaDaApi(
    await requisicaoProtegida<ConferenciaApi>(`${rotaDaPesquisa(processoId)}/union-transfer`, {
      method: "PUT",
      body: JSON.stringify({ unionVoluntaryTransfer: resposta }),
    }),
  );
}

const rotaDoTeto = (processoId: string, itemId: string) =>
  `${rotaDaPesquisa(processoId)}/items/${encodeURIComponent(itemId)}/medicine-ceiling`;

/** Grava o teto da CMED de um item, no lugar do que houver. */
export async function gravarTetoDaCmed(
  processoId: string,
  itemId: string,
  dados: DadosDoTeto,
): Promise<ConferenciaDaPesquisa> {
  return conferenciaDaApi(
    await requisicaoProtegida<ConferenciaApi>(rotaDoTeto(processoId, itemId), {
      method: "PUT",
      body: JSON.stringify({
        ...(dados.registro ? { registration: dados.registro } : {}),
        presentation: dados.apresentacao,
        packagePrice: dados.precoDaEmbalagem,
        unitsPerPackage: dados.unidadesPorEmbalagem,
        listDate: dados.dataDaLista,
      }),
    }),
  );
}

/** Retira o teto da CMED de um item. */
export async function retirarTetoDaCmed(processoId: string, itemId: string): Promise<ConferenciaDaPesquisa> {
  return conferenciaDaApi(
    await requisicaoProtegida<ConferenciaApi>(rotaDoTeto(processoId, itemId), { method: "DELETE" }),
  );
}

/** A norma da pesquisa de preços que a entidade escolheu e a que vale. */
export async function lerNormaDaPesquisa(): Promise<NormaDaPesquisa> {
  return normaDaApi(await requisicaoProtegida<NormaApi>("/price-search/research-norm"));
}

/** Troca a norma da pesquisa de preços da entidade. Só a coordenação. */
export async function trocarNormaDaPesquisa(escolha: EscolhaDaNorma): Promise<NormaDaPesquisa> {
  const daNormaDoOrgao = escolha.tipo === "ORGANIZATION";
  return normaDaApi(
    await requisicaoProtegida<NormaApi>("/price-search/research-norm", {
      method: "PUT",
      // A IN 65 e a lei têm parâmetros fixos: só a norma do órgão leva os seus.
      body: JSON.stringify(
        daNormaDoOrgao
          ? {
              kind: escolha.tipo,
              regulationId: escolha.normaDoOrgaoId,
              minimumPrices: escolha.minimoDePrecos,
              similarContractMonths: escolha.mesesDaSimilar,
              directQuoteMonths: escolha.mesesDoOrcamento,
              approvalWhenBelowMinimum: escolha.aprovacaoAbaixoDoMinimo,
              researchValidityMonths: escolha.mesesDeValidade,
            }
          : { kind: escolha.tipo },
      ),
    }),
  );
}
