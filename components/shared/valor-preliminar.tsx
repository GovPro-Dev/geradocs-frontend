"use client"

import { Tag } from "@/components/ui"
import { useValorDaContratacao } from "@/lib/api/hooks"

/**
 * A marca do valor da pesquisa de preços que a Cotação ainda não concluiu, ou que mudou depois de concluída (§199).
 *
 * <p>Só informa. A frase serve aos dois casos: não diz que a Cotação não foi concluída, porque ela pode ter sido.
 * A forma `compacta` é a etiqueta, para onde a frase inteira já está na mesma tela.
 */
export function ValorPreliminar({ compacta = false }: { compacta?: boolean }) {
  if (compacta) return <Tag tone="warning">Valor Preliminar</Tag>
  return (
    <span className="mt-0.5 block text-xs font-normal text-tint-warning-fg">
      Valor preliminar: falta concluir a Cotação com estes preços.
    </span>
  )
}

/** A mesma marca ao lado do valor da contratação, quando é o da pesquisa que vale no processo. */
export function ContratacaoPreliminar({ processoId, compacta }: { processoId: string; compacta?: boolean }) {
  const valor = useValorDaContratacao(processoId)
  return valor.data?.preliminar ? <ValorPreliminar compacta={compacta ?? false} /> : null
}
