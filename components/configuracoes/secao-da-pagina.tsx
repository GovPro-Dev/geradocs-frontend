import type { ReactNode } from "react"

/**
 * Uma seção de uma página que reúne vários assuntos (§163): o título, uma
 * linha dizendo o que é e, ao lado, a ação da seção. O `id` é a âncora que a
 * navegação da página e os atalhos de outras telas usam.
 */
export function SecaoDaPagina({
  id,
  titulo,
  descricao,
  acoes,
  children,
}: {
  id: string
  titulo: string
  descricao?: ReactNode
  /** A ação da seção, no alto, e não no fim do conteúdo. */
  acoes?: ReactNode
  children: ReactNode
}) {
  const tituloId = `titulo-${id}`
  return (
    // A margem de rolagem deixa o título abaixo da navegação fixa da página.
    <section id={id} aria-labelledby={tituloId} className="scroll-mt-20">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 id={tituloId} className="m-0 font-display text-xl font-bold tracking-heading text-text-1">
            {titulo}
          </h2>
          {descricao && <p className="m-0 mt-1 max-w-3xl text-base text-text-3">{descricao}</p>}
        </div>
        {acoes && <div className="flex flex-wrap items-center gap-2">{acoes}</div>}
      </div>
      {children}
    </section>
  )
}
