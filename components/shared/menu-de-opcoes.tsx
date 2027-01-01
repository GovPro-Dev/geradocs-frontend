"use client"

import { useEffect, useId, useRef, useState, type ReactNode } from "react"

import { IconChevronDown } from "@/components/ui/icons"

export interface Opcao {
  chave: string
  rotulo: string
  /** O que a opção faz, em uma linha, embaixo do nome. */
  descricao?: string
  /** De onde vem, dito na dica. */
  dica?: string
  onEscolher: () => void
}

const ESTILOS = {
  secundario: "border-border bg-surface text-text-3 hover:bg-ice",
  destaque: "border-transparent bg-navy text-surface disabled:bg-border disabled:text-text-muted",
} as const

/**
 * O botão que abre um menu: abre e fecha no botão, Esc fecha e devolve o foco, o clique fora fecha, e as setas andam
 * entre as opções (§114, decisão 216).
 */
export function MenuDeOpcoes({
  rotulo,
  de,
  largo = true,
  icone,
  opcoes,
  estilo = "secundario",
  disabled = false,
  ariaDescribedBy,
  title,
  className = "",
  alinhar = "esquerda",
  lado = "cima",
}: {
  rotulo: string
  /** De que linha é o menu, para o leitor de tela distinguir menus iguais: "do preço de R$ 24,00". */
  de?: string
  /** No celular, o botão ocupa a linha inteira. */
  largo?: boolean
  icone?: ReactNode
  opcoes: Opcao[]
  estilo?: keyof typeof ESTILOS
  disabled?: boolean
  ariaDescribedBy?: string
  title?: string
  className?: string
  /** O lado do botão em que o menu encosta. */
  alinhar?: "esquerda" | "direita"
  /** Para que lado o menu abre. */
  lado?: "cima" | "baixo"
}) {
  const [aberto, setAberto] = useState(false)
  const raiz = useRef<HTMLDivElement>(null)
  const gatilho = useRef<HTMLButtonElement>(null)
  const menuId = useId()
  // Desligado no meio (a IA começou a responder), o menu não fica aberto à espera.
  if (disabled && aberto) setAberto(false)

  useEffect(() => {
    if (!aberto) return
    const fora = (e: MouseEvent) => {
      if (raiz.current && !raiz.current.contains(e.target as Node)) setAberto(false)
    }
    document.addEventListener("mousedown", fora)
    raiz.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus()
    return () => document.removeEventListener("mousedown", fora)
  }, [aberto])

  const teclado = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!aberto) return
    if (e.key === "Escape") {
      e.stopPropagation()
      setAberto(false)
      gatilho.current?.focus()
      return
    }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return
    e.preventDefault()
    const itens = Array.from(raiz.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [])
    const atual = itens.indexOf(document.activeElement as HTMLButtonElement)
    const proximo = e.key === "ArrowDown" ? (atual + 1) % itens.length : (atual - 1 + itens.length) % itens.length
    itens[proximo]?.focus()
  }

  return (
    <div ref={raiz} className={`relative ${largo ? "max-xs:w-full" : "shrink-0"} ${className}`} onKeyDown={teclado}>
      <button
        ref={gatilho}
        type="button"
        aria-haspopup="menu"
        aria-expanded={aberto}
        aria-controls={menuId}
        aria-describedby={ariaDescribedBy}
        title={title}
        disabled={disabled}
        onClick={() => setAberto((estava) => !estava)}
        className={`inline-flex h-8 cursor-pointer items-center justify-center gap-1.75 rounded-md border px-3.5 font-body text-base font-semibold whitespace-nowrap transition-colors disabled:cursor-not-allowed max-xs:w-full ${ESTILOS[estilo]}`}
      >
        {icone}
        {rotulo}
        {/* O espaço é um texto à parte: sem ele, o nome lido seria "Opçõesdo preço". */}
        {de && " "}
        {de && <span className="sr-only">{de}</span>}
        <IconChevronDown size={13} />
      </button>
      {aberto && (
        <div
          id={menuId}
          role="menu"
          aria-label={rotulo}
          className={`absolute z-20 ${lado === "cima" ? "bottom-full mb-1.5" : "top-full mt-1.5"} flex min-w-72 flex-col rounded-md border border-border bg-surface py-1 max-xs:w-full ${alinhar === "direita" ? "right-0" : "left-0"}`}
        >
          {opcoes.map((opcao) => (
            <button
              key={opcao.chave}
              type="button"
              role="menuitem"
              title={opcao.dica}
              onClick={() => {
                setAberto(false)
                // A opção some com o menu: sem conduzir, o foco cairia no corpo da página.
                gatilho.current?.focus()
                opcao.onEscolher()
              }}
              className="flex cursor-pointer flex-col gap-0.5 border-0 bg-transparent px-3.5 py-2 text-left hover:bg-ice focus-visible:bg-ice"
            >
              <span className="text-base font-semibold text-text-2">{opcao.rotulo}</span>
              {opcao.descricao && <span className="text-xs text-text-muted">{opcao.descricao}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
