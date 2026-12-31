import { describe, expect, it } from "vitest"

import {
  LIMITE_DA_ORIENTACAO,
  LIMITE_DO_TEXTO_PARA_A_IA,
  sobraDaOrientacao,
  tamanhoParaAIa,
  textoGrandeDemaisParaAIa,
} from "@/lib/documentos/orientacao"

describe("orientação à IA (§91)", () => {
  it("o limite é de 1000 caracteres, o mesmo do servidor (ADR-073)", () => {
    expect(LIMITE_DA_ORIENTACAO).toBe(1000)
    expect(sobraDaOrientacao("a".repeat(1000))).toBe(0)
    expect(sobraDaOrientacao("a".repeat(1001))).toBe(-1)
  })

  it("conta como o servidor conta: sem as bordas e com os espaços juntados", () => {
    expect(sobraDaOrientacao("  Entrega   em lotes.  ")).toBe(LIMITE_DA_ORIENTACAO - "Entrega em lotes.".length)
    expect(sobraDaOrientacao("a".repeat(LIMITE_DA_ORIENTACAO + 3))).toBe(-3)
  })
})

describe("o tamanho do texto que a IA lê (§132 e §183)", () => {
  const prosa = (tamanho: number) => "a".repeat(tamanho)
  const tabela = (linhas: number) => Array.from({ length: linhas }, (_, i) => `${i + 1} | ${prosa(290)} | UN`).join("\n")

  it("até o limite cabe, e um a mais não", () => {
    expect(textoGrandeDemaisParaAIa(undefined)).toBe(false)
    expect(textoGrandeDemaisParaAIa(prosa(LIMITE_DO_TEXTO_PARA_A_IA))).toBe(false)
    expect(textoGrandeDemaisParaAIa(prosa(LIMITE_DO_TEXTO_PARA_A_IA + 1))).toBe(true)
  })

  it("a tabela de 200 itens não tira a IA da seção", () => {
    const texto = `Análise dos preços.\n${tabela(200)}\nConclusão.`
    expect(texto.length).toBeGreaterThan(LIMITE_DO_TEXTO_PARA_A_IA)
    expect(tamanhoParaAIa(texto)).toBe("Análise dos preços.\nConclusão.".length)
    expect(textoGrandeDemaisParaAIa(texto)).toBe(false)
  })

  it("com a tabela, o resto do texto continua contando", () => {
    expect(textoGrandeDemaisParaAIa(`${prosa(LIMITE_DO_TEXTO_PARA_A_IA + 1)}\n${tabela(10)}`)).toBe(true)
  })

  it("acima do que a seção grava, a tabela também conta", () => {
    const texto = tabela(400)
    expect(tamanhoParaAIa(texto)).toBe(texto.length)
    expect(textoGrandeDemaisParaAIa(texto)).toBe(true)
  })
})
