import AxeBuilder from "@axe-core/playwright"
import { expect, test } from "@playwright/test"

import { comDocumentoDe, comProcessoEDocumento, comSessao, processo, rota, salvarSemAvancar } from "./api"

/**
 * A revisão da IA na etapa final (§87, ADR-054 do back-end): a sugestão
 * aparece marcada sobre o texto da seção, e só entra se for aceita.
 */
const API = "**/api/v1"

test("a revisão marca a sugestão e grava só a aceita", async ({ page }) => {
  await comSessao(page)
  await comProcessoEDocumento(page)
  await page.route(`${API}/ai/status`, (r) => r.fulfill({ json: { available: true } }))
  const pedidos: unknown[] = []
  await page.route(`${API}/procurement-processes/*/documents/*/sections/*/ai-draft-with-sources`, async (r) => {
    pedidos.push(r.request().postDataJSON())
    await r.fulfill({
      json: {
        documentType: "ETP", sectionCode: "1",
        content: "Necessidade de 500 resmas descrita pela Secretaria de Educação.",
        missingFacts: ["Prazo de entrega"], warnings: ["O PCA não foi anexado."], evidence: [],
      },
    })
  })

  await page.goto(rota(`/processos/documento?id=${encodeURIComponent(processo.id)}&tipo=etp`))
  await page.getByLabel("Descrição da Necessidade").fill("Necessidade descrita pela secretaria.")
  await salvarSemAvancar(page)

  await page.getByRole("button", { name: /Revisão e Geração/ }).click()
  await page.getByRole("button", { name: "Revisar com IA" }).click()

  // Só a seção escrita vai à revisão, com o texto dela e o modo declarado.
  await expect(page.getByText(/1 com sugestão/)).toBeVisible()
  expect(pedidos).toEqual([{ draft: "Necessidade descrita pela secretaria.", mode: "REVIEW" }])
  await expect(page.locator("ins").filter({ hasText: "de 500 resmas" })).toBeVisible()

  // O que faltou à IA e os avisos vêm junto da sugestão (§199).
  await expect(page.getByText("Informações ausentes: Prazo de entrega")).toBeVisible()
  await expect(page.getByText("Avisos: O PCA não foi anexado.")).toBeVisible()

  const salvo = page.waitForRequest(
    (req) => req.method() === "PUT" && /\/sections\/1$/.test(new URL(req.url()).pathname),
  )
  await page.getByRole("button", { name: "Aceitar" }).click()
  // A revisão não registra proposta no servidor da API: só o texto é gravado.
  const corpo = (await salvo).postDataJSON() as Record<string, unknown>
  expect(corpo).toMatchObject({ content: "Necessidade de 500 resmas descrita pela Secretaria de Educação." })
  expect(corpo).not.toHaveProperty("aiProposalId")
  await expect(page.getByRole("button", { name: "Aceitar" })).toHaveCount(0)
})

test("no celular, aceitar uma seção marca a outra como desatualizada, e refazer é só dela (§199)", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await comSessao(page)
  await comProcessoEDocumento(page)
  await comDocumentoDe(page, "TR", "7", "Obrigações da Contratada")
  await page.route(`${API}/ai/status`, (r) => r.fulfill({ json: { available: true } }))
  const pedidos: string[] = []
  await page.route(`${API}/procurement-processes/*/documents/*/sections/*/ai-draft-with-sources`, async (r) => {
    const codigo = new URL(r.request().url()).pathname.split("/").at(-2)!
    pedidos.push(codigo)
    const prazo = codigo === "1" || pedidos.length > 2 ? 15 : 30
    const outra = codigo === "1" ? { sectionCode: "7", title: "Obrigações da Contratada" } : { sectionCode: "1", title: "Objeto" }
    await r.fulfill({
      json: {
        documentType: "TR", sectionCode: codigo, content: `Entregar em ${prazo} dias, conforme o pedido.`,
        sectionsRead: [{ document: "TR", hash: "h", partial: false, ...outra }],
      },
    })
  })

  const texto = page.getByRole("textbox").first()
  for (const [codigo, escrito] of [["1", "Entrega em 30 dias."], ["7", "Cumprir o prazo."]] as const) {
    await page.goto(rota(`/processos/documento?id=${encodeURIComponent(processo.id)}&tipo=tr&secao=${codigo}`))
    await texto.fill(escrito)
    await salvarSemAvancar(page)
  }
  await page.goto(rota(`/processos/documento?id=${encodeURIComponent(processo.id)}&tipo=tr&etapa=revisao`))
  await page.getByRole("button", { name: "Revisar com IA" }).click()
  const obrigacoes = page.getByRole("article").filter({ hasText: "Obrigações da Contratada" })
  await expect(obrigacoes.locator("ins").filter({ hasText: "30 dias" })).toBeVisible()
  await page.getByRole("button", { name: "Aceitar" }).first().click()

  await expect(obrigacoes.getByText("Desatualizada")).toBeVisible()
  await expect(obrigacoes.getByText(/^A IA leu .* antes da mudança\.$/)).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
  // A sugestão surge esmaecida por meio segundo: o contraste é medido com ela parada.
  await obrigacoes.evaluate((el) => Promise.all(el.getAnimations().map((animacao) => animacao.finished)))
  const { violations } = await new AxeBuilder({ page }).include("main").analyze()
  expect(violations.filter(({ impact }) => impact === "serious" || impact === "critical")).toEqual([])

  await obrigacoes.getByRole("button", { name: /^Refazer/ }).click()
  await expect(obrigacoes.locator("ins").filter({ hasText: "15 dias" })).toBeVisible()
  await expect(obrigacoes.getByText("Desatualizada")).toHaveCount(0)
  expect(pedidos).toEqual(["1", "7", "7"])
})
