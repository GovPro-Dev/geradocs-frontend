import "client-only";

import { baixarProtegido, requisicaoProtegida } from "@/lib/api/auth-client";
import type { components } from "@/lib/api/gerado/v1";
import { ordenar } from "@/lib/documentos";
import type { ItemDaSolucao, ItemProposto, LinhaDaSolucao } from "@/lib/dominio/itens-da-solucao";
import { formatNumeroBR, formatNumeroDoPrecoUnitario, parseValorBR } from "@/lib/format";
import type {
  AberturaDoProcessoNovo,
  FichaDaSecretaria,
  FormaDaDispensa,
  FundamentoDaDispensa,
  MetodoDaEstimativa,
  Modalidade,
  NaturezaDoObjeto,
  NovoProcessoInput,
  Processo,
  ProcessoNovoAberto,
  PropostaDoProcessoNovo,
  VinculoDoProcessoNovo,
  StatusProcesso,
  TipoDocumento,
  EventoDoProcesso,
  EventoProcesso,
} from "@/lib/types";

const modalidades: Record<Modalidade, string> = {
  "Pregão Eletrônico": "ELECTRONIC_AUCTION",
  Concorrência: "COMPETITION",
  Concurso: "CONTEST",
  Leilão: "AUCTION",
  "Diálogo Competitivo": "COMPETITIVE_DIALOGUE",
  "Dispensa Art. 75": "DIRECT_AWARD_ARTICLE_75",
  Inexigibilidade: "SOLE_SOURCE",
  Credenciamento: "ACCREDITATION",
};

export function modalidadeNaApi(modalidade: Modalidade): string {
  return modalidades[modalidade];
}

const modalidadesDaApi = Object.fromEntries(
  Object.entries(modalidades).map(([chave, valor]) => [valor, chave]),
) as Record<string, Modalidade>;

/** A modalidade da tela a partir do código do back-end. */
export const modalidadeDaApi = (codigo: string): Modalidade => modalidadesDaApi[codigo] as Modalidade;

interface ProcessoApi {
  id: string;
  processNumber: string;
  /** O número do processo no órgão (ADR-096); ausente quando não informado. */
  externalProtocolNumber?: string | null;
  /** Nativo ou incorporado (ADR-103); servidor anterior ao campo não o manda, e é nativo. */
  origin?: "NATIVE" | "IMPORTED";
  /** A abertura no órgão, só no incorporado (ADR-103). */
  externalOpenedOn?: string | null;
  /** Quando foi incorporado, só no incorporado (ADR-103). */
  importedAt?: string | null;
  organizationId: string;
  departmentId: string;
  departmentName: string;
  responsibleUserName: string;
  responsibleUserId?: string | null;
  objectDescription: string;
  demandObject?: string;
  modality: string;
  dispensationGround?: FundamentoDaDispensa | null;
  dispensationForm?: FormaDaDispensa | null;
  objectNature?: NaturezaDoObjeto | null;
  estimatedValue: number;
  /** O valor da contratação, só na lista (ADR-172): sem pesquisa, o declarado. */
  contractValue?: number | null;
  legalBasis?: string;
  urgency: boolean;
  documents: TipoDocumento[];
  status: "DRAFT" | "CLOSED";
  /** A etapa calculada pelos documentos (ADR-050). */
  stage?: "DRAFT" | "IN_PROGRESS" | "READY_TO_CLOSE" | "CLOSED";
  requiredDocuments?: number;
  requiredDocumentsDone?: number;
  /** Os opcionais da modalidade que o processo tem (ADR-139); ausentes na API anterior. */
  optionalDocuments?: number;
  optionalDocumentsDone?: number;
  /** A estimativa de valor do processo (ADR-051). */
  priceEstimationMethod?: MetodoApi | null;
  priceResearchSource?: string | null;
  closedAt?: string;
  closureNote?: string;
  createdAt: string;
  updatedAt: string;
  /** O evento mais recente da trilha do processo; ordena a lista. */
  lastActivityAt?: string;
  /** Os apontamentos abertos das manifestações ativas (ADR-120). */
  openFindings?: number;
  /** Desses, os que condicionam o seguimento. */
  openConditioningFindings?: number;
  /** Desde quando há despacho de sugestão de arquivamento (ADR-123); nulo sem ele. */
  archiveSuggestedAt?: string | null;
  /** O último registro vigente da decisão da autoridade (ADR-125); nulo sem ele. */
  authorityDecision?: { outcome: "ARCHIVED" | "REVOKED" | "ANNULLED" | "SANITATION"; recordedAt: string } | null;
  /** O processo antigo de que este nasceu (ADR-126); nulo no processo comum. */
  restartedFrom?: VinculoApi | null;
  /** O processo novo aberto a partir deste (ADR-126); nulo sem ele. */
  restartedInto?: VinculoApi | null;
  version: number;
}

/** Um lado do vínculo entre o processo antigo e o novo (ADR-126). */
interface VinculoApi {
  processId: string;
  processNumber: string;
  externalProtocolNumber?: string | null;
}

function paraVinculo(item: VinculoApi): VinculoDoProcessoNovo {
  return {
    processoId: item.processId,
    numero: item.processNumber,
    ...(item.externalProtocolNumber ? { numeroNoOrgao: item.externalProtocolNumber } : {}),
  };
}

/** Os tipos do contrato são maiúsculos sem acento; a interface usa o rótulo. */
const tipos: Record<TipoDocumento, string> = {
  "Cotação": "COTACAO",
  ETP: "ETP",
  Mapa: "MAPA",
  TR: "TR",
  Edital: "EDITAL",
  Aviso: "AVISO",
  Contrato: "CONTRATO",
};

const tiposDaApi = Object.fromEntries(
  Object.entries(tipos).map(([chave, valor]) => [valor, chave]),
) as Record<string, TipoDocumento>;

interface PaginaApi {
  content: ProcessoApi[];
  totalElements: number;
  number: number;
  totalPages: number;
}

/**
 * A incorporação do processo, quando o servidor diz que ele é incorporado.
 *
 * <p>Só `IMPORTED` com as duas datas conta: a origem ausente (servidor anterior
 * à ADR-103) ou qualquer outro valor é o processo nativo, como sempre foi.
 */
function incorporacaoDe(item: ProcessoApi): Pick<Processo, "incorporacao"> {
  if (item.origin !== "IMPORTED" || !item.externalOpenedOn || !item.importedAt) return {};
  return { incorporacao: { abertoNoOrgaoEm: item.externalOpenedOn, incorporadoEm: item.importedAt } };
}

/**
 * A estimativa de valor do processo, quando o servidor diz que ela foi declarada.
 *
 * <p>A forma de cálculo que a tela não conhece não é a não declarada: vem sem nome e com
 * `formaDesconhecida`, para a tela não pedir de novo uma escolha que o processo já tem. O código
 * dela fica em `formaNoServidor`, como o servidor mandou: é ele que volta ao servidor quando só a
 * fonte é gravada (`declararEstimativaReal`).
 */
function estimativaDe(item: ProcessoApi): Pick<Processo, "estimativa"> {
  const forma = item.priceEstimationMethod;
  if (!forma && !item.priceResearchSource) return {};
  const metodo = forma ? valorConhecido(METODOS, forma) : undefined;
  return {
    estimativa: {
      ...(metodo ? { metodo } : {}),
      ...(forma && !metodo ? { formaDesconhecida: true as const, formaNoServidor: forma } : {}),
      ...(item.priceResearchSource ? { fonte: item.priceResearchSource } : {}),
    },
  };
}

function mapear(item: ProcessoApi): Processo {
  const modalidade = modalidadesDaApi[item.modality];
  if (!modalidade) {
    throw new Error("A API retornou uma modalidade de processo desconhecida.");
  }

  return {
    id: item.id,
    numero: item.processNumber,
    ...(item.externalProtocolNumber ? { numeroNoOrgao: item.externalProtocolNumber } : {}),
    ...incorporacaoDe(item),
    entidadeId: item.organizationId,
    objeto: item.objectDescription,
    objetoDemanda: item.demandObject,
    modalidade,
    secretaria: item.departmentName,
    secretariaId: item.departmentId,
    status: item.stage ? ETAPAS[item.stage] : item.status === "CLOSED" ? "concluido" : "rascunho",
    ...(item.requiredDocuments === undefined
      ? {}
      : { obrigatorios: { total: item.requiredDocuments, concluidos: item.requiredDocumentsDone ?? 0 } }),
    // Os opcionais da modalidade que o processo tem (ADR-139); a API anterior não os manda.
    ...(item.optionalDocuments === undefined
      ? {}
      : { opcionais: { total: item.optionalDocuments, concluidos: item.optionalDocumentsDone ?? 0 } }),
    ...estimativaDe(item),
    encerradoEm: item.closedAt,
    justificativaEncerramento: item.closureNote,
    valorEstimado: Number(item.estimatedValue),
    ...(item.contractValue == null ? {} : { valorDaContratacao: Number(item.contractValue) }),
    ...(item.dispensationGround
      ? { fundamentoDaDispensa: item.dispensationGround as FundamentoDaDispensa }
      : {}),
    ...(item.dispensationForm ? { formaDaDispensa: item.dispensationForm } : {}),
    ...(item.objectNature ? { naturezaDoObjeto: item.objectNature } : {}),
    responsavel: item.responsibleUserName,
    ...(item.responsibleUserId ? { responsavelId: item.responsibleUserId } : {}),
    criadoEm: item.createdAt,
    atualizadoEm: item.updatedAt,
    // Servidor anterior ao campo não o manda: a alteração dos dados é o melhor que se sabe.
    ultimaMovimentacaoEm: item.lastActivityAt ?? item.updatedAt,
    // Servidor anterior à ADR-120 não manda a contagem: sem ela, a tela não afirma zero.
    ...(item.openFindings === undefined
      ? {}
      : {
          apontamentosAbertos: {
            total: item.openFindings,
            condicionantes: item.openConditioningFindings ?? 0,
          },
        }),
    ...(item.archiveSuggestedAt ? { arquivamentoSugeridoEm: item.archiveSuggestedAt } : {}),
    ...(item.authorityDecision
      ? {
          decisaoDaAutoridade: {
            desfecho: item.authorityDecision.outcome,
            registradaEm: item.authorityDecision.recordedAt,
          },
        }
      : {}),
    ...(item.restartedFrom ? { originadoDe: paraVinculo(item.restartedFrom) } : {}),
    ...(item.restartedInto ? { processoNovo: paraVinculo(item.restartedInto) } : {}),
    etpStatus: "Não iniciado",
    trStatus: "Não iniciado",
    documentos: ordenar(item.documents.map((tipo) => tiposDaApi[tipo] as TipoDocumento)),
    fundamentoLegal: item.legalBasis,
    fases: { retificacao: false },
    urgente: item.urgency,
    versao: item.version,
  };
}

type MetodoApi = "MEAN" | "MEDIAN" | "LOWEST";

/** A forma de cálculo como o servidor a nomeia (ADR-051). */
const METODOS: Record<MetodoApi, MetodoDaEstimativa> = {
  MEAN: "media",
  MEDIAN: "mediana",
  LOWEST: "menor",
};

const METODO_DA_API: Record<MetodoDaEstimativa, MetodoApi> = {
  media: "MEAN",
  mediana: "MEDIAN",
  menor: "LOWEST",
};

/** A etapa do servidor (ADR-050) é o status que a tela mostra. */
const ETAPAS: Record<NonNullable<ProcessoApi["stage"]>, StatusProcesso> = {
  DRAFT: "rascunho",
  IN_PROGRESS: "em_elaboracao",
  READY_TO_CLOSE: "pronto_para_encerrar",
  CLOSED: "concluido",
};

/** O inverso: o filtro da lista pede a etapa pelo nome do servidor. */
const ETAPA_DO_STATUS: Record<StatusProcesso, NonNullable<ProcessoApi["stage"]>> = {
  rascunho: "DRAFT",
  em_elaboracao: "IN_PROGRESS",
  pronto_para_encerrar: "READY_TO_CLOSE",
  concluido: "CLOSED",
};

export async function listarProcessos(params: {
  busca?: string;
  status?: StatusProcesso | "todos";
  pagina?: number;
  porPagina?: number;
}) {
  const status = params.status;
  const query = new URLSearchParams({
    page: String(Math.max((params.pagina ?? 1) - 1, 0)),
    size: String(params.porPagina ?? 8),
  });
  if (params.busca?.trim()) query.set("search", params.busca.trim());
  // A etapa é calculada pelo servidor: todo status da tela tem filtro (ADR-050).
  if (status && status !== "todos") query.set("stage", ETAPA_DO_STATUS[status]);

  const pagina = await requisicaoProtegida<PaginaApi>(
    `/procurement-processes?${query}`,
  );
  return {
    itens: pagina.content.map(mapear),
    total: pagina.totalElements,
    pagina: pagina.number + 1,
    totalPaginas: Math.max(pagina.totalPages, 1),
  };
}

/**
 * Abre o processo, com o DFD que o formaliza.
 *
 * <p>Multipart porque o DFD é arquivo (ADR-035). Até 27/08/2026 subia só o
 * **nome**: o assistente pedia o PDF assinado, o navegador o entregava, e o
 * processo nascia dizendo ter um DFD que ninguém conseguia baixar.
 */
export async function criarProcessoReal(input: NovoProcessoInput): Promise<Processo> {
  const corpo = new FormData();
  corpo.append(
    "dados",
    new Blob(
      [
        JSON.stringify({
          objectDescription: input.objeto,
          externalProtocolNumber: input.numeroNoOrgao?.trim() || null,
          // Só ao incorporar (ADR-103): sem os dois, o servidor abre o nativo.
          ...(input.incorporacao
            ? { origin: "IMPORTED", externalOpenedOn: input.incorporacao.abertoNoOrgaoEm }
            : {}),
          demandObject: input.objetoDemanda,
          modality: modalidades[input.modalidade],
          departmentId: input.secretaria,
          dispensationGround: input.fundamentoDaDispensa ?? null,
          dispensationForm: input.formaDaDispensa ?? null,
          objectNature: input.naturezaDoObjeto ?? null,
          estimatedValue: input.valorEstimado ?? 0,
          legalBasis: input.fundamentoLegal,
          urgency: false,
          ...(input.justificativaDoCaminho ? { pathJustification: input.justificativaDoCaminho } : {}),
          documents: input.documentos.map((tipo) => tipos[tipo]),
        }),
      ],
      { type: "application/json" },
    ),
  );
  if (input.dfdConteudo) {
    corpo.append("file", input.dfdConteudo);
  }
  const processo = await requisicaoProtegida<ProcessoApi>("/procurement-processes", {
    method: "POST",
    body: corpo,
  });
  return mapear(processo);
}

interface PropostaApi {
  processId: string;
  processNumber: string;
  externalProtocolNumber?: string | null;
  data: {
    objectDescription: string;
    demandObject?: string | null;
    modality: string;
    dispensationGround?: FundamentoDaDispensa | null;
    dispensationForm?: FormaDaDispensa | null;
    departmentId?: string | null;
    departmentName: string;
    legalBasis?: string | null;
    urgency: boolean;
    documents: string[];
    objectNature?: NaturezaDoObjeto | null;
  };
  candidates: { key: string; source: string; summary: string; text: string }[];
}

function dasRecomecadas(processoId: string, final = ""): string {
  return `/procurement-processes/${encodeURIComponent(processoId)}/restart${final}`;
}

/**
 * A proposta do processo novo a partir do antigo (ADR-126): os dados do antigo
 * para revisar, com o valor estimado zerado e o número no órgão em branco, e os
 * candidatos a ponto de atenção.
 */
export async function propostaDoProcessoNovo(processoId: string): Promise<PropostaDoProcessoNovo> {
  const item = await requisicaoProtegida<PropostaApi>(dasRecomecadas(processoId, "/proposal"));
  const dados = item.data;
  const modalidade = modalidadesDaApi[dados.modality];
  if (!modalidade) {
    throw new Error("A API retornou uma modalidade de processo desconhecida.");
  }
  return {
    processoId: item.processId,
    numero: item.processNumber,
    ...(item.externalProtocolNumber ? { numeroNoOrgao: item.externalProtocolNumber } : {}),
    dados: {
      objeto: dados.objectDescription,
      ...(dados.demandObject ? { objetoDemanda: dados.demandObject } : {}),
      modalidade,
      ...(dados.dispensationGround ? { fundamentoDaDispensa: dados.dispensationGround } : {}),
      ...(dados.dispensationForm ? { formaDaDispensa: dados.dispensationForm } : {}),
      ...(dados.objectNature ? { naturezaDoObjeto: dados.objectNature } : {}),
      ...(dados.departmentId ? { secretariaId: dados.departmentId } : {}),
      secretariaNome: dados.departmentName,
      ...(dados.legalBasis ? { fundamentoLegal: dados.legalBasis } : {}),
      urgente: dados.urgency,
      documentos: ordenar(dados.documents.map((tipo) => tiposDaApi[tipo] as TipoDocumento)),
    },
    candidatos: item.candidates.map((c) => ({ chave: c.key, origem: c.source, resumo: c.summary, texto: c.text })),
  };
}

/** Abre o processo novo a partir do antigo, com os pontos escolhidos; o que veio em branco vai nulo. */
export async function abrirProcessoNovo(
  processoId: string,
  input: AberturaDoProcessoNovo,
): Promise<ProcessoNovoAberto> {
  const resposta = await requisicaoProtegida<{ processId: string; processNumber: string; inheritedPoints: number }>(
    dasRecomecadas(processoId),
    {
      method: "POST",
      body: JSON.stringify({
        objectDescription: input.objeto.trim(),
        demandObject: input.objetoDemanda?.trim() || null,
        modality: modalidades[input.modalidade],
        dispensationGround: input.fundamentoDaDispensa ?? null,
        dispensationForm: input.formaDaDispensa ?? null,
        objectNature: input.naturezaDoObjeto ?? null,
        departmentId: input.secretaria,
        estimatedValue: input.valorEstimado,
        legalBasis: input.fundamentoLegal?.trim() || null,
        externalProtocolNumber: input.numeroNoOrgao?.trim() || null,
        urgency: input.urgente,
        documents: input.documentos.map((tipo) => tipos[tipo]),
        points: input.pontos,
      }),
    },
  );
  return {
    processoId: resposta.processId,
    numero: resposta.processNumber,
    pontosHerdados: resposta.inheritedPoints,
  };
}

export async function obterProcesso(id: string): Promise<Processo> {
  return mapear(
    await requisicaoProtegida<ProcessoApi>(`/procurement-processes/${encodeURIComponent(id)}`),
  );
}

/**
 * @param atual o processo como a tela o tem — a API troca o recurso inteiro,
 *              então o que não muda precisa ser reenviado como está
 */
export async function atualizarProcessoReal(
  atual: Processo,
  mudancas: {
    objeto?: string;
    objetoDemanda?: string;
    modalidade?: Modalidade;
    documentos?: TipoDocumento[];
    /**
     * O valor estimado, no formato do formulário.
     *
     * <p>Passou a ser editável com a conciliação (§75): ele era digitado na
     * abertura e nunca mais conversava com a demanda, e adotar o valor que os
     * DFDs ou a pesquisa sustentam exigia abrir o processo de novo.
     */
    valorEstimado?: string;
    /** O inciso do Art. 75; `null` retira a declaração. */
    fundamentoDaDispensa?: FundamentoDaDispensa | null;
    /** Direta ou com disputa (ADR-046); ausente, reenvia a atual. */
    formaDaDispensa?: FormaDaDispensa | null;
    /** A natureza do objeto (ADR-053); ausente, reenvia a atual; `null` retira. */
    naturezaDoObjeto?: NaturezaDoObjeto | null;
    /** O número do processo no órgão (ADR-096); ausente, mantém o atual; em branco, retira. */
    numeroNoOrgao?: string;
    /** A abertura no órgão (`AAAA-MM-DD`), só no incorporado (ADR-103); ausente, mantém a atual. */
    abertoNoOrgaoEm?: string;
    /** Por que mudou; vai literal para a trilha do servidor (ADR-024). */
    motivo?: string;
    /** A secretaria requisitante; ausente, o servidor mantém a atual. */
    secretariaId?: string;
    /** Quem responde pelo processo; ausente, o servidor mantém o atual. */
    responsavelId?: string;
  },
): Promise<Processo> {
  const processo = await requisicaoProtegida<ProcessoApi>(
    `/procurement-processes/${encodeURIComponent(atual.id)}`,
    {
      method: "PATCH",
      // If-Match com a versão que a tela leu: sem isso, duas edições
      // simultâneas se sobrescreveriam em silêncio.
      headers: { "If-Match": `"${atual.versao ?? 0}"` },
      body: JSON.stringify({
        objectDescription: mudancas.objeto ?? atual.objeto,
        // Ausente o servidor mantém o atual, e em branco apaga (ADR-096).
        ...(mudancas.numeroNoOrgao === undefined ? {} : { externalProtocolNumber: mudancas.numeroNoOrgao.trim() }),
        // Ausente o servidor mantém a atual; o nativo recusa a data (ADR-103).
        ...(mudancas.abertoNoOrgaoEm === undefined ? {} : { externalOpenedOn: mudancas.abertoNoOrgaoEm }),
        // Em branco vai nulo, como na abertura: o servidor recusa o texto vazio
        // (de 3 a 2.000 caracteres) e aceita o ausente (§156).
        demandObject: (mudancas.objetoDemanda ?? atual.objetoDemanda ?? "").trim() || null,
        modality: modalidades[mudancas.modalidade ?? atual.modalidade],
        // Reenviado como o resto: o PATCH troca o recurso inteiro, e omiti-lo
        // apagaria o inciso declarado ao salvar qualquer outro campo.
        dispensationGround:
          mudancas.fundamentoDaDispensa === undefined
            ? (atual.fundamentoDaDispensa ?? null)
            : mudancas.fundamentoDaDispensa,
        dispensationForm:
          mudancas.formaDaDispensa === undefined
            ? (atual.formaDaDispensa ?? null)
            : mudancas.formaDaDispensa,
        objectNature:
          mudancas.naturezaDoObjeto === undefined
            ? (atual.naturezaDoObjeto ?? null)
            : mudancas.naturezaDoObjeto,
        estimatedValue:
          mudancas.valorEstimado === undefined
            ? atual.valorEstimado
            : parseValorBR(mudancas.valorEstimado),
        legalBasis: atual.fundamentoLegal,
        // `Boolean` e não `?? false`: o campo é opcional no tipo, mas o
        // mapeador sempre o define — o fallback seria um caminho sem entrada.
        urgency: Boolean(atual.urgente),
        documents: (mudancas.documentos ?? atual.documentos).map((tipo) => tipos[tipo]),
        changeNote: mudancas.motivo ?? null,
        // Só quando muda: a troca vai para a trilha, e reenviar a mesma não diz nada.
        ...(mudancas.secretariaId ? { departmentId: mudancas.secretariaId } : {}),
        ...(mudancas.responsavelId ? { responsibleUserId: mudancas.responsavelId } : {}),
      }),
    },
  );
  return mapear(processo);
}

/**
 * Encerra o processo.
 *
 * <p>Documento pendente não trava — o servidor exige justificativa e devolve
 * 400 dizendo o que falta. Quem decide encerrar assim mesmo é o servidor.
 */
export async function encerrarProcessoReal(
  id: string,
  justificativa: string,
): Promise<Processo> {
  return mapear(
    await requisicaoProtegida<ProcessoApi>(
      `/procurement-processes/${encodeURIComponent(id)}/closure`,
      {
        method: "POST",
        body: JSON.stringify({
          justification: justificativa.trim() === "" ? null : justificativa.trim(),
        }),
      },
    ),
  );
}

/**
 * Declara a forma de cálculo e a fonte da estimativa de valor (ADR-051).
 *
 * <p>O par inteiro: ausente é "não declarado". Vale para o processo — ETP, TR
 * e Cotação apuram pela mesma escolha.
 */
export async function declararEstimativaReal(
  id: string,
  estimativa: { metodo?: MetodoDaEstimativa; fonte?: string; formaNoServidor?: string; motivo?: string },
): Promise<Processo> {
  const fonte = estimativa.fonte?.trim() ?? "";
  const motivo = estimativa.motivo?.trim();
  return mapear(
    await requisicaoProtegida<ProcessoApi>(
      `/procurement-processes/${encodeURIComponent(id)}/price-estimation`,
      {
        method: "PUT",
        body: JSON.stringify({
          // A forma que a tela não sabe nomear volta como veio: gravar só a fonte não a apaga.
          method: estimativa.metodo ? METODO_DA_API[estimativa.metodo] : (estimativa.formaNoServidor ?? null),
          source: fonte === "" ? null : fonte,
          // Por que a forma já escolhida mudou (§199): vai à trilha. Sem motivo, segue do mesmo jeito.
          ...(motivo ? { reason: motivo } : {}),
        }),
      },
    ),
  );
}

/** Reabre o processo encerrado. O motivo é obrigatório e vai para a trilha. */
export async function reabrirProcessoReal(id: string, motivo: string): Promise<Processo> {
  return mapear(
    await requisicaoProtegida<ProcessoApi>(
      `/procurement-processes/${encodeURIComponent(id)}/reopening`,
      { method: "POST", body: JSON.stringify({ reason: motivo.trim() }) },
    ),
  );
}

/** O que pode divergir entre DFDs consolidados no mesmo processo. */
export type TipoDeIncongruencia = "UNIT" | "SPECIFICATION" | "UNIT_PRICE" | "DELIVERY_DEADLINE" | "CATALOG_CODE";

/** O rótulo e o porquê de cada divergência — a consequência é diferente em cada. */
export const INCONGRUENCIA: Record<TipoDeIncongruencia, { rotulo: string; consequencia: string }> = {
  UNIT: {
    rotulo: "Unidades divergentes",
    consequencia: "Não é possível somar as quantidades enquanto as unidades diferirem.",
  },
  SPECIFICATION: {
    rotulo: "Especificações divergentes",
    consequencia: "Pode não ser o mesmo item: comprá-los como um só entregaria o errado para alguém.",
  },
  UNIT_PRICE: {
    rotulo: "Preços unitários divergentes",
    consequencia: "A estimativa de valor fica inconsistente entre as secretarias.",
  },
  DELIVERY_DEADLINE: {
    rotulo: "Prazos de entrega divergentes",
    consequencia: "O contrato não pode cumprir os dois prazos ao mesmo tempo.",
  },
  CATALOG_CODE: {
    rotulo: "Códigos CATMAT/CATSER divergentes",
    consequencia: "A pesquisa de preços e a tabela do objeto não sabem qual item é.",
  },
};

interface ItemConsolidadoApi {
  id: string;
  description: string;
  unit: string;
  total: number;
  summable: boolean;
  byDepartment: { departmentName: string; quantity: number; unit: string }[];
  catalogCode?: string | null;
}

interface ConsolidacaoApi {
  items: ItemConsolidadoApi[];
  pricedItems?: ItemConsolidadoApi[];
  incongruences: {
    kind: TipoDeIncongruencia;
    itemDescription: string;
    values: { departmentName: string; value: string }[];
  }[];
}

export interface ItemConsolidado {
  id: string;
  descricao: string;
  unidade: string;
  total: number;
  /** `false` quando as unidades divergem: o total não pode ser usado como está. */
  somavel: boolean;
  porSecretaria: { secretaria: string; quantidade: number; unidade: string }[];
  /** O CATMAT ou CATSER do item, quando alguma secretaria o informou (ADR-063 do back-end). */
  codigoCatalogo?: string;
}

export interface Incongruencia {
  tipo: TipoDeIncongruencia;
  item: string;
  valores: { secretaria: string; valor: string }[];
}

export interface DemandaConsolidada {
  /** O que os DFDs pediram. */
  itens: ItemConsolidado[];
  /** O que se cota: os itens dos DFDs que ninguém substitui e os da solução escolhida (§181). */
  itensCotados: ItemConsolidado[];
  incongruencias: Incongruencia[];
}

function itemConsolidado(item: ItemConsolidadoApi): ItemConsolidado {
  return {
    id: item.id,
    descricao: item.description,
    unidade: item.unit,
    total: item.total,
    somavel: item.summable,
    porSecretaria: item.byDepartment.map((d) => ({
      secretaria: d.departmentName,
      quantidade: d.quantity,
      unidade: d.unit,
    })),
    ...(item.catalogCode ? { codigoCatalogo: item.catalogCode } : {}),
  };
}

/**
 * A demanda consolidada dos DFDs do processo.
 *
 * Calculada pelo servidor a cada leitura: guardá-la criaria um segundo lugar
 * onde a mesma verdade mora — que envelhece assim que alguém anexa mais um DFD.
 */
export async function consolidacaoDaDemanda(processoId: string): Promise<DemandaConsolidada> {
  const consolidacao = await requisicaoProtegida<ConsolidacaoApi>(
    `/procurement-processes/${encodeURIComponent(processoId)}/demand-consolidation`,
  );
  return {
    itens: consolidacao.items.map(itemConsolidado),
    // O servidor da API de antes da ADR-166 não manda o que se cota: valem os itens dos DFDs.
    itensCotados: (consolidacao.pricedItems ?? consolidacao.items).map(itemConsolidado),
    incongruencias: consolidacao.incongruences.map((i) => ({
      tipo: i.kind,
      item: i.itemDescription,
      valores: i.values.map((v) => ({ secretaria: v.departmentName, valor: v.value })),
    })),
  };
}

/** A ação como a auditoria a nomeia → o evento que a trilha exibe. */
const EVENTOS_DA_TRILHA: Record<string, EventoProcesso> = {
  PROCUREMENT_PROCESS_CREATED: "criacao",
  PROCUREMENT_PROCESS_UPDATED: "edicao",
  PROCUREMENT_PROCESS_CLOSED: "encerramento",
  PROCUREMENT_PROCESS_REOPENED: "reabertura",
  SECTION_WRITTEN: "secao_escrita",
  SECTION_DISPENSED: "secao_dispensada",
  DOCUMENT_FINALIZED: "documento_concluido",
  DOCUMENT_GENERATED: "geracao_documento",
  DOCUMENT_DOWNLOADED: "documento_baixado",
  BUNDLE_EXPORTED: "juntada_exportada",
  DFD_ATTACHED: "dfd_anexado",
  CONTRACTING_CONTEXTS_CONFIRMED: "contextos_confirmados",
  DOCUMENT_REGULATION_NOTICE_KEPT: "aviso_de_norma_mantido",
  PROCUREMENT_PROCESS_IMPORTED: "incorporacao",
  DOCUMENT_EXTERNAL_VERSION_ATTACHED: "documento_externo",
  MANIFESTATION_ATTACHED: "manifestacao_anexada",
  MANIFESTATION_UPDATED: "manifestacao_corrigida",
  MANIFESTATION_EXCLUDED: "manifestacao_excluida",
  FINDING_RECORDED: "apontamento_registrado",
  FINDING_UPDATED: "apontamento_corrigido",
  FINDING_RESOLVED: "apontamento_resolvido",
  FINDING_REOPENED: "apontamento_reaberto",
  FINDING_EXCLUDED: "apontamento_excluido",
  FINDING_CHECKED: "apontamentos_conferidos",
  DOCUMENT_WARNING_ACKNOWLEDGED: "aviso_ciente",
  DOCUMENT_COHERENCE_NOTICE_ACKNOWLEDGED: "coerencia_ciente",
  PROCESS_CHECK_JUSTIFIED: "divergencia_justificada",
  OTHER_PIECE_ATTACHED: "peca_anexada",
  OTHER_PIECE_UPDATED: "peca_corrigida",
  OTHER_PIECE_RETIRED: "peca_retirada",
  AI_DOCUMENTARY_BASE_USED: "base_documental_consultada",
  AI_EXTERNAL_PROCESSING_ACKNOWLEDGED: "ciencia_envio_ia",
  DOCUMENT_STRUCTURE_CHANGED: "modelo_trocado",
  DOCUMENT_MODEL_JUSTIFIED: "minuta_justificada",
  DOCUMENT_SEGMENTATION_CONFIRMED: "divisao_conferida",
  DOCUMENT_EXTERNAL_PIECE_NUMBER_CHANGED: "numero_da_peca_alterado",
  DOCUMENT_EXTERNAL_RECTIFICATION_ATTACHED: "retificacao_externa_anexada",
  DOCUMENT_EXTERNAL_RECTIFICATION_APPLIED: "retificacao_externa_aplicada",
  DFD_UPDATED: "dfd_atualizado",
  DFD_REMOVED: "dfd_removido",
  PRICE_QUOTE_RECORDED: "cotacao_registrada",
  PRICE_QUOTE_UPDATED: "cotacao_alterada",
  PRICE_QUOTE_REMOVED: "cotacao_retirada",
  MARKET_ALTERNATIVE_RECORDED: "alternativa_de_mercado",
  MARKET_ALTERNATIVE_UPDATED: "alternativa_de_mercado_alterada",
  MARKET_ALTERNATIVE_REMOVED: "alternativa_de_mercado_retirada",
  BUDGET_APPROPRIATION_DECLARED: "dotacao_declarada",
  BUDGET_APPROPRIATION_UPDATED: "dotacao_alterada",
  BUDGET_APPROPRIATION_REMOVED: "dotacao_retirada",
  NOTICE_PUBLICATION_DECLARED: "publicacao_do_edital",
  PATH_ASSESSED: "caminho_sugerido",
  PATH_CHOSEN: "caminho_escolhido",
  RESPONSE_DISPATCH_GENERATED: "despacho_de_resposta",
  PROCESS_ARCHIVE_SUGGESTED: "arquivamento_sugerido",
  PROCESS_ARCHIVED: "decisao_da_autoridade",
  PROCESS_SANITATION_ORDERED: "saneamento_determinado",
  AUTHORITY_DECISION_UNDONE: "decisao_desfeita",
  PROCESS_RESTARTED_FROM: "recomeco_do_processo",
  AI_GUIDANCE_USED: "orientacao_ia_enviada",
  AI_GUIDANCE_BLOCKED: "orientacao_ia_recusada",
  AI_PROPOSAL_ACCEPTED: "proposta_ia_aceita",
  AI_PROPOSAL_REJECTED: "proposta_ia_rejeitada",
}

interface TrilhaDaApi {
  event: string
  occurredAt: string
  actorName?: string | null
  reason?: string | null
}

/**
 * A trilha do processo, como o servidor a registrou.
 *
 * <p>Eventos que a plataforma ainda não audita simplesmente não aparecem — a
 * trilha mostra o que foi registrado, e não o que esta aba viu acontecer
 * (ADR-024).
 */
export async function trilhaDoProcesso(processoId: string): Promise<EventoDoProcesso[]> {
  const eventos = await requisicaoProtegida<TrilhaDaApi[]>(
    `/procurement-processes/${processoId}/trail`,
  )
  return eventos.flatMap((evento) => {
    const conhecido = EVENTOS_DA_TRILHA[evento.event]
    return conhecido === undefined
      ? []
      : [
          {
            evento: conhecido,
            autor: evento.actorName ?? null,
            data: evento.occurredAt,
            comentario: evento.reason ?? null,
          },
        ]
  })
}

/** Os números de processo do painel, contados pelo servidor (ADR-025). */
export interface EstatisticasDeProcesso {
  ativos: number
  encerrados: number
  criadosNoMes: number
  iniciados: number
  /** Abertos com obrigatório por concluir (ADR-050). */
  emElaboracao: number
  /** Abertos com todos os obrigatórios concluídos (ADR-050). */
  prontosParaEncerrar: number
  documentosPendentes: number
  taxaConclusao: number
}

interface EstatisticasDaApi {
  active: number
  closed: number
  createdThisMonth: number
  started: number
  pendingDocuments: number
  completionRate: number
  inProgress?: number
  readyToClose?: number
}

export async function estatisticasDeProcesso(): Promise<EstatisticasDeProcesso> {
  const numeros = await requisicaoProtegida<EstatisticasDaApi>(
    "/procurement-processes/statistics",
  )
  return {
    ativos: numeros.active,
    encerrados: numeros.closed,
    criadosNoMes: numeros.createdThisMonth,
    iniciados: numeros.started,
    emElaboracao: numeros.inProgress ?? 0,
    prontosParaEncerrar: numeros.readyToClose ?? 0,
    documentosPendentes: numeros.pendingDocuments,
    taxaConclusao: numeros.completionRate,
  }
}

/**
 * Um item pedido por uma secretaria, como a tela o informa.
 *
 * <p>Quantidade e preço vêm formatados em pt-BR do formulário (`1.200,00`), e a
 * conversão para número acontece aqui: mandar a string ao servidor faria
 * `1.200` virar 1,2 — o mesmo defeito que o import do PCA já teve.
 */
export interface ItemDoDfd {
  descricao: string;
  unidade: string;
  quantidade: string;
  especificacao?: string;
  /**
   * O preço unitário que a secretaria estimou, quando ela o estimou.
   *
   * <p>Opcional de propósito: a secretaria pede o item, e nem sempre tem preço
   * de referência na hora do DFD. Quando tem, é dele que a Estimativa do Valor
   * (Art. 18, § 1º, VI) sai calculada em vez de digitada.
   */
  valorUnitario?: string;
  /**
   * O código do item no catálogo do governo federal: CATMAT para material,
   * CATSER para serviço. Opcional; só dígitos (ADR-063 do back-end).
   */
  codigoCatalogo?: string;
}

/**
 * Registra um DFD no processo — e, quando houver, o arquivo assinado.
 *
 * <p><b>Sem itens.</b> Registrar o documento é uma operação; informar o que ele
 * pede é outra, e é lá que o vínculo entre item e DFD é declarado (ADR-036).
 *
 * <p>O arquivo é opcional de propósito (ADR-028): há processo em que o servidor
 * sabe o número do DFD e ainda não tem o PDF em mãos, e travar aqui seria
 * transformar um facilitador em bloqueio.
 */
export async function registrarDfd(
  processoId: string,
  secretariaId: string,
  identificacao: string,
  arquivo?: File | null,
  /** AAAA-MM-DD; a data pretendida para a conclusão da contratação (ADR-044). */
  dataPrevista?: string,
  problema?: string,
): Promise<void> {
  const corpo = new FormData();
  // `Blob` com tipo, e não string: sem o `Content-Type` da parte, o servidor
  // não sabe que `dados` é JSON e recusa a requisição inteira.
  corpo.append(
    "dados",
    new Blob(
      [
        JSON.stringify({
          departmentId: secretariaId,
          fileName: identificacao,
          items: [],
          expectedCompletionDate: dataPrevista || null,
          problemDescription: problema?.trim() || null,
        }),
      ],
      { type: "application/json" },
    ),
  );
  if (arquivo) corpo.append("file", arquivo);
  await requisicaoProtegida<unknown>(
    `/procurement-processes/${encodeURIComponent(processoId)}/dfds`,
    { method: "POST", body: corpo },
  );
}

/** Um DFD do processo, como a tela o mostra. */
export interface DfdAnexado {
  id: string;
  nomeDoArquivo: string;
  secretaria: string;
  /** A secretaria de origem pelo id: é por ela que o formulário abre no DFD certo. */
  secretariaId: string;
  anexadoEm: string;
  /**
   * O que esta secretaria pediu neste DFD.
   *
   * <p>A listagem descartava os itens, e a tela não tinha como dizer o que cada
   * DFD contribuiu para a consolidação — nem por onde corrigi-lo.
   */
  itens: ItemDoDfd[];
  /** Nulo quando o DFD foi registrado só pelo número: não há download a oferecer. */
  arquivo: { tipo: string; bytes: number; resumo: string } | null;
  /** AAAA-MM-DD: a data pretendida para a conclusão da contratação (ADR-044). */
  dataPrevista: string | null;
  /** Situação-problema declarada pela unidade, quando informada. */
  problema?: string | null;
  /** A ficha da secretaria de origem, com o CPF do secretário mascarado. */
  fichaDaSecretaria: FichaDaSecretaria;
}

export interface VersaoDoArquivoDfd {
  versao: number;
  nomeDoArquivo: string;
  tipo: string;
  bytes: number;
  hash: string;
  enviadoEm: string;
  enviadoPor: string;
  vigente: boolean;
}

interface DfdDaApi {
  id: string;
  fileName: string;
  departmentId: string;
  departmentName: string;
  submittedAt: string;
  items: Array<{
    description: string;
    unit: string;
    quantity: number;
    specification?: string | null;
    unitPrice?: number | null;
    catalogCode?: string | null;
  }>;
  file?: { mediaType: string; byteSize: number; sha256: string } | null;
  expectedCompletionDate?: string | null;
  problemDescription?: string | null;
  department?: {
    institutionalEmail?: string | null;
    address?: string | null;
    managementUnit?: string | null;
    secretaryName?: string | null;
    secretaryCpf?: string | null;
    secretaryAppointment?: string | null;
  };
}

/**
 * Os DFDs anexados, na ordem em que foram anexados.
 *
 * <p>Vários por processo é como nasce uma contratação compartilhada — e anexar
 * de novo versiona, em vez de substituir: o processo precisa responder "qual
 * DFD embasou o ETP daquela data" (ADR-028).
 */
export async function listarDfds(processoId: string): Promise<DfdAnexado[]> {
  const dfds = await requisicaoProtegida<DfdDaApi[]>(
    `/procurement-processes/${encodeURIComponent(processoId)}/dfds`,
  );
  return dfds.map((dfd) => ({
    id: dfd.id,
    nomeDoArquivo: dfd.fileName,
    secretaria: dfd.departmentName,
    secretariaId: dfd.departmentId,
    anexadoEm: dfd.submittedAt,
    itens: dfd.items.map((item) => ({
      descricao: item.description,
      unidade: item.unit,
      // De volta ao formato do formulário: é lá que ele vai ser editado.
      quantidade: formatNumeroBR(item.quantity),
      especificacao: item.specification ?? undefined,
      // `formatNumeroBR`, e não `formatBRL`: o campo de dinheiro do formulário
      // recebe "3.233,33" — com o símbolo ele leria outro número.
      valorUnitario: item.unitPrice == null ? undefined : formatNumeroBR(item.unitPrice),
      codigoCatalogo: item.catalogCode ?? undefined,
    })),
    arquivo: dfd.file
      ? { tipo: dfd.file.mediaType, bytes: dfd.file.byteSize, resumo: dfd.file.sha256 }
      : null,
    dataPrevista: dfd.expectedCompletionDate ?? null,
    problema: dfd.problemDescription ?? null,
    fichaDaSecretaria: {
      email: dfd.department?.institutionalEmail ?? null,
      endereco: dfd.department?.address ?? null,
      ug: dfd.department?.managementUnit ?? null,
      secretario: dfd.department?.secretaryName ?? null,
      cpfDoSecretario: dfd.department?.secretaryCpf ?? null,
      decretoDeNomeacao: dfd.department?.secretaryAppointment ?? null,
    },
  }));
}

/**
 * Troca os itens de um DFD já registrado.
 *
 * <p>O item pertence ao DFD — é o documento que a secretaria assinou —, e
 * corrigir uma quantidade não pode custar um DFD novo na listagem.
 */
export async function atualizarItensDoDfd(
  processoId: string,
  dfdId: string,
  itens: ItemDoDfd[],
  /**
   * A data prevista que o DFD tem — ou a nova. Vai sempre: a rota troca itens e
   * data juntos, e omiti-la apagaria a data a cada item corrigido.
   */
  dataPrevista: string | null,
  problema?: string,
): Promise<void> {
  await requisicaoProtegida<unknown>(
    `/procurement-processes/${encodeURIComponent(processoId)}/dfds/${encodeURIComponent(dfdId)}/items`,
    {
      method: "PUT",
      body: JSON.stringify({
        items: itens.map((item) => ({
          description: item.descricao.trim(),
          unit: item.unidade.trim(),
          quantity: parseValorBR(item.quantidade),
          specification: item.especificacao?.trim() || null,
          // Sem preço informado o campo não vai como zero: zero é um preço, e
          // "não estimado" é outra coisa.
          unitPrice: item.valorUnitario ? parseValorBR(item.valorUnitario) : null,
          catalogCode: item.codigoCatalogo?.trim() || null,
        })),
        expectedCompletionDate: dataPrevista || null,
        ...(problema === undefined ? {} : { problemDescription: problema.trim() }),
      }),
    },
  );
}

/**
 * Guarda o arquivo de um DFD já registrado, no lugar do que houvesse.
 *
 * <p>O DFD nem sempre chega no começo do processo: o número é registrado, os
 * itens são informados e o PDF assinado aparece depois — às vezes só no fim
 * (ADR-036). A substituição fica na trilha com o nome do arquivo trocado.
 */
export async function anexarArquivoAoDfd(
  processoId: string,
  dfdId: string,
  arquivo: File,
): Promise<void> {
  const corpo = new FormData();
  corpo.append("file", arquivo);
  await requisicaoProtegida<unknown>(
    `/procurement-processes/${encodeURIComponent(processoId)}/dfds/${encodeURIComponent(dfdId)}/file`,
    { method: "PUT", body: corpo },
  );
}

export async function listarVersoesDoArquivoDfd(
  processoId: string,
  dfdId: string,
): Promise<VersaoDoArquivoDfd[]> {
  const versoes = await requisicaoProtegida<Array<{
    version: number; fileName: string; mediaType: string; byteSize: number; sha256: string;
    uploadedAt: string; uploadedBy: string; current: boolean;
  }>>(`/procurement-processes/${encodeURIComponent(processoId)}/dfds/${encodeURIComponent(dfdId)}/files`);
  return versoes.map((versao) => ({
    versao: versao.version, nomeDoArquivo: versao.fileName, tipo: versao.mediaType,
    bytes: versao.byteSize, hash: versao.sha256, enviadoEm: versao.uploadedAt,
    enviadoPor: versao.uploadedBy, vigente: versao.current,
  }));
}

/** Tira um DFD do processo, com os itens e o arquivo dele. */
export async function removerDfd(processoId: string, dfdId: string): Promise<void> {
  await requisicaoProtegida<unknown>(
    `/procurement-processes/${encodeURIComponent(processoId)}/dfds/${encodeURIComponent(dfdId)}`,
    { method: "DELETE" },
  );
}

/** Os bytes de um DFD anexado, autenticados. */
export function baixarDfd(processoId: string, dfdId: string) {
  return baixarProtegido(
    `/procurement-processes/${encodeURIComponent(processoId)}/dfds/${encodeURIComponent(dfdId)}/file`,
  );
}

export function baixarVersaoDoDfd(processoId: string, dfdId: string, versao: number) {
  return baixarProtegido(
    `/procurement-processes/${encodeURIComponent(processoId)}/dfds/${encodeURIComponent(dfdId)}/files/${versao}`,
  );
}

/**
 * Uma dotação orçamentária do processo.
 *
 * <p>Os valores vêm no formato do formulário — "1.250.000,00" —, como os do
 * DFD: é lá que eles vão ser editados, e converter duas vezes é como o número
 * perde uma casa pelo caminho.
 */
export interface DotacaoOrcamentaria {
  id: string;
  unidadeOrcamentaria: string;
  /** A classificação funcional programática do Art. 92, VIII. */
  programaDeTrabalho: string;
  /** A natureza da despesa, de onde sai a categoria econômica do Art. 92, VIII. */
  naturezaDaDespesa: string;
  fonteDeRecurso: string;
  /** Nulo quando o ente não usa ficha. */
  ficha?: string;
  exercicio: number;
  valor: string;
  declaradaEm: string;
}

/** Os campos que a declaração e a correção enviam — os mesmos, porque é o mesmo crédito. */
export type DadosDaDotacao = Omit<DotacaoOrcamentaria, "id" | "declaradaEm">;

interface DotacaoDaApi {
  id: string;
  budgetUnit: string;
  workProgram: string;
  expenseNature: string;
  resourceSource: string;
  ledgerCode?: string | null;
  fiscalYear: number;
  amount: number;
  registeredAt: string;
}

function dotacaoDaApi(dotacao: DotacaoDaApi): DotacaoOrcamentaria {
  return {
    id: dotacao.id,
    unidadeOrcamentaria: dotacao.budgetUnit,
    programaDeTrabalho: dotacao.workProgram,
    naturezaDaDespesa: dotacao.expenseNature,
    fonteDeRecurso: dotacao.resourceSource,
    ficha: dotacao.ledgerCode ?? undefined,
    exercicio: dotacao.fiscalYear,
    // Formato do formulário, e não do texto: o campo de dinheiro recebe
    // "1.250.000,00" — com o símbolo ele leria outro número.
    valor: formatNumeroBR(dotacao.amount),
    declaradaEm: dotacao.registeredAt,
  };
}

function corpoDaDotacao(dados: DadosDaDotacao) {
  return JSON.stringify({
    budgetUnit: dados.unidadeOrcamentaria.trim(),
    workProgram: dados.programaDeTrabalho.trim(),
    expenseNature: dados.naturezaDaDespesa.trim(),
    resourceSource: dados.fonteDeRecurso.trim(),
    ledgerCode: dados.ficha?.trim() || null,
    fiscalYear: dados.exercicio,
    amount: parseValorBR(dados.valor),
  });
}

/** As dotações do processo, por exercício. */
export async function listarDotacoes(processoId: string): Promise<DotacaoOrcamentaria[]> {
  const dotacoes = await requisicaoProtegida<DotacaoDaApi[]>(
    `/procurement-processes/${encodeURIComponent(processoId)}/budget-appropriations`,
  );
  return dotacoes.map(dotacaoDaApi);
}

/**
 * Declara uma dotação no processo.
 *
 * <p>Uma vez aqui, três seções: TR 'j', Edital (Art. 150) e a cláusula do
 * contrato (Art. 92, VIII).
 */
export async function declararDotacao(
  processoId: string,
  dados: DadosDaDotacao,
): Promise<DotacaoOrcamentaria> {
  return dotacaoDaApi(
    await requisicaoProtegida<DotacaoDaApi>(
      `/procurement-processes/${encodeURIComponent(processoId)}/budget-appropriations`,
      { method: "POST", body: corpoDaDotacao(dados) },
    ),
  );
}

/** Corrige uma dotação já declarada — o mesmo registro, com o crédito certo. */
export async function atualizarDotacao(
  processoId: string,
  dotacaoId: string,
  dados: DadosDaDotacao,
): Promise<void> {
  await requisicaoProtegida<unknown>(
    `/procurement-processes/${encodeURIComponent(processoId)}/budget-appropriations/${encodeURIComponent(dotacaoId)}`,
    { method: "PUT", body: corpoDaDotacao(dados) },
  );
}

/** Retira uma dotação do processo. */
export async function removerDotacao(processoId: string, dotacaoId: string): Promise<void> {
  await requisicaoProtegida<unknown>(
    `/procurement-processes/${encodeURIComponent(processoId)}/budget-appropriations/${encodeURIComponent(dotacaoId)}`,
    { method: "DELETE" },
  );
}

/**
 * Um preço coletado na pesquisa (IN SEGES/ME nº 65/2021, Art. 3º).
 *
 * <p>O preço viaja no formato do formulário, como os do DFD e da dotação: é lá
 * que ele será editado.
 */
export interface ColetaDePreco {
  id: string;
  itemId: string;
  /** O item pesquisado — liga a coleta à consolidação da demanda. */
  item: string;
  unidade: string;
  /** A fonte consultada, entre os parâmetros do Art. 23, § 1º. */
  fonte: string;
  valorUnitario: string;
  /** Data e hora: a hora é exigida para mídia e sítio eletrônico (Art. 5º, III). */
  coletadoEm: string;
  fornecedor?: string;
  /** CNPJ ou CPF, na pesquisa direta (Art. 5º, § 2º). */
  documentoDoFornecedor?: string;
  /** Validade da proposta, na pesquisa direta (Art. 5º, § 2º). */
  validaAte?: string;
  observacao?: string;
  /**
   * O documento que dá suporte a este preço.
   *
   * <p>O Art. 3º da IN SEGES/ME nº 65/2021 exige os "documentos que lhe dão
   * suporte". Nulo é caso legítimo: o preço é anotado na hora da consulta e o
   * comprovante às vezes chega depois.
   */
  documento: { nome: string; tipo: string; bytes: number; resumo: string } | null;
  registradaEm: string;
  /**
   * O parâmetro do Art. 23, § 1º, a que a fonte pertence, classificado pelo servidor da API (§166).
   * A tela não deduz o inciso do texto da fonte.
   */
  tipoDaFonte: TipoDaFonte;
  /** O inciso da fonte como o servidor da API o escreve: "Art. 23, § 1º, I, Lei 14.133/21" (§199). */
  baseLegal?: string;
  /** Preenchido quando o preço foi desconsiderado no cálculo: segue na pesquisa, com o motivo. */
  desconsiderada: { motivo: string; em: string } | null;
  /**
   * A tabela, a publicação ou o sítio de onde o preço foi copiado, nos campos que cada um pede (§176). Só no
   * preço do parâmetro do Art. 23, § 1º, III, registrado com a fonte identificada.
   */
  referencia?: FontePublicada;
  /** Só no preço importado de base pública (§169): de onde ele veio. O preço digitado não tem. */
  origem?: OrigemDaColeta;
  /**
   * A atualização do preço pelo índice do processo, com a memória da conta (§173). Só no preço importado de
   * mês anterior ao da pesquisa; o valor que entra na série é o atualizado.
   */
  atualizacao?: AtualizacaoDoPreco;
}

export type TipoDaFontePublicada = "SINAPI" | "SICRO" | "FEDERAL_TABLE" | "WEBSITE" | "MEDIA";
export type EncargosSociais = "WITH_RELIEF" | "WITHOUT_RELIEF" | "EXCLUDED";

/** A fonte publicada do preço (§176; ADR-161 do back-end). O servidor da API escreve o nome dela na coleta. */
export interface FontePublicada {
  tipo: TipoDaFontePublicada;
  /** O nome da tabela, da publicação ou do sítio. No SINAPI e no SICRO é o da própria tabela. */
  nome?: string;
  /** O código da composição ou do insumo na tabela. */
  codigo?: string;
  uf?: string;
  /** O mês de referência da tabela, como "2026-11". */
  mes?: string;
  encargos?: EncargosSociais;
  /** O endereço da página consultada. */
  endereco?: string;
}

/** Os índices que atualizam o preço importado (§173). `NONE` é a atualização dispensada pelo servidor do órgão. */
export const INDICES_DE_ATUALIZACAO = ["IPCA_E", "IPCA", "INPC", "NONE"] as const;
export type IndiceDeAtualizacao = (typeof INDICES_DE_ATUALIZACAO)[number];

/**
 * A memória da atualização de um preço (§173; ADR-158 do back-end): do mês do preço ao mês final, pela razão
 * dos dois números-índice. A conta é do servidor da API; a tela só a mostra.
 */
export interface AtualizacaoDoPreco {
  /** O nome do índice como o servidor o escreve ("IPCA-E"). */
  indice: string;
  /** Mês do preço na fonte, como "2026-03". */
  mesBase: string;
  /** Mês final da conta, como "2026-11". */
  mesFinal: string;
  indiceBase: number;
  indiceFinal: number;
  fator: number;
  valorAtualizado: number;
}

/**
 * De onde veio o preço importado de base pública (§169; ADR-153 do back-end).
 *
 * <p>O servidor da API guarda a cópia do registro com o hash e confere o resultado da compra. A tela só
 * mostra: não recalcula o preço nem decide se a origem está conferida.
 */
export interface OrigemDaColeta {
  base: string;
  registro: string;
  /** O identificador da compra no Compras.gov.br. Nulo no preço que veio do índice do PNCP. */
  compra: string | null;
  orgao: string | null;
  uf: string | null;
  municipio: string | null;
  /** Data AAAA-MM-DD. */
  dataDaCompra: string | null;
  /** Data AAAA-MM-DD do resultado: é a que conta para o prazo de um ano. */
  dataDoResultado: string;
  unidadeDaFonte: string | null;
  /** A página pública da compra. Nulo quando o endereço não é `https`: a tela não o abre. */
  link: string | null;
  conferencia: ConferenciaDaOrigem;
  /** O servidor confirmou o resultado da compra na fonte. */
  conferida: boolean;
  /** Falso quando o preço gravado deixou de ser o do registro copiado. */
  precoConfere: boolean;
  /** O código do catálogo pelo qual o preço foi buscado: a busca seguinte do item começa por ele (§170). */
  codigoCatalogo: string | null;
  tipoDoCatalogo: "MATERIAL" | "SERVICE" | null;
  /** Na importação, todas as Atas da compra estavam em vigor no PNCP (§182). */
  ataEmVigor?: true;
  /** Por que o preço deixou de valer, quando foi a compra ou o item que caiu: "Compra revogada" (§183). */
  situacao?: string;
  /** O resultado foi confirmado, e o PNCP não disse a situação da compra (§183). */
  semSituacao?: true;
  /** O número de controle da compra no PNCP (§199). */
  numeroDeControle?: string;
  /** Quando a base foi consultada, na importação. */
  consultadaEm?: string;
  /** Quando o resultado foi conferido pela última vez. Igual depois de reconferir é a base que não respondeu. */
  conferidaEm?: string;
  /** O SHA-256 da cópia do registro. Sem ele não há cópia para baixar. */
  resumoDoRegistro?: string;
}

export type ConferenciaDaOrigem = "CONFIRMED" | "NOT_FOUND" | "UNAVAILABLE" | "CANCELLED";

const CONFERENCIA: Record<ConferenciaDaOrigem, ConferenciaDaOrigem> = {
  CONFIRMED: "CONFIRMED",
  NOT_FOUND: "NOT_FOUND",
  UNAVAILABLE: "UNAVAILABLE",
  CANCELLED: "CANCELLED",
};

/** Os parâmetros do Art. 23, § 1º, Lei 14.133/21, na ordem dos incisos; `outra` é o que não é nenhum deles. */
export type TipoDaFonte =
  | "sistema-oficial"
  | "contratacao-similar"
  | "referencia-publicada"
  | "fornecedor"
  | "notas-fiscais"
  | "outra";

/**
 * O valor da tela para um código do servidor da API.
 *
 * <p>Devolve `undefined` quando o servidor é mais novo que a tela e manda um código que ela ainda
 * não conhece: quem chama diz o que a tela mostra nesse caso. Só vale o que o mapa declara, e não
 * o que todo objeto herda (`constructor`, `toString`).
 */
function valorConhecido<T>(mapa: Readonly<Record<string, T>>, codigo: string): T | undefined {
  return Object.hasOwn(mapa, codigo) ? mapa[codigo] : undefined;
}

const TIPO_DA_FONTE: Record<NonNullable<ColetaDaApi["sourceKind"]>, TipoDaFonte> = {
  OFFICIAL_SYSTEM: "sistema-oficial",
  SIMILAR_CONTRACT: "contratacao-similar",
  PUBLISHED_REFERENCE: "referencia-publicada",
  DIRECT_SUPPLIER: "fornecedor",
  INVOICE_BASE: "notas-fiscais",
  OTHER: "outra",
};

/** Os campos que o registro e a correção enviam — é a mesma coleta. */
export type DadosDaColeta = Omit<
  ColetaDePreco,
  "id" | "registradaEm" | "documento" | "tipoDaFonte" | "baseLegal" | "desconsiderada" | "origem"
>;

interface ColetaDaApi {
  id: string;
  itemId: string;
  item: string;
  /** Nula ou ausente no preço antigo, gravado antes de a coleta guardar a unidade. */
  unit?: string | null;
  source: string;
  unitPrice: number;
  collectedAt: string;
  supplier?: string | null;
  supplierDocument?: string | null;
  proposalValidUntil?: string | null;
  note?: string | null;
  file?: { fileName: string; mediaType: string; byteSize: number; sha256: string } | null;
  registeredAt: string;
  sourceKind?:
    | "OFFICIAL_SYSTEM"
    | "SIMILAR_CONTRACT"
    | "PUBLISHED_REFERENCE"
    | "DIRECT_SUPPLIER"
    | "INVOICE_BASE"
    | "OTHER"
    | null;
  legalBasis?: string | null;
  disregardedAt?: string | null;
  disregardedReason?: string | null;
  origin?: OrigemDaApi | null;
  reference?: FontePublicadaDaApi | null;
  /** A atualização pelo índice do processo (§173). Ausente no preço que não foi atualizado. */
  update?: {
    index: string;
    indexLabel: string;
    baseMonth: string;
    targetMonth: string;
    baseIndex: number;
    targetIndex: number;
    factor: number;
    updatedPrice: number;
  } | null;
}

interface FontePublicadaDaApi {
  kind: string;
  title?: string | null;
  code?: string | null;
  uf?: string | null;
  month?: string | null;
  charges?: string | null;
  url?: string | null;
}

const TIPO_DA_FONTE_PUBLICADA: Record<TipoDaFontePublicada, TipoDaFontePublicada> = {
  SINAPI: "SINAPI",
  SICRO: "SICRO",
  FEDERAL_TABLE: "FEDERAL_TABLE",
  WEBSITE: "WEBSITE",
  MEDIA: "MEDIA",
};

const ENCARGOS: Record<EncargosSociais, EncargosSociais> = {
  WITH_RELIEF: "WITH_RELIEF",
  WITHOUT_RELIEF: "WITHOUT_RELIEF",
  EXCLUDED: "EXCLUDED",
};

/** O tipo que a tela não conhece fica sem a fonte detalhada: o nome dela segue na coleta, escrito pelo servidor. */
function fontePublicadaDaApi(fonte: FontePublicadaDaApi | null | undefined): FontePublicada | undefined {
  const tipo = fonte ? valorConhecido(TIPO_DA_FONTE_PUBLICADA, fonte.kind) : undefined;
  if (!fonte || !tipo) return undefined;
  const encargos = fonte.charges ? valorConhecido(ENCARGOS, fonte.charges) : undefined;
  return {
    tipo,
    ...(fonte.title ? { nome: fonte.title } : {}),
    ...(fonte.code ? { codigo: fonte.code } : {}),
    ...(fonte.uf ? { uf: fonte.uf } : {}),
    ...(fonte.month ? { mes: fonte.month } : {}),
    ...(encargos ? { encargos } : {}),
    ...(fonte.url ? { endereco: fonte.url } : {}),
  };
}

function corpoDaFontePublicada(fonte: FontePublicada) {
  return {
    kind: fonte.tipo,
    title: fonte.nome?.trim() || null,
    code: fonte.codigo?.trim() || null,
    uf: fonte.uf || null,
    month: fonte.mes || null,
    charges: fonte.encargos || null,
    url: fonte.endereco?.trim() || null,
  };
}

interface OrigemDaApi {
  base: string;
  recordId: string;
  purchaseId?: string | null;
  buyerName?: string | null;
  buyerUf?: string | null;
  buyerCity?: string | null;
  purchaseDate?: string | null;
  resultDate: string;
  sourceUnit?: string | null;
  publicLink: string;
  checkStatus: string;
  verified: boolean;
  resultStatus?: string | null;
  priceMatchesOrigin: boolean;
  marks?: string[];
  catalogCode?: string | null;
  catalogKind?: string | null;
  pncpControlNumber?: string | null;
  queriedAt?: string | null;
  checkedAt?: string | null;
  recordSha256?: string | null;
}

function origemDaApi(origem: OrigemDaApi): OrigemDaColeta {
  return {
    base: origem.base,
    registro: origem.recordId,
    compra: origem.purchaseId ?? null,
    orgao: origem.buyerName ?? null,
    uf: origem.buyerUf ?? null,
    municipio: origem.buyerCity ?? null,
    dataDaCompra: origem.purchaseDate ?? null,
    dataDoResultado: origem.resultDate,
    unidadeDaFonte: origem.sourceUnit ?? null,
    link: origem.publicLink.startsWith("https://") ? origem.publicLink : null,
    // O estado que a tela não conhece é lido como o da fonte que não respondeu: nada é afirmado.
    conferencia: valorConhecido(CONFERENCIA, origem.checkStatus) ?? "UNAVAILABLE",
    conferida: origem.verified,
    precoConfere: origem.priceMatchesOrigin,
    codigoCatalogo: origem.catalogCode ?? null,
    tipoDoCatalogo: origem.catalogKind === "MATERIAL" || origem.catalogKind === "SERVICE" ? origem.catalogKind : null,
    ...(origem.marks?.includes("REGISTRY_IN_FORCE") ? { ataEmVigor: true as const } : {}),
    // As demais situações são as do resultado, que a tela já diz por si.
    ...(origem.checkStatus === "CANCELLED" && /^(Compra|Item) /.test(origem.resultStatus ?? "")
      ? { situacao: origem.resultStatus as string }
      : {}),
    ...(origem.marks?.includes("SITUATION_NOT_CHECKED") ? { semSituacao: true as const } : {}),
    ...(origem.pncpControlNumber ? { numeroDeControle: origem.pncpControlNumber } : {}),
    ...(origem.queriedAt ? { consultadaEm: origem.queriedAt } : {}),
    ...(origem.checkedAt ? { conferidaEm: origem.checkedAt } : {}),
    ...(origem.recordSha256 ? { resumoDoRegistro: origem.recordSha256 } : {}),
  };
}

function coletaDaApi(coleta: ColetaDaApi): ColetaDePreco {
  const referencia = fontePublicadaDaApi(coleta.reference);
  return {
    id: coleta.id,
    itemId: coleta.itemId,
    item: coleta.item,
    unidade: coleta.unit ?? "",
    fonte: coleta.source,
    valorUnitario: formatNumeroDoPrecoUnitario(coleta.unitPrice),
    coletadoEm: coleta.collectedAt,
    fornecedor: coleta.supplier ?? undefined,
    documentoDoFornecedor: coleta.supplierDocument ?? undefined,
    validaAte: coleta.proposalValidUntil ?? undefined,
    observacao: coleta.note ?? undefined,
    documento: coleta.file
      ? {
          nome: coleta.file.fileName,
          tipo: coleta.file.mediaType,
          bytes: coleta.file.byteSize,
          resumo: coleta.file.sha256,
        }
      : null,
    registradaEm: coleta.registeredAt,
    // O tipo que a tela não conhece fica como o ausente: nenhum inciso é presumido.
    tipoDaFonte: (coleta.sourceKind ? valorConhecido(TIPO_DA_FONTE, coleta.sourceKind) : undefined) ?? "outra",
    ...(coleta.legalBasis ? { baseLegal: coleta.legalBasis } : {}),
    desconsiderada:
      coleta.disregardedAt && coleta.disregardedReason
        ? { motivo: coleta.disregardedReason, em: coleta.disregardedAt }
        : null,
    ...(referencia ? { referencia } : {}),
    ...(coleta.origin ? { origem: origemDaApi(coleta.origin) } : {}),
    ...(coleta.update
      ? {
          atualizacao: {
            indice: coleta.update.indexLabel,
            mesBase: coleta.update.baseMonth,
            mesFinal: coleta.update.targetMonth,
            indiceBase: coleta.update.baseIndex,
            indiceFinal: coleta.update.targetIndex,
            fator: coleta.update.factor,
            valorAtualizado: coleta.update.updatedPrice,
          },
        }
      : {}),
  };
}

function corpoDaColeta(dados: DadosDaColeta) {
  return JSON.stringify({
    itemId: dados.itemId,
    item: dados.item.trim(),
    // Em branco, o servidor grava a unidade do item.
    unit: (dados.unidade ?? "").trim(),
    source: dados.fonte.trim(),
    unitPrice: parseValorBR(dados.valorUnitario),
    collectedAt: dados.coletadoEm,
    supplier: dados.fornecedor?.trim() || null,
    supplierDocument: dados.documentoDoFornecedor?.trim() || null,
    proposalValidUntil: dados.validaAte || null,
    note: dados.observacao?.trim() || null,
    // Com a fonte publicada, o nome dela é escrito pelo servidor. Sem ela, a que houver é retirada.
    reference: dados.referencia ? corpoDaFontePublicada(dados.referencia) : null,
  });
}

/** Os preços coletados do processo, por item. */
export async function listarColetas(processoId: string): Promise<ColetaDePreco[]> {
  const coletas = await requisicaoProtegida<ColetaDaApi[]>(
    `/procurement-processes/${encodeURIComponent(processoId)}/price-quotes`,
  );
  return coletas.map(coletaDaApi);
}

/** Registra um preço obtido — uma linha da série do Art. 3º. */
export async function registrarColeta(
  processoId: string,
  dados: DadosDaColeta,
): Promise<ColetaDePreco> {
  return coletaDaApi(
    await requisicaoProtegida<ColetaDaApi>(
      `/procurement-processes/${encodeURIComponent(processoId)}/price-quotes`,
      { method: "POST", body: corpoDaColeta(dados) },
    ),
  );
}

/** Corrige uma coleta já registrada. */
export async function atualizarColeta(
  processoId: string,
  coletaId: string,
  dados: DadosDaColeta,
): Promise<void> {
  await requisicaoProtegida<unknown>(
    `/procurement-processes/${encodeURIComponent(processoId)}/price-quotes/${encodeURIComponent(coletaId)}`,
    { method: "PUT", body: corpoDaColeta(dados) },
  );
}

/** Retira uma coleta da pesquisa. O motivo é opcional e vai à trilha (§199). */
export async function removerColeta(processoId: string, coletaId: string, motivo = ""): Promise<void> {
  const reason = motivo.trim();
  await requisicaoProtegida<unknown>(
    `/procurement-processes/${encodeURIComponent(processoId)}/price-quotes/${encodeURIComponent(coletaId)}/removal`,
    { method: "POST", body: JSON.stringify(reason ? { reason } : {}) },
  );
}

/** A cópia do registro da base pública, guardada na importação (§199). O CPF inteiro sai coberto. */
export async function baixarCopiaDoRegistro(processoId: string, coletaId: string) {
  const { cabecalhos, ...arquivo } = await baixarProtegido(
    `/procurement-processes/${encodeURIComponent(processoId)}/price-quotes/${encodeURIComponent(coletaId)}/origin-record?kind=PRICE_RECORD`,
  );
  return { ...arquivo, cpfCoberto: cabecalhos.get("X-Record-Cpf-Masked") === "true" };
}

/**
 * Tira um preço do cálculo, com o motivo. O preço continua na pesquisa: apagar levaria junto a
 * prova de que foi coletado (§166).
 */
export async function desconsiderarColeta(
  processoId: string,
  coletaId: string,
  motivo: string,
): Promise<void> {
  await requisicaoProtegida<unknown>(
    `/procurement-processes/${encodeURIComponent(processoId)}/price-quotes/${encodeURIComponent(coletaId)}/disregard`,
    { method: "PUT", body: JSON.stringify({ reason: motivo.trim() }) },
  );
}

/** Devolve ao cálculo um preço desconsiderado. */
export async function reconsiderarColeta(processoId: string, coletaId: string): Promise<void> {
  await requisicaoProtegida<unknown>(
    `/procurement-processes/${encodeURIComponent(processoId)}/price-quotes/${encodeURIComponent(coletaId)}/disregard`,
    { method: "DELETE" },
  );
}

/**
 * Por que um item ainda não tem preço de referência.
 *
 * <p>`outra` é a pendência que o servidor da API manda e esta tela ainda não conhece: o item segue
 * sem preço de referência, e a tela não presume o motivo.
 */
export type PendenciaDoItem =
  | "sem-precos"
  | "sem-metodo"
  | "nao-somavel"
  | "unidade-diferente"
  | "fora-da-demanda"
  | "outra";

/** A série dos preços considerados de um item. */
export interface SerieDePrecos {
  precos: number;
  menor: number;
  maior: number;
  media: number;
  mediana: number;
  variacaoPercentual: number;
  /** Menos de três preços considerados. */
  curta: boolean;
  /** As coletas que destoam da mediana, para exame. */
  destoantes: string[];
  /**
   * O coeficiente de variação, em porcentagem com uma casa (§172). Ausente com um preço só, e quando o
   * servidor da API ainda não o calcula.
   */
  coeficienteDeVariacao?: number;
}

export interface ItemDaReferencia {
  itemId: string;
  descricao: string;
  unidade: string;
  /**
   * A quantidade consolidada do item. Nula quando o item está fora da demanda e quando as unidades
   * não somam: nesse caso o servidor manda a soma assim mesmo (`NOT_SUMMABLE`), e o cliente a anula.
   */
  quantidade: number | null;
  /** Preços coletados, considerados ou não. */
  coletados: number;
  considerados: number;
  serie: SerieDePrecos | null;
  /** O preço unitário pela forma de cálculo do processo, em reais, arredondado ao centavo. */
  precoUnitario: number | null;
  subtotal: number | null;
  pendencia: PendenciaDoItem | null;
}

/**
 * O preço de referência da contratação, calculado pelo servidor da API (§166).
 *
 * <p>É o único cálculo: a Cotação, o painel de valor do ETP, do TR e do aviso e a capa do processo
 * leem daqui. Antes cada um fazia o seu, e os três totais divergiam.
 */
export interface PrecoDeReferencia {
  /**
   * A forma de cálculo do processo. Nula enquanto ninguém a declarou, e também quando a tela não
   * sabe nomeá-la: aí vem `formaDesconhecida`.
   */
  metodo: MetodoDaEstimativa | null;
  /**
   * O servidor da API, mais novo que a tela, apurou por uma forma de cálculo que ela não conhece.
   * A forma está declarada: as telas mostram os números do servidor (preços, subtotais e total)
   * sem nomear a forma e não pedem a declaração. Só existe quando verdadeira.
   */
  formaDesconhecida?: true;
  itens: ItemDaReferencia[];
  total: number;
  /**
   * Há forma de cálculo declarada, a demanda tem item e todo item da demanda tem subtotal.
   *
   * <p>A divergência da demanda que não impede a soma (especificação, preço preliminar, prazo,
   * código de catálogo) não tira o completo. A de unidade tira, porque é a pendência `nao-somavel`
   * do item (ADR-145 do back-end).
   */
  completo: boolean;
  /**
   * A atualização dos preços importados pelo índice do processo (§173). Ausente quando o servidor da API
   * ainda não a informa.
   */
  atualizacao?: AtualizacaoDaReferencia;
  /** Há preço na pesquisa e a Cotação ainda não foi concluída com ele (§199). */
  preliminar?: true;
}

/** O índice do processo e o que ele alcança (§173). */
export interface AtualizacaoDaReferencia {
  /** O índice que vale. Nulo quando esta versão da tela não o conhece (servidor da API mais novo). */
  indice: IndiceDeAtualizacao | null;
  /** O nome do índice como o servidor o escreve. */
  rotulo: string;
  /** Preços considerados de base pública de mês anterior ao da pesquisa: os que a norma manda atualizar. */
  elegiveis: number;
  /** Quantos desses seguem como vieram, por faltar o número do índice no mês deles. */
  semIndice: number;
}

type ReferenciaDaApi = components["schemas"]["PriceReferenceResponse"];

const PENDENCIA: Record<NonNullable<ReferenciaDaApi["items"][number]["pending"]>, PendenciaDoItem> = {
  NO_PRICES: "sem-precos",
  NO_METHOD: "sem-metodo",
  NOT_SUMMABLE: "nao-somavel",
  UNIT_MISMATCH: "unidade-diferente",
  NOT_IN_DEMAND: "fora-da-demanda",
};

export function referenciaDaApi(resposta: ReferenciaDaApi): PrecoDeReferencia {
  const metodo = resposta.method ? valorConhecido(METODOS, resposta.method) : undefined;
  return {
    metodo: metodo ?? null,
    // A forma que a tela não conhece não é a não declarada: os números abaixo foram apurados por ela.
    ...(resposta.method && metodo === undefined ? { formaDesconhecida: true as const } : {}),
    itens: resposta.items.map((item) => ({
      itemId: item.itemId,
      descricao: item.description,
      unidade: item.unit ?? "",
      // Com unidades diferentes entre as secretarias o servidor manda a soma assim mesmo: ela não
      // é quantidade de nada, e a tela não a mostra.
      quantidade: item.pending === "NOT_SUMMABLE" ? null : (item.quantity ?? null),
      coletados: item.quotes,
      considerados: item.considered,
      serie: item.series
        ? {
            precos: item.series.count,
            menor: item.series.lowest,
            maior: item.series.highest,
            media: item.series.mean,
            mediana: item.series.median,
            variacaoPercentual: item.series.variationPercent,
            curta: item.series.shortSeries,
            destoantes: item.series.deviatingQuoteIds,
            ...(item.series.coefficientOfVariation != null
              ? { coeficienteDeVariacao: item.series.coefficientOfVariation }
              : {}),
          }
        : null,
      precoUnitario: item.unitPrice ?? null,
      subtotal: item.subtotal ?? null,
      pendencia: item.pending ? (valorConhecido(PENDENCIA, item.pending) ?? "outra") : null,
    })),
    total: resposta.total,
    completo: resposta.complete,
    ...(resposta.preliminary ? { preliminar: true as const } : {}),
    ...(resposta.updateIndex
      ? {
          atualizacao: {
            indice: INDICES_DE_ATUALIZACAO.find((indice) => indice === resposta.updateIndex) ?? null,
            rotulo: resposta.updateIndexLabel,
            elegiveis: resposta.updateEligible,
            semIndice: resposta.updateUnavailable,
          },
        }
      : {}),
  };
}

/**
 * Escolhe o índice que atualiza os preços importados do processo (§173). Nulo volta ao padrão, o IPCA-E.
 * A resposta é o preço de referência já refeito com o índice novo.
 */
export async function declararIndiceDeAtualizacao(
  processoId: string,
  indice: IndiceDeAtualizacao | null,
): Promise<PrecoDeReferencia> {
  return referenciaDaApi(
    await requisicaoProtegida<ReferenciaDaApi>(
      `/procurement-processes/${encodeURIComponent(processoId)}/price-estimation/update-index`,
      { method: "PUT", body: JSON.stringify({ index: indice }) },
    ),
  );
}

/** O preço de referência do processo. */
export async function consultarPrecoDeReferencia(processoId: string): Promise<PrecoDeReferencia> {
  return referenciaDaApi(
    await requisicaoProtegida<ReferenciaDaApi>(
      `/procurement-processes/${encodeURIComponent(processoId)}/price-reference`,
    ),
  );
}

/**
 * Guarda o documento de suporte de um preço já registrado.
 *
 * <p>Substituir é permitido e a trilha nomeia o documento trocado: sobrescrever
 * o lastro de um preço em silêncio é o que não pode acontecer.
 */
export async function anexarDocumentoDaColeta(
  processoId: string,
  coletaId: string,
  arquivo: File,
): Promise<void> {
  const corpo = new FormData();
  corpo.append("file", arquivo);
  await requisicaoProtegida<unknown>(
    `/procurement-processes/${encodeURIComponent(processoId)}/price-quotes/${encodeURIComponent(coletaId)}/file`,
    { method: "PUT", body: corpo },
  );
}

/** Os bytes do documento de suporte, autenticados. */
export function baixarDocumentoDaColeta(processoId: string, coletaId: string) {
  return baixarProtegido(
    `/procurement-processes/${encodeURIComponent(processoId)}/price-quotes/${encodeURIComponent(coletaId)}/file`,
  );
}

export interface AlternativaDeMercado {
  id: string;
  nome: string;
  descricao: string;
  vantagens?: string;
  limitacoes?: string;
  fonte?: string;
  selecionada: boolean;
  /** O que se compra nesta alternativa; vazio quando valem os itens dos DFDs (§181). */
  itens: ItemDaSolucao[];
}

export type DadosDaAlternativaDeMercado = Omit<AlternativaDeMercado, "id" | "itens">;

type AlternativaDeMercadoApi = Omit<components["schemas"]["MarketAlternativeResponse"], "items">
  & Partial<Pick<components["schemas"]["MarketAlternativeResponse"], "items">>;

function alternativaDaApi(value: AlternativaDeMercadoApi): AlternativaDeMercado {
  return {
    id: value.id,
    nome: value.name,
    descricao: value.description,
    vantagens: value.advantages ?? undefined,
    limitacoes: value.disadvantages ?? undefined,
    fonte: value.sourceReference ?? undefined,
    selecionada: value.selected,
    // O servidor da API de antes da ADR-166 não manda os itens.
    itens: (value.items ?? []).map((item) => ({
      id: item.id,
      descricao: item.description,
      unidade: item.unit,
      quantidade: item.quantity,
      ...(item.catalogCode ? { codigoCatalogo: item.catalogCode } : {}),
      ...(item.calculation ? { conta: item.calculation } : {}),
      substitui: item.replaces.map((s) => ({
        itemId: s.itemId,
        descricao: s.description,
        total: s.total,
        ...(s.unit ? { unidade: s.unit } : {}),
      })),
      avisos: item.warnings,
      premissas: item.assumptions,
    })),
  };
}

function corpoDaAlternativa(value: DadosDaAlternativaDeMercado) {
  return JSON.stringify({
    name: value.nome.trim(),
    description: value.descricao.trim(),
    advantages: value.vantagens?.trim() || null,
    disadvantages: value.limitacoes?.trim() || null,
    sourceReference: value.fonte?.trim() || null,
    selected: value.selecionada,
  });
}

export async function listarAlternativasDeMercado(processoId: string) {
  const values = await requisicaoProtegida<AlternativaDeMercadoApi[]>(
    `/procurement-processes/${encodeURIComponent(processoId)}/market-alternatives`,
  );
  return values.map(alternativaDaApi);
}

export async function registrarAlternativaDeMercado(
  processoId: string,
  value: DadosDaAlternativaDeMercado,
) {
  return alternativaDaApi(await requisicaoProtegida<AlternativaDeMercadoApi>(
    `/procurement-processes/${encodeURIComponent(processoId)}/market-alternatives`,
    { method: "POST", body: corpoDaAlternativa(value) },
  ));
}

export async function atualizarAlternativaDeMercado(
  processoId: string,
  alternativeId: string,
  value: DadosDaAlternativaDeMercado,
) {
  return alternativaDaApi(await requisicaoProtegida<AlternativaDeMercadoApi>(
    `/procurement-processes/${encodeURIComponent(processoId)}/market-alternatives/${encodeURIComponent(alternativeId)}`,
    { method: "PUT", body: corpoDaAlternativa(value) },
  ));
}

const rotaDosItens = (processoId: string, alternativaId: string) =>
  `/procurement-processes/${encodeURIComponent(processoId)}/market-alternatives/${encodeURIComponent(alternativaId)}/items`;

/** Troca a lista inteira do que se compra na alternativa; vazia, volta a valer o que os DFDs pediram (§181). */
export async function salvarItensDaSolucao(processoId: string, alternativaId: string, linhas: LinhaDaSolucao[]) {
  const corpo: components["schemas"]["SolutionItemsRequest"] = {
    items: linhas.map((linha) => ({
      description: linha.descricao.trim(),
      unit: linha.unidade.trim(),
      quantity: parseValorBR(linha.quantidade),
      catalogCode: linha.codigoCatalogo || undefined,
      calculation: linha.conta.trim() || undefined,
      replaces: linha.substitui,
    })),
  };
  return alternativaDaApi(await requisicaoProtegida<AlternativaDeMercadoApi>(
    rotaDosItens(processoId, alternativaId),
    { method: "PUT", body: JSON.stringify(corpo) },
  ));
}

/**
 * A proposta da IA do que se compra na alternativa. Não grava: o servidor público confere e salva.
 *
 * <p>Os avisos dizem o que a IA não leu, como os itens além do limite (§183). O servidor da API de antes não os manda.
 */
export async function proporItensDaSolucao(
  processoId: string,
  alternativaId: string,
): Promise<{ itens: ItemProposto[]; avisos: string[] }> {
  const resposta = await requisicaoProtegida<components["schemas"]["SolutionProposalResponse"]>(
    `${rotaDosItens(processoId, alternativaId)}/proposal`,
    { method: "POST" },
  );
  const itens = resposta.items.map((item) => ({
    descricao: item.description,
    unidade: item.unit,
    ...(item.quantity == null ? {} : { quantidade: item.quantity }),
    ...(item.calculation ? { conta: item.calculation } : {}),
    substitui: item.replaces,
    ...(item.note ? { falta: item.note } : {}),
    ...(item.premises.length > 0
      ? { origens: item.premises.map((premissa) => ({ numero: premissa.number, trecho: premissa.source })) }
      : {}),
  }));
  return { itens, avisos: resposta.warnings ?? [] };
}

export async function removerAlternativaDeMercado(processoId: string, alternativeId: string) {
  await requisicaoProtegida<unknown>(
    `/procurement-processes/${encodeURIComponent(processoId)}/market-alternatives/${encodeURIComponent(alternativeId)}`,
    { method: "DELETE" },
  );
}

/** Alternativa que a IA propôs e o servidor ainda não decidiu: fora do cadastro e do documento (ADR-177 do back-end). */
export type AlternativaProposta = Omit<AlternativaDeMercado, "selecionada" | "itens">;

export interface PropostasDeAlternativa {
  propostas: AlternativaProposta[];
  /** A que a IA recomenda, entre as propostas e as cadastradas. Não marca a solução escolhida. */
  recomendacao?: { nome: string; motivo: string };
}

type PropostasDeAlternativaApi = components["schemas"]["MarketAlternativeProposalsResponse"];

function propostasDaApi(value: PropostasDeAlternativaApi): PropostasDeAlternativa {
  return {
    propostas: value.proposals.map((proposta) => ({
      id: proposta.id,
      nome: proposta.name,
      descricao: proposta.description,
      vantagens: proposta.advantages ?? undefined,
      limitacoes: proposta.disadvantages ?? undefined,
      fonte: proposta.sourceReference ?? undefined,
    })),
    recomendacao: value.recommendation
      ? { nome: value.recommendation.name, motivo: value.recommendation.reason }
      : undefined,
  };
}

function rotaDasPropostas(processoId: string, resto = "") {
  return `/procurement-processes/${encodeURIComponent(processoId)}/market-alternative-proposals${resto}`;
}

export async function listarPropostasDeAlternativa(processoId: string) {
  return propostasDaApi(await requisicaoProtegida<PropostasDeAlternativaApi>(rotaDasPropostas(processoId)));
}

export async function proporAlternativas(processoId: string) {
  return propostasDaApi(
    await requisicaoProtegida<PropostasDeAlternativaApi>(rotaDasPropostas(processoId), { method: "POST" }),
  );
}

/** Leva a proposta ao cadastro, com o que o servidor ajustou. Nunca entra como a solução escolhida. */
export async function aceitarProposta(processoId: string, { id, ...dados }: AlternativaProposta) {
  return propostasDaApi(
    await requisicaoProtegida<PropostasDeAlternativaApi>(
      rotaDasPropostas(processoId, `/${encodeURIComponent(id)}/accept`),
      { method: "POST", body: corpoDaAlternativa({ ...dados, selecionada: false }) },
    ),
  );
}

export async function descartarProposta(processoId: string, id: string) {
  return propostasDaApi(
    await requisicaoProtegida<PropostasDeAlternativaApi>(
      rotaDasPropostas(processoId, `/${encodeURIComponent(id)}/discard`),
      { method: "POST" },
    ),
  );
}

/**
 * A conferência do valor contra o limite da dispensa (Art. 75, I e II).
 *
 * <p>Estados que não são o mesmo, e a tela precisa distingui-los: o valor
 * ultrapassa o limite, o fundamento ainda não foi declarado, o exercício não
 * tem limites cadastrados, e o limite é o do exercício anterior porque o ato do
 * exercício ainda não foi localizado (ADR-093). Fundi-los num "ok/não ok" faria
 * a pessoa procurar um problema de valor onde falta um cadastro.
 */
export interface ConferenciaDaDispensa {
  /** A modalidade do processo é a dispensa do Art. 75. */
  ehDispensa: boolean;
  /** Há limite a conferir: só nos incisos I e II, e só em dispensa. */
  aplicavel: boolean;
  fundamento?: FundamentoDaDispensa;
  /** O inciso citado literalmente, para o documento. */
  fundamentoLegal?: string;
  limite?: number;
  /** O limite vale em dobro para esta entidade (Art. 75, § 2º). */
  limiteDobrado: boolean;
  /** O decreto que fixou o limite — sem ele o documento não tem o que citar. */
  decretoDoLimite?: string;
  /** O exercício do limite usado; difere de {@link exercicio} quando é o anterior. */
  exercicioDoLimite?: number;
  /**
   * O limite é o último oficial de exercício anterior: o ato do exercício do
   * processo ainda não foi localizado, e a tela mostra a ressalva (ADR-093).
   */
  limiteDeExercicioAnterior: boolean;
  valorEstimado: number;
  /** O somatório do exercício pelo mesmo inciso (Art. 75, § 1º). */
  totalDoExercicio: number;
  /** O somatório estoura o limite — é o fracionamento. */
  totalDoExercicioUltrapassa: boolean;
  exercicio: number;
  ultrapassa: boolean;
  /** Dispensa que ainda não disse com que inciso. */
  fundamentoPendente: boolean;
  /** Exercício sem nenhum limite cadastrado, nem anterior: antes de 2024. */
  limitePendente: boolean;
}

interface ConferenciaApi {
  dispensation: boolean;
  applicable: boolean;
  ground?: FundamentoDaDispensa | null;
  legalBasis?: string | null;
  limitAmount?: number | null;
  doubledLimit: boolean;
  limitSource?: string | null;
  limitYear?: number | null;
  /** Ausente na API anterior à ADR-093: lido como falso. */
  limitFromEarlierYear?: boolean;
  estimatedValue: number;
  yearTotal: number;
  yearTotalExceeds: boolean;
  fiscalYear: number;
  exceeds: boolean;
  pendingGround: boolean;
  pendingLimit: boolean;
}

export async function conferenciaDaDispensa(
  processoId: string,
): Promise<ConferenciaDaDispensa> {
  const conferencia = await requisicaoProtegida<ConferenciaApi>(
    `/procurement-processes/${encodeURIComponent(processoId)}/dispensation-check`,
  );
  return {
    ehDispensa: conferencia.dispensation,
    aplicavel: conferencia.applicable,
    fundamento: conferencia.ground ?? undefined,
    fundamentoLegal: conferencia.legalBasis ?? undefined,
    limite: conferencia.limitAmount ?? undefined,
    limiteDobrado: conferencia.doubledLimit,
    decretoDoLimite: conferencia.limitSource ?? undefined,
    exercicioDoLimite: conferencia.limitYear ?? undefined,
    limiteDeExercicioAnterior: conferencia.limitFromEarlierYear === true,
    valorEstimado: Number(conferencia.estimatedValue),
    totalDoExercicio: Number(conferencia.yearTotal),
    totalDoExercicioUltrapassa: conferencia.yearTotalExceeds,
    exercicio: conferencia.fiscalYear,
    ultrapassa: conferencia.exceeds,
    fundamentoPendente: conferencia.pendingGround,
    limitePendente: conferencia.pendingLimit,
  };
}
