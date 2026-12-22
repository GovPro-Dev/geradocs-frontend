import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { segurarNaSecao } from "@/lib/navegador/segurar-na-secao"

const rolar = vi.fn()
let crescer: () => void
const desligar = vi.fn()

function montar() {
  document.body.innerHTML = '<main><div><section id="alvo"></section></div></main>'
  const area = document.querySelector("main") as HTMLElement
  return { area, conteudo: area.firstElementChild as HTMLElement }
}

beforeEach(() => {
  vi.useFakeTimers()
  rolar.mockClear()
  desligar.mockClear()
  Element.prototype.scrollIntoView = rolar
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(aviso: () => void) {
        crescer = aviso
      }
      observe() {}
      disconnect = desligar
    },
  )
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  document.body.innerHTML = ""
})

describe("segurarNaSecao", () => {
  it("leva à seção, refaz a rolagem quando o conteúdo cresce e solta no prazo", () => {
    const { area, conteudo } = montar()
    const aoSoltar = vi.fn()
    segurarNaSecao("alvo", area, conteudo, aoSoltar)
    expect(rolar).toHaveBeenCalledOnce()
    expect(rolar.mock.contexts[0]).toBe(document.getElementById("alvo"))
    crescer()
    expect(rolar).toHaveBeenCalledTimes(2)
    vi.advanceTimersByTime(4000)
    expect(desligar).toHaveBeenCalledOnce()
    expect(aoSoltar).toHaveBeenCalledOnce()
  })

  it("solta quando a pessoa mexe, uma vez só", () => {
    const { area, conteudo } = montar()
    const aoSoltar = vi.fn()
    segurarNaSecao("alvo", area, conteudo, aoSoltar)
    area.dispatchEvent(new Event("wheel"))
    area.dispatchEvent(new Event("keydown"))
    vi.advanceTimersByTime(4000)
    expect(aoSoltar).toHaveBeenCalledOnce()
  })

  it("ao desmontar, para sem dizer que soltou; sem ResizeObserver e sem aviso, só leva à seção", () => {
    const { area, conteudo } = montar()
    const aoSoltar = vi.fn()
    segurarNaSecao("alvo", area, conteudo, aoSoltar)()
    vi.advanceTimersByTime(4000)
    expect(desligar).toHaveBeenCalledOnce()
    expect(aoSoltar).not.toHaveBeenCalled()

    vi.stubGlobal("ResizeObserver", undefined)
    rolar.mockClear()
    segurarNaSecao("alvo", area, conteudo)
    segurarNaSecao("nenhuma", area, conteudo)
    expect(rolar).toHaveBeenCalledOnce()
    vi.advanceTimersByTime(4000)
  })
})
