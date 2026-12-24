import { describe, expect, it } from "vitest"
import { avisoDaGeracao, separarAvisosDoRascunho } from "./avisos-do-rascunho"

describe("separarAvisosDoRascunho", () => {
  it("deixa à vista a referência federal e o que a IA deixou de fora, separados dos demais", () => {
    const federal =
      "O texto traz referência do âmbito federal que o processo não indica: SICAF. A minuta da AGU é federal; confira."
    const deFora = "A IA deixou de fora o que estava escrito. Se ainda vale, inclua de novo: “A entrega é central.”"
    const fonte = "A pesquisa de preços não foi integrada ao pedido."

    expect(separarAvisosDoRascunho([fonte, federal, deFora])).toEqual({
      aVista: [federal, deFora],
      demais: [fonte],
    })
  })

  it("sem avisos, as duas listas ficam vazias", () => {
    expect(separarAvisosDoRascunho([])).toEqual({ aVista: [], demais: [] })
  })
})

describe("avisoDaGeracao", () => {
  it("avisa quando o texto volta igual ao que estava", () => {
    expect(avisoDaGeracao("1.1. Texto.\n\n1.2. Outro.", "1.1. Texto.\n1.2. Outro.\n")).toBe(
      "A IA não encontrou o que mudar: o texto da seção ficou como estava.",
    )
  })

  it("diz que gerou quando o texto mudou ou a seção estava vazia", () => {
    expect(avisoDaGeracao("1.1. Texto.", "1.1. Texto revisto.")).toMatch(/^Rascunho gerado/)
    expect(avisoDaGeracao("", "")).toMatch(/^Rascunho gerado/)
  })
})
