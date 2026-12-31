import "client-only";

import { baixarProtegido, requisicaoProtegida } from "@/lib/api/auth-client";
import { paraAvisoDoTexto } from "@/lib/api/avisos-client";
import type { components } from "@/lib/api/gerado/v1";
import type { ClausulaCondicional, SugestaoDaClausula, Veredito } from "@/lib/documentos/clausulas-condicionais";
import type { Elaboracao } from "@/lib/documentos/elaboracao";
import { painelDaSecao, painelDoAssunto } from "@/lib/documentos";
import { statusDoEstado, type BlocoDoDocumento } from "@/lib/dominio";
import type { MotivoRetificacao, Retificacao } from "@/lib/dominio"
import { origensParaApi } from "@/lib/api/reaproveitamento-client";
import type {
  CausaDoSemLugar,
  AvisoDeNorma,
  ComparacaoDaRetificacao,
  ConfirmacaoDaDivisao,
  DestinoDoBloco,
  ModeloDeEstrutura,
  MotivoSemLugar,
  OrigemUsada,
  PreviaDaIaNaDivisao,
  PropostaDeDivisao,
  RetificacaoExterna,
  SituacaoNaRetificacao,
  SugestoesDaIaNaDivisao,
  SecaoDocumento,
  StatusDocumento,
  TipoDocumento,
  DadoDoOrgao,
  VerificacaoDaSecao,
  VerificacaoDoDocumento,
  VersaoDocumento,
} from "@/lib/types";
import { tipoDoDado } from "@/lib/dominio/dado-mascarado";

/**
 * A elaboração de documento, servida pelo back-end.
 *
 * O mapeamento é anticorrupção de propósito: o contrato fala `sectionCode`,
 * `required` e `resolved`; a interface fala `id`, `obrigatoria` e `status`. Usar
 * o vocabulário do servidor nas telas espalharia inglês pela interface e
 * amarraria os componentes ao formato do contrato.
 */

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

interface SecaoApi {
  sectionCode: string;
  position: number;
  title: string;
  legalBasis?: string;
  hint?: string;
  required: boolean;
  origin: "CATALOG" | "AD_HOC";
  content: string;
  dispensationJustification?: string;
  resolved: boolean;
  /** Número impresso, quando o modelo o define (ADR-052). */
  number?: string | null;
  topics?: string[];
  modelText?: string | null;
  modelNotes?: string[];
  /** As cláusulas da minuta que não estão no texto (ADR-055). */
  modelDeviation?: { clauses: number; missing: string[] } | null;
  modelDeviationJustification?: string | null;
  /** A seção de que esta é subtópico (ADR-061); nula nas seções. */
  parentSectionCode?: string | null;
  /** As normas citadas que mudaram (ADR-100). */
  regulationNotices?: components["schemas"]["RegulationNoticeView"][];
  /** A pesquisa de preços mudou depois de a seção ser escrita (ADR-188). */
  pricesOutdated?: boolean;
  /** Os trechos sugeridos pela IA ainda não conferidos (ADR-174 do back-end). */
  aiSuggestions?: string[];
  /** O estado da seção do ETP (ADR-191 do back-end). */
  verification?: components["schemas"]["SectionVerificationView"] | null;
}

interface ModeloApi {
  code: string;
  version: string;
  title: string;
  description: string;
  publishedIn: string;
  sectionCount: number;
  current: boolean;
  /** "AGU" ou "Órgão" (ADR-056). */
  source?: string;
}

interface DocumentoApi {
  id: string;
  processId: string;
  documentType: string;
  currentVersion: number;
  finalized: boolean;
  changedSinceVersion: boolean;
  progress: number;
  canGenerate: boolean;
  sections: SecaoApi[];
  pendingRequiredSections: string[];
  silentGaps: string[];
  body: BlocoApi[];
  structureModel?: {
    code: string;
    version: string;
    title: string;
    publishedIn: string;
    source?: string;
    justification?: string | null;
  } | null;
  structureTitle?: string;
  availableModels?: ModeloApi[];
  modelChoiceRequired?: boolean;
  rectificationRequired?: boolean;
  otherModelTexts?: { sectionCode: string; title: string; content: string; targetSectionCode?: string | null }[];
  modelJustificationRequired?: boolean;
  modelJustification?: string | null;
  newerModel?: { code: string; version: string; title: string; publishedIn: string } | null;
  opening?: {
    title: string;
    introduction?: string | null;
    processNumber?: string | null;
    objectText?: string | null;
    objectSource: string;
  };
  /** Os tópicos que os contextos confirmados exigem (ADR-061). */
  contextTopics?: {
    code: string;
    title: string;
    legalBasis: string;
    hint: string;
    anchorSectionCode: string;
    contexts: string[];
    sectionCode?: string | null;
  }[];
  /** O que falta para concluir o ETP (ADR-191 do back-end). */
  verification?: components["schemas"]["VerificationView"] | null;
}

/**
 * Um tópico que os contextos da contratação confirmados exigem do documento
 * (ADR-061 do back-end): convenção coletiva, habilitação do condutor, etc.
 */
export interface TopicoExigido {
  codigo: string;
  titulo: string;
  fundamentoLegal: string;
  orientacao: string;
  /** A seção do catálogo sob a qual ele entra, como subtópico. */
  ancora: string;
  /** Os contextos confirmados que o exigem. */
  contextos: string[];
  /** A seção em que já foi incluído; ausente enquanto não foi. */
  secao?: string;
}

/**
 * O que a próxima versão imprime antes da primeira seção (ADR-059 do back-end).
 *
 * Introdução, processo e objeto só existem nos documentos do planejamento —
 * ETP, Mapa de Riscos, Cotação e TR. O Edital, o Aviso e a Minuta de Contrato
 * seguem as minutas da AGU, que já abrem com o preâmbulo e o objeto.
 */
export interface AberturaDoDocumento {
  /** O nome por extenso, em maiúsculas, como sai impresso. */
  titulo: string;
  introducao?: string;
  processo?: string;
  objeto?: string;
  /** O Objeto da Demanda está em branco na capa, e vale a descrição do processo. */
  objetoDaDescricao: boolean;
}

export interface DocumentoEmElaboracao {
  processoId: string;
  tipo: TipoDocumento;
  versao: number;
  concluido: boolean;
  /** Há alteração depois da versão gerada — o arquivo do processo já diverge. */
  alteradoDesdeAVersao: boolean;
  progresso: number;
  podeGerar: boolean;
  secoes: SecaoDocumento[];
  /** Títulos das seções indispensáveis ainda não resolvidas. */
  pendentes: string[];
  /** Dispensáveis em branco sem justificativa: somem do documento sem registro. */
  lacunas: string[];
  corpo: BlocoDoDocumento[];
  /** A estrutura vigente: a minuta da AGU, ou a Estrutura GeraDocs (ADR-052). */
  estrutura: { titulo: string; codigoDoModelo?: string };
  /** As minutas que se aplicam ao documento. */
  modelos: ModeloDeEstrutura[];
  /** Documento em branco com mais de uma minuta: a escolha vem antes da primeira seção. */
  escolhaDeModeloPendente: boolean;
  /** O modelo mudou desde a versão gerada: a próxima geração é retificação. */
  retificacaoExigida: boolean;
  /**
   * Texto guardado de seções fora da estrutura atual. `secaoAlvo` é a seção
   * atual do mesmo assunto, onde ele aparece; ausente quando nenhuma trata dele.
   */
  textosDeOutroModelo: TextoDeOutroModelo[];
  /**
   * A justificativa de não seguir a minuta da AGU (Art. 19, § 2º; ADR-055 do
   * back-end). `pedida` quando há minuta e o documento não a segue; `doModelo`
   * é a do modelo do órgão, escrita uma vez por quem o publicou (ADR-056).
   */
  justificativaDoModelo: { pedida: boolean; texto?: string; doModelo?: string };
  /** A versão mais nova da minuta que o documento segue, quando a AGU publicou outra. */
  versaoMaisNova?: { codigo: string; versao: string; titulo: string; publicadoEm: string };
  abertura?: AberturaDoDocumento;
  /** Os tópicos que os contextos confirmados exigem deste documento (ADR-061). */
  topicosDoContexto: TopicoExigido[];
  /** O que falta para concluir o ETP (decisão 200). Ausente nos outros documentos. */
  verificacao?: VerificacaoDoDocumento;
}

/** Texto de outro modelo, com a seção atual a que ele pertence. */
export interface TextoDeOutroModelo {
  secao: string;
  titulo: string;
  texto: string;
  secaoAlvo?: string;
}

/** O que a troca de modelo faria com o texto já escrito. */
export interface PreviaDaTroca {
  mantidas: string[];
  reunidas: string[];
  emBranco: string[];
  semLugar: string[];
  /** Seções que já tinham texto neste modelo e voltam com ele. */
  restauradas: string[];
}

function rota(processoId: string, tipo: TipoDocumento): string {
  return `/procurement-processes/${encodeURIComponent(processoId)}/documents/${tipos[tipo]}`;
}

/**
 * O status vem derivado do que foi respondido, e não guardado.
 *
 * O servidor decide o que está resolvido; a interface só traduz para o
 * vocabulário que as telas já usam.
 */
function status(secao: SecaoApi): StatusDocumento {
  // No ETP, seção escrita ainda não é seção aprovada (decisão 200).
  if (secao.verification) return statusDoEstado(secao.verification.state);
  return secao.resolved ? "Completo" : "Não iniciado";
}

const MUDANCAS = new Set(["ALTERED", "INCLUDED", "REVOKED"])

function mapearAviso(aviso: components["schemas"]["RegulationNoticeView"]): AvisoDeNorma {
  return {
    id: aviso.id,
    origem: aviso.source === "ORGANIZATION_REGULATION" ? "orgao" : "lei",
    norma: aviso.regulationLabel,
    ...(aviso.provision ? { dispositivo: aviso.provision } : {}),
    ...(aviso.change && MUDANCAS.has(aviso.change) ? { mudanca: aviso.change as AvisoDeNorma["mudanca"] } : {}),
    ...(aviso.before ? { antes: aviso.before } : {}),
    ...(aviso.after ? { depois: aviso.after } : {}),
    ...(aviso.amendedBy ? { alteradaPor: aviso.amendedBy } : {}),
    ...(aviso.validFrom ? { vigenteDesde: aviso.validFrom } : {}),
    ...(aviso.replacedBy ? { substituidaPor: aviso.replacedBy } : {}),
  };
}

/**
 * @param tipo necessário para achar o painel do editor: ele é declarado no
 *             catálogo da tela, não no contrato, e a junção é pelo código
 */
function mapearSecao(secao: SecaoApi, tipo: TipoDocumento, doContexto: Set<string>): SecaoDocumento {
  // Seção criada pelo servidor não tem painel: painel assiste inciso da lei,
  // e a lei não conhece a seção que ele inventou.
  const painel =
    secao.origin === "AD_HOC"
      ? undefined
      : (painelDaSecao(tipo, secao.sectionCode) ?? painelDoAssunto(tipo, secao.topics?.[0]));
  return {
    id: secao.sectionCode,
    titulo: secao.title,
    status: status(secao),
    obrigatoria: secao.required,
    origem: secao.origin === "AD_HOC" ? "servidor" : "catalogo",
    // O tópico de contexto é seção do servidor com fundamento do catálogo
    // curado (ADR-061): a tela o distingue da criada à mão.
    ...(doContexto.has(secao.sectionCode) ? { doContexto: true } : {}),
    ...(secao.parentSectionCode ? { secaoPai: secao.parentSectionCode } : {}),
    conteudo: secao.content,
    ...(secao.hint ? { hint: secao.hint } : {}),
    ...(secao.legalBasis ? { fundamentoLegal: secao.legalBasis } : {}),
    ...(secao.dispensationJustification
      ? { justificativaDispensa: secao.dispensationJustification }
      : {}),
    ...(painel ? { painel } : {}),
    ...(secao.number == null ? {} : { numero: secao.number }),
    ...(secao.topics?.length ? { assuntos: secao.topics } : {}),
    ...(secao.modelText ? { textoDaMinuta: secao.modelText } : {}),
    ...(secao.modelNotes?.length ? { notasDaMinuta: secao.modelNotes } : {}),
    ...(secao.modelDeviation
      ? { desvioDaMinuta: { clausulas: secao.modelDeviation.clauses, faltam: secao.modelDeviation.missing } }
      : {}),
    ...(secao.modelDeviationJustification ? { justificativaDoDesvio: secao.modelDeviationJustification } : {}),
    ...(secao.regulationNotices?.length ? { avisosDeNorma: secao.regulationNotices.map(mapearAviso) } : {}),
    ...(secao.pricesOutdated ? { precosDesatualizados: true as const } : {}),
    ...(secao.aiSuggestions?.length ? { sugestoesDaIa: secao.aiSuggestions } : {}),
    ...(secao.verification ? { verificacao: mapearVerificacao(secao.verification) } : {}),
  };
}

function mapearVerificacao(verificacao: components["schemas"]["SectionVerificationView"]): VerificacaoDaSecao {
  return {
    estado: verificacao.state,
    motivos: verificacao.issues.map((motivo) => ({
      ...(motivo.passage ? { trecho: motivo.passage } : {}),
      mensagem: motivo.message,
      ...(motivo.kind === "UNCONFIRMED_SUGGESTION" ? { sugestaoDaIa: true as const } : {}),
    })),
    reabertaPor: verificacao.reopenedBy,
    ...(verificacao.technicalReview ? { validacaoTecnica: verificacao.technicalReview } : {}),
    ...dadosQueFaltam(verificacao.missingData),
  };
}

/** A API anterior à ADR-192 não manda o campo. */
function dadosQueFaltam(
  itens: components["schemas"]["MissingDatum"][] | undefined,
): { dadosQueFaltam?: DadoDoOrgao[] } {
  if (!itens?.length) return {};
  return {
    dadosQueFaltam: itens.map((item) => ({
      dado: item.what,
      porQue: item.why,
      quemInforma: item.who,
      ondeAchar: item.where,
    })),
  };
}

function mapearAbertura(abertura: NonNullable<DocumentoApi["opening"]>): AberturaDoDocumento {
  return {
    titulo: abertura.title,
    ...(abertura.introduction ? { introducao: abertura.introduction } : {}),
    ...(abertura.processNumber ? { processo: abertura.processNumber } : {}),
    ...(abertura.objectText ? { objeto: abertura.objectText } : {}),
    // A descrição do processo costuma ser um título curto: a tela diz quando é
    // ela que vai ao papel, para ninguém descobrir só no arquivo.
    objetoDaDescricao: abertura.objectSource === "OBJECT_DESCRIPTION",
  };
}

/** O código do anexo dos comprovantes dos preços da Cotação (§173; ADR-158 do back-end). */
export const ANEXO_DOS_COMPROVANTES = "ANEXO_COMPROVANTES";

/**
 * Os anexos que o servidor da API monta na versão final da Cotação, na ordem do arquivo: as justificativas da
 * pesquisa (§199; ADR-188 do back-end), a pesquisa direta com fornecedores (§174; ADR-159 do back-end) e os
 * comprovantes. A revisão os mostra depois das seções.
 */
export const ANEXOS_DA_COTACAO: readonly string[] = [
  "ANEXO_JUSTIFICATIVAS",
  "ANEXO_PESQUISA_DIRETA",
  ANEXO_DOS_COMPROVANTES,
];

/**
 * Tudo o que o servidor da API põe depois da última seção: os anexos da Cotação e, no TR, no edital e no aviso
 * com orçamento sigiloso, o bloco do Art. 24 (§175; ADR-160 do back-end). A prévia mostra o que a versão leva.
 */
export const BLOCOS_DEPOIS_DAS_SECOES: readonly string[] = [...ANEXOS_DA_COTACAO, "ORCAMENTO_SIGILOSO"];

interface BlocoApi {
  sectionCode: string;
  title: string;
  text: string;
  dispensed: boolean;
  headingNumber?: string;
}

/**
 * O bloco do documento como a tela o mostra. O número só vai quando difere do código: vazio é o bloco sem
 * número, como o anexo dos comprovantes.
 */
function blocoDaApi(bloco: BlocoApi): BlocoDoDocumento {
  return {
    id: bloco.sectionCode,
    titulo: bloco.title,
    texto: bloco.text,
    dispensada: bloco.dispensed,
    ...(bloco.headingNumber === undefined || bloco.headingNumber === bloco.sectionCode
      ? {}
      : { numero: bloco.headingNumber }),
  };
}

function mapear(documento: DocumentoApi, tipo: TipoDocumento): DocumentoEmElaboracao {
  const topicos = documento.contextTopics ?? [];
  const doContexto = new Set(topicos.flatMap((topico) => (topico.sectionCode ? [topico.sectionCode] : [])));
  return {
    processoId: documento.processId,
    tipo,
    versao: documento.currentVersion,
    concluido: documento.finalized,
    // O rascunho já não é o que a última versão guardou. Editar depois de
    // concluir é permitido — retificar é ato previsto —, mas a divergência não
    // pode ser silenciosa: o arquivo anexado ao processo diz uma coisa e a tela
    // mostra outra (§80).
    alteradoDesdeAVersao: documento.changedSinceVersion,
    progresso: documento.progress,
    podeGerar: documento.canGenerate,
    // Ordenadas pela posição do catálogo: é a ordem em que o documento sai
    // impresso, e não a ordem em que o banco devolveu.
    secoes: [...documento.sections]
      .sort((a, b) => a.position - b.position)
      .map((secao) => mapearSecao(secao, tipo, doContexto)),
    pendentes: documento.pendingRequiredSections,
    lacunas: documento.silentGaps,
    corpo: documento.body.map(blocoDaApi),
    estrutura: {
      titulo: documento.structureTitle ?? "Estrutura GeraDocs (Lei 14.133/21)",
      ...(documento.structureModel ? { codigoDoModelo: documento.structureModel.code } : {}),
    },
    modelos: (documento.availableModels ?? []).map((modelo) => ({
      codigo: modelo.code,
      versao: modelo.version,
      titulo: modelo.title,
      descricao: modelo.description,
      publicadoEm: modelo.publishedIn,
      quantidadeDeSecoes: modelo.sectionCount,
      atual: modelo.current,
      doOrgao: modelo.source === "Órgão",
    })),
    escolhaDeModeloPendente: documento.modelChoiceRequired ?? false,
    retificacaoExigida: documento.rectificationRequired ?? false,
    textosDeOutroModelo: (documento.otherModelTexts ?? []).map((texto) => ({
      secao: texto.sectionCode,
      titulo: texto.title,
      texto: texto.content,
      ...(texto.targetSectionCode ? { secaoAlvo: texto.targetSectionCode } : {}),
    })),
    justificativaDoModelo: {
      pedida: documento.modelJustificationRequired ?? false,
      ...(documento.modelJustification ? { texto: documento.modelJustification } : {}),
      ...(documento.structureModel?.justification ? { doModelo: documento.structureModel.justification } : {}),
    },
    ...(documento.newerModel
      ? {
          versaoMaisNova: {
            codigo: documento.newerModel.code,
            versao: documento.newerModel.version,
            titulo: documento.newerModel.title,
            publicadoEm: documento.newerModel.publishedIn,
          },
        }
      : {}),
    ...(documento.opening ? { abertura: mapearAbertura(documento.opening) } : {}),
    ...(documento.verification
      ? {
          verificacao: {
            completo: documento.verification.complete,
            ...(documento.verification.objectIssue ? { objeto: documento.verification.objectIssue } : {}),
          },
        }
      : {}),
    topicosDoContexto: topicos.map((topico) => ({
      codigo: topico.code,
      titulo: topico.title,
      fundamentoLegal: topico.legalBasis,
      orientacao: topico.hint,
      ancora: topico.anchorSectionCode,
      contextos: topico.contexts,
      ...(topico.sectionCode ? { secao: topico.sectionCode } : {}),
    })),
  };
}

/** Abre o documento do processo, criando-o na primeira vez. */
export async function abrirDocumento(
  processoId: string,
  tipo: TipoDocumento,
): Promise<DocumentoEmElaboracao> {
  return mapear(await requisicaoProtegida<DocumentoApi>(rota(processoId, tipo)), tipo);
}

/**
 * @param justificativaDispensa por que a seção fica em branco (Art. 18, § 2º);
 *                              ignorada quando há conteúdo
 */
/** O que a troca de modelo faria com o texto já escrito, sem gravar (ADR-052). */
export async function previaDaTrocaDeModelo(
  processoId: string,
  tipo: TipoDocumento,
  codigo: string,
): Promise<PreviaDaTroca> {
  const previa = await requisicaoProtegida<{
    kept: string[];
    merged: string[];
    blank: string[];
    unplaced: string[];
    restored?: string[];
  }>(`${rota(processoId, tipo)}/structure-model/preview?code=${encodeURIComponent(codigo)}`);
  return {
    mantidas: previa.kept,
    reunidas: previa.merged,
    emBranco: previa.blank,
    semLugar: previa.unplaced,
    // Ausente no servidor anterior à correção: nenhuma seção conta como restaurada.
    restauradas: previa.restored ?? [],
  };
}

/** Escolhe ou troca a minuta que o documento segue (ADR-052). */
export async function trocarModeloDoDocumento(
  processoId: string,
  tipo: TipoDocumento,
  codigo: string,
): Promise<DocumentoEmElaboracao> {
  return mapear(
    await requisicaoProtegida<DocumentoApi>(`${rota(processoId, tipo)}/structure-model`, {
      method: "PUT",
      body: JSON.stringify({ code: codigo }),
    }),
    tipo,
  );
}

type PropostaApi = components["schemas"]["ExternalSegmentationResponse"];
type EscolhaApi = components["schemas"]["BlockChoice"];

const motivos: Record<NonNullable<PropostaApi["segments"][number]["reason"]>, MotivoSemLugar> = {
  PREAMBLE: "preambulo",
  NO_SECTION: "sem-secao",
  SECTION_TAKEN: "secao-ocupada",
  DIVERGENT: "divergente",
  AMBIGUOUS: "empate",
};

const tiposDoTrecho = { SECTION: "secao", STAMP: "carimbo", UNPLACED: "sem-lugar" } as const;

function rotaDaDivisao(processoId: string, tipo: TipoDocumento, revisao: number): string {
  return `${rota(processoId, tipo)}/external-versions/${revisao}/segmentation`;
}

function consultaDoModelo(codigoDoModelo?: string): string {
  return codigoDoModelo ? `?${new URLSearchParams({ modelCode: codigoDoModelo }).toString()}` : "";
}

/**
 * A proposta de divisão da revisão do documento feito fora (ADR-107 do
 * back-end). É POST, mas só lê: nada se grava até a confirmação.
 *
 * @param codigoDoModelo a minuta escolhida, quando o documento em branco tem mais de uma
 */
export async function proporDivisao(
  processoId: string,
  tipo: TipoDocumento,
  revisao: number,
  codigoDoModelo?: string,
): Promise<PropostaDeDivisao> {
  const r = await requisicaoProtegida<PropostaApi>(
    `${rotaDaDivisao(processoId, tipo, revisao)}${consultaDoModelo(codigoDoModelo)}`,
    { method: "POST" },
  );
  return paraProposta(r, tipo);
}

/** A proposta como a conferência a lê: a da versão 0 e a do retificado fora têm o mesmo formato. */
function paraProposta(r: PropostaApi, tipo: TipoDocumento): PropostaDeDivisao {
  return {
    tipo,
    revisao: r.revision,
    estrutura: r.structureTitle,
    ...(r.modelCode ? { codigoDoModelo: r.modelCode } : {}),
    texto: r.text,
    trechos: r.segments.map((s) => ({
      inicio: s.start,
      fim: s.end,
      bloco: s.block,
      tipo: tiposDoTrecho[s.kind],
      ...(s.heading ? { titulo: s.heading } : {}),
      ...(s.sectionCode ? { secao: s.sectionCode } : {}),
      ...(s.reason ? { motivo: motivos[s.reason] } : {}),
    })),
    secoes: r.documentSections.map((s) => ({
      codigo: s.code,
      titulo: s.title,
      ancora: s.anchor,
      escrita: s.written,
    })),
    avisos: r.warnings.map(paraAvisoDoTexto),
  };
}

function escolha(bloco: number, destino: DestinoDoBloco, inicio?: number): EscolhaApi {
  const parte = inicio === undefined ? {} : { start: inicio };
  switch (destino.tipo) {
    case "secao":
      return { block: bloco, ...parte, destination: "SECTION", sectionCode: destino.secao };
    case "nova":
      return { block: bloco, ...parte, destination: "NEW_SECTION", anchorSectionCode: destino.ancora };
    case "fora":
      return { block: bloco, ...parte, destination: "OUT" };
  }
}

/**
 * Confirma a divisão conferida (ADR-129 do back-end): o texto vai para o
 * rascunho e a divisão fica registrada. Devolve o documento como o editor o abre.
 */
export async function confirmarDivisao(
  processoId: string,
  tipo: TipoDocumento,
  revisao: number,
  confirmacao: ConfirmacaoDaDivisao,
): Promise<DocumentoEmElaboracao> {
  return mapear(
    await requisicaoProtegida<DocumentoApi>(rotaDaDivisao(processoId, tipo, revisao), {
      method: "PUT",
      body: JSON.stringify({
        ...(confirmacao.codigoDoModelo ? { modelCode: confirmacao.codigoDoModelo } : {}),
        replaceExisting: confirmacao.substituir,
        choices: confirmacao.destinos.map(({ bloco, inicio, destino }) => escolha(bloco, destino, inicio)),
      }),
    }),
    tipo,
  );
}

type PreviaDaIaApi = components["schemas"]["SegmentationAiPreviewResponse"];
type SugestoesDaIaApi = components["schemas"]["SegmentationAiSuggestionsResponse"];

const CAUSAS_DO_SEM_LUGAR: Record<SugestoesDaIaApi["unplaced"][number]["cause"], CausaDoSemLugar> = {
  START_NOT_FOUND: "comeco_nao_achado",
  UNKNOWN_SECTION: "secao_inexistente",
  NO_SUGGESTION: "sem_sugestao",
  HAS_CONTENT: "tem_conteudo",
  SUBJECT_CONFLICT: "assunto_de_outra",
  NOT_READ: "nao_lido",
};

/**
 * O que iria à IA na sugestão da divisão (ADR-110 do back-end): o texto que a
 * divisão sem IA deixou sem lugar, o tamanho e o que a máscara tira. Não chama a IA.
 */
export async function previaDaIaNaDivisao(
  processoId: string,
  tipo: TipoDocumento,
  revisao: number,
  codigoDoModelo?: string,
): Promise<PreviaDaIaNaDivisao> {
  const r = await requisicaoProtegida<PreviaDaIaApi>(
    `${rotaDaDivisao(processoId, tipo, revisao)}/ai/preview${consultaDoModelo(codigoDoModelo)}`,
    { method: "POST" },
  );
  return {
    revisao: r.revision,
    chamadas: r.calls,
    maxChamadas: r.maxCalls,
    tamanhoDaChamada: r.maxCallLength,
    blocos: r.blocks.map((b) => ({
      bloco: b.block,
      ...(b.heading ? { titulo: b.heading } : {}),
      inicio: b.start,
      fim: b.end,
      tamanho: b.length,
      dados: b.detections.map((d) => ({ tipo: tipoDoDado(d.kind), valor: d.value })),
    })),
    foraDoEnvio: r.leftOut,
  };
}

/**
 * Envia à IA o texto sem lugar, com a ciência do servidor, e devolve as
 * sugestões já conferidas (ADR-110 do back-end). Não grava a divisão.
 *
 * @param tirados os blocos que o servidor tirou do envio
 */
export async function sugerirDivisaoComIa(
  processoId: string,
  tipo: TipoDocumento,
  revisao: number,
  envio: { codigoDoModelo?: string; tirados: number[]; ciencia: boolean },
): Promise<SugestoesDaIaNaDivisao> {
  const r = await requisicaoProtegida<SugestoesDaIaApi>(`${rotaDaDivisao(processoId, tipo, revisao)}/ai/suggestions`, {
    method: "POST",
    body: JSON.stringify({
      ...(envio.codigoDoModelo ? { modelCode: envio.codigoDoModelo } : {}),
      excludedBlocks: envio.tirados,
      acknowledged: envio.ciencia,
    }),
  });
  return {
    revisao: r.revision,
    sugestoes: r.suggestions.map((s) => ({
      bloco: s.block,
      ...(s.start === undefined ? {} : { inicio: s.start }),
      // A seção vem só em SECTION; sem ela, a sugestão é deixar fora.
      destino: s.sectionCode ? { tipo: "secao", secao: s.sectionCode } : { tipo: "fora" },
      motivo: s.reason,
    })),
    enviados: r.sent,
    foraDoEnvio: r.leftOut,
    cortados: r.truncated,
    paraColocar: r.unplaced.map((u) => ({
      bloco: u.block,
      ...(u.start === undefined ? {} : { inicio: u.start }),
      causa: CAUSAS_DO_SEM_LUGAR[u.cause],
    })),
  };
}

/**
 * Grava, ou retira com texto em branco, a justificativa de o documento não
 * seguir a minuta da AGU (Art. 19, § 2º; ADR-055 do back-end).
 */
export async function justificarModelo(
  processoId: string,
  tipo: TipoDocumento,
  texto: string,
): Promise<DocumentoEmElaboracao> {
  return mapear(
    await requisicaoProtegida<DocumentoApi>(`${rota(processoId, tipo)}/model-justification`, {
      method: "PUT",
      body: JSON.stringify({ text: texto }),
    }),
    tipo,
  );
}

/** Grava, ou retira com texto em branco, a justificativa da alteração da minuta numa seção. */
export async function justificarDesvio(
  processoId: string,
  tipo: TipoDocumento,
  secaoId: string,
  texto: string,
): Promise<DocumentoEmElaboracao> {
  return mapear(
    await requisicaoProtegida<DocumentoApi>(
      `${rota(processoId, tipo)}/sections/${encodeURIComponent(secaoId)}/model-deviation`,
      { method: "PUT", body: JSON.stringify({ text: texto }) },
    ),
    tipo,
  );
}

/**
 * Mantém a seção como está diante do aviso de norma alterada: a decisão vai à
 * trilha e o aviso sai (ADR-100 do back-end).
 */
export async function manterDianteDoAviso(
  processoId: string,
  tipo: TipoDocumento,
  secaoId: string,
  avisoId: string,
): Promise<DocumentoEmElaboracao> {
  return mapear(
    await requisicaoProtegida<DocumentoApi>(
      `${rota(processoId, tipo)}/sections/${encodeURIComponent(secaoId)}/regulation-notices/${encodeURIComponent(avisoId)}/kept`,
      { method: "PUT" },
    ),
    tipo,
  );
}

export async function salvarSecao(
  processoId: string,
  tipo: TipoDocumento,
  secaoId: string,
  conteudo: string,
  justificativaDispensa?: string,
  /** A proposta de IA de onde o texto veio (ADR-066): salvar é aceitá-la. */
  propostaId?: string,
  /** De quais seções de outros documentos o texto foi trazido (§178). */
  origens: OrigemUsada[] = [],
  /** As sugestões da IA que o servidor marcou como conferidas (ADR 188). */
  sugestoesConferidas: string[] = [],
  /** A aprovação da seção do ETP, ou quem precisa validá-la (decisão 200). */
  revisao: { aprovar?: boolean; validacaoTecnica?: string; dadosResolvidos?: string[] } = {},
): Promise<DocumentoEmElaboracao> {
  return mapear(
    await requisicaoProtegida<DocumentoApi>(
      `${rota(processoId, tipo)}/sections/${encodeURIComponent(secaoId)}`,
      {
        method: "PUT",
        body: JSON.stringify({
          content: conteudo,
          dispensationJustification: justificativaDispensa,
          ...(propostaId ? { aiProposalId: propostaId } : {}),
          ...(origens.length > 0 ? { reuses: origensParaApi(origens) } : {}),
          ...(sugestoesConferidas.length > 0 ? { confirmedSuggestions: sugestoesConferidas } : {}),
          ...(revisao.aprovar ? { approve: true } : {}),
          ...(revisao.validacaoTecnica === undefined ? {} : { technicalReview: revisao.validacaoTecnica }),
          ...(revisao.dadosResolvidos?.length ? { resolvedData: revisao.dadosResolvidos } : {}),
        }),
      },
    ),
    tipo,
  );
}

/**
 * Pede à IA o texto da seção: a redação ou, em `revisao`, a revisão do que a
 * seção já tem (ADR-054 do back-end).
 *
 * O texto volta para o rascunho e não é gravado: quem decide se aquilo entra no
 * documento é quem assina. A redação com fontes e orientação é
 * `gerarRascunhoDaSecaoComFontes` — a tela redige sempre por ela (ADR-068).
 */
export async function gerarTextoDaSecao(
  processoId: string,
  tipo: TipoDocumento,
  secaoId: string,
  rascunho?: string,
  modo: "redacao" | "revisao" = "redacao",
): Promise<string> {
  const gerada = await requisicaoProtegida<{ text: string }>(
    `${rota(processoId, tipo)}/sections/${encodeURIComponent(secaoId)}/generate`,
    {
      method: "POST",
      // O que já está escrito vai junto — rascunho da plataforma ou texto do
      // servidor. Pedir ajuda não pode custar o que já foi feito. Na revisão,
      // é o texto a revisar.
      body: JSON.stringify(
        modo === "revisao" ? { draft: rascunho, mode: "REVIEW" } : { draft: rascunho?.trim() ? rascunho : null },
      ),
    },
  );
  return gerada.text;
}

/** O que se pede à IA na seção: escrever, acrescentar o que falta ou melhorar o que está escrito. */
export type ModoDaRedacao = "redigir" | "completar" | "melhorar";

/** Rascunho transitório da necessidade do ETP; não grava a seção. */
export interface RascunhoEtpComFontes {
  /** A proposta registrada no servidor (ADR-066): vai de volta ao salvar ou ao rejeitar. */
  proposalId?: string;
  content: string;
  missingFacts: string[];
  warnings: string[];
  evidence: { source: string; fact: string }[];
  /** O que a curadoria da orientação do servidor avisou (ADR-057), à parte dos avisos da seção. */
  guidanceWarnings: string[];
  /** Os apontamentos que a revisão atendeu (ADR-114 do back-end); ausente no rascunho comum. */
  apontamentoIds?: string[];
  /** Os trechos do texto que a IA propôs sem base no processo, já sem o rótulo "Sugestão:" (ADR 188). */
  sugestoes?: string[];
  /** As seções que a IA leu para escrever, deste documento e dos outros (ADR-190 do back-end). */
  secoesLidas?: SecaoLida[];
  /** O que só o órgão sabe e a IA pediu, fora do texto (decisão 202). */
  dadosQueFaltam?: DadoDoOrgao[];
}

export interface SecaoLida {
  tipo: TipoDocumento;
  secaoId: string;
  titulo: string;
  /** Algum trecho ficou de fora da leitura. */
  parcial: boolean;
}

type RespostaDoRascunho = {
  documentType?: string;
  sectionCode?: string;
  content: string;
  missingFacts?: string[];
  warnings?: string[];
  evidence?: { source: string; fact: string }[];
  proposalId?: string;
  guidanceWarnings?: string[];
  findingIds?: string[];
  suggestions?: string[];
  sectionsRead?: components["schemas"]["SectionRead"][];
  missingData?: components["schemas"]["MissingDatum"][];
};

const documentoDaApi = new Map((Object.keys(tipos) as TipoDocumento[]).map((tipo) => [tipos[tipo], tipo]));

function paraRascunho(resposta: RespostaDoRascunho): RascunhoEtpComFontes {
  return {
    proposalId: resposta.proposalId,
    content: resposta.content,
    missingFacts: resposta.missingFacts ?? [],
    warnings: resposta.warnings ?? [],
    evidence: resposta.evidence ?? [],
    guidanceWarnings: resposta.guidanceWarnings ?? [],
    ...(resposta.findingIds?.length ? { apontamentoIds: resposta.findingIds } : {}),
    ...(resposta.suggestions?.length ? { sugestoes: resposta.suggestions } : {}),
    ...(resposta.sectionsRead?.length
      ? {
          secoesLidas: resposta.sectionsRead.flatMap((lida) => {
            const tipo = documentoDaApi.get(lida.document);
            return tipo ? [{ tipo, secaoId: lida.sectionCode, titulo: lida.title, parcial: lida.partial }] : [];
          }),
        }
      : {}),
    ...dadosQueFaltam(resposta.missingData),
  };
}

/**
 * A redação de qualquer seção, com lacunas, evidências e avisos. Mantém
 * documento e seção definidos pela rota, não pelo modelo.
 *
 * A orientação do servidor vai só neste pedido — não é gravada nem vai a outra
 * seção. O servidor faz a curadoria: recusa com o motivo o que é problemático e
 * devolve em `guidanceWarnings` o que é sensível e seguiu.
 */
export async function gerarRascunhoDaSecaoComFontes(
  processoId: string,
  tipo: TipoDocumento,
  secaoId: string,
  rascunho: string,
  orientacao?: string,
  /**
   * `completar` mantém o texto que a seção tem e só acrescenta o que falta, com o acréscimo sem base no processo
   * como sugestão a conferir (ADR 188; modo COMPLETE, ADR-174 do back-end). `melhorar` corrige e melhora a redação sem
   * tirar o que está escrito (modo REVIEW, ADR-054 do back-end).
   */
  modo: ModoDaRedacao = "redigir",
): Promise<RascunhoEtpComFontes> {
  const resposta = await requisicaoProtegida<RespostaDoRascunho>(
    `${rota(processoId, tipo)}/sections/${encodeURIComponent(secaoId)}/ai-draft-with-sources`,
    {
      method: "POST",
      body: JSON.stringify({
        draft: rascunho.trim() ? rascunho : null,
        ...(modo === "redigir" ? {} : { mode: modo === "completar" ? "COMPLETE" : "REVIEW" }),
        ...(orientacao?.trim() ? { guidance: orientacao } : {}),
      }),
    },
  );
  return rascunhoValido(resposta, tipo, secaoId);
}

function rascunhoValido(resposta: RespostaDoRascunho, tipo: TipoDocumento, secaoId: string): RascunhoEtpComFontes {
  if (resposta.documentType !== tipos[tipo] || resposta.sectionCode !== secaoId || !resposta.content?.trim()) {
    throw new Error("A IA não retornou um rascunho válido para esta seção.");
  }
  return paraRascunho(resposta);
}

/**
 * A revisão do texto que a seção já tem, com o que faltou à IA, os avisos, o que ela consultou e a proposta registrada
 * (§199). Nada é gravado na seção.
 */
export async function revisarSecaoComFontes(
  processoId: string,
  tipo: TipoDocumento,
  secaoId: string,
  texto: string,
  apontamentoIds?: string[],
): Promise<RascunhoEtpComFontes> {
  const resposta = await requisicaoProtegida<RespostaDoRascunho>(
    `${rota(processoId, tipo)}/sections/${encodeURIComponent(secaoId)}/ai-draft-with-sources`,
    {
      method: "POST",
      body: JSON.stringify({ draft: texto, mode: "REVIEW", ...(apontamentoIds ? { findingIds: apontamentoIds } : {}) }),
    },
  );
  return rascunhoValido(resposta, tipo, secaoId);
}

/**
 * Atender apontamentos com IA (ADR-114 do back-end): a IA revisa o texto da seção para atender os itens marcados,
 * que vão no lugar da orientação. A proposta volta ligada aos itens; nada é gravado na seção.
 */
export function atenderApontamentosComIa(
  processoId: string,
  tipo: TipoDocumento,
  secaoId: string,
  texto: string,
  apontamentoIds: string[],
): Promise<RascunhoEtpComFontes> {
  return revisarSecaoComFontes(processoId, tipo, secaoId, texto, apontamentoIds);
}

type ClausulaCondicionalApi = components["schemas"]["ConditionalClauseView"];
type SugestaoApi = components["schemas"]["ClauseSuggestionView"];

/** O veredito do contrato no vocabulário da interface: o mapeamento é à mão de propósito (camada anticorrupção). */
const vereditos: Record<SugestaoApi["verdict"], Veredito> = {
  LIKELY_NOT_APPLICABLE: "provavelmente-nao-se-aplica",
  LIKELY_APPLICABLE: "provavelmente-se-aplica",
  UNDETERMINED: "indeterminada",
};

function corpoDoTexto(texto: string): string {
  return JSON.stringify({ content: texto });
}

function rotaDasClausulas(processoId: string, tipo: TipoDocumento, secaoId: string): string {
  return `${rota(processoId, tipo)}/sections/${encodeURIComponent(secaoId)}/conditional-clauses`;
}

/**
 * As cláusulas "(Se for o caso)" do texto que o editor mostra (ADR 117; ADR-078 do back-end).
 *
 * A análise é sobre o texto da tela, e não sobre o gravado: o servidor pode ter editado sem salvar. Não grava nada.
 */
export async function analisarClausulasCondicionais(
  processoId: string,
  tipo: TipoDocumento,
  secaoId: string,
  texto: string,
): Promise<ClausulaCondicional[]> {
  const resposta = await requisicaoProtegida<components["schemas"]["ConditionalClausesResponse"]>(
    `${rotaDasClausulas(processoId, tipo, secaoId)}/analysis`,
    { method: "POST", body: corpoDoTexto(texto) },
  );
  return resposta.clauses.map((c: ClausulaCondicionalApi) => ({
    id: c.id,
    numero: c.number,
    previa: c.preview,
    linhaInicial: c.firstLine,
    linhaFinal: c.lastLine,
    paiId: c.parentId,
    alternativa: c.alternative,
    ...(c.group ? { grupo: c.group } : {}),
  }));
}

/**
 * Pede à IA que sugira quais cláusulas provavelmente não se aplicam ao processo.
 *
 * Só sugere: não grava nem tira nada. Na dúvida a IA devolve "indeterminada", e uma cláusula sem sugestão não é
 * cláusula que se aplica.
 */
export async function sugerirClausulasCondicionais(
  processoId: string,
  tipo: TipoDocumento,
  secaoId: string,
  texto: string,
): Promise<SugestaoDaClausula[]> {
  const resposta = await requisicaoProtegida<components["schemas"]["ClauseSuggestionsResponse"]>(
    `${rotaDasClausulas(processoId, tipo, secaoId)}/suggestions`,
    { method: "POST", body: corpoDoTexto(texto) },
  );
  return resposta.suggestions.map((s: SugestaoApi) => ({
    clausulaId: s.clauseId,
    veredito: vereditos[s.verdict] ?? "indeterminada",
    motivo: s.reason,
    ...(s.evidence ? { prova: s.evidence } : {}),
    ...(s.byRule ? { porRegra: true } : {}),
  }));
}

/**
 * O texto sem as cláusulas escolhidas. Não grava: devolve o resultado para quem escolheu conferir e salvar.
 *
 * Se o texto mudou depois da análise o servidor recusa, e a tela analisa de novo.
 */
export async function tirarClausulasCondicionais(
  processoId: string,
  tipo: TipoDocumento,
  secaoId: string,
  texto: string,
  clausulaIds: string[],
): Promise<string> {
  const resposta = await requisicaoProtegida<components["schemas"]["RemoveConditionalClausesResponse"]>(
    `${rotaDasClausulas(processoId, tipo, secaoId)}/removal`,
    { method: "POST", body: JSON.stringify({ content: texto, clauseIds: clausulaIds }) },
  );
  return resposta.content;
}

/** Natureza da retificação, no vocabulário do contrato. */
const naturezas: Record<MotivoRetificacao, string> = {
  erro_material: "MATERIAL_ERROR",
  alteracao_substancial: "SUBSTANTIAL_CHANGE",
};

/** Quem elaborou e o ato normativo, nos campos do contrato; o padrão do servidor não vai. */
function corpoDaElaboracao(elaboracao?: Elaboracao) {
  const ato = elaboracao?.ato;
  const responsavel = elaboracao?.responsavel;
  return {
    ...(responsavel && "servidorId" in responsavel ? { preparedByUserId: responsavel.servidorId } : {}),
    ...(responsavel && "nome" in responsavel
      ? { preparedByName: responsavel.nome, preparedByCpf: responsavel.cpf }
      : {}),
    ...(ato && "normaId" in ato ? { legalActRegulationId: ato.normaId } : {}),
    ...(ato && "citacao" in ato ? { legalActCitation: ato.citacao } : {}),
  };
}

/**
 * Conclui o documento, se as indispensáveis estiverem resolvidas.
 *
 * @param retificacao presente quando a conclusão é uma retificação declarada;
 *                    ausente, é regeração — e a diferença vai para o histórico
 */
export async function concluirDocumento(
  processoId: string,
  tipo: TipoDocumento,
  retificacao?: Retificacao,
  /** Quem elaborou e o ato normativo (ADR-044); ausentes, vale o padrão do servidor. */
  elaboracao?: Elaboracao,
  /** A v1 incorpora a versão 0 feita fora, com o mesmo texto (ADR-109). */
  incorporacao = false,
): Promise<DocumentoEmElaboracao> {
  return mapear(
    await requisicaoProtegida<DocumentoApi>(`${rota(processoId, tipo)}/finalize`, {
      method: "POST",
      body: JSON.stringify({
        ...(retificacao
          ? {
              rectificationKind: naturezas[retificacao.motivo],
              rectificationDetail: retificacao.detalhe,
            }
          : {}),
        ...corpoDaElaboracao(elaboracao),
        ...(incorporacao ? { incorporation: true } : {}),
      }),
    }),
    tipo,
  );
}

interface VersaoApi {
  version: number;
  note: string;
  generatedAt: string;
  contentHash: string;
  preparedBy?: { name: string; cpf: string } | null;
  legalActCitation?: string | null;
  body: BlocoApi[];
}

/** Uma versão gerada, com o texto como ele saiu. */
export interface VersaoComTexto {
  versao: number;
  nota: string;
  geradoEm: string;
  /** SHA-256 do snapshot: prova que o texto guardado é o texto que saiu. */
  hash: string;
  corpo: BlocoDoDocumento[];
  /** Quem elaborou, com o CPF mascarado; nulo nas versões anteriores à ADR-044. */
  responsavel: { nome: string; cpf: string } | null;
  /** A portaria (ETP) ou o decreto (Edital) citado na versão. */
  atoNormativo: string | null;
}

function mapearVersao(versao: VersaoApi): VersaoComTexto {
  return {
    versao: versao.version,
    nota: versao.note,
    geradoEm: versao.generatedAt,
    hash: versao.contentHash,
    responsavel: versao.preparedBy ? { nome: versao.preparedBy.name, cpf: versao.preparedBy.cpf } : null,
    atoNormativo: versao.legalActCitation ?? null,
    corpo: versao.body.map(blocoDaApi),
  };
}

/**
 * As versões com o texto de cada uma, da mais recente para a mais antiga.
 *
 * É o que permite responder "o que mudou entre a v1 e a v2" — a pergunta que a
 * errata responde, e que versionar só o metadado do arquivo deixava sem
 * resposta.
 */
export async function versoesComTexto(
  processoId: string,
  tipo: TipoDocumento,
): Promise<VersaoComTexto[]> {
  const versoes = await requisicaoProtegida<VersaoApi[]>(`${rota(processoId, tipo)}/versions`);
  return versoes.map(mapearVersao);
}

/**
 * O histórico de versões do documento, da mais recente para a mais antiga.
 *
 * Vem do servidor desde o Bloco 9: guardá-lo na memória do navegador o perderia
 * justamente para quem abre o processo depois — e é exigência de controle poder
 * mostrar o que mudou e quando.
 */
export async function historicoDeVersoes(
  processoId: string,
  tipo: TipoDocumento,
): Promise<VersaoDocumento[]> {
  const versoes = await requisicaoProtegida<VersaoApi[]>(`${rota(processoId, tipo)}/versions`);
  return versoes.map((versao) => ({
    versao: versao.version,
    geradoEm: versao.generatedAt,
    // O tamanho do arquivo só existe quando o arquivo existir (Bloco 11).
    tamanho: "",
    nota: versao.note,
  }));
}

/** O texto congelado da versão vigente. Vazio antes da primeira geração. */
export async function corpoDaVersaoVigente(
  processoId: string,
  tipo: TipoDocumento,
): Promise<BlocoDoDocumento[]> {
  const versoes = await requisicaoProtegida<VersaoApi[]>(`${rota(processoId, tipo)}/versions`);
  const vigente = versoes[0];
  if (!vigente) return [];
  return vigente.body.map(blocoDaApi);
}

/** O que aconteceu com uma seção entre duas versões. */
export type MudancaDaSecao = "ADDED" | "REMOVED" | "CHANGED" | "UNCHANGED";

interface ComparacaoApi {
  from: number;
  to: number;
  sections: {
    sectionCode: string;
    title: string;
    change: MudancaDaSecao;
    previousText?: string;
    currentText?: string;
  }[];
  errata: {
    sectionCode: string;
    title: string;
    ondeSeLe?: string;
    leiaSe?: string;
    originalPage?: number | null;
  }[];
  originalRevision?: number | null;
  originalPieceNumber?: string | null;
}

export interface ComparacaoDeVersoes {
  de: number;
  para: number;
  secoes: {
    id: string;
    titulo: string;
    mudanca: MudancaDaSecao;
    textoAnterior?: string;
    textoAtual?: string;
  }[];
  /** Só o que mudou, no formato "onde se lê / leia-se". */
  errata: { id: string; titulo: string; ondeSeLe?: string; leiaSe?: string; paginaDoOriginal?: number }[];
  /** Presente quando a comparação parte da versão 0 feita fora (ADR-109). */
  original?: { revisao: number; peca?: string };
}

/**
 * O que a v1 pode ser diante da versão 0 feita fora (ADR-109 do back-end).
 * Sem versão 0, `revisao` é ausente e nada é exigido.
 */
export interface SituacaoDaVersaoZero {
  revisao?: number;
  peca?: string;
  /** A v1 precisa dizer se é incorporação ou retificação. */
  escolhaExigida: boolean;
  /** Por que a v1 não pode ser incorporação; ausente quando pode. */
  incorporacaoBloqueada?: string;
  /** Os títulos das seções em que a v1 não tem o mesmo texto da versão 0. */
  diferencas: string[];
  /** A errata pode partir da versão 0. */
  errataDisponivel: boolean;
  /** A versão 0 é PDF conferido, com a página de cada seção. */
  paginasDisponiveis: boolean;
}

interface SituacaoDaVersaoZeroApi {
  revision?: number | null;
  pieceNumber?: string | null;
  choiceRequired: boolean;
  incorporationBlockedReason?: string | null;
  differences: string[];
  errataAvailable: boolean;
  pagesAvailable: boolean;
}

/** A situação da versão 0 do documento; só lê, sem criar o documento. */
export async function situacaoDaVersaoZero(processoId: string, tipo: TipoDocumento): Promise<SituacaoDaVersaoZero> {
  const situacao = await requisicaoProtegida<SituacaoDaVersaoZeroApi>(`${rota(processoId, tipo)}/version-zero`);
  return {
    ...(situacao.revision != null ? { revisao: situacao.revision } : {}),
    ...(situacao.pieceNumber ? { peca: situacao.pieceNumber } : {}),
    escolhaExigida: situacao.choiceRequired,
    ...(situacao.incorporationBlockedReason ? { incorporacaoBloqueada: situacao.incorporationBlockedReason } : {}),
    diferencas: situacao.differences,
    errataDisponivel: situacao.errataAvailable,
    paginasDisponiveis: situacao.pagesAvailable,
  };
}

/**
 * Compara duas versões geradas e traz a errata.
 *
 * A errata vem junto do diff, e não em chamada própria, porque ela é derivada
 * dele: separá-las faria a tela pedir a mesma comparação duas vezes para montar
 * uma página só.
 */
export async function compararVersoes(
  processoId: string,
  tipo: TipoDocumento,
  de: number,
  para: number,
): Promise<ComparacaoDeVersoes> {
  const comparacao = await requisicaoProtegida<ComparacaoApi>(
    `${rota(processoId, tipo)}/versions/comparison?from=${de}&to=${para}`,
  );
  return {
    de: comparacao.from,
    para: comparacao.to,
    secoes: comparacao.sections.map((secao) => ({
      id: secao.sectionCode,
      titulo: secao.title,
      mudanca: secao.change,
      textoAnterior: secao.previousText,
      textoAtual: secao.currentText,
    })),
    errata: comparacao.errata.map((entrada) => ({
      id: entrada.sectionCode,
      titulo: entrada.title,
      ondeSeLe: entrada.ondeSeLe,
      leiaSe: entrada.leiaSe,
      ...(entrada.originalPage != null ? { paginaDoOriginal: entrada.originalPage } : {}),
    })),
    ...(comparacao.originalRevision != null
      ? {
          original: {
            revisao: comparacao.originalRevision,
            ...(comparacao.originalPieceNumber ? { peca: comparacao.originalPieceNumber } : {}),
          },
        }
      : {}),
  };
}

/**
 * Acrescenta uma seção criada pelo servidor, ancorada em uma do catálogo.
 *
 * @param subtopico `true` para subtópico (5.1); `false` para seção nova logo
 *                  após a âncora
 */
export async function acrescentarSecao(
  processoId: string,
  tipo: TipoDocumento,
  titulo: string,
  ancora: string,
  subtopico: boolean,
): Promise<DocumentoEmElaboracao> {
  return mapear(
    await requisicaoProtegida<DocumentoApi>(`${rota(processoId, tipo)}/sections`, {
      method: "POST",
      body: JSON.stringify({ title: titulo, anchorSectionCode: ancora, nested: subtopico }),
    }),
    tipo,
  );
}

/**
 * Restaura o tópico exigido por um contexto declarado que o servidor tirou do
 * documento (ADR-061), como subtópico da âncora, com o fundamento e a
 * orientação do catálogo.
 */
export async function incluirTopicoDoContexto(
  processoId: string,
  tipo: TipoDocumento,
  codigo: string,
): Promise<DocumentoEmElaboracao> {
  return mapear(
    await requisicaoProtegida<DocumentoApi>(
      `${rota(processoId, tipo)}/context-topics/${encodeURIComponent(codigo)}`,
      { method: "POST" },
    ),
    tipo,
  );
}

/** Exclui uma seção criada pelo servidor. As do catálogo têm a dispensa. */
export async function excluirSecao(
  processoId: string,
  tipo: TipoDocumento,
  secaoId: string,
): Promise<DocumentoEmElaboracao> {
  return mapear(
    await requisicaoProtegida<DocumentoApi>(
      `${rota(processoId, tipo)}/sections/${encodeURIComponent(secaoId)}`,
      { method: "DELETE" },
    ),
    tipo,
  );
}

/** Troca o título de uma seção acrescentada; o código e o texto ficam. */
export async function renomearSecao(
  processoId: string,
  tipo: TipoDocumento,
  secaoId: string,
  titulo: string,
): Promise<DocumentoEmElaboracao> {
  return mapear(
    await requisicaoProtegida<DocumentoApi>(
      `${rota(processoId, tipo)}/sections/${encodeURIComponent(secaoId)}/title`,
      { method: "PUT", body: JSON.stringify({ title: titulo }) },
    ),
    tipo,
  );
}

/** Reordena as seções criadas pelo servidor. As do catálogo seguem a lei. */
export async function reordenarSecoes(
  processoId: string,
  tipo: TipoDocumento,
  secoesNaOrdem: string[],
): Promise<DocumentoEmElaboracao> {
  return mapear(
    await requisicaoProtegida<DocumentoApi>(`${rota(processoId, tipo)}/sections-order`, {
      method: "PUT",
      body: JSON.stringify({ sectionCodesInOrder: secoesNaOrdem }),
    }),
    tipo,
  );
}

/**
 * A proposta de IA que ainda espera o servidor nesta seção (ADR-066), ou nada.
 *
 * É o que permite reabrir a seção e encontrar o rascunho que já foi pedido,
 * em vez de perdê-lo — e de pagar outra chamada para refazê-lo.
 */
export async function lerPropostaPendenteDaSecao(
  processoId: string,
  tipo: TipoDocumento,
  secaoId: string,
): Promise<RascunhoEtpComFontes | null> {
  const resposta = await requisicaoProtegida<RespostaDoRascunho | undefined>(
    `${rota(processoId, tipo)}/sections/${encodeURIComponent(secaoId)}/ai-proposal`,
  );
  if (!resposta?.content?.trim()) return null;
  return paraRascunho(resposta);
}

/** O servidor descartou a proposta; o motivo é opcional. Proposta já decidida não é erro. */
export async function rejeitarPropostaDeIa(
  processoId: string,
  tipo: TipoDocumento,
  secaoId: string,
  propostaId: string,
  motivo?: string,
): Promise<void> {
  await requisicaoProtegida<void>(
    `${rota(processoId, tipo)}/sections/${encodeURIComponent(secaoId)}/ai-proposals/${encodeURIComponent(propostaId)}/reject`,
    { method: "POST", body: JSON.stringify(motivo?.trim() ? { reason: motivo.trim() } : {}) },
  );
}

type RetificacaoExternaApi = components["schemas"]["ExternalRectificationResponse"];
type ComparacaoDoRetificadoApi = components["schemas"]["ExternalRectificationComparisonResponse"];

const situacoes: Record<ComparacaoDoRetificadoApi["sections"][number]["status"], SituacaoNaRetificacao> = {
  UNCHANGED: "igual",
  CHANGED_BY_FILE: "mudada-pelo-arquivo",
  NEW_SECTION: "nova",
  DRAFT_CHANGE: "do-rascunho",
};

function paraRetificacao(r: RetificacaoExternaApi, tipo: TipoDocumento): RetificacaoExterna {
  return {
    tipo,
    revisao: r.revision,
    nomeDoArquivo: r.fileName,
    // O servidor só aceita os dois; o tipo é o que o conteúdo provou ser.
    formato: r.mediaType === "application/pdf" ? "PDF" : "DOCX",
    tamanho: r.byteSize,
    sha256: r.sha256,
    temTexto: r.textAvailable,
    sobreAVersao: r.basedOnVersion,
    enviadoPor: r.attachedBy,
    enviadoEm: r.attachedAt,
    // O servidor manda `null` na revisão ainda não aplicada.
    ...(typeof r.appliedVersion === "number" ? { virouAVersao: r.appliedVersion } : {}),
    ...(r.appliedBy ? { confirmadoPor: r.appliedBy } : {}),
    ...(r.appliedAt ? { confirmadoEm: r.appliedAt } : {}),
  };
}

function rotaDoRetificado(processoId: string, tipo: TipoDocumento): string {
  return `${rota(processoId, tipo)}/external-rectifications`;
}

/** Os arquivos retificados fora do documento (ADR-117 do back-end), da revisão mais nova para a mais antiga. */
export async function listarRetificacoesExternas(
  processoId: string,
  tipo: TipoDocumento,
): Promise<RetificacaoExterna[]> {
  const itens = await requisicaoProtegida<RetificacaoExternaApi[]>(rotaDoRetificado(processoId, tipo));
  return itens.map((item) => paraRetificacao(item, tipo)).sort((a, b) => b.revisao - a.revisao);
}

/** Guarda o arquivo retificado fora como chegou, sobre a versão vigente. Nada muda no documento. */
export async function enviarRetificacaoExterna(
  processoId: string,
  tipo: TipoDocumento,
  arquivo: File,
): Promise<RetificacaoExterna> {
  const corpo = new FormData();
  corpo.append("file", arquivo);
  return paraRetificacao(
    await requisicaoProtegida<RetificacaoExternaApi>(rotaDoRetificado(processoId, tipo), {
      method: "POST",
      body: corpo,
    }),
    tipo,
  );
}

/** Os bytes do arquivo retificado, como foi recebido. */
export function baixarRetificacaoExterna(processoId: string, tipo: TipoDocumento, revisao: number) {
  return baixarProtegido(`${rotaDoRetificado(processoId, tipo)}/${revisao}/file`);
}

/** A divisão do arquivo nas seções do documento vigente. É POST, mas só lê. */
export async function proporDivisaoDaRetificacao(
  processoId: string,
  tipo: TipoDocumento,
  revisao: number,
): Promise<PropostaDeDivisao> {
  return paraProposta(
    await requisicaoProtegida<PropostaApi>(`${rotaDoRetificado(processoId, tipo)}/${revisao}/segmentation`, {
      method: "POST",
    }),
    tipo,
  );
}

type DestinosDaDivisao = ConfirmacaoDaDivisao["destinos"];

function escolhas(destinos: DestinosDaDivisao): EscolhaApi[] {
  return destinos.map(({ bloco, inicio, destino }) => escolha(bloco, destino, inicio));
}

/**
 * A versão nova comparada com a vigente, seção a seção, com os destinos
 * conferidos. O servidor aplica e desfaz: nada se grava.
 */
export async function compararRetificacao(
  processoId: string,
  tipo: TipoDocumento,
  revisao: number,
  destinos: DestinosDaDivisao,
): Promise<ComparacaoDaRetificacao> {
  const r = await requisicaoProtegida<ComparacaoDoRetificadoApi>(`${rotaDoRetificado(processoId, tipo)}/${revisao}/comparison`, {
    method: "POST",
    body: JSON.stringify({ choices: escolhas(destinos) }),
  });
  return {
    versaoVigente: r.basedOnVersion,
    versaoNova: r.nextVersion,
    arquivoMudaAlgo: r.fileChangesSomething,
    secoes: r.sections.map((secao) => ({
      codigo: secao.sectionCode,
      titulo: secao.title,
      situacao: situacoes[secao.status],
      // O servidor manda `null` no lado em que a seção não existe.
      ...(typeof secao.versionText === "string" ? { textoDaVersao: secao.versionText } : {}),
      ...(typeof secao.newText === "string" ? { textoNovo: secao.newText } : {}),
    })),
    alteracoesDoRascunho: r.draftChanges.map((secao) => ({
      codigo: secao.sectionCode,
      titulo: secao.title,
      substituidaPeloArquivo: secao.replacedByFile,
    })),
  };
}

/** O que a confirmação do retificado fora leva. */
export interface ConfirmacaoDaRetificacao {
  destinos: DestinosDaDivisao;
  retificacao: Retificacao;
  elaboracao?: Elaboracao;
  /** Aceita como ficam as seções com alteração do rascunho que nunca virou versão. */
  aceitarRascunho: boolean;
}

/**
 * Grava a versão seguinte como retificação, com a nota que cita o arquivo
 * (ADR-117 do back-end). Devolve o documento como o editor o abre.
 */
export async function confirmarRetificacao(
  processoId: string,
  tipo: TipoDocumento,
  revisao: number,
  confirmacao: ConfirmacaoDaRetificacao,
): Promise<DocumentoEmElaboracao> {
  return mapear(
    await requisicaoProtegida<DocumentoApi>(`${rotaDoRetificado(processoId, tipo)}/${revisao}/segmentation`, {
      method: "PUT",
      body: JSON.stringify({
        choices: escolhas(confirmacao.destinos),
        rectificationKind: naturezas[confirmacao.retificacao.motivo],
        rectificationDetail: confirmacao.retificacao.detalhe,
        ...corpoDaElaboracao(confirmacao.elaboracao),
        ...(confirmacao.aceitarRascunho ? { acceptDraftChanges: true } : {}),
      }),
    }),
    tipo,
  );
}
