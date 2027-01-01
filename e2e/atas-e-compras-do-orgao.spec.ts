import AxeBuilder from "@axe-core/playwright"
import { expect, test, type Page } from "@playwright/test"

import { comDocumentoDe, comProcessoEDocumento, comSessao, processo, rota } from "./api"

/** No ETP, a Ata achada no PNCP vira alternativa de mercado com os avisos do servidor da API (§182). */
const API = "**/api/v1"
const RAIZ = `${API}/procurement-processes/*`
const GAS = { id: "g1", description: "Gás de cozinha", unit: "KG", total: 90, summable: true, byDepartment: [] }
const COMPRA = "11320964000133-1-000050/2026"
const LINK = "https://pncp.gov.br/app/editais/11320964000133/2026/50"

const ata = (numero: number) => ({
  ataControlNumber: `${COMPRA}-${String(numero).padStart(6, "0")}`,
  label: `${numero}/2026`,
  validFrom: "2026-07-01",
  validUntil: "2027-06-30",
  link: `https://pncp.gov.br/app/atas/11320964000133/2026/50/${numero}`,
})

async function abrirOLevantamento(page: Page) {
  await comSessao(page)
  await comProcessoEDocumento(page)
  await comDocumentoDe(page, "ETP", "5", "Levantamento de Mercado")
  const estado = { origens: [] as object[], buscas: [] as string[], pedidos: [] as object[], cnpjs: [] as string[] }
  await page.route(`${RAIZ}/demand-consolidation`, (r) =>
    r.fulfill({ json: { items: [GAS], pricedItems: [GAS], incongruences: [] } }))
  await page.route(`${RAIZ}/price-quotes`, (r) => r.fulfill({ json: [] }))
  await page.route(`${API}/price-search/reference-city`, (r) => r.fulfill({ json: {} }))
  await page.route(`${API}/price-search/own-buyers`, (r) => {
    if (r.request().method() === "PUT") estado.cnpjs = (r.request().postDataJSON() as { cnpjs: string[] }).cnpjs
    return r.fulfill({
      json: {
        buyers: estado.cnpjs.map((cnpj) => ({ cnpj, purchases: 12, name: "MUNICIPIO DE ECOPORANGA" })),
        suggestions: [{ cnpj: "27142058000126", name: "FUNDO MUNICIPAL DE TESTE", sphere: "M", purchases: 40 }],
        max: 60,
      },
    })
  })
  // A busca de ligar vai pela rota da alternativa.
  await page.route(/\/(similar-purchases|purchase-candidates)\?/, (r) => {
    const escopo = new URL(r.request().url()).searchParams.get("scope") ?? ""
    estado.buscas.push(escopo)
    const candidato = {
      recordId: `${COMPRA}#1#1`, controlNumber: COMPRA, itemNumber: 1, publicLink: LINK, description: "GÁS LIQUEFEITO, 13 KG",
      sourceUnit: "KG", quantity: 180, sourcePrice: 15, unitPrice: 15, purchaseDate: "2026-06-01", resultDate: "2026-06-20",
      buyerName: "MUNICIPIO DE TESTE COM NOME COMPRIDO", buyerUf: "PE", buyerCity: "Teste", catalogKind: "MATERIAL", matchedTerms: 1,
      marks: [], blockers: [], importable: true, alreadyImported: false, ownPurchase: false,
      registry: {
        total: 40, firstEnd: "2027-06-30", lastEnd: "2027-06-30", adhesion: "NOT_INFORMED",
        registries: Array.from({ length: 10 }, (_, i) => ata(i + 1)),
      },
    }
    const achou = escopo === "REGISTRY"
    return r.fulfill({
      json: {
        item: { id: GAS.id, description: GAS.description, unit: "KG" }, query: "Gás de cozinha", terms: ["gas"], termsRequired: 1,
        from: "2024-09-23", to: "2026-12-23", triageAvailable: false, index: { state: "READY", loadedThrough: "2026-12-22" },
        scope: escopo, registriesSince: "2026-10-01", registriesThrough: "2026-12-22",
        totalCandidates: achou ? 1 : 0, candidates: achou ? [candidato] : [],
      },
    })
  })
  await page.route(`${RAIZ}/market-alternatives`, (r) =>
    r.fulfill({
      json: estado.origens.length === 0 ? [] : [{
        id: "alt-1", name: `Adesão a Ata de Registro de Preços: MUNICIPIO DE TESTE (PNCP ${COMPRA})`,
        description: "Aderir à Ata.", sourceReference: LINK, selected: false, items: [],
        createdAt: "2026-12-23T12:00:00Z", updatedAt: "2026-12-23T12:00:00Z",
      }],
    }))
  await page.route(`${RAIZ}/alternative-sources`, (r) => r.fulfill({ json: estado.origens }))
  await page.route(`${RAIZ}/items/*/similar-purchases/alternative`, (r) => {
    const pedido = r.request().postDataJSON() as { recordId: string; ataControlNumber?: string }
    estado.pedidos.push(pedido)
    const definida = pedido.ataControlNumber !== undefined
    estado.origens = [{
      alternativeId: "alt-1", kind: "ADHESION", purchaseControlNumber: COMPRA, buyerName: "MUNICIPIO DE TESTE COM NOME COMPRIDO",
      city: "Teste", uf: "PE", purchaseLink: LINK, checkStatus: "CONFIRMED", checkedAt: "2026-12-23T12:00:00Z",
      items: [{
        itemId: GAS.id, recordId: pedido.recordId, description: "GÁS LIQUEFEITO, 13 KG", unit: "KG", unitPrice: 15,
        registeredQuantity: 180, limit: 90, ...(definida ? { ata: { ...ata(3), status: "IN_FORCE" } } : {}),
      }],
      notices: [
        { code: "REMINDER", level: "INFO", text: "Para aderir, a lei exige justificar a vantagem (Art. 86, § 2º, da Lei 14.133/21)." },
        ...(definida ? [] : [{ code: "WHICH_REGISTRY", level: "WARN", text: "A compra tem 40 Atas. Confira em qual está o item." }]),
        { code: "LIMIT", level: "WARN", itemId: GAS.id, text: "Seu órgão pode pedir até 90 KG: metade do registrado (Art. 86, § 4º)." },
      ],
    }]
    return r.fulfill({ status: 201, json: estado.origens[0] })
  })
  await page.goto(rota(`/processos/documento?id=${processo.id}&tipo=etp`))
  await page.getByRole("button", { name: /Levantamento de Mercado/ }).first().click()
  await page.getByRole("button", { name: "Adicionar Alternativa" }).click()
  await page.getByRole("menuitem", { name: /^Buscar Compras Parecidas/ }).click()
  return estado
}

async function semErroDeAcesso(page: Page) {
  const { violations } = await new AxeBuilder({ page }).include("main").analyze()
  expect(violations.filter(({ impact }) => impact === "serious" || impact === "critical")).toEqual([])
}

const sobra = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)

test("a Ata vigente vira alternativa, e a Ata do item pode ser informada depois", async ({ page }) => {
  const estado = await abrirOLevantamento(page)
  await page.getByRole("button", { name: "Buscar", exact: true }).click()
  await expect(page.getByText("40 Atas vigentes, até 30/06/2027")).toBeVisible()
  await expect(page.getByText("Atas lidas do PNCP de 01/10/2026 a 22/12/2026.")).toBeVisible()

  await page.getByRole("button", { name: /^Usar como Alternativa/ }).click()
  await page.getByRole("button", { name: "Confirmar" }).click()
  await expect(page.getByText("Já é Alternativa")).toBeVisible()
  await expect(page.getByText("A compra tem 40 Atas. Confira em qual está o item.")).toBeVisible()
  await expect(page.getByText(/quantidade 180 · até 90 por adesão/)).toBeVisible()
  await expect(page.getByText(/Seu órgão pode pedir até/)).toHaveCount(0)
  await semErroDeAcesso(page)

  await page.getByRole("button", { name: /^Informar a Ata/ }).click()
  await page.getByRole("button", { name: "Qual Ata?" }).click()
  await page.getByRole("option", { name: "Ata 3/2026, até 30/06/2027" }).click()
  await page.getByRole("button", { name: "Confirmar" }).click()
  await expect(page.getByText(/Ata 3\/2026, vigente até 30\/06\/2027/)).toBeVisible()
  await expect(page.getByText("A compra tem 40 Atas. Confira em qual está o item.")).toHaveCount(0)
  expect(estado.pedidos).toEqual([
    { recordId: `${COMPRA}#1#1` },
    { recordId: `${COMPRA}#1#1`, ataControlNumber: `${COMPRA}-000003` },
  ])
})

test("no celular, os CNPJs, a escolha da Ata e a alternativa cabem na tela", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  const estado = await abrirOLevantamento(page)
  await page.getByRole("button", { name: "Compras Pesquisadas" }).click()
  await page.getByRole("option", { name: "Do Meu Órgão" }).click()
  await page.getByRole("button", { name: "Informar CNPJs" }).click()
  await expect(page.getByRole("checkbox", { name: /FUNDO MUNICIPAL DE TESTE/ })).not.toBeChecked()
  await page.getByRole("textbox", { name: "CNPJ do Órgão" }).fill("11.320.964/0001-33")
  await page.getByRole("button", { name: "Adicionar", exact: true }).click()
  expect(await sobra(page)).toBeLessThanOrEqual(0)
  await semErroDeAcesso(page)
  await page.getByRole("button", { name: "Salvar CNPJs" }).click()
  await expect(page.getByText("A busca é nas compras de 1 CNPJ do órgão.")).toBeVisible()
  expect(estado.cnpjs).toEqual(["11320964000133"])
  await page.getByRole("button", { name: "Buscar", exact: true }).click()
  await expect(page.getByText(/^Nenhuma compra do órgão com estas palavras neste período/)).toBeVisible()

  await page.getByRole("button", { name: "Compras Pesquisadas" }).click()
  await page.getByRole("option", { name: "Com Ata Vigente" }).click()
  await page.getByRole("button", { name: "Buscar", exact: true }).click()
  await page.getByRole("button", { name: /^Usar como Alternativa/ }).click()
  expect(await sobra(page)).toBeLessThanOrEqual(0)
  await page.getByRole("button", { name: "Confirmar" }).click()
  await expect(page.getByText("Já é Alternativa")).toBeVisible()
  expect(await sobra(page)).toBeLessThanOrEqual(0)
  expect(estado.buscas).toEqual(["OWN", "REGISTRY"])
})

test("no celular, a contratação é ligada à alternativa pela busca, entra na faixa de preço e se desliga (§199)", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await abrirOLevantamento(page)
  const ligada = (numero: number, preco: number) => ({
    id: `lig-${numero}`, itemId: GAS.id, item: GAS.description, recordId: `${COMPRA}#${numero}#1`, purchaseControlNumber: COMPRA,
    purchaseLink: LINK, buyerName: `MUNICIPIO DE TESTE COM NOME COMPRIDO ${numero}`, city: "Teste", uf: "PE",
    description: "GÁS LIQUEFEITO, 13 KG", unit: "KG", unitPrice: preco, resultDate: "2026-06-20",
    situation: numero === 1 ? "VALID" : "NOT_INFORMED",
  })
  let compras = [ligada(2, 18)]
  const precos = () => ({
    alternativeId: "alt-9", amountsHidden: false, purchases: compras,
    ranges: [{ itemId: GAS.id, item: GAS.description, unit: "KG", lowest: Math.min(...compras.map((c) => c.unitPrice)), highest: 18, count: compras.length }],
  })
  await page.route(`${RAIZ}/market-alternatives`, (r) =>
    r.fulfill({ json: [{ id: "alt-9", name: "Compra de Botijões", description: "Comprar cheios.", selected: false, items: [] }] }))
  await page.route(`${RAIZ}/alternative-prices`, (r) => r.fulfill({ json: [precos()] }))
  await page.route(`${RAIZ}/market-alternatives/alt-9/purchases`, (r) => {
    expect(r.request().postDataJSON()).toEqual({ itemId: GAS.id, recordId: `${COMPRA}#1#1` })
    compras = [...compras, ligada(1, 15)]
    return r.fulfill({ status: 201, json: precos() })
  })
  await page.route(`${RAIZ}/market-alternatives/alt-9/purchases/*`, (r) => {
    compras = compras.filter((c) => !r.request().url().endsWith(c.id))
    return r.fulfill({ status: 204 })
  })
  await page.reload()
  await page.getByRole("button", { name: /Levantamento de Mercado/ }).first().click()

  const quadro = page.getByRole("region", { name: "Contratações Ligadas a Compra de Botijões" })
  await expect(quadro.getByText("O PNCP não respondeu: confira")).toBeVisible()
  await quadro.getByRole("button", { name: /^Ligar Contratação/ }).click()
  const busca = page.getByRole("region", { name: "Buscar Contratações para Ligar" })
  await expect(busca).toBeFocused()
  await busca.getByRole("button", { name: "Compras Pesquisadas" }).click()
  await page.getByRole("option", { name: "Com Ata Vigente" }).click()
  await busca.getByRole("button", { name: "Buscar", exact: true }).click()
  await busca.getByRole("button", { name: /^Ligar a contratação de/ }).click()
  await expect(busca.getByText("Já Ligada")).toBeVisible()
  await expect(quadro.getByRole("list", { name: "Faixa de Preço" })).toContainText(/R\$\s15,00 a R\$\s18,00 · 2 contratações/)
  expect(await sobra(page)).toBeLessThanOrEqual(0)
  await semErroDeAcesso(page)

  await busca.getByRole("button", { name: "Fechar" }).click()
  await quadro.getByRole("button", { name: /^Desligar a contratação de .* 2$/ }).click()
  await expect(quadro.getByText("O PNCP não respondeu: confira")).toHaveCount(0)
  await expect(quadro).toBeFocused()
})
