import { expect, test } from "@playwright/test"

import { processo, rota } from "./api"
import { comAvisos } from "./avisos"

/**
 * Os avisos sem IA (ADR-115 do back-end): a coerência fica na seção do editor,
 * e a etapa final lista os do texto e os de coerência. Ciente e Levar ao painel
 * respondem na hora, e nada trava a geração.
 */
test("a coerência aparece na seção do editor e o Ciente a tira", async ({ page }) => {
  const estado = await comAvisos(page)

  await page.goto(rota(`/processos/documento?id=${processo.id}&tipo=etp`))

  await expect(page.getByText(/Modalidade mudou nos dados do processo: era “Pregão Eletrônico”, agora “Concorrência”\./)).toBeVisible()
  await page.getByRole("button", { name: "Ciente" }).click()
  await expect(page.getByText(/Modalidade mudou/)).toHaveCount(0)
  expect(estado.pedidos).toEqual([
    expect.stringMatching(/^POST .*\/documents\/ETP\/coherence-notices\/7e6d5c4b-[^/]+\/acknowledge$/),
  ])
})

test("a etapa final lista os avisos, leva a pendência ao painel e segue gerando", async ({ page }) => {
  const estado = await comAvisos(page)

  await page.goto(rota(`/processos/documento?id=${processo.id}&tipo=etp&etapa=revisao`))

  await expect(page.getByRole("heading", { name: "Avisos do Texto (1)" })).toBeVisible()
  await expect(page.getByRole("heading", { name: "Avisos de Coerência (1)" })).toBeVisible()
  await expect(page.getByRole("heading", { name: "Avisos da Pesquisa de Preços (1)" })).toBeVisible()
  await expect(page.getByText(/ainda não confirmou, e o valor pode mudar/)).toBeVisible()
  await expect(page.getByText(/Pendência interna · Seção 1 do ETP: “Verificar com o setor de compras\.”/)).toBeVisible()

  await page.getByRole("button", { name: "Levar ao Painel" }).click()
  await expect(page.getByText("No Painel")).toBeVisible()
  await expect(page.getByText("Levado ao painel, em Pendências internas.")).toBeVisible()
  expect(estado.pedidos[0]).toMatch(/^POST .*\/documents\/ETP\/warnings\/1%3AINTERNAL_PENDING%3Aabc\/finding$/)

  await expect(page.getByRole("button", { name: /Finalizar e Gerar/ })).toBeEnabled()
})

test("da etapa final, o aviso de coerência abre a seção que cita o dado antigo", async ({ page }) => {
  await comAvisos(page)
  await page.goto(rota(`/processos/documento?id=${processo.id}&tipo=etp&etapa=revisao`))

  await page.getByRole("button", { name: "Ir para a Seção" }).click()

  await expect(page.getByRole("heading", { name: "Seção 1 do ETP", level: 2 })).toBeVisible()
  await expect(page.getByText(/Modalidade mudou nos dados do processo/)).toBeVisible()
})
