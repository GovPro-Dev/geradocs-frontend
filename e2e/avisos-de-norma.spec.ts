import { expect, test } from "@playwright/test"

import { comProcessoEDocumento, comSessao, processo, rota } from "./api"

const TEXTO = "A contratação direta se fundamenta no art. 75, II, da Lei nº 14.133/2021."

const AVISO = {
  id: "9a8b7c6d-1111-4222-8333-444455556666",
  source: "GENERAL_REGULATION",
  regulationLabel: "Lei nº 14.133/2021",
  provision: "art. 75, II",
  change: "ALTERED",
  before: "II - para contratação que envolva valores inferiores a R$ 50.000,00;",
  after: "II - para contratação que envolva valores inferiores a R$ 60.000,00;",
  amendedBy: "Lei nº 15.299, de 2026",
  validFrom: "2026-12-10",
}

/** O ETP com a seção 1 citando o art. 75, II, e o aviso de que ele mudou; manter tira o aviso. */
async function comAviso(page: import("@playwright/test").Page) {
  await comProcessoEDocumento(page)
  let mantido: string | undefined
  const documento = () => ({
    id: "5c4d3e2f-1111-4222-8333-444455556666",
    processId: processo.id,
    documentType: "ETP",
    currentVersion: 0,
    finalized: false,
    progress: 50,
    canGenerate: true,
    sections: [
      {
        sectionCode: "1",
        position: 1,
        title: "Seção 1 do ETP",
        legalBasis: "Art. 18, § 1º, I, Lei 14.133/21",
        hint: "Demonstre o que a seção pede.",
        required: true,
        content: TEXTO,
        resolved: true,
        origin: "AD_HOC",
        regulationNotices: mantido ? [] : [AVISO],
      },
    ],
    pendingRequiredSections: [],
    silentGaps: [],
    body: [{ sectionCode: "1", title: "Seção 1 do ETP", text: TEXTO, dispensed: false }],
  })
  await page.route("**/api/v1/procurement-processes/*/documents/*", (r) => r.fulfill({ json: documento() }))
  await page.route("**/api/v1/procurement-processes/*/documents/*/sections/*/regulation-notices/*/kept", async (r) => {
    mantido = `${r.request().method()} ${new URL(r.request().url()).pathname}`
    await r.fulfill({ json: documento() })
  })
  return () => mantido
}

/**
 * O aviso de norma alterada (ADR-100 do back-end): o painel do processo conta,
 * a seção diz o que mudou e deixa comparar, retificar ou manter. Nada trava.
 */
test("o painel conta o aviso e a seção compara, leva ao texto e mantém como está", async ({ page }) => {
  await comSessao(page)
  const mantido = await comAviso(page)

  await page.goto(rota(`/processos/detalhe?id=${processo.id}`))
  // ETP e TR vêm do mesmo dublê: os dois cartões contam o aviso.
  await expect(page.getByText("1 aviso de norma alterada").first()).toBeVisible()

  await page.goto(rota(`/processos/documento?id=${processo.id}&tipo=etp`))
  await expect(
    page.getByText(
      "O art. 75, II, citado nesta seção, teve a redação alterada pela Lei nº 15.299, de 2026, vigente desde 10/12/2026.",
    ),
  ).toBeVisible()

  await page.getByRole("button", { name: "Comparar Redações" }).click()
  await expect(page.getByText("Redação Anterior")).toBeVisible()
  await expect(page.getByText(AVISO.before)).toBeVisible()
  await expect(page.getByText(AVISO.after)).toBeVisible()

  await page.getByRole("button", { name: "Retificar a Seção" }).click()
  await expect(page.getByPlaceholder("Preencha o conteúdo desta seção...")).toBeFocused()

  await page.getByRole("button", { name: "Manter Como Está" }).click()
  await expect(page.getByText("Seção mantida como está. A decisão ficou na trilha do processo.")).toBeVisible()
  await expect(page.getByText(/citado nesta seção/)).toHaveCount(0)
  expect(mantido()).toMatch(/^PUT .*\/documents\/ETP\/sections\/1\/regulation-notices\/9a8b7c6d-[^/]+\/kept$/)
})
