import { act, renderHook } from "@testing-library/react"
import { useState } from "react"
import { afterEach, describe, expect, it, vi } from "vitest"

import {
  apagarRascunhos,
  esquecerRascunho,
  temRascunho,
  useAbrirOQueTemRascunho,
  entrarNaAba,
  formulariosComTextoPorSalvar,
  useAbrirComRascunho,
  useRascunhoLocal,
  useSegurarSaida,
} from "@/lib/navegador/rascunho-local"

type Campos = { resumo: string; pagina: string }
const VAZIO: Campos = { resumo: "", pagina: "" }

/** Um formulário com dois campos, como o do apontamento. */
function useFormulario(chave: string | null, base: Campos = VAZIO) {
  const [campos, setCampos] = useState<Campos>(base)
  const rascunho = useRascunhoLocal(chave, campos, base, setCampos)
  return { campos, setCampos, ...rascunho }
}

function guardado(chave: string) {
  const texto = window.sessionStorage.getItem("geradocs:rascunho:" + chave)
  return texto === null ? null : (JSON.parse(texto) as { base: string; valores: Campos })
}

function sair() {
  const evento = new Event("beforeunload", { cancelable: true }) as BeforeUnloadEvent
  window.dispatchEvent(evento)
  return evento.defaultPrevented
}

afterEach(() => window.sessionStorage.clear())

describe("useRascunhoLocal", () => {
  it("guarda o digitado e o recoloca quando a página volta", () => {
    const antes = renderHook(() => useFormulario("apontamento:m1"))
    expect(antes.result.current.recuperado).toBeNull()

    act(() => antes.result.current.setCampos({ resumo: "Falta a pesquisa", pagina: "3" }))
    expect(guardado("apontamento:m1")).toEqual({
      base: JSON.stringify(VAZIO),
      valores: { resumo: "Falta a pesquisa", pagina: "3" },
    })
    expect(formulariosComTextoPorSalvar()).toBe(1)
    expect(sair()).toBe(true)
    // Atualizar a página não desmonta nada: a aba é o que sobra.
    antes.unmount()
    expect(formulariosComTextoPorSalvar()).toBe(0)
    expect(sair()).toBe(false)

    const depois = renderHook(() => useFormulario("apontamento:m1"))
    expect(depois.result.current.campos).toEqual({ resumo: "Falta a pesquisa", pagina: "3" })
    expect(depois.result.current.recuperado).toBe("mesma-base")
    // O recolocado continua guardado e segura a saída de novo.
    expect(guardado("apontamento:m1")?.valores.resumo).toBe("Falta a pesquisa")
    expect(formulariosComTextoPorSalvar()).toBe(1)
    depois.unmount()
  })

  it("avisa quando o salvo mudou depois do digitado", () => {
    const antes = renderHook(() => useFormulario("secao:p1:ETP:1", { resumo: "salvo 1", pagina: "" }))
    act(() => antes.result.current.setCampos({ resumo: "salvo 1 e mais", pagina: "" }))
    antes.unmount()

    const depois = renderHook(() => useFormulario("secao:p1:ETP:1", { resumo: "salvo 2", pagina: "" }))
    expect(depois.result.current.campos.resumo).toBe("salvo 1 e mais")
    expect(depois.result.current.recuperado).toBe("outra-base")
    depois.unmount()
  })

  it("apaga o rascunho quando o campo volta ao salvo", () => {
    const { result, unmount } = renderHook(() => useFormulario("despacho:m1"))
    act(() => result.current.setCampos({ resumo: "texto", pagina: "" }))
    expect(guardado("despacho:m1")).not.toBeNull()

    act(() => result.current.setCampos(VAZIO))
    expect(guardado("despacho:m1")).toBeNull()
    expect(formulariosComTextoPorSalvar()).toBe(0)
    unmount()
  })

  it("descartar volta ao salvo e apaga o rascunho", () => {
    const antes = renderHook(() => useFormulario("decisao:m1"))
    act(() => antes.result.current.setCampos({ resumo: "texto", pagina: "1" }))
    antes.unmount()

    const { result, unmount } = renderHook(() => useFormulario("decisao:m1"))
    expect(result.current.recuperado).toBe("mesma-base")
    act(() => result.current.descartar())
    expect(result.current.campos).toEqual(VAZIO)
    expect(result.current.recuperado).toBeNull()
    expect(guardado("decisao:m1")).toBeNull()
    expect(formulariosComTextoPorSalvar()).toBe(0)
    unmount()
  })

  it("depois de salvar, só volta a guardar quando algo muda", () => {
    const { result, unmount } = renderHook(() => useFormulario("orientacao:p1"))
    act(() => result.current.setCampos({ resumo: "salvo agora", pagina: "" }))
    act(() => result.current.concluir())
    expect(guardado("orientacao:p1")).toBeNull()
    expect(formulariosComTextoPorSalvar()).toBe(0)

    // A tela que segue mostrando o salvo não volta a guardá-lo.
    act(() => result.current.setCampos({ resumo: "salvo agora", pagina: "" }))
    expect(guardado("orientacao:p1")).toBeNull()

    act(() => result.current.setCampos({ resumo: "salvo agora e mais", pagina: "" }))
    expect(guardado("orientacao:p1")?.valores.resumo).toBe("salvo agora e mais")
    unmount()
  })

  it("sem chave, não guarda nem recoloca, e descartar e concluir só mexem nos campos", () => {
    window.sessionStorage.setItem(
      "geradocs:rascunho:null",
      JSON.stringify({ base: JSON.stringify(VAZIO), valores: { resumo: "x", pagina: "" } }),
    )
    const { result, unmount } = renderHook(() => useFormulario(null))
    act(() => result.current.setCampos({ resumo: "texto", pagina: "" }))
    expect(window.sessionStorage.length).toBe(1)
    expect(formulariosComTextoPorSalvar()).toBe(0)

    act(() => result.current.concluir())
    act(() => result.current.descartar())
    expect(result.current.campos).toEqual(VAZIO)
    unmount()
  })

  it("ignora o que não é um rascunho, e o rascunho igual ao que já está na tela", () => {
    for (const texto of ["{quebrado", JSON.stringify({ valores: {} }), JSON.stringify({ base: "{}", valores: "x" }),
      JSON.stringify({ base: "{}", valores: null })]) {
      window.sessionStorage.setItem("geradocs:rascunho:norma:1", texto)
      const { result, unmount } = renderHook(() => useFormulario("norma:1"))
      expect(result.current.recuperado).toBeNull()
      expect(result.current.campos).toEqual(VAZIO)
      unmount()
    }

    window.sessionStorage.setItem(
      "geradocs:rascunho:norma:2",
      JSON.stringify({ base: "outra", valores: VAZIO }),
    )
    const { result, unmount } = renderHook(() => useFormulario("norma:2"))
    expect(result.current.recuperado).toBeNull()
    unmount()
  })

  it("recoloca uma vez por chave, e a chave nova tem o rascunho dela", () => {
    window.sessionStorage.setItem(
      "geradocs:rascunho:apontamento:b",
      JSON.stringify({ base: JSON.stringify(VAZIO), valores: { resumo: "do b", pagina: "" } }),
    )
    const { result, rerender, unmount } = renderHook(({ chave }) => useFormulario(chave), {
      initialProps: { chave: "apontamento:a" },
    })
    act(() => result.current.setCampos({ resumo: "do a", pagina: "" }))
    rerender({ chave: "apontamento:a" })
    expect(result.current.campos.resumo).toBe("do a")

    rerender({ chave: "apontamento:b" })
    expect(result.current.campos.resumo).toBe("do b")
    expect(result.current.recuperado).toBe("mesma-base")
    unmount()
  })

  it("segue funcionando quando o navegador bloqueia a aba ou a cota acaba", () => {
    const cota = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("cheio", "QuotaExceededError")
    })
    const cheio = renderHook(() => useFormulario("dfd:1"))
    act(() => cheio.result.current.setCampos({ resumo: "texto", pagina: "" }))
    expect(cheio.result.current.campos.resumo).toBe("texto")
    cheio.unmount()
    cota.mockRestore()

    const bloqueio = vi.spyOn(window, "sessionStorage", "get").mockImplementation(() => {
      throw new DOMException("bloqueado", "SecurityError")
    })
    const bloqueado = renderHook(() => useFormulario("dfd:1"))
    act(() => bloqueado.result.current.setCampos({ resumo: "texto", pagina: "" }))
    act(() => bloqueado.result.current.setCampos(VAZIO))
    expect(bloqueado.result.current.campos).toEqual(VAZIO)
    bloqueado.unmount()
    expect(() => entrarNaAba("u1")).not.toThrow()
    expect(() => apagarRascunhos()).not.toThrow()
    bloqueio.mockRestore()
  })
})

describe("useAbrirOQueTemRascunho", () => {
  it("espera a lista, abre o primeiro com rascunho e só procura uma vez", () => {
    window.sessionStorage.setItem("geradocs:rascunho:linha:b", JSON.stringify({ base: "{}", valores: {} }))
    window.sessionStorage.setItem("geradocs:rascunho:linha:c", JSON.stringify({ base: "{}", valores: {} }))
    const abrir = vi.fn()
    const { rerender } = renderHook(
      ({ itens }: { itens: string[] | null }) => useAbrirOQueTemRascunho(itens, (item) => `linha:${item}`, abrir),
      { initialProps: { itens: null as string[] | null } },
    )
    expect(abrir).not.toHaveBeenCalled()
    rerender({ itens: ["a", "b", "c"] })
    expect(abrir).toHaveBeenCalledExactlyOnceWith("b")
    rerender({ itens: ["c"] })
    expect(abrir).toHaveBeenCalledTimes(1)
  })

  it("sem rascunho, não abre nada", () => {
    const abrir = vi.fn()
    renderHook(() => useAbrirOQueTemRascunho(["a"], (item) => `linha:${item}`, abrir))
    expect(abrir).not.toHaveBeenCalled()
  })
})

describe("temRascunho", () => {
  it("diz se a chave tem rascunho válido", () => {
    expect(temRascunho("secao:1")).toBe(false)
    window.sessionStorage.setItem("geradocs:rascunho:secao:1", JSON.stringify({ base: "{}", valores: {} }))
    expect(temRascunho("secao:1")).toBe(true)
    window.sessionStorage.setItem("geradocs:rascunho:secao:2", "quebrado")
    expect(temRascunho("secao:2")).toBe(false)
  })
})

describe("esquecerRascunho", () => {
  it("apaga só a chave dada", () => {
    window.sessionStorage.setItem("geradocs:rascunho:secao:1", "{}")
    window.sessionStorage.setItem("geradocs:rascunho:secao:2", "{}")
    esquecerRascunho("secao:1")
    expect(window.sessionStorage.getItem("geradocs:rascunho:secao:1")).toBeNull()
    expect(window.sessionStorage.getItem("geradocs:rascunho:secao:2")).toBe("{}")
  })
})

describe("useAbrirComRascunho", () => {
  it("abre o formulário que tem rascunho, uma vez por chave", () => {
    window.sessionStorage.setItem(
      "geradocs:rascunho:apontamento:novo:m1",
      JSON.stringify({ base: JSON.stringify(VAZIO), valores: { resumo: "x", pagina: "" } }),
    )
    const abrir = vi.fn()
    const { rerender, unmount } = renderHook(({ chave }) => useAbrirComRascunho(chave, abrir), {
      initialProps: { chave: "apontamento:novo:m1" as string | null },
    })
    expect(abrir).toHaveBeenCalledTimes(1)
    rerender({ chave: "apontamento:novo:m1" })
    expect(abrir).toHaveBeenCalledTimes(1)

    rerender({ chave: "apontamento:novo:m2" })
    rerender({ chave: null })
    expect(abrir).toHaveBeenCalledTimes(1)
    unmount()
  })
})

describe("o formulário desligado e religado na mesma tela", () => {
  it("lê de novo o que ficou na aba, em vez de apagá-lo", () => {
    const { result, rerender } = renderHook(({ chave }) => useFormulario(chave), {
      initialProps: { chave: "secao:1" as string | null },
    })
    act(() => result.current.setCampos({ resumo: "Digitado", pagina: "" }))
    rerender({ chave: null })
    act(() => result.current.setCampos(VAZIO))
    expect(guardado("secao:1")?.valores.resumo).toBe("Digitado")

    rerender({ chave: "secao:1" })
    expect(result.current.campos.resumo).toBe("Digitado")
    expect(guardado("secao:1")?.valores.resumo).toBe("Digitado")
  })
})

describe("rascunhos de quem está na aba", () => {
  it("sair da conta apaga só os rascunhos", () => {
    window.sessionStorage.setItem("geradocs:rascunho:a", "{}")
    window.sessionStorage.setItem("geradocs:rascunho:b", "{}")
    window.sessionStorage.setItem("outra-coisa", "fica")
    entrarNaAba("u1")

    apagarRascunhos()
    expect(window.sessionStorage.getItem("geradocs:rascunho:a")).toBeNull()
    expect(window.sessionStorage.getItem("geradocs:rascunho:b")).toBeNull()
    expect(window.sessionStorage.getItem("geradocs:rascunhos-de")).toBeNull()
    expect(window.sessionStorage.getItem("outra-coisa")).toBe("fica")
  })

  it("a mesma pessoa que volta encontra os rascunhos; outra pessoa, não", () => {
    entrarNaAba("u1")
    window.sessionStorage.setItem("geradocs:rascunho:a", "{}")

    entrarNaAba("u1")
    expect(window.sessionStorage.getItem("geradocs:rascunho:a")).toBe("{}")

    entrarNaAba("u2")
    expect(window.sessionStorage.getItem("geradocs:rascunho:a")).toBeNull()
    expect(window.sessionStorage.getItem("geradocs:rascunhos-de")).toBe("u2")
  })
})

describe("useSegurarSaida", () => {
  it("segura a saída só enquanto há o que gravar, e solta ao desmontar", () => {
    const campo = renderHook(({ pendente }) => useSegurarSaida("estimativa:p1", pendente), {
      initialProps: { pendente: false },
    })
    expect(formulariosComTextoPorSalvar()).toBe(0)
    expect(sair()).toBe(false)

    campo.rerender({ pendente: true })
    expect(formulariosComTextoPorSalvar()).toBe(1)
    expect(sair()).toBe(true)

    // Gravado, solta: a saída não pergunta mais.
    campo.rerender({ pendente: false })
    expect(formulariosComTextoPorSalvar()).toBe(0)
    expect(sair()).toBe(false)

    campo.rerender({ pendente: true })
    campo.unmount()
    expect(formulariosComTextoPorSalvar()).toBe(0)
    // Nada guardado na aba: o campo grava sozinho, sem rascunho.
    expect(window.sessionStorage.length).toBe(0)
  })

  it("convive com o rascunho de um formulário aberto", () => {
    const formulario = renderHook(() => useFormulario("apontamento:m9"))
    const campo = renderHook(() => useSegurarSaida("estimativa:p1", true))
    act(() => formulario.result.current.setCampos({ resumo: "Texto", pagina: "" }))
    expect(formulariosComTextoPorSalvar()).toBe(2)

    campo.unmount()
    expect(formulariosComTextoPorSalvar()).toBe(1)
    expect(sair()).toBe(true)
    formulario.unmount()
    expect(sair()).toBe(false)
  })
})

