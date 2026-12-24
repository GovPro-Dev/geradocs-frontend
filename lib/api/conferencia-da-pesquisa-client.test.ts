import { HttpResponse, http } from "msw"
import { describe, expect, it } from "vitest"

import {
  conferenciaDaApi,
  consultarConferenciaDaPesquisa,
  gravarTetoDaCmed,
  justificarRegraDaPesquisa,
  lerNormaDaPesquisa,
  responderRecursoDaUniao,
  retirarTetoDaCmed,
  trocarNormaDaPesquisa,
} from "@/lib/api/conferencia-da-pesquisa-client"
import {
  achadoApi,
  conferenciaApi,
  conferenciaComAchadosApi,
  normaDaPesquisaApi,
  normaQueValeApi,
  parametrosDaIn65Api,
} from "@/lib/teste/conferencia-da-pesquisa"
import { urlDaApi } from "@/lib/teste/handlers"
import { servidor } from "@/lib/teste/servidor-msw"

const PROCESSO = "proc-1"

/** Guarda o corpo de cada gravação da rota e responde o que o teste diz. */
function gravando(rota: string, resposta: object) {
  const corpos: unknown[] = []
  servidor.use(
    http.put(`${urlDaApi}${rota}`, async ({ request }) => {
      corpos.push(await request.json())
      return HttpResponse.json(resposta)
    }),
  )
  return corpos
}

describe("a conferência da pesquisa", () => {
  it("lê a norma, os oito elementos e os achados como o servidor os manda", async () => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/${PROCESSO}/price-research/compliance`, () =>
        HttpResponse.json(
          conferenciaComAchadosApi(
            [
              achadoApi(),
              achadoApi({
                rule: "DEVIATING_KEPT",
                open: false,
                justification: { text: "Marca de referência.", author: "Servidor de Teste", at: "2026-12-22T15:00:00Z" },
              }),
            ],
            { unionVoluntaryTransfer: false, suggestedMethod: "MEDIAN", approvalLine: true },
          ),
        ),
      ),
    )

    const conferencia = await consultarConferenciaDaPesquisa(PROCESSO)

    expect(conferencia.norma).toEqual({
      rotulo: "IN SEGES/ME nº 65/2021",
      motivo: "DEFAULT",
      citacaoDaNormaDoOrgao: null,
      citacaoDaSubstituida: null,
      parametros: {
        tipo: "IN_65",
        normaDoOrgaoId: null,
        minimoDePrecos: 3,
        mesesDaSimilar: 12,
        mesesDoOrcamento: 6,
        aprovacaoAbaixoDoMinimo: true,
      },
    })
    expect(conferencia.recursoDaUniao).toBe(false)
    expect(conferencia.metodoSugerido).toBe("mediana")
    expect(conferencia.linhaDeAcordo).toBe(true)
    expect(conferencia.podeConcluir).toBe(false)
    expect(conferencia.elementos).toHaveLength(8)
    expect(conferencia.elementos[5]).toEqual({ numero: "VI", titulo: "Justificativas", aplicavel: true, pendente: true })
    expect(conferencia.elementos[7]?.aplicavel).toBe(false)
    expect(conferencia.achados).toEqual([
      {
        regra: "BELOW_MINIMUM",
        nivel: "JUSTIFY",
        elemento: "VI",
        baseLegal: "IN 65/2021, art. 6º, § 5º",
        itemId: "item-papel-a4",
        item: "Papel A4",
        mensagem: "2 preços considerados; a norma pede ao menos 3. Busque mais preços ou justifique.",
        emAberto: true,
        justificativa: null,
      },
      expect.objectContaining({
        regra: "DEVIATING_KEPT",
        emAberto: false,
        justificativa: { texto: "Marca de referência.", autor: "Servidor de Teste", em: "2026-12-22T15:00:00Z" },
      }),
    ])
  })

  it("o que vem ausente vira nulo: resposta da União, forma sugerida, item do achado e autor", () => {
    const conferencia = conferenciaDaApi({
      ...conferenciaApi(),
      unionVoluntaryTransfer: undefined,
      suggestedMethod: undefined,
      norm: { label: "Norma", reason: "CONFIGURED", parameters: { ...parametrosDaIn65Api, regulationId: undefined } },
      findings: [
        {
          ...achadoApi({ rule: "NO_METHOD", level: "BLOCK" }),
          itemId: undefined,
          item: undefined,
          justification: { text: "Texto.", at: "2026-12-22T15:00:00Z" },
        },
      ],
    } as never)

    expect(conferencia.recursoDaUniao).toBeNull()
    expect(conferencia.metodoSugerido).toBeNull()
    expect(conferencia.norma.citacaoDaNormaDoOrgao).toBeNull()
    expect(conferencia.norma.parametros.normaDoOrgaoId).toBeNull()
    expect(conferencia.achados[0]).toMatchObject({ itemId: null, item: null, justificativa: { autor: null } })
  })

  it("o servidor mais novo não derruba a tela: nível, tipo, motivo e forma desconhecidos têm leitura segura", () => {
    const conferencia = conferenciaDaApi(
      conferenciaApi({
        suggestedMethod: "MODA",
        norm: normaQueValeApi({ reason: "MOTIVO_NOVO", parameters: { ...parametrosDaIn65Api, kind: "TIPO_NOVO" } }),
        findings: [achadoApi({ level: "NIVEL_NOVO", open: true }), achadoApi({ level: "NIVEL_NOVO", open: false })],
      }) as never,
    )

    expect(conferencia.metodoSugerido).toBeNull()
    expect(conferencia.norma.motivo).toBe("CONFIGURED")
    expect(conferencia.norma.parametros.tipo).toBe("ORGANIZATION")
    // Em aberto impede a versão final; fechado só avisa.
    expect(conferencia.achados.map((a) => a.nivel)).toEqual(["BLOCK", "WARN"])
  })

  it.each([
    ["MEAN", "media"],
    ["LOWEST", "menor"],
  ])("a forma sugerida %s é lida como %s", (doServidor, daTela) => {
    expect(conferenciaDaApi(conferenciaApi({ suggestedMethod: doServidor }) as never).metodoSugerido).toBe(daTela)
  })

  it("a justificativa vai com a regra, o item quando há e o texto", async () => {
    const corpos = gravando(`/procurement-processes/${PROCESSO}/price-research/justifications`, conferenciaApi())

    const conferencia = await justificarRegraDaPesquisa(PROCESSO, {
      regra: "BELOW_MINIMUM",
      itemId: "item-papel-a4",
      texto: "Só dois fornecedores.",
    })
    await justificarRegraDaPesquisa(PROCESSO, { regra: "SUPPLIER_CHOICE", itemId: null, texto: "" })

    expect(conferencia.podeConcluir).toBe(true)
    expect(corpos).toEqual([
      { rule: "BELOW_MINIMUM", itemId: "item-papel-a4", text: "Só dois fornecedores." },
      { rule: "SUPPLIER_CHOICE", text: "" },
    ])
  })

  it("a resposta do recurso da União vai como sim, não ou sem resposta", async () => {
    const corpos = gravando(
      `/procurement-processes/${PROCESSO}/price-research/union-transfer`,
      conferenciaApi({ unionVoluntaryTransfer: true }),
    )

    expect((await responderRecursoDaUniao(PROCESSO, true)).recursoDaUniao).toBe(true)
    await responderRecursoDaUniao(PROCESSO, null)

    expect(corpos).toEqual([{ unionVoluntaryTransfer: true }, { unionVoluntaryTransfer: null }])
  })
})

describe("a norma da pesquisa da entidade", () => {
  it("sem escolha, lê só a que vale", async () => {
    const norma = await lerNormaDaPesquisa()

    expect(norma.escolhida).toBeNull()
    expect(norma.vigente.rotulo).toBe("IN SEGES/ME nº 65/2021")
  })

  it("com escolha, lê os parâmetros gravados", async () => {
    const escolhidos = { ...parametrosDaIn65Api, kind: "ORGANIZATION", regulationId: "norma-1", minimumPrices: 2 }
    servidor.use(
      http.get(`${urlDaApi}/price-search/research-norm`, () =>
        HttpResponse.json(
          normaDaPesquisaApi({
            configured: escolhidos,
            effective: normaQueValeApi({
              label: "Decreto nº 10/2025",
              reason: "CONFIGURED",
              regulationCitation: "Decreto nº 10/2025",
              parameters: escolhidos,
            }),
          }),
        ),
      ),
    )

    const norma = await lerNormaDaPesquisa()

    expect(norma.escolhida).toMatchObject({ tipo: "ORGANIZATION", normaDoOrgaoId: "norma-1", minimoDePrecos: 2 })
    expect(norma.vigente.citacaoDaNormaDoOrgao).toBe("Decreto nº 10/2025")
  })

  it("a IN 65 e a lei vão só com o tipo; a norma do órgão leva os parâmetros", async () => {
    const corpos = gravando("/price-search/research-norm", normaDaPesquisaApi())

    await trocarNormaDaPesquisa({ tipo: "IN_65" })
    await trocarNormaDaPesquisa({ tipo: "LAW_ONLY" })
    await trocarNormaDaPesquisa({
      tipo: "ORGANIZATION",
      normaDoOrgaoId: "norma-1",
      minimoDePrecos: 2,
      mesesDaSimilar: 10,
      mesesDoOrcamento: 4,
      aprovacaoAbaixoDoMinimo: false,
    })
    await trocarNormaDaPesquisa({ tipo: "ORGANIZATION", normaDoOrgaoId: "norma-1", mesesDeValidade: 6 })

    expect(corpos).toEqual([
      { kind: "IN_65" },
      { kind: "LAW_ONLY" },
      {
        kind: "ORGANIZATION",
        regulationId: "norma-1",
        minimumPrices: 2,
        similarContractMonths: 10,
        directQuoteMonths: 4,
        approvalWhenBelowMinimum: false,
      },
      { kind: "ORGANIZATION", regulationId: "norma-1", researchValidityMonths: 6 },
    ])
  })

  it("lê a validade da pesquisa quando a norma do órgão a fixa (§188)", async () => {
    servidor.use(
      http.get(`${urlDaApi}/price-search/research-norm`, () =>
        HttpResponse.json(
          normaDaPesquisaApi({
            effective: normaQueValeApi({
              parameters: { ...normaQueValeApi().parameters, kind: "ORGANIZATION", researchValidityMonths: 6 },
            }),
          }),
        ),
      ),
    )
    expect((await lerNormaDaPesquisa()).vigente.parametros.mesesDeValidade).toBe(6)
  })
})

/** O teto da CMED por item (§176; ADR-161 do back-end). */
describe("o teto da CMED", () => {
  const ROTA = `/procurement-processes/${PROCESSO}/price-research/items/item-1/medicine-ceiling`
  const tetoApi = {
    itemId: "item-1",
    registration: "1023501230011",
    presentation: "Losartana 50 mg",
    packagePrice: 2.5,
    unitsPerPackage: 30,
    unitCeiling: 0.0833,
    listDate: "2026-12-10",
  }
  const teto = {
    itemId: "item-1",
    registro: "1023501230011",
    apresentacao: "Losartana 50 mg",
    precoDaEmbalagem: 2.5,
    unidadesPorEmbalagem: 30,
    tetoPorUnidade: 0.0833,
    dataDaLista: "2026-12-10",
    comparado: true,
  }

  it("a conferência traz o teto de cada item; o servidor que ainda não os manda dá lista vazia", () => {
    const outro = { ...tetoApi, registration: undefined }
    expect(conferenciaDaApi(conferenciaApi({ ceilings: [tetoApi, outro] }) as never).tetos).toEqual([
      teto,
      { ...teto, registro: null },
    ])
    const antiga: Record<string, unknown> = { ...conferenciaApi() }
    delete antiga.ceilings
    expect(conferenciaDaApi(antiga as never).tetos).toEqual([])
  })

  it("o teto que o servidor não comparou vem marcado; sem a resposta dele, vale como comparado", () => {
    const tetos = [{ ...tetoApi, compared: false }, { ...tetoApi, compared: true }, tetoApi]
    expect(conferenciaDaApi(conferenciaApi({ ceilings: tetos }) as never).tetos.map((lido) => lido.comparado)).toEqual([
      false,
      true,
      true,
    ])
  })

  it("gravar envia o que foi copiado da lista, e a conferência volta com o teto", async () => {
    const corpos = gravando(ROTA, conferenciaApi({ ceilings: [tetoApi] }))
    const dados = {
      registro: teto.registro,
      apresentacao: teto.apresentacao,
      precoDaEmbalagem: teto.precoDaEmbalagem,
      unidadesPorEmbalagem: teto.unidadesPorEmbalagem,
      dataDaLista: teto.dataDaLista,
    }

    expect((await gravarTetoDaCmed(PROCESSO, "item-1", dados)).tetos).toEqual([teto])
    await gravarTetoDaCmed(PROCESSO, "item-1", { ...dados, registro: null })

    const corpo = { presentation: "Losartana 50 mg", packagePrice: 2.5, unitsPerPackage: 30, listDate: "2026-12-10" }
    expect(corpos).toEqual([{ registration: "1023501230011", ...corpo }, corpo])
  })

  it("retirar apaga o do item e devolve a conferência sem ele", async () => {
    let apagou = 0
    servidor.use(
      http.delete(`${urlDaApi}${ROTA}`, () => {
        apagou++
        return HttpResponse.json(conferenciaApi())
      }),
    )
    expect((await retirarTetoDaCmed(PROCESSO, "item-1")).tetos).toEqual([])
    expect(apagou).toBe(1)
  })
})
