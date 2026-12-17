import { describe, expect, it } from "vitest"

import { errosDoDimensionamento, inteiroDigitado } from "@/lib/implantacao/dimensionamento"

describe("dados do órgão: as faixas do servidor", () => {
  it("lê o número com ou sem ponto de milhar, e recusa o resto", () => {
    expect(inteiroDigitado("1.200")).toBe(1200)
    expect(inteiroDigitado(" 15 ")).toBe(15)
    expect(inteiroDigitado("0")).toBe(0)
    expect(inteiroDigitado("")).toBeNull()
    expect(inteiroDigitado("12,5")).toBeNull()
    expect(inteiroDigitado("-3")).toBeNull()
    expect(inteiroDigitado("doze")).toBeNull()
  })

  it("aceita as bordas e recusa o que passa delas", () => {
    expect(errosDoDimensionamento("1", "0")).toEqual({})
    expect(errosDoDimensionamento("100.000", "10.000")).toEqual({})
    expect(errosDoDimensionamento("0", "0").servidores).toBe("O número de servidores vai de 1 a 100.000.")
    expect(errosDoDimensionamento("100001", "0").servidores).toBeDefined()
    expect(errosDoDimensionamento("", "0").servidores).toBeDefined()
    expect(errosDoDimensionamento("10", "10001").processosPorMes).toBe(
      "A média de processos por mês vai de 0 a 10.000.",
    )
    expect(errosDoDimensionamento("10", "").processosPorMes).toBeDefined()
  })
})
