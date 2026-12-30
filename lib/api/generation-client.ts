import "client-only";

import { baixarProtegido, requisicaoProtegida } from "@/lib/api/auth-client";
import type { DocumentoGerado, TipoDocumento } from "@/lib/types";

/** Os formatos que a plataforma imprime. */
export type FormatoArquivo = "DOCX" | "PDF";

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

export interface ArquivoGerado {
  id: string;
  formato: FormatoArquivo;
  nomeDoArquivo: string;
  /** Tamanho em bytes, como o servidor o mediu — não estimado por tipo. */
  bytes: number;
  /** SHA-256 do arquivo; permite conferir o que foi baixado. */
  checksum: string;
  versaoDoDocumento: number;
  versaoDoTemplate: number;
  geradoEm: string;
}

export interface GeracaoDeDocumento {
  id: string;
  versaoDoDocumento: number;
  pedidaEm: string;
  concluida: boolean;
  arquivos: ArquivoGerado[];
}

interface ArquivoApi {
  id: string;
  format: FormatoArquivo;
  fileName: string;
  byteSize: number;
  sha256: string;
  documentVersion: number;
  templateVersion: number;
  generatedAt: string;
}

interface GeracaoApi {
  id: string;
  documentVersion: number;
  requestedAt: string;
  succeeded: boolean;
  files: ArquivoApi[];
}

function mapearArquivo(arquivo: ArquivoApi): ArquivoGerado {
  return {
    id: arquivo.id,
    formato: arquivo.format,
    nomeDoArquivo: arquivo.fileName,
    bytes: arquivo.byteSize,
    checksum: arquivo.sha256,
    versaoDoDocumento: arquivo.documentVersion,
    versaoDoTemplate: arquivo.templateVersion,
    geradoEm: arquivo.generatedAt,
  };
}

function mapear(geracao: GeracaoApi): GeracaoDeDocumento {
  return {
    id: geracao.id,
    versaoDoDocumento: geracao.documentVersion,
    pedidaEm: geracao.requestedAt,
    concluida: geracao.succeeded,
    arquivos: geracao.files.map(mapearArquivo),
  };
}

function rota(processoId: string, tipo: TipoDocumento) {
  return `/procurement-processes/${encodeURIComponent(processoId)}/documents/${
    tipos[tipo]
  }/generations`;
}

/**
 * Imprime a versão vigente do documento.
 *
 * <p>Os dois formatos numa requisição só, e não em duas: assim eles saem da
 * **mesma** versão. Em duas chamadas, uma retificação no meio produziria
 * arquivos que dizem coisas diferentes e parecem irmãos.
 */
export async function gerarArquivos(
  processoId: string,
  tipo: TipoDocumento,
  formatos: FormatoArquivo[] = ["DOCX", "PDF"],
): Promise<GeracaoDeDocumento> {
  return mapear(
    await requisicaoProtegida<GeracaoApi>(rota(processoId, tipo), {
      method: "POST",
      body: JSON.stringify({ formats: formatos }),
    }),
  );
}

/** As gerações do documento, da mais recente para a mais antiga. */
export async function geracoesDoDocumento(
  processoId: string,
  tipo: TipoDocumento,
): Promise<GeracaoDeDocumento[]> {
  return (await requisicaoProtegida<GeracaoApi[]>(rota(processoId, tipo))).map(mapear);
}

/** Busca os bytes de um arquivo gerado, autenticado. */
export async function baixarArquivo(
  processoId: string,
  tipo: TipoDocumento,
  arquivoId: string,
) {
  return baixarProtegido(
    `${rota(processoId, tipo)}/files/${encodeURIComponent(arquivoId)}`,
  );
}

/** O ETP como está, identificado como minuta e com a lista do que falta (ADR-191). */
export async function baixarMinutaDoDocumento(processoId: string, tipo: TipoDocumento, formato: FormatoArquivo) {
  return baixarProtegido(`${rota(processoId, tipo)}/draft-file?format=${formato}`);
}

/**
 * A juntada dos documentos gerados, na ordem dada, num arquivo só (ADR-048).
 *
 * A ordem dos tipos é a ordem na juntada: vai na consulta, repetindo o
 * parâmetro, e o servidor a respeita. Os despachos de resposta, quando
 * escolhidos, abrem a juntada, antes dos documentos (ADR-120).
 */
export async function baixarJuntada(
  processoId: string,
  formato: FormatoArquivo,
  ordem: TipoDocumento[],
  despachos: string[] = [],
) {
  const consulta = new URLSearchParams({ format: formato });
  for (const manifestacaoId of despachos) consulta.append("responses", manifestacaoId);
  for (const tipo of ordem) consulta.append("documents", tipos[tipo]);
  return baixarProtegido(
    `/procurement-processes/${encodeURIComponent(processoId)}/bundle?${consulta.toString()}`,
  );
}

/** Um despacho de resposta que pode abrir a juntada: o vigente da manifestação (ADR-120). */
export interface DespachoParaJuntada {
  manifestacaoId: string;
  /** "Parecer jurídico nº 471/2025 · Procuradoria", como o marcador do PDF o mostra. */
  rotulo: string;
  versao: number;
  confirmadoEm: string;
  apontamentos: number;
  abertos: number;
}

interface DespachoParaJuntadaApi {
  manifestationId: string;
  manifestationLabel: string;
  version: number;
  confirmedAt: string;
  findingsTotal: number;
  findingsOpen: number;
}

/** Os despachos vigentes das manifestações ativas do processo, na ordem delas. */
export async function despachosParaJuntada(processoId: string): Promise<DespachoParaJuntada[]> {
  const itens = await requisicaoProtegida<DespachoParaJuntadaApi[]>(
    `/procurement-processes/${encodeURIComponent(processoId)}/bundle/responses`,
  );
  return itens.map((item) => ({
    manifestacaoId: item.manifestationId,
    rotulo: item.manifestationLabel,
    versao: item.version,
    confirmadoEm: item.confirmedAt,
    apontamentos: item.findingsTotal,
    abertos: item.findingsOpen,
  }));
}

/* ── Acervo do órgão (ADR-025) ─────────────────────────────────────────────── */

/** O inverso de `tipos`: o servidor nomeia em maiúsculas sem acento. */
const tiposDoServidor: Record<string, TipoDocumento> = Object.fromEntries(
  Object.entries(tipos).map(([rotulo, doServidor]) => [doServidor, rotulo as TipoDocumento]),
) as Record<string, TipoDocumento>

interface AcervoDaApi {
  processId: string
  processNumber: string
  processObject: string
  documentType: string
  documentVersion: number
  generatedAt: string
  files: ArquivoApi[]
}

interface ResumoDoAcervoDaApi {
  total: number
  thisMonth: number
  lastSevenDays: number
  storageBytes: number
  finishedEtps: number
}

/** Os números do acervo, contados pelo servidor. */
export interface ResumoDoAcervo {
  total: number
  esteMes: number
  ultimosSeteDias: number
  bytesArmazenados: number
  etpsConcluidos: number
}

/**
 * O acervo do órgão: um documento por linha, com os arquivos da geração vigente.
 *
 * <p>Antes do 12.3 esta lista vinha de fixture, e o resumo acima dela também —
 * duas invenções que por acaso combinavam.
 */
export async function acervoDoNome(): Promise<DocumentoGerado[]> {
  const acervo = await requisicaoProtegida<AcervoDaApi[]>("/generated-documents")
  // `flatMap` e não `map`: um tipo que a interface não conhece — porque o
  // servidor ganhou um antes desta tela — não pode virar linha sem rótulo.
  return acervo.flatMap((documento) => {
    const tipo = tiposDoServidor[documento.documentType]
    if (tipo === undefined) return []
    return [{
      // Um documento por processo e tipo: é a chave que a tela já usa para
      // saber se um documento existe.
      id: `${documento.processId}:${tipo}`,
      entidadeId: "",
      processoId: documento.processId,
      processoNumero: documento.processNumber,
      processoObjeto: documento.processObject,
      titulo: `${documento.processNumber} · ${documento.processObject}`,
      tipo,
      geradoEm: documento.generatedAt,
      status: "final" as const,
      versao: documento.documentVersion,
      arquivos: documento.files.map((arquivo) => ({
        id: arquivo.id,
        formato: arquivo.format,
        nomeDoArquivo: arquivo.fileName,
        bytes: arquivo.byteSize,
        checksum: arquivo.sha256,
      })),
    }]
  })
}

/* ── Juntadas exportadas (ADR-049) ─────────────────────────────────────────── */

interface JuntadaDaApi {
  id: string
  processId: string
  processNumber: string
  format: FormatoArquivo
  fileName: string
  createdAt: string
  createdByName: string
  responses: { manifestationId: string; manifestationLabel: string; responseVersion: number }[]
  items: { documentType: string; documentVersion: number }[]
}

/** Uma juntada exportada: o que entrou, na ordem, quem exportou e quando. */
export interface Juntada {
  id: string
  processoId: string
  processoNumero: string
  formato: FormatoArquivo
  nomeDoArquivo: string
  exportadaEm: string
  exportadaPor: string
  /** Os despachos de resposta que abriram a juntada, na ordem (ADR-120). */
  despachos: { manifestacaoId: string; rotulo: string; versao: number }[]
  itens: { tipo: TipoDocumento; versao: number }[]
}

/** As juntadas do órgão, da mais recente para a mais antiga; com o processo, só as dele. */
export async function listarJuntadas(processoId?: string): Promise<Juntada[]> {
  const consulta = processoId ? `?processId=${encodeURIComponent(processoId)}` : ""
  const juntadas = await requisicaoProtegida<JuntadaDaApi[]>(`/document-bundles${consulta}`)
  return juntadas.map((juntada) => ({
    id: juntada.id,
    processoId: juntada.processId,
    processoNumero: juntada.processNumber,
    formato: juntada.format,
    nomeDoArquivo: juntada.fileName,
    exportadaEm: juntada.createdAt,
    exportadaPor: juntada.createdByName,
    despachos: juntada.responses.map((despacho) => ({
      manifestacaoId: despacho.manifestationId,
      rotulo: despacho.manifestationLabel,
      versao: despacho.responseVersion,
    })),
    // Tipo que a interface não conhece não vira item sem rótulo.
    itens: juntada.items.flatMap((item) => {
      const tipo = tiposDoServidor[item.documentType]
      return tipo === undefined ? [] : [{ tipo, versao: item.documentVersion }]
    }),
  }))
}

/** Baixa de novo uma juntada: as mesmas peças, na mesma ordem (ADR-049). */
export async function baixarJuntadaDeNovo(juntadaId: string) {
  return baixarProtegido(`/document-bundles/${encodeURIComponent(juntadaId)}/file`)
}

export async function resumoDoAcervo(): Promise<ResumoDoAcervo> {
  const resumo = await requisicaoProtegida<ResumoDoAcervoDaApi>("/generated-documents/summary")
  return {
    total: resumo.total,
    esteMes: resumo.thisMonth,
    ultimosSeteDias: resumo.lastSevenDays,
    bytesArmazenados: resumo.storageBytes,
    etpsConcluidos: resumo.finishedEtps,
  }
}
