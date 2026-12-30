import { describe, expect, it } from "vitest"

import {
  dispositivoDaNorma,
  fraseDaDivergencia,
  frasesDosFatos,
  ROTULO_DA_CONFERENCIA,
  TOM_DA_CONFERENCIA,
} from "@/lib/dominio/conferencia"

describe("conferência dos apontamentos", () => {
  it("dá rótulo e tom às quatro situações, sem juízo sobre o parecer", () => {
    expect(Object.keys(ROTULO_DA_CONFERENCIA)).toEqual(Object.keys(TOM_DA_CONFERENCIA))
    expect(ROTULO_DA_CONFERENCIA.possivel_divergencia).toBe("Possível divergência com norma")
    expect(TOM_DA_CONFERENCIA.possivel_divergencia).toBe("warning")
    for (const rotulo of Object.values(ROTULO_DA_CONFERENCIA)) {
      expect(rotulo).not.toMatch(/errad|ilegal|equivoc/i)
    }
  })

  it("tira o artigo da citação e junta o dispositivo", () => {
    const norma = { citacao: "Lei nº 14.133/2021, art. 22", dispositivo: "§ 3º", doOrgao: false }
    expect(dispositivoDaNorma(norma)).toBe("art. 22, § 3º")
    expect(fraseDaDivergencia(norma)).toBe("O pedido e o art. 22, § 3º, não batem neste ponto.")
    expect(dispositivoDaNorma({ citacao: "Decreto nº 10.210/2025, Art. 4º", doOrgao: true })).toBe("Art. 4º")
  })

  it("sem artigo na citação, usa a citação inteira", () => {
    const norma = { citacao: "Instrução normativa 5", dispositivo: "inciso II", doOrgao: true }
    expect(dispositivoDaNorma(norma)).toBe("Instrução normativa 5, inciso II")
    expect(fraseDaDivergencia(norma)).toBe("O pedido e Instrução normativa 5, inciso II, não batem neste ponto.")
  })

  it("diz os fatos dos autos em frases curtas, e nada quando não há", () => {
    expect(frasesDosFatos({ documentosNosAutos: [], dotacaoNosAutos: false, outrasPecas: [], parecidosAtendidos: [] })).toEqual([])
    expect(
      frasesDosFatos({
        documentosNosAutos: [{ documento: "TR", onde: "versão 0, peça 12" }],
        dotacaoNosAutos: true,
        outrasPecas: ["Certidão nº 3, de 02/12/2026"],
        parecidosAtendidos: [
          { apontamentoId: "a", manifestacaoId: "m", manifestacao: "Parecer jurídico nº 149/2026 · PGM", ordem: 3 },
        ],
      }),
    ).toEqual([
      "Termo de Referência já está no processo (versão 0, peça 12).",
      "A dotação orçamentária já está informada no processo.",
      "Já está nos autos: Certidão nº 3, de 02/12/2026.",
      "Item parecido já atendido: item 3 de Parecer jurídico nº 149/2026 · PGM.",
    ])
  })
})
