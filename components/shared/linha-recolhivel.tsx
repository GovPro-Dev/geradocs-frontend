"use client"

import { useId, useState, type ReactNode } from "react"

import { IconChevronDown, IconChevronRight } from "@/components/ui/icons"

/** Acima disto, cada item vira uma linha que abre ao clicar (decisão 218). Até aqui, tudo fica à vista. */
export const MUITOS_ITENS = 3

/**
 * Um item de uma lista longa: o nome, a situação e o resumo na linha, e o resto ao abrir (decisão 218).
 *
 * <p>O conteúdo só é montado na primeira abertura, e depois fica montado: com oitenta itens a tela abre leve, e o que
 * foi digitado não se perde ao fechar.
 */
export function LinhaRecolhivel({
  titulo,
  resumo,
  etiqueta,
  abrir = false,
  children,
}: {
  titulo: string
  resumo?: string
  etiqueta?: ReactNode
  /** Abre a linha quando passa a ser verdade: o atalho que chegou, o rascunho recuperado. */
  abrir?: boolean
  children: ReactNode
}) {
  const [aberta, setAberta] = useState(abrir)
  const [pedido, setPedido] = useState(abrir)
  const [montada, setMontada] = useState(abrir)
  const conteudoId = useId()
  if (abrir !== pedido) {
    setPedido(abrir)
    if (abrir) setAberta(true)
  }
  if (aberta && !montada) setMontada(true)

  return (
    <>
      <div className="relative flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <div className="min-w-0 flex-1 basis-48">
          <h4 className="m-0 font-display text-sm font-bold text-text-1">
            <button
              type="button"
              aria-expanded={aberta}
              aria-controls={conteudoId}
              onClick={() => setAberta(!aberta)}
              // A linha inteira é o alvo do clique.
              className="flex cursor-pointer items-center gap-2 border-0 bg-transparent p-0 text-left font-display text-sm font-bold text-text-1 after:absolute after:inset-0"
            >
              {aberta ? <IconChevronDown size={14} /> : <IconChevronRight size={14} />}
              <span className="min-w-0 wrap-anywhere">{titulo}</span>
            </button>
          </h4>
          {resumo && <p className="m-0 mt-0.5 pl-5.5 text-xs text-text-3">{resumo}</p>}
        </div>
        {etiqueta}
      </div>
      <div id={conteudoId} hidden={!aberta} className="mt-2.5">
        {montada && children}
      </div>
    </>
  )
}
