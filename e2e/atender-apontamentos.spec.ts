import { expect, test, type Page } from "@playwright/test"

import { comProcessoEDocumento, comSessao, processo, rota } from "./api"

/**
 * Atender apontamentos no editor (ADR-114 do back-end): o "Retificar" abre a seção com o item destacado, a IA revisa
 * o texto para os itens marcados, a diferença aparece antes de aplicar, salvar aceita a proposta e a tela oferece
 * marcar os itens como atendidos. A revisão que ficou sem decisão volta como diferença.
 */
const API = "**/api/v1"
const PARECER = "Parecer jurídico nº 9/2026 · Procuradoria"

function apontamento(id: string, posicao: number, mudanca: Record<string, unknown> = {}) {
  return {
    id,
    manifestationId: "m-1",
    position: posicao,
    summary: `Resumo do item ${posicao}`,
    excerpt: `trecho do item ${posicao}`,
    sourceRevision: 1,
    targetDocument: "ETP",
    targetSectionCode: "1",
    targetSectionTitle: "Descrição da Necessidade",
    conditionsProgress: false,
    origin: "MANUAL",
    status: "OPEN",
    statusLabel: "Aberto",
    version: 0,
    recordedBy: "Ana Souza",
    recordedAt: "2026-12-15T13:30:00Z",
    ...mudanca,
  }
}

async function comIa(page: Page) {
  await page.route(`${API}/ai/status`, (r) => r.fulfill({ json: { available: true } }))
  await page.route(`${API}/organizations/*/ai-budget`, (r) =>
    r.fulfill({ json: { defined: true, available: true, limitAmount: 100, spentAmount: 1, remainingAmount: 99 } }),
  )
}

/** Os itens do ETP: o 1 da seção, o 2 do documento e retido pela conferência. Marcar o 1 o resolve. */
async function comApontamentos(page: Page) {
  const resolvidos = new Set<string>()
  const atendimentos: { id: string; corpo: Record<string, unknown> }[] = []
  await page.route(`${API}/procurement-processes/*/documents/*/findings`, (r) =>
    r.fulfill({
      json: {
        findings: [
          {
            finding: apontamento(
              "a-1",
              1,
              resolvidos.has("a-1")
                ? { status: "ATTENDED", statusLabel: "Atendido", resolutionForm: "DOCUMENT_RECTIFICATION", resolutionFormLabel: "Retificação do documento", version: 1 }
                : {},
            ),
            manifestation: PARECER,
            readingCorrections: [],
          },
          {
            finding: apontamento("a-2", 2, { targetSectionCode: null, targetSectionTitle: null }),
            manifestation: PARECER,
            checkSituation: "ALREADY_IN_RECORD",
            holdBack: "A conferência diz que o documento pedido já está nos autos.",
            readingCorrections: [],
          },
        ],
      },
    }),
  )
  await page.route(`${API}/procurement-processes/*/findings/*/resolution`, async (r) => {
    const id = new URL(r.request().url()).pathname.split("/").at(-2) ?? ""
    atendimentos.push({ id, corpo: r.request().postDataJSON() as Record<string, unknown> })
    resolvidos.add(id)
    await r.fulfill({ json: apontamento(id, 1, { status: "ATTENDED", statusLabel: "Atendido", version: 1 }) })
  })
  return { atendimentos }
}

test("o Retificar leva à seção, a IA revisa os marcados e salvar oferece marcar como atendido", async ({ page }) => {
  await comSessao(page)
  await comProcessoEDocumento(page)
  await comIa(page)
  const { atendimentos } = await comApontamentos(page)
  const pedidos: Record<string, unknown>[] = []
  await page.route(`${API}/procurement-processes/*/documents/*/sections/*/ai-draft-with-sources`, async (r) => {
    pedidos.push(r.request().postDataJSON() as Record<string, unknown>)
    await r.fulfill({
      json: {
        documentType: "ETP",
        sectionCode: "1",
        content: "Necessidade descrita pela secretaria, com a memória de cálculo.",
        proposalId: "proposta-1",
        findingIds: ["a-1"],
        evidence: [],
        missingFacts: [],
        warnings: [],
        guidanceWarnings: [],
      },
    })
  })
  const gravacoes: Record<string, unknown>[] = []
  page.on("request", (pedido) => {
    if (pedido.method() === "PUT" && /\/documents\/ETP\/sections\/1$/.test(new URL(pedido.url()).pathname)) {
      gravacoes.push(pedido.postDataJSON() as Record<string, unknown>)
    }
  })

  await page.goto(rota(`/processos/documento?id=${encodeURIComponent(processo.id)}&tipo=etp&secao=1&apontamento=a-2`))
  const bloco = page.getByRole("region", { name: "Apontamentos desta seção" })
  await expect(bloco).toBeVisible()
  await expect(bloco.getByRole("checkbox", { name: /item 1$/ })).toBeChecked()
  await expect(bloco.getByRole("checkbox", { name: /item 2$/ })).not.toBeChecked()
  await expect(bloco.getByText(/Vem desmarcado: A conferência diz/)).toBeVisible()
  await expect(bloco.getByRole("button", { name: "Atender com IA" })).toHaveAccessibleDescription(/Escreva o texto/)

  await page.getByLabel("Descrição da Necessidade").fill("Necessidade descrita pela secretaria.")
  await bloco.getByRole("button", { name: "Atender com IA" }).click()

  await expect(bloco.getByRole("heading", { name: "Revisão da IA para atender" })).toBeVisible()
  await expect(bloco.locator("ins")).toContainText("com a memória de cálculo")
  expect(pedidos).toEqual([{ draft: "Necessidade descrita pela secretaria.", mode: "REVIEW", findingIds: ["a-1"] }])
  // O texto só muda ao aplicar.
  await expect(page.getByLabel("Descrição da Necessidade")).toHaveValue("Necessidade descrita pela secretaria.")

  await bloco.getByRole("button", { name: "Aplicar ao texto" }).click()
  await expect(page.getByLabel("Descrição da Necessidade")).toHaveValue(
    "Necessidade descrita pela secretaria, com a memória de cálculo.",
  )
  await page.getByRole("button", { name: /Salvar Rascunho/ }).click()

  await expect(bloco.getByText(/O texto salvo veio da revisão para atender o item/)).toBeVisible()
  expect(gravacoes.at(-1)).toMatchObject({ aiProposalId: "proposta-1" })
  await bloco.getByRole("button", { name: "Marcar como atendido" }).first().click()

  await expect(bloco.getByText(/O texto salvo veio/)).toBeHidden()
  await expect(bloco.getByText("Retificação do documento")).toBeVisible()
  expect(atendimentos).toEqual([
    { id: "a-1", corpo: expect.objectContaining({ form: "DOCUMENT_RECTIFICATION", attendedVersion: null }) },
  ])
})

test("a revisão que ficou sem decisão volta como diferença, e descartar a rejeita", async ({ page }) => {
  await comSessao(page)
  await comProcessoEDocumento(page)
  await comIa(page)
  await comApontamentos(page)
  await page.route(`${API}/procurement-processes/*/documents/*/sections/1/ai-proposal`, (r) =>
    r.fulfill({
      json: {
        documentType: "ETP",
        sectionCode: "1",
        content: "Texto revisado para atender o item 1.",
        proposalId: "proposta-2",
        findingIds: ["a-1"],
        evidence: [],
        missingFacts: [],
        warnings: [],
        guidanceWarnings: [],
      },
    }),
  )
  const rejeitadas: string[] = []
  await page.route(`${API}/procurement-processes/*/documents/*/sections/*/ai-proposals/*/reject`, async (r) => {
    rejeitadas.push(new URL(r.request().url()).pathname.split("/").at(-2) ?? "")
    await r.fulfill({ status: 204 })
  })

  await page.goto(rota(`/processos/documento?id=${encodeURIComponent(processo.id)}&tipo=etp`))
  const bloco = page.getByRole("region", { name: "Apontamentos desta seção" })
  await expect(bloco.getByRole("heading", { name: "Revisão da IA para atender" })).toBeVisible()
  await expect(page.getByText(/Recuperamos a revisão da IA para atender apontamentos/)).toBeVisible()
  // O campo continua com o texto salvo: a revisão espera Aplicar ou Descartar.
  await expect(page.getByLabel("Descrição da Necessidade")).toHaveValue("")

  await bloco.getByRole("button", { name: "Descartar" }).click()
  await expect(bloco.getByRole("heading", { name: "Revisão da IA para atender" })).toBeHidden()
  // A tela esconde a revisão antes de a recusa chegar ao servidor.
  await expect.poll(() => rejeitadas).toEqual(["proposta-2"])
})
