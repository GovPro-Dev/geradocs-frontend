import { act, renderHook } from "@testing-library/react"
import { createElement } from "react"
import { renderToString } from "react-dom/server"
import { afterEach, describe, expect, it, vi } from "vitest"

import {
  dispensarPendencia,
  guardarPendencias,
  lerPendencias,
  nomesQueFaltam,
  usePendenciasDaIncorporacao,
} from "@/lib/navegador/pendencias-da-incorporacao"
import { apagarRascunhos } from "@/lib/navegador/rascunho-local"

const PROCESSO = "p-1"
const CHAVE = "geradocs:rascunho:pendencias-da-incorporacao:p-1"

afterEach(() => {
  vi.restoreAllMocks()
  window.sessionStorage.clear()
})

describe("as pendências da incorporação na aba", () => {
  it("guarda, lê e, sem nenhuma, apaga", () => {
    expect(lerPendencias(PROCESSO)).toEqual({})
    guardarPendencias(PROCESSO, { TR: { nomes: ["tr-v2.pdf"], motivo: "Sem rede." }, DFD: { nomes: ["dfd.pdf"] } })
    expect(lerPendencias(PROCESSO)).toEqual({
      TR: { nomes: ["tr-v2.pdf"], motivo: "Sem rede." },
      DFD: { nomes: ["dfd.pdf"] },
    })
    expect(lerPendencias("outro")).toEqual({})

    guardarPendencias(PROCESSO, {})
    expect(window.sessionStorage.getItem(CHAVE)).toBeNull()
  })

  it("dispensar tira só o documento dispensado, e o último apaga a lista", () => {
    guardarPendencias(PROCESSO, { TR: { nomes: ["tr.pdf"] }, ETP: { nomes: ["etp.pdf"] } })
    dispensarPendencia(PROCESSO, "TR")
    expect(lerPendencias(PROCESSO)).toEqual({ ETP: { nomes: ["etp.pdf"] } })
    dispensarPendencia(PROCESSO, "ETP")
    expect(window.sessionStorage.getItem(CHAVE)).toBeNull()
  })

  it("ignora o que não tem a forma certa", () => {
    const casos: Array<[string, object]> = [
      ["não é json", {}],
      ["null", {}],
      ['"texto"', {}],
      [
        JSON.stringify({
          TR: { nomes: ["ok.pdf"] },
          ETP: { nomes: [] },
          Mapa: { nomes: [1] },
          Edital: { nomes: ["e.pdf"], motivo: 3 },
          Aviso: null,
          Contrato: "x",
          DFD: { motivo: "sem nomes" },
        }),
        { TR: { nomes: ["ok.pdf"] } },
      ],
    ]
    for (const [guardado, esperado] of casos) {
      window.sessionStorage.setItem(CHAVE, guardado)
      expect(lerPendencias(PROCESSO)).toEqual(esperado)
    }
  })

  it("sair da conta apaga as pendências, como os rascunhos", () => {
    guardarPendencias(PROCESSO, { TR: { nomes: ["tr.pdf"] } })
    apagarRascunhos()
    expect(lerPendencias(PROCESSO)).toEqual({})
  })

  it("segue funcionando quando o navegador bloqueia a aba ou a cota acaba", () => {
    const cota = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("cheia", "QuotaExceededError")
    })
    expect(() => guardarPendencias(PROCESSO, { TR: { nomes: ["tr.pdf"] } })).not.toThrow()
    cota.mockRestore()

    vi.spyOn(window, "sessionStorage", "get").mockImplementation(() => {
      throw new DOMException("bloqueado", "SecurityError")
    })
    expect(() => guardarPendencias(PROCESSO, { TR: { nomes: ["tr.pdf"] } })).not.toThrow()
    expect(lerPendencias(PROCESSO)).toEqual({})
  })
})

describe("nomesQueFaltam", () => {
  it("tira os nomes que já estão no processo", () => {
    expect(nomesQueFaltam({ nomes: ["a.pdf", "b.pdf", "c.pdf"] }, ["b.pdf"])).toEqual(["a.pdf", "c.pdf"])
    expect(nomesQueFaltam({ nomes: ["a.pdf"] }, ["a.pdf"])).toEqual([])
    expect(nomesQueFaltam(undefined, [])).toEqual([])
    // O nome longo o servidor guarda cortado em 255 caracteres.
    const longo = `${"a".repeat(260)}.pdf`
    expect(nomesQueFaltam({ nomes: [longo] }, [longo.slice(0, 255)])).toEqual([])
  })
})

describe("usePendenciasDaIncorporacao", () => {
  it("lê as pendências e muda quando a tela guarda ou dispensa", () => {
    guardarPendencias(PROCESSO, { TR: { nomes: ["tr.pdf"] } })
    const { result, unmount } = renderHook(() => usePendenciasDaIncorporacao(PROCESSO))
    expect(result.current).toEqual({ TR: { nomes: ["tr.pdf"] } })

    act(() => guardarPendencias(PROCESSO, { TR: { nomes: ["tr.pdf"] }, ETP: { nomes: ["etp.pdf"] } }))
    expect(result.current).toEqual({ TR: { nomes: ["tr.pdf"] }, ETP: { nomes: ["etp.pdf"] } })

    act(() => dispensarPendencia(PROCESSO, "TR"))
    expect(result.current).toEqual({ ETP: { nomes: ["etp.pdf"] } })
    unmount()
  })

  it("sem nada guardado, é vazio", () => {
    const { result } = renderHook(() => usePendenciasDaIncorporacao(PROCESSO))
    expect(result.current).toEqual({})
  })

  it("na página gerada no servidor, não há pendência: a aba só existe no navegador", () => {
    guardarPendencias(PROCESSO, { TR: { nomes: ["tr.pdf"] } })
    function Pendencias() {
      const chaves = Object.keys(usePendenciasDaIncorporacao(PROCESSO))
      return createElement("span", null, chaves.length === 0 ? "nenhuma" : chaves.join(","))
    }
    expect(renderToString(createElement(Pendencias))).toBe("<span>nenhuma</span>")
  })
})
