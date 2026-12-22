"use client"

import { Tag } from "@/components/ui"
import { useTetoDeIa } from "@/lib/api/hooks"
import { formatBRL } from "@/lib/format"

/**
 * O teto mensal de IA de uma entidade e o gasto do mês (ADR-064 do back-end).
 *
 * <p>Sem teto definido a entidade não consegue gerar com IA. Por isso o estado
 * "sem teto" não é um traço: diz o que acontece. Define-se no Editar da entidade.
 */
export function TetoDeIa({ entidadeId }: { entidadeId: string }) {
  const teto = useTetoDeIa(entidadeId)
  if (teto.isPending) return <span className="text-sm text-text-3">Carregando...</span>
  if (teto.isError) return <span className="text-sm text-text-3">Indisponível</span>

  const atual = teto.data
  if (!atual.definido || atual.teto === undefined) {
    return (
      <>
        <Tag tone="warning">Sem teto</Tag>
        <span className="mt-0.5 block text-xs text-text-3">A IA fica indisponível até definir.</span>
      </>
    )
  }
  return (
    <>
      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="font-mono text-sm text-text-1">{formatBRL(atual.teto)}</span>
        {!atual.disponivel && <Tag tone="warning">{atual.teto === 0 ? "Desligada" : "Esgotado"}</Tag>}
      </span>
      <span className="mt-0.5 block text-xs text-text-3">gasto {formatBRL(atual.gasto)} neste mês</span>
    </>
  )
}
