import { describe, expect, it } from "vitest"

import { comAOrigemDeNovo, jaEstaNoTexto, origensParaTrazer } from "@/lib/dominio/reaproveitamento"
import { origemDaSecao } from "@/lib/teste/reaproveitamento"

describe("o texto de outro documento na seção (§178)", () => {
  it("reconhece o texto que já está na seção, com ou sem linhas em branco", () => {
    expect(jaEstaNoTexto("Início.\nUm.\nDois.\nFim.", " Um.\n\nDois.\n")).toBe(true)
    expect(jaEstaNoTexto("Início.", "Um.")).toBe(false)
  })

  it("só oferece a origem que tem texto e que a seção ainda não tem", () => {
    const vazia = origemDaSecao({ secaoDeOrigem: "2" })
    delete vazia.texto
    delete vazia.resumo
    const nova = origemDaSecao({ secaoDeOrigem: "3", texto: "Outro texto." })
    expect(origensParaTrazer([origemDaSecao(), vazia, nova], "Antes. São 120 cadeiras.")).toEqual([nova])
  })

  it("troca só o trecho antigo e mantém o que foi escrito em volta", () => {
    expect(comAOrigemDeNovo("Antes.\nSão 120 cadeiras.\nDepois.", "São 120 cadeiras.", "São 200 cadeiras.\n")).toBe(
      "Antes.\nSão 200 cadeiras.\nDepois.",
    )
  })

  it("com o trecho já mudado, acrescenta ao fim; na seção vazia, é o texto", () => {
    expect(comAOrigemDeNovo("São umas 120.", "São 120 cadeiras.", "São 200 cadeiras.")).toBe(
      "São umas 120.\nSão 200 cadeiras.",
    )
    expect(comAOrigemDeNovo("", "", "São 200 cadeiras.")).toBe("São 200 cadeiras.")
  })
})
