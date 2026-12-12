import { describe, expect, it } from "vitest"

import { contarAvisos, fraseDoAviso, podeComparar } from "@/lib/normas/aviso-de-norma"
import type { AvisoDeNorma } from "@/lib/types"

const DA_LEI: AvisoDeNorma = {
  id: "a1",
  origem: "lei",
  norma: "Lei nº 14.133/2021",
  dispositivo: "art. 75, II",
  mudanca: "ALTERED",
  antes: "II - antes;",
  depois: "II - depois;",
  alteradaPor: "Lei nº 15.299, de 2026",
  vigenteDesde: "2027-01-09",
}

describe("a frase do aviso de norma alterada (ADR-100)", () => {
  it("diz o dispositivo, quem alterou e desde quando vale", () => {
    expect(fraseDoAviso(DA_LEI, "2027-01-09")).toBe(
      "O art. 75, II, citado nesta seção, teve a redação alterada pela Lei nº 15.299, de 2026, vigente desde 09/01/2027.",
    )
    expect(fraseDoAviso(DA_LEI, "2027-02-01")).toContain("vigente desde 09/01/2027.")
  })

  it("a alteração que ainda vai valer diz a partir de quando", () => {
    expect(fraseDoAviso(DA_LEI, "2026-12-15")).toContain("vigente a partir de 09/01/2027.")
  })

  it("incluído e revogado dizem isso; duas normas que alteram saem juntas", () => {
    expect(fraseDoAviso({ ...DA_LEI, mudanca: "INCLUDED" }, "2027-02-01")).toContain(", citado nesta seção, foi incluído pela")
    expect(
      fraseDoAviso({ ...DA_LEI, mudanca: "REVOKED", alteradaPor: "Lei nº 15.1, de 2027; Lei nº 15.2, de 2027" }, "2027-02-01"),
    ).toContain("foi revogado pela Lei nº 15.1, de 2027 e Lei nº 15.2, de 2027,")
  })

  it("sem norma, sem vigência, sem tipo e sem dispositivo, a frase continua de pé", () => {
    expect(fraseDoAviso({ id: "a", origem: "lei", norma: "Lei nº 14.133/2021" }, "2027-01-01")).toBe(
      "O dispositivo, citado nesta seção, teve a redação alterada.",
    )
  })

  it("dispositivo de outra norma geral diz de qual é", () => {
    expect(fraseDoAviso({ ...DA_LEI, norma: "Decreto nº 12.807/2025", dispositivo: "art. 3º" }, "2027-02-01")).toContain(
      "O art. 3º do Decreto nº 12.807/2025, citado nesta seção,",
    )
    expect(fraseDoAviso({ ...DA_LEI, norma: "Lei nº 8.666/1993", dispositivo: "art. 24" }, "2027-02-01")).toContain(
      "O art. 24 da Lei nº 8.666/1993, citado",
    )
  })

  it("a norma do órgão revogada ou substituída concorda com a espécie", () => {
    expect(fraseDoAviso({ id: "o", origem: "orgao", norma: "Decreto nº 9.378, de 01/02/2023" }, "2027-01-01")).toBe(
      "O Decreto nº 9.378, de 01/02/2023, citado nesta seção, foi revogado.",
    )
    expect(fraseDoAviso({ id: "o", origem: "orgao", norma: "Portaria nº 12, de 01/02/2023" }, "2027-01-01")).toBe(
      "A Portaria nº 12, de 01/02/2023, citada nesta seção, foi revogada.",
    )
    expect(
      fraseDoAviso(
        { id: "o", origem: "orgao", norma: "Decreto nº 9.378, de 01/02/2023", substituidaPor: "Instrução Normativa nº 3" },
        "2027-01-01",
      ),
    ).toBe("O Decreto nº 9.378, de 01/02/2023, citado nesta seção, foi substituído pela Instrução Normativa nº 3.")
    expect(
      fraseDoAviso(
        { id: "o", origem: "orgao", norma: "Resolução nº 1", substituidaPor: "Decreto nº 10.210, de 01/02/2023" },
        "2027-01-01",
      ),
    ).toBe("A Resolução nº 1, citada nesta seção, foi substituída pelo Decreto nº 10.210, de 01/02/2023.")
  })
})

describe("comparar e contar", () => {
  it("só o aviso da lei com alguma redação se compara", () => {
    expect(podeComparar(DA_LEI)).toBe(true)
    expect(podeComparar({ ...DA_LEI, antes: undefined })).toBe(true)
    expect(podeComparar({ ...DA_LEI, depois: undefined })).toBe(true)
    expect(podeComparar({ ...DA_LEI, antes: undefined, depois: undefined })).toBe(false)
    expect(podeComparar({ id: "o", origem: "orgao", norma: "Decreto nº 1", antes: "x" })).toBe(false)
  })

  it("conta os avisos de todas as seções", () => {
    expect(contarAvisos([])).toBe(0)
    expect(contarAvisos([{ avisosDeNorma: [DA_LEI, DA_LEI] }, {}, { avisosDeNorma: [DA_LEI] }])).toBe(3)
  })
})
