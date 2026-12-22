import type { ReactNode } from "react"

/**
 * Itens do mesmo tipo num cartão só, em linhas separadas por um fio (§163).
 *
 * É o padrão de toda lista do sistema. Cartões separados ficam para o que não é
 * lista: opções para escolher e assuntos diferentes. O respiro da linha é da
 * lista, e não do item, para que todas tenham a mesma medida.
 */
export function Lista({
  como: Tag = "ul",
  dentro = false,
  rotulo,
  className = "",
  children,
}: {
  /** `ol` quando a ordem importa; `div` quando os itens são `article`. */
  como?: "ul" | "ol" | "div"
  /** A lista está dentro de outro cartão: moldura e respiro menores. */
  dentro?: boolean
  rotulo?: string
  className?: string
  children: ReactNode
}) {
  return (
    <Tag
      aria-label={rotulo}
      className={`m-0 list-none divide-y divide-border-soft border border-border bg-surface p-0 ${
        dentro ? "rounded-lg *:px-3.5 *:py-2.5" : "rounded-card *:px-5 *:py-3.5"
      } ${className}`}
    >
      {children}
    </Tag>
  )
}
