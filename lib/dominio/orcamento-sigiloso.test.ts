import { describe, expect, it } from "vitest"

import { documentoSemOrcamento, lembreteDoSigilo, TEXTO_DO_ORCAMENTO_SIGILOSO } from "@/lib/dominio/orcamento-sigiloso"

describe("o orçamento sigiloso nos documentos", () => {
  it("tira o valor só do que o fornecedor lê, e só com sigilo", () => {
    for (const tipo of ["TR", "Edital", "Aviso", "Contrato"] as const) {
      expect(documentoSemOrcamento(tipo, true)).toBe(true)
      expect(documentoSemOrcamento(tipo, false)).toBe(false)
      expect(documentoSemOrcamento(tipo, undefined)).toBe(false)
    }
    for (const tipo of ["ETP", "Cotação", "Mapa", null, undefined] as const) {
      expect(documentoSemOrcamento(tipo, true)).toBe(false)
    }
  })

  it("lembra do bloco no documento que o leva, e do anexo na minuta do contrato", () => {
    expect(lembreteDoSigilo("Edital")).toContain("leva o bloco que informa o sigilo")
    expect(lembreteDoSigilo("Contrato")).toContain("anexo do edital")
  })

  it("cita o artigo e não traz valor", () => {
    expect(TEXTO_DO_ORCAMENTO_SIGILOSO).toContain("art. 24 da Lei nº 14.133/2021")
    expect(TEXTO_DO_ORCAMENTO_SIGILOSO).not.toContain("R$")
  })
})
