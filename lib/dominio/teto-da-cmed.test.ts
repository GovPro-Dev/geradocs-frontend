import { describe, expect, it } from "vitest"

import { conferenciaDaApi } from "@/lib/api/conferencia-da-pesquisa-client"
import {
  dadosDoTeto,
  formularioDoTeto,
  type FormularioDoTeto,
  fraseDoTeto,
  linhasDoTeto,
  problemaDoTeto,
} from "@/lib/dominio/teto-da-cmed"
import { achadoApi, conferenciaApi } from "@/lib/teste/conferencia-da-pesquisa"

/** O teto da CMED (§176; ADR-161 do back-end). */
const HOJE = "2026-12-23"
const FORMULARIO: FormularioDoTeto = {
  itemId: "item-losartana",
  apresentacao: " Losartana 50 mg, 30 comprimidos ",
  registro: "1.0235.0123.001-1",
  precoDaEmbalagem: "2,50",
  unidadesPorEmbalagem: "30",
  dataDaLista: "2026-12-10",
}
const tetoApi = (extras: object = {}) => ({
  itemId: "item-losartana",
  registration: "1023501230011",
  presentation: "Losartana 50 mg, 30 comprimidos",
  packagePrice: 2.5,
  unitsPerPackage: 30,
  unitCeiling: 0.0833,
  listDate: "2026-12-10",
  ...extras,
})
const conferencia = (tetos: object[], achados: object[] = []) =>
  conferenciaDaApi(conferenciaApi({ ceilings: tetos, findings: achados }) as never)
const ITEM = { itemId: "item-losartana", descricao: "Losartana", precoUnitario: 0.09 }
const acima = (justificativa: string | null) =>
  achadoApi({
    rule: "ABOVE_CMED_CEILING",
    itemId: "item-losartana",
    justification: justificativa === null ? null : { text: justificativa, author: null, at: "2026-12-23T12:00:00Z" },
  })

describe("o formulário do teto", () => {
  it("completo, não falta nada, e vai com os números lidos", () => {
    expect(problemaDoTeto(FORMULARIO, HOJE)).toBeNull()
    expect(problemaDoTeto({ ...FORMULARIO, registro: "" }, HOJE)).toBeNull()
    expect(dadosDoTeto(FORMULARIO)).toEqual({
      registro: "1.0235.0123.001-1",
      apresentacao: "Losartana 50 mg, 30 comprimidos",
      precoDaEmbalagem: 2.5,
      unidadesPorEmbalagem: 30,
      dataDaLista: "2026-12-10",
    })
    expect(dadosDoTeto({ ...FORMULARIO, registro: " " }).registro).toBeNull()
  })

  it.each([
    [{ itemId: "" }, "Escolha o medicamento."],
    [{ apresentacao: "  " }, "Copie da lista o produto e a apresentação."],
    [{ registro: "123" }, "O registro na Anvisa tem de 9 a 13 dígitos."],
    [{ precoDaEmbalagem: "0,00" }, "Informe o preço máximo da embalagem."],
    [{ precoDaEmbalagem: "1.000.000.000,00" }, "O preço máximo passa de R$ 999.999.999,99. Confira as casas decimais."],
    [{ unidadesPorEmbalagem: "" }, "Informe quantas unidades há na embalagem, de 1 a 100.000."],
    [{ unidadesPorEmbalagem: "100001" }, "Informe quantas unidades há na embalagem, de 1 a 100.000."],
    [{ unidadesPorEmbalagem: "1,5" }, "Informe quantas unidades há na embalagem, de 1 a 100.000."],
    [{ dataDaLista: "" }, "Informe a data da lista."],
    [{ dataDaLista: "2026-12-24" }, "A data da lista está no futuro."],
  ])("com %o, diz o que falta", (extras, frase) => {
    expect(problemaDoTeto({ ...FORMULARIO, ...extras }, HOJE)).toBe(frase)
  })

  it("o teto gravado reabre no formulário", () => {
    const [completo, semRegistro] = conferencia([tetoApi(), tetoApi({ registration: null })]).tetos
    expect(formularioDoTeto(completo!)).toEqual({
      itemId: "item-losartana",
      apresentacao: "Losartana 50 mg, 30 comprimidos",
      registro: "1023501230011",
      precoDaEmbalagem: "2,50",
      unidadesPorEmbalagem: "30",
      dataDaLista: "2026-12-10",
    })
    expect(formularioDoTeto(semRegistro!).registro).toBe("")
  })

  it("a frase traz o teto por unidade com as quatro casas e a conta", () => {
    expect(fraseDoTeto(conferencia([tetoApi()]).tetos[0]!)).toBe(
      "R$ 0,0833 por unidade: R$ 2,50 a embalagem com 30, lista de 10/12/2026",
    )
  })
})

describe("o teto na memória de cálculo", () => {
  it("sem conferência, sem teto ou com o item fora da referência, não escreve nada", () => {
    expect(linhasDoTeto([ITEM], undefined)).toEqual([])
    expect(linhasDoTeto([ITEM], conferencia([]))).toEqual([])
    expect(linhasDoTeto([], conferencia([tetoApi()]))).toEqual([])
  })

  it("dentro do teto, diz que não passa; sem preço apurado, não afirma nada", () => {
    expect(linhasDoTeto([ITEM], conferencia([tetoApi()]))).toEqual([
      "Losartana: teto de preço da CMED para compra pública (PMVG) de R$ 0,0833 por unidade: R$ 2,50 a embalagem com"
        + " 30, lista de 10/12/2026 (Losartana 50 mg, 30 comprimidos). O preço apurado não passa do teto.",
    ])
    expect(linhasDoTeto([{ ...ITEM, precoUnitario: null }], conferencia([tetoApi()]))[0]).toMatch(/comprimidos\)\.$/)
  })

  it("o que o servidor não comparou fica dito, sem afirmar que o preço cabe no teto (§183)", () => {
    const semComparar = conferencia([tetoApi({ compared: false })])
    expect(linhasDoTeto([ITEM], semComparar)[0]).toMatch(
      /O preço apurado não foi comparado com o teto: a unidade do item ou a quantidade não confere com a da embalagem\.$/,
    )
    expect(linhasDoTeto([{ ...ITEM, precoUnitario: null }], semComparar)[0]).toMatch(/comprimidos\)\.$/)
  })

  it("acima do teto, leva a justificativa gravada ou a pede entre colchetes", () => {
    expect(linhasDoTeto([ITEM], conferencia([tetoApi()], [acima(null)]))[0]).toContain(
      "[Justificar o preço apurado acima do teto da CMED, ou rever os preços.]",
    )
    expect(linhasDoTeto([ITEM], conferencia([tetoApi()], [acima("Falta no mercado")]))[0]).toContain(
      "O preço apurado passa do teto. Justificativa: Falta no mercado.",
    )
    expect(linhasDoTeto([ITEM], conferencia([tetoApi()], [acima("Falta no mercado!")]))[0]).toMatch(/mercado!$/)
  })
})
