import "client-only";
import { baixarProtegido, requisicaoProtegida } from "@/lib/api/auth-client";
import type { components } from "@/lib/api/gerado/v1";
import type {
  Apontamento,
  ApontamentoInput,
  ArquivoDaManifestacao,
  AtendimentoInput,
  DadosDaManifestacao,
  DetalheDaManifestacao,
  Manifestacao,
  TextoDaManifestacao,
  TipoDocumento,
} from "@/lib/types";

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

function paraArquivo(item: ArquivoApi): ArquivoDaManifestacao {
  return {
    revisao: item.revision,
    vigente: item.current,
    nomeDoArquivo: item.fileName,
    formato: item.mediaType === PDF ? "PDF" : "DOCX",
    tamanho: item.byteSize,
    sha256: item.sha256,
    temTexto: item.textAvailable,
    transcrito: item.transcribed,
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
  };
}

const SITUACOES: Record<ApontamentoApi["status"], Apontamento["situacao"]> = {
  OPEN: "aberto",
  ATTENDED: "atendido",
  NOT_ACCEPTED: "nao_acolhido",
};

function paraApontamento(item: ApontamentoApi): Apontamento {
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
    origem: item.origin === "AI" ? "ia" : "manual",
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
