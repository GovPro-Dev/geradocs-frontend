import { describe, expect, it } from "vitest"

import { formatosLegiveis } from "./arquivos"

describe("formatosLegiveis", () => {
  it("mostra só as extensões, em maiúsculas", () => {
    expect(formatosLegiveis(".pdf,.docx,.doc")).toBe("PDF, DOCX, DOC")
    expect(formatosLegiveis("application/pdf,.pdf, .docx")).toBe("PDF, DOCX")
  })

  it("sem extensão nenhuma, não mostra nada", () => {
    expect(formatosLegiveis("")).toBe("")
    expect(formatosLegiveis("image/*")).toBe("")
  })
})
