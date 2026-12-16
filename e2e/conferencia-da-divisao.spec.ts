import { expect, test } from "@playwright/test"

import { processo, rota } from "./api"
import { CORTE_DO_CONTATO, comIaNaDivisao, naConferencia } from "./divisao"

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

test("a IA sugere o destino do que sobrou, com ciência; desfazer volta e confirmar leva os cortes (ADR-110)", async ({ page }) => {
  const confirmacoes = await naConferencia(page)
  const envios = await comIaNaDivisao(page)
  await page.goto(rota(`/processos/conferir-divisao?id=${processo.id}&tipo=etp`))

  const sugerir = page.getByRole("button", { name: "Sugerir com IA" })
  await expect(sugerir).toBeEnabled()
  await sugerir.click()
  await expect(page.getByRole("list", { name: "Dados pessoais em Texto antes do primeiro título" })).toContainText(
    "E-mail: compras@teste.gov.br",
  )
  // Sem a ciência, nada vai; o foro fica fora do envio.
  const enviar = page.getByRole("button", { name: "Enviar à IA" })
  await expect(enviar).toBeDisabled()
  await page.getByRole("checkbox", { name: "Enviar 5. DO FORO" }).uncheck()
  await page.getByRole("checkbox", { name: /Estou ciente/ }).check()
  await enviar.click()

  await expect(page.getByText("A IA sugeriu 3 destinos. Confira cada um antes de confirmar.")).toBeVisible()
  expect(envios).toEqual([{ excludedBlocks: [2], acknowledged: true }])
  const foro = page.getByRole("listitem", { name: "5. DO FORO" })
  await expect(foro.getByText("Sugerido pela IA")).toBeVisible()
  await expect(foro.getByText("IA: Cláusula de foro.")).toBeVisible()
  await expect(page.getByRole("listitem", { name: "Texto antes do primeiro título (parte 2)" })).toContainText(
    "Contato: compras@teste.gov.br",
  )

  // Desfazer volta ao que era: o foro sem destino e o preâmbulo inteiro.
  await page.getByRole("button", { name: "Desfazer Sugestões da IA" }).click()
  await expect(page.getByText("1 bloco sem destino")).toBeVisible()
  await expect(page.getByRole("listitem", { name: "Texto antes do primeiro título" })).toBeVisible()

  await sugerir.click()
  await page.getByRole("checkbox", { name: /Estou ciente/ }).check()
  await page.getByRole("button", { name: "Enviar à IA" }).click()
  await expect(page.getByText("Sugerido pela IA")).toHaveCount(3)
  await page.getByRole("button", { name: "Confirmar Divisão" }).click()

  await expect(page).toHaveURL(new RegExp(`/processos/documento/?\\?id=${processo.id}&tipo=etp$`))
  expect(confirmacoes).toEqual([
    {
      replaceExisting: false,
      choices: [
        { block: 0, destination: "OUT" },
        { block: 0, start: CORTE_DO_CONTATO, destination: "OUT" },
        { block: 1, destination: "SECTION", sectionCode: "1" },
        { block: 2, destination: "SECTION", sectionCode: "2" },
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
