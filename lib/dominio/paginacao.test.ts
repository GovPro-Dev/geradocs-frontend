import { describe, expect, it } from "vitest"

import { paginasVisiveis } from "@/lib/dominio/paginacao"

describe("paginasVisiveis", () => {
  it("até sete páginas, todas aparecem", () => {
    expect(paginasVisiveis(1, 1)).toEqual([1])
    expect(paginasVisiveis(3, 7)).toEqual([1, 2, 3, 4, 5, 6, 7])
  })

  it("no começo, as cinco primeiras, a lacuna e a última", () => {
    expect(paginasVisiveis(1, 185)).toEqual([1, 2, 3, 4, 5, "lacuna-depois", 185])
    expect(paginasVisiveis(3, 185)).toEqual([1, 2, 3, 4, 5, "lacuna-depois", 185])
  })

  it("no meio, a primeira, as vizinhas da atual e a última, com duas lacunas", () => {
    expect(paginasVisiveis(90, 185)).toEqual([1, "lacuna-antes", 89, 90, 91, "lacuna-depois", 185])
  })

  it("no fim, a primeira, a lacuna e as cinco últimas", () => {
    expect(paginasVisiveis(185, 185)).toEqual([1, "lacuna-antes", 181, 182, 183, 184, 185])
    expect(paginasVisiveis(183, 185)).toEqual([1, "lacuna-antes", 181, 182, 183, 184, 185])
  })

  it("lacuna de uma página só vira a própria página", () => {
    expect(paginasVisiveis(4, 10)).toEqual([1, 2, 3, 4, 5, "lacuna-depois", 10])
    expect(paginasVisiveis(7, 10)).toEqual([1, "lacuna-antes", 6, 7, 8, 9, 10])
  })

  it("nunca mostra mais de sete posições", () => {
    for (let atual = 1; atual <= 40; atual++) {
      const marcas = paginasVisiveis(atual, 40)
      expect(marcas.length).toBeLessThanOrEqual(7)
      expect(marcas).toContain(atual)
    }
  })
})
