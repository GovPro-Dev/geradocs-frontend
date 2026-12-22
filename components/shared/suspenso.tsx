"use client"

import { useEffect, useId, useRef, useState, type ReactNode } from "react"

import { IconHelp, IconMoreVertical } from "@/components/ui/icons"

/**
 * Um botão que abre um quadro por cima da página, junto dele (§163).
 *
 * Abre no clique, e não só ao passar o mouse, para servir ao toque e ao
 * teclado. Fecha no Esc, no clique fora e quando o foco sai.
 */
function Suspenso({
  rotulo,
  gatilho,
  classeDoGatilho,
  classeDoQuadro,
  classeDaRaiz = "relative",
  children,
}: {
  /** O nome do botão, quando o que ele mostra é só um ícone. */
  rotulo?: string
  gatilho: ReactNode
  classeDoGatilho: string
  classeDoQuadro: string
  classeDaRaiz?: string
  children: (fechar: () => void) => ReactNode
}) {
  const [aberto, setAberto] = useState(false)
  const raiz = useRef<HTMLDivElement>(null)
  const botao = useRef<HTMLButtonElement>(null)
  const quadro = useRef<HTMLDivElement>(null)
  const quadroId = useId()

  useEffect(() => {
    if (!aberto) return
    // Aberto perto do fim da tela, a página rola o que falta para ele caber.
    quadro.current?.scrollIntoView({ block: "nearest" })
    const sairDele = (evento: Event) => {
      if (evento.target instanceof Node && !raiz.current?.contains(evento.target)) setAberto(false)
    }
    const teclar = (evento: KeyboardEvent) => {
      if (evento.key !== "Escape") return
      setAberto(false)
      botao.current?.focus()
    }
    document.addEventListener("pointerdown", sairDele)
    document.addEventListener("focusin", sairDele)
    document.addEventListener("keydown", teclar)
    return () => {
      document.removeEventListener("pointerdown", sairDele)
      document.removeEventListener("focusin", sairDele)
      document.removeEventListener("keydown", teclar)
    }
  }, [aberto])

  return (
    <div ref={raiz} className={classeDaRaiz}>
      <button
        ref={botao}
        type="button"
        aria-label={rotulo}
        aria-expanded={aberto}
        aria-controls={aberto ? quadroId : undefined}
        onClick={() => setAberto((antes) => !antes)}
        className={classeDoGatilho}
      >
        {gatilho}
      </button>
      {aberto && (
        <div
          ref={quadro}
          id={quadroId}
          className={`absolute top-full z-10 mt-1.5 scroll-mb-4 rounded-xl border border-border bg-surface shadow-knob ${classeDoQuadro}`}
        >
          {children(() => setAberto(false))}
        </div>
      )}
    </div>
  )
}

/**
 * Uma explicação que só aparece para quem a pede: um rótulo curto com o ícone de ajuda.
 *
 * No celular o quadro ocupa a largura da linha em que a dica está, para não
 * passar da tela: a linha precisa ser `relative`.
 */
export function Dica({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return (
    <Suspenso
      gatilho={
        <>
          <IconHelp size={14} />
          {rotulo}
        </>
      }
      classeDoGatilho="flex cursor-pointer items-center gap-1.5 rounded-sm border-0 bg-transparent p-0 text-sm font-medium text-text-3 transition-colors hover:text-royal"
      classeDaRaiz="sm:relative"
      classeDoQuadro="inset-x-0 p-4 sm:right-auto sm:w-100"
    >
      {() => children}
    </Suspenso>
  )
}

export interface AcaoDoMenu {
  rotulo: string
  aoEscolher: () => void
  /** A ação que apaga: em vermelho, no fim da lista. */
  perigo?: boolean
  desligada?: boolean
}

/** As ações menos usadas de uma linha, atrás dos três pontos. */
export function MenuDeAcoes({ rotulo, acoes }: { rotulo: string; acoes: AcaoDoMenu[] }) {
  return (
    <Suspenso
      rotulo={rotulo}
      gatilho={<IconMoreVertical size={16} />}
      classeDoGatilho="flex size-8 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-text-muted transition-colors hover:bg-ice hover:text-text-1"
      classeDoQuadro="right-0 w-48 p-1"
    >
      {(fechar) =>
        acoes.map((acao) => (
          <button
            key={acao.rotulo}
            type="button"
            disabled={acao.desligada}
            onClick={() => {
              fechar()
              acao.aoEscolher()
            }}
            className={`block w-full cursor-pointer rounded-md border-0 bg-transparent px-2.5 py-2 text-left text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
              acao.perigo ? "text-danger hover:bg-tint-danger-bg" : "text-text-2 hover:bg-ice"
            }`}
          >
            {acao.rotulo}
          </button>
        ))
      }
    </Suspenso>
  )
}
