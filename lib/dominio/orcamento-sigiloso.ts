import type { TipoDocumento } from "@/lib/types"

/** O orçamento sigiloso do art. 24 da Lei 14.133/21 (§175; ADR-160 do back-end). */

/** O que o servidor da API aceita na justificativa. */
export const LIMITE_DA_JUSTIFICATIVA_DO_SIGILO = 1000

/** Os documentos que saem do órgão para o fornecedor. O ETP e a Cotação ficam nos autos, com o valor. */
const PARA_O_FORNECEDOR: readonly TipoDocumento[] = ["TR", "Edital", "Aviso"]

export function documentoSemOrcamento(tipo: TipoDocumento | null | undefined, sigiloso: boolean | undefined): boolean {
  return sigiloso === true && tipo != null && PARA_O_FORNECEDOR.includes(tipo)
}

/** O texto da estimativa do valor no documento que não leva o orçamento. */
export const TEXTO_DO_ORCAMENTO_SIGILOSO =
  "O orçamento estimado desta contratação é sigiloso, nos termos do art. 24 da Lei nº 14.133/2021, com a"
  + " justificativa nos autos. A memória de cálculo e os documentos de suporte da pesquisa de preços constam do"
  + " processo e estão à disposição dos órgãos de controle interno e externo."
