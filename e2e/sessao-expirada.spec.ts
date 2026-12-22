import { expect, test } from "@playwright/test"

import { comSessao, rota, semSessao } from "./api"

/**
 * A sessão que cai é avisada no login também depois de atualizar a página
 * (achado 23 da auditoria de 17/12/2026): antes, o aviso só vinha quando a
 * renovação falhava com a tela aberta.
 */
const AVISO = "Sua sessão expirou. Entre novamente para continuar."

test("atualizar com a sessão já revogada leva ao login com o aviso", async ({ page }) => {
  await comSessao(page)
  await page.goto(rota("/processos"))
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible()

  // A sessão é revogada no servidor enquanto a página está aberta; a pessoa atualiza.
  await semSessao(page)
  await page.reload()

  await expect(page).toHaveURL(/\/login/)
  await expect(page.getByText(AVISO)).toBeVisible()
})

test("quem só abriu o sistema, sem sessão nesta aba, não vê o aviso", async ({ page }) => {
  await semSessao(page)
  await page.goto(rota("/processos"))

  await expect(page).toHaveURL(/\/login/)
  await expect(page.getByRole("heading", { name: "Acesse sua conta" })).toBeVisible()
  await expect(page.getByText(AVISO)).toHaveCount(0)
})

test("depois do Sair, atualizar o login não mostra o aviso", async ({ page }) => {
  await comSessao(page)
  await page.goto(rota("/processos"))
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible()
  expect(await page.evaluate(() => window.sessionStorage.getItem("geradocs:sessao-na-aba"))).toBe("1")

  // O servidor invalida o cookie no logout: dali em diante a renovação é recusada.
  await semSessao(page)
  await page.getByRole("button", { name: "Abrir menu do usuário" }).click()
  await page.getByRole("button", { name: "Sair da conta" }).click()
  await expect(page).toHaveURL(/\/login\/?$/)
  await expect(page.getByText(AVISO)).toHaveCount(0)
  expect(await page.evaluate(() => window.sessionStorage.getItem("geradocs:sessao-na-aba"))).toBeNull()

  await page.reload()

  await expect(page.getByRole("heading", { name: "Acesse sua conta" })).toBeVisible()
  await expect(page.getByText(AVISO)).toHaveCount(0)
})
