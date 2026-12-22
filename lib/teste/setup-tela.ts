import "@testing-library/jest-dom/vitest"

import { cleanup } from "@testing-library/react"
import { afterEach } from "vitest"

/** O que só os testes com DOM (`*.test.tsx`) precisam, além de `setup.ts`. */
afterEach(() => {
  cleanup()
  // Os rascunhos da aba (decisão 150) não passam de um teste para o outro.
  window.sessionStorage.clear()
})

// O jsdom não calcula layout nem rola: quem pede para trazer um trecho à vista não tem o que fazer aqui.
Element.prototype.scrollIntoView ??= () => {}
