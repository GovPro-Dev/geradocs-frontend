import { describe, expect, it } from "vitest"

import { documentoSemOrcamento, TEXTO_DO_ORCAMENTO_SIGILOSO } from "@/lib/dominio/orcamento-sigiloso"

describe("o orçamento sigiloso nos documentos", () => {
  it("tira o valor só do que o fornecedor lê, e só com sigilo", () => {
    for (const tipo of ["TR", "Edital", "Aviso"] as const) {
      expect(documentoSemOrcamento(tipo, true)).toBe(true)
      expect(documentoSemOrcamento(tipo, false)).toBe(false)
      expect(documentoSemOrcamento(tipo, undefined)).toBe(false)
    }
    for (const tipo of ["ETP", "Cotação", "Mapa", "Contrato", null, undefined] as const) {
      expect(documentoSemOrcamento(tipo, true)).toBe(false)
    }
  })

  it("cita o artigo e não traz valor", () => {
    expect(TEXTO_DO_ORCAMENTO_SIGILOSO).toContain("art. 24 da Lei nº 14.133/2021")
    expect(TEXTO_DO_ORCAMENTO_SIGILOSO).not.toContain("R$")
  })
})
