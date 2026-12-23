import { describe, expect, it } from "vitest"

import {
  conversaoDaSolucao,
  type ItemDaSolucao,
  LINHA_VAZIA,
  linhasDaProposta,
  linhasDosItens,
  oQueFaltaNasLinhas,
} from "@/lib/dominio/itens-da-solucao"

const pagina: ItemDaSolucao = {
  id: "i1",
  descricao: "Página impressa",
  unidade: "Página",
  quantidade: 100000,
  codigoCatalogo: "27502",
  conta: "40 × 2.500 = 100.000",
  substitui: [
    { itemId: "t1", descricao: "Toner", total: 40 },
    { itemId: "saiu", descricao: "Cilindro", total: 2 },
  ],
  avisos: [],
  premissas: [],
}
const instalacao: ItemDaSolucao = {
  id: "i2", descricao: "Instalação", unidade: "Serviço", quantidade: 1, substitui: [], avisos: [], premissas: [],
}

describe("o que se compra na solução escolhida (decisão 181)", () => {
  it("abre o que está gravado; o item que saiu dos DFDs não volta marcado", () => {
    expect(linhasDosItens([pagina, instalacao], ["t1"])).toEqual([
      { descricao: "Página impressa", unidade: "Página", quantidade: "100.000,00", codigoCatalogo: "27502",
        conta: "40 × 2.500 = 100.000", substitui: ["t1"] },
      { descricao: "Instalação", unidade: "Serviço", quantidade: "1,00", codigoCatalogo: "", conta: "", substitui: [] },
    ])
  })

  it("a proposta da IA sem quantidade fica em branco e diz o que falta", () => {
    expect(linhasDaProposta([
      { descricao: "Página", unidade: "Página", quantidade: 5, conta: "5 × 1 = 5", substitui: ["t1"] },
      { descricao: "Mensalidade", unidade: "Mês", substitui: [], falta: "Informe os meses." },
    ])).toEqual([
      { descricao: "Página", unidade: "Página", quantidade: "5,00", codigoCatalogo: "", conta: "5 × 1 = 5", substitui: ["t1"] },
      { descricao: "Mensalidade", unidade: "Mês", quantidade: "", codigoCatalogo: "", conta: "", substitui: [],
        falta: "Informe os meses." },
    ])
  })

  it("diz o que falta e de qual item; a lista vazia salva", () => {
    const cheia = { ...LINHA_VAZIA, descricao: "Página", unidade: "Página", quantidade: "5" }
    expect(oQueFaltaNasLinhas([])).toBeNull()
    expect(oQueFaltaNasLinhas([cheia])).toBeNull()
    expect(oQueFaltaNasLinhas([LINHA_VAZIA])).toBe("Informe a descrição do item.")
    expect(oQueFaltaNasLinhas([cheia, { ...cheia, unidade: " " }])).toBe("Informe a unidade do item 2.")
    expect(oQueFaltaNasLinhas([{ ...cheia, quantidade: "0,00" }])).toBe("Informe a quantidade do item.")
  })

  it("escreve a conversão em tabela na memória das quantidades", () => {
    const texto = conversaoDaSolucao("Outsourcing", [pagina, instalacao])
    expect(texto).toContain("Na solução escolhida (Outsourcing), as quantidades a contratar são:")
    expect(texto).toContain("Página impressa")
    expect(texto).toContain("Toner, Cilindro")
    expect(texto).toContain("40 × 2.500 = 100.000")
  })
})
