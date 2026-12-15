import { expect, test } from "@playwright/test"

import { processo, rota } from "./api"
import { naConferencia } from "./divisao"

/**
 * A conferência da divisão do documento feito fora (ADR-108 do back-end): cada
 * bloco do original ao lado do destino; confirmada, o texto vai ao rascunho.
 */
test("confere a divisão, cria a seção que faltava e abre o editor com o texto", async ({ page }) => {
  const confirmacoes = await naConferencia(page)
  await page.goto(rota(`/processos/conferir-divisao?id=${processo.id}&tipo=etp`))

  await expect(page.getByRole("heading", { name: "Conferir Divisão do ETP" })).toBeVisible()
  await expect(page.getByText("1 bloco sem destino")).toBeVisible()
  const preambulo = page.getByRole("listitem", { name: "Texto antes do primeiro título" })
  await expect(preambulo.getByText("Fica no registro da versão 0, fora do rascunho.")).toBeVisible()
  await expect(page.getByRole("listitem", { name: "1. DESCRIÇÃO DA NECESSIDADE" }).getByText("Achado em Seção 1 do ETP")).toBeVisible()

  const confirmar = page.getByRole("button", { name: "Confirmar Divisão" })
  await expect(confirmar).toBeDisabled()
  await page.getByRole("button", { name: "Destino de 5. DO FORO" }).click()
  await page.getByRole("option", { name: 'Criar seção "5. DO FORO"' }).click()
  await expect(page.getByRole("button", { name: "Posição da seção nova 5. DO FORO" })).toHaveText(/Seção 1 do ETP/)
  await expect(confirmar).toBeEnabled()
  await confirmar.click()

  await expect(page).toHaveURL(new RegExp(`/processos/documento/?\\?id=${processo.id}&tipo=etp$`))
  await expect(page.getByText("Divisão conferida. O texto do ETP está no rascunho.")).toBeVisible()
  expect(confirmacoes).toEqual([
    {
      replaceExisting: false,
      choices: [
        { block: 0, destination: "OUT" },
        { block: 1, destination: "SECTION", sectionCode: "1" },
        { block: 2, destination: "NEW_SECTION", anchorSectionCode: "1" },
      ],
    },
  ])
})

test("no celular, o original e o destino ficam um sobre o outro, sem rolagem lateral", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await naConferencia(page)
  await page.goto(rota(`/processos/conferir-divisao?id=${processo.id}&tipo=etp`))
  await expect(page.getByRole("heading", { name: "Conferir Divisão do ETP" })).toBeVisible()
  const largura = await page.evaluate(() => document.documentElement.scrollWidth)
  expect(largura).toBeLessThanOrEqual(375)
})
