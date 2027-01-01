"use client"

import { useEffect, useId, useState, type ReactNode } from "react"

import { IconChevronDown, IconChevronRight } from "@/components/ui/icons"
import { AbrirOBloco } from "@/lib/navegador/rascunho-local"

/**
 * Uma seção de uma página que reúne vários assuntos (§163): o título, uma
 * linha dizendo o que é e, ao lado, a ação da seção. O `id` é a âncora que a
 * navegação da página e os atalhos de outras telas usam.
 *
 * <p>Com `recolhida`, nasce fechada (decisão 220): fica o título, a linha e a ação. Abre ao clicar, pela âncora no
 * endereço, pelo atalho da página e pelo rascunho que está dentro. O conteúdo continua montado: nada digitado se perde.
 */
export function SecaoDaPagina({
  id,
  titulo,
  descricao,
  acoes,
  recolhida = false,
  abrir = false,
  children,
}: {
  id: string
  titulo: string
  descricao?: ReactNode
  /** A ação da seção, no alto, e não no fim do conteúdo. */
  acoes?: ReactNode
  recolhida?: boolean
  /** Abre a seção quando passa a ser verdade: o formulário aberto pela ação, o rascunho recuperado. */
  abrir?: boolean
  children: ReactNode
}) {
  const [aberta, setAberta] = useState(!recolhida || abrir)
  const [pedido, setPedido] = useState(abrir)
  if (abrir !== pedido) {
    setPedido(abrir)
    if (abrir) setAberta(true)
  }
  // Uma função só por seção: ela é dependência dos efeitos de quem está dentro.
  const [abrirSecao] = useState(() => () => setAberta(true))
  const conteudoId = useId()
  const tituloId = `titulo-${id}`

  useEffect(() => {
    const conferir = () => {
      if (window.location.hash === `#${id}`) abrirSecao()
    }
    conferir()
    window.addEventListener("hashchange", conferir)
    return () => window.removeEventListener("hashchange", conferir)
  }, [id, abrirSecao])

  return (
    // A margem de rolagem deixa o título abaixo da navegação fixa da página.
    <section
      id={id}
      aria-labelledby={tituloId}
      className={recolhida ? "scroll-mt-20 rounded-card border border-border bg-surface px-5 py-4" : "scroll-mt-20"}
    >
      <div className={`relative flex flex-wrap items-end justify-between gap-3 ${!aberta ? "" : recolhida ? "mb-4 border-b border-border-soft pb-4" : "mb-3"}`}>
        <div className={recolhida ? "min-w-0 flex-[1_1_220px]" : "min-w-0"}>
          <h2
            id={tituloId}
            className={`m-0 font-display font-bold text-text-1 ${recolhida ? "text-md" : "text-xl tracking-heading"}`}
          >
            {recolhida ? (
              <button
                type="button"
                aria-expanded={aberta}
                aria-controls={conteudoId}
                onClick={() => setAberta(!aberta)}
                // A linha inteira é o alvo do clique.
                className="flex cursor-pointer items-center gap-2 border-0 bg-transparent p-0 text-left font-display text-md font-bold text-text-1 after:absolute after:inset-0"
              >
                {aberta ? <IconChevronDown size={16} /> : <IconChevronRight size={16} />}
                {titulo}
              </button>
            ) : (
              titulo
            )}
          </h2>
          {descricao && (
            <p className={`m-0 mt-1 max-w-3xl text-text-3 ${recolhida ? "pl-6 text-sm" : "text-base"}`}>{descricao}</p>
          )}
        </div>
        {acoes && <div className="relative flex flex-wrap items-center gap-2">{acoes}</div>}
      </div>
      <div id={conteudoId} hidden={!aberta}>
        <AbrirOBloco.Provider value={abrirSecao}>{children}</AbrirOBloco.Provider>
      </div>
    </section>
  )
}
