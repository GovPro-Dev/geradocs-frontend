"use client"

import { useEffect, useId, useRef, useState } from "react"

import { IconHelp } from "@/components/ui/icons"
import { SIGLAS } from "@/lib/siglas/siglas"

/** O significado das siglas, no pé do menu e à mão em qualquer tela (decisão 220). Fecha no Esc e no clique fora. */
export function SiglasDoMenu() {
  const [aberto, setAberto] = useState(false)
  const raiz = useRef<HTMLDivElement>(null)
  const botao = useRef<HTMLButtonElement>(null)
  const quadroId = useId()

  useEffect(() => {
    if (!aberto) return
    const sairDele = (evento: PointerEvent) => {
      if (evento.target instanceof Node && !raiz.current?.contains(evento.target)) setAberto(false)
    }
    const teclar = (evento: KeyboardEvent) => {
      if (evento.key !== "Escape") return
      setAberto(false)
      botao.current?.focus()
    }
    document.addEventListener("pointerdown", sairDele)
    document.addEventListener("keydown", teclar)
    return () => {
      document.removeEventListener("pointerdown", sairDele)
      document.removeEventListener("keydown", teclar)
    }
  }, [aberto])

  return (
    <div ref={raiz} className="relative shrink-0 px-3 pb-2">
      <button
        ref={botao}
        type="button"
        aria-expanded={aberto}
        aria-controls={aberto ? quadroId : undefined}
        onClick={() => setAberto(!aberto)}
        className="flex w-full cursor-pointer items-center gap-2.5 rounded-md border-0 bg-transparent px-2.5 py-2 text-left text-sm font-medium text-on-dark-55 transition-colors hover:bg-on-dark-fill hover:text-on-dark"
      >
        <IconHelp size={16} /> O Que Dizem as Siglas
      </button>
      {aberto && (
        <div
          id={quadroId}
          role="region"
          aria-label="Significado das siglas"
          // Rola por dentro, e por isso recebe o foco do teclado.
          tabIndex={0}
          className="absolute inset-x-2 bottom-full z-20 mb-1 max-h-96 overflow-y-auto rounded-xl border border-border bg-surface px-3.5 py-3 shadow-knob"
        >
          <dl className="m-0 flex flex-col gap-2.5">
            {SIGLAS.map(({ sigla, nome, explicacao }) => (
              <div key={sigla}>
                <dt className="text-sm font-bold text-text-1">{sigla}</dt>
                <dd className="m-0 text-sm text-text-2">{nome}</dd>
                {explicacao && <dd className="m-0 text-xs text-text-3">{explicacao}</dd>}
              </div>
            ))}
          </dl>
        </div>
      )}
    </div>
  )
}
