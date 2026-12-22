import { expect, test } from "@playwright/test"

import { comProcessoEDocumento, comSessao, processo, rota } from "./api"

/**
 * A base documental na redação (§159; ADR-143 do back-end): no processo com documentos de fora, o editor mostra o
 * painel com o que a IA consulta, busca e baixa; a primeira redação pede a ciência, refaz o pedido com ela e a seção
 * diz o que consultou. Sem a ciência, a redação para com o motivo.
 */
const API = "**/api/v1"

const tr = {
  key: "EXTERNAL_VERSION:TR:2",
  kind: "EXTERNAL_VERSION",
  origin: "TR, revisão 2 (vigente)",
  historical: false,
  textAvailable: true,
  fileName: "tr-r2.pdf",
  mediaType: "application/pdf",
  byteSize: 1024,
  documentType: "TR",
  revision: 2,
}
const anterior = { ...tr, key: "EXTERNAL_VERSION:TR:1", origin: "TR, revisão 1", historical: true, revision: 1 }

async function comBaseDocumental(page: import("@playwright/test").Page) {
  await comSessao(page)
  await comProcessoEDocumento(page)
  await page.route(`${API}/ai/status`, (r) => r.fulfill({ json: { available: true } }))
  await page.route(`${API}/organizations/*/ai-budget`, (r) =>
    r.fulfill({ json: { defined: true, available: true, limitAmount: 100, spentAmount: 1, remainingAmount: 99 } }),
  )
  let ciente = false
  const base = () => ({
    documents: [tr, anterior],
    token: "codigo-1",
    acknowledgementRequired: !ciente,
    ...(ciente ? { acknowledgedAt: "2026-12-20T12:00:00Z", acknowledgedBy: "Ana Souza" } : {}),
  })
  await page.route(`${API}/procurement-processes/*/documentary-base`, (r) => r.fulfill({ json: base() }))
  await page.route(`${API}/procurement-processes/*/documentary-base/search**`, (r) =>
    r.fulfill({ json: [{ document: tr, page: 3, excerpt: "o prazo de entrega é de 30 dias" }] }),
  )
  const ciencias: unknown[] = []
  await page.route(`${API}/procurement-processes/*/documentary-base/acknowledgement`, async (r) => {
    ciencias.push(r.request().postDataJSON())
    ciente = true
    await r.fulfill({ json: base() })
  })
  await page.route(`${API}/procurement-processes/*/documents/TR/external-versions/2/file`, (r) =>
    r.fulfill({
      body: "%PDF-1.7\n%%EOF",
      headers: {
        "Content-Type": "application/pdf",
        // A API é de outra origem: sem expor o cabeçalho, o navegador o esconde e vale o nome do arquivo.
        "Access-Control-Expose-Headers": "Content-Disposition",
        "Content-Disposition": 'attachment; filename="TR-r2.pdf"',
      },
    }),
  )
  const pedidos: number[] = []
  await page.route(`${API}/procurement-processes/*/documents/*/sections/*/ai-draft-with-sources`, async (r) => {
    pedidos.push(Date.now())
    if (!ciente) {
      await r.fulfill({
        status: 409,
        json: {
          status: 409,
          title: "Ciência pendente",
          detail: "Dê ciência dos documentos incorporados.",
          code: "DOCUMENTARY_BASE_ACKNOWLEDGEMENT_REQUIRED",
        },
      })
      return
    }
    await r.fulfill({
      json: {
        documentType: "ETP",
        sectionCode: "1",
        content: "Necessidade com entrega em 30 dias, como no TR vigente.",
        evidence: [{ source: "Documento incorporado", fact: "TR, revisão 2 (vigente), p. 3" }],
        missingFacts: [],
        warnings: [],
        guidanceWarnings: [],
      },
    })
  })
  return { ciencias, pedidos }
}

test("o painel lista, busca e baixa; a primeira redação pede a ciência, refaz e diz o que consultou", async ({ page }) => {
  const { ciencias, pedidos } = await comBaseDocumental(page)
  await page.goto(rota(`/processos/documento?id=${encodeURIComponent(processo.id)}&tipo=etp`))

  await page.getByRole("button", { name: "Documentos Incorporados (2)" }).click()
  const painel = page.getByRole("dialog", { name: "Documentos Incorporados" })
  await expect(painel.getByRole("listitem").filter({ hasText: "TR, revisão 1" })).toContainText("Histórico")
  await expect(painel.getByText(/pede a ciência antes da primeira redação/)).toBeVisible()

  await painel.getByRole("textbox", { name: "Buscar nos Documentos" }).fill("prazo de entrega")
  await painel.getByRole("button", { name: "Buscar" }).click()
  await expect(painel.getByRole("list", { name: "Achados da busca" })).toContainText("TR, revisão 2 (vigente), p. 3")

  const download = page.waitForEvent("download")
  await painel.getByRole("button", { name: "Baixar TR, revisão 2 (vigente)" }).click()
  expect((await download).suggestedFilename()).toBe("TR-r2.pdf")
  await page.keyboard.press("Escape")
  await expect(painel).toBeHidden()

  await page.getByRole("button", { name: "Gerar com IA" }).click()
  const ciencia = page.getByRole("dialog", { name: "Ciência dos Documentos Incorporados" })
  await expect(ciencia.getByRole("list", { name: "Documentos consultados" })).toContainText("TR, revisão 1")
  await ciencia.getByRole("button", { name: "Dar Ciência e Redigir" }).click()

  await expect(page.getByLabel("Descrição da Necessidade")).toHaveValue("Necessidade com entrega em 30 dias, como no TR vigente.")
  await expect(page.getByText("Consultou:")).toBeVisible()
  await expect(page.getByText(/TR, revisão 2 \(vigente\), p\. 3/)).toBeVisible()
  expect(ciencias).toEqual([{ token: "codigo-1" }])
  expect(pedidos).toHaveLength(2)

  // Com a ciência dada, o painel diz quem e quando, e a próxima redação não pergunta.
  await page.getByRole("button", { name: "Documentos Incorporados (2)" }).click()
  await expect(page.getByText(/Ciência dada por Ana Souza/)).toBeVisible()
})

test("sem a ciência, a redação para com o motivo e o texto fica como estava", async ({ page }) => {
  const { ciencias, pedidos } = await comBaseDocumental(page)
  await page.goto(rota(`/processos/documento?id=${encodeURIComponent(processo.id)}&tipo=etp`))

  await page.getByRole("button", { name: "Gerar com IA" }).click()
  await page.getByRole("dialog", { name: "Ciência dos Documentos Incorporados" }).getByRole("button", { name: "Cancelar" }).click()

  await expect(page.getByText("Sem a ciência dos documentos incorporados, a IA não redige esta seção.")).toBeVisible()
  await expect(page.getByLabel("Descrição da Necessidade")).toHaveValue("")
  expect(ciencias).toEqual([])
  expect(pedidos).toHaveLength(1)
})

test("o processo sem documento de fora não mostra o painel", async ({ page }) => {
  await comSessao(page)
  await comProcessoEDocumento(page)
  await page.goto(rota(`/processos/documento?id=${encodeURIComponent(processo.id)}&tipo=etp`))
  await expect(page.getByRole("button", { name: /Salvar e Avançar/ })).toBeVisible()
  await expect(page.getByRole("button", { name: /Documentos Incorporados/ })).toHaveCount(0)
})
