"use client"

import { useContext, useEffect, useId, useRef, useState, type ReactNode } from "react"

import { IconChevronDown, IconChevronRight } from "@/components/ui/icons"
import { useSomenteLeitura } from "@/components/shared/somente-leitura"
import { AbrirOBloco } from "@/lib/navegador/rascunho-local"
import { rolarAte } from "@/lib/navegador/rolar-ate"

/**
 * Um bloco da tela que nasce recolhido, com o resumo na linha (decisão 215).
 *
 * <p>Recolhido, o conteúdo continua montado e só não aparece: nada digitado se perde, e o que está dentro pode abrir o
 * bloco. Abrem sozinhos a pendência ({@link PendenciaDoBloco}), o rascunho da aba e o link com a âncora dele. Uma
 * vez aberto, só a pessoa fecha: resolver a pendência não some com o que ela está fazendo.
 */
export function BlocoRecolhivel({
  titulo,
  resumo,
  ancora,
  acao,
  abrir = false,
  children,
}: {
  titulo: string
  resumo: ReactNode
  /** O id do bloco, para chegar nele por link. */
  ancora?: string
  /** O que se faz sem precisar abrir. Recebe como abrir, para o botão que mostra algo dentro. */
  acao?: (abrirBloco: () => void) => ReactNode
  /** Mantém aberto enquanto for verdade: a edição em curso não pode ficar escondida. */
  abrir?: boolean
  children: ReactNode
}) {
  const [aberto, setAberto] = useState(abrir)
  // Fica aberto depois que a edição termina: a pessoa vê o que gravou.
  if (abrir && !aberto) setAberto(true)
  const conteudoId = useId()
  const raiz = useRef<HTMLElement>(null)
  // Uma função só por bloco: ela é dependência dos efeitos de quem está dentro.
  const [abrirBloco] = useState(() => () => setAberto(true))

  useEffect(() => {
    if (!ancora) return
    let parar = () => {}
    const conferir = () => {
      if (window.location.hash !== `#${ancora}` || raiz.current === null) return
      abrirBloco()
      parar()
      parar = rolarAte(raiz.current, "start")
    }
    conferir()
    window.addEventListener("hashchange", conferir)
    return () => {
      window.removeEventListener("hashchange", conferir)
      parar()
    }
  }, [ancora, abrirBloco])

  return (
    <section
      ref={raiz}
      id={ancora}
      aria-label={titulo}
      className="mt-4 scroll-mt-4 rounded-card border border-border bg-surface"
    >
      <div className="relative flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-5 py-4">
        <div className="min-w-0 flex-[1_1_220px]">
          <h2 className="m-0 font-display text-md font-bold text-text-1">
            <button
              type="button"
              aria-expanded={aberto}
              aria-controls={conteudoId}
              onClick={() => setAberto(!aberto)}
              // A linha inteira é o alvo do clique, sem outro botão por cima da ação ao lado.
              className="flex cursor-pointer items-center gap-2 border-0 bg-transparent p-0 text-left font-display text-md font-bold text-text-1 after:absolute after:inset-0"
            >
              {aberto ? <IconChevronDown size={16} /> : <IconChevronRight size={16} />}
              {titulo}
            </button>
          </h2>
          <p className="m-0 mt-0.5 pl-6 text-sm break-words text-text-3">{resumo}</p>
        </div>
        {acao && <div className="relative flex flex-wrap gap-2">{acao(abrirBloco)}</div>}
      </div>
      <div id={conteudoId} hidden={!aberto} className="border-t border-border-soft px-5 pt-4 pb-5">
        <AbrirOBloco.Provider value={abrirBloco}>{children}</AbrirOBloco.Provider>
      </div>
    </section>
  )
}

/** Abre o bloco quando aparece uma pendência dentro dele. Fora de um bloco, ou só para leitura, não faz nada. */
export function PendenciaDoBloco({ quando = true }: { quando?: boolean }) {
  const abrir = useContext(AbrirOBloco)
  const somenteLeitura = useSomenteLeitura()
  const deve = quando && !somenteLeitura
  useEffect(() => {
    if (deve) abrir?.()
  }, [deve, abrir])
  return null
}
