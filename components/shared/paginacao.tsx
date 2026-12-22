import { IconChevronLeft, IconChevronRight } from "@/components/ui/icons"
import { paginasVisiveis } from "@/lib/dominio"

const BOTAO =
  "flex h-7.5 min-w-7.5 cursor-pointer items-center justify-center rounded-sm border border-border px-1.5 text-base font-semibold transition-colors"

/**
 * O paginador das listas: anterior, próxima, a primeira, a última e as
 * vizinhas da página atual. Com uma página só, não aparece.
 */
export function Paginacao({
  pagina,
  totalPaginas,
  onPagina,
}: {
  pagina: number
  totalPaginas: number
  onPagina: (pagina: number) => void
}) {
  if (totalPaginas <= 1) return null
  const naPrimeira = pagina <= 1
  const naUltima = pagina >= totalPaginas
  return (
    <nav aria-label="Páginas" className="flex flex-wrap items-center gap-1.5">
      <button
        type="button"
        aria-label="Página anterior"
        aria-disabled={naPrimeira}
        onClick={() => !naPrimeira && onPagina(pagina - 1)}
        className={`${BOTAO} bg-surface text-text-3 ${naPrimeira ? "cursor-default opacity-40" : "hover:bg-ice"}`}
      >
        <IconChevronLeft size={14} />
      </button>
      {paginasVisiveis(pagina, totalPaginas).map((marca) =>
        typeof marca === "number" ? (
          <button
            key={marca}
            type="button"
            aria-label={`Página ${marca}`}
            aria-current={marca === pagina ? "page" : undefined}
            onClick={() => onPagina(marca)}
            className={`${BOTAO} ${marca === pagina ? "bg-navy text-surface" : "bg-surface text-text-3 hover:bg-ice"}`}
          >
            {marca}
          </button>
        ) : (
          <span key={marca} aria-hidden className="px-0.5 text-base text-text-muted">
            …
          </span>
        ),
      )}
      <button
        type="button"
        aria-label="Próxima página"
        aria-disabled={naUltima}
        onClick={() => !naUltima && onPagina(pagina + 1)}
        className={`${BOTAO} bg-surface text-text-3 ${naUltima ? "cursor-default opacity-40" : "hover:bg-ice"}`}
      >
        <IconChevronRight size={14} />
      </button>
    </nav>
  )
}
