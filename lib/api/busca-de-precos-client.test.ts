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

describe("reconferir a origem", () => {
  it("pede a conferência da coleta, sem corpo", async () => {
    let pedido = ""
    servidor.use(
      http.put(`${urlDaApi}/procurement-processes/:id/price-quotes/:coleta/origin-check`, ({ request, params }) => {
        pedido = `${request.method} ${String(params.id)} ${String(params.coleta)}`
        return HttpResponse.json({ id: "coleta" })
      }),
    )
    const { reconferirOrigemDaColeta } = await cliente()

    await expect(reconferirOrigemDaColeta(PROCESSO, "coleta-1")).resolves.toBeUndefined()
    expect(pedido).toBe(`PUT ${PROCESSO} coleta-1`)
  })
})
