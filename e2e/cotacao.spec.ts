import AxeBuilder from "@axe-core/playwright"
import { expect, test } from "@playwright/test"

import { CONFERENCIA_NEUTRA, comProcessoEDocumento, comSessao, processo, rota } from "./api"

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
async function comEstimativaQueGrava(page: import("@playwright/test").Page, inicial: Record<string, unknown> = {}) {
  let estimativa = inicial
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
  await expect(page.getByText("Progresso da Cotação")).toBeVisible()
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

  test("as buscas ficam recolhidas, a retirada leva o motivo e o valor preliminar é dito, no celular (§199)", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 })
    await comSessao(page)
    await comProcessoEDocumento(page)
    const precos = [coleta("Papel A4", PAINEL, 20), coleta("Papel A4", "Base nacional de notas fiscais eletrônicas", 30)]
    const serie = await comColetas(page, precos)
    await comCotacao(page)
    await comPrecoDeReferencia(page, () => ({ ...referenciaDoPapel(precos, true), preliminary: true }))
    await page.route(`${API}/procurement-processes/*/price-research/searches`, (rota) =>
      rota.fulfill({
        json: {
          searches: [
            {
              itemId: ITEM_PESQUISADO,
              item: "Papel A4",
              source: "COMPRAS_GOV_PRICE_SEARCH",
              sourceLabel: "Compras.gov.br",
              catalogKind: "MATERIAL",
              query: "461819",
              uf: "ES",
              sphere: "MUNICIPAL",
              scope: null,
              from: "2025-12-24",
              to: "2026-12-24",
              state: "ANSWERED",
              found: 0,
              searchedBy: "Ana Souza",
              searchedAt: "2026-12-24T15:00:00Z",
            },
          ],
        },
      }),
    )
    const retiradas: unknown[] = []
    await page.route(`${API}/procurement-processes/*/price-quotes/*/removal`, async (rota) => {
      retiradas.push(rota.request().postDataJSON())
      serie.splice(0, 1)
      await rota.fulfill({ status: 204 })
    })

    await abrir(page, "Preços Coletados")
    const verBuscas = page.getByRole("button", { name: "Ver Buscas" })
    await expect(verBuscas).toHaveAttribute("aria-expanded", "false")
    await verBuscas.click()
    await expect(page.getByRole("list", { name: "Buscas realizadas" })).toContainText("Ana Souza")

    // O menu do preço cabe no quadro e na tela do celular.
    await page.getByRole("button", { name: /^Opções/ }).first().click()
    const retirar = page.getByRole("menuitem", { name: /^Retirar/ })
    const bordaDireita = (el: Element) => el.getBoundingClientRect().right
    const daLinha = await page.getByRole("listitem").filter({ has: retirar }).first().evaluate(bordaDireita)
    expect(await retirar.evaluate(bordaDireita)).toBeLessThanOrEqual(daLinha)
    await retirar.click()
    await page.getByRole("button", { name: "Preço repetido." }).click()
    const { violations } = await new AxeBuilder({ page }).analyze()
    expect(
      violations
        .filter((v) => ["serious", "critical"].includes(v.impact ?? ""))
        .flatMap((v) => v.nodes.filter((no) => !/text-on-dark-\d+/.test(no.html)).map((no) => `${v.id}: ${no.html}`)),
    ).toEqual([])
    await page.getByRole("button", { name: "Confirmar" }).click()
    await expect.poll(() => retiradas).toEqual([{ reason: "Preço repetido." }])
    await expect(page.getByText("R$ 20,00")).toHaveCount(0)

    await abrir(page, "Metodologia e Preço de Referência")
    await expect(page.getByText("Valor preliminar: falta concluir a Cotação com estes preços.")).toBeVisible()
    // A tela não rola para o lado no celular.
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  })

  for (const largura of [375, 320]) {
    test(`o motivo da troca da forma de cálculo cabe no quadro, em ${largura} px (§199)`, async ({ page }) => {
      await page.setViewportSize({ width: largura, height: 812 })
      await comSessao(page)
      await comProcessoEDocumento(page)
      const precos = [coleta("Papel A4", PAINEL, 20), coleta("Papel A4", PAINEL, 30), coleta("Papel A4", PAINEL, 40)]
      await comColetas(page, precos)
      await comCotacao(page)
      await comPrecoDeReferencia(page, () => referenciaDoPapel(precos, true))
      const gravadas = await comEstimativaQueGrava(page, { priceEstimationMethod: "MEDIAN" })

      await abrir(page, "Metodologia e Preço de Referência")
      const forma = page.getByRole("button", { name: "Forma de Cálculo", exact: true })
      await forma.click()
      await page.getByRole("option", { name: "Média dos preços obtidos" }).click()

      // A largura da página não denuncia o que passa do quadro: cada peça é medida contra a borda dele.
      const quadro = page.getByRole("group", { name: "Trocar a Forma de Cálculo" })
      const lados = (el: Element) => {
        const { left, right } = el.getBoundingClientRect()
        return { left, right }
      }
      const borda = await quadro.evaluate(lados)
      expect(borda.left).toBeGreaterThanOrEqual(0)
      expect(borda.right).toBeLessThanOrEqual(largura)
      const pecas = [quadro.getByRole("textbox"), ...(await quadro.getByRole("button").all())]
      expect(pecas).toHaveLength(6)
      for (const peca of pecas) {
        const { left, right } = await peca.evaluate(lados)
        expect(left).toBeGreaterThanOrEqual(borda.left)
        expect(right).toBeLessThanOrEqual(borda.right)
        // O texto que quebra de linha não vaza do botão.
        expect(await peca.evaluate((el) => el.scrollHeight <= el.clientHeight + 1)).toBe(true)
      }

      await quadro.getByRole("button", { name: "Há preço muito acima ou abaixo dos outros." }).click()
      await quadro.getByRole("button", { name: "Trocar a Forma de Cálculo" }).click()
      await expect(quadro).toHaveCount(0)
      await expect(forma).toBeFocused()
      expect(gravadas).toEqual([
        { method: "MEAN", source: null, reason: "Há preço muito acima ou abaixo dos outros." },
      ])
    })
  }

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
    await expect(page.getByText("R$ 90,00", { exact: true })).toBeVisible()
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

test.describe("conferência da pesquisa de preços (§172)", () => {
  const ABAIXO_DO_MINIMO = {
    rule: "BELOW_MINIMUM",
    level: "JUSTIFY",
    element: "VI",
    legalBasis: "IN 65/2021, art. 6º, § 5º",
    itemId: ITEM_PESQUISADO,
    item: "Papel A4",
    message: "2 preços considerados; a norma pede ao menos 3. Busque mais preços ou justifique.",
    open: true,
    justification: null,
  }

  /** A conferência guarda a justificativa e a resposta da União: a leitura seguinte as devolve. */
  async function comConferenciaQueGrava(page: import("@playwright/test").Page) {
    const gravadas: unknown[] = []
    let justificativa: string | null = null
    let recursoDaUniao: boolean | null = null
    const conferencia = () => ({
      ...CONFERENCIA_NEUTRA,
      unionVoluntaryTransfer: recursoDaUniao,
      approvalLine: true,
      canFinalize: justificativa !== null,
      elements: CONFERENCIA_NEUTRA.elements.map((elemento) => ({
        ...elemento,
        pending: elemento.number === "VI" && justificativa === null,
      })),
      findings: [
        {
          ...ABAIXO_DO_MINIMO,
          open: justificativa === null,
          justification:
            justificativa === null
              ? null
              : { text: justificativa, author: "Maria Costa Andrade", at: "2026-12-22T15:00:00Z" },
        },
      ],
    })
    await page.route(`${API}/procurement-processes/*/price-research/compliance`, (rota) =>
      rota.fulfill({ json: conferencia() }),
    )
    await page.route(`${API}/procurement-processes/*/price-research/justifications`, async (rota) => {
      const corpo = rota.request().postDataJSON() as { text: string }
      gravadas.push(corpo)
      justificativa = corpo.text === "" ? null : corpo.text
      await rota.fulfill({ json: conferencia() })
    })
    await page.route(`${API}/procurement-processes/*/price-research/union-transfer`, async (rota) => {
      const corpo = rota.request().postDataJSON() as { unionVoluntaryTransfer: boolean | null }
      gravadas.push(corpo)
      recursoDaUniao = corpo.unionVoluntaryTransfer
      await rota.fulfill({ json: conferencia() })
    })
    return gravadas
  }

  /** A Cotação com as quatro seções já escritas: o que falta para gerar é só a pesquisa. */
  async function comCotacaoEscrita(page: import("@playwright/test").Page) {
    await page.route(`${API}/procurement-processes/*/documents/*`, (rota) =>
      rota.fulfill({
        json: {
          id: "5c4d3e2f-1111-4222-8333-444455556666",
          processId: processo.id,
          documentType: "COTACAO",
          currentVersion: 0,
          finalized: false,
          progress: 100,
          canGenerate: true,
          sections: [
            "Fornecedores e Fontes Consultadas",
            "Preços Coletados",
            "Análise Crítica dos Preços Obtidos",
            "Metodologia e Preço de Referência",
          ].map((titulo, i) => ({
            sectionCode: String(i + 2),
            position: i + 1,
            title: titulo,
            legalBasis: "Art. 23, Lei 14.133/21",
            hint: "Demonstre o que a seção pede.",
            required: true,
            content: "Texto da seção.",
            dispensationJustification: null,
            resolved: true,
          })),
          pendingRequiredSections: [],
          silentGaps: [],
          body: [],
        },
      }),
    )
  }

  test("a justificativa é gravada na seção, e a etapa final só libera com a pesquisa conferida", async ({ page }) => {
    await comSessao(page)
    await comProcessoEDocumento(page)
    const precos = [coleta("Papel A4", PAINEL, 24), coleta("Papel A4", "Base nacional de notas fiscais eletrônicas", 25)]
    await comColetas(page, precos)
    await comCotacaoEscrita(page)
    await comPrecoDeReferencia(page, () => ({
      method: "MEAN",
      items: [
        {
          itemId: ITEM_PESQUISADO,
          description: "Papel A4",
          unit: "RESMA",
          quantity: 500,
          quotes: 2,
          considered: 2,
          series: {
            count: 2,
            lowest: 24,
            highest: 25,
            mean: 24.5,
            median: 24.5,
            variationPercent: 4.2,
            coefficientOfVariation: 2.9,
            shortSeries: true,
            deviatingQuoteIds: [],
          },
          unitPrice: 24.5,
          subtotal: 12250,
        },
      ],
      total: 12250,
      complete: true,
    }))
    const gravadas = await comConferenciaQueGrava(page)

    // Etapa final: os oito elementos, a pendência dita e o botão travado.
    await page.goto(rota(`/processos/documento?id=${processo.id}&tipo=cotacao&etapa=revisao`))
    const quadro = page.getByRole("region", { name: "Conferência da Pesquisa de Preços" })
    await expect(quadro.getByText("Pendente")).toHaveCount(1)
    await expect(quadro.getByText(/Papel A4: 2 preços considerados; a norma pede ao menos 3/)).toBeVisible()
    await expect(page.getByRole("button", { name: "Finalizar e Gerar Cotação" })).toBeDisabled()

    // Seção 4: a análise mostra o coeficiente de variação e pede a justificativa, gravada na hora.
    await abrir(page, "Análise Crítica")
    await expect(page.getByRole("columnheader", { name: "Coef. de Variação" })).toBeVisible()
    await expect(page.getByText("2,9%")).toBeVisible()

    // Os atalhos do aviso (§199): ao quadro do pedido, na seção 2, e à busca com o item, na seção 3.
    await page.getByRole("button", { name: "Pedir a Fornecedores" }).click()
    await expect(page.getByRole("region", { name: "Pesquisa Direta com Fornecedores" })).toBeFocused()
    await abrir(page, "Análise Crítica")
    await page.getByRole("button", { name: "Buscar em Todo o País" }).click()
    const busca = page.getByRole("region", { name: "Buscar Preços em Base Pública" })
    await expect(busca).toBeFocused()
    await expect(busca).toBeInViewport()
    await busca.getByRole("button", { name: /^Mais Opções da Busca/ }).click()
    await expect(busca.getByRole("button", { name: "UF do Órgão Comprador" })).toHaveText(/Todo o país/)
    await abrir(page, "Análise Crítica")

    await page.getByRole("textbox", { name: "Justificativa" }).fill("Só dois fornecedores atendem a região.")
    await page.getByRole("button", { name: "Salvar Justificativa" }).click()
    await expect(page.getByText(/Justificado por Maria Costa Andrade em/)).toBeVisible()

    // Seção 5: a norma do processo e a pergunta do recurso da União.
    await page.getByRole("button", { name: /Metodologia e Preço de Referência/ }).first().click()
    await expect(page.getByText("Norma da pesquisa:")).toContainText("IN SEGES/ME nº 65/2021")
    await page.getByRole("button", { name: "Não", exact: true }).click()
    await expect(page.getByText("Respondido: não.")).toBeVisible()
    expect(gravadas).toEqual([
      { rule: "BELOW_MINIMUM", itemId: ITEM_PESQUISADO, text: "Só dois fornecedores atendem a região." },
      { unionVoluntaryTransfer: false },
    ])

    // De volta à etapa final: tudo conferido, a linha "De acordo" avisada e o botão liberado.
    await page.goto(rota(`/processos/documento?id=${processo.id}&tipo=cotacao&etapa=revisao`))
    await expect(quadro.getByText("Conferido")).toHaveCount(7)
    await expect(quadro.getByText(/Item abaixo do mínimo pede aprovação da autoridade: a Análise Crítica sai com a linha "De acordo" para assinar\./)).toBeVisible()
    await expect(page.getByRole("button", { name: "Finalizar e Gerar Cotação" })).toBeEnabled()
  })
})

test.describe("atualização dos preços pelo índice e anexo dos comprovantes (§173)", () => {
  const IMPORTADO = {
    ...coleta("Papel A4", PAINEL, 24),
    supplier: null,
    supplierDocument: null,
    proposalValidUntil: null,
    origin: {
      base: "COMPRAS_GOV_PRICE_SEARCH",
      recordId: "9869147",
      purchaseId: "93020805900262025",
      buyerName: "CAMARA MUNICIPAL DE POA - SP",
      buyerUf: "SP",
      buyerCity: "POÁ",
      purchaseDate: "2026-03-10",
      resultDate: "2026-03-12",
      sourceUnit: "RESMA",
      publicLink: "https://pncp.gov.br/app/editais/49910813000108/2026/10",
      checkStatus: "CONFIRMED",
      verified: true,
      priceMatchesOrigin: true,
    },
  }
  /** O que o servidor devolve com cada índice: o fator, o valor atualizado e o total mudam juntos. */
  const POR_INDICE: Record<string, { rotulo: string; fator: number; atualizado: number | null; total: number }> = {
    IPCA_E: { rotulo: "IPCA-E", fator: 1.024812, atualizado: 24.6, total: 12300 },
    INPC: { rotulo: "INPC", fator: 1.031, atualizado: 24.74, total: 12370 },
    NONE: { rotulo: "sem atualização", fator: 1, atualizado: null, total: 12000 },
  }
  const ANEXO = {
    sectionCode: "ANEXO_COMPROVANTES",
    title: "Anexo: Comprovantes dos Preços",
    text:
      "Relação dos preços da pesquisa e do comprovante de cada um.\nItem: Papel A4\n1. Painel de Preços: R$ 24,00"
      + " por unidade, resultado de 12/03/2026.\nComprovante: registro na fonte pública, sem cópia guardada.",
    dispensed: false,
    headingNumber: "",
  }

  test("o índice do processo atualiza o preço importado, a dispensa pede justificativa e a revisão mostra o anexo", async ({
    page,
  }) => {
    await comSessao(page)
    await comProcessoEDocumento(page)
    let indice = "IPCA_E"
    let justificativa: string | null = null
    const trocas: unknown[] = []
    const referencia = () => {
      const doIndice = POR_INDICE[indice]!
      const valor = doIndice.atualizado ?? 24
      return {
        method: "MEAN",
        items: [
          {
            itemId: ITEM_PESQUISADO,
            description: "Papel A4",
            unit: "RESMA",
            quantity: 500,
            quotes: 1,
            considered: 1,
            series: {
              count: 1,
              lowest: valor,
              highest: valor,
              mean: valor,
              median: valor,
              variationPercent: 0,
              shortSeries: true,
              deviatingQuoteIds: [],
            },
            unitPrice: valor,
            subtotal: doIndice.total,
          },
        ],
        total: doIndice.total,
        complete: true,
        updateIndex: indice,
        updateIndexLabel: doIndice.rotulo,
        updateEligible: 1,
        updateUnavailable: 0,
      }
    }
    const conferencia = () => ({
      ...CONFERENCIA_NEUTRA,
      canFinalize: indice !== "NONE" || justificativa !== null,
      findings:
        indice === "NONE"
          ? [
              {
                rule: "PRICE_UPDATE_OFF",
                level: "JUSTIFY",
                element: "VI",
                legalBasis: "Lei 14.133/2021, art. 23, § 1º, I e II; IN 65/2021, art. 5º, I e II",
                itemId: null,
                item: null,
                message:
                  "1 preço de base pública de mês anterior ao da pesquisa, sem atualização pelo índice: justifique, ou"
                  + " escolha o índice de atualização.",
                open: justificativa === null,
                justification:
                  justificativa === null
                    ? null
                    : { text: justificativa, author: "Maria Costa Andrade", at: "2026-12-22T15:00:00Z" },
              },
            ]
          : [],
    })
    await page.route(`${API}/procurement-processes/*/price-quotes`, (rota) => {
      const doIndice = POR_INDICE[indice]!
      return rota.fulfill({
        json: [
          {
            ...IMPORTADO,
            ...(doIndice.atualizado === null
              ? {}
              : {
                  update: {
                    index: indice,
                    indexLabel: doIndice.rotulo,
                    baseMonth: "2026-03",
                    targetMonth: "2026-08",
                    baseIndex: 7400.12,
                    targetIndex: 7583.73,
                    factor: doIndice.fator,
                    updatedPrice: doIndice.atualizado,
                  },
                }),
          },
        ],
      })
    })
    await comPrecoDeReferencia(page, referencia)
    await page.route(`${API}/procurement-processes/*/price-research/compliance`, (rota) =>
      rota.fulfill({ json: conferencia() }),
    )
    await page.route(`${API}/procurement-processes/*/price-research/justifications`, async (rota) => {
      const corpo = rota.request().postDataJSON() as { text: string }
      justificativa = corpo.text === "" ? null : corpo.text
      await rota.fulfill({ json: conferencia() })
    })
    await page.route(`${API}/procurement-processes/*/price-estimation/update-index`, async (rota) => {
      const corpo = rota.request().postDataJSON() as { index: string | null }
      trocas.push(corpo)
      indice = corpo.index ?? "IPCA_E"
      await rota.fulfill({ json: referencia() })
    })
    await page.route(`${API}/procurement-processes/*/documents/*`, (rota) =>
      rota.fulfill({
        json: {
          id: "5c4d3e2f-1111-4222-8333-444455556666",
          processId: processo.id,
          documentType: "COTACAO",
          currentVersion: 0,
          finalized: false,
          progress: 100,
          canGenerate: true,
          sections: [
            "Fornecedores e Fontes Consultadas",
            "Preços Coletados",
            "Análise Crítica dos Preços Obtidos",
            "Metodologia e Preço de Referência",
          ].map((titulo, i) => ({
            sectionCode: String(i + 2),
            position: i + 1,
            title: titulo,
            legalBasis: "Art. 23, Lei 14.133/21",
            hint: "Demonstre o que a seção pede.",
            required: true,
            content: "Texto da seção.",
            dispensationJustification: null,
            resolved: true,
            // O índice trocado mudou os preços das seções 3 a 5, escritas antes.
            pricesOutdated: trocas.length > 0 && i > 0,
          })),
          pendingRequiredSections: [],
          silentGaps: [],
          body: [
            { sectionCode: "2", title: "Fornecedores e Fontes Consultadas", text: "Texto da seção.", dispensed: false },
            {
              sectionCode: "ANEXO_JUSTIFICATIVAS",
              title: "Anexo: Justificativas da Pesquisa",
              text: "Atualização pelo índice: Preço de ata vigente, sem reajuste previsto.",
              dispensed: false,
              headingNumber: "",
            },
            ANEXO,
          ],
        },
      }),
    )

    // Seção 3: o preço importado mostra o valor atualizado, com o índice e os meses.
    await abrir(page, "Preços Coletados")
    await expect(
      page.getByText("Atualizado pelo IPCA-E de 03/2026 a 08/2026: R$ 24,60 (fator 1,024812)"),
    ).toBeVisible()

    // Seção 5: o índice que vale, e a troca refaz o total na hora.
    await page.getByRole("button", { name: /Metodologia e Preço de Referência/ }).first().click()
    const campo = page.getByRole("button", { name: "Índice de atualização dos preços" })
    await expect(campo).toContainText("IPCA-E (padrão)")
    await expect(page.getByText("1 preço de base pública é de mês anterior ao da pesquisa.")).toBeVisible()
    await expect(page.getByText("R$ 12.300,00").first()).toBeVisible()
    // O campo do índice e a frase dele, sem violação grave. Os tokens sobre o fundo navy da navegação ficam
    // de fora, como em acessibilidade.spec.ts.
    const { violations } = await new AxeBuilder({ page }).analyze()
    expect(
      violations
        .filter((v) => ["serious", "critical"].includes(v.impact ?? ""))
        .flatMap((v) => v.nodes.filter((no) => !/text-on-dark-\d+/.test(no.html)).map((no) => `${v.id}: ${no.html}`)),
    ).toEqual([])

    await campo.click()
    await page.getByRole("option", { name: "INPC" }).click()
    await expect(campo).toContainText("INPC")
    await expect(page.getByText("R$ 12.370,00").first()).toBeVisible()

    // Dispensar a atualização pede a justificativa, gravada na hora: nada espera outra pessoa.
    await campo.click()
    await page.getByRole("option", { name: "Sem atualização" }).click()
    await expect(page.getByText(/sem atualização pelo índice: justifique/)).toBeVisible()
    await expect(page.getByText("R$ 12.000,00").first()).toBeVisible()
    await page.getByRole("textbox", { name: "Justificativa" }).fill("Preço de ata vigente, sem reajuste previsto.")
    await page.getByRole("button", { name: "Salvar Justificativa" }).click()
    await expect(page.getByText(/Justificado por Maria Costa Andrade em/)).toBeVisible()
    expect(trocas).toEqual([{ index: "INPC" }, { index: "NONE" }])

    // Etapa final: a prévia traz o anexo dos comprovantes depois das seções, sem número antes do título.
    await page.goto(rota(`/processos/documento?id=${processo.id}&tipo=cotacao&etapa=revisao`))
    await expect(page.getByText("Anexo: Comprovantes dos Preços")).toBeVisible()
    await expect(page.getByText(/Comprovante: registro na fonte pública, sem cópia guardada\./)).toBeVisible()
    await expect(page.getByText("Anexo: Justificativas da Pesquisa")).toBeVisible()
    await expect(page.getByText(/ANEXO_(COMPROVANTES|JUSTIFICATIVAS)/)).toHaveCount(0)
    await expect(page.getByRole("button", { name: "Finalizar e Gerar Cotação" })).toBeEnabled()

    // As seções escritas antes da troca do índice avisam e levam a cada uma; nada trava (§199).
    const antigas = page.getByRole("region", { name: "Seções com preços antigos" })
    await expect(antigas).toContainText("A pesquisa de preços mudou desde que estas seções foram escritas.")
    await expect(antigas.getByRole("button")).toHaveCount(3)
    await antigas.getByRole("button", { name: "Ir para a Seção Análise Crítica dos Preços Obtidos" }).click()
    await expect(page.getByRole("heading", { name: "Análise Crítica dos Preços Obtidos", level: 2 })).toBeVisible()
    await expect(page.getByText(/A pesquisa de preços mudou\./)).toBeVisible()
  })
})

test.describe("pesquisa direta com fornecedores", () => {
  /**
   * O servidor de mentira guarda os pedidos e muda a situação como o de verdade (ADR-159 do back-end). A
   * jornada registra três fornecedores: um responde, um não responde e um declina.
   */
  async function comPedidos(page: import("@playwright/test").Page) {
    const pedidos: Record<string, unknown>[] = []
    const chamadas: string[] = []
    const base = /\/price-research\/supplier-requests(\/([^/]+))?(\/([^/?]+))?(\?.*)?$/
    await page.route(base, async (rota) => {
      const pedido = rota.request()
      const [, , id, , acao] = base.exec(pedido.url())!
      const metodo = pedido.method()
      if (metodo !== "GET") chamadas.push(`${metodo} ${acao ?? "pedido"}`)
      const alvo = pedidos.find((p) => p.id === id)
      if (metodo === "GET" && !id) return rota.fulfill({ json: pedidos })
      if (acao === "letter") {
        return rota.fulfill({
          body: "%PDF-1.4 oficio",
          headers: {
            "Content-Disposition": 'attachment; filename="PEDIDO-DE-COTACAO-1.pdf"',
            // Outra origem, como em produção: sem expor o cabeçalho a página não lê o nome.
            "Access-Control-Expose-Headers": "Content-Disposition",
          },
          contentType: "application/pdf",
        })
      }
      if (metodo === "POST" && !id) {
        const corpo = pedido.postDataJSON() as Record<string, unknown>
        pedidos.push({
          ...corpo,
          id: `pedido-${pedidos.length + 1}`,
          number: pedidos.length + 1,
          status: "NOT_SENT",
          choiceText: "Atua no ramo do objeto.",
          items: [{ itemId: ITEM_PESQUISADO, description: "Papel A4", unit: "RESMA", quantity: 500 }],
          signerName: "Maria Costa Andrade",
          issuedOn: hoje(),
          quoteIds: [],
          files: [],
        })
        return rota.fulfill({ status: 201, json: pedidos.at(-1) })
      }
      const corpo = acao === "response" ? {} : (pedido.postDataJSON() as Record<string, unknown>)
      if (acao === "sending") {
        Object.assign(alvo!, {
          status: "WAITING",
          sending: { sentOn: corpo.sentOn, channel: corpo.channel, channelLabel: "e-mail do órgão" },
        })
      } else if (acao === "no-response") {
        Object.assign(alvo!, { status: corpo.kind, outcome: { kind: corpo.kind, on: corpo.on } })
      } else if (acao === "response") {
        Object.assign(alvo!, { status: "ANSWERED", outcome: { kind: "ANSWERED", on: hoje() }, quoteIds: ["c1"] })
      }
      return rota.fulfill({ json: alvo })
    })
    return chamadas
  }

  const hoje = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date())
  const hojeBR = () => hoje().split("-").reverse().join("/")

  test("três pedidos de ponta a ponta: um responde, um não responde e um declina", async ({ page }) => {
    await comSessao(page)
    await comProcessoEDocumento(page)
    await comCotacao(page)
    await comColetas(page, [])
    await page.route(`${API}/procurement-processes/*/demand-consolidation`, (rota) =>
      rota.fulfill({
        json: {
          items: [
            { id: ITEM_PESQUISADO, description: "Papel A4", unit: "RESMA", total: 500, summable: true, byDepartment: [] },
          ],
          incongruences: [],
        },
      }),
    )
    const chamadas = await comPedidos(page)
    await abrir(page, "Fornecedores e Fontes Consultadas")

    const quadro = page.getByRole("region", { name: "Pesquisa Direta com Fornecedores" })
    for (const [i, fornecedor] of ["Alfa Papéis", "Beta Papéis", "Gama Papéis"].entries()) {
      await quadro.getByRole("button", { name: "Novo Pedido" }).click()
      await quadro.getByRole("textbox", { name: "Fornecedor", exact: true }).fill(fornecedor)
      await quadro.getByText("Atua no ramo do objeto").first().click()
      if (i === 0) {
        await quadro.getByRole("textbox", { name: "Por Onde Responder" }).fill("compras@orgao.test")
        await quadro.getByRole("textbox", { name: "Local de Entrega ou Execução" }).fill("Almoxarifado")
        await quadro.getByRole("textbox", { name: "Prazo de Entrega ou Execução" }).fill("10 dias")
        await quadro.getByRole("textbox", { name: "Pagamento" }).fill("30 dias")
      }
      // Do segundo em diante as condições já vêm do anterior.
      await quadro.getByRole("button", { name: "Gerar Ofício" }).click()
      const acoes = quadro.getByRole("group", { name: `Ações do pedido nº ${i + 1}` })
      await acoes.getByRole("button", { name: "Registrar Envio" }).click()
      await quadro.getByRole("button", { name: "Registrar Envio" }).click()
      await expect(acoes.getByRole("button", { name: "Registrar Resposta" })).toBeVisible()
    }

    // O ofício sai em arquivo.
    const baixado = page.waitForEvent("download")
    await quadro.getByRole("group", { name: "Ações do pedido nº 1" }).getByRole("button", { name: "Ofício PDF" }).click()
    expect((await baixado).suggestedFilename()).toBe("PEDIDO-DE-COTACAO-1.pdf")

    // O primeiro responde: preço, data, quem assina e o arquivo.
    await quadro.getByRole("group", { name: "Ações do pedido nº 1" }).getByRole("button", { name: "Registrar Resposta" }).click()
    await quadro.getByRole("textbox", { name: "Preço de Papel A4" }).fill("25,90")
    await quadro.getByRole("textbox", { name: "Data da Proposta" }).fill(hojeBR())
    await quadro.getByRole("textbox", { name: "Quem Assina" }).fill("Fulano de Teste")
    await quadro.getByRole("textbox", { name: "CNPJ ou CPF da Proposta" }).fill("11.222.333/0001-81")
    await quadro
      .getByLabel("Arquivo da Proposta")
      .and(page.locator("input[type=file]"))
      .setInputFiles({ name: "proposta.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4") })
    // O botão acaba de habilitar: o contraste se mede na cor final, e não no meio da transição.
    const registrar = quadro.getByRole("button", { name: "Registrar Proposta" })
    await expect(registrar).toBeEnabled()
    await registrar.evaluate((el) => Promise.all(el.getAnimations().map((animacao) => animacao.finished)))
    const { violations } = await new AxeBuilder({ page }).analyze()
    expect(
      violations
        .filter((v) => ["serious", "critical"].includes(v.impact ?? ""))
        .flatMap((v) => v.nodes.filter((no) => !/text-on-dark-\d+/.test(no.html)).map((no) => `${v.id}: ${no.html}`)),
    ).toEqual([])
    await registrar.click()
    await expect(quadro.getByText("Respondeu", { exact: true })).toBeVisible()

    // O segundo não responde e o terceiro declina, com o prazo ainda correndo: nada espera o fornecedor.
    for (const [numero, desfecho] of [[2, null], [3, "Declinou de cotar"]] as const) {
      await quadro.getByRole("group", { name: `Ações do pedido nº ${numero}` }).getByRole("button", { name: "Não Respondeu" }).click()
      if (desfecho) {
        await quadro.getByRole("button", { name: /O Que Houve/ }).click()
        await page.getByRole("option", { name: desfecho }).click()
      }
      await quadro.getByRole("button", { name: "Registrar", exact: true }).click()
      await expect(quadro.getByRole("group", { name: `Ações do pedido nº ${numero}` })).toBeVisible()
    }
    await expect(quadro.getByText("Declinou", { exact: true })).toBeVisible()
    await expect(quadro.getByText("Aguardando Resposta")).toHaveCount(0)
    expect(chamadas).toEqual([
      ...Array.from({ length: 3 }, () => ["POST pedido", "PUT sending"]).flat(),
      "POST response",
      "PUT no-response",
      "PUT no-response",
    ])
  })
})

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
    await page.getByRole("button", { name: /^Mais Opções da Busca/ }).click()
    await page.getByRole("button", { name: "Pelo Código do Catálogo" }).click()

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
    await page.getByRole("button", { name: /^Mais Opções da Busca/ }).click()
    await page.getByRole("button", { name: "Pelo Código do Catálogo" }).click()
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

/**
 * A busca por texto nas compras do PNCP (§171): o índice, a conferência no PNCP e o município de referência
 * são do servidor da API; aqui se cobra o caminho da tela.
 */
async function comBuscaPorTexto(page: import("@playwright/test").Page, serie: unknown[]) {
  const pedidos = { buscas: [] as string[], importacao: [] as unknown[], trocas: [] as number[] }
  let referencia: { code: number; name: string; uf: string } | null = null
  await page.route(`${API}/price-search/reference-city`, async (rota) => {
    if (rota.request().method() === "PUT") {
      const { cityCode } = rota.request().postDataJSON() as { cityCode: number }
      pedidos.trocas.push(cityCode)
      referencia = { code: cityCode, name: "Vitória", uf: "ES" }
    }
    await rota.fulfill({ json: referencia ? { city: referencia } : {} })
  })
  await page.route(/\/price-search\/municipalities\?/, (rota) =>
    rota.fulfill({
      json: {
        items: [
          { code: 3205309, name: "Vitória", uf: "ES" },
          { code: 2933307, name: "Vitória da Conquista", uf: "BA" },
        ],
      },
    }),
  )
  const registro = (numero: number) => `27142058000126-1-000321/2026#${numero}#1`
  const similar = (numero: number, cidade: string, uf: string) => ({
    recordId: registro(numero),
    controlNumber: "27142058000126-1-000321/2026",
    itemNumber: numero,
    publicLink: "https://pncp.gov.br/app/editais/27142058000126/2026/321",
    description: "TONER PARA IMPRESSORA LASER, PRETO",
    sourceUnit: "UNIDADE",
    sourcePrice: 300 + numero,
    unitPrice: 300 + numero,
    purchaseDate: "2026-10-02",
    resultDate: "2026-11-10",
    buyerName: `MUNICIPIO ${numero}`,
    buyerUf: uf,
    buyerCity: cidade,
    catalogKind: "MATERIAL",
    ...(referencia ? { proximity: cidade === "Vitória" ? "CITY" : uf === "ES" ? "STATE" : "COUNTRY" } : {}),
    matchedTerms: 2,
    marks: [],
    blockers: [],
    importable: true,
    alreadyImported: serie.some((c) => (c as { id: string }).id === `importada-${numero}`),
  })
  await page.route(/\/items\/[^/]+\/similar-purchases\?/, async (rota) => {
    pedidos.buscas.push(new URL(rota.request().url()).searchParams.get("query") ?? "")
    await rota.fulfill({
      json: {
        item: { id: ITEM_PESQUISADO, description: "Toner para impressora", unit: "UNIDADE" },
        query: "Toner para impressora",
        terms: ["toner", "impressor"],
        termsRequired: 2,
        from: "2025-12-23",
        to: "2026-12-23",
        ...(referencia ? { near: referencia } : {}),
        triageAvailable: false,
        index: { state: "READY", loadedThrough: "2026-12-21" },
        totalCandidates: 3,
        candidates: [similar(1, "Vitória", "ES"), similar(2, "Vila Velha", "ES"), similar(3, "Porto Alegre", "RS")],
      },
    })
  })
  await page.route(/\/similar-purchases\/import$/, async (rota) => {
    const corpo = rota.request().postDataJSON() as { candidates: { recordId: string }[] }
    pedidos.importacao.push(corpo)
    const [cancelado, ...demais] = corpo.candidates
    const importadas = demais.map(({ recordId }) => {
      const numero = Number(recordId.split("#")[1])
      return {
        ...coleta("Toner para impressora", `Contratações similares (PNCP) - compra 27142058000126-1-000321/2026, item ${numero}`, 300 + numero),
        id: `importada-${numero}`,
        unit: "UNIDADE",
        sourceKind: "SIMILAR_CONTRACT",
        supplier: null,
        supplierDocument: null,
        proposalValidUntil: null,
        origin: {
          base: "PNCP_INDEX",
          recordId,
          catalogKind: "MATERIAL",
          buyerName: `MUNICIPIO ${numero}`,
          buyerUf: "ES",
          resultDate: "2026-11-10",
          sourceUnit: "UNIDADE",
          publicLink: "https://pncp.gov.br/app/editais/27142058000126/2026/321",
          checkStatus: numero === 2 ? "CONFIRMED" : "UNAVAILABLE",
          verified: numero === 2,
          priceMatchesOrigin: true,
        },
      }
    })
    serie.push(...importadas)
    await rota.fulfill({
      json: {
        imported: importadas,
        refused: cancelado
          ? [{ recordId: cancelado.recordId, reason: "RESULT_CANCELLED", message: "O resultado foi cancelado no PNCP em 01/12/2026." }]
          : [],
      },
    })
  })
  return pedidos
}

test.describe("busca por texto nas compras do PNCP", () => {
  test("informa o município, busca pelo texto do item e importa com a conferência no PNCP", async ({ page }) => {
    await comSessao(page)
    await comProcessoEDocumento(page)
    const serie = await comColetas(page, [])
    await comCotacao(page)
    await comBuscaAssistida(page, serie, () => ({ state: "DISABLED", verdicts: [] }))
    const pedidos = await comBuscaPorTexto(page, serie)

    await abrir(page, "Preços Coletados")
    await page.getByRole("button", { name: "Buscar Preços" }).click()

    // O texto é a descrição do item, e a busca já sai sozinha, antes de o município ser informado (§218).
    await expect(page.getByRole("textbox", { name: "Texto da Busca" })).toHaveValue("Toner para impressora")
    const encontrados = page.getByRole("list", { name: "Preços Encontrados" })
    await expect(encontrados.getByRole("listitem")).toHaveCount(3)
    await expect(encontrados.getByText("Mesmo município")).toHaveCount(0)

    // Quem está buscando informa o município, e a busca em tela é relida com a proximidade.
    await page.getByRole("button", { name: /^Mais Opções da Busca/ }).click()
    await expect(
      page.getByText("Informe o município para ver primeiro as compras próximas."),
    ).toBeVisible()
    await page.getByRole("button", { name: "Informar Município" }).click()
    await page.getByRole("textbox", { name: "Procurar Município" }).fill("vitoria")
    await page.getByRole("button", { name: "Procurar", exact: true }).click()
    await page.getByRole("button", { name: "Usar Vitória (ES)" }).click()

    await expect(page.getByText("Vitória (ES)", { exact: true })).toBeVisible()
    await expect(encontrados.getByText("Mesmo município")).toHaveCount(1)
    await expect(encontrados.getByText("Mesma UF")).toHaveCount(1)
    await expect(encontrados.getByText("MUNICIPIO 2 (Vila Velha/ES)", { exact: false })).toBeVisible()
    await expect(encontrados.getByRole("link", { name: /Ver a compra de MUNICIPIO 1/ })).toHaveAttribute(
      "href",
      "https://pncp.gov.br/app/editais/27142058000126/2026/321",
    )
    expect(pedidos.trocas).toEqual([3205309])

    // O cancelado no PNCP é recusado com a frase do servidor; os outros entram sem preço digitado.
    await page.getByRole("checkbox", { name: "Marcar todos os preços à vista" }).check()
    await page.getByRole("button", { name: "Importar 3 Preços" }).click()

    await expect(page.getByRole("status").filter({ hasText: "2 preços importados. 1 recusado." }).first()).toBeVisible()
    await expect(page.getByText("O resultado foi cancelado no PNCP em 01/12/2026.")).toBeVisible()
    await expect(page.getByText("PNCP · MUNICIPIO 2 (ES) · resultado em 10/11/2026")).toBeVisible()
    await expect(page.getByText("PNCP · MUNICIPIO 3 (ES) · resultado em 10/11/2026")).toBeVisible()
    await expect(encontrados.getByText("Já está na pesquisa")).toHaveCount(2)
    expect(pedidos.importacao).toHaveLength(1)
    expect(Object.keys(pedidos.importacao[0] as object)).toEqual(["candidates"])
    expect(pedidos.buscas.every((texto) => texto === "Toner para impressora")).toBe(true)
  })
})

test.describe("fontes complementares (§176)", () => {
  test("o preço da SINAPI só entra com código, UF, mês e encargos", async ({ page }) => {
    await comSessao(page)
    await comProcessoEDocumento(page)
    const serie = await comColetas(page, [])
    await comCotacao(page)
    await comBuscaAssistida(page, serie, () => ({ state: "DISABLED", verdicts: [] }))

    await abrir(page, "Preços Coletados")
    await page.getByRole("button", { name: "Mais Opções", exact: true }).click()
    await page.getByRole("menuitem", { name: /^Registrar Preço/ }).click()
    await page.getByRole("button", { name: "Item Pesquisado" }).click()
    await page.getByRole("option", { name: /Toner para impressora/ }).click()
    await page.getByRole("button", { name: "Fonte Consultada" }).click()
    await page.getByRole("option", { name: /Tabela de referência/ }).click()
    await page.getByLabel(/Preço Obtido/).fill("31,57")
    const registrar = page.getByRole("button", { name: "Registrar Preço" })
    await expect(registrar).toBeDisabled()

    await page.getByRole("button", { name: "Tabela", exact: true }).click()
    await page.getByRole("option", { name: "SINAPI" }).click()
    await page.getByLabel("Código na Tabela").fill("88309")
    await page.getByRole("button", { name: "Estado da Tabela" }).click()
    await page.getByRole("option", { name: "ES", exact: true }).click()
    await page.getByLabel("Mês de Referência").fill("102026")
    await expect(registrar).toBeDisabled()
    await page.getByRole("button", { name: "Encargos Sociais" }).click()
    await page.getByRole("option", { name: "Sem desoneração" }).click()
    await registrar.click()

    await expect(page.getByText("R$ 31,57").first()).toBeVisible()
    expect(serie[0]).toMatchObject({
      unitPrice: 31.57,
      reference: { kind: "SINAPI", code: "88309", uf: "ES", month: "2026-10", charges: "WITHOUT_RELIEF" },
    })
  })

  test("o Banco de Preços em Saúde é consultado por CATMAT e mostra a fração de centavo", async ({ page }) => {
    await comSessao(page)
    await comProcessoEDocumento(page)
    const serie = await comColetas(page, [])
    await comCotacao(page)
    await comBuscaAssistida(page, serie, () => ({ state: "DISABLED", verdicts: [] }))
    const bases: (string | null)[] = []
    await page.route(/\/items\/[^/]+\/public-prices\?/, (rota) => {
      bases.push(new URL(rota.request().url()).searchParams.get("base"))
      return rota.fulfill({
        json: {
          queryId: "c0c0c0c0-0000-4111-8222-333344445555",
          item: { id: ITEM_PESQUISADO, description: "Toner para impressora", unit: "UNIDADE" },
          catalog: { kind: "MATERIAL", code: "268861", name: "LOSARTANA", fromItem: false, known: true },
          from: "2025-12-23",
          to: "2026-12-23",
          triageAvailable: false,
          sources: [
            { base: "HEALTH_PRICE_BANK", state: "ANSWERED", fromCopy: false, totalAtSource: 1, read: 1, duplicates: 0, discarded: [], candidates: 1 },
          ],
          page: 0,
          size: 500,
          totalCandidates: 1,
          candidates: [
            {
              base: "HEALTH_PRICE_BANK", recordId: "9", itemNumber: 1, description: "LOSARTANA 50 MG",
              detailedDescription: "LOSARTANA 50 MG", sourceUnit: "COMPRIMIDO", sourcePrice: 0.0749, unitPrice: 0.0749,
              resultDate: "2026-11-10", buyerName: "FUNDO MUNICIPAL DE SAUDE", buyerUf: "ES",
              marks: ["JUDICIAL_PURCHASE"], blockers: [], importable: true, alreadyImported: false,
            },
          ],
        },
      })
    })

    await abrir(page, "Preços Coletados")
    await page.getByRole("button", { name: "Buscar Preços" }).click()
    await page.getByRole("button", { name: /^Mais Opções da Busca/ }).click()
    await page.getByRole("button", { name: "Banco de Preços em Saúde" }).click()
    await page.getByLabel("Código do Catálogo").fill("268861")
    await page.getByRole("button", { name: "Buscar", exact: true }).click()

    const encontrados = page.getByRole("list", { name: "Preços Encontrados" })
    await expect(encontrados.getByText("R$ 0,0749").first()).toBeVisible()
    await expect(encontrados.getByText("Compra por ordem judicial")).toBeVisible()
    await expect(encontrados.getByText(/compra em 10\/11\/2026/)).toBeVisible()
    expect(bases).toEqual(["HEALTH_PRICE_BANK"])
  })

  test("o teto da CMED é informado pela embalagem e fica por unidade", async ({ page }) => {
    await comSessao(page)
    await comProcessoEDocumento(page)
    const precos = [coleta("Papel A4", PAINEL, 20), coleta("Papel A4", PAINEL, 30), coleta("Papel A4", PAINEL, 40)]
    await comColetas(page, precos)
    await comCotacao(page)
    await comPrecoDeReferencia(page, () => referenciaDoPapel(precos, true))
    const enviados: unknown[] = []
    const teto = {
      itemId: ITEM_PESQUISADO, presentation: "Losartana 50 mg, 30 comprimidos", packagePrice: 2.5,
      unitsPerPackage: 30, unitCeiling: 0.0833, listDate: "2026-12-10",
    }
    await page.route(/\/price-research\/items\/[^/]+\/medicine-ceiling$/, async (rota) => {
      enviados.push(rota.request().postDataJSON())
      await rota.fulfill({ json: { ...CONFERENCIA_NEUTRA, ceilings: [teto] } })
    })

    await abrir(page, "Metodologia e Preço de Referência")
    const quadro = page.getByRole("region", { name: "Teto da CMED" })
    await quadro.getByRole("button", { name: "Informar Teto" }).click()
    await quadro.getByLabel("Produto e Apresentação").fill("Losartana 50 mg, 30 comprimidos")
    await quadro.getByLabel("Preço Máximo da Embalagem").fill("2,50")
    await quadro.getByLabel("Unidades na Embalagem").fill("30")
    await quadro.getByLabel("Data da Lista").fill("10122026")
    await quadro.getByRole("button", { name: "Salvar Teto" }).click()

    await expect(quadro.getByText(/R\$ 0,0833 por unidade/)).toBeVisible()
    expect(enviados).toEqual([
      { presentation: "Losartana 50 mg, 30 comprimidos", packagePrice: 2.5, unitsPerPackage: 30, listDate: "2026-12-10" },
    ])
  })
})
