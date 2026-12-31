import { expect, test, type Page } from "@playwright/test"

import { comProcessoEDocumento, comSessao, processo, rota } from "./api"

/**
 * O texto de outro documento do processo na seção (§178): entra pelo "Preencher
 * com", a gravação leva de onde veio, e a origem que muda é avisada, sem trocar
 * nada sozinha.
 */
const API = "**/api/v1/procurement-processes/*/documents/*"
const RESUMO = "a".repeat(64)
const NOVO_RESUMO = "b".repeat(64)

const origem = {
  sectionCode: "1",
  sourceDocumentType: "COTACAO",
  sourceSectionCode: "5",
  sourceTitle: "Metodologia e Preço de Referência",
  sourceLabel: "Cotação, versão 1",
  text: "Mediana de três preços.",
  hash: RESUMO,
  readByAi: false,
  changed: false,
}

const mudada = {
  ...origem,
  text: "Mediana de cinco preços.",
  hash: NOVO_RESUMO,
  copiedText: "Mediana de três preços.",
  copiedAt: "2026-12-23T10:00:00Z",
  copiedBy: "Servidora de Compras",
  changed: true,
}

async function comOrigem(page: Page, inicial: object) {
  await comSessao(page)
  await comProcessoEDocumento(page)
  const estado = { atual: inicial as { changed: boolean }, gravados: [] as unknown[], mantidos: 0 }
  await page.route(`${API}/sections/1/reuse`, (r) => r.fulfill({ json: [estado.atual] }))
  await page.route(`${API}/reuse-changes`, (r) => r.fulfill({ json: estado.atual.changed ? [estado.atual] : [] }))
  await page.route(`${API}/sections/1/reuse/COTACAO/5/kept`, (r) => {
    estado.mantidos += 1
    estado.atual = { ...estado.atual, changed: false }
    return r.fulfill({ json: [estado.atual] })
  })
  page.on("request", (pedido) => {
    if (pedido.method() === "PUT" && pedido.url().endsWith("/sections/1")) estado.gravados.push(pedido.postDataJSON())
  })
  return estado
}

const campo = (page: Page) => page.getByRole("textbox", { name: "Descrição da Necessidade" })

test("traz o texto da Cotação para o ETP, desfaz, traz de novo e grava com a origem", async ({ page }) => {
  const estado = await comOrigem(page, origem)
  await page.goto(rota(`/processos/documento?id=${processo.id}&tipo=etp`))

  await page.getByRole("button", { name: "Trazer de Cotação, versão 1" }).click()
  await expect(campo(page)).toHaveValue("Mediana de três preços.")
  // O texto já está na seção: oferecer de novo só o repetiria.
  await expect(page.getByRole("button", { name: "Trazer de Cotação, versão 1" })).toHaveCount(0)

  await page.getByRole("button", { name: "Desfazer" }).click()
  await expect(campo(page)).toHaveValue("")
  await campo(page).fill("Preço apurado.")
  await page.getByRole("button", { name: "Trazer de Cotação, versão 1" }).click()
  await expect(campo(page)).toHaveValue("Preço apurado.\nMediana de três preços.")

  await page.keyboard.press("ControlOrMeta+s")
  await expect.poll(() => estado.gravados).toEqual([
    {
      content: "Preço apurado.\nMediana de três preços.",
      reuses: [{ documentType: "COTACAO", sectionCode: "5", hash: RESUMO }],
    },
  ])
  // A gravação seguinte não repete a origem: ela já ficou guardada.
  await campo(page).fill("Preço apurado na pesquisa.\nMediana de três preços.")
  await page.keyboard.press("ControlOrMeta+s")
  await expect.poll(() => estado.gravados.length).toBe(2)
  expect(estado.gravados[1]).not.toHaveProperty("reuses")
})

test("a origem mudou: mostra o antes e o agora, e trazer de novo troca só o trecho", async ({ page }) => {
  const estado = await comOrigem(page, mudada)
  await page.goto(rota(`/processos/documento?id=${processo.id}&tipo=etp`))
  await campo(page).fill("Início.\nMediana de três preços.\nFim.")

  const aviso = page.getByRole("region", { name: "Mudanças nas origens" })
  await expect(aviso).toContainText("A origem mudou: “Metodologia e Preço de Referência” (Cotação, versão 1).")
  await aviso.getByRole("button", { name: "Ver a Mudança" }).click()
  await expect(aviso.getByText("Mediana de cinco preços.")).toBeVisible()
  await aviso.getByRole("button", { name: "Trazer de Novo" }).click()

  await expect(campo(page)).toHaveValue("Início.\nMediana de cinco preços.\nFim.")
  await expect(aviso).toHaveCount(0)
  await page.keyboard.press("ControlOrMeta+s")
  await expect.poll(() => estado.gravados.at(-1)).toMatchObject({
    reuses: [{ documentType: "COTACAO", sectionCode: "5", hash: NOVO_RESUMO }],
  })
})

test("na etapa final, a origem que mudou diz a seção, leva a ela, e manter tira o aviso", async ({ page }) => {
  const estado = await comOrigem(page, mudada)
  await page.goto(rota(`/processos/documento?id=${processo.id}&tipo=etp&etapa=revisao`))

  await expect(page.getByRole("heading", { name: /^O Que Conferir no Documento/ })).toBeVisible()
  await page.getByRole("button", { name: "Ir para a Seção" }).click()
  await expect(page.getByRole("heading", { name: "Seção 1 do ETP", level: 2 })).toBeVisible()

  await page.getByRole("button", { name: "Manter o Texto" }).click()
  await expect(page.getByText("Texto mantido. A decisão ficou na trilha do processo.")).toBeVisible()
  await expect(page.getByRole("region", { name: "Mudanças nas origens" })).toHaveCount(0)
  expect(estado.mantidos).toBe(1)
})

test("o processo recomeçado traz o texto do anterior, sem ligar a seção a ele", async ({ page }) => {
  const estado = await comOrigem(page, {
    ...origem,
    sourceDocumentType: "ETP",
    sourceSectionCode: "1",
    sourceTitle: "Descrição da Necessidade",
    sourceLabel: "ETP do processo PROC-2026-000007",
    text: "A compra custa R$ [atualizar o valor].",
    hash: undefined,
    previousProcess: "PROC-2026-000007",
  })
  await page.goto(rota(`/processos/documento?id=${processo.id}&tipo=etp`))

  await page.getByRole("button", { name: "Trazer de ETP do processo PROC-2026-000007" }).click()
  await expect(campo(page)).toHaveValue("A compra custa R$ [atualizar o valor].")
  await page.keyboard.press("ControlOrMeta+s")
  await expect.poll(() => estado.gravados.length).toBe(1)
  expect(estado.gravados[0]).not.toHaveProperty("reuses")
})
