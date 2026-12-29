import { HttpResponse, http } from "msw"
import { afterEach, describe, expect, it, vi } from "vitest"

import { problema } from "@/lib/teste/fixtures-api"
import { urlDaApi } from "@/lib/teste/handlers"
import { servidor } from "@/lib/teste/servidor-msw"

/** A busca assistida de preços (§170; ADR-153 e ADR-154 do back-end), como a tela a pede e a lê. */
async function cliente() {
  vi.resetModules()
  return import("@/lib/api/busca-de-precos-client")
}

afterEach(() => vi.resetModules())

const PROCESSO = "3f2b1a00-1111-4222-8333-444455556666"
const ITEM = "a1b2c3d4-0000-4111-8222-333344445555"
const CONSULTA = "c0c0c0c0-0000-4111-8222-333344445555"
const BASE = `${urlDaApi}/procurement-processes/${PROCESSO}/items/${ITEM}`

const candidatoApi = (extras: Record<string, unknown> = {}) => ({
  base: "COMPRAS_GOV_PRICE_SEARCH",
  recordId: "13537762",
  purchaseId: "98464305000442026",
  itemNumber: 3,
  description: "GASOLINA",
  detailedDescription: "GASOLINA, USO: PARA AUTOMOTIVO, TIPO: COMUM",
  brand: "PETROBRAS",
  sourceUnit: "L",
  quantity: 12000,
  sourcePrice: 5.53,
  unitPrice: 5.53,
  discountPercent: 2.5,
  resultDate: "2026-12-18",
  purchaseDate: "2026-11-30",
  buyerName: "PREFEITURA MUNICIPAL DE TESTE",
  buyerUf: "RS",
  buyerCity: "TESTE",
  sphere: "M",
  supplierName: "POSTO DE TESTE LTDA",
  supplierDocument: "02969559000150",
  marks: ["RESULT_DATE_OUTSIDE_WINDOW"],
  blockers: [],
  importable: true,
  alreadyImported: false,
  triage: { verdict: "DOUBTFUL", reason: "DIFFERENT_SPECIFICATION", note: "Aditivada." },
  ...extras,
})

const buscaApi = (extras: Record<string, unknown> = {}) => ({
  queryId: CONSULTA,
  item: { id: ITEM, description: "Gasolina comum", unit: "L" },
  catalog: { kind: "MATERIAL", code: "461506", name: "GASOLINA", fromItem: false, known: true, active: true },
  from: "2025-12-22",
  to: "2026-12-22",
  triageAvailable: true,
  sources: [
    {
      base: "COMPRAS_GOV_PRICE_SEARCH",
      state: "ANSWERED",
      fromCopy: false,
      totalAtSource: 24,
      read: 24,
      duplicates: 0,
      discarded: [],
      candidates: 24,
    },
  ],
  page: 0,
  size: 500,
  totalCandidates: 24,
  candidates: [candidatoApi()],
  ...extras,
})

describe("busca de preços em base pública", () => {
  it("pede o código com todos os filtros e o teto de candidatos, e lê a resposta inteira", async () => {
    let pedido = new URLSearchParams()
    servidor.use(
      http.get(`${BASE}/public-prices`, ({ request }) => {
        pedido = new URL(request.url).searchParams
        return HttpResponse.json(buscaApi())
      }),
    )
    const { buscarPrecosPublicos } = await cliente()

    const busca = await buscarPrecosPublicos(PROCESSO, ITEM, {
      codigo: "461506",
      tipo: "MATERIAL",
      de: "2026-06-22",
      ate: "2026-12-22",
      uf: "RS",
      esfera: "MUNICIPAL",
    })

    expect(Object.fromEntries(pedido)).toEqual({
      catalogCode: "461506",
      catalogKind: "MATERIAL",
      from: "2026-06-22",
      to: "2026-12-22",
      uf: "RS",
      sphere: "MUNICIPAL",
      size: "500",
    })
    expect(busca).toEqual({
      consulta: CONSULTA,
      unidadeDoItem: "L",
      catalogo: { tipo: "MATERIAL", codigo: "461506", nome: "GASOLINA" },
      texto: null,
      triagemDisponivel: true,
      fontes: [{ estado: "ANSWERED", mensagem: null, totalNaFonte: 24 }],
      total: 24,
      candidatos: [
        {
          registro: "13537762",
          compra: "98464305000442026",
          itemDaCompra: 3,
          descricao: "GASOLINA",
          detalhe: "GASOLINA, USO: PARA AUTOMOTIVO, TIPO: COMUM",
          marca: "PETROBRAS",
          unidadeDaFonte: "L",
          quantidade: 12000,
          precoUnitario: 5.53,
          desconto: 2.5,
          dataDoResultado: "2026-12-18",
          orgao: "PREFEITURA MUNICIPAL DE TESTE",
          uf: "RS",
          municipio: "TESTE",
          fornecedor: "POSTO DE TESTE LTDA",
          marcas: ["RESULT_DATE_OUTSIDE_WINDOW"],
          impedimentos: [],
          importavel: true,
          jaImportado: false,
          ia: { veredito: "DOUBTFUL", motivo: "DIFFERENT_SPECIFICATION", nota: "Aditivada." },
          link: null,
          proximidade: null,
          palavrasCasadas: null,
        },
      ],
    })
  })

  it("sem tipo, datas, UF e esfera o pedido leva só o código; uma data só não vai", async () => {
    const pedidos: Record<string, string>[] = []
    servidor.use(
      http.get(`${BASE}/public-prices`, ({ request }) => {
        pedidos.push(Object.fromEntries(new URL(request.url).searchParams))
        return HttpResponse.json(buscaApi())
      }),
    )
    const { buscarPrecosPublicos } = await cliente()

    await buscarPrecosPublicos(PROCESSO, ITEM, { codigo: "461506" })
    await buscarPrecosPublicos(PROCESSO, ITEM, { codigo: "461506", de: "2026-06-22" })
    await buscarPrecosPublicos(PROCESSO, ITEM, { codigo: "461506", ate: "2026-12-22" })

    expect(pedidos).toEqual([
      { catalogCode: "461506", size: "500" },
      { catalogCode: "461506", size: "500" },
      { catalogCode: "461506", size: "500" },
    ])
  })

  it("no Banco de Preços em Saúde a base vai no pedido, e o candidato sem identificador de compra é lido (§176)", async () => {
    const pedidos: Record<string, string>[] = []
    servidor.use(
      http.get(`${BASE}/public-prices`, ({ request }) => {
        pedidos.push(Object.fromEntries(new URL(request.url).searchParams))
        const doBps: Record<string, unknown> = { ...buscaApi().candidates[0] }
        delete doBps.purchaseId
        return HttpResponse.json({ ...buscaApi(), candidates: [{ ...doBps, base: "HEALTH_PRICE_BANK", unitPrice: 0.0749 }] })
      }),
    )
    const { buscarPrecosPublicos } = await cliente()

    const busca = await buscarPrecosPublicos(PROCESSO, ITEM, { base: "HEALTH_PRICE_BANK", codigo: "268861", tipo: "MATERIAL" })

    expect(pedidos).toEqual([{ base: "HEALTH_PRICE_BANK", catalogCode: "268861", catalogKind: "MATERIAL", size: "500" }])
    expect(busca.candidatos[0]).toMatchObject({ compra: null, precoUnitario: 0.0749 })
  })

  it("a fonte fora do ar vem como estado, com a frase do servidor, sem consulta e sem candidatos", async () => {
    servidor.use(
      http.get(`${BASE}/public-prices`, () =>
        HttpResponse.json(
          buscaApi({
            queryId: undefined,
            item: { id: ITEM, description: "Gasolina comum" },
            catalog: { kind: "SERVICE", code: "2771", fromItem: true, known: false },
            triageAvailable: false,
            sources: [
              {
                base: "COMPRAS_GOV_PRICE_SEARCH",
                state: "UNAVAILABLE",
                reason: "TIMEOUT",
                message: "A base não respondeu a tempo. Registre o preço à mão ou tente mais tarde.",
                fromCopy: false,
                totalAtSource: 0,
                read: 0,
                duplicates: 0,
                discarded: [],
                candidates: 0,
              },
            ],
            totalCandidates: 0,
            candidates: [],
          }),
        ),
      ),
    )
    const { buscarPrecosPublicos } = await cliente()

    const busca = await buscarPrecosPublicos(PROCESSO, ITEM, { codigo: "2771" })

    expect(busca).toEqual({
      consulta: null,
      unidadeDoItem: null,
      catalogo: { tipo: "SERVICE", codigo: "2771", nome: null },
      texto: null,
      triagemDisponivel: false,
      fontes: [
        {
          estado: "UNAVAILABLE",
          mensagem: "A base não respondeu a tempo. Registre o preço à mão ou tente mais tarde.",
          totalNaFonte: 0,
        },
      ],
      total: 0,
      candidatos: [],
    })
  })

  it("o candidato sem os campos opcionais volta com nulos, e a marca da IA desconhecida não vira marca", async () => {
    servidor.use(
      http.get(`${BASE}/public-prices`, () =>
        HttpResponse.json(
          buscaApi({
            candidates: [
              {
                base: "COMPRAS_GOV_PRICE_SEARCH",
                recordId: "1",
                purchaseId: "2",
                itemNumber: 1,
                sourcePrice: 10,
                unitPrice: 10,
                resultDate: "2026-12-01",
                marks: [],
                blockers: ["PRICE_ABOVE_LIMIT"],
                importable: false,
                alreadyImported: true,
              },
              candidatoApi({ recordId: "2", triage: { verdict: "EXCELENTE", reason: "SAME_OBJECT" } }),
              candidatoApi({ recordId: "3", triage: { verdict: "COMPATIBLE", reason: "SAME_OBJECT" } }),
            ],
          }),
        ),
      ),
    )
    const { buscarPrecosPublicos } = await cliente()

    const { candidatos } = await buscarPrecosPublicos(PROCESSO, ITEM, { codigo: "461506" })

    expect(candidatos[0]).toEqual({
      registro: "1",
      compra: "2",
      itemDaCompra: 1,
      descricao: null,
      detalhe: null,
      marca: null,
      unidadeDaFonte: null,
      quantidade: null,
      precoUnitario: 10,
      desconto: null,
      dataDoResultado: "2026-12-01",
      orgao: null,
      uf: null,
      municipio: null,
      fornecedor: null,
      marcas: [],
      impedimentos: ["PRICE_ABOVE_LIMIT"],
      importavel: false,
      jaImportado: true,
      ia: null,
      link: null,
      proximidade: null,
      palavrasCasadas: null,
    })
    expect(candidatos[1]?.ia).toBeNull()
    expect(candidatos[2]?.ia).toEqual({ veredito: "COMPATIBLE", motivo: "SAME_OBJECT", nota: null })
  })

  it("a recusa do servidor chega com a frase dele", async () => {
    servidor.use(
      http.get(`${BASE}/public-prices`, () =>
        HttpResponse.json(problema(400, "Informe se o código é de material ou de serviço."), { status: 400 }),
      ),
    )
    const { buscarPrecosPublicos } = await cliente()

    await expect(buscarPrecosPublicos(PROCESSO, ITEM, { codigo: "99" })).rejects.toThrow(
      "Informe se o código é de material ou de serviço.",
    )
  })
})

describe("importação dos preços escolhidos", () => {
  const escolhidos = (quantos: number) =>
    Array.from({ length: quantos }, (_, indice) => ({
      registro: String(indice + 1),
      equivalenciaDeclarada: indice === 0,
    }))

  it("manda 10 por pedido, um de cada vez, e soma o que entrou e o que foi recusado", async () => {
    const corpos: { queryId: string; candidates: { recordId: string; unitEquivalenceDeclared: boolean }[] }[] = []
    servidor.use(
      http.post(`${BASE}/public-prices/import`, async ({ request }) => {
        const corpo = (await request.json()) as (typeof corpos)[number]
        corpos.push(corpo)
        const recusado = corpo.candidates.find((candidato) => candidato.recordId === "12")
        return HttpResponse.json({
          imported: corpo.candidates.filter((candidato) => candidato !== recusado).map(() => ({ id: "coleta" })),
          refused: recusado
            ? [{ recordId: "12", reason: "RESULT_CANCELLED", message: "O resultado foi cancelado em 01/12/2026." }]
            : [],
        })
      }),
    )
    const { importarPrecosPublicos } = await cliente()

    const resultado = await importarPrecosPublicos(PROCESSO, ITEM, CONSULTA, escolhidos(23))

    expect(corpos.map((corpo) => corpo.candidates.length)).toEqual([10, 10, 3])
    expect(corpos.every((corpo) => corpo.queryId === CONSULTA)).toBe(true)
    expect(corpos[0]?.candidates.slice(0, 2)).toEqual([
      { recordId: "1", unitEquivalenceDeclared: true },
      { recordId: "2", unitEquivalenceDeclared: false },
    ])
    expect(corpos[2]?.candidates.map((candidato) => candidato.recordId)).toEqual(["21", "22", "23"])
    expect(resultado).toEqual({
      importados: 22,
      recusas: [{ registro: "12", mensagem: "O resultado foi cancelado em 01/12/2026." }],
      falha: null,
    })
  })

  it("o lote que falha para a importação e diz o motivo, sem perder a conta dos que já entraram", async () => {
    let pedidos = 0
    servidor.use(
      http.post(`${BASE}/public-prices/import`, async ({ request }) => {
        pedidos += 1
        if (pedidos === 2) {
          return HttpResponse.json(problema(400, "A busca venceu. Busque de novo para importar."), { status: 400 })
        }
        const corpo = (await request.json()) as { candidates: unknown[] }
        return HttpResponse.json({ imported: corpo.candidates.map(() => ({ id: "coleta" })), refused: [] })
      }),
    )
    const { importarPrecosPublicos } = await cliente()

    const resultado = await importarPrecosPublicos(PROCESSO, ITEM, CONSULTA, escolhidos(25))

    expect(pedidos).toBe(2)
    expect(resultado).toEqual({
      importados: 10,
      recusas: [],
      falha: "A busca venceu. Busque de novo para importar.",
    })
  })

  it("a falha sem mensagem ganha a frase da tela, e sem escolhidos nada é pedido", async () => {
    let pedidos = 0
    servidor.use(
      http.post(`${BASE}/public-prices/import`, () => {
        pedidos += 1
        return HttpResponse.json({ imported: [], refused: [] })
      }),
    )
    const { importarPrecosPublicos } = await cliente()

    expect(await importarPrecosPublicos(PROCESSO, ITEM, CONSULTA, [])).toEqual({
      importados: 0,
      recusas: [],
      falha: null,
    })
    expect(pedidos).toBe(0)

    vi.doMock("@/lib/api/auth-client", () => ({
      requisicaoProtegida: vi.fn().mockRejectedValueOnce(new Error("  ")).mockRejectedValueOnce("sem erro"),
    }))
    const comFalha = await cliente()
    const semMensagem = await comFalha.importarPrecosPublicos(PROCESSO, ITEM, CONSULTA, escolhidos(1))
    const semErro = await comFalha.importarPrecosPublicos(PROCESSO, ITEM, CONSULTA, escolhidos(1))
    vi.doUnmock("@/lib/api/auth-client")

    expect(semMensagem.falha).toBe("A importação parou.")
    expect(semErro.falha).toBe("A importação parou.")
  })
})

describe("marcas da IA", () => {
  it("pede a triagem dos registros e devolve as marcas por registro, sem a que a tela não conhece", async () => {
    let corpo: unknown = null
    servidor.use(
      http.post(`${BASE}/public-prices/triage`, async ({ request }) => {
        corpo = await request.json()
        return HttpResponse.json({
          state: "DONE",
          verdicts: [
            { recordId: "1", verdict: "COMPATIBLE", reason: "SAME_OBJECT" },
            { recordId: "2", verdict: "INCOMPATIBLE", reason: "KIT_OR_BUNDLE", note: "É um kit." },
            { recordId: "3", verdict: "TALVEZ", reason: "SAME_OBJECT" },
            {
              recordId: "4",
              verdict: "DOUBTFUL",
              reason: "INSUFFICIENT_DESCRIPTION",
              undetermined: true,
              missing: "gramatura",
              byRule: true,
            },
          ],
        })
      }),
    )
    const { triarPrecosPublicos } = await cliente()

    const triagem = await triarPrecosPublicos(PROCESSO, ITEM, CONSULTA, ["1", "2", "3"])

    expect(corpo).toEqual({ queryId: CONSULTA, recordIds: ["1", "2", "3"] })
    expect(triagem).toEqual({
      estado: "DONE",
      mensagem: null,
      vereditos: {
        "1": { veredito: "COMPATIBLE", motivo: "SAME_OBJECT", nota: null },
        "2": { veredito: "INCOMPATIBLE", motivo: "KIT_OR_BUNDLE", nota: "É um kit." },
        "4": {
          veredito: "DOUBTFUL",
          motivo: "INSUFFICIENT_DESCRIPTION",
          nota: null,
          indeterminado: true,
          falta: "gramatura",
          porRegra: true,
        },
      },
    })
  })

  it("o limite esgotado vem como estado, com a frase do servidor", async () => {
    servidor.use(
      http.post(`${BASE}/public-prices/triage`, () =>
        HttpResponse.json({
          state: "BUDGET_EXHAUSTED",
          message: "O limite mensal de IA da entidade acabou. A busca segue sem as marcas.",
          verdicts: [],
        }),
      ),
    )
    const { triarPrecosPublicos } = await cliente()

    expect(await triarPrecosPublicos(PROCESSO, ITEM, CONSULTA, ["1"])).toEqual({
      estado: "BUDGET_EXHAUSTED",
      mensagem: "O limite mensal de IA da entidade acabou. A busca segue sem as marcas.",
      vereditos: {},
    })
  })
})

describe("sugestão de código do catálogo", () => {
  const sugestoesApi = {
    query: "Papel A4",
    items: [
      {
        kind: "MATERIAL",
        code: "461819",
        name: "PAPEL PARA IMPRESSÃO FORMATADO",
        description: "PAPEL PARA IMPRESSÃO, TAMANHO A4",
        active: true,
        matched: 2,
        priceRecords: 250,
        checkedAt: "2026-12-22T21:00:00Z",
      },
      { kind: "SERVICE", code: "2771", name: "MANUTENÇÃO", description: "MANUTENÇÃO", active: false, matched: 1 },
    ],
    mirror: [
      { kind: "MATERIAL", items: 347425, loadedAt: "2026-12-22T20:00:00Z" },
      { kind: "SERVICE", items: 0 },
    ],
  }

  it("sem texto vale a descrição do item; com texto ele vai aparado", async () => {
    const pedidos: string[] = []
    servidor.use(
      http.get(`${BASE}/catalog-suggestions`, ({ request }) => {
        pedidos.push(new URL(request.url).search)
        return HttpResponse.json(sugestoesApi)
      }),
    )
    const { sugerirCodigosDoCatalogo } = await cliente()

    const sugestoes = await sugerirCodigosDoCatalogo(PROCESSO, ITEM)
    await sugerirCodigosDoCatalogo(PROCESSO, ITEM, "   ")
    await sugerirCodigosDoCatalogo(PROCESSO, ITEM, "  papel sulfite ")

    expect(pedidos).toEqual(["", "", "?query=papel+sulfite"])
    expect(sugestoes).toEqual({
      itens: [
        {
          tipo: "MATERIAL",
          codigo: "461819",
          nome: "PAPEL PARA IMPRESSÃO FORMATADO",
          descricao: "PAPEL PARA IMPRESSÃO, TAMANHO A4",
          ativo: true,
          precos: 250,
        },
        { tipo: "SERVICE", codigo: "2771", nome: "MANUTENÇÃO", descricao: "MANUTENÇÃO", ativo: false, precos: null },
      ],
      catalogoCarregado: true,
      usoPendente: false,
    })
  })

  it("diz quando o catálogo ainda não foi carregado, e quando a base pública ainda está respondendo", async () => {
    servidor.use(
      http.get(`${BASE}/catalog-suggestions`, () =>
        HttpResponse.json({
          query: "Papel A4",
          items: [],
          usagePending: true,
          mirror: [{ kind: "MATERIAL", items: 0 }],
        }),
      ),
    )
    const { sugerirCodigosDoCatalogo } = await cliente()

    expect(await sugerirCodigosDoCatalogo(PROCESSO, ITEM)).toEqual({
      itens: [],
      catalogoCarregado: false,
      usoPendente: true,
    })
  })
})

/** O catálogo espelhado, sem processo nem item (§199): serve ao item da demanda, que ainda não foi gravado. */
describe("procurar no catálogo", () => {
  it("manda o texto e o tipo pedidos, e lê os itens e o que ainda não foi carregado", async () => {
    const pedidos: Record<string, string>[] = []
    servidor.use(
      http.get(`${urlDaApi}/catalog-items`, ({ request }) => {
        pedidos.push(Object.fromEntries(new URL(request.url).searchParams))
        return HttpResponse.json({
          items: [
            { kind: "MATERIAL", code: "461819", name: "PAPEL A4", description: "PAPEL A4, 75 G/M2", active: true, matched: 2, matchedInName: 2 },
          ],
          terms: ["papel", "a4"],
          mirror: [{ kind: "MATERIAL", items: 347425 }, { kind: "SERVICE", items: 0 }],
        })
      }),
    )
    const { procurarNoCatalogo } = await cliente()

    expect(await procurarNoCatalogo("  papel a4 ")).toEqual({
      itens: [{ tipo: "MATERIAL", codigo: "461819", nome: "PAPEL A4", descricao: "PAPEL A4, 75 G/M2" }],
      semCarga: ["SERVICE"],
    })
    await procurarNoCatalogo("x".repeat(250), "SERVICE")

    expect(pedidos).toEqual([{ query: "papel a4" }, { query: "x".repeat(200), kind: "SERVICE" }])
  })

  it("o catálogo que o servidor não menciona também está sem carga", async () => {
    servidor.use(http.get(`${urlDaApi}/catalog-items`, () => HttpResponse.json({ items: [], terms: [], mirror: [] })))
    const { procurarNoCatalogo } = await cliente()

    expect(await procurarNoCatalogo("papel")).toEqual({ itens: [], semCarga: ["MATERIAL", "SERVICE"] })
  })
})

describe("reconferir a origem", () => {
  it("pede a conferência da coleta, sem corpo", async () => {
    let pedido = ""
    servidor.use(
      http.put(`${urlDaApi}/procurement-processes/:id/price-quotes/:coleta/origin-check`, ({ request, params }) => {
        pedido = `${request.method} ${String(params.id)} ${String(params.coleta)}`
        return HttpResponse.json({ id: "coleta", ...(params.coleta === "coleta-1" ? { origin: { checkStatus: "UNAVAILABLE", checkedAt: "2026-12-24T15:00:00Z" } } : {}) })
      }),
    )
    const { reconferirOrigemDaColeta } = await cliente()

    // A data e o estado: é pelos dois que a tela sabe se a base respondeu (§199).
    await expect(reconferirOrigemDaColeta(PROCESSO, "coleta-1")).resolves.toEqual({
      semResposta: true,
      conferidaEm: "2026-12-24T15:00:00Z",
    })
    expect(pedido).toBe(`PUT ${PROCESSO} coleta-1`)
    await expect(reconferirOrigemDaColeta(PROCESSO, "coleta-2")).resolves.toEqual({ semResposta: false, conferidaEm: null })
  })
})

/** A busca por texto nas compras do PNCP (§171; ADR-156 do back-end). */
describe("busca por texto nas compras do PNCP", () => {
  it("o recorte vai no pedido, e as Atas e a compra do órgão são lidas (§182)", async () => {
    let escopo: string | null = null
    const ata = (extras: Record<string, unknown> = {}) => ({
      ataControlNumber: "27142058000126-1-000321/2026-000001",
      label: "12/2026",
      validFrom: "2026-01-11",
      validUntil: "2027-01-10",
      link: "https://pncp.gov.br/app/atas/27142058000126/2026/321/1",
      ...extras,
    })
    const registro = { total: 2, firstEnd: "2027-01-10", lastEnd: "2027-06-30", adhesion: "MIXED", registries: [ata(), ata({ link: "http://x" })] }
    servidor.use(
      http.get(`${BASE}/similar-purchases`, ({ request }) => {
        escopo = new URL(request.url).searchParams.get("scope")
        return HttpResponse.json(
          similaresApi({
            scope: "REGISTRY",
            registriesSince: "2026-10-01",
            registriesThrough: "2026-12-22",
            candidates: [
              similarApi({ ownPurchase: true, registry: registro }),
              similarApi({ ownPurchase: false, registry: { ...registro, adhesion: "TALVEZ" } }),
            ],
          }),
        )
      }),
    )
    const { buscarPrecosPorTexto } = await cliente()

    const busca = await buscarPrecosPorTexto(PROCESSO, ITEM, { escopo: "REGISTRY" })

    expect(escopo).toBe("REGISTRY")
    expect(busca.texto).toMatchObject({ escopo: "REGISTRY", atasLidas: { de: "2026-10-01", ate: "2026-12-22" } })
    const lida = { controle: "27142058000126-1-000321/2026-000001", rotulo: "12/2026", ate: "2027-01-10" }
    expect(busca.candidatos[0]).toMatchObject({
      doOrgao: true,
      atas: {
        total: 2,
        primeiroFim: "2027-01-10",
        adesao: "MIXED",
        lista: [
          { ...lida, link: "https://pncp.gov.br/app/atas/27142058000126/2026/321/1" },
          { ...lida, link: null },
        ],
      },
    })
    expect(busca.candidatos[1]).not.toHaveProperty("doOrgao")
    expect(busca.candidatos[1]?.atas?.adesao).toBeNull()
  })

  it("traz o preço que o comprador estimou só quando a compra o publica (§183)", async () => {
    servidor.use(
      http.get(`${BASE}/similar-purchases`, () =>
        HttpResponse.json(
          similaresApi({ candidates: [similarApi({ estimatedUnitPrice: 12.5 }), similarApi({ estimatedUnitPrice: null })] }),
        ),
      ),
    )
    const { buscarPrecosPorTexto } = await cliente()

    const { candidatos } = await buscarPrecosPorTexto(PROCESSO, ITEM, {})

    expect(candidatos[0]?.estimado).toBe(12.5)
    expect(candidatos[1]).not.toHaveProperty("estimado")
  })

  const REGISTRO = "27142058000126-1-000321/2026#4#1"

  const similarApi = (extras: Record<string, unknown> = {}) => ({
    recordId: REGISTRO,
    controlNumber: "27142058000126-1-000321/2026",
    itemNumber: 4,
    publicLink: "https://pncp.gov.br/app/editais/27142058000126/2026/321",
    description: "PAPEL SULFITE A4 75G BRANCO",
    purchaseObject: "Material de expediente",
    sourceUnit: "Resma",
    quantity: 800,
    sourcePrice: 24.9,
    unitPrice: 24.9,
    purchaseDate: "2026-10-02",
    resultDate: "2026-11-05",
    supplierName: "PAPELARIA DE TESTE LTDA",
    supplierDocument: "02969559000150",
    buyerName: "MUNICIPIO DE TESTE",
    buyerUf: "ES",
    buyerCity: "Vila Velha",
    sphere: "M",
    catalogKind: "MATERIAL",
    catalogCode: "461819",
    proximity: "STATE",
    matchedTerms: 3,
    marks: ["UNIT_DIFFERS_FROM_ITEM"],
    blockers: [],
    importable: true,
    alreadyImported: false,
    triage: { verdict: "COMPATIBLE", reason: "SAME_OBJECT" },
    ...extras,
  })

  const similaresApi = (extras: Record<string, unknown> = {}) => ({
    item: { id: ITEM, description: "Papel sulfite A4", unit: "RESMA" },
    query: "papel sulfite a4",
    terms: ["papel", "sulfit", "a4"],
    termsRequired: 2,
    from: "2025-12-23",
    to: "2026-12-23",
    near: { code: 3205309, name: "Vitória", uf: "ES" },
    triageAvailable: true,
    index: { state: "READY", loadedThrough: "2026-12-21", lastLoadAt: "2026-12-23T03:25:00Z" },
    totalCandidates: 318,
    candidates: [similarApi()],
    ...extras,
  })

  it("pede o texto com os filtros e o teto de candidatos, e lê a resposta inteira", async () => {
    let parametros: Record<string, string> = {}
    servidor.use(
      http.get(`${BASE}/similar-purchases`, ({ request }) => {
        parametros = Object.fromEntries(new URL(request.url).searchParams)
        return HttpResponse.json(similaresApi())
      }),
    )
    const { buscarPrecosPorTexto } = await cliente()

    const busca = await buscarPrecosPorTexto(PROCESSO, ITEM, {
      texto: "  papel sulfite a4 ",
      tipo: "MATERIAL",
      de: "2026-06-23",
      ate: "2026-12-23",
      uf: "ES",
      esfera: "MUNICIPAL",
    })

    expect(parametros).toEqual({
      query: "papel sulfite a4",
      kind: "MATERIAL",
      from: "2026-06-23",
      to: "2026-12-23",
      uf: "ES",
      sphere: "MUNICIPAL",
      size: "500",
    })
    expect(busca).toEqual({
      consulta: null,
      unidadeDoItem: "RESMA",
      catalogo: null,
      texto: {
        procurado: "papel sulfite a4",
        palavras: ["papel", "sulfit", "a4"],
        exigidas: 2,
        perto: { codigo: 3205309, nome: "Vitória", uf: "ES" },
        indicePronto: true,
        mensagem: null,
        carregadoAte: "2026-12-21",
      },
      triagemDisponivel: true,
      fontes: [],
      total: 318,
      candidatos: [
        {
          registro: REGISTRO,
          compra: "27142058000126-1-000321/2026",
          itemDaCompra: 4,
          descricao: "PAPEL SULFITE A4 75G BRANCO",
          detalhe: null,
          marca: null,
          unidadeDaFonte: "Resma",
          quantidade: 800,
          precoUnitario: 24.9,
          desconto: null,
          dataDoResultado: "2026-11-05",
          orgao: "MUNICIPIO DE TESTE",
          uf: "ES",
          municipio: "Vila Velha",
          fornecedor: "PAPELARIA DE TESTE LTDA",
          marcas: ["UNIT_DIFFERS_FROM_ITEM"],
          impedimentos: [],
          importavel: true,
          jaImportado: false,
          ia: { veredito: "COMPATIBLE", motivo: "SAME_OBJECT", nota: null },
          link: "https://pncp.gov.br/app/editais/27142058000126/2026/321",
          proximidade: "STATE",
          palavrasCasadas: 3,
        },
      ],
    })
  })

  it("sem texto, tipo, datas, UF e esfera o pedido leva só o teto; o texto em branco não vai", async () => {
    const pedidos: Record<string, string>[] = []
    servidor.use(
      http.get(`${BASE}/similar-purchases`, ({ request }) => {
        pedidos.push(Object.fromEntries(new URL(request.url).searchParams))
        return HttpResponse.json(similaresApi())
      }),
    )
    const { buscarPrecosPorTexto } = await cliente()

    await buscarPrecosPorTexto(PROCESSO, ITEM, {})
    await buscarPrecosPorTexto(PROCESSO, ITEM, { texto: "   ", de: "2026-06-23" })

    expect(pedidos).toEqual([{ size: "500" }, { size: "500" }])
  })

  it("o índice sem carga vem como estado, com a frase do servidor, sem município e sem candidatos", async () => {
    servidor.use(
      http.get(`${BASE}/similar-purchases`, () =>
        HttpResponse.json(
          similaresApi({
            item: { id: ITEM, description: "Papel sulfite A4" },
            terms: [],
            termsRequired: 0,
            near: undefined,
            triageAvailable: false,
            index: { state: "EMPTY", message: "As compras do PNCP ainda não foram carregadas." },
            totalCandidates: 0,
            candidates: [],
          }),
        ),
      ),
    )
    const { buscarPrecosPorTexto } = await cliente()

    const busca = await buscarPrecosPorTexto(PROCESSO, ITEM, { texto: "papel" })

    expect(busca.unidadeDoItem).toBeNull()
    expect(busca.texto).toEqual({
      procurado: "papel sulfite a4",
      palavras: [],
      exigidas: 0,
      perto: null,
      indicePronto: false,
      mensagem: "As compras do PNCP ainda não foram carregadas.",
      carregadoAte: null,
    })
    expect(busca.candidatos).toEqual([])
  })

  it("o candidato sem os campos opcionais volta com nulos; link que não é https e proximidade desconhecida não entram", async () => {
    servidor.use(
      http.get(`${BASE}/similar-purchases`, () =>
        HttpResponse.json(
          similaresApi({
            candidates: [
              {
                recordId: REGISTRO,
                controlNumber: "27142058000126-1-000321/2026",
                itemNumber: 4,
                publicLink: "http://pncp.gov.br/app/editais/27142058000126/2026/321",
                sourcePrice: 10,
                unitPrice: 10,
                purchaseDate: "2026-10-02",
                resultDate: "2026-11-05",
                buyerName: "MUNICIPIO DE TESTE",
                catalogKind: "MATERIAL",
                matchedTerms: 2,
                marks: [],
                blockers: ["PRICE_BELOW_ONE_CENT"],
                importable: false,
                alreadyImported: true,
              },
              similarApi({ recordId: "outro", proximity: "PLANETA", triage: { verdict: "TALVEZ", reason: "X" } }),
              similarApi({ recordId: "pais", proximity: "COUNTRY" }),
            ],
          }),
        ),
      ),
    )
    const { buscarPrecosPorTexto } = await cliente()

    const { candidatos } = await buscarPrecosPorTexto(PROCESSO, ITEM, { texto: "papel" })

    expect(candidatos[0]).toEqual({
      registro: REGISTRO,
      compra: "27142058000126-1-000321/2026",
      itemDaCompra: 4,
      descricao: null,
      detalhe: null,
      marca: null,
      unidadeDaFonte: null,
      quantidade: null,
      precoUnitario: 10,
      desconto: null,
      dataDoResultado: "2026-11-05",
      orgao: "MUNICIPIO DE TESTE",
      uf: null,
      municipio: null,
      fornecedor: null,
      marcas: [],
      impedimentos: ["PRICE_BELOW_ONE_CENT"],
      importavel: false,
      jaImportado: true,
      ia: null,
      link: null,
      proximidade: null,
      palavrasCasadas: 2,
    })
    expect(candidatos[1]?.proximidade).toBeNull()
    expect(candidatos[1]?.ia).toBeNull()
    expect(candidatos[2]?.proximidade).toBe("COUNTRY")
  })

  it("a recusa do servidor chega com a frase dele", async () => {
    servidor.use(
      http.get(`${BASE}/similar-purchases`, () =>
        HttpResponse.json(problema(400, "Escreva o que procurar com pelo menos uma palavra que descreva o item."), {
          status: 400,
        }),
      ),
    )
    const { buscarPrecosPorTexto } = await cliente()

    await expect(buscarPrecosPorTexto(PROCESSO, ITEM, { texto: "de" })).rejects.toThrow(
      "Escreva o que procurar com pelo menos uma palavra que descreva o item.",
    )
  })

  it("importa do índice 10 por pedido, sem consulta, e soma o que entrou e o que o PNCP recusou", async () => {
    const corpos: Record<string, unknown>[] = []
    servidor.use(
      http.post(`${BASE}/similar-purchases/import`, async ({ request }) => {
        const corpo = (await request.json()) as { candidates: { recordId: string }[] }
        corpos.push(corpo)
        const recusado = corpo.candidates.find((candidato) => candidato.recordId === "r11")
        return HttpResponse.json({
          imported: corpo.candidates.filter((candidato) => candidato !== recusado).map(() => ({ id: "coleta" })),
          refused: recusado
            ? [{ recordId: "r11", reason: "SOURCE_CHANGED", message: "O preço mudou no PNCP depois da carga." }]
            : [],
        })
      }),
    )
    const { importarPrecosDoIndice } = await cliente()

    const resultado = await importarPrecosDoIndice(
      PROCESSO,
      ITEM,
      Array.from({ length: 12 }, (_, indice) => ({ registro: `r${indice + 1}`, equivalenciaDeclarada: indice === 1 })),
    )

    expect(corpos).toHaveLength(2)
    expect(Object.keys(corpos[0] ?? {})).toEqual(["candidates"])
    expect((corpos[0] as { candidates: object[] }).candidates.slice(0, 2)).toEqual([
      { recordId: "r1", unitEquivalenceDeclared: false },
      { recordId: "r2", unitEquivalenceDeclared: true },
    ])
    expect(resultado).toEqual({
      importados: 11,
      recusas: [{ registro: "r11", mensagem: "O preço mudou no PNCP depois da carga." }],
      falha: null,
    })
  })

  it("pede a triagem dos registros do índice, sem consulta", async () => {
    let corpo: unknown = null
    servidor.use(
      http.post(`${BASE}/similar-purchases/triage`, async ({ request }) => {
        corpo = await request.json()
        return HttpResponse.json({
          state: "DONE",
          verdicts: [{ recordId: REGISTRO, verdict: "INCOMPATIBLE", reason: "KIT_OR_BUNDLE", note: "Caixa com 10." }],
        })
      }),
    )
    const { triarPrecosDoIndice } = await cliente()

    const triagem = await triarPrecosDoIndice(PROCESSO, ITEM, [REGISTRO])

    expect(corpo).toEqual({ recordIds: [REGISTRO] })
    expect(triagem).toEqual({
      estado: "DONE",
      mensagem: null,
      vereditos: { [REGISTRO]: { veredito: "INCOMPATIBLE", motivo: "KIT_OR_BUNDLE", nota: "Caixa com 10." } },
    })
  })
})

describe("município de referência da entidade", () => {
  const REFERENCIA = `${urlDaApi}/price-search/reference-city`

  it("lê o município informado, e nulo enquanto ninguém informou", async () => {
    let resposta: object = { city: { code: 3205309, name: "Vitória", uf: "ES" } }
    servidor.use(http.get(REFERENCIA, () => HttpResponse.json(resposta)))
    const { lerMunicipioDeReferencia } = await cliente()

    await expect(lerMunicipioDeReferencia()).resolves.toEqual({ codigo: 3205309, nome: "Vitória", uf: "ES" })
    resposta = {}
    await expect(lerMunicipioDeReferencia()).resolves.toBeNull()
  })

  it("troca pelo código do IBGE e devolve o município gravado; a recusa chega com a frase do servidor", async () => {
    const corpos: unknown[] = []
    servidor.use(
      http.put(REFERENCIA, async ({ request }) => {
        const corpo = (await request.json()) as { cityCode: number }
        corpos.push(corpo)
        if (corpo.cityCode === 1) {
          return HttpResponse.json(problema(400, "Escolha um município da lista do IBGE."), { status: 400 })
        }
        return HttpResponse.json(corpo.cityCode === 2 ? {} : { city: { code: 3205200, name: "Vila Velha", uf: "ES" } })
      }),
    )
    const { trocarMunicipioDeReferencia } = await cliente()

    await expect(trocarMunicipioDeReferencia(3205200)).resolves.toEqual({
      codigo: 3205200,
      nome: "Vila Velha",
      uf: "ES",
    })
    await expect(trocarMunicipioDeReferencia(2)).resolves.toBeNull()
    await expect(trocarMunicipioDeReferencia(1)).rejects.toThrow("Escolha um município da lista do IBGE.")
    expect(corpos).toEqual([{ cityCode: 3205200 }, { cityCode: 2 }, { cityCode: 1 }])
  })

  it("procura os municípios pelo texto aparado", async () => {
    let procurado = ""
    servidor.use(
      http.get(`${urlDaApi}/price-search/municipalities`, ({ request }) => {
        procurado = new URL(request.url).searchParams.get("query") ?? ""
        return HttpResponse.json({
          items: [
            { code: 3205309, name: "Vitória", uf: "ES" },
            { code: 2933307, name: "Vitória da Conquista", uf: "BA" },
          ],
        })
      }),
    )
    const { procurarMunicipios } = await cliente()

    await expect(procurarMunicipios("  vitória ")).resolves.toEqual([
      { codigo: 3205309, nome: "Vitória", uf: "ES" },
      { codigo: 2933307, nome: "Vitória da Conquista", uf: "BA" },
    ])
    expect(procurado).toBe("vitória")
  })
})
