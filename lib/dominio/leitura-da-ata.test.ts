import { describe, expect, it } from "vitest"

import { alternativaDaAta, oQueFaltaNaLeitura } from "@/lib/dominio/leitura-da-ata"

describe("oQueFaltaNaLeitura", () => {
  const COMPLETA = { orgao: "Município", numero: "1/2026", objeto: "Papel" }

  it.each([
    [COMPLETA, null],
    [{ ...COMPLETA, orgao: " " }, "Informe o órgão gerenciador."],
    [{ ...COMPLETA, orgao: "x".repeat(256) }, "Encurte o órgão gerenciador: são 256 caracteres, e cabem 255."],
    [{ ...COMPLETA, numero: "x".repeat(61) }, "Encurte o número da ATA: são 61 caracteres, e cabem 60."],
    [{ ...COMPLETA, objeto: "x".repeat(501) }, "Encurte o objeto da ATA: são 501 caracteres, e cabem 500."],
    [{ ...COMPLETA, objeto: "x".repeat(500) }, null],
  ])("caso %#", (dados, falta) => {
    expect(oQueFaltaNaLeitura(dados)).toBe(falta)
  })
})

describe("alternativaDaAta (decisão 217)", () => {
  it("diz só o que foi conferido, e não entra escolhida", () => {
    expect(alternativaDaAta({ orgao: " Município ", numero: "1/2026", objeto: "Papel A4.", vigencia: "30/11/2027" })).toEqual({
      nome: "Adesão à Ata de Registro de Preços 1/2026: Município",
      descricao:
        "Aderir à Ata de Registro de Preços 1/2026, gerenciada por Município, vigente até 30/11/2027. Objeto registrado: Papel A4.",
      vantagens: "",
      limitacoes: "",
      fonte: "Ata de Registro de Preços 1/2026, Município",
      selecionada: false,
    })
  })

  it("sem número, objeto nem vigência não inventa nenhum, e o nome cabe no servidor", () => {
    const { nome, descricao, fonte } = alternativaDaAta({ orgao: "x".repeat(255), numero: "", objeto: " ", vigencia: "" })
    expect(nome).toHaveLength(160)
    expect(nome.endsWith("...")).toBe(true)
    expect(descricao).toBe(`Aderir à Ata de Registro de Preços, gerenciada por ${"x".repeat(255)}.`)
    expect(fonte.length).toBeLessThanOrEqual(500)
  })
})
