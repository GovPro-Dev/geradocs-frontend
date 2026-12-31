import { AxeBuilder } from "@axe-core/playwright"
import { expect, test } from "@playwright/test"

import { comProcessoEDocumento, comSessao, processo, rota } from "./api"

const API = "**/api/v1"
const PRIMEIRO = "Prever 2 entregas por mês para evitar falta de estoque."
const SEGUNDO = "Reservar 1 sala para guardar o material."
const PARAGRAFO = "A rede municipal de ensino não tem papel para as atividades do segundo semestre, e o pedido foi feito no DFD."
const TEXTO = [...Array.from({ length: 14 }, () => PARAGRAFO), PRIMEIRO, PARAGRAFO, SEGUNDO].join("\n")

for (const [aparelho, width, height] of [
  ["computador", 1280, 800],
  ["celular", 375, 812],
] as const) {
  test(`no ${aparelho}, o trecho da IA fica marcado no lugar certo, e se confere ou corrige ali (§216)`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await page.emulateMedia({ reducedMotion: "reduce" })
    await comSessao(page)
    await comProcessoEDocumento(page)
    await page.route(`${API}/ai/status`, (r) => r.fulfill({ json: { available: true } }))
    await page.route(`${API}/organizations/*/ai-budget`, (r) =>
      r.fulfill({ json: { defined: true, available: true, limitAmount: 100, spentAmount: 1, remainingAmount: 99 } }),
    )
    await page.route(`${API}/procurement-processes/*/documents/*/sections/1/ai-draft-with-sources`, (r) =>
      r.fulfill({
        json: {
          documentType: "ETP", sectionCode: "1", content: TEXTO, evidence: [], missingFacts: [], warnings: [],
          suggestions: [PRIMEIRO, SEGUNDO],
        },
      }),
    )
    await page.goto(rota(`/processos/documento?id=${encodeURIComponent(processo.id)}&tipo=etp`))
    await page.getByRole("button", { name: "Gerar com IA" }).click()

    const campo = page.getByLabel("Descrição da Necessidade")
    await expect(campo).toHaveValue(TEXTO)
    const barra = page.getByRole("group", { name: "Conferência dos trechos da IA" })
    await expect(barra).toContainText("2 trechos propostos pela IA")

    // A camada das marcas quebra as linhas como o campo: a altura do texto é a mesma nos dois.
    const sobra = await page.evaluate(() => {
      const area = document.querySelector("main textarea")!
      const camada = document.querySelector('[data-testid="marcas-no-texto"]')!
      return Math.abs(area.scrollHeight - camada.scrollHeight)
    })
    expect(sobra).toBeLessThanOrEqual(1)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)

    await barra.getByRole("button", { name: "Conferir" }).click()
    await expect(page.locator("mark[data-atual]")).toBeInViewport()
    await expect(page.locator("mark[data-atual]")).toHaveText(PRIMEIRO)
    const { violations } = await new AxeBuilder({ page }).include("main").analyze()
    expect(violations.filter(({ impact }) => impact === "serious" || impact === "critical")).toEqual([])

    await barra.getByRole("button", { name: "Está Certo" }).click()
    await expect(page.locator("mark[data-atual]")).toHaveText(SEGUNDO)
    await barra.getByRole("button", { name: "Corrigir" }).click()
    await page.keyboard.type("Guardar o material no almoxarifado.")
    await expect(campo).toHaveValue(TEXTO.replace(SEGUNDO, "Guardar o material no almoxarifado."))
    await expect(barra).toHaveCount(0)
  })
}
