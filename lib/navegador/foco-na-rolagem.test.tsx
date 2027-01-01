import { afterEach, describe, expect, it, vi } from "vitest"

import { focoNaRolagem } from "./foco-na-rolagem"

function area(conteudo: string, largura: number, altura = 100) {
  const div = document.createElement("div")
  div.innerHTML = conteudo
  for (const [nome, valor] of Object.entries({ clientWidth: 300, scrollWidth: largura, clientHeight: 100, scrollHeight: altura }))
    Object.defineProperty(div, nome, { value: valor, configurable: true })
  return div
}

describe("focoNaRolagem", () => {
  afterEach(() => vi.unstubAllGlobals())

  it("põe no Tab só a área que rola e não tem nada que receba foco", () => {
    const larga = area("<table></table>", 640)
    focoNaRolagem(larga)
    expect(larga.getAttribute("tabindex")).toBe("0")

    const alta = area("<ul></ul>", 300, 400)
    focoNaRolagem(alta)
    expect(alta.getAttribute("tabindex")).toBe("0")

    for (const fora of [area("<table></table>", 300), area("<button>Abrir</button>", 640)]) {
      focoNaRolagem(fora)
      expect(fora.hasAttribute("tabindex")).toBe(false)
    }
  })

  it("acompanha a largura da tela e para de observar ao sair", () => {
    const avisos: (() => void)[] = []
    const observar = vi.fn()
    const parar = vi.fn()
    vi.stubGlobal("ResizeObserver", class {
      constructor(aviso: () => void) { avisos.push(aviso) }
      observe = observar
      disconnect = parar
    })
    const tabela = area("<table></table>", 640)
    const sair = focoNaRolagem(tabela)
    expect(observar).toHaveBeenCalledTimes(2)
    Object.defineProperty(tabela, "clientWidth", { value: 800 })
    avisos.forEach((avisar) => avisar())
    expect(tabela.hasAttribute("tabindex")).toBe(false)
    sair?.()
    expect(parar).toHaveBeenCalledOnce()

    focoNaRolagem(area("", 300))
    expect(observar).toHaveBeenCalledTimes(3)
    expect(focoNaRolagem(null)).toBeUndefined()
  })
})
