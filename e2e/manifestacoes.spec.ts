import { expect, type Page, test } from "@playwright/test"

import { comProcessoEDocumento, comSessao, processo, rota } from "./api"

/**
 * As manifestações do processo (ADR-111 do back-end): o cartão no detalhe
 * conta os apontamentos abertos, o encerramento pede justificativa quando há
 * algum, e a página registra e atende cada item sem nenhuma IA.
 */
const API = "**/api/v1"
const SHA = "0123456789abcdef".repeat(4)
const TEXTO = "PARECER JURÍDICO Nº 471/2025\nRecomenda-se a inclusão da justificativa\ndo quantitativo estimado."

function manifestacao(extra: Record<string, unknown> = {}) {
  return {
    id: "m-1",
    kind: "LEGAL_OPINION",
    kindLabel: "Parecer jurídico",
    issuer: "Procuradoria Municipal",
    issuerNumber: "471/2025",
    issuedOn: "2025-12-01",
    label: "Parecer jurídico nº 471/2025 · Procuradoria Municipal",
    version: 1,
    currentFile: {
      revision: 1,
      current: true,
      fileName: "parecer-471.pdf",
      mediaType: "application/pdf",
      byteSize: 91_204,
      sha256: SHA,
      textAvailable: true,
      transcribed: false,
      attachedBy: "Maria Costa Andrade",
      attachedAt: "2026-12-15T13:00:00Z",
    },
    openFindings: 2,
    openConditioningFindings: 1,
    totalFindings: 2,
    createdBy: "Maria Costa Andrade",
    createdAt: "2026-12-15T13:00:00Z",
    excluded: false,
    ...extra,
  }
}

function apontamento(extra: Record<string, unknown> = {}) {
  return {
    id: "ap-1",
    manifestationId: "m-1",
    position: 1,
    summary: "Incluir a memória de cálculo do quantitativo",
    excerpt: "justificativa do quantitativo estimado",
    sourceRevision: 1,
    conditionsProgress: true,
    origin: "MANUAL",
    status: "OPEN",
    statusLabel: "Aberto",
    version: 0,
    recordedBy: "Maria Costa Andrade",
    recordedAt: "2026-12-15T13:30:00Z",
    ...extra,
  }
}

/** O processo com os obrigatórios gerados: o que sobra para cobrar no encerramento são os apontamentos. */
async function comTudoGerado(page: Page) {
  await page.route(`${API}/generated-documents`, (r) =>
    r.fulfill({
      json: ["COTACAO", "ETP", "MAPA", "TR", "EDITAL", "AVISO", "CONTRATO"].map((documentType) => ({
        processId: processo.id,
        processNumber: processo.processNumber,
        processObject: processo.objectDescription,
        documentType,
        documentVersion: 1,
        generatedAt: "2026-12-13T01:30:00Z",
        files: [],
      })),
    }),
  )
}

async function comManifestacoes(page: Page, lista: unknown[]) {
  await page.route(`${API}/procurement-processes/*/manifestations`, (r) => r.fulfill({ json: lista }))
}

test.describe("no detalhe do processo", () => {
  test("o cartão soma os abertos e leva às manifestações", async ({ page }) => {
    await comSessao(page)
    await comProcessoEDocumento(page)
    await comManifestacoes(page, [
      manifestacao(),
      manifestacao({ id: "m-2", openFindings: 1, openConditioningFindings: 0 }),
      manifestacao({ id: "m-3", excluded: true, openFindings: 4 }),
    ])
    await page.goto(rota(`/processos/detalhe?id=${processo.id}`))

    await expect(page.getByRole("heading", { name: "Manifestações" })).toBeVisible()
    await expect(page.getByText("3 apontamentos abertos", { exact: true })).toBeVisible()
    // Com documento por gerar, a ajuda do encerramento cobra os dois.
    await expect(page.locator("#ajuda-encerrar")).toContainText(", e há 3 apontamentos abertos. Encerrar exige justificativa.")
    await expect(page.getByText("1 condiciona o seguimento")).toBeVisible()
    await expect(page.getByText("2 manifestações.")).toBeVisible()
    await page.getByRole("link", { name: "Abrir Manifestações" }).click()
    await expect(page).toHaveURL(/\/processos\/manifestacoes\/?\?id=/)
    await expect(page.getByRole("heading", { name: "Manifestações do Processo" })).toBeVisible()
  })

  test("com os documentos gerados e apontamento aberto, encerrar pede justificativa", async ({ page }) => {
    await comSessao(page)
    await comProcessoEDocumento(page)
    await comTudoGerado(page)
    await comManifestacoes(page, [manifestacao()])
    let enviado: unknown = null
    await page.route(`${API}/procurement-processes/*/closure`, async (r) => {
      enviado = r.request().postDataJSON()
      await r.fulfill({ json: { ...processo, status: "CLOSED" } })
    })
    await page.goto(rota(`/processos/detalhe?id=${processo.id}`))

    await expect(page.getByText(/Obrigatórios gerados, com 2 apontamentos abertos\. Encerrar exige justificativa\./)).toBeVisible()
    await page.getByRole("button", { name: "Encerrar Processo" }).click()
    const dialogo = page.getByRole("dialog", { name: /Encerrar processo com pendências/ })
    await expect(dialogo).toBeVisible()
    await expect(dialogo.getByText("Há 2 apontamentos de manifestação ainda abertos.")).toBeVisible()
    await expect(dialogo.getByText(/Falta gerar|Faltam gerar/)).toHaveCount(0)

    await page.getByRole("textbox", { name: /Justificativa/ }).fill("O controle interno dispensou o item 2.")
    await dialogo.getByRole("button", { name: "Encerrar mesmo assim" }).click()
    await expect(dialogo).toBeHidden()
    expect(enviado).toEqual({ justification: "O controle interno dispensou o item 2." })
  })

  test("sem pendência nem apontamento aberto, encerra sem pedir nada", async ({ page }) => {
    await comSessao(page)
    await comProcessoEDocumento(page)
    await comTudoGerado(page)
    await comManifestacoes(page, [manifestacao({ openFindings: 0, openConditioningFindings: 0 })])
    let encerrou = false
    await page.route(`${API}/procurement-processes/*/closure`, async (r) => {
      encerrou = true
      await r.fulfill({ json: { ...processo, status: "CLOSED" } })
    })
    await page.goto(rota(`/processos/detalhe?id=${processo.id}`))

    await expect(page.getByText("1 manifestação, sem apontamento aberto.")).toBeVisible()
    await expect(page.getByText("Obrigatórios gerados. Protocole os arquivos no sistema da entidade.")).toBeVisible()
    await page.getByRole("button", { name: "Encerrar Processo" }).click()
    await expect.poll(() => encerrou).toBe(true)
    await expect(page.getByRole("dialog")).toHaveCount(0)
  })
})

test.describe("na página das manifestações", () => {
  test("registra o apontamento com o trecho conferido e o atende, sem IA", async ({ page }) => {
    await comSessao(page)
    await comProcessoEDocumento(page)
    const apontamentos: Record<string, unknown>[] = []
    const enviados: { registro?: unknown; atendimento?: unknown } = {}
    let chamouIa = false
    await page.route(`${API}/**/ai/**`, async (r) => {
      chamouIa = true
      await r.abort()
    })
    await comManifestacoes(page, [manifestacao({ openFindings: 0, openConditioningFindings: 0, totalFindings: 0 })])
    await page.route(`${API}/procurement-processes/*/manifestations/m-1`, (r) =>
      r.fulfill({
        json: { manifestation: manifestacao(), files: [manifestacao().currentFile], findings: apontamentos },
      }),
    )
    await page.route(`${API}/procurement-processes/*/manifestations/m-1/text`, (r) =>
      r.fulfill({ json: { revision: 1, source: "EXTRACTED", text: TEXTO, needsTranscription: false } }),
    )
    await page.route(`${API}/procurement-processes/*/manifestations/m-1/findings`, async (r) => {
      enviados.registro = r.request().postDataJSON()
      apontamentos.push(apontamento())
      await r.fulfill({ status: 201, json: apontamento() })
    })
    await page.route(`${API}/procurement-processes/*/findings/ap-1/resolution`, async (r) => {
      enviados.atendimento = r.request().postDataJSON()
      const atendido = apontamento({
        status: "ATTENDED",
        statusLabel: "Atendido",
        resolutionForm: "DOCUMENT_ATTACHMENT",
        resolutionFormLabel: "Juntada de documento",
        resolvedBy: "Maria Costa Andrade",
        resolvedAt: "2026-12-16T10:00:00Z",
        version: 1,
      })
      apontamentos.splice(0, 1, atendido)
      await r.fulfill({ json: atendido })
    })

    await page.goto(rota(`/processos/manifestacoes?id=${processo.id}&m=m-1`))
    await expect(page.getByRole("heading", { name: "Parecer jurídico nº 471/2025 · Procuradoria Municipal" })).toBeVisible()
    await page.getByRole("button", { name: "Novo Apontamento" }).click()
    await page.getByLabel(/Resumo/).fill("Incluir a memória de cálculo do quantitativo")
    await page.getByLabel(/Trecho da Manifestação/).fill("justificativa do quantitativo inventado")
    await expect(page.getByText(/O trecho não está no texto da manifestação/)).toBeVisible()
    await expect(page.getByRole("button", { name: "Registrar Apontamento" })).toBeDisabled()

    // A quebra de linha do PDF no meio do trecho não conta.
    await page.getByLabel(/Trecho da Manifestação/).fill("inclusão da justificativa do quantitativo estimado")
    await page.getByRole("checkbox", { name: /Condiciona o seguimento/ }).check()
    await page.getByRole("button", { name: "Registrar Apontamento" }).click()
    await expect(page.getByText("Item 1", { exact: true })).toBeVisible()
    expect(enviados.registro).toEqual({
      summary: "Incluir a memória de cálculo do quantitativo",
      excerpt: "inclusão da justificativa do quantitativo estimado",
      page: null,
      targetDocument: null,
      targetSectionCode: null,
      conditionsProgress: true,
    })

    await page.getByRole("button", { name: "Registrar Atendimento" }).click()
    await page.getByRole("button", { name: /^Forma de Atendimento/ }).click()
    await page.getByRole("option", { name: "Juntada de documento" }).click()
    await page.getByRole("button", { name: "Salvar Atendimento" }).click()
    await expect(page.getByText("Juntada de documento")).toBeVisible()
    await expect(page.getByRole("button", { name: "Reabrir" })).toBeVisible()
    expect(enviados.atendimento).toEqual({ form: "DOCUMENT_ATTACHMENT", note: null, attendedVersion: null, version: 0 })
    expect(chamouIa).toBe(false)
  })
})
