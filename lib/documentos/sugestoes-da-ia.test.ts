import { describe, expect, it } from "vitest"

import { marcasNoTexto, sugestoesEmOrdem, sugestoesPendentes, trechoNoTexto } from "@/lib/documentos/sugestoes-da-ia"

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

describe("a marca no próprio texto (decisão 216)", () => {
  const texto = "Prazo de 30 dias. Garantia de 12 meses. Prazo de 30 dias."

  it("marca todas as vezes que o trecho aparece, na ordem do texto", () => {
    const marcas = marcasNoTexto(texto, ["Garantia de 12 meses.", "Prazo de 30 dias."])
    expect(marcas.map(({ inicio, fim }) => texto.slice(inicio, fim))).toEqual([
      "Prazo de 30 dias.",
      "Garantia de 12 meses.",
      "Prazo de 30 dias.",
    ])
    expect(sugestoesEmOrdem(texto, ["Garantia de 12 meses.", "Prazo de 30 dias.", "Garantia de 12 meses."])).toEqual([
      "Prazo de 30 dias.",
      "Garantia de 12 meses.",
    ])
  })

  it("não põe uma marca por cima da outra, e a de dentro aparece quando é a vez dela", () => {
    const dentro = ["12 meses", "Garantia de 12 meses."]
    expect(marcasNoTexto(texto, dentro).map((marca) => marca.sugestao)).toEqual(["Garantia de 12 meses."])
    expect(marcasNoTexto(texto, dentro, "12 meses").map((marca) => marca.sugestao)).toEqual(["12 meses"])
    // Nenhuma some da conferência: sem ela, a seção não seria aprovada e ninguém saberia por quê.
    expect(sugestoesEmOrdem(texto, dentro)).toEqual(["Garantia de 12 meses.", "12 meses"])
  })

  it("começando juntas, fica a mais longa", () => {
    expect(marcasNoTexto(texto, ["Prazo de 30", "Prazo de 30 dias."])[0]?.sugestao).toBe("Prazo de 30 dias.")
  })

  it("sem o trecho no texto não há marca, e ele vai para o fim da ordem", () => {
    expect(marcasNoTexto(texto, ["2 garçons.", " "])).toEqual([])
    expect(sugestoesEmOrdem(texto, ["2 garçons.", "Prazo de 30 dias."])).toEqual(["Prazo de 30 dias.", "2 garçons."])
  })
})
