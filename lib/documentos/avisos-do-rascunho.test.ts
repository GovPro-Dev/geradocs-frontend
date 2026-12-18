import { describe, expect, it } from "vitest"
import { avisoDaGeracao, separarAvisosDoRascunho } from "./avisos-do-rascunho"

describe("separarAvisosDoRascunho", () => {
  it("separa o aviso de referência federal dos demais", () => {
    const federal =
      "O texto traz referência do âmbito federal que o processo não indica: SICAF. A minuta da AGU é federal; confira."
    const fonte = "A pesquisa de preços não foi integrada ao pedido."

    expect(separarAvisosDoRascunho([fonte, federal])).toEqual({ federais: [federal], demais: [fonte] })
  })

  it("sem avisos, as duas listas ficam vazias", () => {
    expect(separarAvisosDoRascunho([])).toEqual({ federais: [], demais: [] })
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
