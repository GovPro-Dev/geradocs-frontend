import type { ReactNode } from "react"

/**
 * O cartão das seções que se editam (§163): os campos à esquerda e, à direita,
 * o que eles produzem ou com o que se comparam. As duas colunas têm a mesma
 * altura e a mesma largura em todas as seções da página.
 */
export function CartaoComLateral({ children, lateral }: { children: ReactNode; lateral: ReactNode }) {
  return (
    <div className="grid grid-cols-1 rounded-card border border-border bg-surface lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="p-5">{children}</div>
      <div className="flex flex-col justify-center rounded-b-card border-t border-border bg-ice p-5 lg:rounded-l-none lg:rounded-r-card lg:border-t-0 lg:border-l">
        {lateral}
      </div>
    </div>
  )
}
