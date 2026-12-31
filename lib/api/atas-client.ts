import "client-only";
import { requisicaoProtegida } from "@/lib/api/auth-client";
import type { AtaVigente } from "@/lib/api/busca-de-precos-client";
import type { components } from "@/lib/api/gerado/v1";

/**
 * As compras do próprio órgão e as Atas que viram alternativa no ETP (§182; ADR-167 do back-end).
 *
 * <p>O órgão, o preço, a Ata e os avisos saem do PNCP pelo servidor da API. A tela diz só qual preço da busca e,
 * se souber, em qual Ata ele está.
 */

type CnpjsApi = components["schemas"]["OwnBuyersResponse"];
type OrigemApi = components["schemas"]["AlternativeSourceResponse"];

export interface CompradorDoOrgao {
  cnpj: string;
  /** Nulo enquanto o servidor não leu compra deste CNPJ. */
  nome: string | null;
  compras: number;
}

export interface CnpjsDoOrgao {
  informados: CompradorDoOrgao[];
  /** Os órgãos do município de referência. Nenhum vem marcado. */
  sugestoes: CompradorDoOrgao[];
  maximo: number;
}

export interface ItemDaOrigem {
  itemId: string;
  registro: string;
  descricao: string;
  unidade: string | null;
  preco: number;
  quantidade: number | null;
  /** Quanto o órgão pode pedir por adesão neste registro. Nulo quando não é adesão ou não dá para dizer. */
  limite: number | null;
  /** Nula enquanto não se sabe em qual Ata da compra o item está. */
  ata: (AtaVigente & { situacao: string }) | null;
}

export interface AvisoDaAlternativa {
  codigo: string;
  texto: string;
  itemId: string | null;
  /** O lembrete da lei, que não é o que conferir nesta compra. */
  lembrete: boolean;
}

/** De onde saiu uma alternativa de mercado que nasceu de uma compra do PNCP, como está hoje. */
export interface OrigemDaAlternativa {
  alternativaId: string;
  tipo: string;
  orgao: string;
  lugar: string | null;
  link: string | null;
  itens: ItemDaOrigem[];
  avisos: AvisoDaAlternativa[];
}

/** A tela só abre endereço `https`. */
const enderecoSeguro = (endereco: string) => (endereco.startsWith("https://") ? endereco : null);

const comprador = (valor: CnpjsApi["buyers"][number]): CompradorDoOrgao => ({
  cnpj: valor.cnpj,
  nome: valor.name ?? null,
  compras: valor.purchases,
});

const cnpjsDaApi = (resposta: CnpjsApi): CnpjsDoOrgao => ({
  informados: resposta.buyers.map(comprador),
  sugestoes: resposta.suggestions.map(comprador),
  maximo: resposta.max,
});

function origemDaApi(origem: OrigemApi): OrigemDaAlternativa {
  return {
    alternativaId: origem.alternativeId,
    tipo: origem.kind,
    orgao: origem.buyerName,
    lugar: [origem.city, origem.uf].filter(Boolean).join("/") || null,
    link: enderecoSeguro(origem.purchaseLink),
    itens: origem.items.map((item) => ({
      itemId: item.itemId,
      registro: item.recordId,
      descricao: item.description,
      unidade: item.unit ?? null,
      preco: item.unitPrice,
      quantidade: item.registeredQuantity ?? null,
      limite: item.limit ?? null,
      ata: item.ata
        ? {
            controle: item.ata.ataControlNumber,
            rotulo: item.ata.label,
            ate: item.ata.validUntil,
            link: enderecoSeguro(item.ata.link),
            situacao: item.ata.status,
          }
        : null,
    })),
    avisos: origem.notices.map((aviso) => ({
      codigo: aviso.code,
      texto: aviso.text,
      itemId: aviso.itemId ?? null,
      lembrete: aviso.level === "INFO",
    })),
  };
}

/** Os CNPJs com que a entidade da sessão compra, e os do município como sugestão. */
export async function lerCnpjsDoOrgao(): Promise<CnpjsDoOrgao> {
  return cnpjsDaApi(await requisicaoProtegida<CnpjsApi>("/price-search/own-buyers"));
}

/** Troca a lista inteira. Qualquer servidor da entidade pode. */
export async function salvarCnpjsDoOrgao(cnpjs: string[]): Promise<CnpjsDoOrgao> {
  return cnpjsDaApi(
    await requisicaoProtegida<CnpjsApi>("/price-search/own-buyers", { method: "PUT", body: JSON.stringify({ cnpjs }) }),
  );
}

/** De onde saiu cada alternativa do processo que nasceu de uma compra, com os avisos de hoje. */
export async function listarOrigensDasAlternativas(processoId: string): Promise<OrigemDaAlternativa[]> {
  const origens = await requisicaoProtegida<OrigemApi[]>(
    `/procurement-processes/${encodeURIComponent(processoId)}/alternative-sources`,
  );
  return origens.map(origemDaApi);
}

/**
 * Põe a compra de um preço da busca nas alternativas do ETP. Se ela já está lá, soma o item ou define a Ata: repetir
 * o pedido não duplica.
 *
 * @param ata a Ata em que o item está; nula quando ainda não se sabe
 */
export async function usarComoAlternativa(
  processoId: string,
  itemId: string,
  registro: string,
  ata: string | null,
): Promise<OrigemDaAlternativa> {
  return origemDaApi(
    await requisicaoProtegida<OrigemApi>(
      `/procurement-processes/${encodeURIComponent(processoId)}/items/${encodeURIComponent(itemId)}/similar-purchases/alternative`,
      { method: "POST", body: JSON.stringify({ recordId: registro, ...(ata ? { ataControlNumber: ata } : {}) }) },
    ),
  );
}
