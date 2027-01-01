import { expect, type Page, type Route, test } from "@playwright/test"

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

/** Do começo até o passo dos documentos, com o Pregão Eletrônico como modalidade vigente. */
async function nosDocumentos(page: Page) {
  await page.goto(rota("/processos/incorporar"))
  await page.getByRole("button", { name: /Pregão Eletrônico/ }).click()
  await page.getByRole("button", { name: /Continuar/ }).click()
  await expect(page.getByRole("heading", { name: "Documentos do Processo" })).toBeVisible()
}

/** Dos documentos à revisão, com os dados preenchidos. */
async function ateARevisao(page: Page) {
  await page.getByRole("button", { name: /Continuar/ }).click()
  await expect(page.getByRole("heading", { name: "Dados do Processo" })).toBeVisible()
  await page.getByRole("button", { name: /Secretaria requisitante/ }).click()
  await page.getByRole("option", { name: "Secretaria de Administração" }).click()
  await page.getByPlaceholder(/Modernização dos laboratórios/).fill("Aquisição de mobiliário escolar")
  await page.getByPlaceholder(/Aquisição de 150 microcomputadores/).fill("Carteiras e mesas")
  await page.getByLabel(/Número do Processo no Órgão/).fill("004521/2025")
  await page.getByLabel(/Data de Abertura no Órgão/).fill("2025-10-07")
  await page.getByRole("button", { name: /Continuar/ }).click()
  await expect(page.getByRole("heading", { name: "Revisão" })).toBeVisible()
}

const PDF = (nome: string) => ({ name: nome, mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.7\n%%EOF") })

/** A linha de uma versão no assistente: "TR, versão 1 de 2: tr-v1.pdf". */
const versao = (page: Page, rotulo: string) => page.getByRole("listitem", { name: rotulo, exact: true })

interface Envio {
  tipo: string
  arquivo: string | null
  dados: Record<string, unknown> | null
}

/**
 * O servidor da incorporação: cria o processo e grava os DFDs e as versões de
 * fora. `recusar` diz o motivo por nome de arquivo, e pode mudar no meio do teste.
 */
async function servidorDaIncorporacao(page: Page, recusar: Record<string, string> = {}) {
  const ordem: string[] = []
  const envios: Envio[] = []
  const estado = { criacao: "", recusar: { ...recusar } }
  let lista: unknown[] = []
  await page.route(`${API}/procurement-processes**`, async (r) => {
    if (r.request().method() === "POST") {
      ordem.push("processo")
      estado.criacao = r.request().postDataBuffer()?.toString("latin1") ?? ""
      lista = [incorporado]
      await r.fulfill({ json: incorporado })
      return
    }
    await r.fulfill({ json: { content: lista, totalElements: lista.length, number: 0, totalPages: 1 } })
  })
  const gravar = (tipo: string) => async (r: Route) => {
    const envio = lerEnvio(r.request().postDataBuffer()?.toString("latin1") ?? "")
    const motivo = envio.arquivo ? estado.recusar[envio.arquivo] : undefined
    if (motivo) {
      await r.fulfill({ status: 400, json: { detail: motivo } })
      return
    }
    ordem.push(tipo)
    envios.push({ tipo, ...envio })
    await r.fulfill({ status: 201, json: tipo === "DFD" ? {} : revisaoApi(tipo, 1, true, { fileName: envio.arquivo }) })
  }
  await page.route(`${API}/procurement-processes/*/dfds`, (r) =>
    r.request().method() === "POST" ? gravar("DFD")(r) : r.fulfill({ json: [] }),
  )
  await page.route(`${API}/procurement-processes/*/documents/*/external-versions`, (r) =>
    gravar(new URL(r.request().url()).pathname.split("/").at(-2) ?? "")(r),
  )
  return { ordem, envios, estado }
}

test("no assistente: todos os documentos, com as versões e os DFDs, sobem depois do processo, na ordem", async ({
  page,
}) => {
  await noAssistente(page)
  const { ordem, envios, estado } = await servidorDaIncorporacao(page)
  await nosDocumentos(page)

  // Cada arquivo do DFD vira um DFD do processo.
  await page.getByLabel("Arquivos do processo").setInputFiles([PDF("dfd-saude.pdf"), PDF("dfd-educacao.pdf")])
  await expect(page.getByRole("listitem", { name: "DFD: dfd-saude.pdf" })).toBeVisible()
  await expect(page.getByRole("listitem", { name: "DFD: dfd-educacao.pdf" })).toBeVisible()

  // O formato errado é barrado antes de subir, e o passo não segue.
  const continuar = page.getByRole("button", { name: /Continuar/ })
  await page.getByLabel("Arquivos do processo").setInputFiles({ name: "etp.txt", mimeType: "text/plain", buffer: Buffer.from("x") })
  await expect(page.getByText("O documento precisa ser PDF ou DOCX.")).toBeVisible()
  await expect(continuar).toBeDisabled()
  await page.getByRole("button", { name: "Remover etp.txt" }).click()

  await page.getByLabel("Arquivos do processo").setInputFiles(PDF("etp.pdf"))
  const etp = versao(page, "ETP, versão 1 de 1: etp.pdf")
  await etp.getByRole("button", { name: /Informar Data, Autor e Nº/ }).click()
  await etp.getByLabel("Quem Elaborou").fill("Maria da Silva")
  await etp.getByLabel("Data do Documento").fill("2099-01-01")
  await expect(etp.getByText("A data do documento não pode ser futura.")).toBeVisible()
  await expect(continuar).toBeDisabled()
  await etp.getByLabel("Data do Documento").fill("2025-10-20")

  // Três retificações do TR: a ordem é da pessoa, e a última é a vigente.
  await page.getByLabel("Arquivos do processo").setInputFiles([PDF("tr-v2.pdf"), PDF("tr-v1.pdf")])
  await page.getByRole("button", { name: "Subir tr-v1.pdf" }).click()
  await expect(versao(page, "TR, versão 1 de 2: tr-v1.pdf")).toBeVisible()
  await expect(versao(page, "TR, versão 2 de 2: tr-v2.pdf").getByText("Vigente")).toBeVisible()

  // O documento da modalidade anterior entra como histórico.
  const aviso = page.getByRole("region", { name: "Aviso de Contratação Direta" })
  await page.getByLabel("Arquivos do processo").setInputFiles(PDF("aviso.pdf"))
  await expect(aviso.getByText("Fora da modalidade vigente")).toBeVisible()
  await expect(versao(page, "Aviso, versão 1 de 1: aviso.pdf")).toBeVisible()

  await ateARevisao(page)
  const revisao = page.getByRole("list", { name: "Documentos a incorporar" })
  await expect(revisao.getByText("2 arquivos, um DFD cada")).toBeVisible()
  await expect(revisao.getByText("2 versões de fora; a última é a vigente")).toBeVisible()
  await expect(revisao.getByText("Fora da modalidade vigente")).toBeVisible()
  await page.getByRole("button", { name: "Incorporar Processo →" }).click()

  // A conferência da divisão é só dos documentos da modalidade vigente (ADR-129 do back-end).
  await expect(page).toHaveURL(new RegExp(`/processos/conferir-divisao/?\\?id=${incorporado.id}&tipo=etp&fila=tr$`))
  await expect(
    page.getByText("Processo incorporado com 6 arquivos. Confira a divisão em seções da versão vigente de cada documento."),
  ).toBeVisible()
  expect(ordem).toEqual(["processo", "DFD", "DFD", "ETP", "TR", "TR", "AVISO"])
  expect(envios.map((envio) => envio.arquivo)).toEqual([
    "dfd-saude.pdf",
    "dfd-educacao.pdf",
    "etp.pdf",
    "tr-v1.pdf",
    "tr-v2.pdf",
    "aviso.pdf",
  ])
  expect(envios[0]?.dados).toEqual({
    departmentId: DEPARTAMENTO_ID,
    fileName: "dfd-saude.pdf",
    items: [],
    expectedCompletionDate: null,
    problemDescription: null,
  })
  expect(envios[2]?.dados).toEqual({ externalAuthor: "Maria da Silva", externalDatedOn: "2025-10-20", pieceNumber: null })
  expect(envios[3]?.dados).toBeNull()
  // O processo nasce com o Aviso entre os documentos, e sem arquivo de DFD na criação.
  expect(estado.criacao).toContain('"AVISO"')
  expect(estado.criacao).not.toContain('name="file"')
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

  await nosDocumentos(page)
  await page.getByLabel("Arquivos do processo").setInputFiles(PDF("etp.pdf"))
  await ateARevisao(page)
  await page.getByRole("button", { name: "Incorporar Processo →" }).dblclick()

  // Um documento só: a fila vem vazia.
  await expect(page).toHaveURL(new RegExp(`/processos/conferir-divisao/?\\?id=${incorporado.id}&tipo=etp(&fila=)?$`))
  expect(ordem).toEqual(["processo", "ETP"])
})

test("no assistente: o arquivo recusado fica à vista, e Tentar de Novo sobe só o que faltou", async ({ page }) => {
  await noAssistente(page)
  const { ordem, estado } = await servidorDaIncorporacao(page, { "tr-v2.pdf": "O documento contém macro." })
  await nosDocumentos(page)
  await page.getByLabel("Arquivos do processo").setInputFiles([PDF("tr-v1.pdf"), PDF("tr-v2.pdf")])
  await page.getByLabel("Arquivos do processo").setInputFiles(PDF("edital.pdf"))
  await ateARevisao(page)
  await page.getByRole("button", { name: "Incorporar Processo →" }).click()

  // O processo existe; a falha não o desfaz e a tela fica no assistente.
  const painel = page.getByRole("region", { name: "Arquivos que não subiram" })
  await expect(painel.getByRole("heading", { name: "Processo Incorporado" })).toBeVisible()
  await expect(painel.getByText("Termo de Referência: tr-v2.pdf")).toBeVisible()
  await expect(painel.getByText("Motivo: O documento contém macro.")).toBeVisible()
  expect(ordem).toEqual(["processo", "TR", "EDITAL"])

  // O arquivo corrigido no órgão: o servidor passa a aceitar.
  estado.recusar = {}
  await painel.getByRole("button", { name: "Tentar de Novo" }).click()
  await expect(page).toHaveURL(new RegExp(`/processos/conferir-divisao/?\\?id=${incorporado.id}&tipo=tr&fila=edital$`))
  // Sem criar outro processo, e sem reenviar a v1 nem o Edital.
  expect(ordem).toEqual(["processo", "TR", "EDITAL", "TR"])
})

test("no assistente: quem sai com arquivo faltando vê o aviso no cartão, até anexar", async ({ page }) => {
  await noAssistente(page)
  await servidorDaIncorporacao(page, {
    "tr-v2.pdf": "O documento contém macro.",
    "dfd-obras.pdf": "O DFD está corrompido.",
  })
  await nosDocumentos(page)
  await page.getByLabel("Arquivos do processo").setInputFiles(PDF("dfd-obras.pdf"))
  await page.getByLabel("Arquivos do processo").setInputFiles([PDF("tr-v1.pdf"), PDF("tr-v2.pdf")])
  await ateARevisao(page)
  await page.getByRole("button", { name: "Incorporar Processo →" }).click()
  const painel = page.getByRole("region", { name: "Arquivos que não subiram" })
  await expect(painel.getByText("DFD: dfd-obras.pdf")).toBeVisible()
  await expect(painel.getByText("Termo de Referência: tr-v2.pdf")).toBeVisible()

  // A capa do processo, com a v1 do TR que subiu.
  const { enviados } = await naCapa(page, [revisaoApi("TR", 1, true, { fileName: "tr-v1.pdf" })])
  await page.route(`${API}/procurement-processes/*/dfds`, (r) => r.fulfill({ json: [] }))
  await painel.getByRole("button", { name: "Ir para o Processo" }).click()
  await expect(page).toHaveURL(new RegExp(`/processos/detalhe/?\\?id=${processo.id}$`))
  await expect(page.getByText("Não subiu na incorporação: tr-v2.pdf. Motivo: O documento contém macro.")).toBeVisible()
  await expect(page.getByText("Não subiu na incorporação: dfd-obras.pdf. Motivo: O DFD está corrompido.")).toBeVisible()

  // Anexar o que faltou pelo cartão resolve o aviso, sem dispensar.
  await page.getByRole("button", { name: "Anexar Nova Revisão" }).click()
  const doTr = page.getByRole("region", { name: "Anexar TR feito fora" })
  await doTr.locator('input[type="file"]').setInputFiles(PDF("tr-v2.pdf"))
  await doTr.getByRole("button", { name: "Anexar" }).click()
  await expect(page.getByText("TR anexado como versão 0, revisão 2.")).toBeVisible()
  await expect(page.getByText(/Não subiu na incorporação: tr-v2.pdf/)).toHaveCount(0)
  expect(enviados.map((envio) => envio.arquivo)).toEqual(["tr-v2.pdf"])

  // O do DFD, a pessoa dispensa; depois de atualizar, ele não volta.
  await page.getByRole("button", { name: "Dispensar Aviso" }).click()
  await expect(page.getByText(/Não subiu na incorporação/)).toHaveCount(0)
  await page.reload()
  await expect(page.getByText("Versão 0 · revisão 2")).toBeVisible()
  await expect(page.getByText(/Não subiu na incorporação/)).toHaveCount(0)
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
    // A versão anterior entra no histórico e não tira a vigente do lugar (ADR-140 do back-end).
    const anterior = envio.dados?.previous === true
    const nova = revisaoApi(tipo, numero, !anterior, {
      fileName: envio.arquivo,
      ...(anterior ? { attachedAsPrevious: true } : {}),
    })
    servidas = [
      nova,
      ...servidas.map((v) =>
        !anterior && (v as { documentType: string }).documentType === tipo ? { ...(v as object), current: false } : v,
      ),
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
  await expect(
    page.getByRole("button", { name: /Anexar Documento Feito Fora|Anexar Nova Revisão|Anexar Versão Anterior/ }),
  ).toHaveCount(0)
})

test("na capa: a versão que ficou de fora entra no histórico como anterior, sem mudar a vigente", async ({ page }) => {
  const { enviados } = await naCapa(page, [revisaoApi("ETP", 2, true), revisaoApi("ETP", 1, false)])
  await page.goto(rota(`/processos/detalhe?id=${processo.id}`))
  await expect(page.getByText("Versão 0 · revisão 2")).toBeVisible()
  // Só quem já tem versão 0 oferece a anterior: o TR, sem nenhuma, não.
  await expect(page.getByRole("button", { name: "Anexar Versão Anterior" })).toHaveCount(1)

  await page.getByRole("button", { name: "Anexar Versão Anterior" }).click()
  const painel = page.getByRole("region", { name: "Anexar versão anterior do ETP" })
  await expect(painel.getByText(/A vigente, a versão do processo e a divisão conferida não mudam/)).toBeVisible()
  // Com o painel aberto, o cartão não oferece outro anexo ao mesmo tempo.
  await expect(page.getByRole("button", { name: /Anexar Nova Revisão|Anexar Versão Anterior/ })).toHaveCount(0)
  await painel.locator('input[type="file"]').setInputFiles(PDF("etp-2024.pdf"))
  await painel.getByLabel("Data do Documento").fill("2024-05-02")
  await painel.getByRole("button", { name: "Anexar" }).click()

  await expect(page.getByText("Versão anterior do ETP anexada ao histórico, revisão 3.")).toBeVisible()
  await expect(painel).toHaveCount(0)
  await expect(page.getByText("Versão 0 · revisão 2")).toBeVisible()
  await page.getByRole("button", { name: "Ver 2 revisões anteriores" }).click()
  await expect(page.getByText(/Revisão 3 · etp-2024.pdf · .* · anexada depois, como anterior/)).toBeVisible()
  expect(enviados).toEqual([
    {
      tipo: "ETP",
      arquivo: "etp-2024.pdf",
      dados: { externalAuthor: null, externalDatedOn: "2024-05-02", pieceNumber: null, previous: true },
    },
  ])
})

test("na capa: com v1, a versão 0 não recebe revisão nova, mas a anterior ainda entra", async ({ page }) => {
  await naCapa(page, [revisaoApi("ETP", 1, true)])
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
  await expect(page.getByRole("button", { name: "Anexar Nova Revisão" })).toHaveCount(0)
  await page.getByRole("button", { name: "Anexar Versão Anterior" }).click()
  await expect(page.getByRole("region", { name: "Anexar versão anterior do ETP" })).toBeVisible()
})

test("na capa: o documento de outra modalidade leva a etiqueta, e os da vigente não", async ({ page }) => {
  await naCapa(page, [revisaoApi("AVISO", 1, true)], { documents: ["ETP", "TR", "AVISO"] })
  await page.goto(rota(`/processos/detalhe?id=${processo.id}`))
  await expect(page.getByText(/^\d+\.Aviso de Contratação Direta/)).toBeVisible()
  await expect(page.getByText("Fora da modalidade vigente")).toHaveCount(1)
  await expect(page.getByText("aviso-r1.pdf")).toBeVisible()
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
