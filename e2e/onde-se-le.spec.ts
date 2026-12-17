import { expect, test, type Page } from "@playwright/test"

import { comProcessoEDocumento, comSessao, processo, rota } from "./api"

/**
 * "Onde se lê, leia-se" (ADR-116 do back-end): no editor, o item com o par troca o texto literal sem IA, com a diferença
 * antes de aplicar e o Desfazer depois; na etapa final, "Atender Apontamentos" percorre só as seções apontadas. Nos
 * dois, salvar oferece marcar o item como atendido.
 */
const API = "**/api/v1"
const PARECER = "Parecer jurídico nº 9/2026 · Procuradoria"

function apontamento(id: string, posicao: number, mudanca: Record<string, unknown> = {}) {
  return {
    id,
    manifestationId: "m-1",
    position: posicao,
    summary: "Trocar o prazo de entrega",
    excerpt: "Onde se lê: 30 dias. Leia-se: 60 dias.",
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

/** O item 1 com o par; o servidor troca "30 dias" por "60 dias" quando acha uma vez só. Marcar o resolve. */
async function comOndeSeLe(page: Page) {
  const resolvidos = new Set<string>()
  const trocas: Record<string, unknown>[] = []
  const atendimentos: string[] = []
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
            readingCorrections: [{ where: "30 dias", read: "60 dias" }],
          },
        ],
      },
    }),
  )
  await page.route(`${API}/procurement-processes/*/documents/*/sections/*/reading-corrections`, async (r) => {
    const corpo = r.request().postDataJSON() as { draft: string; findingIds: string[] }
    trocas.push(corpo)
    const vezes = corpo.draft.split("30 dias").length - 1
    await r.fulfill({
      json:
        vezes === 1
          ? { content: corpo.draft.replace("30 dias", "60 dias"), appliedFindingIds: ["a-1"], refused: [] }
          : {
              content: corpo.draft,
              appliedFindingIds: [],
              refused: [{ findingId: "a-1", item: `${PARECER}, item 1`, reason: `O trecho "30 dias" aparece ${vezes} vezes na seção. Troque à mão no lugar certo.` }],
            },
    })
  })
  await page.route(`${API}/procurement-processes/*/findings/*/resolution`, async (r) => {
    const id = new URL(r.request().url()).pathname.split("/").at(-2) ?? ""
    atendimentos.push(id)
    resolvidos.add(id)
    await r.fulfill({ json: apontamento(id, 1, { status: "ATTENDED", statusLabel: "Atendido", version: 1 }) })
  })
  return { trocas, atendimentos }
}

function gravacoesDaSecao(page: Page) {
  const gravacoes: Record<string, unknown>[] = []
  page.on("request", (pedido) => {
    if (pedido.method() === "PUT" && /\/documents\/ETP\/sections\/1$/.test(new URL(pedido.url()).pathname)) {
      gravacoes.push(pedido.postDataJSON() as Record<string, unknown>)
    }
  })
  return gravacoes
}

test("no editor, a troca literal mostra a diferença, aplica, desfaz e salvar oferece marcar", async ({ page }) => {
  await comSessao(page)
  await comProcessoEDocumento(page)
  const { trocas, atendimentos } = await comOndeSeLe(page)
  const gravacoes = gravacoesDaSecao(page)

  await page.goto(rota(`/processos/documento?id=${encodeURIComponent(processo.id)}&tipo=etp&secao=1`))
  const bloco = page.getByRole("region", { name: "Apontamentos desta seção" })
  const campo = page.getByLabel("Descrição da Necessidade")

  // Duas vezes no texto: o servidor recusa, e o motivo aparece.
  await campo.fill("Entrega em 30 dias, garantia de 30 dias.")
  await bloco.getByRole("button", { name: "Aplicar Onde se Lê" }).click()
  await expect(page.getByText(/aparece 2 vezes na seção/)).toBeVisible()
  await expect(bloco.getByRole("heading", { name: "Troca do Onde se Lê" })).toHaveCount(0)

  await campo.fill("Entrega em 30 dias a contar da ordem.")
  await bloco.getByRole("button", { name: "Aplicar Onde se Lê" }).click()
  await expect(bloco.getByRole("heading", { name: "Troca do Onde se Lê" })).toBeVisible()
  await expect(bloco.locator("ins")).toContainText("60")
  await expect(bloco.locator("del")).toContainText("30")
  expect(trocas.at(-1)).toEqual({ draft: "Entrega em 30 dias a contar da ordem.", findingIds: ["a-1"] })
  // O texto só muda ao aplicar.
  await expect(campo).toHaveValue("Entrega em 30 dias a contar da ordem.")

  await bloco.getByRole("button", { name: "Aplicar ao texto" }).click()
  await expect(campo).toHaveValue("Entrega em 60 dias a contar da ordem.")
  await expect(page.getByText("Preenchido com:")).toBeVisible()
  await page.getByRole("button", { name: "Desfazer" }).click()
  await expect(campo).toHaveValue("Entrega em 30 dias a contar da ordem.")

  await bloco.getByRole("button", { name: "Aplicar Onde se Lê" }).click()
  await bloco.getByRole("button", { name: "Aplicar ao texto" }).click()
  await expect(campo).toHaveValue("Entrega em 60 dias a contar da ordem.")
  await page.getByRole("button", { name: /Salvar Rascunho/ }).click()

  await expect(bloco.getByText(/O texto salvo veio da revisão para atender o item/)).toBeVisible()
  // A troca literal não é proposta de IA (ADR-066): a gravação vai sem ela.
  expect(gravacoes.at(-1)).toMatchObject({ content: "Entrega em 60 dias a contar da ordem." })
  expect(gravacoes.at(-1)).not.toHaveProperty("aiProposalId")
  await bloco.getByRole("button", { name: "Marcar como atendido" }).first().click()
  await expect(bloco.getByText("Retificação do documento")).toBeVisible()
  expect(atendimentos).toEqual(["a-1"])
})

test("na etapa final, Atender Apontamentos troca o literal da seção apontada e aceitar oferece marcar", async ({ page }) => {
  await comSessao(page)
  await comProcessoEDocumento(page)
  const { trocas, atendimentos } = await comOndeSeLe(page)
  const gravacoes = gravacoesDaSecao(page)

  await page.goto(rota(`/processos/documento?id=${encodeURIComponent(processo.id)}&tipo=etp`))
  await page.getByLabel("Descrição da Necessidade").fill("Entrega em 30 dias a contar da ordem.")
  await page.getByRole("button", { name: /Salvar Rascunho/ }).click()
  await expect.poll(() => gravacoes.length).toBe(1)

  await page.getByRole("button", { name: /Revisão e Geração/ }).click()
  await page.getByRole("button", { name: "Atender Apontamentos" }).click()

  await expect(page.getByText(/1 com sugestão/)).toBeVisible()
  expect(trocas).toEqual([{ draft: "Entrega em 30 dias a contar da ordem.", findingIds: ["a-1"] }])
  await expect(page.getByText(`Trocado pelo Onde se Lê: ${PARECER}, item 1`)).toBeVisible()
  await expect(page.locator("ins").filter({ hasText: "60" })).toBeVisible()

  await page.getByRole("button", { name: "Aceitar" }).click()
  await expect.poll(() => gravacoes.length).toBe(2)
  expect(gravacoes.at(-1)).toMatchObject({ content: "Entrega em 60 dias a contar da ordem." })
  expect(gravacoes.at(-1)).not.toHaveProperty("aiProposalId")

  await expect(page.getByText(/O texto salvo veio da revisão para atender o item/)).toBeVisible()
  await page.getByRole("button", { name: "Marcar como atendido" }).click()
  await expect.poll(() => atendimentos).toEqual(["a-1"])
  // Resolvido, o modo não tem mais o que atender.
  await expect(page.getByRole("button", { name: "Atender Apontamentos" })).toHaveCount(0)
})
