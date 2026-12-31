import { describe, expect, it } from "vitest"

import { FONTES_PADRAO, fontesDaIa, type LeituraDaIa } from "@/lib/documentos/fontes-da-ia"
import type { OrigemDaSecao, TipoDocumento } from "@/lib/types"

/**
 * O que a dica do "Gerar com IA" diz que a IA leu. Espelha `prepareSection` do servidor da API: prometer mais do que
 * ele manda leva a pessoa a confiar numa conferência que não houve, e dizer menos esconde o que foi lido.
 */
const NA_ESTRUTURA_PROPRIA: LeituraDaIa = { comModelo: false, semOrcamento: false, origens: [] }
const NA_MINUTA: LeituraDaIa = { ...NA_ESTRUTURA_PROPRIA, comModelo: true }

const origem = (extras: Partial<OrigemDaSecao> = {}): OrigemDaSecao => ({
  secao: "1",
  documento: "ETP",
  secaoDeOrigem: "7",
  titulo: "Descrição da Solução",
  rotulo: "ETP, versão 2",
  texto: "O texto da seção.",
  lidaPelaIa: false,
  mudou: false,
  ...extras,
})

const PESQUISA = "na pesquisa de preços"
const PCA = "no PCA"

describe("o que a IA lê em toda seção", () => {
  it("o DFD, o processo e as normas", () => {
    expect(FONTES_PADRAO).toBe("no DFD, no processo e nas normas")
    expect(fontesDaIa(undefined, undefined, NA_ESTRUTURA_PROPRIA)).toBe(FONTES_PADRAO)
    expect(fontesDaIa("ETP", { id: "1" }, NA_ESTRUTURA_PROPRIA)).toBe(FONTES_PADRAO)
  })

  it("o texto da minuta, onde a seção tem um", () => {
    expect(fontesDaIa("TR", { id: "TC05", assuntos: ["EXECUCAO"], textoDaMinuta: "5.1 O prazo" }, NA_MINUTA)).toBe(
      "no DFD, na minuta, no processo e nas normas",
    )
  })
})

describe("a pesquisa de preços e o PCA na estrutura própria", () => {
  const secoes: Record<TipoDocumento, number> = {
    "Cotação": 5, ETP: 13, Mapa: 6, TR: 10, Edital: 14, Aviso: 8, Contrato: 19,
  }
  const COM_PESQUISA: Partial<Record<TipoDocumento, string[]>> = {
    "Cotação": ["2", "3", "4", "5"], ETP: ["6"], TR: ["9"], Aviso: ["3"],
  }
  const COM_PCA: Partial<Record<TipoDocumento, string[]>> = { ETP: ["2"], TR: ["2"] }

  it.each(Object.entries(secoes) as [TipoDocumento, number][])("%s: só nas seções em que o servidor as manda", (tipo, total) => {
    const codigos = Array.from({ length: total }, (_, i) => String(i + 1))
    const comFonte = (fonte: string) =>
      codigos.filter((id) => fontesDaIa(tipo, { id }, NA_ESTRUTURA_PROPRIA).includes(fonte))

    expect(comFonte(PESQUISA)).toEqual(COM_PESQUISA[tipo] ?? [])
    expect(comFonte(PCA)).toEqual(COM_PCA[tipo] ?? [])
  })

  it("a frase inteira na Cotação e no alinhamento ao PCA", () => {
    expect(fontesDaIa("Cotação", { id: "4" }, NA_ESTRUTURA_PROPRIA)).toBe(
      "no DFD, na pesquisa de preços, no processo e nas normas",
    )
    expect(fontesDaIa("ETP", { id: "2" }, NA_ESTRUTURA_PROPRIA)).toBe("no DFD, no PCA, no processo e nas normas")
  })
})

describe("a pesquisa de preços e o PCA nas minutas da AGU, pelo assunto", () => {
  it.each<[TipoDocumento, string, string[]]>([
    ["TR", "TC10", ["ESTIMATIVA_DO_VALOR"]],
    ["TR", "TS10", ["ESTIMATIVA_DO_VALOR"]],
    ["Edital", "PC04", ["ORCAMENTO"]],
    ["Edital", "TP03", ["ORCAMENTO"]],
    ["Aviso", "AV06", ["JULGAMENTO", "VALOR_ESTIMADO"]],
  ])("%s %s lê a pesquisa", (tipo, id, assuntos) => {
    expect(fontesDaIa(tipo, { id, assuntos }, NA_MINUTA)).toContain(PESQUISA)
    // No orçamento sigiloso o servidor não manda os preços ao documento que o fornecedor lê.
    expect(fontesDaIa(tipo, { id, assuntos }, { ...NA_MINUTA, semOrcamento: true })).toBe(FONTES_PADRAO)
  })

  it.each(["TC02", "TS02"])("TR %s lê o PCA", (id) => {
    expect(fontesDaIa("TR", { id, assuntos: ["NECESSIDADE"] }, NA_MINUTA)).toContain(PCA)
  })

  it("o contrato não recebe a pesquisa, nem no preço", () => {
    expect(fontesDaIa("Contrato", { id: "CC05", assuntos: ["PRECO"] }, NA_MINUTA)).toBe(FONTES_PADRAO)
  })

  it("no modelo, o código igual ao da estrutura própria não diz nada: vale o assunto", () => {
    expect(fontesDaIa("TR", { id: "9" }, NA_MINUTA)).toBe(FONTES_PADRAO)
  })

  it("o sigilo não tira a pesquisa do ETP nem da Cotação, que ficam nos autos", () => {
    expect(fontesDaIa("ETP", { id: "6" }, NA_ESTRUTURA_PROPRIA)).toContain(PESQUISA)
    expect(fontesDaIa("Cotação", { id: "5" }, NA_ESTRUTURA_PROPRIA)).toContain(PESQUISA)
  })
})

describe("o que só entra quando existe", () => {
  it("no levantamento de mercado, as alternativas; a pesquisa, só com contratação para mostrar", () => {
    expect(fontesDaIa("ETP", { id: "5" }, NA_ESTRUTURA_PROPRIA)).toBe(
      "no DFD, nas alternativas de mercado, no processo e nas normas",
    )
    expect(fontesDaIa("ETP", { id: "5" }, { ...NA_ESTRUTURA_PROPRIA, comExemplos: true })).toBe(
      "no DFD, nas alternativas de mercado, na pesquisa de preços, no processo e nas normas",
    )
  })

  it("os outros documentos que a seção aproveita, cada um uma vez", () => {
    const origens = [
      origem(),
      origem({ secaoDeOrigem: "4" }),
      origem({ documento: "Mapa", secaoDeOrigem: "3" }),
      // Sem texto agora, ou do processo anterior: o servidor não manda à IA.
      origem({ documento: "Edital", texto: undefined }),
      origem({ documento: "TR", processoAnterior: "001/2025" }),
    ]
    expect(fontesDaIa("TR", { id: "5" }, { ...NA_ESTRUTURA_PROPRIA, origens })).toBe(
      "no DFD, no ETP, no Mapa de Riscos, no processo e nas normas",
    )
  })

  it("o dado registrado é dito pelo que ele é, e não pelo documento que o guarda", () => {
    const comDado = (secaoDeOrigem: string) =>
      fontesDaIa("Contrato", { id: "1" }, { ...NA_ESTRUTURA_PROPRIA, origens: [origem({ secaoDeOrigem })] })
    for (const codigo of ["ENTREGA", "SRP"]) expect(comDado(codigo)).toBe(FONTES_PADRAO)
    for (const codigo of ["COMPARACAO", "SOLUCAO"]) {
      expect(comDado(codigo)).toBe("no DFD, nas alternativas de mercado, no processo e nas normas")
    }
    for (const codigo of ["FORNECEDOR", "PROPOSTA", "CMED"]) {
      expect(comDado(codigo)).toBe("no DFD, na pesquisa de preços, no processo e nas normas")
    }
  })

  it("com a pesquisa lida, a Cotação não é dita de novo", () => {
    const origens = [origem({ documento: "Cotação", secaoDeOrigem: "5" }), origem({ secaoDeOrigem: "6" })]
    expect(fontesDaIa("TR", { id: "9" }, { ...NA_ESTRUTURA_PROPRIA, origens })).toBe(
      "no DFD, na pesquisa de preços, no ETP, no processo e nas normas",
    )
    expect(fontesDaIa("ETP", { id: "13.1" }, { ...NA_ESTRUTURA_PROPRIA, origens: [origens[0]!] })).toBe(
      "no DFD, na Cotação, no processo e nas normas",
    )
  })

  it("o documento que não cabe no pedido não é prometido", () => {
    const longo = "x".repeat(5000)
    const origens = [
      ...["3", "7", "10"].map((secaoDeOrigem) => origem({ secaoDeOrigem, texto: longo })),
      origem({ documento: "TR", secaoDeOrigem: "5", texto: longo }),
    ]
    expect(fontesDaIa("Mapa", { id: "1" }, { ...NA_ESTRUTURA_PROPRIA, origens })).toBe(
      "no DFD, no ETP, no processo e nas normas",
    )
  })
})
