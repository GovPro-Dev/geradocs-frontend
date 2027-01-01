"use client"

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react"

import { Button } from "@/components/ui"
import { IconCheck, IconSparkles } from "@/components/ui/icons"
import { marcasNoTexto, sugestoesEmOrdem, type MarcaNoTexto } from "@/lib/documentos/sugestoes-da-ia"

/** O que a IA propôs sem base no processo e ninguém conferiu ainda, na seção aberta. O editor fornece. */
export const SugestoesDaSecao = createContext<{
  sugestoes: readonly string[]
  onConferir: (sugestao: string) => void
} | null>(null)

const contagem = (quantas: number) =>
  quantas === 1 ? "1 trecho proposto pela IA para conferir" : `${quantas} trechos propostos pela IA para conferir`

/**
 * A conferência das sugestões no próprio texto (decisão 216; ADR-174 do back-end).
 *
 * <p>O trecho fica marcado no campo. A barra, logo acima, diz quantos faltam, leva ao próximo e tem as duas respostas:
 * está certo, ou corrigir ali. Editar o trecho também conta como conferido. No ETP, a seção só é aprovada sem sugestão
 * pendente, como sempre foi.
 *
 * <p>O campo de texto do navegador não colore um trecho: a marca é uma camada por cima, com o mesmo texto invisível, que
 * não recebe clique e acompanha a rolagem.
 */
export function ConferenciaNoTexto({ texto, children }: { texto: string; children: ReactNode }) {
  const conferencia = useContext(SugestoesDaSecao)
  const [escolhida, setEscolhida] = useState<string | null>(null)
  const raiz = useRef<HTMLDivElement>(null)
  const camada = useRef<HTMLDivElement>(null)
  const barra = useRef<HTMLDivElement>(null)
  /** Só o botão rola até o trecho: o clique no texto já está nele. */
  const rolar = useRef(false)

  const sugestoes = conferencia?.sugestoes ?? []
  const emOrdem = sugestoesEmOrdem(texto, sugestoes)
  const atual = escolhida !== null && emOrdem.includes(escolhida) ? escolhida : null
  const marcas = marcasNoTexto(texto, sugestoes, atual)
  const ha = emOrdem.length > 0

  const campo = () => raiz.current?.querySelector("textarea") ?? null

  // A camada tem a largura do texto do campo: a barra de rolagem, onde ela ocupa espaço, muda a quebra das linhas.
  useEffect(() => {
    const area = campo()
    if (!ha || !area) return
    const medir = () => {
      if (!camada.current) return
      camada.current.style.width = `${area.clientWidth}px`
      camada.current.style.transform = `translateY(${-area.scrollTop}px)`
    }
    medir()
    const observador = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(medir)
    observador?.observe(area)
    area.addEventListener("scroll", medir)
    return () => {
      observador?.disconnect()
      area.removeEventListener("scroll", medir)
    }
  }, [ha, texto])

  useEffect(() => {
    if (!rolar.current || atual === null) return
    rolar.current = false
    const area = campo()
    const marca = camada.current?.querySelector<HTMLElement>("[data-atual]")
    if (!area || !marca) return
    area.scrollTop = Math.max(0, marca.offsetTop - area.clientHeight / 3)
    marca.scrollIntoView?.({ block: "nearest" })
  }, [atual])

  const irPara = (sugestao: string | undefined) => {
    rolar.current = sugestao !== undefined
    setEscolhida(sugestao ?? null)
  }
  const seguinte = (de: string | null) => {
    const outras = emOrdem.filter((sugestao) => sugestao !== de)
    const posicao = de === null ? 0 : emOrdem.indexOf(de)
    return outras[posicao] ?? outras[0]
  }
  const confirmar = (sugestao: string) => {
    irPara(seguinte(sugestao))
    conferencia?.onConferir(sugestao)
    // O botão some com a última; o foco não pode cair fora da tela.
    if (emOrdem.length === 1) campo()?.focus()
    else barra.current?.focus({ preventScroll: true })
  }
  const corrigir = (sugestao: string) => {
    const area = campo()
    const marca = marcas.find((m) => m.sugestao === sugestao)
    if (!area || !marca) return
    area.focus()
    area.setSelectionRange(marca.inicio, marca.fim)
  }

  if (!conferencia) return children
  return (
    <div className="flex flex-col gap-2">
      {ha && (
        <div
          ref={barra}
          role="group"
          aria-label="Conferência dos trechos da IA"
          tabIndex={-1}
          className="sticky top-0 z-10 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-royal bg-surface px-3.5 py-2 text-sm text-text-2"
        >
          <span role="status" className="flex min-w-0 flex-1 basis-64 items-center gap-2">
            <span className="shrink-0 text-royal">
              <IconSparkles size={14} />
            </span>
            {atual === null ? (
              <span>
                <strong>{contagem(emOrdem.length)}</strong>, marcados no texto.
              </span>
            ) : (
              <span>
                <strong>
                  Trecho {emOrdem.indexOf(atual) + 1} de {emOrdem.length}:
                </strong>{" "}
                a IA propôs, e não está no processo. Está certo?
                <span className="sr-only"> {atual}</span>
              </span>
            )}
          </span>
          <span className="flex flex-wrap items-center gap-2">
            {atual === null ? (
              <Button size="sm" variant="secondary" onClick={() => irPara(emOrdem[0])}>
                Conferir
              </Button>
            ) : (
              <>
                <Button size="sm" variant="secondary" icon={<IconCheck size={13} />} onClick={() => confirmar(atual)}>
                  Está Certo
                </Button>
                <Button size="sm" variant="secondary" onClick={() => corrigir(atual)}>
                  Corrigir
                </Button>
                {emOrdem.length > 1 && (
                  <Button size="sm" variant="ghost" onClick={() => irPara(seguinte(atual))}>
                    Próximo
                  </Button>
                )}
              </>
            )}
          </span>
        </div>
      )}
      <div
        ref={raiz}
        className="relative"
        // O cursor dentro de um trecho marcado o torna o atual: clicar nele é o caminho mais curto.
        onSelect={(evento) => {
          const alvo = evento.target
          if (!(alvo instanceof HTMLTextAreaElement)) return
          const { selectionStart, selectionEnd } = alvo
          const dentro = marcas.find((marca) => selectionStart >= marca.inicio && selectionEnd <= marca.fim)
          if (dentro) setEscolhida(dentro.sugestao)
        }}
      >
        {children}
        {ha && (
          <div aria-hidden="true" className="pointer-events-none absolute inset-px overflow-hidden rounded-md">
            <div
              ref={camada}
              data-testid="marcas-no-texto"
              className="relative px-3.25 py-2.5 font-body text-md leading-[1.6] break-words whitespace-pre-wrap text-transparent"
            >
              <TextoMarcado texto={texto} marcas={marcas} atual={atual} />
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

function TextoMarcado({ texto, marcas, atual }: { texto: string; marcas: MarcaNoTexto[]; atual: string | null }) {
  const partes: ReactNode[] = []
  let desde = 0
  for (const { inicio, fim, sugestao } of marcas) {
    partes.push(texto.slice(desde, inicio))
    partes.push(
      <mark
        key={inicio}
        data-atual={sugestao === atual || undefined}
        className={`rounded-sm text-transparent ${sugestao === atual ? "bg-royal/25" : "bg-royal/10"}`}
      >
        {texto.slice(inicio, fim)}
      </mark>,
    )
    desde = fim
  }
  return (
    <>
      {partes}
      {texto.slice(desde)}
    </>
  )
}
