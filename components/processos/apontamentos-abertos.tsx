import { Tag } from "@/components/ui"
import { apontamentosAbertosPorExtenso } from "@/lib/dominio/manifestacao"
import type { Processo } from "@/lib/types"

/**
 * "2 apontamentos abertos" ao lado da situação do processo, no painel e na
 * lista (ADR-120 do back-end). Em destaque, e dizendo quantos, quando algum
 * condiciona o seguimento. Sem apontamento aberto, nada aparece.
 */
export function ApontamentosAbertos({ processo }: { processo: Pick<Processo, "apontamentosAbertos"> }) {
  const abertos = processo.apontamentosAbertos
  if (!abertos || abertos.total === 0) return null
  const { total, condicionantes } = abertos
  if (condicionantes === 0) return <Tag tone="warning">{apontamentosAbertosPorExtenso(total)}</Tag>
  return (
    <Tag tone="violet">
      {apontamentosAbertosPorExtenso(total)} · {condicionantes === 1 ? "1 condiciona" : `${condicionantes} condicionam`}
    </Tag>
  )
}
