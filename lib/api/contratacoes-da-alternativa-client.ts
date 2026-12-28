import "client-only";
import { requisicaoProtegida } from "@/lib/api/auth-client";
import type { components } from "@/lib/api/gerado/v1";

/**
 * As contratações do PNCP ligadas a cada alternativa do estudo de mercado, e a faixa de preço delas (§189; ADR-179 do
 * back-end).
 *
 * <p>O preço, a data e a situação saem do PNCP pelo servidor da API. A tela diz só qual preço da busca e de que item.
 */

type PrecosApi = components["schemas"]["AlternativePricesResponse"];

export interface ContratacaoLigada {
  /** Nulo na compra de onde a alternativa nasceu: ela só sai com a alternativa. */
  id: string | null;
  itemId: string;
  item: string;
  registro: string;
  orgao: string;
  lugar: string | null;
  link: string | null;
  descricao: string;
  unidade: string | null;
  /** Nulo com o orçamento sigiloso. */
  preco: number | null;
  data: string;
  situacao: string;
  /** O item saiu da demanda: a contratação continua ligada e não conta na faixa. */
  foraDaDemanda: boolean;
}

export interface FaixaDePreco {
  itemId: string;
  item: string;
  unidade: string | null;
  /** Nulos com o orçamento sigiloso. */
  menor: number | null;
  maior: number | null;
  contratacoes: number;
}

export interface PrecosDaAlternativa {
  alternativaId: string;
  sigilo: boolean;
  contratacoes: ContratacaoLigada[];
  faixas: FaixaDePreco[];
}

function precosDaApi(precos: PrecosApi): PrecosDaAlternativa {
  return {
    alternativaId: precos.alternativeId,
    sigilo: precos.amountsHidden,
    contratacoes: precos.purchases.map((compra) => ({
      id: compra.id ?? null,
      itemId: compra.itemId,
      item: compra.item,
      registro: compra.recordId,
      orgao: compra.buyerName,
      lugar: [compra.city, compra.uf].filter(Boolean).join("/") || null,
      // A tela só abre endereço `https`.
      link: compra.purchaseLink.startsWith("https://") ? compra.purchaseLink : null,
      descricao: compra.description,
      unidade: compra.unit ?? null,
      preco: compra.unitPrice ?? null,
      data: compra.resultDate,
      situacao: compra.situation,
      foraDaDemanda: compra.outOfDemand,
    })),
    faixas: precos.ranges.map((faixa) => ({
      itemId: faixa.itemId,
      item: faixa.item,
      unidade: faixa.unit ?? null,
      menor: faixa.lowest ?? null,
      maior: faixa.highest ?? null,
      contratacoes: faixa.count,
    })),
  };
}

const doProcesso = (processoId: string) => `/procurement-processes/${encodeURIComponent(processoId)}`;

/** As contratações e as faixas de cada alternativa do processo, na ordem delas. */
export async function listarPrecosDasAlternativas(processoId: string): Promise<PrecosDaAlternativa[]> {
  return (await requisicaoProtegida<PrecosApi[]>(`${doProcesso(processoId)}/alternative-prices`)).map(precosDaApi);
}

/** Liga à alternativa a contratação de um preço da busca. Repetir o pedido não duplica. */
export async function ligarContratacao(
  processoId: string,
  alternativaId: string,
  itemId: string,
  registro: string,
): Promise<PrecosDaAlternativa> {
  return precosDaApi(
    await requisicaoProtegida<PrecosApi>(
      `${doProcesso(processoId)}/market-alternatives/${encodeURIComponent(alternativaId)}/purchases`,
      { method: "POST", body: JSON.stringify({ itemId, recordId: registro }) },
    ),
  );
}

export async function desligarContratacao(processoId: string, alternativaId: string, ligacaoId: string): Promise<void> {
  await requisicaoProtegida<void>(
    `${doProcesso(processoId)}/market-alternatives/${encodeURIComponent(alternativaId)}/purchases/${encodeURIComponent(ligacaoId)}`,
    { method: "DELETE" },
  );
}
