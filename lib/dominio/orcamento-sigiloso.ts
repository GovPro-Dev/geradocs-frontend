import type { TipoDocumento } from "@/lib/types"

/** O orçamento sigiloso do art. 24 da Lei 14.133/21 (§175; ADR-160 do back-end). */

/** O que o servidor da API aceita na justificativa. */
export const LIMITE_DA_JUSTIFICATIVA_DO_SIGILO = 1000

/**
 * Os documentos que saem do órgão para o fornecedor, com a minuta do contrato, que vai anexa ao edital. O ETP e a
 * Cotação ficam nos autos, com o valor.
 */
const PARA_O_FORNECEDOR: readonly TipoDocumento[] = ["TR", "Edital", "Aviso", "Contrato"]

export function documentoSemOrcamento(tipo: TipoDocumento | null | undefined, sigiloso: boolean | undefined): boolean {
  return sigiloso === true && tipo != null && PARA_O_FORNECEDOR.includes(tipo)
}

/** O lembrete no alto do editor. Só o contrato sai sem o bloco: assinado, ele leva o valor da proposta vencedora. */
export function lembreteDoSigilo(tipo: TipoDocumento | null | undefined): string {
  return tipo === "Contrato"
    ? "Orçamento sigiloso (Art. 24): não cite o valor estimado. A minuta sai como anexo do edital."
    : "Orçamento sigiloso (Art. 24): não cite valores aqui. A versão gerada leva o bloco que informa o sigilo."
}

/**
 * O servidor recusou o despacho porque o texto cita valor em dinheiro com o orçamento sigiloso: a pessoa tira o valor
 * ou confirma mesmo assim. Nada fica à espera de outra pessoa.
 */
export function pedeCienciaDoSigilo(erro: unknown): boolean {
  return erro instanceof Error && /sigilos[oa].*confirme mesmo assim/i.test(erro.message)
}

/** O texto da estimativa do valor no documento que não leva o orçamento. */
export const TEXTO_DO_ORCAMENTO_SIGILOSO =
  "O orçamento estimado desta contratação é sigiloso, nos termos do art. 24 da Lei nº 14.133/2021, com a"
  + " justificativa nos autos. A memória de cálculo e os documentos de suporte da pesquisa de preços constam do"
  + " processo e estão à disposição dos órgãos de controle interno e externo."
