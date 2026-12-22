"use client"

import { useEffect, useRef, useState } from "react"

export interface SecaoNavegavel {
  /** O `id` da seção na página. */
  id: string
  rotulo: string
}

/** Quanto do alto da área de rolagem a navegação fixa ocupa, com folga. */
const FOLGA_DO_TOPO = 88

/** A seção que está no alto da área de rolagem: a última cujo título já passou. */
function secaoNoTopo(area: HTMLElement, ids: string[]): string | undefined {
  const topoDaArea = area.getBoundingClientRect().top
  // No fim da rolagem a última seção pode não chegar ao topo, e ainda assim é ela que se vê.
  if (area.scrollTop > 0 && area.scrollTop + area.clientHeight >= area.scrollHeight - 2) return ids[ids.length - 1]
  let atual = ids[0]
  for (const id of ids) {
    const secao = document.getElementById(id)
    if (secao && secao.getBoundingClientRect().top - topoDaArea <= FOLGA_DO_TOPO) atual = id
  }
  return atual
}

/**
 * A navegação de uma página com várias seções (§163): uma faixa que fica no
 * alto enquanto a página rola, com um atalho por seção e a seção atual marcada.
 *
 * Quem chega com a âncora no endereço (`/configuracoes/orgao#normas`, vindo do
 * painel de prontidão ou de um endereço antigo) é levado à seção. As seções de
 * cima ainda estão carregando nessa hora e empurram o alvo para baixo: a
 * rolagem é refeita a cada mudança de altura, até a página assentar ou a
 * pessoa mexer nela.
 */
export function NavegacaoDaPagina({ secoes }: { secoes: SecaoNavegavel[] }) {
  const navRef = useRef<HTMLElement>(null)
  const [atual, setAtual] = useState(secoes[0]?.id)
  const ids = secoes.map((secao) => secao.id).join(",")
  // A seção pedida por clique ou pela âncora fica marcada até a pessoa rolar:
  // numa página curta ela não chega ao alto, e a rolagem que a própria página
  // faz para mostrá-la marcaria outra.
  const pedidaRef = useRef(false)

  useEffect(() => {
    const area = navRef.current?.closest("main")
    if (!area) return
    const lista = ids.split(",")
    let quadro = 0
    const marcar = () => {
      if (pedidaRef.current) return
      cancelAnimationFrame(quadro)
      quadro = requestAnimationFrame(() => setAtual(secaoNoTopo(area, lista)))
    }
    const soltar = () => {
      pedidaRef.current = false
    }
    area.addEventListener("scroll", marcar, { passive: true })
    for (const evento of EVENTOS_DA_PESSOA) area.addEventListener(evento, soltar, { passive: true })
    return () => {
      cancelAnimationFrame(quadro)
      area.removeEventListener("scroll", marcar)
      for (const evento of EVENTOS_DA_PESSOA) area.removeEventListener(evento, soltar)
    }
  }, [ids])

  useEffect(() => {
    const area = navRef.current?.closest("main")
    const alvo = decodeURIComponent(window.location.hash.slice(1))
    if (!area || !ids.split(",").includes(alvo)) return
    const rolar = () => document.getElementById(alvo)?.scrollIntoView({ block: "start" })
    rolar()
    // Na página que cabe inteira na tela não há rolagem que marque a seção: marca-se a pedida.
    pedidaRef.current = true
    setAtual(alvo)
    if (typeof ResizeObserver === "undefined") return
    const conteudo = navRef.current?.parentElement
    if (!conteudo) return
    const observador = new ResizeObserver(rolar)
    observador.observe(conteudo)
    const parar = () => {
      observador.disconnect()
      clearTimeout(prazo)
      for (const evento of EVENTOS_DA_PESSOA) area.removeEventListener(evento, parar)
    }
    const prazo = setTimeout(parar, 4000)
    for (const evento of EVENTOS_DA_PESSOA) area.addEventListener(evento, parar, { passive: true })
    return parar
  }, [ids])

  const irPara = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" })
    // O endereço acompanha, para a seção ter link; sem entrada nova no histórico.
    window.history.replaceState(window.history.state, "", `#${id}`)
    pedidaRef.current = true
    setAtual(id)
  }

  return (
    <nav
      ref={navRef}
      aria-label="Seções desta página"
      className="sticky top-0 z-20 -mx-4 mb-6 flex items-center gap-1.5 overflow-x-auto border-b border-border bg-ice px-4 py-2.5 sm:-mx-5 sm:px-5 lg:-mx-7 lg:h-15 lg:px-7"
    >
      {secoes.map((secao) => {
        const ativa = secao.id === atual
        return (
          <a
            key={secao.id}
            href={`#${secao.id}`}
            aria-current={ativa ? "location" : undefined}
            onClick={(evento) => {
              evento.preventDefault()
              irPara(secao.id)
            }}
            className={`rounded-sm px-3 py-1.25 text-sm font-semibold whitespace-nowrap no-underline transition-colors ${
              ativa ? "bg-navy text-surface" : "text-text-3 hover:bg-border-soft hover:text-text-1"
            }`}
          >
            {secao.rotulo}
          </a>
        )
      })}
    </nav>
  )
}

/** O que mostra que a pessoa assumiu a rolagem: a partir daí a página não a leva mais. */
const EVENTOS_DA_PESSOA = ["wheel", "touchstart", "keydown", "pointerdown"] as const
