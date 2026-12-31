import { expect, test, type Page } from "@playwright/test"

import { comProcessoEDocumento, comSessao, processo, rota, sessaoServidor } from "./api"

/**
 * O credenciamento (Art. 79) e a inexigibilidade (Art. 74), da abertura à capa: cada um com os documentos dele.
 */
const API = "**/api/v1"

async function comAbertura(page: Page, secretarias: { id: string; name: string }[]) {
  await comSessao(page)
  await comProcessoEDocumento(page)
  const daApi = (s: { id: string; name: string }) => ({
    ...s,
    organizationId: sessaoServidor.organization.id,
    acronym: null,
    active: true,
    version: 0,
  })
  await page.route(`${API}/organizations/*`, (r) => r.fulfill({ json: { ...sessaoServidor.organization, version: 1 } }))
  await page.route(`${API}/organizations/*/departments`, (r) => r.fulfill({ json: secretarias.map(daApi) }))
  const abertos: Record<string, unknown>[] = []
  const atual = () => ({ ...processo, dfdFileName: null, ...abertos.at(-1) })
  await page.route(`${API}/procurement-processes`, (r) => {
    if (r.request().method() !== "POST") return r.fulfill({ json: { content: [], totalElements: 0, number: 0, totalPages: 1 } })
    // O processo vai em partes, com o arquivo do DFD quando há: os dados são a parte JSON.
    abertos.push(JSON.parse(/^\{.*\}$/m.exec(r.request().postData() ?? "")![0]) as Record<string, unknown>)
    return r.fulfill({ status: 201, json: atual() })
  })
  await page.route(`${API}/procurement-processes/*`, (r) => r.fulfill({ json: atual() }))
  await page.route(`${API}/procurement-processes/*/trail`, (r) => r.fulfill({ json: [] }))
  await page.route(`${API}/procurement-processes/*/dfds`, (r) => r.fulfill({ json: [] }))
  await page.route(`${API}/procurement-processes/*/budget-appropriations`, (r) => r.fulfill({ json: [] }))
  return abertos
}

async function identificar(page: Page, modalidade: RegExp) {
  await page.goto(rota("/processos/novo"))
  await page.getByRole("button", { name: "Já Sei o Caminho" }).click()
  await page.getByRole("button", { name: modalidade }).click()
  await page.getByRole("button", { name: /Continuar/ }).click()
}

async function abrirProcesso(page: Page, objeto: string) {
  await page.getByPlaceholder(/Modernização dos laboratórios/).fill(objeto)
  await page.getByPlaceholder(/Aquisição de 150 microcomputadores/).fill(objeto)
  await page.getByRole("button", { name: /Continuar/ }).click()
}

const SECRETARIA = { id: processo.departmentId, name: processo.departmentName }

for (const { modalidade, botao, api, objeto, tem, naoTem, elabora } of [
  {
    modalidade: "credenciamento",
    botao: /^Credenciamento/,
    api: "ACCREDITATION",
    objeto: "Credenciamento de clínicas para exames",
    tem: ["Termo de Referência", "Edital de Licitação"],
    naoTem: ["Aviso de Contratação Direta"],
    elabora: ["TR", "Edital"],
  },
  {
    modalidade: "inexigibilidade",
    botao: /^Inexigibilidade/,
    api: "SOLE_SOURCE",
    objeto: "Curso com professora de notória especialização",
    tem: ["Termo de Referência"],
    naoTem: ["Edital de Licitação", "Aviso de Contratação Direta"],
    elabora: ["TR"],
  },
]) {
  test(`${modalidade}: abre com os documentos da modalidade, e a capa os mostra`, async ({ page }) => {
    const abertos = await comAbertura(page, [SECRETARIA])
    await identificar(page, botao)
    await page.getByRole("button", { name: "Secretaria requisitante" }).click()
    await page.getByRole("option", { name: SECRETARIA.name }).click()
    await abrirProcesso(page, objeto)
    const tela = page.getByRole("main")
    for (const titulo of tem) await expect(tela.getByText(titulo, { exact: true }).first()).toBeVisible()
    for (const titulo of naoTem) await expect(tela.getByText(titulo, { exact: true })).toHaveCount(0)
    await page.getByRole("button", { name: /^Criar Processo/ }).click()

    await expect.poll(() => abertos.length).toBe(1)
    expect(abertos[0]).toMatchObject({ modality: api, demandObject: objeto, departmentId: SECRETARIA.id })
    await page.goto(rota(`/processos/detalhe?id=${processo.id}`))
    await expect(tela.getByText(objeto).first()).toBeVisible()
    for (const tipo of elabora) await expect(tela.getByRole("button", { name: `Elaborar ${tipo}`, exact: true })).toBeVisible()
    await expect(tela.getByRole("button", { name: /^Elaborar (Edital|Aviso)/ })).toHaveCount(elabora.includes("Edital") ? 1 : 0)
  })
}
