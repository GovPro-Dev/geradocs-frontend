import { describe, expect, it } from "vitest"
import { avisoDaGeracao, separarAvisosDoRascunho } from "./avisos-do-rascunho"

describe("separarAvisosDoRascunho", () => {
  it("deixa à vista o que pede conferência, separado dos demais", () => {
    const federal =
      "O texto traz referência do âmbito federal que o processo não indica: SICAF. A minuta da AGU é federal; confira."
    const deFora = "A IA deixou de fora o que estava escrito. Se ainda vale, inclua de novo: “A entrega é central.”"
    const lacuna = "Virou lacuna, porque o processo não registra o motivo. Se estiver certo, escreva de novo: “A.”"
    const etp = "O texto cita o ETP, que não tem seção escrita para a IA consultar. Confira a citação."
    const fonte = "A pesquisa de preços não foi integrada ao pedido."

    expect(separarAvisosDoRascunho([fonte, federal, deFora, lacuna, etp])).toEqual({
      aVista: [federal, deFora, lacuna, etp],
      demais: [fonte],
    })
  })

  it("o que ficou fora do que a IA leu aparece à vista, com a frase inteira como veio (§199)", () => {
    const cortado =
      "A IA deixou de fora, da seção “Modelo de Gestão do Contrato” do documento TR, em elaboração: Fiscalização"
      + " Técnica e Fiscalização Administrativa, em parte; começo da seção e Preposto, por tamanho; 3 cláusulas"
      + " “(Se for o caso)” ainda não escolhidas."
    expect(separarAvisosDoRascunho([cortado])).toEqual({ aVista: [cortado], demais: [] })
  })

  it("o que a plataforma acrescentou ou mandou conferir aparece à vista (ADR-190 do back-end)", () => {
    const avisos = [
      "Acrescentado pela plataforma, de ETP, seção “Requisitos”: “Garantia de 36 meses.” Confira o lugar da frase.",
      "Confira o número: TR, seção “Pagamento”, diz “20 dias”, e o texto traz outro.",
      "Confira: O texto diz 10 postos de servente, e o DFD pede 12 postos.",
      "Divergência aberta sobre objeto: o cadastro do processo diz outro.",
      "Falta decidir para esta seção: modo de disputa.",
    ]
    expect(separarAvisosDoRascunho(avisos)).toEqual({ aVista: avisos, demais: [] })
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
