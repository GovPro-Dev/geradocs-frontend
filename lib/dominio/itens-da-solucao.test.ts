import { describe, expect, it } from "vitest"

import type { ItemConsolidado } from "@/lib/api/procurement-client"
import {
  compraDifereDaDemanda,
  conversaoDaSolucao,
  cotadosDaSolucao,
  type ItemDaSolucao,
  itensDaCompra,
  itensSubstituidos,
  LINHA_VAZIA,
  linhasDaProposta,
  linhasDosItens,
  oQueFaltaNasLinhas,
  soComItensDaDemanda,
} from "@/lib/dominio/itens-da-solucao"
import { partesDoTexto } from "@/lib/dominio/tabela"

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
const consolidado = (id: string, descricao: string, total: number, unidade = "UN"): ItemConsolidado => ({
  id, descricao, unidade, total, somavel: true, porSecretaria: [],
})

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

  it("tira das linhas a marca do item que saiu dos DFDs", () => {
    const linha = { ...LINHA_VAZIA, substitui: ["t1", "saiu"] }
    expect(soComItensDaDemanda([linha, LINHA_VAZIA], ["t1"])).toEqual([{ ...LINHA_VAZIA, substitui: ["t1"] }, LINHA_VAZIA])
  })

  it("escreve tudo o que se compra: o item da solução com a conta e os dos DFDs que continuam", () => {
    const texto = conversaoDaSolucao("Outsourcing", itensDaCompra(
      [pagina],
      [
        consolidado("p1", "Papel A4", 500),
        { ...consolidado("c1", "Caneta", 9), somavel: false },
        consolidado("i1", "Página impressa", 100000, "Página"),
      ],
    ))
    expect(texto).toContain("Na solução escolhida (Outsourcing), as quantidades a contratar são:")
    expect(partesDoTexto(texto)).toContainEqual({ tipo: "tabela", linhas: [
      ["Item", "Quantidade", "Unidade", "No lugar de", "Conta"],
      ["Papel A4", "500,00", "UN", "", ""],
      // As secretarias pediram em unidades diferentes: nenhum total é afirmado.
      ["Caneta", "não somável", "", "", ""],
      ["Página impressa", "100.000,00", "Página", "Toner, Cilindro", "40 × 2.500 = 100.000"],
    ] })
  })

  it("compara o que se cota com o que os DFDs pediram, por id e quantidade", () => {
    const toner = consolidado("t1", "Toner", 40)
    const pedida = consolidado("i1", "Página impressa", 5000)
    const comprada = consolidado("i1", "Página impressa", 100000)
    expect(itensSubstituidos({ itens: [toner, pedida], itensCotados: [comprada] })).toEqual(new Set(["t1"]))
    expect(cotadosDaSolucao({ itens: [toner, pedida], itensCotados: [toner, comprada] })).toEqual([comprada])
    expect(compraDifereDaDemanda({ itens: [toner, pedida], itensCotados: [toner, comprada] })).toBe(true)
    expect(compraDifereDaDemanda({ itens: [toner, pedida], itensCotados: [pedida] })).toBe(true)
    expect(compraDifereDaDemanda({ itens: [toner, pedida], itensCotados: [toner, pedida] })).toBe(false)
  })
})
