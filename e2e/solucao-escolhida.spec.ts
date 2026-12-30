import AxeBuilder from "@axe-core/playwright"
import { expect, test, type Page } from "@playwright/test"

import { comDocumentoDe, comProcessoEDocumento, comSessao, processo, rota } from "./api"

/** O DFD pede toner, a solução escolhida paga por página: é a página que se cota (§181). */
const RAIZ = "**/api/v1/procurement-processes/*"
const TONER = { id: "t1", description: "Toner preto", unit: "UN", total: 40, summable: true,
  byDepartment: [{ departmentName: "Educação", quantity: 40, unit: "UN" }] }

type Item = { description: string; unit: string; quantity: number; calculation?: string; replaces?: string[] }

async function comAlternativas(page: Page, ia: boolean) {
  await comSessao(page)
  await comProcessoEDocumento(page)
  await comDocumentoDe(page, "ETP", "5", "Levantamento de Mercado")
  const estado = { escolhida: "a1", itens: [] as Item[] }
  const alternativa = (id: string, name: string) => ({
    id, name, description: `Descrição de ${name}`, selected: estado.escolhida === id,
    createdAt: "2026-12-23T12:00:00Z", updatedAt: "2026-12-23T12:00:00Z",
    items: id === "a2" ? estado.itens.map((item, i) => ({
      id: `i${i}`, description: item.description, unit: item.unit, quantity: item.quantity, calculation: item.calculation,
      warnings: [], assumptions: ["2.500"],
      replaces: (item.replaces ?? []).map((itemId) => ({ itemId, description: "Toner preto", total: 40, unit: "UN" })),
    })) : [],
  })
  await page.route("**/api/v1/ai/status", (r) => r.fulfill({ json: { available: ia } }))
  await page.route("**/api/v1/organizations/*/ai-budget", (r) =>
    r.fulfill({ json: { defined: true, available: true, limitAmount: 100, spentAmount: 1, remainingAmount: 99 } }))
  await page.route(`${RAIZ}/demand-consolidation`, (r) => r.fulfill({ json: { items: [TONER], pricedItems: [TONER], incongruences: [] } }))
  await page.route(`${RAIZ}/market-alternatives`, (r) =>
    r.fulfill({ json: [alternativa("a1", "Compra"), alternativa("a2", "Outsourcing")] }))
  await page.route(`${RAIZ}/market-alternatives/a2`, (r) => {
    estado.escolhida = "a2"
    return r.fulfill({ json: alternativa("a2", "Outsourcing") })
  })
  await page.route(`${RAIZ}/market-alternatives/a2/items`, (r) => {
    estado.itens = (r.request().postDataJSON() as { items: Item[] }).items
    return r.fulfill({ json: alternativa("a2", "Outsourcing") })
  })
  await page.route(`${RAIZ}/market-alternatives/a2/items/proposal`, (r) => r.fulfill({ json: { items: [
    { description: "Página impressa", unit: "Página", quantity: 100000, calculation: "40 × 2.500 = 100.000", replaces: ["t1"], note: null, premises: [] },
  ], warnings: [] } }))
  await page.goto(rota(`/processos/documento?id=${processo.id}&tipo=etp`))
  await page.getByRole("button", { name: /Levantamento de Mercado/ }).first().click()
  return estado
}

test("escolhe a solução, confere a proposta da IA e grava o que se cota", async ({ page }) => {
  const estado = await comAlternativas(page, true)
  await page.getByRole("button", { name: "Escolher Esta Solução Outsourcing" }).click()
  await page.getByRole("button", { name: "Cotar Outros Itens" }).click()
  await page.getByRole("button", { name: "Propor com IA" }).click()
  await expect(page.getByText("Proposta da IA. Confira cada item e a conta antes de salvar.")).toBeVisible()
  await expect(page.getByRole("checkbox", { name: /Toner preto/ })).toBeChecked()
  expect(estado.itens).toEqual([])
  const { violations } = await new AxeBuilder({ page }).include("main").analyze()
  expect(violations.filter(({ impact }) => impact === "serious" || impact === "critical")).toEqual([])

  await page.getByRole("button", { name: "Salvar Itens" }).click()
  await expect(page.getByText(/Página impressa: 100\.000,00 Página, no lugar de Toner preto/)).toBeVisible()
  await expect(page.getByText("Confirme: 2.500 não vem dos DFDs.")).toBeVisible()
  expect(estado.itens).toEqual([{ description: "Página impressa", unit: "Página", quantity: 100000,
    calculation: "40 × 2.500 = 100.000", replaces: ["t1"] }])
})

test("no celular e sem IA, o formulário cabe na tela", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await comAlternativas(page, false)
  await page.getByRole("button", { name: "Escolher Esta Solução Outsourcing" }).click()
  await page.getByRole("button", { name: "Cotar Outros Itens" }).click()
  await expect(page.getByRole("button", { name: "Adicionar Item" })).toBeVisible()
  await expect(page.getByRole("button", { name: "Propor com IA" })).toHaveCount(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
})
