import "client-only"
import { requisicaoProtegida } from "@/lib/api/auth-client"
import type { components } from "@/lib/api/gerado/v1"
import { DA_API } from "@/lib/api/reaproveitamento-client"
import type { CampoDaCondicao, CondicaoDaCompra } from "@/lib/dominio/pesquisa-direta"

/** As condições da compra que os documentos do processo já dizem (ADR-165 do back-end, §180). */

type CondicaoApi = components["schemas"]["PurchaseConditionResponse"]

const CAMPOS: Record<CondicaoApi["field"], CampoDaCondicao> = {
  DELIVERY_PLACE: "localDeEntrega",
  DELIVERY_DEADLINE: "prazoDeEntrega",
  PAYMENT: "pagamento",
  WARRANTY: "garantia",
}

/** O local, o prazo, o pagamento e a garantia já escritos, com o documento de onde vieram. */
export async function lerCondicoesDaCompra(processoId: string): Promise<CondicaoDaCompra[]> {
  const condicoes = await requisicaoProtegida<CondicaoApi[]>(
    `/procurement-processes/${encodeURIComponent(processoId)}/purchase-conditions`,
  )
  return condicoes.map((condicao) => ({
    campo: CAMPOS[condicao.field],
    texto: condicao.value,
    // Sem documento, é o prazo pedido no DFD. O arquivo feito fora entra pelo texto inteiro, sem seção.
    origem: `Do ${condicao.documentType ? DA_API[condicao.documentType] : "DFD"}${
      condicao.sectionTitle ? `, "${condicao.sectionTitle}"` : ""
    }. Confira.`,
  }))
}
