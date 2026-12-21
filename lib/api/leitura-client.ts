import "client-only";
import { requisicaoProtegida } from "@/lib/api/auth-client";
import type { components } from "@/lib/api/gerado/v1";
import type { Achado, LeituraDoDocumento, TipoLido } from "@/lib/dominio/leitura-dos-documentos";
import type { EspecieDaPeca, Modalidade } from "@/lib/types";

/**
 * A leitura do documento de fora antes de o processo existir (ADR-142 do
 * back-end): o arquivo sobe, é inspecionado e lido por regras, e volta o que
 * foi achado. O servidor não guarda nada; o arquivo sobe de novo ao incorporar.
 */

type LeituraApi = components["schemas"]["ExternalReadingResponse"];
type AchadoApi<T> = { value: T; page?: number; excerpt: string };

const tipos: Record<string, TipoLido> = {
  DFD: "DFD",
  COTACAO: "Cotação",
  ETP: "ETP",
  MAPA: "Mapa",
  TR: "TR",
  EDITAL: "Edital",
  AVISO: "Aviso",
  CONTRATO: "Contrato",
};

const especies: Record<NonNullable<LeituraApi["pieceKind"]>, EspecieDaPeca> = {
  OPINION: "Parecer",
  ORDER: "Despacho",
  CERTIFICATE: "Certidão",
  PUBLICATION: "Publicação",
  OTHER: "Outra",
};

const modalidades: Record<components["schemas"]["FoundProcurementModality"]["value"], Modalidade> = {
  ELECTRONIC_AUCTION: "Pregão Eletrônico",
  COMPETITION: "Concorrência",
  CONTEST: "Concurso",
  AUCTION: "Leilão",
  COMPETITIVE_DIALOGUE: "Diálogo Competitivo",
  DIRECT_AWARD_ARTICLE_75: "Dispensa Art. 75",
  SOLE_SOURCE: "Inexigibilidade",
  ACCREDITATION: "Credenciamento",
};

/** O achado como a tela o usa: no DOCX não há página. */
function achado<T, R>(item: AchadoApi<T> | undefined, converter: (valor: T) => R): Achado<R> | null {
  return item ? { valor: converter(item.value), pagina: item.page ?? null, trecho: item.excerpt } : null;
}

const igual = <T,>(valor: T) => valor;

export function mapearLeitura(item: LeituraApi): LeituraDoDocumento {
  return {
    textoDisponivel: item.textAvailable,
    texto: item.textAvailable ? item.text : "",
    // O tipo que esta versão da tela não conhece fica sem sugestão.
    tipo: item.recognizedType ? (tipos[item.recognizedType] ?? null) : null,
    especie: item.pieceKind ? especies[item.pieceKind] : null,
    data: achado(item.documentDate, igual),
    numero: achado(item.processNumber, igual),
    descricao: achado(item.description, igual),
    objetoDaDemanda: achado(item.demandObject, igual),
    secretaria: achado(item.department, (departamento) => ({ id: departamento.id, nome: departamento.name })),
    natureza: achado(item.nature, igual),
    valor: achado(item.estimatedValue, (valor) => Number(valor)),
    fundamento: achado(item.legalBasis, igual),
    modalidade: achado(item.citedModality, (valor) => modalidades[valor]),
  };
}

/** Lê o arquivo sem guardar: só PDF e DOCX, até 20 MB, como o envio. */
export async function lerDocumento(arquivo: File): Promise<LeituraDoDocumento> {
  const corpo = new FormData();
  corpo.append("file", arquivo);
  return mapearLeitura(await requisicaoProtegida<LeituraApi>("/external-readings", { method: "POST", body: corpo }));
}
