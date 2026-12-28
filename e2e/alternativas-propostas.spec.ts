import AxeBuilder from "@axe-core/playwright"
import { expect, test } from "@playwright/test"

import { comProcessoEDocumento, comSessao, processo, rota } from "./api"

/**
 * As alternativas do ETP 5 propostas pela IA (§189; ADR-177 do back-end): propor,
 * aceitar e só então escolher. Com `CAPTURAS_ETP5=<pasta>`, grava as telas.
 */
const API = "**/api/v1/procurement-processes/*"
const PASTA = process.env.CAPTURAS_ETP5

const COMPRA = {
  id: "p1",
  name: "Aquisição de veículos novos",
  description: "Compra definitiva dos veículos, que passam a integrar o patrimônio do órgão.",
  advantages: "Uso contínuo sem pagamento recorrente.",
  disadvantages: "Manutenção e depreciação por conta do órgão.",
  sourceReference: "https://pncp.gov.br/app/editais/46634499000190/2026/000000000000000000000000000000123",
}
const LOCACAO = {
  id: "p2",
  name: "Locação de veículos",
  description: "Uso dos veículos por prazo certo, com manutenção pela contratada.",
  advantages: "Substituição do veículo em caso de falha.",
  disadvantages: "Pagamento durante todo o contrato.",
  sourceReference: null,
}

for (const largura of [1280, 375]) {
  test(`propor, aceitar e escolher a solução do ETP 5 em ${largura}px`, async ({ page }) => {
    await page.setViewportSize({ width: largura, height: 900 })
    await comSessao(page)
    await comProcessoEDocumento(page)
    await page.route("**/api/v1/ai/status", (r) => r.fulfill({ json: { available: true } }))
    await page.route("**/api/v1/organizations/*/ai-budget", (r) =>
      r.fulfill({ json: { defined: true, available: true, limitAmount: 100, spentAmount: 1, remainingAmount: 99 } }),
    )
    await page.route(`${API}/documents/*`, (r) =>
      r.fulfill({
        json: {
          id: "5c4d3e2f-1111-4222-8333-444455556666",
          processId: processo.id,
          documentType: "ETP",
          currentVersion: 0,
          finalized: false,
          progress: 0,
          canGenerate: false,
          sections: [
            {
              sectionCode: "5",
              position: 5,
              title: "Levantamento de Mercado",
              legalBasis: "Art. 18, § 1º, V, Lei 14.133/21",
              hint: "Demonstre o que a seção pede.",
              required: false,
              content: "",
              resolved: false,
            },
          ],
          pendingRequiredSections: [],
          silentGaps: [],
          body: [],
        },
      }),
    )
    const recommendation = { name: COMPRA.name, reason: "O DFD descreve uso diário e permanente." }
    let propostas: object[] = []
    let cadastradas: Array<Record<string, unknown>> = []
    await page.route(`${API}/market-alternatives`, (r) => r.fulfill({ json: cadastradas }))
    await page.route(`${API}/market-alternatives/a1`, (r) => {
      cadastradas = [r.request().postDataJSON() as Record<string, unknown>].map((item) => ({ id: "a1", ...item }))
      return r.fulfill({ json: cadastradas[0] })
    })
    await page.route(`${API}/market-alternative-proposals`, (r) => {
      if (r.request().method() === "POST") propostas = [COMPRA, LOCACAO]
      return r.fulfill({ json: { proposals: propostas, recommendation: propostas.length ? recommendation : null } })
    })
    await page.route(`${API}/market-alternative-proposals/p1/accept`, (r) => {
      cadastradas = [{ ...COMPRA, id: "a1", selected: false }]
      propostas = [LOCACAO]
      return r.fulfill({ json: { proposals: propostas, recommendation } })
    })

    await page.goto(rota(`/processos/documento?id=${encodeURIComponent(processo.id)}&tipo=etp`))
    const quadro = page.getByRole("region", { name: "Alternativas Propostas pela IA" })
    await quadro.getByRole("button", { name: "Propor Alternativas com IA" }).click()
    const compra = quadro.getByRole("group", { name: COMPRA.name })
    await expect(compra.getByText("Recomendada pela IA")).toBeVisible()
    // Propor não cadastra nada.
    await expect(page.getByText("Nenhuma alternativa cadastrada.", { exact: false })).toBeVisible()

    if (PASTA) {
      await quadro.scrollIntoViewIfNeeded()
      await page.screenshot({ path: `${PASTA}/etp5-${largura}.png`, fullPage: true })
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
    const { violations } = await new AxeBuilder({ page }).include("main").analyze()
    expect(violations.map((v) => v.id)).toEqual([])

    await compra.getByRole("button", { name: /^Aceitar/ }).click()
    await expect(compra).toHaveCount(0)
    // A aceita entra sem ser a escolhida, mesmo sendo a recomendada.
    await expect(page.getByText(`${COMPRA.name} · Solução Escolhida`)).toHaveCount(0)
    await page.getByRole("button", { name: /Escolher Esta Solução/ }).click()
    await expect(page.getByText(`${COMPRA.name} · Solução Escolhida`)).toBeVisible()
  })
}
