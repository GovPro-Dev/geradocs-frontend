import { expect, it, vi } from "vitest"

import { irParaSecao } from "@/lib/navegador/ir-para-secao"

it("põe a âncora no endereço, sem entrada no histórico, e avisa até no segundo clique", () => {
  const aviso = vi.fn()
  window.addEventListener("hashchange", aviso)
  const entradas = window.history.length
  irParaSecao("normas")
  irParaSecao("normas")
  window.removeEventListener("hashchange", aviso)
  expect(window.location.hash).toBe("#normas")
  expect(window.history.length).toBe(entradas)
  expect(aviso).toHaveBeenCalledTimes(2)
  window.history.replaceState(null, "", "/")
})
