import AxeBuilder from "@axe-core/playwright"
import { expect, test } from "@playwright/test"

import { comDocumentoDe, comProcessoEDocumento, comSessao, processo, rota } from "./api"

/** A ata é lida e guardada partindo de uma seção vazia, sem beco sem saída (§217). Com `CAPTURAS_ATA`, grava as telas. */
const RAIZ = "**/api/v1/procurement-processes/*"
const PASTA = process.env.CAPTURAS_ATA

for (const largura of [1280, 600, 375]) {
  test(`da seção vazia à adesão escolhida e ao texto, em ${largura}px`, async ({ page }) => {
    await page.setViewportSize({ width: largura, height: 900 })
    await comSessao(page)
    await comProcessoEDocumento(page)
    await comDocumentoDe(page, "ETP", "5", "Levantamento de Mercado")
    let alternativas: Record<string, unknown>[] = []
    let leituras: object[] = []
    await page.route("**/api/v1/ai/status", (r) => r.fulfill({ json: { available: true } }))
    await page.route("**/api/v1/organizations/*/ai-budget", (r) =>
      r.fulfill({ json: { defined: true, available: true, limitAmount: 100, spentAmount: 1, remainingAmount: 99 } }))
    await page.route(`${RAIZ}/market-alternative-proposals`, (r) => r.fulfill({ json: { proposals: [], recommendation: null } }))
    await page.route(`${RAIZ}/market-alternatives`, (r) => {
      if (r.request().method() !== "POST") return r.fulfill({ json: alternativas })
      alternativas = [{ id: "a1", items: [], ...(r.request().postDataJSON() as object) }]
      return r.fulfill({ status: 201, json: alternativas[0] })
    })
    await page.route(`${RAIZ}/market-alternatives/a1`, (r) => {
      alternativas = [{ ...alternativas[0], ...(r.request().postDataJSON() as object) }]
      return r.fulfill({ json: alternativas[0] })
    })
    await page.route(`${RAIZ}/market-alternatives/a1/ata-reading`, (r) => {
      leituras = [{ alternativeId: "a1", ...(r.request().postDataJSON() as object) }]
      return r.fulfill({ json: leituras })
    })
    await page.route(`${RAIZ}/ata-readings`, (r) => r.fulfill({ json: leituras }))
    await page.route(`${RAIZ}/ata-review`, (r) =>
      r.fulfill({
        json: {
          managingBody: "Município Gerenciador", validityText: "30/11/2027", validityStatus: "VALID", validityDate: "2027-11-30",
          ataObject: "registro de preços de papel A4", compatibility: "COMPATIBLE", compatibilityReason: "O objeto coincide.",
          findings: [], textTruncated: false,
          items: [{ description: "Papel A4", status: "COVERED", registeredQuantity: 500, unit: "Resma", unitPrice: 25.5 }],
        },
      }))
    await page.goto(rota(`/processos/documento?id=${processo.id}&tipo=etp`))
    await page.getByRole("button", { name: /Levantamento de Mercado/ }).first().click()

    const passos = page.getByRole("list", { name: "Passos do levantamento" })
    await expect(passos.locator('[aria-current="step"]')).toContainText("Levantar as Alternativas")
    const sobra = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    await page.getByRole("button", { name: "Adicionar Alternativa" }).click()
    const menu = page.getByRole("menu", { name: "Adicionar Alternativa" })
    const caixa = (await menu.boundingBox())!
    expect(caixa.x).toBeGreaterThanOrEqual(0)
    expect(caixa.x + caixa.width).toBeLessThanOrEqual(largura)
    if (PASTA) await page.screenshot({ path: `${PASTA}/menu-${largura}.png`, fullPage: true })
    await menu.getByRole("menuitem", { name: /^Aderir a uma Ata/ }).click()
    await page.locator('input[type="file"]').setInputFiles({ name: "ata.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4") })
    await page.getByRole("button", { name: "Revisar a ATA com IA" }).click()
    await page.getByRole("textbox", { name: /Número da ATA/ }).fill("12/2026")
    if (PASTA) await page.screenshot({ path: `${PASTA}/leitura-${largura}.png`, fullPage: true })
    await page.getByRole("button", { name: "Guardar e Criar Alternativa" }).click()

    await expect(page.getByRole("region", { name: "Leituras de ATA guardadas" })).toContainText("ATA 12/2026, Município Gerenciador")
    await expect(passos.locator('[aria-current="step"]')).toContainText("Escolher Uma")
    // Guardada, a leitura se recolhe: o próximo passo fica à vista.
    await expect(page.getByRole("button", { name: "Guardar na Alternativa" })).toBeHidden()
    await page.getByRole("button", { name: /^Escolher Esta Solução/ }).click()
    await expect(passos.locator('[aria-current="step"]')).toContainText("Escrever o Texto")
    await expect(page.getByRole("button", { name: "Gerar com IA" })).toBeVisible()
    await expect(page.getByRole("button", { name: /Propor Alternativas/ })).toHaveCount(0)
    expect(await sobra()).toBeLessThanOrEqual(0)
    const { violations } = await new AxeBuilder({ page }).include("main").analyze()
    expect(violations.map((v) => v.id)).toEqual([])
    if (PASTA) await page.screenshot({ path: `${PASTA}/fim-${largura}.png`, fullPage: true })
  })
}
