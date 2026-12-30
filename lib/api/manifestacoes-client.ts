import "client-only";
import { baixarProtegido, requisicaoProtegida } from "@/lib/api/auth-client";
import type { components } from "@/lib/api/gerado/v1";
import type {
  Apontamento,
  ApontamentoInput,
  ApontamentosDoDocumento,
  ArquivoDaManifestacao,
  AtendimentoInput,
  ConferenciaDosApontamentos,
  ConfirmacaoDaLeitura,
  ConfirmacaoDaLeituraDaImagem,
  DadosDaManifestacao,
  DespachoDeResposta,
  DetalheDaManifestacao,
  EnvioDaConferencia,
  EnvioDaLeitura,
  EnvioDaLeituraDaImagem,
  LeituraConfirmada,
  LeituraDaIa,
  LeituraDaImagem,
  Manifestacao,
  PreviaDaConferencia,
  PropostaDoDespacho,
  PreviaDaLeitura,
  PreviaDaLeituraDaImagem,
  PedidoSemProposta,
  PropostaDaLeitura,
  RedacaoPelaIa,
  SituacaoDaConferencia,
  TextoDaManifestacao,
  TipoDocumento,
  TrocaNaSecao,
} from "@/lib/types";
import { tipoDoDado } from "@/lib/dominio/dado-mascarado";

/**
 * As manifestações do processo e os apontamentos delas (ADR-111 do back-end).
 * Toda mudança leva a versão lida: com versão velha o servidor recusa (412),
 * e a tela relê em vez de gravar por cima.
 */

type ManifestacaoApi = components["schemas"]["ManifestationResponse"];
type ArquivoApi = components["schemas"]["ManifestationFileResponse"];
type ApontamentoApi = components["schemas"]["ManifestationFindingResponse"];
type DetalheApi = components["schemas"]["ManifestationDetailResponse"];
type TextoApi = components["schemas"]["ManifestationTextResponse"];
type DocumentoDaApi = NonNullable<ApontamentoApi["targetDocument"]>;
type PreviaApi = components["schemas"]["ManifestationReadingPreviewResponse"];
type LeituraApi = components["schemas"]["ManifestationReadingResponse"];
type ConfirmacaoApi = components["schemas"]["ManifestationReadingConfirmationResponse"];
type PropostaDaLeituraApi = components["schemas"]["ReadingProposal"];
type ProcessoCitadoApi = components["schemas"]["CitedProcessCheck"];
type PreviaDaImagemApi = components["schemas"]["ManifestationImageReadingPreviewResponse"];
type LeituraDaImagemApi = components["schemas"]["ManifestationImageReadingResponse"];
type ConferenciaApi = components["schemas"]["FindingCheckResponse"];
type ItemDaConferenciaApi = components["schemas"]["FindingCheckItem"];
type PreviaDaConferenciaApi = components["schemas"]["FindingCheckPreviewResponse"];
type ApontamentosDoDocumentoApi = components["schemas"]["DocumentFindingsResponse"];
type TrocaApi = components["schemas"]["ReadingCorrectionsResponse"];
type PropostaApi = components["schemas"]["ResponseDispatchProposalResponse"];
type DespachoApi = components["schemas"]["ResponseDispatchResponse"];
type RedacaoApi = components["schemas"]["ResponseDispatchDraftResponse"];

const tipos: Record<TipoDocumento, DocumentoDaApi> = {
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
) as Record<DocumentoDaApi, TipoDocumento>;

const PDF = "application/pdf";
const TEXTO = "text/plain";

const ORIGENS: Record<ApontamentoApi["origin"], Apontamento["origem"]> = {
  MANUAL: "manual",
  AI: "ia",
  WARNING: "aviso",
};

function paraArquivo(item: ArquivoApi): ArquivoDaManifestacao {
  return {
    revisao: item.revision,
    vigente: item.current,
    nomeDoArquivo: item.fileName,
    formato: item.mediaType === PDF ? "PDF" : item.mediaType === TEXTO ? "Texto" : "DOCX",
    tamanho: item.byteSize,
    sha256: item.sha256,
    temTexto: item.textAvailable,
    transcrito: item.transcribed,
    transcritoPelaIa: item.transcribedByAi,
    ...(item.transcribedBy ? { transcritoPor: item.transcribedBy } : {}),
    ...(item.transcribedAt ? { transcritoEm: item.transcribedAt } : {}),
    anexadoPor: item.attachedBy,
    anexadoEm: item.attachedAt,
  };
}

function paraManifestacao(item: ManifestacaoApi): Manifestacao {
  return {
    id: item.id,
    tipo: item.kind,
    tipoRotulo: item.kindLabel,
    emissor: item.issuer,
    ...(item.issuerNumber ? { numeroDoEmissor: item.issuerNumber } : {}),
    ...(item.protocolNumber ? { protocolo: item.protocolNumber } : {}),
    ...(item.issuedOn ? { emitidaEm: item.issuedOn } : {}),
    ...(item.pieceReference ? { peca: item.pieceReference } : {}),
    rotulo: item.label,
    versao: item.version,
    arquivoVigente: paraArquivo(item.currentFile),
    apontamentosAbertos: item.openFindings,
    abertosQueCondicionam: item.openConditioningFindings,
    totalDeApontamentos: item.totalFindings,
    criadaPor: item.createdBy,
    criadaEm: item.createdAt,
    excluida: item.excluded,
    ...(item.excludedBy ? { excluidaPor: item.excludedBy } : {}),
    ...(item.excludedAt ? { excluidaEm: item.excludedAt } : {}),
    ...(item.exclusionReason ? { motivoDaExclusao: item.exclusionReason } : {}),
    ...(item.sourceManifestationId && item.sourceRevision
      ? { origem: { manifestacaoId: item.sourceManifestationId, revisao: item.sourceRevision } }
      : {}),
    interna: item.internal,
    herdada: item.inherited,
  };
}

const SITUACOES: Record<ApontamentoApi["status"], Apontamento["situacao"]> = {
  OPEN: "aberto",
  ATTENDED: "atendido",
  NOT_ACCEPTED: "nao_acolhido",
};

export function paraApontamento(item: ApontamentoApi): Apontamento {
  return {
    id: item.id,
    manifestacaoId: item.manifestationId,
    ordem: item.position,
    resumo: item.summary,
    trecho: item.excerpt,
    revisaoDeOrigem: item.sourceRevision,
    ...(item.page ? { pagina: item.page } : {}),
    ...(item.targetDocument ? { documentoAlvo: tiposDaApi[item.targetDocument] } : {}),
    ...(item.targetSectionCode && item.targetSectionTitle
      ? { secaoAlvo: { codigo: item.targetSectionCode, titulo: item.targetSectionTitle } }
      : {}),
    condicionaSeguimento: item.conditionsProgress,
    origem: ORIGENS[item.origin],
    situacao: SITUACOES[item.status],
    situacaoRotulo: item.statusLabel,
    ...(item.resolutionForm ? { forma: item.resolutionForm } : {}),
    ...(item.resolutionFormLabel ? { formaRotulo: item.resolutionFormLabel } : {}),
    ...(item.resolutionNote ? { nota: item.resolutionNote } : {}),
    ...(item.attendedVersion ? { versaoQueAtendeu: item.attendedVersion } : {}),
    ...(item.resolvedBy ? { resolvidoPor: item.resolvedBy } : {}),
    ...(item.resolvedAt ? { resolvidoEm: item.resolvedAt } : {}),
    versao: item.version,
    registradoPor: item.recordedBy,
    registradoEm: item.recordedAt,
  };
}

function paraDetalhe(item: DetalheApi): DetalheDaManifestacao {
  return {
    manifestacao: paraManifestacao(item.manifestation),
    arquivos: item.files.map(paraArquivo),
    apontamentos: item.findings.map(paraApontamento),
  };
}

const FONTES: Record<string, TextoDaManifestacao["fonte"]> = {
  EXTRACTED: "extraido",
  TRANSCRIPTION: "transcricao",
};

function base(processoId: string): string {
  return `/procurement-processes/${encodeURIComponent(processoId)}`;
}

function daManifestacao(processoId: string, manifestacaoId: string): string {
  return `${base(processoId)}/manifestations/${encodeURIComponent(manifestacaoId)}`;
}

function doApontamento(processoId: string, apontamentoId: string): string {
  return `${base(processoId)}/findings/${encodeURIComponent(apontamentoId)}`;
}

/** O branco vira ausente: o servidor guarda o opcional não informado como vazio. */
function ouNulo(valor: string): string | null {
  const aparado = valor.trim();
  return aparado === "" ? null : aparado;
}

function corpoDosDados(dados: DadosDaManifestacao) {
  return {
    kind: dados.tipo,
    issuer: dados.emissor.trim(),
    issuerNumber: ouNulo(dados.numeroDoEmissor),
    protocolNumber: ouNulo(dados.protocolo),
    issuedOn: dados.emitidaEm || null,
    pieceReference: ouNulo(dados.peca),
  };
}

/** A parte JSON do multipart precisa do tipo declarado, ou o servidor recusa a requisição. */
function parteJson(valor: unknown): Blob {
  return new Blob([JSON.stringify(valor)], { type: "application/json" });
}

/** As manifestações do processo, as excluídas inclusive, na ordem em que chegaram. */
export async function listarManifestacoes(processoId: string): Promise<Manifestacao[]> {
  const itens = await requisicaoProtegida<ManifestacaoApi[]>(`${base(processoId)}/manifestations`);
  return itens.map(paraManifestacao);
}

/** Anexa a manifestação com o arquivo e os dados; o arquivo vira a revisão 1. */
export async function anexarManifestacao(
  processoId: string,
  arquivo: File,
  dados: DadosDaManifestacao,
): Promise<Manifestacao> {
  const corpo = new FormData();
  corpo.append("file", arquivo);
  corpo.append("dados", parteJson(corpoDosDados(dados)));
  return paraManifestacao(
    await requisicaoProtegida<ManifestacaoApi>(`${base(processoId)}/manifestations`, { method: "POST", body: corpo }),
  );
}

export async function detalharManifestacao(processoId: string, manifestacaoId: string): Promise<DetalheDaManifestacao> {
  return paraDetalhe(await requisicaoProtegida<DetalheApi>(daManifestacao(processoId, manifestacaoId)));
}

/** O texto da revisão vigente, em que o trecho é conferido. */
export async function lerTextoDaManifestacao(processoId: string, manifestacaoId: string): Promise<TextoDaManifestacao> {
  const texto = await requisicaoProtegida<TextoApi>(`${daManifestacao(processoId, manifestacaoId)}/text`);
  return {
    revisao: texto.revision,
    fonte: FONTES[texto.source] ?? "nenhum",
    texto: texto.text,
    precisaTranscricao: texto.needsTranscription,
  };
}

export async function corrigirManifestacao(
  processoId: string,
  manifestacaoId: string,
  dados: DadosDaManifestacao,
  versao: number,
): Promise<DetalheDaManifestacao> {
  return paraDetalhe(
    await requisicaoProtegida<DetalheApi>(daManifestacao(processoId, manifestacaoId), {
      method: "PUT",
      body: JSON.stringify({ ...corpoDosDados(dados), version: versao }),
    }),
  );
}

/** Troca o arquivo: cria a revisão seguinte e a anterior continua baixável. */
export async function trocarArquivoDaManifestacao(
  processoId: string,
  manifestacaoId: string,
  arquivo: File,
  versao: number,
): Promise<DetalheDaManifestacao> {
  const corpo = new FormData();
  corpo.append("file", arquivo);
  corpo.append("dados", parteJson({ version: versao }));
  return paraDetalhe(
    await requisicaoProtegida<DetalheApi>(`${daManifestacao(processoId, manifestacaoId)}/files`, {
      method: "POST",
      body: corpo,
    }),
  );
}

/** O texto colado pelo servidor na revisão sem texto. */
export async function transcreverManifestacao(
  processoId: string,
  manifestacaoId: string,
  transcricao: string,
  versao: number,
): Promise<DetalheDaManifestacao> {
  return paraDetalhe(
    await requisicaoProtegida<DetalheApi>(`${daManifestacao(processoId, manifestacaoId)}/transcription`, {
      method: "PUT",
      body: JSON.stringify({ transcription: transcricao, version: versao }),
    }),
  );
}

/** Tira a manifestação das listas ativas, com o motivo; nada é apagado. */
export async function excluirManifestacao(
  processoId: string,
  manifestacaoId: string,
  motivo: string,
  versao: number,
): Promise<DetalheDaManifestacao> {
  return paraDetalhe(
    await requisicaoProtegida<DetalheApi>(`${daManifestacao(processoId, manifestacaoId)}/exclusion`, {
      method: "POST",
      body: JSON.stringify({ reason: motivo.trim(), version: versao }),
    }),
  );
}

/** Os bytes de uma revisão, autenticados: o arquivo como foi recebido. */
export function baixarArquivoDaManifestacao(processoId: string, manifestacaoId: string, revisao: number) {
  return baixarProtegido(`${daManifestacao(processoId, manifestacaoId)}/files/${revisao}/file`);
}

function paraDespacho(item: DespachoApi): DespachoDeResposta {
  return {
    id: item.id,
    versao: item.version,
    texto: item.text,
    quadro: item.board,
    total: item.findingsTotal,
    abertos: item.findingsOpen,
    criadoPor: item.createdBy,
    criadoEm: item.createdAt,
    // O PDF primeiro: é o que circula nos autos; o DOCX é para quem ainda vai mexer.
    arquivos: item.files
      .map((arquivo): DespachoDeResposta["arquivos"][number] => ({
        formato: arquivo.format === "DOCX" ? "DOCX" : "PDF",
        nomeDoArquivo: arquivo.fileName,
        tamanho: arquivo.byteSize,
        sha256: arquivo.sha256,
      }))
      .sort((a, b) => (a.formato === b.formato ? 0 : a.formato === "PDF" ? -1 : 1)),
  };
}

/** O despacho de resposta proposto (ADR-118 do back-end): o texto no molde e a prévia do quadro; não grava. */
export async function propostaDoDespacho(processoId: string, manifestacaoId: string): Promise<PropostaDoDespacho> {
  return paraProposta(
    await requisicaoProtegida<PropostaApi>(`${daManifestacao(processoId, manifestacaoId)}/response/proposal`),
  );
}

/**
 * A IA redige o parágrafo de cada item resolvido (ADR-119 do back-end). Só com
 * a ciência: as decisões e as notas vão, mascaradas, à IA de um terceiro. Toda
 * citação vem com a origem conferida; o item em que a IA inventou fica com a
 * frase proposta, e o motivo vem junto. Nada é gravado.
 */
export async function redigirDespachoComIa(processoId: string, manifestacaoId: string): Promise<RedacaoPelaIa> {
  const redacao = await requisicaoProtegida<RedacaoApi>(`${daManifestacao(processoId, manifestacaoId)}/response/draft`, {
    method: "POST",
    body: JSON.stringify({ acknowledged: true }),
  });
  return {
    ...paraProposta(redacao),
    itens: redacao.items.map((item) => ({
      apontamentoId: item.findingId,
      item: item.position,
      redigido: item.drafted,
      motivo: item.reason ?? null,
      citacoes: item.citations.map((citacao) => ({ texto: citacao.text, origem: citacao.origin })),
    })),
    chamadas: redacao.calls,
    ...(redacao.notice ? { naoEnviado: redacao.notice } : {}),
  };
}

function paraProposta(proposta: PropostaApi): PropostaDoDespacho {
  return {
    texto: proposta.text,
    quadro: proposta.board.map((linha) => ({
      item: linha.position,
      apontamento: linha.summary,
      trecho: linha.excerpt,
      atendimento: linha.attendance,
      providencia: linha.measure,
      aberto: linha.open,
    })),
    total: proposta.findingsTotal,
    abertos: proposta.findingsOpen,
    versao: proposta.version,
    ...(proposta.warning ? { avisoDoSigilo: proposta.warning } : {}),
  };
}

/** As versões confirmadas do despacho, da mais nova para a mais antiga. */
export async function listarDespachos(processoId: string, manifestacaoId: string): Promise<DespachoDeResposta[]> {
  const itens = await requisicaoProtegida<DespachoApi[]>(`${daManifestacao(processoId, manifestacaoId)}/responses`);
  return itens.map(paraDespacho);
}

/**
 * Confirma o texto: o servidor grava a versão seguinte com o quadro de agora
 * e imprime o PDF e o DOCX. A versão esperada é a última que a tela leu; se
 * outra confirmação passou antes, o servidor recusa (412). Sem a ciência, ele
 * também recusa o texto que cita valor com o orçamento sigiloso.
 */
export async function confirmarDespacho(
  processoId: string,
  manifestacaoId: string,
  texto: string,
  versaoEsperada: number,
  cienteDoSigilo: boolean,
): Promise<DespachoDeResposta> {
  return paraDespacho(
    await requisicaoProtegida<DespachoApi>(`${daManifestacao(processoId, manifestacaoId)}/responses`, {
      method: "POST",
      body: JSON.stringify({ text: texto, expectedVersion: versaoEsperada, confidentialAcknowledged: cienteDoSigilo }),
    }),
  );
}

/** Os bytes de um arquivo de uma versão do despacho, autenticados. */
export function baixarDespacho(processoId: string, manifestacaoId: string, versao: number, formato: "PDF" | "DOCX") {
  return baixarProtegido(`${daManifestacao(processoId, manifestacaoId)}/responses/${versao}/file?format=${formato}`);
}

function corpoDoApontamento(apontamento: ApontamentoInput) {
  return {
    summary: apontamento.resumo.trim(),
    excerpt: apontamento.trecho.trim(),
    page: apontamento.pagina,
    targetDocument: apontamento.documentoAlvo === null ? null : tipos[apontamento.documentoAlvo],
    targetSectionCode: apontamento.documentoAlvo === null ? null : apontamento.secaoAlvo,
    conditionsProgress: apontamento.condicionaSeguimento,
  };
}

export async function registrarApontamento(
  processoId: string,
  manifestacaoId: string,
  apontamento: ApontamentoInput,
): Promise<Apontamento> {
  return paraApontamento(
    await requisicaoProtegida<ApontamentoApi>(`${daManifestacao(processoId, manifestacaoId)}/findings`, {
      method: "POST",
      body: JSON.stringify(corpoDoApontamento(apontamento)),
    }),
  );
}

export async function corrigirApontamento(
  processoId: string,
  apontamentoId: string,
  apontamento: ApontamentoInput,
  versao: number,
): Promise<Apontamento> {
  return paraApontamento(
    await requisicaoProtegida<ApontamentoApi>(doApontamento(processoId, apontamentoId), {
      method: "PUT",
      body: JSON.stringify({ ...corpoDoApontamento(apontamento), version: versao }),
    }),
  );
}

export async function excluirApontamento(processoId: string, apontamentoId: string, versao: number): Promise<void> {
  await requisicaoProtegida<void>(`${doApontamento(processoId, apontamentoId)}?version=${versao}`, {
    method: "DELETE",
  });
}

/** Registra como o apontamento foi atendido; a situação vem da forma. */
export async function atenderApontamento(
  processoId: string,
  apontamentoId: string,
  atendimento: AtendimentoInput,
  versao: number,
): Promise<Apontamento> {
  return paraApontamento(
    await requisicaoProtegida<ApontamentoApi>(`${doApontamento(processoId, apontamentoId)}/resolution`, {
      method: "PUT",
      body: JSON.stringify({
        form: atendimento.forma,
        note: ouNulo(atendimento.nota),
        attendedVersion: atendimento.versaoQueAtendeu,
        version: versao,
      }),
    }),
  );
}

/** Volta o apontamento a aberto e limpa o atendimento. */
export async function reabrirApontamento(processoId: string, apontamentoId: string, versao: number): Promise<Apontamento> {
  return paraApontamento(
    await requisicaoProtegida<ApontamentoApi>(`${doApontamento(processoId, apontamentoId)}/resolution?version=${versao}`, {
      method: "DELETE",
    }),
  );
}

/* ── Leitura pela IA (ADR-112 do back-end) ───────────────────────────────── */

function daLeitura(processoId: string, manifestacaoId: string): string {
  return `${daManifestacao(processoId, manifestacaoId)}/reading`;
}

/** O número do processo que a manifestação cita, comparado com o do processo. */
function paraProcessoCitado(r: ProcessoCitadoApi): PreviaDaLeitura["processo"] {
  return {
    citados: r.cited,
    ...(r.expected ? { esperado: r.expected } : {}),
    confere: r.matches,
    diverge: r.mismatch,
  };
}

function paraPropostaDaLeitura(p: PropostaDaLeituraApi): PropostaDaLeitura {
  return {
    indice: p.index,
    resumo: p.summary,
    trecho: p.excerpt,
    ...(p.page ? { pagina: p.page } : {}),
    ...(p.targetDocument ? { documentoAlvo: tiposDaApi[p.targetDocument] } : {}),
    ...(p.targetSectionCode && p.targetSectionTitle
      ? { secaoAlvo: { codigo: p.targetSectionCode, titulo: p.targetSectionTitle } }
      : {}),
    condicionaSeguimento: p.conditionsProgress,
    citadoPelaHomologacao: p.conditionedByHomologation,
    naHomologacao: p.inHomologation,
    ...(p.alreadyRecordedItem ? { itemJaRegistrado: p.alreadyRecordedItem } : {}),
    ...(p.unplannedDocument ? { documentoForaDoProcesso: tiposDaApi[p.unplannedDocument] } : {}),
    ...(p.conditionNotice ? { avisoDaCondicao: p.conditionNotice } : {}),
    ...(p.sectionSuggested ? { secaoPrevista: true } : {}),
    ...(p.refersTo.length > 0
      ? {
          refereA: p.refersTo.map((citado) => ({
            manifestacao: citado.manifestation,
            item: citado.item,
            ...(citado.text ? { texto: citado.text } : {}),
            ...(citado.status ? { situacao: SITUACOES[citado.status] } : {}),
          })),
        }
      : {}),
  };
}

function paraPedidosSemProposta(paragrafos: LeituraApi["uncovered"]): PedidoSemProposta[] {
  return paragrafos.map((p) => ({
    paragrafo: p.paragraph,
    ...(p.page ? { pagina: p.page } : {}),
    trecho: p.excerpt,
  }));
}

function paraLeituraConfirmada(r: ConfirmacaoApi): LeituraConfirmada {
  return {
    apontamentos: r.findings.map(paraApontamento),
    ...(r.homologation ? { homologacao: paraManifestacao(r.homologation) } : {}),
  };
}

/** Os parágrafos como iriam à IA, já mascarados, sem chamá-la. */
export async function previaDaLeitura(
  processoId: string,
  manifestacaoId: string,
  intervalo: { paginaInicial: number | null; paginaFinal: number | null },
): Promise<PreviaDaLeitura> {
  const r = await requisicaoProtegida<PreviaApi>(`${daLeitura(processoId, manifestacaoId)}/preview`, {
    method: "POST",
    body: JSON.stringify({ pageFrom: intervalo.paginaInicial, pageTo: intervalo.paginaFinal }),
  });
  return {
    revisao: r.revision,
    ...(r.pageCount ? { paginas: r.pageCount } : {}),
    paragrafos: r.paragraphs.map((p) => ({
      indice: p.index,
      ...(p.page ? { pagina: p.page } : {}),
      texto: p.text,
      dadosMascarados: p.detections.map(tipoDoDado),
    })),
    processo: paraProcessoCitado(r.processCheck),
    homologacaoJaLigada: r.linkedAlready,
    maxChamadas: r.maxCalls,
    tamanhoDaChamada: r.maxCallLength,
    maxApontamentos: r.maxFindings,
  };
}

/** Envia os parágrafos marcados, com a ciência, e devolve as propostas; nada é gravado. */
export async function lerComIa(processoId: string, manifestacaoId: string, envio: EnvioDaLeitura): Promise<LeituraDaIa> {
  const r = await requisicaoProtegida<LeituraApi>(daLeitura(processoId, manifestacaoId), {
    method: "POST",
    body: JSON.stringify({
      revision: envio.revisao,
      excludedParagraphs: envio.tirados,
      pageFrom: envio.paginaInicial,
      pageTo: envio.paginaFinal,
      acknowledged: envio.ciencia,
    }),
  });
  return {
    revisao: r.revision,
    propostas: r.proposals.map(paraPropostaDaLeitura),
    ...(r.homologation
      ? {
          homologacao: {
            inicio: r.homologation.start,
            ...(r.homologation.page ? { pagina: r.homologation.page } : {}),
            abertura: r.homologation.opening,
          },
        }
      : {}),
    homologacaoJaLigada: r.linkedAlready,
    paragrafosEnviados: r.sentParagraphs,
    chamadas: r.calls,
    maisApontamentos: r.moreFindings,
    ...(r.leftOver
      ? { sobra: { paragrafo: r.leftOver.paragraph, ...(r.leftOver.page ? { pagina: r.leftOver.page } : {}) } }
      : {}),
    ...(r.interrupted ? { interrompida: true } : {}),
    ...(r.uncovered.length > 0 ? { semProposta: paraPedidosSemProposta(r.uncovered) } : {}),
  };
}

/** Grava os itens marcados e, se houver, a homologação ligada; um trecho que não confere recusa tudo. */
export async function confirmarLeitura(
  processoId: string,
  manifestacaoId: string,
  confirmacao: ConfirmacaoDaLeitura,
): Promise<LeituraConfirmada> {
  const r = await requisicaoProtegida<ConfirmacaoApi>(`${daLeitura(processoId, manifestacaoId)}/confirmation`, {
    method: "POST",
    body: JSON.stringify({
      revision: confirmacao.revisao,
      items: confirmacao.itens.map((item) => ({
        finding: corpoDoApontamento(item.apontamento),
        inHomologation: item.naHomologacao,
      })),
      homologation: confirmacao.homologacao
        ? { start: confirmacao.homologacao.inicio, details: corpoDosDados(confirmacao.homologacao.dados) }
        : null,
    }),
  });
  return paraLeituraConfirmada(r);
}

/* ── Leitura da imagem pela IA (ADR-127 do back-end) ─────────────────────── */

function daLeituraDaImagem(processoId: string, manifestacaoId: string): string {
  return `${daManifestacao(processoId, manifestacaoId)}/image-reading`;
}

/** As páginas, as chamadas e o tamanho do que iria à IA, sem chamá-la; sem intervalo, desde a página 1. */
export async function previaDaLeituraDaImagem(
  processoId: string,
  manifestacaoId: string,
  intervalo: { paginaInicial: number | null; paginaFinal: number | null },
): Promise<PreviaDaLeituraDaImagem> {
  const r = await requisicaoProtegida<PreviaDaImagemApi>(`${daLeituraDaImagem(processoId, manifestacaoId)}/preview`, {
    method: "POST",
    body: JSON.stringify({ pageFrom: intervalo.paginaInicial, pageTo: intervalo.paginaFinal }),
  });
  return {
    revisao: r.revision,
    nomeDoArquivo: r.fileName,
    tamanho: r.byteSize,
    paginas: r.pageCount,
    paginaInicial: r.pageFrom,
    paginaFinal: r.pageTo,
    chamadas: r.calls,
    bytesEnviados: r.sentBytes,
    intervaloObrigatorio: r.rangeRequired,
    homologacaoJaLigada: r.linkedAlready,
    maxPaginas: r.maxPages,
    maxPaginasPorChamada: r.maxPagesPerCall,
    maxApontamentos: r.maxFindings,
  };
}

/** Envia as páginas escolhidas, com a ciência, e devolve a transcrição e as propostas; nada é gravado. */
export async function lerImagemComIa(
  processoId: string,
  manifestacaoId: string,
  envio: EnvioDaLeituraDaImagem,
): Promise<LeituraDaImagem> {
  const r = await requisicaoProtegida<LeituraDaImagemApi>(daLeituraDaImagem(processoId, manifestacaoId), {
    method: "POST",
    body: JSON.stringify({
      revision: envio.revisao,
      pageFrom: envio.paginaInicial,
      pageTo: envio.paginaFinal,
      acknowledged: envio.ciencia,
    }),
  });
  return {
    revisao: r.revision,
    paginaInicial: r.pageFrom,
    paginaFinal: r.pageTo,
    paginas: r.pages.map((p) => ({ pagina: p.page, texto: p.text, ...(p.unread ? { naoLida: true } : {}) })),
    propostas: r.proposals.map(paraPropostaDaLeitura),
    ...(r.homologation
      ? {
          homologacao: {
            ...(r.homologation.page ? { pagina: r.homologation.page } : {}),
            abertura: r.homologation.opening,
          },
        }
      : {}),
    homologacaoJaLigada: r.linkedAlready,
    chamadas: r.calls,
    bytesEnviados: r.sentBytes,
    maisApontamentos: r.moreFindings,
    ...(r.interrupted ? { interrompida: true } : {}),
    ...(r.uncovered.length > 0 ? { semProposta: paraPedidosSemProposta(r.uncovered) } : {}),
    processo: paraProcessoCitado(r.processCheck),
  };
}

/** Grava a transcrição conferida, marcada como lida pela IA, os itens marcados e a homologação ligada, de uma vez. */
export async function confirmarLeituraDaImagem(
  processoId: string,
  manifestacaoId: string,
  confirmacao: ConfirmacaoDaLeituraDaImagem,
): Promise<LeituraConfirmada> {
  const r = await requisicaoProtegida<ConfirmacaoApi>(
    `${daLeituraDaImagem(processoId, manifestacaoId)}/confirmation`,
    {
      method: "POST",
      body: JSON.stringify({
        revision: confirmacao.revisao,
        version: confirmacao.versao,
        pages: confirmacao.paginas.map((p) => ({ page: p.pagina, text: p.texto, ...(p.naoLida ? { unread: true } : {}) })),
        items: confirmacao.itens.map((item) => ({
          finding: corpoDoApontamento(item.apontamento),
          inHomologation: item.naHomologacao,
        })),
        homologation: confirmacao.homologacao
          ? { opening: confirmacao.homologacao.abertura, details: corpoDosDados(confirmacao.homologacao.dados) }
          : null,
      }),
    },
  );
  return paraLeituraConfirmada(r);
}

/* ── Conferência dos apontamentos (ADR-113 do back-end) ──────────────────── */

const SITUACOES_DA_CONFERENCIA: Record<
  NonNullable<ItemDaConferenciaApi["lastCheck"]>["situation"],
  SituacaoDaConferencia
> = {
  NO_DIVERGENCE: "sem_divergencia",
  ALREADY_IN_RECORD: "nos_autos",
  ALREADY_IN_TEXT: "no_texto",
  POSSIBLE_DIVERGENCE: "possivel_divergencia",
  UNDETERMINED: "indeterminada",
};

function daConferencia(processoId: string, manifestacaoId: string): string {
  return `${daManifestacao(processoId, manifestacaoId)}/check`;
}

function paraConferencia(r: ConferenciaApi): ConferenciaDosApontamentos {
  return {
    itens: r.findings.map((item) => {
      const ultima = item.lastCheck;
      return {
        apontamentoId: item.findingId,
        ordem: item.position,
        situacao: SITUACOES[item.status],
        fatos: {
          documentosNosAutos: item.facts.requestedInRecord.map((d) => ({
            documento: tiposDaApi[d.document],
            onde: d.where,
          })),
          dotacaoNosAutos: item.facts.appropriationInRecord,
          outrasPecas: item.facts.otherPieces,
          parecidosAtendidos: item.facts.similarAttended.map((o) => ({
            apontamentoId: o.findingId,
            manifestacaoId: o.manifestationId,
            manifestacao: o.manifestation,
            ordem: o.position,
          })),
        },
        ...(ultima
          ? {
              ultima: {
                situacao: SITUACOES_DA_CONFERENCIA[ultima.situation],
                explicacao: ultima.explanation,
                ...(ultima.document ? { documento: tiposDaApi[ultima.document] } : {}),
                ...(ultima.findingExcerpt ? { trechoDoPedido: ultima.findingExcerpt } : {}),
                ...(ultima.regulationCitation
                  ? {
                      norma: {
                        citacao: ultima.regulationCitation,
                        ...(ultima.regulationProvision ? { dispositivo: ultima.regulationProvision } : {}),
                        ...(ultima.regulationExcerpt ? { trecho: ultima.regulationExcerpt } : {}),
                        doOrgao: ultima.regulationScope === "ORGANIZATION",
                      },
                    }
                  : {}),
                ...(ultima.sectionExcerpt
                  ? { daSecao: { origem: ultima.sectionOrigin ?? "Texto do documento", trecho: ultima.sectionExcerpt } }
                  : {}),
                semNorma: ultima.withoutRegulation,
                desatualizada: ultima.outdated,
                conferidaPor: ultima.checkedBy,
                conferidaEm: ultima.checkedAt,
              },
            }
          : {}),
      };
    }),
    conferidos: r.checked,
    naoConferidos: r.notChecked,
    chamadas: r.calls,
    ...(r.notice ? { aviso: r.notice } : {}),
  };
}

/** Os fatos dos autos de cada apontamento, sem IA, e a última conferência. */
export async function conferenciaDosApontamentos(
  processoId: string,
  manifestacaoId: string,
): Promise<ConferenciaDosApontamentos> {
  return paraConferencia(await requisicaoProtegida<ConferenciaApi>(daConferencia(processoId, manifestacaoId)));
}

/** Os apontamentos abertos como vão à IA, menos os tirados, sem chamá-la. */
export async function previaDaConferencia(
  processoId: string,
  manifestacaoId: string,
  tirados: string[],
): Promise<PreviaDaConferencia> {
  const r = await requisicaoProtegida<PreviaDaConferenciaApi>(
    `${daConferencia(processoId, manifestacaoId)}/preview`,
    { method: "POST", body: JSON.stringify({ excludedFindings: tirados }) },
  );
  return {
    processo: {
      objeto: r.process.object,
      modalidade: r.process.modality,
      ...(r.process.nature ? { natureza: r.process.nature } : {}),
      ...(r.process.legalBasis ? { fundamento: r.process.legalBasis } : {}),
      valor: r.process.estimatedValue,
      documentos: r.process.documents,
      dotacao: r.process.appropriation,
      contextos: r.process.contexts,
      urgente: r.process.urgent,
    },
    itens: r.items.map((item) => ({
      apontamentoId: item.findingId,
      ordem: item.position,
      resumo: item.summary,
      trecho: item.excerpt,
      dadosMascarados: item.detections.map(tipoDoDado),
      normas: item.regulations,
      secoes: item.sections,
      autos: item.facts,
      semNorma: item.withoutRegulation,
      cabe: item.fits,
    })),
    chamadas: r.calls,
    maxChamadas: r.maxCalls,
    tamanhoDaChamada: r.maxTextLength,
    ...(r.notice ? { aviso: r.notice } : {}),
  };
}

/** Confere com a IA, com a ciência, e grava a última conferência de cada apontamento enviado. */
export async function conferirComIa(
  processoId: string,
  manifestacaoId: string,
  envio: EnvioDaConferencia,
): Promise<ConferenciaDosApontamentos> {
  return paraConferencia(
    await requisicaoProtegida<ConferenciaApi>(daConferencia(processoId, manifestacaoId), {
      method: "POST",
      body: JSON.stringify({ excludedFindings: envio.tirados, acknowledged: envio.ciencia }),
    }),
  );
}

/**
 * Os apontamentos das manifestações ativas que miram o documento (ADR-114 do back-end), com o motivo de vir
 * desmarcado no "Atender com IA" e o detalhe da retificação que a geração traz preenchido.
 */
/**
 * A troca literal do "onde se lê, leia-se" dos apontamentos no texto da seção (ADR-116 do back-end). Sem IA: o servidor
 * confere que o trecho está na seção, uma vez só. Nada é gravado.
 */
export async function trocarOndeSeLe(
  processoId: string,
  tipo: TipoDocumento,
  secaoId: string,
  texto: string,
  apontamentoIds: string[],
): Promise<TrocaNaSecao> {
  const r = await requisicaoProtegida<TrocaApi>(
    `${base(processoId)}/documents/${tipos[tipo]}/sections/${encodeURIComponent(secaoId)}/reading-corrections`,
    { method: "POST", body: JSON.stringify({ draft: texto, findingIds: apontamentoIds }) },
  );
  return {
    conteudo: r.content,
    apontamentoIds: r.appliedFindingIds,
    recusados: r.refused.map((item) => ({ apontamentoId: item.findingId, item: item.item, motivo: item.reason })),
  };
}

export async function listarApontamentosDoDocumento(
  processoId: string,
  tipo: TipoDocumento,
): Promise<ApontamentosDoDocumento> {
  const resposta = await requisicaoProtegida<ApontamentosDoDocumentoApi>(
    `${base(processoId)}/documents/${tipos[tipo]}/findings`,
  );
  return {
    itens: resposta.findings.map((item) => ({
      apontamento: paraApontamento(item.finding),
      manifestacao: item.manifestation,
      ...(item.checkSituation ? { conferencia: SITUACOES_DA_CONFERENCIA[item.checkSituation] } : {}),
      ...(item.holdBack ? { motivoDesmarcado: item.holdBack } : {}),
      trocas: item.readingCorrections.map((par) => ({ ondeSeLe: par.where, leiaSe: par.read })),
    })),
    ...(resposta.rectificationDetail ? { detalheDaRetificacao: resposta.rectificationDetail } : {}),
    // Servidor anterior à ADR-126 não manda a contagem: sem ela, nenhum ponto herdado.
    herdadosAbertos: resposta.inheritedOpen ?? 0,
  };
}
