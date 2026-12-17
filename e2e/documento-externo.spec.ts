import { expect, type Page, test } from "@playwright/test"

import { comProcessoEDocumento, comSessao, processo, rota, sessaoServidor } from "./api"

/**
 * O documento feito fora da plataforma, guardado como versão 0 (ADR-105 do
 * back-end): anexado no assistente de incorporação ou depois, no cartão do
 * documento, sempre baixável como chegou. Não conclui o documento e some das
 * ações quando o documento já tem v1 ou o processo está encerrado.
 */
const API = "**/api/v1"

const DEPARTAMENTO_ID = "8a7b6c5d-4e3f-4a2b-9c8d-7e6f5a4b3c2d"
const SHA = "0123456789abcdef".repeat(4)

const incorporado = {
  ...processo,
  processNumber: "PROC-2026-000008",
  externalProtocolNumber: "004521/2025",
  origin: "IMPORTED",
  externalOpenedOn: "2025-10-07",
  importedAt: "2026-12-13T01:30:00Z",
}

function revisaoApi(tipo: string, numero: number, vigente: boolean, extra: Record<string, unknown> = {}) {
  return {
    documentType: tipo,
    revision: numero,
    current: vigente,
    fileName: `${tipo.toLowerCase()}-r${numero}.pdf`,
    mediaType: "application/pdf",
    byteSize: 182_431,
    sha256: SHA,
    textAvailable: true,
    attachedBy: "Maria Costa Andrade",
    attachedAt: "2026-12-13T01:30:00Z",
    ...extra,
  }
}

/** O que um envio multipart levou: o nome do arquivo e a parte `dados`, se veio. */
function lerEnvio(corpo: string) {
  const arquivo = /name="file"; filename="([^"]+)"/.exec(corpo)?.[1] ?? null
  const dados = /name="dados"[^]*?\r\n\r\n(\{[^]*?\})\r\n/.exec(corpo)?.[1]
  return { arquivo, dados: dados ? (JSON.parse(dados) as Record<string, unknown>) : null }
}

async function noAssistente(page: Page) {
  await comSessao(page)
  await page.route(`${API}/organizations/*`, (r) => r.fulfill({ json: { ...sessaoServidor.organization, version: 1 } }))
  await page.route(`${API}/organizations/*/departments`, (r) =>
    r.fulfill({
      json: [
        {
          id: DEPARTAMENTO_ID,
          name: "Secretaria de Administração",
          organizationId: sessaoServidor.organization.id,
          acronym: null,
          active: true,
          version: 0,
        },
      ],
    }),
  )
}

async function preencherAteOsDocumentosDeFora(page: Page) {
  await page.goto(rota("/processos/incorporar"))
  await page.getByRole("button", { name: /Pregão Eletrônico/ }).click()
  await page.getByRole("button", { name: /Continuar/ }).click()
  await page.getByRole("button", { name: /Secretaria requisitante/ }).click()
  await page.getByRole("option", { name: "Secretaria de Administração" }).click()
  await page.getByPlaceholder(/Modernização dos laboratórios/).fill("Aquisição de mobiliário escolar")
  await page.getByPlaceholder(/Aquisição de 150 microcomputadores/).fill("Carteiras e mesas")
  await page.getByLabel(/Número do Processo no Órgão/).fill("004521/2025")
  await page.getByLabel(/Data de Abertura no Órgão/).fill("2025-10-07")
  await page.getByRole("button", { name: /Continuar/ }).click()
  await page.getByRole("button", { name: /Continuar/ }).click()
  await expect(page.getByRole("heading", { name: "Documentos de Fora" })).toBeVisible()
}

const PDF = (nome: string) => ({ name: nome, mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.7\n%%EOF") })

test("no assistente: cada documento escolhe arquivo ou elaboração, e os arquivos sobem depois do processo", async ({
  page,
}) => {
  await noAssistente(page)
  const ordem: string[] = []
  const envios: Array<{ tipo: string; arquivo: string | null; dados: Record<string, unknown> | null }> = []
  let lista: unknown[] = []
  await page.route(`${API}/procurement-processes**`, async (r) => {
    if (r.request().method() === "POST") {
      ordem.push("processo")
      lista = [incorporado]
      await r.fulfill({ json: incorporado })
      return
    }
    await r.fulfill({ json: { content: lista, totalElements: lista.length, number: 0, totalPages: 1 } })
  })
  await page.route(`${API}/procurement-processes/*/documents/*/external-versions`, async (r) => {
    const tipo = new URL(r.request().url()).pathname.split("/").at(-2) ?? ""
    ordem.push(tipo)
    envios.push({ tipo, ...lerEnvio(r.request().postDataBuffer()?.toString("latin1") ?? "") })
    await r.fulfill({ status: 201, json: revisaoApi(tipo, 1, true) })
  })

  await preencherAteOsDocumentosDeFora(page)
  const etp = page.getByRole("region", { name: "Estudo Técnico Preliminar" })
  const tr = page.getByRole("region", { name: "Termo de Referência" })
  await expect(etp.getByText("Elaborar na plataforma")).toBeVisible()
  await expect(page.getByRole("region", { name: "Edital de Licitação" }).getByText("Elaborar na plataforma")).toBeVisible()

  // O formato errado é barrado antes de subir.
  await etp.locator('input[type="file"]').setInputFiles({ name: "etp.txt", mimeType: "text/plain", buffer: Buffer.from("x") })
  await expect(etp.getByText("O documento precisa ser PDF ou DOCX.")).toBeVisible()
  const incorporar = page.getByRole("button", { name: "Incorporar Processo →" })
  await expect(incorporar).toBeDisabled()
  await etp.getByRole("button", { name: "Remover arquivo" }).click()

  await etp.locator('input[type="file"]').setInputFiles(PDF("ETP assinado.pdf"))
  await expect(etp.getByText("Versão 0 feita fora")).toBeVisible()
  await etp.getByLabel("Quem Elaborou").fill("Maria da Silva")
  await etp.getByLabel("Data do Documento").fill("2099-01-01")
  await expect(etp.getByText("A data do documento não pode ser futura.")).toBeVisible()
  await expect(incorporar).toBeDisabled()
  await etp.getByLabel("Data do Documento").fill("2025-10-20")
  await tr.locator('input[type="file"]').setInputFiles({
    name: "tr.docx",
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    buffer: Buffer.from("PK\u0003\u0004"),
  })
  await expect(page.getByText("Documentos de fora", { exact: true }).locator("xpath=following-sibling::dd")).toHaveText(
    "ETP · TR",
  )

  await incorporar.click()
  // A incorporação termina na conferência da divisão, um documento por vez (ADR-129 do back-end).
  await expect(page).toHaveURL(new RegExp(`/processos/conferir-divisao/?\\?id=${incorporado.id}&tipo=etp&fila=tr$`))
  expect(ordem).toEqual(["processo", "ETP", "TR"])
  expect(envios).toEqual([
    {
      tipo: "ETP",
      arquivo: "ETP assinado.pdf",
      dados: { externalAuthor: "Maria da Silva", externalDatedOn: "2025-10-20", pieceNumber: null },
    },
    { tipo: "TR", arquivo: "tr.docx", dados: null },
  ])
  await expect(
    page.getByText("Processo incorporado com 2 documentos de fora. Confira a divisão de cada um em seções."),
  ).toBeVisible()
})

test("no assistente: o duplo clique em Incorporar Processo cria um processo só e sobe o arquivo uma vez", async ({
  page,
}) => {
  // Auditoria do plano: o segundo clique chegava antes de o botão ficar desligado,
  // e o servidor gravava dois processos com o mesmo número no órgão.
  await noAssistente(page)
  const ordem: string[] = []
  await page.route(`${API}/procurement-processes**`, async (r) => {
    if (r.request().method() === "POST") {
      ordem.push("processo")
      // A resposta demora, como na rede de verdade: o segundo clique chega com o primeiro em curso.
      await new Promise((pronto) => setTimeout(pronto, 400))
      await r.fulfill({ json: incorporado })
      return
    }
    await r.fulfill({ json: { content: [incorporado], totalElements: 1, number: 0, totalPages: 1 } })
  })
  await page.route(`${API}/procurement-processes/*/documents/*/external-versions`, async (r) => {
    ordem.push(new URL(r.request().url()).pathname.split("/").at(-2) ?? "")
    await r.fulfill({ status: 201, json: revisaoApi("ETP", 1, true) })
  })

  await preencherAteOsDocumentosDeFora(page)
  const etp = page.getByRole("region", { name: "Estudo Técnico Preliminar" })
  await etp.locator('input[type="file"]').setInputFiles(PDF("ETP assinado.pdf"))
  await page.getByRole("button", { name: "Incorporar Processo →" }).dblclick()

  // Um documento só: a fila vem vazia.
  await expect(page).toHaveURL(new RegExp(`/processos/conferir-divisao/?\\?id=${incorporado.id}&tipo=etp(&fila=)?$`))
  expect(ordem).toEqual(["processo", "ETP"])
})

test("no assistente: um arquivo recusado não desfaz o processo, e a pessoa vai a ele", async ({ page }) => {
  await noAssistente(page)
  await page.route(`${API}/procurement-processes**`, (r) =>
    r.request().method() === "POST"
      ? r.fulfill({ json: incorporado })
      : r.fulfill({ json: { content: [], totalElements: 0, number: 0, totalPages: 1 } }),
  )
  await page.route(`${API}/procurement-processes/*/documents/*/external-versions`, (r) =>
    r.fulfill({ status: 400, json: { detail: "O documento contém macro." } }),
  )
  await preencherAteOsDocumentosDeFora(page)
  await page
    .getByRole("region", { name: "Estudo Técnico Preliminar" })
    .locator('input[type="file"]')
    .setInputFiles(PDF("etp.pdf"))
  await page.getByRole("button", { name: "Incorporar Processo →" }).click()

  await expect(page).toHaveURL(new RegExp(`/processos/detalhe/?\\?id=${processo.id}$`))
  await expect(page.getByText(/Processo incorporado\. Não foi possível anexar: ETP \(O documento contém macro\.\)/)).toBeVisible()
})

/** O processo incorporado na capa, com as revisões de fora servidas e anexáveis. */
async function naCapa(page: Page, revisoes: unknown[], extra: Record<string, unknown> = {}) {
  await comSessao(page)
  await comProcessoEDocumento(page)
  const atual = { ...incorporado, ...extra }
  await page.route(`${API}/procurement-processes/*`, (r) => r.fulfill({ json: atual }))
  let servidas = [...revisoes]
  await page.route(`${API}/procurement-processes/*/external-documents`, (r) => r.fulfill({ json: servidas }))
  const enviados: Array<{ tipo: string; arquivo: string | null; dados: Record<string, unknown> | null }> = []
  await page.route(`${API}/procurement-processes/*/documents/*/external-versions`, async (r) => {
    const tipo = new URL(r.request().url()).pathname.split("/").at(-2) ?? ""
    const envio = lerEnvio(r.request().postDataBuffer()?.toString("latin1") ?? "")
    enviados.push({ tipo, ...envio })
    const numero = servidas.filter((v) => (v as { documentType: string }).documentType === tipo).length + 1
    const nova = revisaoApi(tipo, numero, true, { fileName: envio.arquivo })
    servidas = [
      nova,
      ...servidas.map((v) => ((v as { documentType: string }).documentType === tipo ? { ...(v as object), current: false } : v)),
    ]
    await r.fulfill({ status: 201, json: nova })
  })
  const baixados: string[] = []
  await page.route(`${API}/procurement-processes/*/documents/*/external-versions/*/file`, async (r) => {
    baixados.push(new URL(r.request().url()).pathname)
    await r.fulfill({
      body: Buffer.from("%PDF-1.7 original"),
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": "attachment; filename*=UTF-8''ETP%20assinado.pdf",
        // Como o servidor faz no CORS: sem isto, o navegador esconde o nome da tela.
        "Access-Control-Expose-Headers": "Content-Disposition",
      },
    })
  })
  await page.route(`${API}/procurement-processes/*/trail`, (r) =>
    r.fulfill({
      json: [
        {
          event: "DOCUMENT_EXTERNAL_VERSION_ATTACHED",
          actorName: "Maria Costa Andrade",
          occurredAt: "2026-12-13T01:30:00Z",
          reason: "ETP · versão 0 feita fora · revisão 2 · etp-r2.pdf (178 KB)",
        },
      ],
    }),
  )
  return { enviados, baixados }
}

test("na capa: a versão 0 com as revisões, o download como chegou e a revisão seguinte", async ({ page }) => {
  const { enviados, baixados } = await naCapa(page, [revisaoApi("ETP", 2, true, { externalAuthor: "Maria da Silva" }), revisaoApi("ETP", 1, false)])
  await page.goto(rota(`/processos/detalhe?id=${processo.id}`))

  await expect(page.getByText("Origem Externa")).toBeVisible()
  await expect(page.getByText("Versão 0 · revisão 2")).toBeVisible()
  await expect(page.getByText("Elaborado por Maria da Silva")).toBeVisible()
  // A versão 0 não conclui o documento: o ETP segue para elaborar.
  await expect(page.getByRole("button", { name: /Elaborar ETP|Continuar ETP|Abrir ETP/ })).toBeVisible()
  await expect(page.getByText("Documento de Fora Anexado")).toBeVisible()
  await expect(page.getByText("ETP · versão 0 feita fora · revisão 2 · etp-r2.pdf (178 KB)")).toBeVisible()

  const download = page.waitForEvent("download")
  await page.getByRole("button", { name: "Baixar etp-r2.pdf, revisão 2" }).click()
  expect((await download).suggestedFilename()).toBe("ETP assinado.pdf")
  expect(baixados).toEqual([`/api/v1/procurement-processes/${processo.id}/documents/ETP/external-versions/2/file`])

  await page.getByRole("button", { name: "Ver 1 revisão anterior" }).click()
  await page.getByRole("button", { name: "Baixar etp-r1.pdf, revisão 1" }).click()
  await expect.poll(() => baixados.at(-1)).toContain("/documents/ETP/external-versions/1/file")

  // O TR, sem versão 0, oferece o envio; o ETP, com ela, a revisão seguinte.
  await expect(page.getByRole("button", { name: "Anexar Documento Feito Fora" })).toHaveCount(1)
  // Com a versão 0, o documento é peça dos autos: não sai do processo.
  await page.getByRole("button", { name: "Anexar Nova Revisão" }).click()
  const painel = page.getByRole("region", { name: "Anexar ETP feito fora" })
  await expect(painel.getByText(/vira a revisão seguinte da versão 0/)).toBeVisible()
  await expect(painel.getByRole("button", { name: "Anexar" })).toBeDisabled()
  await painel.locator('input[type="file"]').setInputFiles(PDF("ETP retificado.pdf"))
  await painel.getByRole("button", { name: "Anexar" }).click()

  await expect(page.getByText("ETP anexado como versão 0, revisão 3.")).toBeVisible()
  await expect(page.getByText("Versão 0 · revisão 3")).toBeVisible()
  await expect(page.getByText("ETP retificado.pdf")).toBeVisible()
  await expect(painel).toHaveCount(0)
  expect(enviados).toEqual([{ tipo: "ETP", arquivo: "ETP retificado.pdf", dados: null }])
})

test("na capa: o primeiro envio pelo cartão, com quem elaborou e a data, e a recusa do servidor à vista", async ({
  page,
}) => {
  const { enviados } = await naCapa(page, [])
  await page.goto(rota(`/processos/detalhe?id=${processo.id}`))
  await expect(page.getByText("Origem Externa")).toHaveCount(0)
  await expect(page.getByRole("button", { name: "Anexar Documento Feito Fora" })).toHaveCount(2)

  await page.getByRole("button", { name: "Anexar Documento Feito Fora" }).first().click()
  const painel = page.getByRole("region", { name: "Anexar ETP feito fora" })
  await painel.getByRole("button", { name: "Cancelar" }).click()
  await expect(painel).toHaveCount(0)

  await page.getByRole("button", { name: "Anexar Documento Feito Fora" }).first().click()
  await painel.locator('input[type="file"]').setInputFiles(PDF("etp.pdf"))
  await painel.getByLabel("Quem Elaborou").fill("  Maria da Silva ")
  await painel.getByLabel("Data do Documento").fill("2025-10-20")
  await painel.getByLabel("Nº da Peça").fill(" 000016 ")
  await painel.getByRole("button", { name: "Anexar" }).click()
  await expect(page.getByText("Versão 0 · revisão 1")).toBeVisible()
  expect(enviados).toEqual([
    {
      tipo: "ETP",
      arquivo: "etp.pdf",
      dados: { externalAuthor: "Maria da Silva", externalDatedOn: "2025-10-20", pieceNumber: "000016" },
    },
  ])

  await page.unroute(`${API}/procurement-processes/*/documents/*/external-versions`)
  await page.route(`${API}/procurement-processes/*/documents/*/external-versions`, (r) =>
    r.fulfill({
      status: 400,
      json: {
        detail:
          "Os documentos feitos fora do órgão chegaram ao limite de 100 MB. Fale com o administrador da plataforma para enviar outro arquivo.",
      },
    }),
  )
  await page.getByRole("button", { name: "Anexar Documento Feito Fora" }).click()
  const doTr = page.getByRole("region", { name: "Anexar TR feito fora" })
  await doTr.locator('input[type="file"]').setInputFiles(PDF("tr.pdf"))
  await doTr.getByRole("button", { name: "Anexar" }).click()
  await expect(doTr.getByText(/chegaram ao limite de 100 MB/)).toBeVisible()
  await expect(doTr).toBeVisible()
})

test("na capa: encerrado ou com v1, a versão 0 segue baixável, mas não se anexa", async ({ page }) => {
  await naCapa(page, [revisaoApi("ETP", 1, true)], { status: "CLOSED", stage: "CLOSED" })
  await page.goto(rota(`/processos/detalhe?id=${processo.id}`))
  await expect(page.getByText("Versão 0 · revisão 1")).toBeVisible()
  await expect(page.getByRole("button", { name: "Baixar etp-r1.pdf, revisão 1" })).toBeVisible()
  await expect(page.getByRole("button", { name: /Anexar Documento Feito Fora|Anexar Nova Revisão/ })).toHaveCount(0)
})

test("na capa: o documento com v1 não oferece a versão 0", async ({ page }) => {
  await naCapa(page, [])
  await page.route(`${API}/generated-documents`, (r) =>
    r.fulfill({
      json: [
        {
          processId: processo.id,
          processNumber: incorporado.processNumber,
          processObject: processo.objectDescription,
          documentType: "ETP",
          documentVersion: 1,
          generatedAt: "2026-12-13T01:30:00Z",
          files: [],
        },
      ],
    }),
  )
  await page.goto(rota(`/processos/detalhe?id=${processo.id}`))
  await expect(page.getByRole("button", { name: "Visualizar Documento" })).toBeVisible()
  // Só o TR, ainda sem v1, oferece o envio.
  await expect(page.getByRole("button", { name: "Anexar Documento Feito Fora" })).toHaveCount(1)
  await page.getByRole("button", { name: "Anexar Documento Feito Fora" }).click()
  await expect(page.getByRole("region", { name: "Anexar TR feito fora" })).toBeVisible()
})

test("no editor: a versão 0 vigente à vista, para conferir sem sair", async ({ page }) => {
  const { baixados } = await naCapa(page, [revisaoApi("ETP", 2, true), revisaoApi("ETP", 1, false), revisaoApi("TR", 1, true)])
  await page.goto(rota(`/processos/documento?id=${processo.id}&tipo=etp`))
  await expect(page.getByText("Versão 0 feita fora")).toBeVisible()
  await expect(page.getByText("etp-r2.pdf")).toBeVisible()
  await expect(page.getByText("tr-r1.pdf")).toHaveCount(0)
  await page.getByRole("button", { name: "Baixar etp-r2.pdf, revisão 2" }).click()
  await expect.poll(() => baixados).toEqual([`/api/v1/procurement-processes/${processo.id}/documents/ETP/external-versions/2/file`])
})
