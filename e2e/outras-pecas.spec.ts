import { expect, type Page, test } from "@playwright/test"

import { abrirBloco } from "./blocos"
import { comProcessoEDocumento, comSessao, processo, rota, sessaoServidor } from "./api"

/**
 * As outras peças dos autos (ADR-141 do back-end): parecer, despacho,
 * certidão, publicação ou qualquer documento que fundamente o processo. Na
 * capa, anexar várias, baixar, corrigir e retirar com motivo; encerrado, só
 * lista e baixa. No assistente de incorporação, sobem depois das versões.
 */
const API = "**/api/v1"

const DEPARTAMENTO_ID = "8a7b6c5d-4e3f-4a2b-9c8d-7e6f5a4b3c2d"
const SHA = "0123456789abcdef".repeat(4)
const PDF = (nome: string) => ({ name: nome, mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.7\n%%EOF") })

const incorporado = {
  ...processo,
  processNumber: "PROC-2026-000008",
  externalProtocolNumber: "004521/2025",
  origin: "IMPORTED",
  externalOpenedOn: "2025-10-07",
  importedAt: "2026-12-13T01:30:00Z",
}

/** O que um envio multipart levou: o nome do arquivo e a parte `dados`. */
function lerEnvio(corpo: string) {
  const arquivo = /name="file"; filename="([^"]+)"/.exec(corpo)?.[1] ?? null
  const dados = /name="dados"[^]*?\r\n\r\n(\{[^]*?\})\r\n/.exec(corpo)?.[1]
  return { arquivo, dados: dados ? (JSON.parse(dados) as Record<string, unknown>) : null }
}

const rotulos: Record<string, string> = {
  OPINION: "Parecer",
  ORDER: "Despacho",
  CERTIFICATE: "Certidão",
  PUBLICATION: "Publicação",
  OTHER: "Outra peça",
}

/** O servidor das peças, com estado: anexa, lista, corrige com versão, retira com motivo e baixa. */
async function servidorDasPecas(page: Page) {
  const pecas: Array<Record<string, unknown>> = []
  const chamadas: Array<{ metodo: string; caminho: string; corpo: unknown }> = []
  await page.route(`${API}/procurement-processes/*/other-pieces`, async (r) => {
    if (r.request().method() !== "POST") {
      await r.fulfill({ json: pecas })
      return
    }
    const envio = lerEnvio(r.request().postDataBuffer()?.toString("latin1") ?? "")
    chamadas.push({ metodo: "POST", caminho: "other-pieces", corpo: envio })
    const dados = envio.dados ?? {}
    const nova = {
      id: `0000000${pecas.length + 1}-0000-4000-8000-000000000000`,
      kind: dados.kind,
      kindLabel: rotulos[String(dados.kind)],
      name: dados.name,
      ...(dados.datedOn ? { datedOn: dados.datedOn } : {}),
      ...(dados.pieceNumber ? { pieceNumber: dados.pieceNumber } : {}),
      fileName: envio.arquivo,
      mediaType: "application/pdf",
      byteSize: 14,
      sha256: SHA,
      textAvailable: true,
      attachedBy: "Maria Costa Andrade",
      attachedAt: "2026-12-20T12:00:00Z",
      version: 0,
      active: true,
    }
    pecas.unshift(nova)
    await r.fulfill({ status: 201, json: nova })
  })
  await page.route(`${API}/procurement-processes/*/other-pieces/*`, async (r) => {
    const id = new URL(r.request().url()).pathname.split("/").at(-1)
    const corpo = r.request().postDataJSON() as Record<string, unknown>
    chamadas.push({ metodo: "PUT", caminho: `other-pieces/${id}`, corpo })
    const indice = pecas.findIndex((peca) => peca.id === id)
    const atual = pecas[indice] as Record<string, unknown>
    if (corpo.version !== atual.version) {
      await r.fulfill({ status: 412, json: { detail: "Outra pessoa mudou a peça antes. Confira e tente de novo." } })
      return
    }
    const corrigida: Record<string, unknown> = {
      ...atual,
      kind: corpo.kind,
      kindLabel: rotulos[String(corpo.kind)],
      name: corpo.name,
      version: Number(atual.version) + 1,
    }
    delete corrigida.datedOn
    delete corrigida.pieceNumber
    if (corpo.datedOn) corrigida.datedOn = corpo.datedOn
    if (corpo.pieceNumber) corrigida.pieceNumber = corpo.pieceNumber
    pecas[indice] = corrigida
    await r.fulfill({ json: corrigida })
  })
  await page.route(`${API}/procurement-processes/*/other-pieces/*/retirement`, async (r) => {
    const id = new URL(r.request().url()).pathname.split("/").at(-2)
    const corpo = r.request().postDataJSON() as Record<string, unknown>
    chamadas.push({ metodo: "POST", caminho: `other-pieces/${id}/retirement`, corpo })
    const indice = pecas.findIndex((peca) => peca.id === id)
    const retirada = {
      ...(pecas[indice] as Record<string, unknown>),
      active: false,
      textAvailable: false,
      version: Number((pecas[indice] as Record<string, unknown>).version) + 1,
      retiredBy: "Maria Costa Andrade",
      retiredAt: "2026-12-20T13:00:00Z",
      retirementReason: corpo.reason,
    }
    pecas[indice] = retirada
    await r.fulfill({ json: retirada })
  })
  const baixados: string[] = []
  await page.route(`${API}/procurement-processes/*/other-pieces/*/file`, async (r) => {
    baixados.push(new URL(r.request().url()).pathname.split("/").at(-2) ?? "")
    await r.fulfill({
      body: Buffer.from("%PDF-1.7\n%%EOF"),
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": "attachment; filename*=UTF-8''parecer.pdf",
      },
    })
  })
  return { pecas, chamadas, baixados }
}

async function naCapa(page: Page, extra: Record<string, unknown> = {}) {
  await comSessao(page)
  await comProcessoEDocumento(page)
  await page.route(`${API}/procurement-processes/*`, (r) => r.fulfill({ json: { ...incorporado, ...extra } }))
  const servidor = await servidorDasPecas(page)
  await page.goto(rota(`/processos/detalhe?id=${processo.id}`))
  return servidor
}

test("na capa: anexa várias peças com nome do arquivo e espécie do nome, baixa, corrige e retira com motivo", async ({
  page,
}) => {
  const { chamadas, baixados } = await naCapa(page)
  const secao = page.getByRole("region", { name: "Outras Peças dos Autos" })
  await expect(secao.getByText("Nenhuma peça anexada.")).toBeVisible()

  await secao.getByRole("button", { name: "Anexar Peças" }).click()
  await secao.getByLabel("Arquivos das outras peças").setInputFiles([PDF("Parecer juridico 31.pdf"), PDF("extrato DOM.pdf")])
  const parecer = secao.getByRole("listitem", { name: "Peça: Parecer juridico 31.pdf" })
  await expect(parecer.getByLabel(/Nome da Peça/)).toHaveValue("Parecer juridico 31")
  await expect(parecer.getByLabel(/Espécie/)).toHaveText(/Parecer/)
  await parecer.getByLabel("Data da Peça").fill("2025-04-02")
  await parecer.getByLabel("Nº da Peça").fill("000031")
  const extrato = secao.getByRole("listitem", { name: "Peça: extrato DOM.pdf" })
  await expect(extrato.getByLabel(/Espécie/)).toHaveText(/Publicação/)

  // Sem nome não sobe.
  await extrato.getByLabel(/Nome da Peça/).fill("")
  await expect(extrato.getByText("Informe o nome da peça.")).toBeVisible()
  await expect(secao.getByRole("button", { name: "Anexar 2 Peças" })).toBeDisabled()
  await extrato.getByLabel(/Nome da Peça/).fill("Extrato do contrato no DOM")
  await secao.getByRole("button", { name: "Anexar 2 Peças" }).click()

  await expect(page.getByText("2 peças anexadas ao processo.")).toBeVisible()
  await expect(secao.getByText("2 peças", { exact: true })).toBeVisible()
  const linhaDoParecer = secao.getByRole("listitem", { name: "Parecer: Parecer juridico 31" })
  await expect(linhaDoParecer.getByText(/datada de 02\/04\/2025 · peça nº 000031/)).toBeVisible()
  expect(chamadas.map((c) => c.corpo)).toEqual([
    {
      arquivo: "Parecer juridico 31.pdf",
      dados: { kind: "OPINION", name: "Parecer juridico 31", datedOn: "2025-04-02", pieceNumber: "000031" },
    },
    {
      arquivo: "extrato DOM.pdf",
      dados: { kind: "PUBLICATION", name: "Extrato do contrato no DOM", datedOn: null, pieceNumber: null },
    },
  ])

  // Baixar pela requisição autenticada.
  const download = page.waitForEvent("download")
  await linhaDoParecer.getByRole("button", { name: "Baixar Parecer juridico 31" }).click()
  expect((await download).suggestedFilename()).toBe("Parecer juridico 31.pdf")
  expect(baixados).toHaveLength(1)

  // Corrigir: a espécie e o nome, com a versão lida.
  await linhaDoParecer.getByRole("button", { name: "Corrigir Parecer juridico 31" }).click()
  await linhaDoParecer.getByLabel(/Espécie/).click()
  await page.getByRole("option", { name: "Despacho" }).click()
  await linhaDoParecer.getByLabel(/Nome da Peça/).fill("Despacho do secretário")
  await linhaDoParecer.getByRole("button", { name: "Salvar Correção" }).click()
  await expect(page.getByText("Dados da peça corrigidos.")).toBeVisible()
  const despacho = secao.getByRole("listitem", { name: "Despacho: Despacho do secretário" })
  await expect(despacho).toBeVisible()
  expect(chamadas.at(-1)?.corpo).toEqual({
    version: 0,
    kind: "ORDER",
    name: "Despacho do secretário",
    datedOn: "2025-04-02",
    pieceNumber: "000031",
  })

  // Retirar pede o motivo; a peça fica listada, sem o arquivo.
  await despacho.getByRole("button", { name: "Retirar Despacho do secretário" }).click()
  const retirar = despacho.getByRole("button", { name: "Retirar Peça" })
  await expect(retirar).toBeDisabled()
  await despacho.getByLabel(/Motivo da Retirada/).fill("Anexado por engano: é de outro processo.")
  await retirar.click()
  await expect(page.getByText("Peça retirada do processo. O registro continua na lista.")).toBeVisible()
  await expect(despacho.getByText("Retirada", { exact: true })).toBeVisible()
  await expect(despacho.getByText("Motivo: Anexado por engano: é de outro processo.")).toBeVisible()
  await expect(despacho.getByRole("button", { name: /Baixar/ })).toHaveCount(0)
  await expect(secao.getByText("1 peça", { exact: true })).toBeVisible()
  expect(chamadas.at(-1)?.corpo).toEqual({ version: 1, reason: "Anexado por engano: é de outro processo." })
})

test("na capa: a correção com versão velha mostra a recusa e relê a lista", async ({ page }) => {
  const { pecas } = await naCapa(page)
  const secao = page.getByRole("region", { name: "Outras Peças dos Autos" })
  await secao.getByRole("button", { name: "Anexar Peças" }).click()
  await secao.getByLabel("Arquivos das outras peças").setInputFiles(PDF("certidao fgts.pdf"))
  await secao.getByRole("button", { name: "Anexar Peça" }).click()
  const linha = secao.getByRole("listitem", { name: "Certidão: certidao fgts" })
  await expect(linha).toBeVisible()

  // Outra pessoa corrigiu antes: a versão lida ficou velha.
  pecas[0] = { ...pecas[0], version: 1, name: "Certidão do FGTS" }
  await linha.getByRole("button", { name: "Corrigir certidao fgts" }).click()
  await linha.getByLabel(/Nome da Peça/).fill("Certidão de regularidade")
  await linha.getByRole("button", { name: "Salvar Correção" }).click()
  await expect(page.getByText("Outra pessoa mudou a peça antes. Confira e tente de novo.")).toBeVisible()
})

test("na capa do processo encerrado: só lista e baixa", async ({ page }) => {
  await comSessao(page)
  await comProcessoEDocumento(page)
  await page.route(`${API}/procurement-processes/*`, (r) =>
    r.fulfill({ json: { ...incorporado, status: "CLOSED", stage: "CLOSED" } }),
  )
  const { pecas } = await servidorDasPecas(page)
  pecas.push({
    id: "00000001-0000-4000-8000-000000000000",
    kind: "OPINION",
    kindLabel: "Parecer",
    name: "Parecer final",
    fileName: "parecer.pdf",
    mediaType: "application/pdf",
    byteSize: 14,
    sha256: SHA,
    textAvailable: true,
    attachedBy: "Maria Costa Andrade",
    attachedAt: "2026-12-20T12:00:00Z",
    version: 0,
    active: true,
  })
  await page.goto(rota(`/processos/detalhe?id=${processo.id}`))
  const secao = page.getByRole("region", { name: "Outras Peças dos Autos" })
  await abrirBloco(page, "Outras Peças dos Autos")
  const linha = secao.getByRole("listitem", { name: "Parecer: Parecer final" })
  await expect(linha.getByRole("button", { name: "Baixar Parecer final" })).toBeVisible()
  await expect(secao.getByRole("button", { name: "Anexar Peças" })).toHaveCount(0)
  await expect(linha.getByRole("button", { name: /Corrigir|Retirar/ })).toHaveCount(0)
})

test("no assistente de incorporação: as peças sobem depois das versões, com espécie e nome", async ({ page }) => {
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
  const ordem: string[] = []
  await page.route(`${API}/procurement-processes**`, async (r) => {
    if (r.request().method() === "POST") {
      ordem.push("processo")
      await r.fulfill({ json: incorporado })
      return
    }
    await r.fulfill({ json: { content: [incorporado], totalElements: 1, number: 0, totalPages: 1 } })
  })
  await page.route(`${API}/procurement-processes/*/documents/*/external-versions`, async (r) => {
    ordem.push("ETP")
    await r.fulfill({
      status: 201,
      json: {
        documentType: "ETP",
        revision: 1,
        current: true,
        fileName: "etp.pdf",
        mediaType: "application/pdf",
        byteSize: 14,
        sha256: SHA,
        textAvailable: true,
        attachedBy: "Maria Costa Andrade",
        attachedAt: "2026-12-20T12:00:00Z",
      },
    })
  })
  const { chamadas } = await servidorDasPecas(page)

  await page.goto(rota("/processos/incorporar"))
  await page.getByRole("button", { name: /Pregão Eletrônico/ }).click()
  await page.getByRole("button", { name: /Continuar/ }).click()
  await expect(page.getByRole("heading", { name: "Documentos do Processo" })).toBeVisible()
  await page.getByLabel("Arquivos do ETP").setInputFiles(PDF("etp.pdf"))
  const secao = page.getByRole("region", { name: "Outras Peças dos Autos" })
  await secao.getByLabel("Arquivos das outras peças").setInputFiles([PDF("despacho de abertura.pdf"), PDF("ata.pdf")])
  await expect(secao.getByRole("listitem", { name: "Peça: ata.pdf" }).getByLabel(/Espécie/)).toHaveText(/Outra peça/)

  await page.getByRole("button", { name: /Continuar/ }).click()
  await page.getByRole("button", { name: /Secretaria requisitante/ }).click()
  await page.getByRole("option", { name: "Secretaria de Administração" }).click()
  await page.getByPlaceholder(/Modernização dos laboratórios/).fill("Aquisição de mobiliário escolar")
  await page.getByPlaceholder(/Aquisição de 150 microcomputadores/).fill("Carteiras e mesas")
  await page.getByLabel(/Número do Processo no Órgão/).fill("004521/2025")
  await page.getByLabel(/Data de Abertura no Órgão/).fill("2025-10-07")
  await page.getByRole("button", { name: /Continuar/ }).click()
  await expect(page.getByRole("heading", { name: "Revisão" })).toBeVisible()
  await expect(page.getByRole("list", { name: "Documentos a incorporar" }).getByText("2 peças")).toBeVisible()
  await page.getByRole("button", { name: "Incorporar Processo →" }).click()

  await expect(page.getByText(/Processo incorporado com 3 arquivos/)).toBeVisible()
  expect(ordem).toEqual(["processo", "ETP"])
  expect(chamadas.map((c) => c.corpo)).toEqual([
    {
      arquivo: "despacho de abertura.pdf",
      dados: { kind: "ORDER", name: "despacho de abertura", datedOn: null, pieceNumber: null },
    },
    { arquivo: "ata.pdf", dados: { kind: "OTHER", name: "ata", datedOn: null, pieceNumber: null } },
  ])
})
