import { Tag } from "@/components/ui"
import { formatData } from "@/lib/format"
import type { Processo } from "@/lib/types"

/**
 * "Arquivamento sugerido" ao lado da situação do processo (ADR-123 do
 * back-end): há despacho de sugestão de arquivamento confirmado. É só a
 * situação: não trava nada. Na capa, com a data da primeira versão.
 */
export function ArquivamentoSugerido({
  processo,
  comData = false,
}: {
  processo: Pick<Processo, "arquivamentoSugeridoEm">
  comData?: boolean
}) {
  const desde = processo.arquivamentoSugeridoEm
  if (!desde) return null
  return (
    <span title={`Despacho de sugestão de arquivamento desde ${formatData(desde)}`}>
      <Tag tone="danger">{comData ? `Arquivamento sugerido em ${formatData(desde)}` : "Arquivamento sugerido"}</Tag>
    </span>
  )
}
