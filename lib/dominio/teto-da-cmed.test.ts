import { describe, expect, it } from "vitest"

import { conferenciaDaApi } from "@/lib/api/conferencia-da-pesquisa-client"
import {
  dadosDoTeto,
  formularioDoTeto,
  type FormularioDoTeto,
  fraseDoTeto,
  linhasDoTeto,
  mensagensDoTeto,
  motivoSemComparacao,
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
const ITEM = { itemId: "item-losartana", descricao: "Losartana", unidade: "COMPRIMIDO", precoUnitario: 0.09 }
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
    [{ precoDaEmbalagem: "0,00" }, "Informe o PMVG da embalagem."],
    [{ precoDaEmbalagem: "1.000.000.000,00" }, "O PMVG passa de R$ 999.999.999,99. Confira as casas decimais."],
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

describe("a unidade que contradiz a apresentação (§183)", () => {
  const motivo = (apresentacao: string, unidadesPorEmbalagem: number, unidade?: string) =>
    motivoSemComparacao({ apresentacao, unidadesPorEmbalagem }, unidade)
  const NA_EMBALAGEM = "o item é pedido por CX, e o teto está dividido pelas 30 unidades da embalagem."
  const naQuantidade = (unidades: string) =>
    `a quantidade na apresentação não bate com a de unidades na embalagem, que é ${unidades}.`

  it.each([
    ["Losartana 50 mg, 30 comprimidos", 30, " CX ", NA_EMBALAGEM],
    ["Losartana 50 mg", 30, "Caixa com 30", "o item é pedido por Caixa com 30, e o teto está dividido pelas 30 unidades da embalagem."],
    // O frasco e a cartela com comprimidos dentro são o mesmo erro da caixa.
    ["FRASCO COM 60 COMPRIMIDOS", 60, "FRASCO", "o item é pedido por FRASCO, e o teto está dividido pelas 60 unidades da embalagem."],
    ["500 MG COM CT FR PLAS OPC X 60", 60, "FR", "o item é pedido por FR, e o teto está dividido pelas 60 unidades da embalagem."],
    ["500 MG COM CT 3 BL X 10", 30, "Cartela", "o item é pedido por Cartela, e o teto está dividido pelas 30 unidades da embalagem."],
    ["CAIXA COM 500 COMPRIMIDOS", 500, "CARTELA", "o item é pedido por CARTELA, e o teto está dividido pelas 500 unidades da embalagem."],
    ["CX COM 10 CARTUCHOS X 5 BL X 10 COM", 500, "CX", "o item é pedido por CX, e o teto está dividido pelas 500 unidades da embalagem."],
    ["SOL OR CT FR PLAS X 120 ML", 120, "FR", "o item é pedido por FR, e o teto está dividido pelas 120 unidades da embalagem."],
    // A caixa de 20 não é a de 30.
    ["25 MG COM CT BL AL PLAS X 30", 1, "CX/20/COMP", "o item é pedido por CX/20/COMP, e a apresentação traz 30 unidades na embalagem."],
  ])("%s com %i por embalagem, pedido por %s, não se compara", (apresentacao, unidades, unidade, frase) => {
    expect(motivo(apresentacao, unidades, unidade)).toBe(frase)
  })

  it.each([
    ["Losartana 50 mg, 30 comprimidos", 10, "COMPRIMIDO"],
    ["25 MG COM REV CT BL AL PLAS TRANS X 30", 10, "UN"],
    ["25 MG CÁPSULAS CT 3 BL X 20", 10, "cápsula"],
    ["500 MG COM CX BL X 1.000", 10, "CP"],
    ["50 MG + 12,5 MG COM REV CT BL AL X 30", 10, "CP"],
    // A parte que coincide não é o total.
    ["500 MG COM CT 3 BL AL PLAS INC X 10", 10, "UN"],
    ["500 MG COM CT 3 BL AL PLAS INC X 10", 3, "UN"],
    ["30 comprimidos (3 blisters com 10)", 10, "CP"],
    ["10 MG/ML SOL INJ CX 50 AMP VD AMB X 2 ML", 1, "Ampola"],
    ["500 MG COM CX 10 FR X 60", 1, "FR"],
    ["SOL OR CT FR PLAS X 120 ML", 1, "Mililitro"],
    ["CREM DERM CT BG AL X 2,5 G", 2, "g"],
  ])("%s com %i por embalagem, pedido por %s, não bate", (apresentacao, unidades, unidade) => {
    expect(motivo(apresentacao, unidades, unidade)).toBe(naQuantidade(String(unidades)))
  })

  it.each([
    ["Losartana 50 mg, 30 comprimidos", 30, "COMPRIMIDO"],
    ["Losartana 50 mg, 30 comprimidos", 1, "CX"],
    ["Losartana 50 mg, 30 comprimidos", 1, "Caixa com 30"],
    ["SOL OR CT FR PLAS X 120 ML", 1, "Caixa 1 un"],
    ["25 MG COM CT 3 BL AL X 10", 30, "CP"],
    ["500 MG COM CX BL X 1.000", 1000, "UN"],
    ["CAIXA COM 10 X 10 COMPRIMIDOS", 100, "UN"],
    ["CX COM 10 CARTUCHOS X 5 BL X 10 COM", 500, "UN"],
    ["CX COM 10 CARTUCHOS X 5 BL X 10 COM", 10, "Cartucho"],
    ["COM CT BL X 10 X 3", 30, "Comprimido"],
    ["875/125 MG COM REV CT BL X 14", 14, "UN"],
    ["250 MG/5 ML PO SUS OR CT FR X 60 ML + COP", 1, "Frasco"],
    ["Losartana 50, 30 comprimidos", 30, "CP"],
    ["30 comprimidos, caixa com 3 blisters de 10 comprimidos", 30, "CP"],
    ["10 MG/ML SOL INJ CX 50 AMP VD TRANS X 2 ML", 50, "AMPOLA"],
    ["10 MG/ML SOL INJ CX 50 AMP VD TRANS X 2 ML (EMB HOSP)", 50, "UN"],
    ["10 MG/ML SOL INJ CX 50 AMP VD TRANS X 2 ML", 100, "ML"],
    // Ampola e seringa vêm uma a uma: o "X 50" do fim conta as próprias.
    ["10 MG/ML SOL INJ CX AMP VD AMB X 50", 50, "Ampola 2 ml"],
    ["SOL OR CX 50 FR PLAS X 120 ML", 6000, "ml"],
    ["20 MG/ML SOL OR CT FR PLAS X 2,5 ML", 1, "UN"],
    ["500 MG COM CT FR PLAS X 30", 1, "FR"],
    ["500 MG COM CT BL X 10", 1, "Blister"],
    ["SPRAY NASAL CT FR X 60 DOSES", 60, "Dose"],
    ["100 UNIDADES/ML SOL INJ CT FR VD INC X 10 ML", 1, "UN"],
    ["50 MCG AER BUC CT TB AL X 200 JATOS", 1, "UN"],
  ])("%s com %i por embalagem, pedido por %s, bate", (apresentacao, unidades, unidade) => {
    expect(motivo(apresentacao, unidades, unidade)).toBeNull()
  })

  it.each([
    // O texto não diz a quantidade na unidade do item, ou diz duas coisas: vale o que o servidor informou.
    ["Losartana 50 mg", 200, "COMPRIMIDO"],
    ["-", 30, "CP"],
    ["Ampola de 1 ml, preço da unidade", 7, "UN"],
    ["25 MG COM CT 3 BL AL PLAS", 30, "CP"],
    ["25 MG COM CT 3 BL AL PLAS", 30, "UN"],
    ["10 comprimidos por blister, 3 blisters", 30, "CP"],
    ["Losartana 50 x 30 comprimidos", 30, "CP"],
    ["SPRAY CT FR X 120 ATIVACOES", 1, "UN"],
    ["CT BL AL PLAS 21 COM + 7 COM PLACEBO", 28, "UN"],
    ["PO LIOF CT 1 FA + 1 AMP DIL X 5 ML", 3, "Ampola"],
    ["SOL INJ CX 50 AMP", 3, "Seringa"],
    ["SOL INJ CX 50 AMP", 3, "CP"],
    ["CX 10 FR X 20 ML X 5 ML", 7, "ML"],
    ["25 MG COM CT BL X 30", 7, "ML"],
    ["SOL OR FR", 100, "ml"],
    ["25 MG COM CT BL X 30", 7, "MG"],
    ["25 MG COM CT BL X 30", 7, "KIT"],
    ["25 MG COM CT BL X 30", 500, " - "],
    ["25 MG COM CT BL X 30", 500, undefined],
  ])("%s com %i por embalagem, pedido por %s: na dúvida, não acusa", (apresentacao, unidades, unidade) => {
    expect(motivo(apresentacao, unidades, unidade)).toBeNull()
  })

  it("a memória diz que não comparou, com e sem o achado do servidor da API", () => {
    const naCaixa = { ...ITEM, unidade: "CX", precoUnitario: 2.4 }
    const linha = (achados: object[]) => linhasDoTeto([naCaixa], conferencia([tetoApi()], achados))[0]
    const semComparar = `Não foi possível comparar com o preço apurado: ${NA_EMBALAGEM}`
    expect(linha([])).toMatch(new RegExp(`\\. ${semComparar}$`))
    // Com o achado, a versão final pede a justificativa: a gravada vai ao documento, e a que falta fica pedida.
    expect(linha([acima("Falta no mercado")])).toMatch(new RegExp(`${semComparar} Justificativa: Falta no mercado\\.$`))
    expect(linha([acima(null)])).toContain(`${semComparar} [Corrigir o teto da CMED, ou justificar o preço.]`)
    for (const achados of [[], [acima(null)], [acima("Falta no mercado")]]) {
      expect(linha(achados)).not.toMatch(/passa do teto/)
    }
    expect(linhasDoTeto([{ ...naCaixa, precoUnitario: null }], conferencia([tetoApi()]))[0]).toMatch(/comprimidos\)\.$/)
  })

  it("o achado do servidor da API perde a comparação errada, e segue pedindo a justificativa", () => {
    const outro = achadoApi({ rule: "BELOW_MINIMUM", itemId: "item-losartana", message: "Outro." })
    const original = conferencia([tetoApi()], [acima(null), outro])
    const trocada = mensagensDoTeto(original, [{ itemId: "item-losartana", unidade: "CX" }])
    expect(trocada.achados[0]).toEqual({
      ...original.achados[0],
      mensagem: `Não foi possível comparar o preço apurado com o teto da CMED: ${NA_EMBALAGEM} Corrija o teto ou justifique.`,
    })
    expect(trocada.achados[1]).toEqual(original.achados[1])
    expect(mensagensDoTeto(original, [{ itemId: "item-losartana", unidade: "CP" }])).toEqual(original)
    // Sem a unidade do item ou sem o teto, fica a mensagem do servidor.
    expect(mensagensDoTeto(original, [])).toEqual(original)
    const semTeto = conferencia([], [acima(null)])
    expect(mensagensDoTeto(semTeto, [])).toEqual(semTeto)
  })
})
