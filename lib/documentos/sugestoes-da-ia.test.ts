import { describe, expect, it } from "vitest"

import { sugestoesPendentes, trechoNoTexto } from "@/lib/documentos/sugestoes-da-ia"

describe("sugestões da IA a conferir (ADR 188)", () => {
  const texto = "b) Quantidades:\n- 150 mesas (300 pessoas, 1 mesa para 2 pessoas).\n- 300 cadeiras."

  it("fica pendente o que ainda está no texto como a IA propôs", () => {
    expect(sugestoesPendentes(["150 mesas (300 pessoas, 1 mesa para 2 pessoas).", "300 cadeiras."], texto)).toEqual([
      "150 mesas (300 pessoas, 1 mesa para 2 pessoas).",
      "300 cadeiras.",
    ])
  })

  it("editar o trecho é conferir", () => {
    expect(sugestoesPendentes(["300 cadeiras."], texto.replace("300 cadeiras", "320 cadeiras"))).toEqual([])
  })

  it("a conferida sai, e espaço e maiúscula não contam", () => {
    expect(sugestoesPendentes(["300 cadeiras.", "300  CADEIRAS."], texto, ["300 cadeiras."])).toEqual([])
  })

  it("repetida conta uma vez e texto vazio não tem pendência", () => {
    expect(sugestoesPendentes(["300 cadeiras.", "300 cadeiras."], texto)).toEqual(["300 cadeiras."])
    expect(sugestoesPendentes(["300 cadeiras."], "  ")).toEqual([])
  })

  it("acha o trecho no campo, também com o espaço mudado", () => {
    expect(trechoNoTexto(texto, "300 cadeiras.")).toEqual({ inicio: texto.indexOf("300 cadeiras."), fim: texto.length })
    const comQuebra = "Use 150 mesas\n(300 pessoas)."
    expect(trechoNoTexto(comQuebra, "150 mesas (300 pessoas).")).toEqual({ inicio: 4, fim: comQuebra.length })
    expect(trechoNoTexto(texto, "2 garçons.")).toBeNull()
    expect(trechoNoTexto(texto, "   ")).toBeNull()
  })
})
