import "client-only";
import { baixarProtegido, requisicaoProtegida } from "@/lib/api/auth-client";
import type { components } from "@/lib/api/gerado/v1";

/**
 * A base documental do processo (ADR-143 do back-end): os documentos incorporados que a IA consulta ao redigir e
 * revisar a seção. A versão 0 de cada tipo com todas as revisões, as outras peças dos autos e, no processo
 * incorporado, os arquivos do DFD.
 */

type BaseApi = components["schemas"]["DocumentaryBaseResponse"];
type DocumentoApi = components["schemas"]["DocumentaryBaseDocumentResponse"];
type AchadoApi = components["schemas"]["DocumentaryBaseSearchHitResponse"];

export type EspecieDoIncorporado = "versao-externa" | "outra-peca" | "arquivo-do-dfd";

export interface DocumentoIncorporado {
  chave: string;
  especie: EspecieDoIncorporado;
  /** Como a IA e a tela citam o documento: "TR, revisão 3 (vigente)". */
  origem: string;
  /** Revisão anterior à vigente: entra como histórico. */
  historico: boolean;
  /** Sem texto (PDF digitalizado, planilha), a IA não o consulta. */
  temTexto: boolean;
  nomeDoArquivo: string;
  formato: string;
  tamanho: number;
  /** O que a rota do download pede, conforme a espécie. */
  arquivo:
    | { especie: "versao-externa"; tipo: string; revisao: number }
    | { especie: "outra-peca"; pecaId: string }
    | { especie: "arquivo-do-dfd"; dfdId: string; versao: number };
}

export interface BaseDocumental {
  documentos: DocumentoIncorporado[];
  /** O código da lista que a ciência devolve: se a lista mudou no meio, o servidor recusa. */
  codigo: string;
  /** A próxima redação que consultar documentos pede a ciência antes. */
  cienciaPendente: boolean;
  cienteEm?: string;
  cientePor?: string;
}

export interface AchadoNaBase {
  documento: DocumentoIncorporado;
  pagina?: number;
  trecho: string;
}

const especies: Record<DocumentoApi["kind"], EspecieDoIncorporado> = {
  EXTERNAL_VERSION: "versao-externa",
  OTHER_PIECE: "outra-peca",
  DFD_FILE: "arquivo-do-dfd",
};

const FORMATOS: Record<string, string> = {
  "application/pdf": "PDF",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "DOCX",
};

function arquivoDo(item: DocumentoApi): DocumentoIncorporado["arquivo"] {
  if (item.kind === "OTHER_PIECE") return { especie: "outra-peca", pecaId: item.pieceId ?? "" };
  if (item.kind === "DFD_FILE") return { especie: "arquivo-do-dfd", dfdId: item.dfdId ?? "", versao: item.dfdVersion ?? 1 };
  return { especie: "versao-externa", tipo: item.documentType ?? "", revisao: item.revision ?? 1 };
}

function documento(item: DocumentoApi): DocumentoIncorporado {
  return {
    chave: item.key,
    especie: especies[item.kind],
    origem: item.origin,
    historico: item.historical,
    temTexto: item.textAvailable,
    nomeDoArquivo: item.fileName,
    formato: FORMATOS[item.mediaType] ?? "Arquivo",
    tamanho: item.byteSize,
    arquivo: arquivoDo(item),
  };
}

function base(resposta: BaseApi): BaseDocumental {
  return {
    documentos: resposta.documents.map(documento),
    codigo: resposta.token,
    cienciaPendente: resposta.acknowledgementRequired,
    ...(resposta.acknowledgedAt ? { cienteEm: resposta.acknowledgedAt } : {}),
    ...(resposta.acknowledgedBy ? { cientePor: resposta.acknowledgedBy } : {}),
  };
}

function rota(processoId: string): string {
  return `/procurement-processes/${encodeURIComponent(processoId)}/documentary-base`;
}

/** Os documentos incorporados, o código da lista e a situação da ciência. */
export async function obterBaseDocumental(processoId: string): Promise<BaseDocumental> {
  return base(await requisicaoProtegida<BaseApi>(rota(processoId)));
}

/** O texto procurado nos documentos com texto, sem diferença de acento ou caixa: até 30 achados. */
export async function buscarNaBaseDocumental(processoId: string, procurado: string): Promise<AchadoNaBase[]> {
  const achados = await requisicaoProtegida<AchadoApi[]>(
    `${rota(processoId)}/search?q=${encodeURIComponent(procurado.trim())}`,
  );
  return achados.map((achado) => ({
    documento: documento(achado.document),
    ...(achado.page == null ? {} : { pagina: achado.page }),
    trecho: achado.excerpt,
  }));
}

/** A ciência da lista que a pessoa viu, pelo código dela. */
export async function darCienciaDaBaseDocumental(processoId: string, codigo: string): Promise<BaseDocumental> {
  return base(
    await requisicaoProtegida<BaseApi>(`${rota(processoId)}/acknowledgement`, {
      method: "POST",
      body: JSON.stringify({ token: codigo }),
    }),
  );
}

/** Os bytes do documento pela rota que já existe para cada espécie, autenticados. */
export function baixarDocumentoIncorporado(processoId: string, item: DocumentoIncorporado) {
  const processo = `/procurement-processes/${encodeURIComponent(processoId)}`;
  const arquivo = item.arquivo;
  if (arquivo.especie === "outra-peca") {
    return baixarProtegido(`${processo}/other-pieces/${encodeURIComponent(arquivo.pecaId)}/file`);
  }
  if (arquivo.especie === "arquivo-do-dfd") {
    return baixarProtegido(`${processo}/dfds/${encodeURIComponent(arquivo.dfdId)}/files/${arquivo.versao}`);
  }
  return baixarProtegido(
    `${processo}/documents/${encodeURIComponent(arquivo.tipo)}/external-versions/${arquivo.revisao}/file`,
  );
}
