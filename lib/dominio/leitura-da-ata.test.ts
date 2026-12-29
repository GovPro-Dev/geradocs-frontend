import { describe, expect, it } from "vitest"

import { oQueFaltaNaLeitura } from "@/lib/dominio/leitura-da-ata"

describe("oQueFaltaNaLeitura", () => {
  const COMPLETA = { alternativaId: "a", orgao: "Município", numero: "1/2026", objeto: "Papel" }

  it.each([
    [COMPLETA, null],
    [{ ...COMPLETA, alternativaId: "" }, "Escolha a alternativa de mercado desta ATA."],
    [{ ...COMPLETA, orgao: " " }, "Informe o órgão gerenciador."],
    [{ ...COMPLETA, orgao: "x".repeat(256) }, "Encurte o órgão gerenciador: são 256 caracteres, e cabem 255."],
    [{ ...COMPLETA, numero: "x".repeat(61) }, "Encurte o número da ATA: são 61 caracteres, e cabem 60."],
    [{ ...COMPLETA, objeto: "x".repeat(501) }, "Encurte o objeto da ATA: são 501 caracteres, e cabem 500."],
    [{ ...COMPLETA, objeto: "x".repeat(500) }, null],
  ])("caso %#", (dados, falta) => {
    expect(oQueFaltaNaLeitura(dados)).toBe(falta)
  })
})
