import { expect, type Page, test } from "@playwright/test"

import { comProcessoEDocumento, comSessao, processo, rota, sessaoAdmin, sessaoServidor } from "./api"

/**
 * O teto dos documentos feitos fora (ADR-106 do back-end): o administrador da
 * plataforma define por entidade, e a tela de quem anexa mostra o espaço e
 * barra antes do envio o arquivo que não cabe. Quem decide é o servidor.
 */
const API = "**/api/v1"
const MB = 1024 * 1024
const ORGANIZACAO = sessaoServidor.organization.id
const DEPARTAMENTO_ID = "8a7b6c5d-4e3f-4a2b-9c8d-7e6f5a4b3c2d"

async function comEspaco(page: Page, limitBytes: number, usedBytes: number) {
  const lidas: string[] = []
  await page.route(`${API}/organizations/*/external-storage`, async (r) => {
    lidas.push(new URL(r.request().url()).pathname.split("/").at(-2) ?? "")
    await r.fulfill({
      json: { limitBytes, usedBytes, remainingBytes: Math.max(0, limitBytes - usedBytes), defined: true },
    })
  })
  return lidas
}

const PDF = (nome: string, bytes: number) => ({
  name: nome,
  mimeType: "application/pdf",
  buffer: Buffer.concat([Buffer.from("%PDF-1.7\n"), Buffer.alloc(bytes - 9, 32)]),
})

test("no assistente: os arquivos que, somados, não cabem não criam o processo", async ({ page }) => {
  await comSessao(page)
  await page.route(`${API}/organizations/*`, (r) => r.fulfill({ json: { ...sessaoServidor.organization, version: 1 } }))
  await page.route(`${API}/organizations/*/departments`, (r) =>
    r.fulfill({
      json: [
        {
          id: DEPARTAMENTO_ID,
          name: "Secretaria de Administração",
          organizationId: ORGANIZACAO,
          acronym: null,
          active: true,
          version: 0,
        },
      ],
    }),
  )
  const lidas = await comEspaco(page, 2 * MB, MB)
  let criou = false
  await page.route(`${API}/procurement-processes**`, async (r) => {
    if (r.request().method() === "POST") criou = true
    await r.fulfill({ json: { content: [], totalElements: 0, number: 0, totalPages: 1 } })
  })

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

  await expect(page.getByText("Espaço do órgão para documentos de fora: 1 MB livres de 2 MB.")).toBeVisible()
  expect(new Set(lidas)).toEqual(new Set([ORGANIZACAO]))
  const incorporar = page.getByRole("button", { name: "Incorporar Processo →" })
  const etp = page.getByRole("region", { name: "Estudo Técnico Preliminar" })
  const tr = page.getByRole("region", { name: "Termo de Referência" })
  await etp.locator('input[type="file"]').setInputFiles(PDF("etp.pdf", 600 * 1024))
  await expect(incorporar).toBeEnabled()
  await tr.locator('input[type="file"]').setInputFiles(PDF("tr.pdf", 600 * 1024))
  await expect(
    page.getByText(
      "Os documentos de fora somam 1,2 MB, e restam 1 MB de 2 MB no espaço do órgão. Fale com o administrador da plataforma para ampliar o limite.",
    ),
  ).toBeVisible()
  await expect(incorporar).toBeDisabled()

  await tr.getByRole("button", { name: "Remover arquivo" }).click()
  await expect(page.getByText(/somam/)).toHaveCount(0)
  await expect(incorporar).toBeEnabled()
  expect(criou).toBe(false)
})

test("na capa: o arquivo que não cabe é barrado antes do envio", async ({ page }) => {
  await comSessao(page)
  await comProcessoEDocumento(page)
  await comEspaco(page, 2 * MB, 1.5 * MB)
  let enviou = false
  await page.route(`${API}/procurement-processes/*/documents/*/external-versions`, async (r) => {
    enviou = true
    await r.fulfill({ status: 500, json: {} })
  })

  await page.goto(rota(`/processos/detalhe?id=${processo.id}`))
  await page.getByRole("button", { name: "Anexar Documento Feito Fora" }).first().click()
  const painel = page.getByRole("region", { name: "Anexar ETP feito fora" })
  await expect(painel.getByText("Espaço do órgão para documentos de fora: 512 KB livres de 2 MB.")).toBeVisible()

  await painel.locator('input[type="file"]').setInputFiles(PDF("etp.pdf", 600 * 1024))
  await expect(
    painel.getByText(
      "O arquivo não cabe no espaço dos documentos feitos fora do órgão: restam 512 KB de 2 MB. Fale com o administrador da plataforma para ampliar o limite.",
    ),
  ).toBeVisible()
  await expect(painel.getByRole("button", { name: "Anexar" })).toBeDisabled()

  await painel.getByRole("button", { name: "Remover arquivo" }).click()
  await painel.locator('input[type="file"]').setInputFiles(PDF("etp.pdf", 400 * 1024))
  await expect(painel.getByText(/não cabe/)).toHaveCount(0)
  await expect(painel.getByRole("button", { name: "Anexar" })).toBeEnabled()
  expect(enviou).toBe(false)
})

test("na administração: o teto por entidade, do padrão ao definido", async ({ page }) => {
  await comSessao(page, sessaoAdmin)
  await page.route(`${API}/organizations`, (r) =>
    r.fulfill({
      json: [
        {
          id: ORGANIZACAO,
          name: "Prefeitura Municipal de Ecoporanga",
          unit: null,
          entityType: "PREFEITURA",
          maxUsers: 10,
          activeUsers: 0,
          status: "ACTIVE",
          version: 1,
        },
      ],
    }),
  )
  let espaco = { limitBytes: 100 * MB, usedBytes: 3 * MB, remainingBytes: 97 * MB, defined: false }
  const enviados: unknown[] = []
  await page.route(`${API}/organizations/*/external-storage`, async (r) => {
    if (r.request().method() === "PUT") {
      const corpo = r.request().postDataJSON() as { limitMegabytes: number }
      enviados.push(corpo)
      const teto = corpo.limitMegabytes * MB
      espaco = { limitBytes: teto, usedBytes: 3 * MB, remainingBytes: Math.max(0, teto - 3 * MB), defined: true }
    }
    await r.fulfill({ json: espaco })
  })

  await page.goto(rota("/admin/entidades"))
  await expect(page.getByRole("columnheader", { name: "Documentos de Fora" })).toBeVisible()
  const linha = page.getByRole("row", { name: /Prefeitura Municipal de Ecoporanga/ })
  await expect(linha.getByText("100 MB", { exact: true })).toBeVisible()
  await expect(linha.getByText("ocupado 3,0 MB")).toBeVisible()
  await expect(linha.getByText("Padrão")).toBeVisible()

  await linha.getByRole("button", { name: /Definir o teto dos documentos de fora/ }).click()
  const campo = page.getByRole("textbox", { name: /Teto dos documentos de fora de .*, em MB/ })
  await expect(campo).toHaveValue("100")
  await campo.fill("4097")
  await expect(page.getByText("O teto vai de 0 a 4.096 MB, em megabytes inteiros.")).toBeVisible()
  await expect(page.getByRole("button", { name: "Salvar" })).toBeDisabled()
  await campo.fill("2")
  await page.getByRole("button", { name: "Salvar" }).click()

  await expect(page.getByText(/Teto dos documentos de fora de .* atualizado\./)).toBeVisible()
  await expect(linha.getByText("2 MB", { exact: true })).toBeVisible()
  await expect(linha.getByText("Cheio")).toBeVisible()
  await expect(linha.getByText("Padrão")).toHaveCount(0)
  expect(enviados).toEqual([{ limitMegabytes: 2 }])
})
