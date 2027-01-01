import { expect, test, type Page } from "@playwright/test"

import { comProcessoEDocumento, comSessao, processo, rota } from "./api"

/**
 * O documento retificado fora (ADR-117 do back-end): da capa, o arquivo enviado vira uma revisão; a divisão é
 * conferida, a comparação mostra o que muda seção a seção, e a confirmação grava a versão seguinte como
 * retificação e gera os arquivos dela.
 */
const API = "**/api/v1"
const ROTA = `${API}/procurement-processes/*/documents/ETP/external-rectifications`
const TEXTO = "1. DESCRIÇÃO DA NECESSIDADE\nEntrega em 5 dias úteis."

async function comEtpNaV2(page: Page) {
  await comSessao(page)
  await comProcessoEDocumento(page)
  let versao = 2
  let revisoes: Record<string, unknown>[] = []
  const envios: string[] = []
  const comparacoes: unknown[] = []
  const confirmacoes: Record<string, unknown>[] = []
  const geracoes: number[] = []

  const documento = () => ({
    id: "5c4d3e2f-1111-4222-8333-444455556666",
    processId: processo.id,
    documentType: "ETP",
    currentVersion: versao,
    finalized: true,
    changedSinceVersion: false,
    rectificationRequired: false,
    progress: 100,
    canGenerate: true,
    sections: [
      {
        sectionCode: "1",
        position: 1,
        title: "Seção 1 do ETP",
        legalBasis: "Art. 18, § 1º, I, Lei 14.133/21",
        hint: "Demonstre o que a seção pede.",
        required: true,
        content: versao > 2 ? "Entrega em 5 dias úteis." : "Entrega em 15 dias.",
        dispensationJustification: null,
        resolved: true,
      },
    ],
    pendingRequiredSections: [],
    silentGaps: [],
    body: [],
  })
  const revisao = {
    documentType: "ETP",
    revision: 1,
    fileName: "ETP retificado.pdf",
    mediaType: "application/pdf",
    byteSize: 20_480,
    sha256: "0123456789abcdef".repeat(4),
    textAvailable: true,
    basedOnVersion: 2,
    attachedBy: "Maria Costa Andrade",
    attachedAt: "2026-12-17T10:00:00Z",
    appliedVersion: null,
    appliedBy: null,
    appliedAt: null,
  }

  // A capa sabe que o ETP foi gerado pela lista dos documentos gerados.
  await page.route(`${API}/generated-documents`, (r) =>
    r.fulfill({
      json: [
        {
          processId: processo.id,
          processNumber: processo.processNumber,
          processObject: processo.objectDescription,
          documentType: "ETP",
          documentVersion: versao,
          generatedAt: "2026-12-10T12:00:00-03:00",
          files: [],
        },
      ],
    }),
  )
  await page.route(`${API}/procurement-processes/*/documents/*`, (r) => r.fulfill({ json: documento() }))
  await page.route(`${API}/procurement-processes/*/documents/*/versions`, (r) => r.fulfill({ json: [] }))
  await page.route(`${API}/procurement-processes/*/documents/*/generations`, (r) => {
    if (r.request().method() !== "POST") return r.fulfill({ json: [] })
    geracoes.push(versao)
    return r.fulfill({
      json: { id: "g-3", documentVersion: versao, requestedAt: "2026-12-17T10:05:00Z", succeeded: true, files: [] },
    })
  })
  await page.route(ROTA, async (r) => {
    if (r.request().method() === "POST") {
      envios.push(r.request().headers()["content-type"] ?? "")
      revisoes = [revisao]
      return r.fulfill({ status: 201, json: revisao })
    }
    return r.fulfill({ json: revisoes })
  })
  await page.route(`${ROTA}/1/segmentation`, async (r) => {
    if (r.request().method() === "POST") {
      return r.fulfill({
        json: {
          documentType: "ETP",
          revision: 1,
          structureTitle: "Estudo Técnico Preliminar",
          text: TEXTO,
          sections: [],
          segments: [
            { kind: "SECTION", start: 0, end: TEXTO.length, block: 1, heading: "1. DESCRIÇÃO DA NECESSIDADE", sectionCode: "1" },
          ],
          documentSections: [{ code: "1", title: "Seção 1 do ETP", anchor: true, written: true }],
          warnings: [],
        },
      })
    }
    confirmacoes.push(r.request().postDataJSON() as Record<string, unknown>)
    versao = 3
    revisoes = [{ ...revisao, appliedVersion: 3, appliedBy: "Maria Costa Andrade", appliedAt: "2026-12-17T10:05:00Z" }]
    return r.fulfill({ json: documento() })
  })
  await page.route(`${ROTA}/1/comparison`, async (r) => {
    comparacoes.push(r.request().postDataJSON())
    await r.fulfill({
      json: {
        basedOnVersion: 2,
        nextVersion: 3,
        fileChangesSomething: true,
        sections: [
          {
            sectionCode: "1",
            title: "Seção 1 do ETP",
            status: "CHANGED_BY_FILE",
            versionText: "Entrega em 15 dias.",
            newText: "Entrega em 5 dias úteis.",
          },
        ],
        draftChanges: [],
      },
    })
  })
  return { envios, comparacoes, confirmacoes, geracoes }
}

test("da capa à v3: envia o arquivo, confere, compara e confirma a retificação", async ({ page }) => {
  const { envios, comparacoes, confirmacoes, geracoes } = await comEtpNaV2(page)

  await page.goto(rota(`/processos/detalhe?id=${processo.id}`))
  await page.getByRole("button", { name: /^Mais Opções ?: Estudo Técnico Preliminar/ }).click()
  await page.getByRole("button", { name: "Retificado Fora", exact: true }).click()
  await expect(page).toHaveURL(/\/processos\/retificado-fora\/?\?.*tipo=etp/)
  await expect(page.getByRole("heading", { name: "Retificado Fora: ETP" })).toBeVisible()

  await page.locator('input[type="file"]').setInputFiles({
    name: "ETP retificado.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.7"),
  })
  await page.getByRole("button", { name: "Enviar Arquivo" }).click()
  await expect(page.getByText("Arquivo guardado como a revisão 1. Confira a divisão abaixo.")).toBeVisible()
  expect(envios[0]).toMatch(/^multipart\/form-data/)

  await expect(page.getByRole("heading", { name: "Conferir a Divisão da Revisão 1" })).toBeVisible()
  await page.getByRole("button", { name: "Comparar com a v2" }).click()
  const comparacao = page.getByRole("region", { name: "Comparação e confirmação" })
  await expect(comparacao.getByText("1 seção muda na v3.")).toBeVisible()
  await expect(comparacao.getByLabel("Na v2")).toContainText("Entrega em 15 dias.")
  await expect(comparacao.getByLabel("Na v3")).toContainText("Entrega em 5 dias úteis.")
  expect(comparacoes).toEqual([{ choices: [{ block: 1, destination: "SECTION", sectionCode: "1" }] }])

  await page.getByText("Retificação: Erro material").click()
  await page.getByLabel("O que está sendo retificado").fill("Prazo de entrega corrigido.")
  await page.getByRole("button", { name: "Confirmar a v3" }).click()

  await expect.poll(() => confirmacoes.length).toBe(1)
  expect(confirmacoes[0]).toMatchObject({
    choices: [{ block: 1, destination: "SECTION", sectionCode: "1" }],
    rectificationKind: "MATERIAL_ERROR",
    rectificationDetail: "Prazo de entrega corrigido.",
  })
  expect(confirmacoes[0]).not.toHaveProperty("acceptDraftChanges")
  await expect.poll(() => geracoes).toEqual([3])
  await expect(page).toHaveURL(/\/documentos\/documento\/?\?.*gerado=1/)
})
