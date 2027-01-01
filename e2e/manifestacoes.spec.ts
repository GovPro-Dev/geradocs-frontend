import { randomBytes } from "node:crypto"

import AxeBuilder from "@axe-core/playwright"
import { expect, type Page, test } from "@playwright/test"
import { PDFDocument } from "pdf-lib"

import { PDF_PROTEGIDO } from "../lib/teste/pdf-protegido"
import { comProcessoEDocumento, comSessao, processo, quadroVazio, rota } from "./api"

/**
 * As manifestações do processo (ADR-111 do back-end): o cartão no detalhe
 * conta os apontamentos abertos, o encerramento pede justificativa quando há
 * algum, e a página registra e atende cada item sem nenhuma IA.
 */
const API = "**/api/v1"
const SHA = "0123456789abcdef".repeat(4)
const TEXTO = "PARECER JURÍDICO Nº 9/2026\nRecomenda-se a inclusão da justificativa\ndo quantitativo estimado."

function manifestacao(extra: Record<string, unknown> = {}) {
  return {
    id: "m-1",
    kind: "LEGAL_OPINION",
    kindLabel: "Parecer jurídico",
    issuer: "Procuradoria Municipal",
    issuerNumber: "9/2026",
    issuedOn: "2025-12-01",
    label: "Parecer jurídico nº 9/2026 · Procuradoria Municipal",
    version: 1,
    currentFile: {
      revision: 1,
      current: true,
      fileName: "parecer-9.pdf",
      mediaType: "application/pdf",
      byteSize: 91_204,
      sha256: SHA,
      textAvailable: true,
      transcribed: false,
      transcribedByAi: false,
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
    await expect(page.getByText("3 apontamentos a responder", { exact: true })).toBeVisible()
    // O mesmo aviso da lista, no alto, ao lado do status (§163).
    await expect(
      page.getByRole("link", { name: "3 apontamentos a responder, 1 é condição para seguir" }),
    ).toHaveAttribute("href", /\/processos\/manifestacoes\/?\?id=/)
    // Com documento por gerar, a ajuda do encerramento cobra os dois.
    await expect(page.locator("#ajuda-encerrar")).toContainText(", e há 3 apontamentos a responder. Encerrar exige justificativa.")
    await expect(page.getByText("1 é condição para seguir", { exact: true }).first()).toBeVisible()
    await expect(page.getByText("2 manifestações.")).toBeVisible()
    await page.getByRole("link", { name: "Abrir Manifestações" }).click()
    await expect(page).toHaveURL(/\/processos\/manifestacoes\/?\?id=/)
    await expect(page.getByRole("heading", { name: "Manifestações do Processo" })).toBeVisible()
  })

  test("o aviso no alto leva direto ao que há para responder, com a manifestação aberta (§163)", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 })
    await comSessao(page)
    await comProcessoEDocumento(page)
    await comManifestacoes(page, [
      manifestacao({ id: "m-2", label: "Nota técnica nº 1", openFindings: 0, openConditioningFindings: 0 }),
      manifestacao(),
    ])
    await page.goto(rota(`/processos/detalhe?id=${processo.id}`))
    await page.getByRole("link", { name: "2 apontamentos a responder, 1 é condição para seguir" }).click()
    await expect(page).toHaveURL(/[?&]m=m-1(#apontamentos)?$/)
    await expect(page.getByRole("button", { name: /Parecer jurídico nº 9\/2026/ })).toBeInViewport()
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

    await expect(page.getByText(/Obrigatórios gerados, com 2 apontamentos a responder\. Encerrar exige justificativa\./)).toBeVisible()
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

    await expect(page.getByText("1 manifestação, sem apontamento a responder.")).toBeVisible()
    await expect(page.getByText("Obrigatórios gerados. Protocole os arquivos.")).toBeVisible()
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
    // Sem IA na instalação, o botão da leitura fica desligado e nada é lido (ADR-112).
    await page.route(`${API}/procurement-processes/*/manifestations/*/reading**`, async (r) => {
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
    await expect(page.getByRole("heading", { name: "Parecer jurídico nº 9/2026 · Procuradoria Municipal" })).toBeVisible()
    await expect(page.getByRole("button", { name: "Ler com IA" })).toBeDisabled()
    await page.getByRole("button", { name: "Novo Apontamento" }).click()
    await page.getByLabel(/Resumo/).fill("Incluir a memória de cálculo do quantitativo")
    await page.getByLabel(/Trecho da Manifestação/).fill("justificativa do quantitativo inventado")
    await expect(page.getByText(/Trecho não encontrado na manifestação\./)).toBeVisible()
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
    // Respondido o último, a lista dos já respondidos aparece aberta.
    await expect(page.getByText("Juntada de documento")).toBeVisible()
    await expect(page.getByRole("button", { name: "Reabrir" })).toBeVisible()
    expect(enviados.atendimento).toEqual({ form: "DOCUMENT_ATTACHMENT", note: null, attendedVersion: null, version: 0 })
    expect(chamouIa).toBe(false)
  })
})

test.describe("o quadro do caminho", () => {
  test("sem manifestação, só a publicação do edital; o quadro vem por Mais Opções", async ({ page }) => {
    await comSessao(page)
    await comProcessoEDocumento(page)
    await comManifestacoes(page, [])
    const enviados: unknown[] = []
    let publicado: string | undefined
    const quadro = () => ({
      ...quadroVazio,
      phase: { noticePublishedOn: publicado, signs: [], bidders: publicado !== undefined },
    })
    await page.route(`${API}/procurement-processes/*/path-board`, (r) => r.fulfill({ json: quadro() }))
    await page.route(`${API}/procurement-processes/*/notice-publication`, async (r) => {
      const corpo = r.request().postDataJSON() as { publishedOn: string | null }
      enviados.push(corpo)
      publicado = corpo.publishedOn ?? undefined
      await r.fulfill({ json: quadro() })
    })

    await page.goto(rota(`/processos/manifestacoes?id=${processo.id}`))
    await expect(page.getByText("Edital não publicado.")).toBeVisible()
    await expect(page.getByRole("heading", { name: "Quadro do Caminho" })).toHaveCount(0)
    await expect(page.getByRole("heading", { name: "Avaliar Caminho" })).toHaveCount(0)
    await page.getByRole("button", { name: "Mais Opções" }).click()
    await page.getByRole("menuitem", { name: /Ver os Caminhos do Processo/ }).click()
    await expect(page.getByRole("heading", { name: "Quadro do Caminho" })).toBeVisible()
    await expect(page.getByText("Nenhuma manifestação de terceiro.")).toBeVisible()
    await expect(page.getByText("R$ 485.000,00")).toBeVisible()

    await page.getByLabel("Edital Publicado em").fill("2026-08-25")
    await page.getByRole("button", { name: "Salvar" }).click()
    await expect(page.getByText("Edital publicado em 25/08/2026.")).toBeVisible()
    await expect(page.getByText(/Há licitantes: desfazer o certame/)).toBeVisible()

    await page.getByRole("button", { name: "Limpar" }).click()
    await expect(page.getByText("Edital não publicado.")).toBeVisible()
    expect(enviados).toEqual([{ publishedOn: "2026-08-25" }, { publishedOn: null }])
  })
})

test.describe("avaliar o caminho", () => {
  test("pede a sugestão com a ciência, segue os motivos e troca a sugestão com a nota", async ({ page }) => {
    await comSessao(page)
    await comProcessoEDocumento(page)
    await comManifestacoes(page, [])
    await page.route(`${API}/ai/status`, (r) => r.fulfill({ json: { available: true } }))
    await page.route(`${API}/organizations/*/ai-budget`, (r) =>
      r.fulfill({ json: { defined: true, available: true, limitAmount: 100, spentAmount: 1, remainingAmount: 99 } }),
    )
    const opcoes = [
      { path: "RECTIFY", label: "Retificar", requires: ["Retificação: Estudo Técnico Preliminar, seção Estimativa (1 apontamento)."] },
      { path: "RESPOND", label: "Responder", requires: ["Despacho de resposta: Parecer jurídico nº 9/2026, fundamentando o item aberto."] },
      { path: "RESTART", label: "Recomeçar", requires: ["Decisão da autoridade: revogação ou anulação."] },
    ]
    const avaliacao = {
      id: "a-1",
      suggested: "RESTART",
      suggestedLabel: "Recomeçar",
      reasons: [{ text: "A estimativa voltou ao mesmo ponto.", findings: [{ findingId: "f-1", label: "Parecer jurídico nº 9/2026, item 1" }] }],
      notes: [{ path: "RESTART", text: "Refazer a pesquisa de preços.", findings: [] }],
      openFindings: 2,
      sentFindings: 2,
      stale: false,
      assessedBy: "Maria Costa Andrade",
      assessedAt: "2026-12-17T10:00:00Z",
    }
    let painel: Record<string, unknown> = { options: opcoes, openFindings: 2 }
    const enviados: unknown[] = []
    await page.route(`${API}/procurement-processes/*/path-assessment`, async (r) => {
      if (r.request().method() === "POST") {
        enviados.push(r.request().postDataJSON())
        painel = { ...painel, assessment: avaliacao }
      }
      await r.fulfill({ json: painel })
    })
    await page.route(`${API}/procurement-processes/*/path-choice`, async (r) => {
      const corpo = r.request().postDataJSON() as { path: string; note: string | null }
      enviados.push(corpo)
      painel = {
        ...painel,
        choice: {
          path: corpo.path,
          label: "Responder",
          assessmentId: "a-1",
          note: corpo.note,
          followedSuggestion: false,
          chosenBy: "Maria Costa Andrade",
          chosenAt: "2026-12-17T11:00:00Z",
        },
      }
      await r.fulfill({ json: painel })
    })

    await page.goto(rota(`/processos/manifestacoes?id=${processo.id}`))
    await page.getByRole("button", { name: "Mais Opções" }).click()
    await page.getByRole("menuitem", { name: /Ver os Caminhos do Processo/ }).click()
    await expect(page.getByRole("heading", { name: "Avaliar Caminho" })).toBeVisible()
    await page.getByRole("button", { name: "Avaliar com IA" }).click()
    await page.getByRole("checkbox", { name: /Estou ciente/ }).check()
    await page.getByRole("button", { name: "Enviar à IA" }).click()
    const sugestao = page.getByRole("region", { name: "Sugestão da IA" })
    await expect(sugestao).toContainText("Sugestão da IA: Recomeçar")
    await expect(sugestao).toContainText("Parecer jurídico nº 9/2026, item 1")
    await expect(page.getByRole("listitem", { name: "Recomeçar" })).toContainText("Refazer a pesquisa de preços.")

    await page.getByRole("button", { name: "Escolher Responder" }).click()
    const confirmar = page.getByRole("button", { name: "Confirmar Escolha" })
    await expect(confirmar).toBeDisabled()
    await page.getByLabel("Por que troca a sugestão da IA").fill("Os itens se resolvem por despacho.")
    await confirmar.click()
    await expect(page.getByRole("region", { name: "Caminho escolhido" })).toContainText(
      "Caminho escolhido: Responder, trocou a sugestão da IA.",
    )
    expect(enviados).toEqual([
      { acknowledged: true },
      { path: "RESPOND", assessmentId: "a-1", note: "Os itens se resolvem por despacho." },
    ])
  })
})

test.describe("o despacho de sugestão de arquivamento", () => {
  const MOTIVOS = "[Diga por que a retificação não basta.]"
  const ORIENTACOES = "[Liste as orientações para o processo novo.]"
  const PROPOSTA = `DESPACHO\n2. Dos vícios apontados\n2.1. Parecer jurídico nº 9/2026, item 1.\n3. Por que a retificação não basta\n${MOTIVOS}\n6. Orientações\n${ORIENTACOES}`

  function sugestao(versao: number, texto: string) {
    return {
      id: `s-${versao}`,
      version: versao,
      body: texto,
      openFindings: 2,
      createdBy: "Maria Costa Andrade",
      createdAt: "2026-12-17T13:45:00Z",
      files: [
        { format: "DOCX", fileName: `PROC-2026-000007-SUGESTAO-ARQUIVAMENTO-v${versao}.docx`, byteSize: 4096, sha256: SHA, verificationCode: "ABCD-1234" },
        { format: "PDF", fileName: `PROC-2026-000007-SUGESTAO-ARQUIVAMENTO-v${versao}.pdf`, byteSize: 2048, sha256: SHA, verificationCode: "ABCD-1234" },
      ],
    }
  }

  test("com Recomeçar, trava nos colchetes, confirma, baixa e o processo passa a mostrar a situação", async ({ page }) => {
    await comSessao(page)
    await comProcessoEDocumento(page)
    await comManifestacoes(page, [])
    let sugeridoEm: string | null = null
    const comSituacao = () => ({ ...processo, archiveSuggestedAt: sugeridoEm })
    await page.route(/\/api\/v1\/procurement-processes(\?.*)?$/, (r) =>
      r.fulfill({ json: { content: [comSituacao()], totalElements: 1, number: 0, totalPages: 1 } }),
    )
    await page.route(/\/api\/v1\/procurement-processes\/[^/?]+$/, (r) => r.fulfill({ json: comSituacao() }))
    await page.route(`${API}/procurement-processes/*/path-assessment`, (r) =>
      r.fulfill({
        json: {
          options: [
            { path: "RECTIFY", label: "Retificar", requires: [] },
            { path: "RESPOND", label: "Responder", requires: [] },
            { path: "RESTART", label: "Recomeçar", requires: ["Despacho de sugestão de arquivamento à autoridade."] },
          ],
          openFindings: 2,
          choice: {
            path: "RESTART",
            label: "Recomeçar",
            assessmentId: null,
            note: null,
            followedSuggestion: null,
            chosenBy: "Maria Costa Andrade",
            chosenAt: "2026-12-17T11:00:00Z",
          },
        },
      }),
    )
    await page.route(`${API}/procurement-processes/*/archive-suggestion/proposal`, (r) =>
      r.fulfill({ json: { text: PROPOSTA, openFindings: 2, version: 0 } }),
    )
    const enviados: unknown[] = []
    const gravadas: unknown[] = []
    await page.route(`${API}/procurement-processes/*/archive-suggestions`, async (r) => {
      if (r.request().method() === "GET") return r.fulfill({ json: [...gravadas].reverse() })
      const corpo = r.request().postDataJSON() as { text: string }
      enviados.push(corpo)
      gravadas.push(sugestao(1, corpo.text))
      sugeridoEm = "2026-12-17T13:45:00Z"
      return r.fulfill({ status: 201, json: sugestao(1, corpo.text) })
    })
    await page.route(`${API}/procurement-processes/*/archive-suggestions/1/file**`, (r) =>
      r.fulfill({
        body: "%PDF-1.7",
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": "attachment; filename*=UTF-8''PROC-2026-000007-SUGESTAO-ARQUIVAMENTO-v1.pdf",
        },
      }),
    )

    await page.goto(rota(`/processos/manifestacoes?id=${processo.id}`))
    await expect(page.getByRole("heading", { name: "Despacho de Sugestão de Arquivamento" })).toBeVisible()
    await expect(page.getByText("Nenhuma versão confirmada.")).toBeVisible()
    await page.getByRole("button", { name: "Redigir Despacho" }).click()
    const texto = page.getByLabel("Texto do despacho")
    await expect(texto).toHaveValue(PROPOSTA)
    const confirmar = page.getByRole("button", { name: "Confirmar e Gerar" })
    await expect(confirmar).toBeDisabled()
    await expect(page.getByText(`Preencha o trecho ${MOTIVOS} antes de confirmar: o despacho vai à autoridade.`)).toBeVisible()

    const pronto = PROPOSTA.replace(MOTIVOS, "A estimativa mexe na base das propostas.").replace(
      ORIENTACOES,
      "- Refazer a pesquisa de preços.",
    )
    await texto.fill(pronto)
    await expect(confirmar).toBeEnabled()
    await confirmar.click()
    await expect(page.getByText("Despacho de sugestão versão 1 gerado.")).toBeVisible()
    expect(enviados).toEqual([{ text: pronto, expectedVersion: 0, confidentialAcknowledged: false }])
    const versoes = page.getByRole("list", { name: "Versões do despacho de sugestão" })
    await expect(versoes.getByRole("listitem")).toHaveCount(1)
    await expect(versoes.getByRole("listitem").first()).toContainText("2 vícios")
    await expect(page.getByRole("button", { name: "Redigir Nova Versão" })).toBeVisible()

    const baixado = page.waitForEvent("download")
    await page.getByRole("button", { name: "Baixar o PDF da sugestão versão 1" }).click()
    expect((await baixado).suggestedFilename()).toBe("PROC-2026-000007-SUGESTAO-ARQUIVAMENTO-v1.pdf")

    await page.goto(rota(`/processos/detalhe?id=${processo.id}`))
    await expect(page.getByText("Arquivamento sugerido em 17/12/2026")).toBeVisible()
    await page.goto(rota("/processos"))
    // Na coluna Status e na célula do processo; o CSS mostra um (§162).
    await expect(page.getByText("Arquivamento sugerido", { exact: true }).filter({ visible: true })).toBeVisible()
  })
})

test.describe("a decisão da autoridade", () => {
  test("arquiva com a manifestação da decisão, encerra sem reabrir e desfaz com o motivo", async ({ page }) => {
    await comSessao(page)
    await comProcessoEDocumento(page)
    await comManifestacoes(page, [
      manifestacao({
        id: "m-dec",
        kind: "AUTHORITY_DECISION",
        kindLabel: "Decisão da autoridade",
        issuer: "Gabinete do Prefeito",
        label: "Decisão da autoridade nº 1/2026 · Gabinete do Prefeito",
        openFindings: 0,
        openConditioningFindings: 0,
        totalFindings: 0,
      }),
    ])
    type Estado = { status: string; archiveSuggestedAt: string | null; authorityDecision: unknown }
    let estado: Estado = { status: "DRAFT", archiveSuggestedAt: "2026-12-17T13:45:00Z", authorityDecision: null }
    const atual = () => ({ ...processo, ...estado })
    await page.route(/\/api\/v1\/procurement-processes(\?.*)?$/, (r) =>
      r.fulfill({ json: { content: [atual()], totalElements: 1, number: 0, totalPages: 1 } }),
    )
    await page.route(/\/api\/v1\/procurement-processes\/[^/?]+$/, (r) => r.fulfill({ json: atual() }))
    const registro = {
      id: "d-1",
      manifestationId: "m-dec",
      manifestationLabel: "Decisão da autoridade nº 1/2026 · Gabinete do Prefeito",
      outcome: "ARCHIVED",
      outcomeLabel: "Arquivado",
      closesProcess: true,
      suggestionVersion: 1,
      note: "Arquive-se e recomece.",
      recordedBy: "Maria Costa Andrade",
      recordedAt: "2026-12-17T15:00:00Z",
      active: true,
    }
    const gravados: Array<Record<string, unknown>> = []
    const enviados: unknown[] = []
    await page.route(`${API}/procurement-processes/*/authority-decisions`, async (r) => {
      if (r.request().method() === "GET") return r.fulfill({ json: gravados })
      enviados.push(r.request().postDataJSON())
      gravados.unshift(registro)
      estado = {
        status: "CLOSED",
        archiveSuggestedAt: null,
        authorityDecision: { outcome: "ARCHIVED", recordedAt: registro.recordedAt },
      }
      return r.fulfill({ status: 201, json: registro })
    })
    await page.route(`${API}/procurement-processes/*/authority-decisions/d-1/undoing`, async (r) => {
      enviados.push(r.request().postDataJSON())
      const desfeito = {
        ...registro,
        active: false,
        undoneBy: "Maria Costa Andrade",
        undoneAt: "2026-12-17T16:00:00Z",
        undoReason: "Registrado antes da assinatura.",
      }
      gravados.splice(0, 1, desfeito)
      estado = { status: "DRAFT", archiveSuggestedAt: "2026-12-17T13:45:00Z", authorityDecision: null }
      return r.fulfill({ json: desfeito })
    })

    await page.goto(rota(`/processos/manifestacoes?id=${processo.id}`))
    await expect(page.getByRole("heading", { name: "Decisão da Autoridade" })).toBeVisible()
    await expect(page.getByText("Nenhuma decisão registrada.")).toBeVisible()
    await page.getByRole("button", { name: "Registrar Decisão" }).click()
    await page.getByLabel(/Manifestação com a decisão/).click()
    await page.getByRole("option", { name: "Decisão da autoridade nº 1/2026 · Gabinete do Prefeito" }).click()
    await page.getByRole("button", { name: /^Arquivado/ }).click()
    await expect(page.getByText(/será encerrado como arquivado e não poderá ser reaberto/)).toBeVisible()
    await page.getByLabel(/Observação/).fill("Arquive-se e recomece.")
    await page.getByRole("button", { name: "Registrar", exact: true }).click()
    await expect(page.getByText("Decisão registrada: Arquivado.")).toBeVisible()
    expect(enviados).toEqual([{ manifestationId: "m-dec", outcome: "ARCHIVED", note: "Arquive-se e recomece." }])
    await expect(page.getByText(/O processo foi arquivado por decisão da autoridade e não é reaberto/)).toBeVisible()
    const registros = page.getByRole("list", { name: "Registros da decisão da autoridade" })
    await expect(registros.getByRole("listitem")).toHaveCount(1)
    await expect(registros).toContainText("Arquive-se e recomece.")
    await expect(page.getByRole("button", { name: "Registrar Decisão" })).toHaveCount(0)

    await page.goto(rota(`/processos/detalhe?id=${processo.id}`))
    await expect(page.getByText("Arquivado em 17/12/2026")).toBeVisible()
    await expect(page.getByText("Concluído", { exact: true })).toHaveCount(0)
    await expect(page.getByText("Processo arquivado por decisão da autoridade.")).toBeVisible()
    await page.goto(rota("/processos"))
    await expect(page.getByText("Arquivado", { exact: true }).filter({ visible: true })).toBeVisible()

    await page.goto(rota(`/processos/manifestacoes?id=${processo.id}`))
    await page.getByRole("button", { name: "Desfazer Registro" }).click()
    const confirmar = page.getByRole("button", { name: "Confirmar e Desfazer" })
    await expect(confirmar).toBeDisabled()
    await page.getByLabel(/Por que o registro é desfeito/).fill("Registrado antes da assinatura.")
    await confirmar.click()
    await expect(page.getByText("Registro da decisão desfeito.")).toBeVisible()
    expect(enviados[1]).toEqual({ reason: "Registrado antes da assinatura." })
    await expect(registros).toContainText("Desfeito por Maria Costa Andrade")
    await expect(page.getByRole("button", { name: "Registrar Decisão" })).toBeVisible()
    await expect(page.getByText(/não é reaberto/)).toHaveCount(0)
  })
})

test.describe("a leitura pela IA", () => {
  const PARECER_E_HOMOLOGACAO = `${TEXTO}\nDESPACHO DE HOMOLOGAÇÃO\nHOMOLOGO o parecer, condicionado à juntada da matriz de riscos.`

  test("mostra a prévia mascarada, propõe e grava os marcados com a homologação ligada", async ({ page }) => {
    await comSessao(page)
    await comProcessoEDocumento(page)
    await page.route(`${API}/ai/status`, (r) => r.fulfill({ json: { available: true } }))
    await page.route(`${API}/organizations/*/ai-budget`, (r) =>
      r.fulfill({ json: { defined: true, available: true, limitAmount: 100, spentAmount: 1, remainingAmount: 99 } }),
    )
    const lista: Record<string, unknown>[] = [manifestacao({ openFindings: 0, openConditioningFindings: 0, totalFindings: 0 })]
    const apontamentos: Record<string, unknown>[] = []
    const enviados: { leitura?: unknown; confirmacao?: unknown } = {}
    await page.route(`${API}/procurement-processes/*/manifestations`, (r) => r.fulfill({ json: lista }))
    await page.route(`${API}/procurement-processes/*/manifestations/m-1`, (r) =>
      r.fulfill({
        json: { manifestation: lista[0], files: [manifestacao().currentFile], findings: apontamentos },
      }),
    )
    await page.route(`${API}/procurement-processes/*/manifestations/m-1/text`, (r) =>
      r.fulfill({ json: { revision: 1, source: "EXTRACTED", text: PARECER_E_HOMOLOGACAO, needsTranscription: false } }),
    )
    await page.route(`${API}/procurement-processes/*/manifestations/m-1/reading/preview`, (r) =>
      r.fulfill({
        json: {
          revision: 1,
          pageCount: 2,
          paragraphs: [
            { index: 0, page: 1, text: "PARECER JURÍDICO Nº 9/2026\nInteressado: CPF [CPF]", detections: ["CPF"] },
            { index: 1, page: 2, text: "DESPACHO DE HOMOLOGAÇÃO\nHOMOLOGO o parecer", detections: [] },
          ],
          processCheck: { cited: [], matches: false, mismatch: false },
          linkedAlready: false,
          maxCalls: 3,
          maxCallLength: 60000,
          maxFindings: 15,
        },
      }),
    )
    await page.route(`${API}/procurement-processes/*/manifestations/m-1/reading`, async (r) => {
      enviados.leitura = r.request().postDataJSON()
      await r.fulfill({
        json: {
          revision: 1,
          proposals: [
            {
              index: 0,
              summary: "Incluir a justificativa do quantitativo",
              excerpt: "inclusão da justificativa do quantitativo estimado",
              page: 1,
              conditionsProgress: true,
              conditionedByHomologation: false, sectionSuggested: false, refersTo: [],
              inHomologation: false,
            },
            {
              index: 1,
              summary: "Juntar a matriz de riscos",
              excerpt: "condicionado à juntada da matriz de riscos",
              page: 2,
              conditionsProgress: true,
              conditionedByHomologation: false, sectionSuggested: false, refersTo: [],
              inHomologation: true,
            },
          ],
          homologation: { start: 100, page: 2, opening: "DESPACHO DE HOMOLOGAÇÃO" },
          linkedAlready: false,
          sentParagraphs: 2,
          calls: 1,
          moreFindings: false,
          interrupted: false,
          uncovered: [],
        },
      })
    })
    await page.route(`${API}/procurement-processes/*/manifestations/m-1/reading/confirmation`, async (r) => {
      enviados.confirmacao = r.request().postDataJSON()
      apontamentos.push(apontamento({ origin: "AI", summary: "Incluir a justificativa do quantitativo" }))
      const homologacao = manifestacao({
        id: "m-2",
        kind: "AUTHORITY_DECISION",
        kindLabel: "Homologação ou decisão da autoridade",
        issuer: "Gabinete do Prefeito",
        issuerNumber: undefined,
        label: "Homologação ou decisão da autoridade · Gabinete do Prefeito",
        sourceManifestationId: "m-1",
        sourceRevision: 1,
        openFindings: 1,
        openConditioningFindings: 1,
        totalFindings: 1,
      })
      lista.push(homologacao)
      await r.fulfill({
        status: 201,
        json: { findings: [apontamentos[0], apontamento({ id: "ap-2", manifestationId: "m-2" })], homologation: homologacao },
      })
    })

    await page.route(`${API}/procurement-processes/*/manifestations/m-2`, (r) =>
      r.fulfill({
        json: {
          manifestation: lista[1],
          files: [manifestacao().currentFile],
          findings: [apontamento({ id: "ap-2", manifestationId: "m-2", origin: "AI" })],
        },
      }),
    )
    await page.route(`${API}/procurement-processes/*/manifestations/m-2/text`, (r) =>
      r.fulfill({ json: { revision: 1, source: "EXTRACTED", text: "HOMOLOGO o parecer", needsTranscription: false } }),
    )

    await page.goto(rota(`/processos/manifestacoes?id=${processo.id}&m=m-1`))
    await page.getByRole("button", { name: "Ler com IA" }).click()
    await expect(page.getByText("CPF mascarado")).toBeVisible()
    await expect(page.getByText(/2 parágrafos vão em 1 chamada/)).toBeVisible()
    await expect(page.getByRole("button", { name: "Enviar à IA" })).toBeDisabled()
    await page.getByRole("checkbox", { name: /Estou ciente/ }).check()
    await page.getByRole("button", { name: "Enviar à IA" }).click()

    const propostas = page.getByRole("list", { name: "Propostas" })
    await expect(propostas.getByRole("listitem")).toHaveCount(2)
    await expect(page.getByText("Homologação no mesmo arquivo, página 2")).toBeVisible()
    await expect(page.getByRole("button", { name: "Registrar 2 Apontamentos" })).toBeDisabled()
    await page.getByLabel(/Órgão ou Unidade Emissora/).fill("Gabinete do Prefeito")
    await page.getByRole("button", { name: "Registrar 2 Apontamentos" }).click()

    await expect(page.getByText("2 apontamentos registrados e homologação registrada.")).toBeVisible()
    expect(enviados.leitura).toEqual({ revision: 1, excludedParagraphs: [], pageFrom: null, pageTo: null, acknowledged: true })
    expect(enviados.confirmacao).toEqual({
      revision: 1,
      items: [
        expect.objectContaining({ inHomologation: false }),
        expect.objectContaining({ inHomologation: true }),
      ],
      homologation: {
        start: 100,
        details: {
          kind: "AUTHORITY_DECISION",
          issuer: "Gabinete do Prefeito",
          issuerNumber: null,
          protocolNumber: null,
          issuedOn: null,
          pieceReference: null,
        },
      },
    })

    // A homologação ligada aparece na lista e, aberta, diz de onde veio e leva de volta.
    await page.getByRole("button", { name: /Homologação ou decisão da autoridade · Gabinete do Prefeito/ }).click()
    await expect(page.getByText(/Veio no arquivo de Parecer jurídico nº 9\/2026 · Procuradoria Municipal, revisão 1/)).toBeVisible()
    await page.getByRole("button", { name: "Mais Opções da manifestação" }).click()
    await expect(page.getByRole("menuitem", { name: "Trocar Arquivo" })).toHaveCount(0)
    await page.keyboard.press("Escape")
    await expect(page.getByRole("button", { name: "Ler com IA" })).toHaveCount(0)
  })
})

test.describe("a leitura da imagem pela IA", () => {
  const DESPACHO = "DESPACHO Nº 88/2026\nRecomenda-se juntar a certidão negativa de débitos trabalhistas."
  const HOMOLOGACAO = "DESPACHO DE HOMOLOGAÇÃO\nHOMOLOGO e determino a republicação do aviso."

  test("pede o intervalo da íntegra, lê as páginas com a ciência e grava a transcrição conferida", async ({ page }) => {
    await comSessao(page)
    await comProcessoEDocumento(page)
    await page.route(`${API}/ai/status`, (r) => r.fulfill({ json: { available: true } }))
    await page.route(`${API}/organizations/*/ai-budget`, (r) =>
      r.fulfill({ json: { defined: true, available: true, limitAmount: 100, spentAmount: 1, remainingAmount: 99 } }),
    )
    const digitalizado = {
      ...manifestacao().currentFile,
      fileName: "integra.pdf",
      byteSize: 3 * 1024 * 1024,
      textAvailable: false,
    }
    const lista: Record<string, unknown>[] = [
      manifestacao({
        kind: "ORDER",
        kindLabel: "Despacho",
        issuer: "Secretaria de Obras",
        issuerNumber: undefined,
        label: "Despacho · Secretaria de Obras",
        version: 4,
        currentFile: digitalizado,
        openFindings: 0,
        openConditioningFindings: 0,
        totalFindings: 0,
      }),
    ]
    let arquivo: Record<string, unknown> = digitalizado
    const apontamentos: Record<string, unknown>[] = []
    const enviados: { previas: unknown[]; leitura?: unknown; confirmacao?: unknown } = { previas: [] }
    await page.route(`${API}/procurement-processes/*/manifestations`, (r) => r.fulfill({ json: lista }))
    await page.route(`${API}/procurement-processes/*/manifestations/m-1`, (r) =>
      r.fulfill({ json: { manifestation: { ...lista[0], currentFile: arquivo }, files: [arquivo], findings: apontamentos } }),
    )
    await page.route(`${API}/procurement-processes/*/manifestations/m-1/text`, (r) =>
      r.fulfill({
        json: arquivo.transcribed
          ? { revision: 1, source: "TRANSCRIPTION", text: `${DESPACHO}\n\n${HOMOLOGACAO}`, needsTranscription: false }
          : { revision: 1, source: "NONE", text: "", needsTranscription: true },
      }),
    )
    await page.route(`${API}/procurement-processes/*/manifestations/m-1/files/1/file`, (r) =>
      r.fulfill({ contentType: "application/pdf", body: "%PDF-1.4\n%%EOF\n" }),
    )
    await page.route(`${API}/procurement-processes/*/manifestations/m-1/image-reading/preview`, async (r) => {
      const corpo = r.request().postDataJSON() as { pageFrom: number | null; pageTo: number | null }
      enviados.previas.push(corpo)
      const escolhido = corpo.pageFrom !== null
      await r.fulfill({
        json: {
          revision: 1,
          fileName: "integra.pdf",
          byteSize: 3 * 1024 * 1024,
          pageCount: 30,
          pageFrom: escolhido ? corpo.pageFrom : 1,
          pageTo: escolhido ? corpo.pageTo : 15,
          calls: escolhido ? 1 : 3,
          sentBytes: escolhido ? 300 * 1024 : 1024 * 1024,
          rangeRequired: true,
          linkedAlready: false,
          maxPages: 15,
          maxPagesPerCall: 5,
          maxFindings: 15,
        },
      })
    })
    await page.route(`${API}/procurement-processes/*/manifestations/m-1/image-reading`, async (r) => {
      enviados.leitura = r.request().postDataJSON()
      await r.fulfill({
        json: {
          revision: 1,
          pageFrom: 3,
          pageTo: 5,
          pages: [
            { page: 3, text: DESPACHO },
            { page: 4, text: "" },
            { page: 5, text: HOMOLOGACAO },
          ],
          proposals: [
            {
              index: 0,
              summary: "Juntar a CNDT",
              excerpt: "juntar a certidão negativa de débitos trabalhistas",
              page: 3,
              conditionsProgress: true,
              conditionedByHomologation: false, sectionSuggested: false, refersTo: [],
              inHomologation: false,
            },
            {
              index: 1,
              summary: "Republicar o aviso",
              excerpt: "determino a republicação do aviso",
              page: 5,
              conditionsProgress: false,
              conditionedByHomologation: false, sectionSuggested: false, refersTo: [],
              inHomologation: true,
            },
          ],
          homologation: { page: 5, opening: "DESPACHO DE HOMOLOGAÇÃO" },
          linkedAlready: false,
          calls: 1,
          sentBytes: 300 * 1024,
          moreFindings: false,
          interrupted: false,
          uncovered: [],
          processCheck: { cited: [], matches: false, mismatch: false },
        },
      })
    })
    await page.route(`${API}/procurement-processes/*/manifestations/m-1/image-reading/confirmation`, async (r) => {
      enviados.confirmacao = r.request().postDataJSON()
      arquivo = {
        ...digitalizado,
        transcribed: true,
        transcribedByAi: true,
        transcribedBy: "Maria Costa Andrade",
        transcribedAt: "2026-12-17T14:00:00Z",
      }
      apontamentos.push(apontamento({ origin: "AI", summary: "Juntar a CNDT", excerpt: "juntar a certidão negativa" }))
      const homologacao = manifestacao({
        id: "m-2",
        kind: "AUTHORITY_DECISION",
        kindLabel: "Homologação ou decisão da autoridade",
        issuer: "Gabinete do Prefeito",
        issuerNumber: undefined,
        label: "Homologação ou decisão da autoridade · Gabinete do Prefeito",
        sourceManifestationId: "m-1",
        sourceRevision: 1,
        openFindings: 1,
        openConditioningFindings: 0,
        totalFindings: 1,
      })
      lista.push(homologacao)
      await r.fulfill({
        status: 201,
        json: { findings: [apontamentos[0], apontamento({ id: "ap-2", manifestationId: "m-2" })], homologation: homologacao },
      })
    })

    await page.goto(rota(`/processos/manifestacoes?id=${processo.id}&m=m-1`))
    await expect(page.getByText(/Cole a transcrição antes de registrar/)).toBeVisible()
    await page.getByRole("button", { name: "Ler a Imagem com IA" }).click()
    await expect(page.getByText(/O arquivo tem 30 páginas, 3,0 MB/)).toBeVisible()
    await expect(page.getByText(/O arquivo passa de 15 páginas/)).toBeVisible()
    await expect(page.getByText(/As páginas vão sem mascaramento: nomes, CPF e assinaturas chegam à IA\./)).toBeVisible()
    await page.getByRole("checkbox", { name: /Estou ciente/ }).check()
    await expect(page.getByRole("button", { name: "Enviar à IA" })).toBeDisabled()

    await page.getByLabel("Da Página").fill("3")
    await page.getByLabel("Até a Página").fill("5")
    await page.getByRole("button", { name: "Atualizar Prévia" }).click()
    await expect(page.getByText(/Vão as páginas 3 a 5 do arquivo, 300 KB, em 1 chamada/)).toBeVisible()
    await expect(page.getByRole("button", { name: "Enviar à IA" })).toBeDisabled()
    await page.getByRole("checkbox", { name: /Estou ciente/ }).check()
    await page.getByRole("button", { name: "Enviar à IA" }).click()

    const transcricao = page.getByRole("region", { name: "Transcrição da IA" })
    await expect(transcricao.getByText(/Páginas 3 a 5 lidas em 1 chamada/)).toBeVisible()
    await expect(page.getByTitle("Página 3 do arquivo")).toHaveAttribute("src", /^blob:.+#page=3$/)
    await page.getByRole("button", { name: "Ver a Página 5" }).click()
    await expect(page.getByTitle("Página 5 do arquivo")).toHaveAttribute("src", /^blob:.+#page=5$/)
    await expect(page.getByLabel("Página 4")).toHaveValue("")
    await page.getByLabel("Página 4").fill("Ciente.")
    await expect(page.getByText("Homologação no mesmo arquivo, página 5")).toBeVisible()
    await expect(page.getByRole("button", { name: "Gravar a Transcrição e 2 Apontamentos" })).toBeDisabled()
    await page.getByLabel(/Órgão ou Unidade Emissora/).fill("Gabinete do Prefeito")
    await page.getByRole("button", { name: "Gravar a Transcrição e 2 Apontamentos" }).click()

    await expect(page.getByText("Transcrição gravada, 2 apontamentos registrados e homologação registrada.")).toBeVisible()
    expect(enviados.previas).toEqual([
      { pageFrom: null, pageTo: null },
      { pageFrom: 3, pageTo: 5 },
    ])
    expect(enviados.leitura).toEqual({ revision: 1, pageFrom: 3, pageTo: 5, acknowledged: true })
    expect(enviados.confirmacao).toEqual({
      revision: 1,
      version: 4,
      pages: [
        { page: 3, text: DESPACHO },
        { page: 4, text: "Ciente." },
        { page: 5, text: HOMOLOGACAO },
      ],
      items: [
        expect.objectContaining({ inHomologation: false }),
        expect.objectContaining({ inHomologation: true }),
      ],
      homologation: {
        opening: "DESPACHO DE HOMOLOGAÇÃO",
        details: {
          kind: "AUTHORITY_DECISION",
          issuer: "Gabinete do Prefeito",
          issuerNumber: null,
          protocolNumber: null,
          issuedOn: null,
          pieceReference: null,
        },
      },
    })

    // Gravada, a transcrição diz que veio da imagem e quem conferiu; a leitura da imagem sai de cena.
    await expect(page.getByText(/Transcrição lida da imagem pela IA, conferida por Maria Costa Andrade em/)).toBeVisible()
    await expect(page.getByRole("button", { name: "Ler a Imagem com IA" })).toHaveCount(0)
    // Com itens já registrados, ler de novo fica em Mais Opções.
    await page.getByRole("button", { name: "Mais Opções dos apontamentos" }).click()
    await page.getByRole("menuitem", { name: /^Ler com IA/ }).click()
    await expect(page.getByRole("button", { name: "Ler com IA" })).toBeVisible()
  })
})

test.describe("o despacho de resposta", () => {
  const PROPOSTO = "DO: Secretaria de Saúde\nAO: Procuradoria Municipal\n\n1. Incluir a memória de cálculo do quantitativo: pendente de atendimento."

  function versao(numero: number) {
    return {
      id: `d-${numero}`,
      version: numero,
      text: `${PROPOSTO} Revisado.`,
      board:
        "ITEM | APONTAMENTO | TRECHO DA MANIFESTAÇÃO | ATENDIMENTO | PROVIDÊNCIA\n" +
        '1 | Incluir a memória de cálculo do quantitativo | "justificativa do quantitativo estimado" | Aberto | Sem providência registrada',
      findingsTotal: 1,
      findingsOpen: 1,
      createdBy: "Maria Costa Andrade",
      createdAt: "2026-12-17T13:00:00Z",
      files: [
        { format: "PDF", fileName: `PROC-DESPACHO-v${numero}.pdf`, byteSize: 800, sha256: SHA, verificationCode: "ABCD-1234-EF00" },
        { format: "DOCX", fileName: `PROC-DESPACHO-v${numero}.docx`, byteSize: 900, sha256: SHA, verificationCode: "ABCD-1234-EF00" },
      ],
    }
  }

  test("propõe o texto e o quadro, confirma com a versão lida, relê na corrida e baixa o PDF", async ({ page }) => {
    await comSessao(page)
    await comProcessoEDocumento(page)
    await comManifestacoes(page, [manifestacao({ openFindings: 1, totalFindings: 1 })])
    await page.route(`${API}/procurement-processes/*/manifestations/m-1`, (r) =>
      r.fulfill({
        json: {
          manifestation: manifestacao({ openFindings: 1, totalFindings: 1 }),
          files: [manifestacao().currentFile],
          findings: [apontamento()],
        },
      }),
    )
    await page.route(`${API}/procurement-processes/*/manifestations/m-1/text`, (r) =>
      r.fulfill({ json: { revision: 1, source: "EXTRACTED", text: TEXTO, needsTranscription: false } }),
    )
    let ultima = 0
    await page.route(`${API}/procurement-processes/*/manifestations/m-1/response/proposal`, (r) =>
      r.fulfill({
        json: {
          text: PROPOSTO,
          board: [
            {
              position: 1,
              summary: "Incluir a memória de cálculo do quantitativo",
              excerpt: '"justificativa do quantitativo estimado"',
              attendance: "Aberto",
              measure: "Sem providência registrada",
              open: true,
            },
          ],
          findingsTotal: 1,
          findingsOpen: 1,
          version: ultima,
        },
      }),
    )
    const enviados: unknown[] = []
    const gravadas: unknown[] = []
    await page.route(`${API}/procurement-processes/*/manifestations/m-1/responses`, async (r) => {
      if (r.request().method() === "GET") return r.fulfill({ json: [...gravadas].reverse() })
      enviados.push(r.request().postDataJSON())
      // A primeira tentativa perde a corrida: outra pessoa gravou a versão 1 antes.
      if (enviados.length === 1) {
        ultima = 1
        gravadas.push(versao(1))
        return r.fulfill({ status: 412, json: { detail: "Outra pessoa gerou uma versão do despacho. Leia de novo." } })
      }
      gravadas.push(versao(2))
      ultima = 2
      return r.fulfill({ status: 201, json: versao(2) })
    })
    await page.route(`${API}/procurement-processes/*/manifestations/m-1/responses/2/file**`, (r) =>
      r.fulfill({
        body: "%PDF-1.7",
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": "attachment; filename*=UTF-8''PROC-DESPACHO-v2.pdf",
        },
      }),
    )

    await page.goto(rota(`/processos/manifestacoes?id=${processo.id}&m=m-1`))
    await expect(page.getByRole("heading", { name: "Despacho de Resposta" })).toBeVisible()
    await expect(page.getByText("Nenhuma versão confirmada.")).toBeVisible()
    await page.getByRole("button", { name: "Redigir Despacho" }).click()

    const texto = page.getByLabel("Texto do despacho")
    await expect(texto).toHaveValue(PROPOSTO)
    await expect(page.getByRole("cell", { name: '"justificativa do quantitativo estimado"' })).toBeVisible()
    await expect(page.getByText(/1 de 1 item em aberto\. O despacho pode ser confirmado assim/)).toBeVisible()
    await texto.fill(`${PROPOSTO} Revisado.`)
    await page.getByRole("button", { name: "Confirmar e Gerar" }).click()
    await expect(page.getByText("Outra pessoa gerou uma versão do despacho. Leia de novo.")).toBeVisible()
    await expect(texto).toHaveValue(`${PROPOSTO} Revisado.`)

    await page.getByRole("button", { name: "Confirmar e Gerar" }).click()
    await expect(page.getByText("Despacho versão 2 gerado.")).toBeVisible()
    expect(enviados).toEqual([
      { text: `${PROPOSTO} Revisado.`, expectedVersion: 0, confidentialAcknowledged: false },
      { text: `${PROPOSTO} Revisado.`, expectedVersion: 1, confidentialAcknowledged: false },
    ])
    const versoes = page.getByRole("list", { name: "Versões do despacho" })
    await expect(versoes.getByRole("listitem")).toHaveCount(2)
    await expect(versoes.getByRole("listitem").first()).toContainText("Versão 2")
    await expect(versoes.getByRole("listitem").first()).toContainText("Mais recente")

    const baixado = page.waitForEvent("download")
    await page.getByRole("button", { name: "Baixar o PDF da versão 2" }).click()
    expect((await baixado).suggestedFilename()).toBe("PROC-DESPACHO-v2.pdf")
  })

  test("a IA redige o item resolvido com a origem de cada citação; o que ela inventou fica com o texto proposto", async ({
    page,
  }) => {
    const PARAGRAFO =
      "Quanto à memória de cálculo, ela consta dos autos, nos termos do art. 23 da Lei nº 14.133/2021."
    const REDIGIDO = `DO: Secretaria de Saúde\nAO: Procuradoria Municipal\n\n1. ${PARAGRAFO}\n2. Juntar a CND: atendido com a juntada de documento.`
    await comSessao(page)
    await comProcessoEDocumento(page)
    await page.route(`${API}/ai/status`, (r) => r.fulfill({ json: { available: true } }))
    await page.route(`${API}/organizations/*/ai-budget`, (r) =>
      r.fulfill({ json: { defined: true, available: true, limitAmount: 100, spentAmount: 1, remainingAmount: 99 } }),
    )
    await comManifestacoes(page, [manifestacao({ openFindings: 0, totalFindings: 2 })])
    await page.route(`${API}/procurement-processes/*/manifestations/m-1`, (r) =>
      r.fulfill({
        json: {
          manifestation: manifestacao({ openFindings: 0, totalFindings: 2 }),
          files: [manifestacao().currentFile],
          findings: [apontamento()],
        },
      }),
    )
    await page.route(`${API}/procurement-processes/*/manifestations/m-1/text`, (r) =>
      r.fulfill({ json: { revision: 1, source: "EXTRACTED", text: TEXTO, needsTranscription: false } }),
    )
    const quadro = [
      {
        position: 1,
        summary: "Incluir a memória de cálculo do quantitativo",
        excerpt: '"justificativa do quantitativo estimado"',
        attendance: "Justificativa de não aplicação · Atendido",
        measure: "A memória está nos autos.",
        open: false,
      },
      {
        position: 2,
        summary: "Juntar a CND",
        excerpt: '"juntar a certidão"',
        attendance: "Juntada de documento · Atendido",
        measure: "Peça 50.",
        open: false,
      },
    ]
    await page.route(`${API}/procurement-processes/*/manifestations/m-1/response/proposal`, (r) =>
      r.fulfill({ json: { text: PROPOSTO, board: quadro, findingsTotal: 2, findingsOpen: 0, version: 0 } }),
    )
    const pedidos: unknown[] = []
    await page.route(`${API}/procurement-processes/*/manifestations/m-1/response/draft`, (r) => {
      pedidos.push(r.request().postDataJSON())
      return r.fulfill({
        json: {
          text: REDIGIDO,
          board: quadro,
          findingsTotal: 2,
          findingsOpen: 0,
          version: 0,
          items: [
            {
              findingId: "ap-1",
              position: 1,
              drafted: true,
              citations: [
                { text: "art. 23", origin: "a manifestação" },
                { text: "14.133/2021", origin: "a nota do servidor" },
              ],
            },
            {
              findingId: "ap-2",
              position: 2,
              drafted: false,
              reason:
                'A IA citou "Acórdão TCU nº 1.234/2019", que não está nas fontes do item, mesmo na segunda tentativa: ficou o texto proposto.',
              citations: [],
            },
          ],
          calls: 2,
        },
      })
    })
    const enviados: unknown[] = []
    await page.route(`${API}/procurement-processes/*/manifestations/m-1/responses`, async (r) => {
      if (r.request().method() === "GET") return r.fulfill({ json: enviados.length > 0 ? [versao(1)] : [] })
      enviados.push(r.request().postDataJSON())
      return r.fulfill({ status: 201, json: versao(1) })
    })

    await page.goto(rota(`/processos/manifestacoes?id=${processo.id}&m=m-1`))
    await page.getByRole("button", { name: "Redigir Despacho" }).click()
    const texto = page.getByLabel("Texto do despacho")
    await expect(texto).toHaveValue(PROPOSTO)
    await page.getByRole("button", { name: "Redigir com IA" }).click()
    const enviar = page.getByRole("button", { name: "Enviar à IA" })
    await expect(enviar).toBeDisabled()
    await page.getByRole("checkbox", { name: /Estou ciente/ }).check()
    await enviar.click()

    await expect(texto).toHaveValue(REDIGIDO)
    expect(pedidos).toEqual([{ acknowledged: true }])
    const resultado = page.getByRole("region", { name: "Redação pela IA" })
    await expect(resultado).toContainText("1 item redigido pela IA de 2 em 2 chamadas.")
    const citacoes = resultado.getByRole("list", { name: "Citações do item 1" }).getByRole("listitem")
    await expect(citacoes).toHaveText(["art. 23 · a manifestação", "14.133/2021 · a nota do servidor"])
    await expect(resultado).toContainText("Texto proposto")
    await expect(resultado).toContainText('A IA citou "Acórdão TCU nº 1.234/2019"')

    await page.getByRole("button", { name: "Confirmar e Gerar" }).click()
    await expect(page.getByText("Despacho versão 1 gerado.")).toBeVisible()
    expect(enviados).toEqual([{ text: REDIGIDO, expectedVersion: 0, confidentialAcknowledged: false }])
  })
})

test.describe("o recorte do PDF no navegador", () => {
  const MB = 1024 * 1024

  /**
   * A íntegra de teste: `paginas` páginas com a largura 100 + i na página i e
   * um anexo de bytes que não se comprimem, como as imagens de um digitalizado.
   * O anexo fica no catálogo, fora das páginas, e o recorte não o leva.
   */
  async function integra(paginas: number, peso: number): Promise<Buffer> {
    const documento = await PDFDocument.create()
    for (let i = 1; i <= paginas; i++) documento.addPage([100 + i, 300])
    await documento.attach(randomBytes(peso), "digitalizacao.bin", { mimeType: "application/octet-stream" })
    return Buffer.from(await documento.save())
  }

  /** O arquivo de um envio multipart: o nome, como o navegador mandou, e o PDF. */
  function arquivoDoEnvio(corpo: Buffer) {
    const texto = corpo.toString("latin1")
    const inicio = texto.indexOf("%PDF-")
    const fim = texto.lastIndexOf("%%EOF") + "%%EOF".length
    return { nome: /filename="([^"]*)"/.exec(corpo.toString("utf8"))?.[1], pdf: corpo.subarray(inicio, fim) }
  }

  async function graves(page: Page) {
    const { violations } = await new AxeBuilder({ page }).include('section[aria-label="Recorte do PDF"]').analyze()
    return violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => v.id)
  }

  test("a íntegra acima de 20 MB fica no computador: só as páginas escolhidas sobem", async ({ page }) => {
    await comSessao(page)
    await comProcessoEDocumento(page)
    const arquivo = await integra(12, 21 * MB)
    expect(arquivo.length).toBeGreaterThan(20 * MB)
    const envios: Buffer[] = []
    const lista: Record<string, unknown>[] = []
    const nova = manifestacao({
      kind: "ORDER",
      kindLabel: "Despacho",
      issuer: "Secretaria de Obras",
      issuerNumber: undefined,
      label: "Despacho · Secretaria de Obras",
      currentFile: {
        ...manifestacao().currentFile,
        fileName: "integra (páginas 3 a 5).pdf",
        byteSize: 2048,
        textAvailable: false,
      },
      openFindings: 0,
      openConditioningFindings: 0,
      totalFindings: 0,
    })
    await page.route(`${API}/procurement-processes/*/manifestations`, async (r) => {
      if (r.request().method() !== "POST") return r.fulfill({ json: lista })
      envios.push(r.request().postDataBuffer() ?? Buffer.alloc(0))
      lista.push(nova)
      return r.fulfill({ status: 201, json: nova })
    })
    await page.route(`${API}/procurement-processes/*/manifestations/m-1`, (r) =>
      r.fulfill({ json: { manifestation: nova, files: [nova.currentFile], findings: [] } }),
    )
    await page.route(`${API}/procurement-processes/*/manifestations/m-1/text`, (r) =>
      r.fulfill({ json: { revision: 1, source: "NONE", text: "", needsTranscription: true } }),
    )

    await page.goto(rota(`/processos/manifestacoes?id=${processo.id}`))
    await page.getByRole("button", { name: "Anexar Manifestação" }).click()
    await page.locator('input[type="file"]').setInputFiles({ name: "integra.pdf", mimeType: "application/pdf", buffer: arquivo })
    const recorte = page.getByRole("region", { name: "Recorte do PDF" })
    await expect(recorte).toContainText("acima de 20 MB. Recorte as páginas da manifestação")
    await page.getByLabel(/Órgão ou Unidade Emissora/).fill("Secretaria de Obras")
    const anexar = page.getByRole("button", { name: "Anexar", exact: true })
    await expect(anexar).toBeDisabled()
    await expect(page.getByText("Recorte as páginas da manifestação: o arquivo passa de 20 MB.")).toHaveCount(1)

    await recorte.getByRole("button", { name: "Recortar Páginas" }).click()
    await expect(recorte).toContainText("O PDF tem 12 páginas. Escolha as páginas da manifestação.")
    await expect(recorte.getByRole("button", { name: "Enviar o Arquivo Inteiro" })).toHaveCount(0)
    await recorte.getByLabel("Da Página").fill("3")
    await recorte.getByLabel("Até a Página").fill("13")
    await expect(recorte.getByRole("button", { name: "Recortar", exact: true })).toBeDisabled()
    await expect(recorte).toContainText("Informe um intervalo de páginas entre 1 e 12, da menor para a maior.")
    await recorte.getByLabel("Até a Página").fill("5")
    await recorte.getByRole("button", { name: "Recortar", exact: true }).click()
    await expect(recorte).toContainText(/Vai só o recorte: integra \(páginas 3 a 5\)\.pdf, \d/)
    expect(await graves(page)).toEqual([])

    await expect(anexar).toBeEnabled()
    await anexar.click()
    await expect(
      page.getByText("Manifestação anexada. O arquivo não tem texto: cole a transcrição antes dos apontamentos."),
    ).toBeVisible()
    await expect(page).toHaveURL(/m=m-1/)

    expect(envios).toHaveLength(1)
    const corpo = envios[0]!
    // Sobem só as três páginas: o anexo de 21 MB ficou no computador.
    expect(corpo.length).toBeLessThan(64 * 1024)
    const enviado = arquivoDoEnvio(corpo)
    expect(enviado.nome).toBe("integra (páginas 3 a 5).pdf")
    const pecas = await PDFDocument.load(enviado.pdf)
    expect(pecas.getPages().map((p) => p.getWidth())).toEqual([103, 104, 105])
  })

  test("o PDF protegido não se recorta e a tela manda baixar a peça no GPI", async ({ page }) => {
    await comSessao(page)
    await comProcessoEDocumento(page)
    await comManifestacoes(page, [])
    await page.goto(rota(`/processos/manifestacoes?id=${processo.id}`))
    await page.getByRole("button", { name: "Anexar Manifestação" }).click()
    await page.locator('input[type="file"]').setInputFiles({
      name: "protegido.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from(PDF_PROTEGIDO, "base64"),
    })
    const recorte = page.getByRole("region", { name: "Recorte do PDF" })
    await recorte.getByRole("button", { name: "Recortar Páginas" }).click()
    await expect(recorte).toContainText(
      "O PDF é protegido e não pode ser recortado aqui. Baixe a peça no GPI e anexe-a.",
    )
    // Pequeno, ele ainda pode subir inteiro: o servidor lê o que puder.
    await page.getByLabel(/Órgão ou Unidade Emissora/).fill("Gabinete")
    await expect(page.getByRole("button", { name: "Anexar", exact: true })).toBeEnabled()
  })
})
