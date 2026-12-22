import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { NavegacaoDaPagina } from "@/components/configuracoes/navegacao-da-pagina"
import { act, cleanup, fireEvent, render, screen, userEvent } from "@/lib/teste/renderizar"

const SECOES = [
  { id: "timbre", rotulo: "Timbre" },
  { id: "normas", rotulo: "Normas" },
  { id: "modelos", rotulo: "Modelos" },
]

/** A página como o shell a monta: a navegação e as seções dentro do `main` que rola. */
function Pagina() {
  return (
    <main>
      <div>
        <NavegacaoDaPagina secoes={SECOES} />
        {SECOES.map((secao) => (
          <section key={secao.id} id={secao.id}>
            {secao.rotulo}
          </section>
        ))}
      </div>
    </main>
  )
}

const atual = () => screen.getAllByRole("link").find((link) => link.getAttribute("aria-current") === "location")?.textContent

/** O jsdom não calcula layout: o teste diz a que altura cada seção está. */
function posicionar(topos: Record<string, number>) {
  for (const [id, top] of Object.entries(topos)) {
    const secao = document.getElementById(id) as HTMLElement
    secao.getBoundingClientRect = () => ({ top }) as DOMRect
  }
}

const rolarPara = vi.fn()

beforeEach(() => {
  rolarPara.mockClear()
  Element.prototype.scrollIntoView = rolarPara
  vi.stubGlobal("requestAnimationFrame", (quadro: FrameRequestCallback) => {
    quadro(0)
    return 1
  })
  vi.stubGlobal("cancelAnimationFrame", vi.fn())
  window.history.replaceState(null, "", "/configuracoes/orgao")
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe("NavegacaoDaPagina", () => {
  it("um atalho por seção, com a primeira marcada ao abrir", () => {
    render(<Pagina />)
    const nav = screen.getByRole("navigation", { name: "Seções desta página" })
    expect(nav).toHaveClass("sticky", "top-0")
    expect(screen.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual(["#timbre", "#normas", "#modelos"])
    expect(atual()).toBe("Timbre")
    expect(rolarPara).not.toHaveBeenCalled()
  })

  it("o clique leva à seção, marca o atalho e põe a âncora no endereço sem recarregar", async () => {
    render(<Pagina />)
    await userEvent.click(screen.getByRole("link", { name: "Normas" }))
    expect(rolarPara).toHaveBeenCalledWith({ behavior: "smooth", block: "start" })
    expect(rolarPara.mock.contexts[0]).toBe(document.getElementById("normas"))
    expect(window.location.hash).toBe("#normas")
    expect(atual()).toBe("Normas")
  })

  it("a seção pedida fica marcada enquanto a página rola sozinha, e solta quando a pessoa rola", async () => {
    // Página curta: a seção clicada não chega ao alto, e a rolagem que a
    // própria página faz para mostrá-la terminaria marcando a última.
    render(<Pagina />)
    posicionar({ timbre: -40, normas: 300, modelos: 500 })
    await userEvent.click(screen.getByRole("link", { name: "Normas" }))
    fireEvent.scroll(screen.getByRole("main"))
    expect(atual()).toBe("Normas")

    fireEvent.wheel(screen.getByRole("main"))
    fireEvent.scroll(screen.getByRole("main"))
    expect(atual()).toBe("Timbre")
  })

  it("ao rolar, marca a última seção cujo título já chegou ao alto", () => {
    render(<Pagina />)
    posicionar({ timbre: -900, normas: 40, modelos: 700 })
    fireEvent.scroll(screen.getByRole("main"))
    expect(atual()).toBe("Normas")

    posicionar({ timbre: 0, normas: 600, modelos: 1300 })
    fireEvent.scroll(screen.getByRole("main"))
    expect(atual()).toBe("Timbre")
  })

  it("no fim da rolagem é a última seção, mesmo sem ela chegar ao alto", () => {
    render(<Pagina />)
    posicionar({ timbre: -900, normas: -300, modelos: 300 })
    const area = screen.getByRole("main")
    Object.defineProperties(area, {
      scrollTop: { value: 1200, configurable: true },
      clientHeight: { value: 800, configurable: true },
      scrollHeight: { value: 2000, configurable: true },
    })
    fireEvent.scroll(area)
    expect(atual()).toBe("Modelos")
  })

  it("quem chega com a âncora no endereço é levado à seção, que já vem marcada", () => {
    window.history.replaceState(null, "", "/configuracoes/orgao#modelos")
    render(<Pagina />)
    expect(rolarPara).toHaveBeenCalledWith({ block: "start" })
    expect(rolarPara.mock.contexts[0]).toBe(document.getElementById("modelos"))
    expect(atual()).toBe("Modelos")
  })

  it("âncora que não é seção da página não muda nada", () => {
    window.history.replaceState(null, "", "/configuracoes/orgao#outra-coisa")
    render(<Pagina />)
    expect(rolarPara).not.toHaveBeenCalled()
    expect(atual()).toBe("Timbre")
  })

  describe("enquanto as seções de cima carregam", () => {
    const observadores: Array<{ refazer: () => void; desligado: boolean }> = []

    beforeEach(() => {
      observadores.length = 0
      vi.stubGlobal(
        "ResizeObserver",
        class {
          registro: { refazer: () => void; desligado: boolean }
          constructor(refazer: () => void) {
            this.registro = { refazer, desligado: false }
            observadores.push(this.registro)
          }
          observe() {}
          disconnect() {
            this.registro.desligado = true
          }
        },
      )
      window.history.replaceState(null, "", "/configuracoes/orgao#modelos")
    })

    it("refaz a rolagem a cada mudança de altura da página", () => {
      render(<Pagina />)
      expect(rolarPara).toHaveBeenCalledTimes(1)
      act(() => observadores[0]?.refazer())
      expect(rolarPara).toHaveBeenCalledTimes(2)
    })

    it("para quando a pessoa assume a rolagem", () => {
      render(<Pagina />)
      fireEvent.wheel(screen.getByRole("main"))
      expect(observadores[0]?.desligado).toBe(true)
    })

    it("para sozinha depois de quatro segundos", () => {
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] })
      render(<Pagina />)
      expect(observadores[0]?.desligado).toBe(false)
      act(() => vi.advanceTimersByTime(4000))
      expect(observadores[0]?.desligado).toBe(true)
    })

    it("para ao sair da página", () => {
      const { unmount } = render(<Pagina />)
      unmount()
      expect(observadores[0]?.desligado).toBe(true)
    })
  })

  it("fora do shell, sem área de rolagem, só mostra os atalhos", () => {
    window.history.replaceState(null, "", "/configuracoes/orgao#modelos")
    render(<NavegacaoDaPagina secoes={SECOES} />)
    expect(rolarPara).not.toHaveBeenCalled()
    expect(atual()).toBe("Timbre")
  })
})
