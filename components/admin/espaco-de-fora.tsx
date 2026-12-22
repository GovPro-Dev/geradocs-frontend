"use client"

import { Tag } from "@/components/ui"
import { useEspacoExterno } from "@/lib/api/hooks"
import { formatarMegabytes } from "@/lib/dominio"
import { formatarBytes } from "@/lib/format"

/**
 * O teto dos documentos feitos fora de uma entidade e o que já está ocupado
 * (ADR-106 do back-end).
 *
 * <p>Sem teto definido vale o padrão de 100 MB, e a tela diz isso em vez de
 * mostrar um traço. Define-se no Editar da entidade.
 */
export function EspacoDeFora({ entidadeId }: { entidadeId: string }) {
  const espaco = useEspacoExterno(entidadeId)
  if (espaco.isPending) return <span className="text-sm text-text-3">Carregando...</span>
  if (espaco.isError) return <span className="text-sm text-text-3">Indisponível</span>

  const atual = espaco.data
  return (
    <>
      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="font-mono text-sm text-text-1">{formatarMegabytes(atual.teto)}</span>
        {atual.teto === 0 ? (
          <Tag tone="neutral">Desligado</Tag>
        ) : (
          atual.restante === 0 && <Tag tone="warning">Cheio</Tag>
        )}
      </span>
      <span className="mt-0.5 block text-xs text-text-3">
        {atual.definido ? "" : "padrão · "}ocupado {formatarBytes(atual.ocupado)}
      </span>
    </>
  )
}
