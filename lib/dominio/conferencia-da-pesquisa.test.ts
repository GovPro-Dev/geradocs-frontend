import { describe, expect, it } from "vitest"

import { conferenciaDaApi, type ConferenciaDaPesquisa } from "@/lib/api/conferencia-da-pesquisa-client"
import {
  achadosDasRegras,
  achadosDeRegraDesconhecida,
  errosDaNorma,
  escolhaDaNorma,
  formularioDaNorma,
  fraseDoMotivo,
  fraseDosParametros,
  justificativaDaRegra,
  linhaDeAcordo,
  linhaDoAchado,
  menosQueOMinimo,
  pendenciasDaVersaoFinal,
  REGRAS_DA_ANALISE,
  REGRAS_DAS_COLETAS,
  REGRAS_DAS_FONTES,
  REGRAS_DO_PRECO_DE_REFERENCIA,
  ROTULO_DO_TIPO_DA_NORMA,
  temAchado,
} from "@/lib/dominio/conferencia-da-pesquisa"
import {
  achadoApi,
  conferenciaApi,
  conferenciaComAchadosApi,
  normaQueValeApi,
  parametrosDaIn65Api,
} from "@/lib/teste/conferencia-da-pesquisa"

const conferencia = (resposta: object): ConferenciaDaPesquisa => conferenciaDaApi(resposta as never)
const norma = (extras: Record<string, unknown> = {}) => conferencia(conferenciaApi({ norm: normaQueValeApi(extras) })).norma

describe("a norma dita em frase", () => {
  it("a série curta é dita pelo mínimo da norma do processo, e pelo da IN 65 sem a conferência", () => {
    const com = (minimumPrices: number) =>
      menosQueOMinimo(
        conferencia(conferenciaApi({ norm: normaQueValeApi({ parameters: { ...parametrosDaIn65Api, minimumPrices } }) })),
      )
    expect(menosQueOMinimo()).toBe("menos de três preços")
    expect(com(1)).toBe("menos de um preço")
    expect(com(10)).toBe("menos de dez preços")
    expect(com(12)).toBe("menos de 12 preços")
  })

  it("os parâmetros saem na ordem em que a pesquisa os usa, com singular e plural", () => {
    expect(fraseDosParametros(norma().parametros)).toBe(
      "mínimo de 3 preços por item · contratação similar de até 12 meses · orçamento de fornecedor de até 6 meses"
        + " · aprovação da autoridade abaixo do mínimo",
    )
    expect(
      fraseDosParametros(
        norma({
          parameters: {
            ...parametrosDaIn65Api,
            minimumPrices: 1,
            similarContractMonths: 1,
            directQuoteMonths: 1,
            approvalWhenBelowMinimum: false,
          },
        }).parametros,
      ),
    ).toBe(
      "mínimo de 1 preço por item · contratação similar de até 1 mês · orçamento de fornecedor de até 1 mês"
        + " · sem aprovação da autoridade abaixo do mínimo",
    )
  })

  it("o motivo só é dito quando explica por que a norma vale", () => {
    expect(fraseDoMotivo(norma())).toBe("Já vem com o GeraDocs e vale até o órgão escolher outra norma.")
    expect(fraseDoMotivo(norma({ reason: "CONFIGURED" }))).toBeNull()
    expect(fraseDoMotivo(norma({ reason: "UNION_TRANSFER" }))).toContain("art. 1º, § 2º")
    expect(fraseDoMotivo(norma({ reason: "REGULATION_NOT_IN_FORCE", regulationCitation: "Decreto nº 10/2025" }))).toBe(
      "Decreto nº 10/2025 não está mais em vigor: vale a Instrução Normativa 65 até o órgão escolher outra norma.",
    )
    expect(fraseDoMotivo(norma({ reason: "REGULATION_NOT_IN_FORCE" }))).toBe(
      "A norma escolhida saiu do acervo: vale a Instrução Normativa 65 até o órgão escolher outra norma.",
    )
    const substituida = { reason: "REGULATION_REPLACED", regulationCitation: "Decreto nº 10/2026" }
    expect(fraseDoMotivo(norma({ ...substituida, replacedCitation: "Decreto nº 9/2023" }))).toBe(
      "Decreto nº 9/2023: norma substituída por Decreto nº 10/2026, que passou a valer nesta pesquisa. Os prazos e o mínimo do quadro foram mantidos.",
    )
    expect(fraseDoMotivo(norma(substituida))).toBeNull()
  })

  it("cada tipo de norma tem o nome que a tela mostra", () => {
    expect(Object.keys(ROTULO_DO_TIPO_DA_NORMA)).toEqual(["IN_65", "ORGANIZATION", "LAW_ONLY"])
  })
})

describe("o formulário da norma", () => {
  it("sem escolha, começa pela IN 65 com os parâmetros dela", () => {
    expect(formularioDaNorma(null)).toEqual({
      tipo: "IN_65",
      normaDoOrgaoId: "",
      minimoDePrecos: "3",
      mesesDaSimilar: "12",
      mesesDoOrcamento: "6",
      aprovacaoAbaixoDoMinimo: true,
      semPrazoProprio: true,
      mesesDeValidade: "",
    })
  })

  it("com a norma do órgão escolhida, traz o que foi gravado", () => {
    const escolhida = norma({
      parameters: {
        kind: "ORGANIZATION",
        regulationId: "norma-1",
        minimumPrices: 2,
        similarContractMonths: 10,
        directQuoteMonths: 4,
        approvalWhenBelowMinimum: false,
      },
    }).parametros
    expect(formularioDaNorma(escolhida)).toEqual({
      tipo: "ORGANIZATION",
      normaDoOrgaoId: "norma-1",
      minimoDePrecos: "2",
      mesesDaSimilar: "10",
      mesesDoOrcamento: "4",
      aprovacaoAbaixoDoMinimo: false,
      semPrazoProprio: true,
      mesesDeValidade: "",
    })
    // A lei não tem norma do órgão: o campo fica vazio.
    expect(formularioDaNorma({ ...escolhida, tipo: "LAW_ONLY", normaDoOrgaoId: null }).normaDoOrgaoId).toBe("")
  })

  it("a validade da pesquisa é opcional, de 1 a 12 meses, e sai na frase dos parâmetros (§199)", () => {
    const parametros = { ...norma().parametros, tipo: "ORGANIZATION" as const, normaDoOrgaoId: "n" }
    const comValidade = formularioDaNorma({ ...parametros, mesesDeValidade: 6 })
    expect(comValidade.mesesDeValidade).toBe("6")
    expect(escolhaDaNorma(comValidade).mesesDeValidade).toBe(6)
    // Sem prazo próprio, o que foi digitado antes não vai nem é conferido (§227).
    const semPrazo = { ...comValidade, semPrazoProprio: true, mesesDeValidade: "0" }
    expect(comValidade.semPrazoProprio).toBe(false)
    expect(escolhaDaNorma(semPrazo)).not.toHaveProperty("mesesDeValidade")
    expect(errosDaNorma(semPrazo)).toEqual({})
    for (const invalido of ["", "0", "13"]) {
      expect(errosDaNorma({ ...comValidade, mesesDeValidade: invalido })).toEqual({
        mesesDeValidade: "De 1 a 12 meses, ou marque Sem prazo próprio.",
      })
    }
    expect(fraseDosParametros({ ...parametros, mesesDeValidade: 6 })).toMatch(/ · pesquisa concluída vale por 6 meses$/)
    expect(fraseDosParametros({ ...parametros, mesesDeValidade: 1 })).toMatch(/ · pesquisa concluída vale por 1 mês$/)
  })

  it("a IN 65 e a lei não têm o que conferir, e vão ao servidor só com o tipo", () => {
    const formulario = { ...formularioDaNorma(null), minimoDePrecos: "abc" }
    expect(errosDaNorma(formulario)).toEqual({})
    expect(escolhaDaNorma(formulario)).toEqual({ tipo: "IN_65" })
    expect(escolhaDaNorma({ ...formulario, tipo: "LAW_ONLY" })).toEqual({ tipo: "LAW_ONLY" })
  })

  it("a norma do órgão pede a norma e os parâmetros dentro dos tetos da lei", () => {
    const vazio = { ...formularioDaNorma(null), tipo: "ORGANIZATION" as const }
    expect(errosDaNorma(vazio)).toEqual({ normaDoOrgaoId: "Escolha a norma do órgão." })
    expect(
      errosDaNorma({ ...vazio, normaDoOrgaoId: "n", minimoDePrecos: "0", mesesDaSimilar: "13", mesesDoOrcamento: "x" }),
    ).toEqual({
      minimoDePrecos: "De 1 a 10 preços.",
      mesesDaSimilar: "De 1 a 12 meses (Lei 14.133/21, art. 23, § 1º, II).",
      mesesDoOrcamento: "De 1 a 6 meses (Lei 14.133/21, art. 23, § 1º, IV).",
    })
    expect(errosDaNorma({ ...vazio, normaDoOrgaoId: "n", minimoDePrecos: "11", mesesDoOrcamento: "7" })).toEqual({
      minimoDePrecos: "De 1 a 10 preços.",
      mesesDoOrcamento: "De 1 a 6 meses (Lei 14.133/21, art. 23, § 1º, IV).",
    })
    const certo = { ...vazio, normaDoOrgaoId: "n", minimoDePrecos: " 2 ", mesesDaSimilar: "10", mesesDoOrcamento: "4" }
    expect(errosDaNorma(certo)).toEqual({})
    expect(escolhaDaNorma(certo)).toEqual({
      tipo: "ORGANIZATION",
      normaDoOrgaoId: "n",
      minimoDePrecos: 2,
      mesesDaSimilar: 10,
      mesesDoOrcamento: 4,
      aprovacaoAbaixoDoMinimo: true,
    })
  })
})

describe("os achados", () => {
  const destoante = achadoApi({ rule: "DEVIATING_KEPT", open: false, justification: { text: "Marca de referência.", at: "2026-12-22T15:00:00Z" } })
  const semMetodo = achadoApi({ rule: "NO_METHOD", level: "BLOCK", itemId: null, item: null, message: "Declare a forma de cálculo." })
  const nova = achadoApi({ rule: "REGRA_NOVA", message: "Regra nova." })
  const dados = conferencia(conferenciaComAchadosApi([achadoApi(), destoante, semMetodo, nova]))

  it("cada seção mostra só os das regras dela, na ordem do servidor", () => {
    expect(achadosDasRegras(dados, REGRAS_DA_ANALISE).map((a) => a.regra)).toEqual(["BELOW_MINIMUM", "DEVIATING_KEPT"])
    expect(achadosDasRegras(dados, REGRAS_DAS_FONTES)).toEqual([])
  })

  it("as duas regras da atualização pelo índice ficam na seção do preço de referência, junto do campo do índice (§173)", () => {
    const comAtualizacao = conferenciaDaApi(
      conferenciaComAchadosApi([
        achadoApi({ rule: "PRICE_UPDATE_OFF", itemId: null, item: null, message: "Sem atualização." }),
        achadoApi({ rule: "PRICE_UPDATE_UNAVAILABLE", level: "WARN", itemId: null, item: null, open: false, message: "Sem índice." }),
      ]) as never,
    )

    expect(achadosDasRegras(comAtualizacao, REGRAS_DO_PRECO_DE_REFERENCIA).map((a) => a.regra)).toEqual([
      "PRICE_UPDATE_OFF",
      "PRICE_UPDATE_UNAVAILABLE",
    ])
    // Conhecidas: não aparecem de novo como regra que a tela não sabe nomear.
    expect(achadosDeRegraDesconhecida(comAtualizacao)).toEqual([])
    expect(linhaDoAchado(comAtualizacao.achados[0]!)).toBe("Sem atualização.")
  })

  it("o preço que vem todo da Ata a aderir aparece em Preços Coletados (§182)", () => {
    const daAta = conferencia(conferenciaComAchadosApi([achadoApi({ rule: "PRICE_FROM_CHOSEN_REGISTRY", level: "WARN" })]))
    expect(achadosDasRegras(daAta, REGRAS_DAS_COLETAS)).toHaveLength(1)
    expect(achadosDeRegraDesconhecida(daAta)).toEqual([])
  })

  it("a regra que a tela não conhece não se perde, e a forma de cálculo fica com o campo dela", () => {
    expect(achadosDeRegraDesconhecida(dados).map((a) => a.regra)).toEqual(["REGRA_NOVA"])
  })

  it("o achado sai numa linha, com o item quando há", () => {
    expect(linhaDoAchado(dados.achados[0]!)).toBe(
      "Papel A4: 2 preços considerados; a norma pede ao menos 3. Busque mais preços ou justifique.",
    )
    expect(linhaDoAchado(dados.achados[2]!)).toBe("Declare a forma de cálculo.")
  })

  it("a justificativa é a da regra para o item, e sem conferência não há nenhuma", () => {
    expect(justificativaDaRegra(dados, "DEVIATING_KEPT", "item-papel-a4")).toBe("Marca de referência.")
    expect(justificativaDaRegra(dados, "BELOW_MINIMUM", "item-papel-a4")).toBeNull()
    expect(justificativaDaRegra(dados, "DEVIATING_KEPT", "item-caneta")).toBeNull()
    expect(justificativaDaRegra(undefined, "DEVIATING_KEPT", "item-papel-a4")).toBeNull()
    expect(temAchado(dados, "NO_METHOD", null)).toBe(true)
    expect(temAchado(dados, "NO_METHOD", "item-papel-a4")).toBe(false)
  })

  it("a etapa final lista o que segue em aberto, e resume depois da quinta", () => {
    expect(pendenciasDaVersaoFinal(dados)).toEqual([
      "Papel A4: 2 preços considerados; a norma pede ao menos 3. Busque mais preços ou justifique.",
      "Declare a forma de cálculo.",
      "Papel A4: Regra nova.",
    ])
    const muitos = conferencia(
      conferenciaComAchadosApi(Array.from({ length: 7 }, (_, i) => achadoApi({ item: `Item ${i + 1}`, message: "Falta." }))),
    )
    expect(pendenciasDaVersaoFinal(muitos)).toEqual([
      "Item 1: Falta.",
      "Item 2: Falta.",
      "Item 3: Falta.",
      "Item 4: Falta.",
      "Item 5: Falta.",
      "E mais 2.",
    ])
    expect(pendenciasDaVersaoFinal(conferencia(conferenciaApi()))).toEqual([])
  })

  it("a linha De acordo cita o mínimo e a norma do processo", () => {
    expect(linhaDeAcordo(dados)).toBe(
      "De acordo com a pesquisa com menos de 3 preços, pela justificativa acima (IN SEGES/ME nº 65/2021)."
        + "\n\nAutoridade competente: ______________________________",
    )
    const deUm = conferencia(
      conferenciaApi({ norm: normaQueValeApi({ label: "Decreto nº 10/2025", parameters: { ...parametrosDaIn65Api, minimumPrices: 1 } }) }),
    )
    expect(linhaDeAcordo(deUm)).toContain("menos de 1 preço, pela justificativa acima (Decreto nº 10/2025)")
  })
})
