import AxeBuilder from "@axe-core/playwright"
import { expect, test, type Page } from "@playwright/test"

import { comDocumentoDe, comProcessoEDocumento, comSessao, processo, rota } from "./api"

/**
 * A pesquisa de preços com 80 itens (§218): cabe numa lista, e o preço entra em três cliques.
 * Com `CAPTURAS_PRECOS`, grava as telas.
 */
const RAIZ = "**/api/v1/procurement-processes/*"
const PASTA = process.env.CAPTURAS_PRECOS
const QUANTOS = 80
/** Os que já têm três preços; os outros ainda não têm nenhum. */
const COM_PRECO = 60

const id = (n: number) => `7d6c5b4a-1111-4222-8333-${String(n).padStart(12, "0")}`
const nome = (n: number) => `Item de teste ${String(n).padStart(2, "0")}`
const numeros = Array.from({ length: QUANTOS }, (_, i) => i + 1)

const preco = (n: number, valor: number) => ({
  id: `${id(n)}-${valor}`, itemId: id(n), item: nome(n), unit: "UNIDADE", source: "Compras.gov.br",
  sourceKind: "OFFICIAL_SYSTEM", unitPrice: valor, collectedAt: "2026-12-20T14:30:00Z", registeredAt: "2026-12-20T14:30:00Z",
  supplier: "Papelaria Central", note: null, file: null,
})

async function comOitentaItens(page: Page) {
  const serie: object[] = numeros.filter((n) => n <= COM_PRECO).flatMap((n) => [20, 30, 40].map((valor) => preco(n, valor)))
  const itens = numeros.map((n) => ({ id: id(n), description: nome(n), unit: "UNIDADE", total: 10, summable: true, byDepartment: [] }))
  await page.route(`${RAIZ}/demand-consolidation`, (r) =>
    r.fulfill({ json: { items: itens, pricedItems: itens, incongruences: [] } }))
  await page.route(`${RAIZ}/price-quotes`, (r) => r.fulfill({ json: serie }))
  await page.route(`${RAIZ}/price-reference`, (r) =>
    r.fulfill({
      json: {
        method: "MEDIAN", total: 18000, complete: false,
        items: numeros.map((n) => {
          const comum = { itemId: id(n), description: nome(n), unit: "UNIDADE", quantity: 10 }
          return n <= COM_PRECO
            ? {
                ...comum, quotes: 3, considered: 3, unitPrice: 30, subtotal: 300,
                series: { count: 3, lowest: 20, highest: 40, mean: 30, median: 30, variationPercent: 100, shortSeries: false, deviatingQuoteIds: [] },
              }
            : { ...comum, quotes: 0, considered: 0, pending: "NO_PRICES" }
        }),
      },
    }))
  await page.route("**/api/v1/price-search/reference-municipality", (r) => r.fulfill({ status: 204 }))
  await page.route(`${RAIZ}/items/*/similar-purchases**`, (r) => {
    if (r.request().method() !== "GET") return r.fallback()
    const candidato = (numero: number, veredito: string) => ({
      recordId: `27142058000126-1-000321/2026#${numero}#1`, controlNumber: "27142058000126-1-000321/2026", itemNumber: numero,
      publicLink: "https://pncp.gov.br/app/editais/27142058000126/2026/321",
      description: `OFERTA ${numero}`, sourceUnit: "UNIDADE", quantity: 20, sourcePrice: 300 + numero, unitPrice: 300 + numero,
      purchaseDate: "2026-10-02", resultDate: "2026-11-10", buyerName: `MUNICIPIO ${numero}`, buyerUf: "ES", buyerCity: "Vila Velha",
      proximity: "STATE", matchedTerms: 2, marks: [], blockers: [], importable: true, alreadyImported: false,
      triage: { verdict: veredito, reason: veredito === "COMPATIBLE" ? "SAME_OBJECT" : "OTHER_OBJECT" },
    })
    return r.fulfill({
      json: {
        item: { id: id(61), description: nome(61), unit: "UNIDADE" }, query: nome(61), terms: ["item"], termsRequired: 1,
        from: "2025-12-31", to: "2026-12-31", triageAvailable: false, index: { state: "READY", loadedThrough: "2026-12-30" },
        totalCandidates: 3,
        candidates: [candidato(1, "INCOMPATIBLE"), candidato(2, "INCOMPATIBLE"), candidato(3, "COMPATIBLE")],
      },
    })
  })
  await page.route(`${RAIZ}/items/*/similar-purchases/import`, async (r) => {
    const { candidates } = r.request().postDataJSON() as { candidates: { recordId: string }[] }
    const novos = candidates.map((_, i) => preco(61, 303 + i))
    serie.push(...novos)
    await r.fulfill({ json: { imported: novos, refused: [] } })
  })
}

for (const largura of [1366, 375]) {
  test(`80 itens em linhas, e o preço entra em três cliques, em ${largura}px`, async ({ page }) => {
    await page.setViewportSize({ width: largura, height: 768 })
    await comSessao(page)
    await comProcessoEDocumento(page)
    await comDocumentoDe(page, "COTACAO", "3", "Preços Coletados")
    await comOitentaItens(page)
    await page.goto(rota(`/processos/documento?id=${processo.id}&tipo=cotacao`))
    await page.getByRole("button", { name: /Preços Coletados/ }).first().click()

    const lista = page.getByRole("list", { name: "Itens da pesquisa" })
    await expect(lista.getByRole("heading", { level: 4 })).toHaveCount(QUANTOS)
    // O que falta vem primeiro.
    await expect(lista.getByRole("heading", { level: 4 }).first()).toHaveText(nome(61))
    await expect(lista.getByText("Sem preço")).toHaveCount(QUANTOS - COM_PRECO)
    const acoes = await page.locator("button:visible, a:visible, input:visible, textarea:visible, select:visible").count()
    expect(acoes).toBeLessThanOrEqual(120)
    if (PASTA) await page.screenshot({ path: `${PASTA}/lista-${largura}.png` })

    // Um: abrir o item já busca. Dois: marcar o primeiro, que é o compatível. Três: importar.
    await lista.getByRole("button", { name: nome(61) }).click()
    const item = page.getByRole("group", { name: `Preços de ${nome(61)}` })
    const encontrados = item.getByRole("list", { name: "Preços Encontrados" })
    await expect(encontrados.getByRole("listitem").first()).toContainText("R$ 303,00")
    if (PASTA) await page.screenshot({ path: `${PASTA}/busca-${largura}.png` })
    await encontrados.getByRole("checkbox").first().click()
    await item.getByRole("button", { name: "Importar 1 Preço" }).click()
    await expect(item.getByText("1 preço", { exact: true })).toBeVisible()

    await lista.getByRole("button", { name: nome(1), exact: true }).click()
    const pronto = page.getByRole("group", { name: `Preços de ${nome(1)}` })
    await pronto.getByRole("button", { name: /^Opções/ }).first().click()
    const menu = (await pronto.getByRole("menu").boundingBox())!
    expect(menu.x).toBeGreaterThanOrEqual(0)
    expect(menu.x + menu.width).toBeLessThanOrEqual(largura)
    if (PASTA) await page.screenshot({ path: `${PASTA}/menu-${largura}.png` })
    await page.keyboard.press("Escape")

    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
    const { violations } = await new AxeBuilder({ page }).analyze()
    expect(
      violations
        .filter((v) => ["serious", "critical"].includes(v.impact ?? ""))
        .flatMap((v) => v.nodes.filter((no) => !/text-on-dark-\d+/.test(no.html)).map((no) => `${v.id}: ${no.html}`)),
    ).toEqual([])
    console.log(`MEDIDA ${largura}px: ${acoes} ações`)
  })
}
