import { describe, expect, it } from "vitest"
import { separarAvisosDoRascunho } from "./avisos-do-rascunho"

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
