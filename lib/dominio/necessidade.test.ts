import { describe, expect, it } from "vitest"

import { descricaoDaNecessidade, naturezaDaNecessidade, valorDaNecessidade } from "@/lib/dominio/necessidade"
import { DESCRICAO_MAX } from "@/lib/dominio/processo"

describe("o que a necessidade preenche", () => {
  it.each([
    ["PURCHASE", "cadeiras", "GOODS"],
    ["WORKS", "construir creche", "WORKS_AND_ENGINEERING"],
    ["ENGINEERING_SERVICE", "conserto do telhado", "WORKS_AND_ENGINEERING"],
    ["SERVICE", "dedetização dos prédios", "SERVICES"],
    // Pode ter empregados à disposição do órgão: quem diz é o servidor.
    ["SERVICE", "limpeza das escolas", ""],
    ["SERVICE", "vigilância do paço", ""],
    ["RENTAL", "alugar impressoras", ""],
    [undefined, "atender a secretaria", ""],
  ] as const)("natureza de %s em %s", (tipo, texto, natureza) => {
    expect(naturezaDaNecessidade(tipo, texto)).toBe(natureza)
  })

  it("a descrição fica numa linha e cabe no limite, sem palavra cortada", () => {
    expect(descricaoDaNecessidade("  Cadeiras\n para  a escola ")).toBe("Cadeiras para a escola")
    const longa = descricaoDaNecessidade("palavra ".repeat(200))
    expect(longa.length).toBeLessThanOrEqual(DESCRICAO_MAX)
    expect(longa.endsWith("palavra")).toBe(true)
    expect(descricaoDaNecessidade("x".repeat(1500))).toHaveLength(DESCRICAO_MAX)
  })

  it.each([
    ["cadeiras, cerca de R$ 50 mil", "50.000,00"],
    ["reforma de R$ 1,5 milhão", "1.500.000,00"],
    ["duas creches por R$ 2 milhões", "2.000.000,00"],
    ["notebooks, R$ 12.345,67 no total", "12.345,67"],
    ["cadeiras por R$ 800", "800,00"],
    ["cadeiras novas", ""],
    ["cadeiras de R$ 0", ""],
    // Dois valores, ou o preço de uma parte: o total ninguém disse.
    ["entre R$ 10 mil e R$ 20 mil", ""],
    ["30 cadeiras de R$ 200 cada", ""],
    ["aluguel de R$ 3.000,00 por mês", ""],
  ])("valor de: %s", (texto, valor) => {
    expect(valorDaNecessidade(texto)).toBe(valor)
  })
})
