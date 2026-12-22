import { expect, type Page, type Route, test } from "@playwright/test"

import { comProcessoEDocumento, comSessao, processo, rota, salvarSemAvancar, semSessao } from "./api"

/**
 * O editor sem "Salvar Rascunho" (§163): Ctrl+S salva sem avançar, e sair do
 * editor grava o que ficou por salvar. Voltar mostra sempre o texto novo.
 */
test.use({ reducedMotion: "reduce" })

const SECAO = "**/api/v1/procurement-processes/*/documents/*/sections/*"

async function abrirEditor(page: Page) {
  await comSessao(page)
  await comProcessoEDocumento(page)
  await page.goto(rota(`/processos/documento?id=${encodeURIComponent(processo.id)}&tipo=etp`))
  await expect(page.getByLabel("Descrição da Necessidade")).toBeVisible()
}

/** Conta as gravações da seção; `antes` pode segurá-las ou recusá-las. */
async function comGravacoes(page: Page, antes?: (r: Route) => Promise<boolean>) {
  const textos: string[] = []
  await page.route(SECAO, async (r) => {
    textos.push((r.request().postDataJSON() as { content: string }).content)
    if (antes && (await antes(r))) return
    await r.fallback()
  })
  return textos
}

const campo = (page: Page) => page.getByLabel("Descrição da Necessidade")
const estado = (page: Page) => page.getByRole("main").locator('[role="status"][title]')
const irPara = (page: Page, nome: string) =>
  page.getByRole("navigation", { name: "Menu principal" }).getByRole("link", { name: nome }).click()

test("não há Orientações nem Salvar Rascunho; o estado do salvamento diz em que pé está", async ({ page }) => {
  await abrirEditor(page)
  const textos = await comGravacoes(page)
  await expect(page.getByRole("button", { name: /Orientações|Salvar Rascunho/ })).toHaveCount(0)
  await expect(estado(page)).toHaveText("")

  await campo(page).fill("Necessidade um.")
  await expect(estado(page)).toHaveText("Alterações por salvar")
  await salvarSemAvancar(page)
  // Salvou e ficou na mesma seção.
  await expect(campo(page)).toHaveValue("Necessidade um.")

  // Sem mudança, o atalho não regrava.
  await page.keyboard.press("ControlOrMeta+s")
  await page.waitForTimeout(300)
  expect(textos).toEqual(["Necessidade um."])
})

test("sair do editor grava, e voltar mostra o texto novo, sem nada por salvar", async ({ page }) => {
  await abrirEditor(page)
  const textos = await comGravacoes(page)
  await campo(page).fill("Texto um.")
  await salvarSemAvancar(page)
  await campo(page).fill("Texto dois.")

  await irPara(page, "Documentos")
  await expect(page.getByRole("heading", { level: 1, name: "Documentos Gerados" })).toBeVisible()
  await expect.poll(() => textos).toEqual(["Texto um.", "Texto dois."])

  await page.goBack()
  await expect(campo(page)).toHaveValue("Texto dois.")
  await expect(estado(page)).toHaveText("")
  await expect(page.getByText("Recuperamos o que você digitou aqui e não salvou.")).toHaveCount(0)

  // Sair de novo sem mexer não grava o texto antigo por cima do novo.
  await irPara(page, "Documentos")
  await page.waitForTimeout(300)
  expect(textos).toEqual(["Texto um.", "Texto dois."])
})

test("voltar antes de a gravação responder também termina com o texto novo", async ({ page }) => {
  await abrirEditor(page)
  let soltar = () => {}
  const liberada = new Promise<void>((resolve) => (soltar = resolve))
  const textos = await comGravacoes(page, async () => {
    await liberada
    return false
  })
  await campo(page).fill("Texto da saída.")
  await irPara(page, "Documentos")
  await expect(page.getByRole("heading", { level: 1, name: "Documentos Gerados" })).toBeVisible()
  await page.goBack()
  await expect(campo(page)).toHaveValue("Texto da saída.")
  soltar()
  await expect(estado(page)).toHaveText("")
  await expect(campo(page)).toHaveValue("Texto da saída.")
  expect(new Set(textos)).toEqual(new Set(["Texto da saída."]))
})

test("sair logo depois de Salvar e Avançar não manda o mesmo texto outra vez", async ({ page }) => {
  await abrirEditor(page)
  let soltar = () => {}
  const liberada = new Promise<void>((resolve) => (soltar = resolve))
  const textos = await comGravacoes(page, async () => {
    await liberada
    return false
  })
  await campo(page).fill("Seção pronta.")
  await page.getByRole("button", { name: /Salvar e Avançar/ }).click()
  await irPara(page, "Documentos")
  await expect(page.getByRole("heading", { level: 1, name: "Documentos Gerados" })).toBeVisible()
  soltar()
  await page.waitForTimeout(300)
  expect(textos).toEqual(["Seção pronta."])
})

test("a gravação da saída que falha não perde o texto: ele volta com o aviso", async ({ page }) => {
  await abrirEditor(page)
  let falhar = true
  await comGravacoes(page, async (r) => {
    if (!falhar) return false
    await r.fulfill({ status: 503, contentType: "application/problem+json", body: JSON.stringify({ detail: "Fora do ar." }) })
    return true
  })
  await campo(page).fill("Texto que não chegou.")
  await irPara(page, "Documentos")
  await expect(page.getByRole("heading", { level: 1, name: "Documentos Gerados" })).toBeVisible()
  await page.waitForTimeout(300)

  await page.goBack()
  await expect(page.getByText("Recuperamos o que você digitou aqui e não salvou.")).toBeVisible()
  await expect(campo(page)).toHaveValue("Texto que não chegou.")
  falhar = false
  await salvarSemAvancar(page)
})

test("Sair da conta grava o texto por salvar antes de encerrar a sessão", async ({ page }) => {
  await abrirEditor(page)
  const ordem: string[] = []
  page.on("request", (pedido) => {
    if (pedido.method() === "PUT" && pedido.url().includes("/sections/")) ordem.push("gravou")
    if (pedido.url().endsWith("/auth/logout") && pedido.method() === "POST") ordem.push("saiu")
  })
  // O servidor invalida o cookie no logout: dali em diante a renovação é recusada.
  await page.route("**/api/v1/auth/logout", async (r) => {
    await semSessao(page)
    await r.fulfill({ status: 204, body: "" })
  })
  await campo(page).fill("Última frase do dia.")
  await page.getByRole("button", { name: "Abrir menu do usuário" }).click()
  await page.getByRole("button", { name: "Sair da conta" }).click()
  await expect(page).toHaveURL(/\/login\/?$/)
  expect(ordem).toEqual(["gravou", "saiu"])
  await expect(page.getByText("Sua sessão expirou.")).toHaveCount(0)
})
