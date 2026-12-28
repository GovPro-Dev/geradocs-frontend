import "client-only";
import { requisicaoProtegida } from "@/lib/api/auth-client";
import type { components } from "@/lib/api/gerado/v1";

/**
 * O valor da contratação, o orçamento sigiloso e os exemplos de mercado (§175; ADR-160 do back-end).
 *
 * <p>O valor é contado uma vez, no servidor da API: a capa, a dotação e os documentos leem daqui. A tela não
 * escolhe entre o declarado e o da pesquisa.
 */

type ValorApi = components["schemas"]["ContractValueResponse"];
type SigiloApi = components["schemas"]["ConfidentialBudgetResponse"];
type ExemplosApi = components["schemas"]["MarketExamplesResponse"];

/** De onde vem o valor que vale: a pesquisa completa, o declarado no processo, ou nenhum dos dois. */
export type OrigemDoValor = ValorApi["source"];

export interface ValorDaContratacao {
  valor: number;
  origem: OrigemDoValor;
  /** O valor é da pesquisa, e a Cotação ainda não foi concluída com ela (§189). */
  preliminar?: true;
}

export interface OrcamentoSigiloso {
  sigiloso: boolean;
  justificativa: string | null;
  autor: string | null;
  decididoEm: string | null;
}

export interface ExemplosDeMercado {
  quantidade: number;
  /** A introdução e a tabela, prontas para a seção; vazio sem nenhum exemplo. */
  texto: string;
}

const rota = (processoId: string) => `/procurement-processes/${encodeURIComponent(processoId)}`;

const sigiloDaApi = (resposta: SigiloApi): OrcamentoSigiloso => ({
  sigiloso: resposta.confidential,
  justificativa: resposta.reason ?? null,
  autor: resposta.author ?? null,
  decididoEm: resposta.decidedAt ?? null,
});

export async function consultarValorDaContratacao(processoId: string): Promise<ValorDaContratacao> {
  const resposta = await requisicaoProtegida<ValorApi>(`${rota(processoId)}/contract-value`);
  // Só o valor da pesquisa espera a conclusão da Cotação; o declarado não muda com ela.
  const preliminar = resposta.source === "PRICE_RESEARCH" && resposta.preliminary;
  return { valor: resposta.amount, origem: resposta.source, ...(preliminar ? { preliminar: true } : {}) };
}

export async function consultarOrcamentoSigiloso(processoId: string): Promise<OrcamentoSigiloso> {
  return sigiloDaApi(await requisicaoProtegida<SigiloApi>(`${rota(processoId)}/confidential-budget`));
}

/** Declara o sigilo, ou o retira com `null`. Quem decide é o servidor do órgão, com a justificativa dele. */
export async function decidirOrcamentoSigiloso(
  processoId: string,
  justificativa: string | null,
): Promise<OrcamentoSigiloso> {
  return sigiloDaApi(
    await requisicaoProtegida<SigiloApi>(
      `${rota(processoId)}/confidential-budget`,
      justificativa === null
        ? { method: "DELETE" }
        : { method: "PUT", body: JSON.stringify({ reason: justificativa }) },
    ),
  );
}

/** As contratações semelhantes que a pesquisa de preços achou, para o estudo de mercado do ETP. */
export async function consultarExemplosDeMercado(processoId: string): Promise<ExemplosDeMercado> {
  const resposta = await requisicaoProtegida<ExemplosApi>(`${rota(processoId)}/market-examples`);
  return { quantidade: resposta.count, texto: resposta.text };
}
