import { expect, type Page, test } from "@playwright/test"

import { comSessao, processo, rota, sessaoServidor } from "./api"

/**
 * "Completar com IA" nos Dados do Processo da incorporação (ADR-144 do
 * back-end, §161): a prévia diz o que vai, a ciência libera o envio, a IA só
 * escreve nos campos vazios e, criado o processo, ele registra os campos que
 * ficaram com o valor dela.
 */
const API = "**/api/v1"
const ADMINISTRACAO = "8a7b6c5d-4e3f-4a2b-9c8d-7e6f5a4b3c2d"
const SAUDE = "1b2c3d4e-5f60-4718-9a0b-c1d2e3f4a5b6"

const incorporado = {
  ...processo,
  processNumber: "PROC-2026-000010",
  externalProtocolNumber: "4521/2025",
  origin: "IMPORTED",
  externalOpenedOn: "2025-10-07",
  importedAt: "2026-12-20T12:00:00Z",
}

const PDF = (nome: string) => ({ name: nome, mimeType: "application/pdf", buffer: Buffer.from(`%PDF-1.7 ${nome}\n%%EOF`) })

/** Os arquivos lidos com texto, mas sem nada achado pelas regras: a IA é quem completa. */
const lido = (fileName: string, text: string, recognizedType?: string) => ({
  fileName,
  format: "PDF",
  pageCount: 2,
  textAvailable: true,
  text,
  ...(recognizedType ? { recognizedType } : {}),
})

const DOCUMENTOS = [
  { origin: "TR, revisão 2 (vigente)", sending: "FULL", characters: 32 },
  { origin: "DFD «dfd.pdf»", sending: "FULL", characters: 20 },
  { origin: "TR, revisão 1 (anterior)", sending: "PREVIOUS", characters: 0 },
]

const sugestao = (field: string, value: string, display: string, excerpt: string) => ({
  field,
  value,
  display,
  origin: "TR, revisão 2 (vigente)",
  excerpt,
})

async function noAssistente(page: Page) {
  await comSessao(page)
  await page.route(`${API}/organizations/*`, (r) => r.fulfill({ json: { ...sessaoServidor.organization, version: 1 } }))
  const secretaria = (id: string, name: string) => ({
    id,
    name,
    organizationId: sessaoServidor.organization.id,
    acronym: null,
    active: true,
    version: 0,
  })
  await page.route(`${API}/organizations/*/departments`, (r) =>
    r.fulfill({
      json: [secretaria(ADMINISTRACAO, "Secretaria de Administração"), secretaria(SAUDE, "Secretaria Municipal de Saúde")],
    }),
  )
  await page.route(`${API}/ai/status`, (r) => r.fulfill({ json: { available: true } }))
  await page.route(`${API}/organizations/*/ai-budget`, (r) =>
    r.fulfill({ json: { defined: true, available: true, limitAmount: 100, spentAmount: 1, remainingAmount: 99 } }),
  )
  await page.route(`${API}/external-readings`, async (r) => {
    const corpo = r.request().postDataBuffer()?.toString("latin1") ?? ""
    const nome = /name="file"; filename="([^"]+)"/.exec(corpo)?.[1] ?? ""
    const textos: Record<string, ReturnType<typeof lido>> = {
      "tr-v1.pdf": lido(nome, "TR antigo", "TR"),
      "tr-v2.pdf": lido(nome, "TERMO DE REFERÊNCIA RETIFICADO", "TR"),
      "dfd.pdf": lido(nome, "DOCUMENTO DE DEMANDA"),
    }
    await r.fulfill({ json: textos[nome] ?? lido(nome, "") })
  })
  const previas: unknown[] = []
  await page.route(`${API}/external-readings/ai-completion/preview`, async (r) => {
    previas.push(r.request().postDataJSON())
    await r.fulfill({ json: { documents: DOCUMENTOS, characters: 52, masked: [{ marker: "[CPF]", count: 1 }], suggestions: [], missing: [], conflicts: [], warnings: [] } })
  })
  const envios: Array<Record<string, unknown>> = []
  await page.route(`${API}/external-readings/ai-completion`, async (r) => {
    const corpo = r.request().postDataJSON() as Record<string, unknown>
    envios.push(corpo)
    await r.fulfill({
      json: {
        readingId: corpo.readingId,
        documents: DOCUMENTOS,
        characters: 52,
        masked: [{ marker: "[CPF]", count: 1 }],
        suggestions: [
          sugestao("DEPARTMENT", SAUDE, "Secretaria Municipal de Saúde", "Requerente: Secretaria Municipal de Saúde"),
          sugestao("DESCRIPTION", "Aquisição de papel A4", "Aquisição de papel A4", "OBJETO: Aquisição de papel A4"),
          sugestao("PROCESS_NUMBER", "4521/2025", "4521/2025", "Processo nº 004521/2025"),
          sugestao("NATURE", "GOODS", "Bens", "aquisição de bens comuns"),
          sugestao("ESTIMATED_VALUE", "15456.5", "R$ 15.456,50", "valor estimado de R$ 15.456,50"),
          sugestao("LEGAL_BASIS", "Art. 75, II, Lei 14.133/21", "Art. 75, II, Lei 14.133/21", "art. 75, II, da Lei"),
        ],
        missing: ["DEMAND_OBJECT"],
        conflicts: [],
        warnings: [],
      },
    })
  })
  const registros: Array<{ url: string; corpo: unknown }> = []
  await page.route(`${API}/procurement-processes**`, async (r) => {
    const url = r.request().url()
    if (r.request().method() === "POST") {
      if (url.endsWith("/ai-completion")) {
        registros.push({ url, corpo: r.request().postDataJSON() })
        await r.fulfill({ status: 204 })
        return
      }
      await r.fulfill({ status: 201, json: url.endsWith("/procurement-processes") ? incorporado : {} })
      return
    }
    await r.fulfill({ json: { content: [], totalElements: 0, number: 0, totalPages: 1 } })
  })
  return { previas, envios, registros }
}

test("a IA completa só os vazios, com a origem e o trecho, e o processo criado registra os campos que ficaram", async ({
  page,
}) => {
  const { previas, envios, registros } = await noAssistente(page)
  await page.goto(rota("/processos/incorporar"))
  await page.getByRole("button", { name: /Pregão Eletrônico/ }).click()
  await page.getByRole("button", { name: /Continuar/ }).click()
  await expect(page.getByRole("heading", { name: "Documentos do Processo" })).toBeVisible()

  await page.getByLabel("Arquivos do processo").setInputFiles(PDF("dfd.pdf"))
  await page.getByLabel("Arquivos do processo").setInputFiles([PDF("tr-v1.pdf"), PDF("tr-v2.pdf")])
  await expect(page.getByRole("listitem", { name: "TR, versão 2 de 2: tr-v2.pdf" })).toBeVisible()
  await page.getByRole("button", { name: /Continuar/ }).click()
  await expect(page.getByRole("heading", { name: "Dados do Processo" })).toBeVisible()

  // A pessoa já escreveu o objeto da demanda: a IA não vai receber esse campo.
  const demanda = page.getByPlaceholder(/Aquisição de 150 microcomputadores/)
  await demanda.fill("Reposição do estoque de papel das escolas")

  const completar = page.getByRole("region", { name: "Completar com IA" })
  await completar.getByRole("button", { name: "Completar com IA" }).click()
  const lista = completar.getByRole("list", { name: "Documentos do envio" })
  await expect(lista.getByRole("listitem")).toHaveText([
    /TR, revisão 2 \(vigente\)32 caracteres/,
    /DFD «dfd\.pdf»20 caracteres/,
    /TR, revisão 1 \(anterior\)Revisão anterior: não vai/,
  ])
  await expect(completar.getByText(/Trocados por marcadores: CPF 1\./)).toBeVisible()
  expect(previas).toHaveLength(1)
  expect(previas[0]).toMatchObject({
    acknowledged: false,
    fields: ["DEPARTMENT", "DESCRIPTION", "PROCESS_NUMBER", "NATURE", "ESTIMATED_VALUE", "LEGAL_BASIS"],
    documents: [
      { kind: "DOCUMENT", type: "TR", revision: 1, current: false, name: "tr-v1.pdf", text: "TR antigo" },
      { kind: "DOCUMENT", type: "TR", revision: 2, current: true, name: "tr-v2.pdf", text: "TERMO DE REFERÊNCIA RETIFICADO" },
      { kind: "DFD", current: true, name: "dfd.pdf", text: "DOCUMENTO DE DEMANDA" },
    ],
  })

  // Sem a ciência nada vai.
  const enviar = completar.getByRole("button", { name: "Enviar à IA" })
  await expect(enviar).toBeDisabled()
  expect(envios).toHaveLength(0)
  await completar.getByRole("checkbox", { name: /Estou ciente/ }).click()
  await enviar.click()
  await expect(completar.getByRole("status")).toContainText("A IA sugeriu 6 de 6 campos vazios.")
  expect(envios[0]).toMatchObject({ acknowledged: true })
  const leitura = envios[0]?.readingId
  expect(typeof leitura).toBe("string")

  // Os campos vazios ficam com a sugestão, cada uma com a origem e o trecho; o que a pessoa escreveu fica.
  await expect(page.getByText("Os campos marcados com Confira vieram da leitura dos documentos ou da IA.", { exact: false })).toBeVisible()
  await expect(demanda).toHaveValue("Reposição do estoque de papel das escolas")
  await expect(page.getByRole("button", { name: /Secretaria requisitante/ })).toContainText("Secretaria Municipal de Saúde")
  const descricao = page.getByPlaceholder(/Modernização dos laboratórios/)
  await expect(descricao).toHaveValue("Aquisição de papel A4")
  await expect(page.getByRole("textbox", { name: /Número do Processo no Órgão/ })).toHaveValue("4521/2025")
  await expect(page.getByRole("textbox", { name: /Valor de Referência Estimado/ })).toHaveValue("15.456,50")
  await expect(page.getByPlaceholder("Ex: Art. 75, II, Lei 14.133/21")).toHaveValue("Art. 75, II, Lei 14.133/21")
  await expect(
    page.getByRole("radiogroup", { name: "Natureza do Objeto" }).getByRole("radio", { name: "Bens", exact: false }).first(),
  ).toHaveAttribute("aria-checked", "true")
  const daIaNaDescricao = page.getByLabel("Lido para Descrição do Processo")
  await expect(daIaNaDescricao).toContainText("Confira")
  await expect(daIaNaDescricao).toContainText("Sugerido pela IA · TR, revisão 2 (vigente)")
  await expect(daIaNaDescricao).toContainText("OBJETO: Aquisição de papel A4")

  // A pessoa troca a descrição: esse campo não conta mais como da IA.
  await descricao.fill("Aquisição de papel para as escolas")
  await expect(daIaNaDescricao).toContainText("Sugerido pela IA: Aquisição de papel A4")

  await page.getByLabel(/Data de Abertura no Órgão/).fill("2025-10-07")
  await page.getByRole("button", { name: /Continuar/ }).click()
  await expect(page.getByRole("heading", { name: "Revisão" })).toBeVisible()
  expect(registros).toHaveLength(0)
  await page.getByRole("button", { name: "Incorporar Processo →" }).click()

  await expect.poll(() => registros.length).toBe(1)
  expect(registros[0]?.url).toContain(`/procurement-processes/${incorporado.id}/ai-completion`)
  expect(registros[0]?.corpo).toEqual({
    readingId: leitura,
    fields: ["DEPARTMENT", "PROCESS_NUMBER", "NATURE", "ESTIMATED_VALUE", "LEGAL_BASIS"],
  })
})

test("sem usar a IA, criar o processo não registra nada", async ({ page }) => {
  const { registros } = await noAssistente(page)
  await page.goto(rota("/processos/incorporar"))
  await page.getByRole("button", { name: /Pregão Eletrônico/ }).click()
  await page.getByRole("button", { name: /Continuar/ }).click()
  await page.getByLabel("Arquivos do processo").setInputFiles(PDF("tr-v2.pdf"))
  await expect(page.getByRole("listitem", { name: "TR, versão 1 de 1: tr-v2.pdf" })).toBeVisible()
  await page.getByRole("button", { name: /Continuar/ }).click()
  await expect(page.getByRole("region", { name: "Completar com IA" }).getByRole("button", { name: "Completar com IA" })).toBeEnabled()
  await page.getByRole("button", { name: /Secretaria requisitante/ }).click()
  await page.getByRole("option", { name: "Secretaria de Administração" }).click()
  await page.getByPlaceholder(/Modernização dos laboratórios/).fill("Aquisição de mobiliário escolar")
  await page.getByPlaceholder(/Aquisição de 150 microcomputadores/).fill("Carteiras e mesas")
  await page.getByLabel(/Número do Processo no Órgão/).fill("004521/2025")
  await page.getByLabel(/Data de Abertura no Órgão/).fill("2025-10-07")
  await page.getByRole("button", { name: /Continuar/ }).click()
  await expect(page.getByRole("heading", { name: "Revisão" })).toBeVisible()
  await page.getByRole("button", { name: "Incorporar Processo →" }).click()
  await expect(page).not.toHaveURL(/incorporar/)
  expect(registros).toHaveLength(0)
})
