import { describe, expect, it } from "vitest"

import { alteracaoDaVersao, dispositivosQueMudaram, normasQueAlteraram } from "@/lib/normas/norma-geral"

describe("o que mudou numa versão da norma geral", () => {
  it("junta as normas que alteraram como se escreve", () => {
    expect(normasQueAlteraram("Lei nº 15.299, de 2026")).toBe("Lei nº 15.299, de 2026")
    expect(normasQueAlteraram("Lei nº 15.001, de 2027; Lei nº 15.002, de 2027")).toBe(
      "Lei nº 15.001, de 2027 e Lei nº 15.002, de 2027",
    )
    expect(normasQueAlteraram("Lei nº 1, de 2027; Lei nº 2, de 2027; Medida Provisória nº 3, de 2027")).toBe(
      "Lei nº 1, de 2027, Lei nº 2, de 2027 e Medida Provisória nº 3, de 2027",
    )
  })

  it("mostra até seis dispositivos e conta o resto", () => {
    expect(dispositivosQueMudaram(["art. 75, II"])).toBe("art. 75, II")
    const seis = ["art. 1º", "art. 2º", "art. 3º", "art. 4º", "art. 5º", "art. 6º"]
    expect(dispositivosQueMudaram(seis)).toBe("art. 1º; art. 2º; art. 3º; art. 4º; art. 5º; art. 6º")
    expect(dispositivosQueMudaram([...seis, "art. 7º", "art. 8º"])).toBe(
      "art. 1º; art. 2º; art. 3º; art. 4º; art. 5º; art. 6º e mais 2",
    )
  })

  it("diz quem alterou e o quê, e nada sem norma", () => {
    expect(alteracaoDaVersao("Lei nº 15.299, de 2026", ["art. 75, II", "art. 90, § 8º"])).toBe(
      "alterada pela Lei nº 15.299, de 2026: art. 75, II; art. 90, § 8º",
    )
    expect(alteracaoDaVersao("Lei nº 15.299, de 2026", [])).toBe("alterada pela Lei nº 15.299, de 2026")
    expect(alteracaoDaVersao(null, [])).toBeNull()
  })
})
