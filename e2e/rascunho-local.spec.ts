import { expect, type Page, test } from "@playwright/test"

import { comProcessoEDocumento, comSessao, processo, rota } from "./api"

/**
 * O que foi digitado e não salvo sobrevive à atualização da página (§150): o
 * navegador pergunta antes de sair, e o texto volta com o aviso.
 */
test.use({ reducedMotion: "reduce" })

/** Atualiza a página aceitando a pergunta do navegador; diz se ela veio. */
async function atualizar(page: Page) {
  let perguntou = false
  const aceitar = (dialogo: { type: () => string; accept: () => Promise<void> }) => {
    if (dialogo.type() === "beforeunload") perguntou = true
    void dialogo.accept()
  }
  page.on("dialog", aceitar)
  await page.reload()
  page.off("dialog", aceitar)
  return perguntou
}

async function abrirEditor(page: Page) {
  await comSessao(page)
  await comProcessoEDocumento(page)
  await page.goto(rota(`/processos/documento?id=${encodeURIComponent(processo.id)}&tipo=etp`))
  const editor = page.getByLabel("Descrição da Necessidade")
  await expect(editor).toBeVisible()
  return editor
}

test("o texto da seção volta depois de atualizar; descartar volta ao salvo", async ({ page }) => {
  const editor = await abrirEditor(page)
  await editor.click()
  await page.keyboard.type("Necessidade digitada e não salva.")

  expect(await atualizar(page)).toBe(true)
  await expect(page.getByLabel("Descrição da Necessidade")).toHaveValue("Necessidade digitada e não salva.")
  await expect(page.getByText("Recuperamos o que você digitou aqui e não salvou.")).toBeVisible()

  await page.getByRole("button", { name: "Descartar o recuperado" }).click()
  await expect(page.getByLabel("Descrição da Necessidade")).toHaveValue("")
  await expect(page.getByText("Recuperamos o que você digitou aqui e não salvou.")).toHaveCount(0)
  expect(await atualizar(page)).toBe(false)
  await expect(page.getByLabel("Descrição da Necessidade")).toHaveValue("")
})

test("salvar apaga a cópia da aba: atualizar não pergunta e mostra o salvo, sem aviso", async ({ page }) => {
  const editor = await abrirEditor(page)
  await editor.click()
  await page.keyboard.type("Necessidade salva.")
  await page.getByRole("button", { name: /Salvar Rascunho/ }).click()
  await expect(page.getByRole("button", { name: /Salvo!/ })).toBeVisible()

  expect(await atualizar(page)).toBe(false)
  await expect(page.getByLabel("Descrição da Necessidade")).toHaveValue("Necessidade salva.")
  await expect(page.getByText("Recuperamos o que você digitou aqui e não salvou.")).toHaveCount(0)
})

test("trocar de seção salva o texto e o rascunho dela não volta", async ({ page }) => {
  const editor = await abrirEditor(page)
  await editor.click()
  await page.keyboard.type("Texto salvo na troca.")
  await page.getByRole("button", { name: /Seção 2 do ETP/ }).click()
  await expect(page.getByLabel("Descrição da Necessidade")).toHaveCount(0)

  expect(await atualizar(page)).toBe(false)
  await page.getByRole("button", { name: /Seção 1 do ETP/ }).click()
  await expect(page.getByLabel("Descrição da Necessidade")).toHaveValue("Texto salvo na troca.")
  await expect(page.getByText("Recuperamos o que você digitou aqui e não salvou.")).toHaveCount(0)
})

test("o digitado por cima da proposta da IA volta, e salvar ainda aceita a proposta (ADR-066)", async ({ page }) => {
  await comSessao(page)
  await comProcessoEDocumento(page)
  await page.route("**/api/v1/procurement-processes/*/documents/*/sections/1/ai-proposal", (r) =>
    r.fulfill({
      json: {
        documentType: "ETP",
        sectionCode: "1",
        content: "Texto da IA.",
        proposalId: "proposta-9",
        evidence: [],
        missingFacts: [],
        warnings: [],
        guidanceWarnings: [],
      },
    }),
  )
  const gravacoes: Record<string, unknown>[] = []
  page.on("request", (pedido) => {
    if (pedido.method() === "PUT" && /\/documents\/ETP\/sections\/1$/.test(new URL(pedido.url()).pathname)) {
      gravacoes.push(pedido.postDataJSON() as Record<string, unknown>)
    }
  })
  await page.goto(rota(`/processos/documento?id=${encodeURIComponent(processo.id)}&tipo=etp`))
  const editor = page.getByLabel("Descrição da Necessidade")
  // A proposta pendente volta sozinha, e o texto intocado dela não é cópia da aba.
  await expect(editor).toHaveValue("Texto da IA.")
  expect(await atualizar(page)).toBe(false)
  await expect(page.getByLabel("Descrição da Necessidade")).toHaveValue("Texto da IA.")
  await expect(page.getByText("Recuperamos o que você digitou aqui e não salvou.")).toHaveCount(0)

  await page.getByLabel("Descrição da Necessidade").click()
  await page.keyboard.press("End")
  await page.keyboard.type(" Revisado.")
  expect(await atualizar(page)).toBe(true)
  await expect(page.getByLabel("Descrição da Necessidade")).toHaveValue("Texto da IA. Revisado.")
  await expect(page.getByText("Recuperamos o que você digitou aqui e não salvou.")).toBeVisible()

  // Descartar o recuperado volta ao texto da IA, que segue à espera de salvar.
  await page.getByRole("button", { name: "Descartar o recuperado" }).click()
  await expect(page.getByLabel("Descrição da Necessidade")).toHaveValue("Texto da IA.")
  await page.getByLabel("Descrição da Necessidade").click()
  await page.keyboard.press("End")
  await page.keyboard.type(" Final.")
  expect(await atualizar(page)).toBe(true)
  await expect(page.getByLabel("Descrição da Necessidade")).toHaveValue("Texto da IA. Final.")

  await page.getByRole("button", { name: /Salvar Rascunho/ }).click()
  await expect.poll(() => gravacoes.length).toBe(1)
  expect(gravacoes[0]).toMatchObject({ content: "Texto da IA. Final.", aiProposalId: "proposta-9" })
})

test("a edição da capa volta aberta com o digitado; cancelar a apaga", async ({ page }) => {
  await comSessao(page)
  await comProcessoEDocumento(page)
  await page.goto(rota(`/processos/detalhe?id=${processo.id}`))
  await page.getByRole("button", { name: "Editar Dados" }).click()
  const campo = page.getByRole("textbox", { name: "Número do processo no órgão" })
  await campo.click()
  await page.keyboard.type("004321/2025")

  expect(await atualizar(page)).toBe(true)
  await expect(page.getByRole("textbox", { name: "Número do processo no órgão" })).toHaveValue("004321/2025")
  await expect(page.getByText("Recuperamos o que você digitou aqui e não salvou.")).toBeVisible()

  await page.getByRole("button", { name: "Cancelar" }).click()
  await expect(page.getByRole("button", { name: "Editar Dados" })).toBeVisible()
  expect(await atualizar(page)).toBe(false)
  await expect(page.getByRole("button", { name: "Editar Dados" })).toBeVisible()
  await expect(page.getByRole("textbox", { name: "Número do processo no órgão" })).toHaveCount(0)
})
