import { describe, expect, it } from "vitest"

import { textoDaFaixa } from "@/lib/dominio/contratacoes-da-alternativa"

const faixa = { itemId: "i", item: "Papel A4", unidade: "Resma", menor: 21, maior: 24.9, contratacoes: 2 }

describe("a faixa de preço da alternativa", () => {
  it("diz o menor, o maior e quantas contratações", () => {
    expect(textoDaFaixa(faixa, true)).toMatch(/21,00 a .*24,90 · 2 contratações, com a de origem$/)
    expect(textoDaFaixa({ ...faixa, maior: 21, contratacoes: 1 }, false)).toMatch(/21,00 · 1 contratação$/)
  })

  it("sem valor à vista, não diz faixa", () => {
    expect(textoDaFaixa({ ...faixa, menor: null }, false)).toBeNull()
    expect(textoDaFaixa({ ...faixa, maior: null }, false)).toBeNull()
  })
})
