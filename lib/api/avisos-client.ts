import "client-only";
import { requisicaoProtegida } from "@/lib/api/auth-client";
import type { components } from "@/lib/api/gerado/v1";
import { paraApontamento } from "@/lib/api/manifestacoes-client";
import type {
  Apontamento,
  AvisoDeCoerencia,
  AvisoDoTexto,
  AvisosDoDocumento,
  TipoDeAvisoDoTexto,
  TipoDocumento,
} from "@/lib/types";

/**
 * Os avisos sem IA do documento (ADR-115 do back-end): os do texto, recalculados
 * a cada leitura, e os de coerência, guardados no documento afetado. Nenhum
 * trava a geração.
 */

type AvisosApi = components["schemas"]["DocumentWarningsResponse"];
type AvisoApi = components["schemas"]["Warning"];
type CoerenciaApi = components["schemas"]["Coherence"];
type ApontamentoApi = components["schemas"]["ManifestationFindingResponse"];

const tipos: Record<TipoDocumento, string> = {
  "Cotação": "COTACAO",
  ETP: "ETP",
  Mapa: "MAPA",
  TR: "TR",
  Edital: "EDITAL",
  Aviso: "AVISO",
  Contrato: "CONTRATO",
};

const TIPOS_DO_AVISO: Record<AvisoApi["kind"], TipoDeAvisoDoTexto> = {
  INTERNAL_PENDING: "pendencia",
  UNFILLED_MARKER: "marcador",
  REVOKED_FEDERAL_LAW: "lei_revogada",
  REVOKED_ORGANIZATION_REGULATION: "norma_revogada",
  OTHER_PROCESS_NUMBER: "outro_processo",
  JURISPRUDENCE_OUTSIDE_COLLECTION: "acordao",
  CHATBOT_TEXT: "chatbot",
  AI_SUGGESTION: "sugestao_da_ia",
};

function rota(processoId: string, tipo: TipoDocumento): string {
  return `/procurement-processes/${encodeURIComponent(processoId)}/documents/${tipos[tipo]}`;
}

function secao(codigo: string | undefined, titulo: string | undefined) {
  if (!codigo) return {};
  return { secao: titulo ? { codigo, titulo } : { codigo } };
}

/** O aviso do texto como a tela o usa; também o da conferência da divisão. */
export function paraAvisoDoTexto(item: AvisoApi): AvisoDoTexto {
  return {
    chave: item.key,
    tipo: TIPOS_DO_AVISO[item.kind],
    tipoRotulo: item.kindLabel,
    vaiAoPainel: item.pending,
    ...secao(item.sectionCode, item.sectionTitle),
    assunto: item.subject,
    frase: item.sentence,
    ...(item.findingId ? { apontamentoId: item.findingId } : {}),
  };
}

function paraCoerencia(item: CoerenciaApi): AvisoDeCoerencia {
  const origem: AvisoDeCoerencia["origem"] =
    item.source === "PROCESS_DATA"
      ? { tipo: "cadastro" }
      : {
          tipo: "versao",
          documento: item.sourceDocumentLabel ?? String(item.sourceDocumentType),
          versao: item.sourceVersion ?? 0,
        };
  return {
    id: item.id,
    ...secao(item.sectionCode, item.sectionTitle),
    origem,
    dadoRotulo: item.datumLabel,
    antes: item.oldText,
    ...(item.newText ? { depois: item.newText } : {}),
    frase: item.sentence,
    criadoEm: item.createdAt,
  };
}

/** Os avisos do rascunho do documento, os de coerência e os da pesquisa de preços. */
export async function lerAvisosDoDocumento(processoId: string, tipo: TipoDocumento): Promise<AvisosDoDocumento> {
  const r = await requisicaoProtegida<AvisosApi>(`${rota(processoId, tipo)}/warnings`);
  return {
    avisos: r.warnings.map(paraAvisoDoTexto),
    coerencia: r.coherence.map(paraCoerencia),
    // O servidor de antes não mandava os avisos da pesquisa.
    pesquisa: ((r.research as AvisosApi["research"] | undefined) ?? []).map((aviso) => ({
      codigo: aviso.code,
      mensagem: aviso.message,
      fundamento: aviso.legalBasis,
    })),
    // O servidor de antes não mandava os avisos das escolhas.
    escolhas: ((r.choices as AvisosApi["choices"] | undefined) ?? []).map((aviso) => ({
      codigo: aviso.code,
      mensagem: aviso.message,
      ...secao(aviso.sectionCode, aviso.sectionTitle),
    })),
  };
}

/** Dá ciência do aviso naquele trecho: some da lista e volta se a frase mudar. */
export async function darCienciaDoAviso(processoId: string, tipo: TipoDocumento, chave: string): Promise<void> {
  await requisicaoProtegida<void>(`${rota(processoId, tipo)}/warnings/${encodeURIComponent(chave)}/acknowledge`, {
    method: "POST",
  });
}

/** Leva a pendência ou o marcador ao painel, no grupo "Pendências internas". */
export async function levarAvisoAoPainel(processoId: string, tipo: TipoDocumento, chave: string): Promise<Apontamento> {
  return paraApontamento(
    await requisicaoProtegida<ApontamentoApi>(
      `${rota(processoId, tipo)}/warnings/${encodeURIComponent(chave)}/finding`,
      { method: "POST" },
    ),
  );
}

/** Dá ciência do aviso de coerência. */
export async function darCienciaDaCoerencia(processoId: string, tipo: TipoDocumento, avisoId: string): Promise<void> {
  await requisicaoProtegida<void>(
    `${rota(processoId, tipo)}/coherence-notices/${encodeURIComponent(avisoId)}/acknowledge`,
    { method: "POST" },
  );
}
