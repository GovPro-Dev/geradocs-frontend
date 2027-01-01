import { expect, test } from "@playwright/test"

import { abrirBloco } from "./blocos"
import { comProcessoEDocumento, comSessao, processo, rota } from "./api"

/**
 * A capa do processo se edita num lugar só: "Editar Dados" abre todos os
 * campos do bloco principal, e um "Salvar" grava tudo junto, a troca de
 * modalidade e os contextos da contratação inclusive.
 */
const API = "**/api/v1"

test("Editar Dados muda modalidade, responsável, natureza e contextos, e um Salvar grava tudo", async ({ page }) => {
  await comSessao(page)
  await comProcessoEDocumento(page)
  const COLEGA = "9d8c7b6a-1111-4222-8333-444455556666"
  await page.route(`${API}/staff`, (r) =>
    r.fulfill({ json: [{ id: COLEGA, name: "Ana Paula Ribeiro", cpf: "***.456.789-**" }] }),
  )
  let patch: Record<string, unknown> | undefined
  let put: unknown
  let atual: Record<string, unknown> = { ...processo }
  await page.route(`${API}/procurement-processes/*`, async (r) => {
    if (r.request().method() === "PATCH") {
      patch = r.request().postDataJSON() as Record<string, unknown>
      atual = { ...atual, ...patch, version: 1 }
    }
    await r.fulfill({ json: atual })
  })
  let confirmados: string[] = []
  const contextos = () => ({
    catalogVersion: "2026-11",
    contexts: [
      {
        code: "REGISTRO_DE_PRECOS",
        title: "Registro de Preços",
        description: "A contratação será por ata de registro de preços.",
        confirmed: confirmados.includes("REGISTRO_DE_PRECOS"),
        confirmedAt: null,
        topics: [],
      },
    ],
    natures: [],
  })
  await page.route(`${API}/procurement-processes/*/contracting-contexts`, async (r) => {
    if (r.request().method() === "PUT") {
      put = r.request().postDataJSON()
      confirmados = (put as { codes: string[] }).codes
    }
    await r.fulfill({ json: contextos() })
  })

  await page.goto(rota(`/processos/detalhe?id=${processo.id}`))
  // Tudo é campo: status e modalidade em etiqueta, a movimentação com a hora.
  await abrirBloco(page, "Dados da Contratação")
  await expect(page.getByText("Modalidade", { exact: true })).toBeVisible()
  await expect(page.getByText(/\d{2}\/\d{2}\/\d{4} às \d{2}:\d{2}/).first()).toBeVisible()
  // Nenhum campo tem edição própria: nem lápis na modalidade, nem nos contextos.
  await expect(page.getByRole("button", { name: "Trocar modalidade" })).toHaveCount(0)
  await expect(page.getByRole("button", { name: "Editar contextos da contratação" })).toHaveCount(0)

  await page.getByRole("button", { name: "Editar Dados" }).click()
  await page.getByRole("button", { name: "Modalidade do processo" }).click()
  await page.getByRole("option", { name: "Concorrência", exact: true }).click()
  await expect(page.getByText(/Entram para elaboração|Nenhum documento novo/)).toBeVisible()
  // Responsável e Última Movimentação continuam à vista na edição.
  await expect(page.getByText("Última Movimentação", { exact: true })).toBeVisible()
  await page.getByRole("button", { name: "Responsável pelo processo" }).click()
  await page.getByRole("option", { name: "Ana Paula Ribeiro" }).click()
  // O valor se edita aqui também: moeda em reais, positiva, com duas casas.
  const valor = page.getByRole("textbox", { name: "Valor estimado" })
  await valor.fill("0")
  await expect(page.getByRole("button", { name: /^Salvar/ })).toBeDisabled()
  await valor.fill("")
  await valor.pressSequentially("-12a34,567")
  await expect(valor).toHaveValue("1.234,56")
  await page.getByRole("radiogroup", { name: "Natureza do Objeto" }).getByRole("radio", { name: "Bens" }).click()
  await page.getByRole("checkbox", { name: /Registro de Preços/ }).click()
  await page.getByRole("button", { name: /^Salvar/ }).click()

  await expect.poll(() => patch?.modality).toBe("COMPETITION")
  expect(patch?.objectNature).toBe("GOODS")
  expect(patch?.responsibleUserId).toBe(COLEGA)
  expect(patch?.estimatedValue).toBe(1234.56)
  await expect.poll(() => put).toEqual({ codes: ["REGISTRO_DE_PRECOS"] })
  await expect(page.getByRole("button", { name: "Editar Dados" })).toBeVisible()
  await expect(page.getByText("Registro de Preços", { exact: true })).toBeVisible()
  // Em Documentos do Processo, os obrigatórios da modalidade levam o asterisco.
  await expect(page.getByText("obrigatório nesta modalidade")).toBeVisible()
  await expect(page.getByText("(obrigatório)").first()).toBeAttached()
})

test("sem Objeto da Demanda a capa salva, e o texto curto não salva e diz o mínimo (§156)", async ({ page }) => {
  await comSessao(page)
  await comProcessoEDocumento(page)
  // O processo aberto só com o DFD, ou incorporado sem objeto: antes, salvar
  // qualquer campo mandava o objeto como "" e o servidor recusava (400).
  // Sem o campo na resposta, como o servidor devolve o processo sem objeto.
  const semObjeto: Record<string, unknown> = { ...processo }
  delete semObjeto.demandObject
  let patch: Record<string, unknown> | undefined
  let atual: Record<string, unknown> = { ...semObjeto }
  await page.route(`${API}/procurement-processes/*`, async (r) => {
    if (r.request().method() === "PATCH") {
      patch = r.request().postDataJSON() as Record<string, unknown>
      atual = { ...atual, ...patch, version: 1 }
    }
    await r.fulfill({ json: atual })
  })

  await page.goto(rota(`/processos/detalhe?id=${processo.id}`))
  await page.getByRole("button", { name: "Editar Dados" }).click()
  const salvar = page.getByRole("button", { name: /^Salvar/ })
  const objeto = page.getByRole("textbox", { name: "Objeto da Demanda" })
  await objeto.fill("ab")
  // Sob o campo, à vista, e no motivo do Salvar desabilitado, para o leitor de tela.
  const sobOCampo = (texto: string) => page.getByText(texto).and(page.locator(":not(#motivo-salvar-capa)"))
  await expect(sobOCampo("O Objeto da Demanda precisa de ao menos 3 caracteres.")).toBeVisible()
  await expect(page.locator("#motivo-salvar-capa")).toHaveText("O Objeto da Demanda precisa de ao menos 3 caracteres.")
  await expect(salvar).toBeDisabled()
  await objeto.fill("")
  const descricao = page.getByRole("textbox", { name: "Descrição do Processo" })
  await descricao.fill("")
  await expect(sobOCampo("Informe a descrição do processo.")).toBeVisible()
  await expect(page.locator("#motivo-salvar-capa")).toHaveText("Informe a descrição do processo.")
  await expect(salvar).toBeDisabled()
  await descricao.fill("Aquisição de material de expediente revisada")
  const valor = page.getByRole("textbox", { name: "Valor estimado" })
  await valor.fill("")
  await valor.pressSequentially("2.500,00")
  await salvar.click()

  await expect.poll(() => patch?.estimatedValue).toBe(2500)
  expect(patch?.demandObject).toBeNull()
  expect(patch?.objectDescription).toBe("Aquisição de material de expediente revisada")
  await expect(page.getByRole("button", { name: "Editar Dados" })).toBeVisible()
})
