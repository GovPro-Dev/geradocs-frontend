import { Tag } from "@/components/ui"
import { encerraOProcesso, ROTULO_DO_DESFECHO } from "@/lib/dominio"
import { formatData } from "@/lib/format"
import type { Processo } from "@/lib/types"

/**
 * A situação diante do arquivamento sugerido ao lado da situação do processo.
 * "Arquivamento sugerido" (ADR-123 do back-end): há despacho de sugestão
 * confirmado depois da última decisão; não trava nada. Fora dela, o último
 * registro vigente da decisão da autoridade (ADR-125): arquivado, revogado ou
 * anulado, que encerram, ou o retorno para saneamento. Na capa, com a data.
 */
export function ArquivamentoSugerido({
  processo,
  comData = false,
}: {
  processo: Pick<Processo, "arquivamentoSugeridoEm" | "decisaoDaAutoridade">
  comData?: boolean
}) {
  const desde = processo.arquivamentoSugeridoEm
  if (desde) {
    return (
      <span title={`Despacho de sugestão de arquivamento desde ${formatData(desde)}`}>
        <Tag tone="danger">{comData ? `Arquivamento sugerido em ${formatData(desde)}` : "Arquivamento sugerido"}</Tag>
      </span>
    )
  }
  const decisao = processo.decisaoDaAutoridade
  if (!decisao) return null
  const rotulo = ROTULO_DO_DESFECHO[decisao.desfecho]
  return (
    <span title={`Decisão da autoridade registrada em ${formatData(decisao.registradaEm)}`}>
      <Tag tone={encerraOProcesso(decisao.desfecho) ? "neutral" : "warning"}>
        {comData ? `${rotulo} em ${formatData(decisao.registradaEm)}` : rotulo}
      </Tag>
    </span>
  )
}
