import "client-only";
import { baixarProtegido, requisicaoProtegida } from "@/lib/api/auth-client";
import type { components } from "@/lib/api/gerado/v1";
import type {
  ArquivoDoDespacho,
  PropostaDaSugestaoDeArquivamento,
  SugestaoDeArquivamento,
  SugestaoRedigidaPelaIa,
} from "@/lib/types";

/**
 * O despacho de sugestão de arquivamento (ADR-123 do back-end): com o caminho
 * Recomeçar escolhido, a plataforma propõe o texto com os vícios item a item;
 * o servidor revisa e confirma. Cada confirmação é uma versão nova, com o PDF
 * e o DOCX impressos.
 */

type PropostaApi = components["schemas"]["ArchiveSuggestionProposalResponse"];
type SugestaoApi = components["schemas"]["ArchiveSuggestionResponse"];
type RedacaoApi = components["schemas"]["ArchiveSuggestionDraftResponse"];

function doProcesso(processoId: string, final: string): string {
  return `/procurement-processes/${encodeURIComponent(processoId)}/${final}`;
}

const ORDEM: Record<ArquivoDoDespacho["formato"], number> = { PDF: 0, DOCX: 1 };

export function paraSugestao(item: SugestaoApi): SugestaoDeArquivamento {
  return {
    id: item.id,
    versao: item.version,
    texto: item.body,
    vicios: item.openFindings,
    criadoPor: item.createdBy,
    criadoEm: item.createdAt,
    // O PDF primeiro: é o que circula nos autos; o DOCX é para quem ainda vai mexer.
    arquivos: item.files
      .map(
        (arquivo): ArquivoDoDespacho => ({
          formato: arquivo.format === "DOCX" ? "DOCX" : "PDF",
          nomeDoArquivo: arquivo.fileName,
          tamanho: arquivo.byteSize,
          sha256: arquivo.sha256,
        }),
      )
      .sort((a, b) => ORDEM[a.formato] - ORDEM[b.formato]),
  };
}

/** O texto proposto, com os vícios e a última versão; não grava. */
export async function propostaDaSugestaoDeArquivamento(processoId: string): Promise<PropostaDaSugestaoDeArquivamento> {
  const proposta = await requisicaoProtegida<PropostaApi>(doProcesso(processoId, "archive-suggestion/proposal"));
  return {
    texto: proposta.text,
    vicios: proposta.openFindings,
    versao: proposta.version,
    ...(proposta.warning ? { avisoDoSigilo: proposta.warning } : {}),
  };
}

/**
 * A IA redige os itens 3 e 6 (ADR-124 do back-end). Só com a ciência: os
 * vícios, o quadro e a nota vão, mascarados, à IA de um terceiro. Toda citação
 * vem com a origem conferida; o item em que a IA errou fica com o texto
 * proposto, e o motivo vem junto. Nada é gravado.
 */
export async function redigirSugestaoDeArquivamentoComIa(processoId: string): Promise<SugestaoRedigidaPelaIa> {
  const redacao = await requisicaoProtegida<RedacaoApi>(doProcesso(processoId, "archive-suggestion/draft"), {
    method: "POST",
    body: JSON.stringify({ acknowledged: true }),
  });
  return {
    texto: redacao.text,
    vicios: redacao.openFindings,
    versao: redacao.version,
    ...(redacao.warning ? { avisoDoSigilo: redacao.warning } : {}),
    itens: redacao.sections.map((secao) => ({
      item: secao.item === 6 ? 6 : 3,
      redigido: secao.drafted,
      motivo: secao.reason ?? null,
      ...(secao.notice ? { aviso: secao.notice } : {}),
      ...(secao.lines.length > 0
        ? { orientacoes: secao.lines.map((linha) => ({ texto: linha.text, origens: linha.sources })) }
        : {}),
      citacoes: secao.citations.map((citacao) => ({ texto: citacao.text, origem: citacao.origin })),
    })),
    enviados: redacao.sentFindings,
    chamadas: redacao.calls,
  };
}

/** As versões confirmadas, da mais nova para a mais antiga. */
export async function listarSugestoesDeArquivamento(processoId: string): Promise<SugestaoDeArquivamento[]> {
  const itens = await requisicaoProtegida<SugestaoApi[]>(doProcesso(processoId, "archive-suggestions"));
  return itens.map(paraSugestao);
}

/**
 * Confirma o texto: o servidor grava a versão seguinte e imprime o PDF e o
 * DOCX. A versão esperada é a última que a tela leu; se outra confirmação
 * passou antes, o servidor recusa (412). Marcador sem preencher também é recusado.
 */
export async function confirmarSugestaoDeArquivamento(
  processoId: string,
  texto: string,
  versaoEsperada: number,
  cienteDoSigilo: boolean,
): Promise<SugestaoDeArquivamento> {
  return paraSugestao(
    await requisicaoProtegida<SugestaoApi>(doProcesso(processoId, "archive-suggestions"), {
      method: "POST",
      body: JSON.stringify({ text: texto, expectedVersion: versaoEsperada, confidentialAcknowledged: cienteDoSigilo }),
    }),
  );
}

/** Os bytes de um arquivo de uma versão, autenticados. */
export function baixarSugestaoDeArquivamento(processoId: string, versao: number, formato: "PDF" | "DOCX") {
  return baixarProtegido(doProcesso(processoId, `archive-suggestions/${versao}/file?format=${formato}`));
}
