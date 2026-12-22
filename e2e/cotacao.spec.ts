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
