import { describe, expect, it } from "vitest"

import { celulasDoQuadro, problemaNoTextoDoDespacho, situacaoDosItens, TEXTO_DO_DESPACHO_MAXIMO } from "@/lib/dominio"

describe("o texto do despacho", () => {
  it("em branco pede o texto; o limite conta o texto aparado", () => {
    expect(problemaNoTextoDoDespacho("  \n ")).toBe("Escreva o texto do despacho antes de confirmar.")
    expect(problemaNoTextoDoDespacho(` ${"a".repeat(TEXTO_DO_DESPACHO_MAXIMO)}  `)).toBeNull()
    expect(problemaNoTextoDoDespacho("a".repeat(TEXTO_DO_DESPACHO_MAXIMO + 1))).toBe(
      "O texto do despacho passa de 20.000 caracteres.",
    )
  })
})

describe("o quadro guardado", () => {
  it("vira cabeçalho e linhas, sem linha vazia", () => {
    const quadro = 'ITEM | APONTAMENTO | TRECHO\n1 | Juntar a CND | "juntar" (p. 2)\n\n2 | Corrigir / ajustar | "x"'
    expect(celulasDoQuadro(quadro)).toEqual({
      cabecalho: ["ITEM", "APONTAMENTO", "TRECHO"],
      linhas: [
        ["1", "Juntar a CND", '"juntar" (p. 2)'],
        ["2", "Corrigir / ajustar", '"x"'],
      ],
    })
    expect(celulasDoQuadro("")).toEqual({ cabecalho: [""], linhas: [] })
  })
})

describe("a situação dos itens", () => {
  it("diz quantos estão em aberto, no singular e no plural", () => {
    expect(situacaoDosItens(0, 1)).toBe("O item está resolvido")
    expect(situacaoDosItens(0, 3)).toBe("Os 3 itens estão resolvidos")
    expect(situacaoDosItens(1, 1)).toBe("1 de 1 item em aberto")
    expect(situacaoDosItens(2, 3)).toBe("2 de 3 itens em aberto")
  })
})
