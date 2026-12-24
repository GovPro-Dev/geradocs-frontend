import "client-only";
import { requisicaoProtegida } from "@/lib/api/auth-client";
import type { components } from "@/lib/api/gerado/v1";

/**
 * As buscas de preço que o servidor da API fez para os itens do processo (§188; ADR-173 do back-end).
 *
 * <p>A própria busca grava o critério: a tela só lê. A busca sem nenhum preço também fica, porque prova que se
 * procurou.
 */

type BuscaApi = components["schemas"]["Search"];

export interface BuscaRealizada {
  itemId: string;
  item: string;
  /** O código da base no servidor da API. */
  base: string;
  /** O nome da base, como o servidor o escreve. */
  fonte: string;
  catalogo: "MATERIAL" | "SERVICE" | null;
  /** O código do catálogo ou, na busca por texto, as palavras. */
  procurado: string;
  uf: string | null;
  esfera: string | null;
  recorte: string | null;
  /** AAAA-MM-DD. */
  de: string;
  ate: string;
  situacao: string;
  achados: number;
  /** Nulo se a pessoa saiu do cadastro. */
  quem: string | null;
  em: string;
}

const buscaDaApi = (busca: BuscaApi): BuscaRealizada => ({
  itemId: busca.itemId,
  item: busca.item,
  base: busca.source,
  fonte: busca.sourceLabel,
  catalogo: busca.catalogKind === "MATERIAL" || busca.catalogKind === "SERVICE" ? busca.catalogKind : null,
  procurado: busca.query,
  uf: busca.uf ?? null,
  esfera: busca.sphere ?? null,
  recorte: busca.scope ?? null,
  de: busca.from,
  ate: busca.to,
  situacao: busca.state,
  achados: busca.found,
  quem: busca.searchedBy ?? null,
  em: busca.searchedAt,
});

/** As buscas do processo, da mais recente à mais antiga. */
export async function listarBuscasRealizadas(processoId: string): Promise<BuscaRealizada[]> {
  const resposta = await requisicaoProtegida<components["schemas"]["PriceSearchHistoryResponse"]>(
    `/procurement-processes/${encodeURIComponent(processoId)}/price-research/searches`,
  );
  return resposta.searches.map(buscaDaApi);
}
