import type { ReactNode } from "react"

/**
 * O título da página, no topo do conteúdo (§163).
 *
 * Substitui a barra superior, que mostrava o título de cada rota: agora é a
 * página que diz o que ela é, com a ação principal ao lado. `oculto` deixa o
 * título só para o leitor de tela, nas telas que já abrem com o nome do que
 * mostram (a capa do processo, o editor).
 */
export function TituloDaPagina({
  titulo,
  descricao,
  oculto = false,
  children,
}: {
  titulo: string
  descricao?: ReactNode
  oculto?: boolean
  /** As ações da página, à direita do título. */
  children?: ReactNode
}) {
  if (oculto) return <h1 className="sr-only">{titulo}</h1>
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3 lg:mb-6">
      <div className="min-w-0">
        <h1 className="m-0 font-display text-2xl font-extrabold tracking-tight text-text-1">{titulo}</h1>
        {descricao && <p className="m-0 mt-1 max-w-3xl text-md text-text-3">{descricao}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  )
}
