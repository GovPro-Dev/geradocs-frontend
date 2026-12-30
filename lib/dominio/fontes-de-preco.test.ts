import { describe, expect, it } from "vitest"

import {
  ehFonteCanonica,
  FONTES_DE_PRECO,
  fonteDeclarada,
  fontesDaPesquisa,
  fundamentoDaFonte,
  PREFIXO_DA_FONTE,
} from "@/lib/dominio/fontes-de-preco"
import type { TipoDaFonte } from "@/lib/api/procurement-client"

/**
 * As fontes de pesquisa de preços.
 *
 * <p>São os cinco parâmetros do Art. 23, § 1º, da Lei 14.133/21. A escolha vive
 * na memória de cálculo — é lá que o controle procura de onde saiu o preço —, e
 * é de lá que a tela a lê de volta.
 */
describe("fontes de pesquisa de preços", () => {
  it("toda fonte cita o parâmetro legal, literalmente", () => {
    // Parafrasear artigo de lei em documento de contratação é defeito, não
    // estilo: o fundamento vai como está escrito.
    for (const fonte of FONTES_DE_PRECO) {
      expect(fonte.fundamento, fonte.rotulo).toMatch(/^Art\. 23, § 1º, [IV]+, Lei 14\.133\/21$/)
      expect(fonte.rotulo.trim()).not.toBe("")
    }
  })

  it("os dois parâmetros preferenciais vêm primeiro, e a pesquisa direta por último", () => {
    // A IN SEGES 65/2021 prioriza o painel e as contratações similares, e manda
    // evitar que a cotação com fornecedores seja a única fonte.
    expect(FONTES_DE_PRECO[0]?.fundamento).toContain("I,")
    expect(FONTES_DE_PRECO.at(-1)?.rotulo).toMatch(/três fornecedores/)
    expect(FONTES_DE_PRECO.at(-1)?.fundamento).toContain("IV,")
  })

  it("lê de volta a fonte declarada na memória de cálculo", () => {
    const memoria = [
      "O valor estimado resulta dos preços unitários referenciais.",
      `${PREFIXO_DA_FONTE} Base nacional de notas fiscais eletrônicas.`,
      "[Anexar os documentos de suporte.]",
    ].join("\n\n")

    // É isso que faz a marcação sobreviver a trocar de seção: ela não vive na
    // memória da aba, vive no texto que a seção guarda.
    expect(fonteDeclarada(memoria)).toBe("Base nacional de notas fiscais eletrônicas")

    // Com o fundamento junto — que é como a plataforma o escreve — o rótulo
    // volta limpo, senão a fonte da lei pareceria uma "outra".
    expect(
      fonteDeclarada(
        `${PREFIXO_DA_FONTE} Base nacional de notas fiscais eletrônicas`
          + " (Art. 23, § 1º, V, Lei 14.133/21).",
      ),
    ).toBe("Base nacional de notas fiscais eletrônicas")
  })

  it("memória sem a linha, ou com ela vazia, não declara fonte nenhuma", () => {
    expect(fonteDeclarada("Texto qualquer.")).toBeNull()
    expect(fonteDeclarada("")).toBeNull()
    expect(fonteDeclarada(`${PREFIXO_DA_FONTE}   `)).toBeNull()
  })

  it("fonte fora da lista é aceita, e não tem fundamento a citar", () => {
    // Contratação municipal tem exceção: recusá-la transformaria orientação em
    // obstáculo. O que a plataforma não faz é inventar o artigo dela.
    expect(ehFonteCanonica("Cotação do consórcio intermunicipal")).toBe(false)
    expect(fundamentoDaFonte("Cotação do consórcio intermunicipal")).toBeNull()
    const primeira = FONTES_DE_PRECO[0]!
    expect(ehFonteCanonica(primeira.rotulo)).toBe(true)
    expect(fundamentoDaFonte(primeira.rotulo)).toBe(primeira.fundamento)
  })
})

describe("as fontes que a pesquisa usou (§199.4)", () => {
  const preco = (tipoDaFonte: TipoDaFonte, fonte: string, fornecedor = "", desconsiderada = false) => ({
    tipoDaFonte,
    fonte,
    fornecedor,
    desconsiderada: desconsiderada ? { motivo: "Fora do padrão", em: "2026-12-30" } : null,
  })
  const PAINEL = "Painel de Preços do Governo Federal (Compras.gov.br)"
  const SIMILARES =
    "Contratações similares da Administração Pública, em execução ou concluídas no último ano"

  it("junta as duas bases públicas, na ordem da lei, com os dois incisos", () => {
    const fontes = fontesDaPesquisa([
      preco("contratacao-similar", "Contratações similares (PNCP) - compra 1/2026, item 7"),
      preco("sistema-oficial", `${PAINEL} - CATMAT 461828 - compra 9/2026, item 1`),
      preco("contratacao-similar", "Contratações similares (PNCP) - compra 2/2026, item 1"),
    ])

    expect(fontes).toBe(`${PAINEL}; ${SIMILARES}`)
    expect(ehFonteCanonica(fontes!)).toBe(true)
    expect(fundamentoDaFonte(fontes!)).toBe("Art. 23, § 1º, I e II, Lei 14.133/21")
    // Escrita na memória e lida de volta, é a mesma.
    expect(fonteDeclarada(`${PREFIXO_DA_FONTE} ${fontes} (${fundamentoDaFonte(fontes!)}).`)).toBe(fontes)
  })

  it("todas as fontes da lista juntas cabem no processo e citam os incisos em ordem", () => {
    const fontes = fontesDaPesquisa([
      preco("fornecedor", "Pesquisa direta", "A"),
      preco("fornecedor", "Pesquisa direta", "B"),
      preco("fornecedor", "Pesquisa direta", "C"),
      preco("notas-fiscais", "Base nacional de notas fiscais eletrônicas"),
      preco("referencia-publicada", "Sítio eletrônico: loja.exemplo.com.br"),
      preco("referencia-publicada", "Tabela de referência: SINAPI 87529, ES, 10/2026"),
      preco("sistema-oficial", "Banco de Preços em Saúde (BPS) - CATMAT 267778"),
      preco("sistema-oficial", PAINEL),
      preco("contratacao-similar", "Contrato 1/2026"),
    ])

    expect(fontes?.split("; ")).toEqual(FONTES_DE_PRECO.map((fonte) => fonte.rotulo))
    expect(fontes!.length).toBeLessThanOrEqual(500)
    expect(fundamentoDaFonte(fontes!)).toBe("Art. 23, § 1º, I, II, III, IV e V, Lei 14.133/21")
  })

  it("o preço desconsiderado não é fonte da estimativa", () => {
    expect(
      fontesDaPesquisa([
        preco("sistema-oficial", PAINEL),
        preco("contratacao-similar", "Contrato 1/2026", "", true),
      ]),
    ).toBe(PAINEL)
  })

  it.each([
    ["sem preço", []],
    ["com fonte que a lista não nomeia", [preco("sistema-oficial", PAINEL), preco("outra", "Laudo da comissão")]],
    [
      "com menos de três fornecedores",
      [preco("fornecedor", "Pesquisa direta", "A"), preco("fornecedor", "Pesquisa direta", " a "),
        preco("fornecedor", "Pesquisa direta", "B")],
    ],
  ])("%s, não diz nada: quem escolhe é o servidor", (_, coletas) => {
    expect(fontesDaPesquisa(coletas)).toBeNull()
  })
})
