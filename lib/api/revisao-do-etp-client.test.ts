import { describe, expect, it } from "vitest"

import { temRevisaoInteira } from "@/lib/api/revisao-do-etp-client"

describe("a revisão do documento inteiro", () => {
  it("vale para os cinco documentos de texto, e não para a pesquisa de preços nem para o Mapa", () => {
    expect((["ETP", "TR", "Edital", "Aviso", "Contrato"] as const).every(temRevisaoInteira)).toBe(true)
    expect((["Cotação", "Mapa"] as const).some(temRevisaoInteira)).toBe(false)
  })
})
