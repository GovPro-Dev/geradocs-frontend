"use client"

import { createContext, useContext, useEffect, useRef } from "react"

import { Button } from "@/components/ui"

/**
 * Os próximos passos de quem tem poucos preços (§199): buscar no país todo ou pedir a fornecedores. E o caminho do
 * achado da conferência aos preços do item.
 *
 * <p>A busca, o pedido e os preços ficam em outras seções da Cotação. Quem sabe trocar de seção é o editor, que grava o que foi
 * digitado ao sair dela: ele diz aqui como ir, e a seção de chegada lê aqui a que veio. Fora do editor da Cotação, e com
 * o processo encerrado, não há para onde ir e o atalho não aparece.
 */

export type DestinoDaPesquisa =
  /** A busca de preços aberta, com o item escolhido. */
  | { para: "busca"; itemId: string | null }
  /** O quadro da pesquisa direta com fornecedores. */
  | { para: "pedido" }
  /** Os preços coletados do item. */
  | { para: "precos"; itemId: string }

/** A seção de cada destino, pelo painel dela. */
export const PAINEL_DO_DESTINO = { busca: "coletas", pedido: "fontes", precos: "coletas" } as const

const Contexto = createContext<{
  /** Aonde o último atalho levou, enquanto a pessoa está na seção de chegada. */
  destino: DestinoDaPesquisa | null
  onIr: (destino: DestinoDaPesquisa) => void
} | null>(null)

export const NavegacaoDaPesquisa = Contexto.Provider

/** O destino do atalho, quando ele é deste tipo. */
export function useDestinoDaPesquisa<Para extends DestinoDaPesquisa["para"]>(
  para: Para,
): Extract<DestinoDaPesquisa, { para: Para }> | null {
  const destino = useContext(Contexto)?.destino
  return destino?.para === para ? (destino as Extract<DestinoDaPesquisa, { para: Para }>) : null
}

/**
 * Põe na tela, com o foco, o quadro a que o atalho levou: o botão clicado ficou na seção de antes, ou longe dele.
 *
 * @param chegada o destino que trouxe até aqui: um novo, mesmo igual ao de antes, leva de novo. Vazio não leva
 */
export function useChegada<Quadro extends HTMLElement = HTMLElement>(chegada: DestinoDaPesquisa | boolean | null) {
  const quadro = useRef<Quadro>(null)
  useEffect(() => {
    if (!chegada) return
    quadro.current?.focus({ preventScroll: true })
    quadro.current?.scrollIntoView({ block: "start" })
  }, [chegada])
  return quadro
}

/** Os dois atalhos do item com menos preços do que a norma pede. */
export function AtalhosDoMinimo({ itemId, item }: { itemId: string | null; item: string | null }) {
  const navegacao = useContext(Contexto)
  if (!navegacao) return null
  return (
    <div
      role="group"
      aria-label={item ? `Mais preços para ${item}` : "Mais preços"}
      className="mt-2 flex flex-wrap items-center gap-2"
    >
      <Button size="sm" variant="secondary" onClick={() => navegacao.onIr({ para: "busca", itemId })}>
        Buscar em Todo o País
      </Button>
      <PedirAFornecedores />
    </div>
  )
}

/** Como ir ao pedido a fornecedores. Nulo fora do editor da Cotação e no processo encerrado. */
export function useIrAoPedido(): (() => void) | null {
  const navegacao = useContext(Contexto)
  return navegacao && (() => navegacao.onIr({ para: "pedido" }))
}

export function PedirAFornecedores() {
  const navegacao = useContext(Contexto)
  if (!navegacao) return null
  return (
    <Button size="sm" variant="secondary" onClick={() => navegacao.onIr({ para: "pedido" })}>
      Pedir a Fornecedores
    </Button>
  )
}

/** Do achado da conferência aos preços do item, onde se reconfere, corrige ou desconsidera cada um. */
export function VerOsPrecos({ itemId, item }: { itemId: string; item: string | null }) {
  const navegacao = useContext(Contexto)
  if (!navegacao) return null
  return (
    <Button size="sm" variant="secondary" onClick={() => navegacao.onIr({ para: "precos", itemId })}>
      Ver os Preços {item && <span className="sr-only">de {item}</span>}
    </Button>
  )
}
