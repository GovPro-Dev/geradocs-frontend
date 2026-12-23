import { expect, test } from "@playwright/test"

import { comProcessoEDocumento, comSessao, processo, rota } from "./api"

/**
 * A pesquisa de preços, da coleta ao preço de referência.
 *
 * <p>A pesquisa é **uma só** — a série coletada — e quatro seções da Cotação
 * leem dela: fontes consultadas e série de preços (Art. 23, § 1º), análise
 * crítica e preço de referência (Art. 6º da IN SEGES/ME nº 65/2021). O que esta
 * jornada cobra é a travessia entre elas, que teste de componente não alcança.
 */
const API = "**/api/v1"

const PAINEL = "Painel de Preços do Governo Federal (Compras.gov.br)"

/** O item da demanda consolidada que os cenários pesquisam. */
const ITEM_PESQUISADO = "7d6c5b4a-1111-4222-8333-444455556666"

/**
 * O parâmetro do Art. 23, § 1º, de cada fonte dos cenários. Quem classifica é o servidor
 * (ADR-145 do back-end): a tela não deduz mais o inciso do rótulo, e a coleta sem o
 * parâmetro aparece como "Outra fonte".
 */
const PARAMETRO_DA_FONTE: Record<string, string> = {
  [PAINEL]: "OFFICIAL_SYSTEM",
  "Tabela de referência aprovada pelo Poder Executivo federal": "PUBLISHED_REFERENCE",
  "Pesquisa direta com no mínimo três fornecedores, mediante solicitação formal": "DIRECT_SUPPLIER",
  "Base nacional de notas fiscais eletrônicas": "INVOICE_BASE",
}

const coleta = (item: string, fonte: string, preco: number) => ({
  id: `${item}-${fonte}-${preco}`,
  itemId: ITEM_PESQUISADO,
  item,
  unit: "RESMA",
  source: fonte,
  sourceKind: PARAMETRO_DA_FONTE[fonte] ?? "OTHER",
  unitPrice: preco,
  collectedAt: "2026-08-20T14:30:00Z",
  supplier: "Papelaria Central",
  supplierDocument: "12.345.678/0001-90",
  proposalValidUntil: "2026-10-20",
  note: null,
  file: null,
  registeredAt: "2026-08-28T12:00:00Z",
})

async function comColetas(page: import("@playwright/test").Page, iniciais: unknown[]) {
  const serie = [...iniciais]
  await page.route(`${API}/procurement-processes/*/price-quotes`, async (rota) => {
    if (rota.request().method() === "POST") {
      const corpo = rota.request().postDataJSON() as Record<string, unknown>
      serie.push({ ...coleta("novo", "novo", 1), ...corpo, id: `c-${serie.length + 1}` })
      await rota.fulfill({ status: 201, json: serie[serie.length - 1] })
      return
    }
    await rota.fulfill({ json: serie })
  })
  return serie
}

/**
 * O preço de referência é calculado pelo servidor (ADR-145 do back-end), e a tela só o lê.
 * A resposta é a do momento da consulta: ela muda quando a forma de cálculo é declarada.
 */
async function comPrecoDeReferencia(page: import("@playwright/test").Page, resposta: () => unknown) {
  await page.route(`${API}/procurement-processes/*/price-reference`, (rota) =>
    rota.fulfill({ json: resposta() }),
  )
}

/**
 * O que o servidor calcula para o Papel A4 com três preços, de R$ 20,00, R$ 30,00 e R$ 40,00,
 * em 500 resmas. Os dois extremos se afastam mais de 25% da mediana. Sem forma de cálculo
 * declarada há a série, e não o preço; pela mediana, R$ 30,00 por resma e R$ 15.000,00 no total.
 */
function referenciaDoPapel(precos: Array<{ id: string; unitPrice: number }>, pelaMediana: boolean) {
  const papel = {
    itemId: ITEM_PESQUISADO,
    description: "Papel A4",
    unit: "RESMA",
    quantity: 500,
    quotes: 3,
    considered: 3,
    series: {
      count: 3,
      lowest: 20,
      highest: 40,
      mean: 30,
      median: 30,
      variationPercent: 100,
      shortSeries: false,
      deviatingQuoteIds: precos.filter((preco) => preco.unitPrice !== 30).map((preco) => preco.id),
    },
  }
  return pelaMediana
    ? { method: "MEDIAN", items: [{ ...papel, unitPrice: 30, subtotal: 15000 }], total: 15000, complete: true }
    : { items: [{ ...papel, pending: "NO_METHOD" }], total: 0, complete: false }
}

/** O documento da Cotação com os códigos de seção do catálogo. */
async function comCotacao(page: import("@playwright/test").Page) {
  const secoes = new Map<string, string>()
  const titulos: Record<string, string> = {
    "2": "Fornecedores e Fontes Consultadas",
    "3": "Preços Coletados",
    "4": "Análise Crítica dos Preços Obtidos",
    "5": "Metodologia e Preço de Referência",
  }
  const documento = () => ({
    id: "5c4d3e2f-1111-4222-8333-444455556666",
    processId: processo.id,
    documentType: "COTACAO",
    currentVersion: 0,
    finalized: false,
    progress: 0,
    canGenerate: false,
    sections: Object.entries(titulos).map(([codigo, titulo], i) => ({
      sectionCode: codigo,
      position: i + 1,
      title: titulo,
      legalBasis: "Art. 23, Lei 14.133/21",
      hint: "Demonstre o que a seção pede.",
      required: true,
      content: secoes.get(codigo) ?? "",
      dispensationJustification: null,
      resolved: false,
    })),
    pendingRequiredSections: [],
    silentGaps: [],
    body: [],
  })
  await page.route(`${API}/procurement-processes/*/documents/*`, (rota) =>
    rota.fulfill({ json: documento() }),
  )
  await page.route(`${API}/procurement-processes/*/documents/*/sections/*`, async (rota) => {
    const corpo = rota.request().postDataJSON() as { content?: string }
    const alvo = new URL(rota.request().url()).pathname.split("/").pop() ?? "2"
    secoes.set(alvo, corpo.content ?? "")
    await rota.fulfill({ json: documento() })
  })
}

/** O processo guarda a estimativa: o `PUT` grava e a leitura seguinte a devolve. */
async function comEstimativaQueGrava(page: import("@playwright/test").Page) {
  let estimativa: Record<string, unknown> = {}
  const gravadas: unknown[] = []
  await page.route(`${API}/procurement-processes/*`, (rota) =>
    rota.fulfill({ json: { ...processo, ...estimativa } }),
  )
  await page.route(`${API}/procurement-processes/*/price-estimation`, async (rota) => {
    const corpo = rota.request().postDataJSON() as { method: string | null; source: string | null }
    gravadas.push(corpo)
    estimativa = { priceEstimationMethod: corpo.method, priceResearchSource: corpo.source }
    await rota.fulfill({ json: { ...processo, ...estimativa } })
  })
  return gravadas
}

async function abrir(page: import("@playwright/test").Page, secao: string) {
  await page.goto(rota(`/processos/documento?id=${processo.id}&tipo=cotacao`))
  await page.getByRole("button", { name: new RegExp(secao) }).first().click()
}

test.describe("pesquisa de preços", () => {
  test("a série coletada alimenta as quatro seções da Cotação", async ({ page }) => {
    await comSessao(page)
    await comProcessoEDocumento(page)
    const precos = [
      coleta("Papel A4", PAINEL, 20),
      coleta("Papel A4", "Base nacional de notas fiscais eletrônicas", 30),
      coleta("Papel A4", "Pesquisa direta com no mínimo três fornecedores, mediante solicitação formal", 40),
    ]
    await comColetas(page, precos)
    await comCotacao(page)
    // A série de cada item e o preço de referência vêm do servidor: a análise crítica e a seção 5
    // leem a mesma resposta, que muda quando a forma de cálculo é declarada.
    const gravadas = await comEstimativaQueGrava(page)
    await comPrecoDeReferencia(page, () => referenciaDoPapel(precos, gravadas.length > 0))

    // Seção 2: as fontes saem da série, não de uma lista digitada à parte.
    await abrir(page, "Fornecedores e Fontes Consultadas")
    await expect(page.getByText(PAINEL).first()).toBeVisible()
    await expect(page.getByText("Parâmetro prioritário").first()).toBeVisible()

    // Seção 4: a análise crítica compara os preços do mesmo item.
    await page.getByRole("button", { name: /Análise Crítica/ }).first().click()
    await expect(page.getByText("R$ 20,00").first()).toBeVisible()
    await expect(page.getByText("R$ 40,00").first()).toBeVisible()

    // Seção 5: o preço de referência sai da forma de cálculo do processo
    // (ADR-051 do back-end) — escolhida aqui, vale para o ETP e o TR.
    await page.getByRole("button", { name: /Metodologia e Preço de Referência/ }).first().click()
    await page.getByRole("button", { name: "Forma de Cálculo" }).click()
    await page.getByRole("option", { name: "Mediana dos preços obtidos" }).click()
    await expect.poll(() => gravadas).toEqual([{ method: "MEDIAN", source: null }])
    await expect(page.getByRole("button", { name: "Forma de Cálculo" })).toHaveText(
      /Mediana dos preços obtidos/,
    )
    // Com a forma declarada, o total é o que o servidor apurou: a tela não refaz a conta.
    await expect(page.getByText("R$ 15.000,00").first()).toBeVisible()
  })

  test("o preço que destoa é apontado, e não descartado", async ({ page }) => {
    await comSessao(page)
    await comProcessoEDocumento(page)
    const caro = coleta("Papel A4", "Tabela de referência aprovada pelo Poder Executivo federal", 90)
    await comColetas(page, [
      coleta("Papel A4", PAINEL, 24),
      coleta("Papel A4", "Base nacional de notas fiscais eletrônicas", 25),
      caro,
    ])
    await comCotacao(page)
    // Quem aponta o destoante é o servidor, pela série do item: a tela só o marca.
    await comPrecoDeReferencia(page, () => ({
      items: [
        {
          itemId: ITEM_PESQUISADO,
          description: "Papel A4",
          unit: "RESMA",
          quantity: 500,
          quotes: 3,
          considered: 3,
          series: {
            count: 3,
            lowest: 24,
            highest: 90,
            mean: 46.33,
            median: 25,
            variationPercent: 275,
            shortSeries: false,
            deviatingQuoteIds: [caro.id],
          },
          pending: "NO_METHOD",
        },
      ],
      total: 0,
      complete: false,
    }))

    await abrir(page, "Preços Coletados")

    await expect(page.getByText("Destoa da mediana, examine")).toHaveCount(1)
    // Continua na série: o Art. 6º, § 3º exige critério fundamentado e descrito
    // no processo, e quem o descreve é quem responde pelos autos.
    await expect(page.getByText("R$ 90,00")).toBeVisible()
  })

  test("sem coleta, as seções mandam registrar em vez de pedir texto solto", async ({ page }) => {
    await comSessao(page)
    await comProcessoEDocumento(page)
    await comColetas(page, [])
    await comCotacao(page)

    await abrir(page, "Fornecedores e Fontes Consultadas")
    await expect(page.getByText(/Nenhum preço coletado/)).toBeVisible()
    await expect(
      page.getByRole("button", { name: "Preencher com dados do processo" }),
    ).toHaveCount(0)
  })

  test("o preço sem lastro é apontado, e o comprovante pode ser anexado", async ({ page }) => {
    await comSessao(page)
    await comProcessoEDocumento(page)
    await comColetas(page, [coleta("Papel A4", PAINEL, 24)])
    await comCotacao(page)
    let recebido = ""
    await page.route(`${API}/procurement-processes/*/price-quotes/*/file`, async (rota) => {
      recebido = rota.request().method()
      await rota.fulfill({ json: { ...coleta("Papel A4", PAINEL, 24), id: "c-1" } })
    })

    await abrir(page, "Preços Coletados")

    // O Art. 3º da IN exige os "documentos que lhe dão suporte": preço sem
    // lastro é pendência à vista, e não algo que a tela esconde.
    await expect(page.getByText("Sem documento de suporte")).toBeVisible()

    await page
      .getByLabel(/Documento de suporte de Papel A4/)
      .setInputFiles({
        name: "painel-de-precos.png",
        mimeType: "image/png",
        buffer: Buffer.from("captura da tela"),
      })

    await expect.poll(() => recebido).toBe("PUT")
  })
})

/**
 * A busca assistida (§170; ADR-154 do back-end): o servidor monta a cesta do item sem digitar preço.
 *
 * <p>A demanda tem um item sem código do catálogo. A sugestão traz primeiro o código que tem preço na
 * base, a busca devolve três candidatos e a importação os grava com a origem.
 */
async function comBuscaAssistida(
  page: import("@playwright/test").Page,
  serie: unknown[],
  triagem: () => unknown,
) {
  const pedidos = { triagem: [] as string[][], importacao: [] as unknown[] }
  await page.route(`${API}/procurement-processes/*/demand-consolidation`, (rota) =>
    rota.fulfill({
      json: {
        items: [
          {
            id: ITEM_PESQUISADO,
            description: "Toner para impressora",
            unit: "UNIDADE",
            total: 40,
            summable: true,
            byDepartment: [],
          },
        ],
        incongruences: [],
      },
    }),
  )
  await page.route(/\/items\/[^/]+\/catalog-suggestions/, (rota) =>
    rota.fulfill({
      json: {
        query: "Toner para impressora",
        items: [
          { kind: "MATERIAL", code: "484848", name: "TONER IMPRESSORA", description: "TONER", active: true, matched: 2, priceRecords: 130 },
          { kind: "MATERIAL", code: "111111", name: "CARTUCHO TONER", description: "CARTUCHO", active: true, matched: 2, priceRecords: 0 },
        ],
        mirror: [{ kind: "MATERIAL", items: 347425 }],
      },
    }),
  )
  const candidato = (registro: string, preco: number) => ({
    base: "COMPRAS_GOV_PRICE_SEARCH",
    recordId: registro,
    purchaseId: `compra-${registro}`,
    itemNumber: 1,
    description: "TONER IMPRESSORA",
    detailedDescription: "TONER IMPRESSORA, COR: PRETO",
    sourceUnit: "UNIDADE",
    sourcePrice: preco,
    unitPrice: preco,
    resultDate: "2026-11-10",
    buyerName: `PREFEITURA ${registro}`,
    buyerUf: "ES",
    marks: [],
    blockers: [],
    importable: true,
    alreadyImported: serie.some((c) => (c as { id: string }).id === `importada-${registro}`),
  })
  const precos: Record<string, number> = { "1": 301, "2": 302, "3": 303 }
  await page.route(/\/items\/[^/]+\/public-prices\?/, (rota) =>
    rota.fulfill({
      json: {
        queryId: "c0c0c0c0-0000-4111-8222-333344445555",
        item: { id: ITEM_PESQUISADO, description: "Toner para impressora", unit: "UNIDADE" },
        catalog: { kind: "MATERIAL", code: "484848", name: "TONER IMPRESSORA", fromItem: false, known: true },
        from: "2025-12-22",
        to: "2026-12-22",
        triageAvailable: true,
        sources: [
          { base: "COMPRAS_GOV_PRICE_SEARCH", state: "ANSWERED", fromCopy: false, totalAtSource: 3, read: 3, duplicates: 0, discarded: [], candidates: 3 },
        ],
        page: 0,
        size: 500,
        totalCandidates: 3,
        candidates: Object.entries(precos).map(([registro, preco]) => candidato(registro, preco)),
      },
    }),
  )
  await page.route(/\/public-prices\/triage$/, async (rota) => {
    pedidos.triagem.push((rota.request().postDataJSON() as { recordIds: string[] }).recordIds)
    await rota.fulfill({ json: triagem() })
  })
  await page.route(/\/public-prices\/import$/, async (rota) => {
    const corpo = rota.request().postDataJSON() as { candidates: { recordId: string }[] }
    pedidos.importacao.push(corpo)
    const importadas = corpo.candidates.map(({ recordId }) => ({
      ...coleta("Toner para impressora", PAINEL, precos[recordId] ?? 0),
      id: `importada-${recordId}`,
      unit: "UNIDADE",
      supplier: null,
      supplierDocument: null,
      proposalValidUntil: null,
      origin: {
        base: "COMPRAS_GOV_PRICE_SEARCH",
        recordId,
        purchaseId: `compra-${recordId}`,
        catalogKind: "MATERIAL",
        catalogCode: "484848",
        buyerName: `PREFEITURA ${recordId}`,
        buyerUf: "ES",
        resultDate: "2026-11-10",
        sourceUnit: "UNIDADE",
        publicLink: "https://pncp.gov.br/app/editais/00000000000191/2026/1",
        checkStatus: "CONFIRMED",
        verified: true,
        priceMatchesOrigin: true,
      },
    }))
    serie.push(...importadas)
    await rota.fulfill({ json: { imported: importadas, refused: [] } })
  })
  return pedidos
}

test.describe("busca assistida de preços", () => {
  test("monta a cesta do item sem digitar preço, com o código sugerido e as marcas da IA", async ({ page }) => {
    await comSessao(page)
    await comProcessoEDocumento(page)
    const serie = await comColetas(page, [])
    await comCotacao(page)
    const pedidos = await comBuscaAssistida(page, serie, () => ({
      state: "DONE",
      verdicts: [
        { recordId: "1", verdict: "COMPATIBLE", reason: "SAME_OBJECT" },
        { recordId: "2", verdict: "INCOMPATIBLE", reason: "KIT_OR_BUNDLE", note: "É um kit." },
      ],
    }))

    await abrir(page, "Preços Coletados")
    await page.getByRole("button", { name: "Buscar Preços" }).click()

    // O código que tem preço na base vem primeiro, com o uso.
    const sugestoes = page.getByRole("list", { name: "Sugestões de Código" })
    await expect(sugestoes.getByRole("listitem").first()).toContainText("130 preços em 12 meses")
    await sugestoes.getByRole("button", { name: "Usar o Código 484848" }).click()
    await page.getByRole("button", { name: "Buscar", exact: true }).click()

    const encontrados = page.getByRole("list", { name: "Preços Encontrados" })
    await expect(encontrados.getByRole("listitem")).toHaveCount(3)
    await expect(encontrados.getByText("IA: compatível")).toBeVisible()
    await expect(encontrados.getByText("IA: incompatível, kit ou conjunto")).toBeVisible()
    expect(pedidos.triagem).toEqual([["1", "2", "3"]])

    // A marca não impede: os três entram, e nenhum preço foi digitado.
    await page.getByRole("checkbox", { name: "Marcar todos os preços à vista" }).check()
    await page.getByRole("button", { name: "Importar 3 Preços" }).click()

    await expect(page.getByRole("status").filter({ hasText: "3 preços importados." }).first()).toBeVisible()
    await expect(page.getByText("3 preço(s) obtido(s) em 1 item(ns).")).toBeVisible()
    await expect(page.getByText("Compras.gov.br · PREFEITURA 1 (ES) · resultado em 10/11/2026")).toBeVisible()
    await expect(encontrados.getByText("Já está na pesquisa")).toHaveCount(3)
    expect(pedidos.importacao).toHaveLength(1)
  })

  test("com o limite de IA esgotado, a busca segue sem as marcas e a importação funciona", async ({ page }) => {
    await comSessao(page)
    await comProcessoEDocumento(page)
    const serie = await comColetas(page, [])
    await comCotacao(page)
    await comBuscaAssistida(page, serie, () => ({
      state: "BUDGET_EXHAUSTED",
      message: "O limite mensal de IA da entidade acabou. A busca segue sem as marcas.",
      verdicts: [],
    }))

    await abrir(page, "Preços Coletados")
    await page.getByRole("button", { name: "Buscar Preços" }).click()
    await page.getByRole("button", { name: "Usar o Código 484848" }).click()
    await page.getByRole("button", { name: "Buscar", exact: true }).click()

    const encontrados = page.getByRole("list", { name: "Preços Encontrados" })
    await expect(encontrados.getByRole("listitem")).toHaveCount(3)
    await expect(
      page.getByText("O limite mensal de IA da entidade acabou. A busca segue sem as marcas."),
    ).toBeVisible()
    await expect(encontrados.getByText(/^IA:/)).toHaveCount(0)

    await encontrados.getByRole("checkbox").first().check()
    await page.getByRole("button", { name: "Importar 1 Preço" }).click()

    await expect(page.getByText("1 preço(s) obtido(s) em 1 item(ns).")).toBeVisible()
  })
})
