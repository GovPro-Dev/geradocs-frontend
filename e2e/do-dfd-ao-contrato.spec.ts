import { abrirBloco } from "./blocos"
import { expect, test, type Page } from "@playwright/test"

import { comProcessoEDocumento, comSessao, processo, rota } from "./api"

/**
 * Do DFD ao contrato, sem digitar duas vezes: o item pedido no DFD chega às quantidades do ETP e ao objeto do TR,
 * o preço da pesquisa vira o valor da capa, e o contrato recebe o objeto do TR e esse valor (§175, §178).
 *
 * O dublê guarda o que a tela grava e responde a partir disso, como o servidor da API: se um passo deixar de
 * gravar, o seguinte fica sem o que reaproveitar. A dotação é declarada com outro valor, de propósito: assim o valor
 * que chega ao contrato só pode ser o da pesquisa.
 */
const RAIZ = "**/api/v1/procurement-processes/*"
const ITEM = "item-papel"
const QUANTIDADE = 500
const PRECO = 30

/** As seções de cada documento da jornada, com os códigos do catálogo. */
const SECOES: Record<string, [string, string][]> = {
  ETP: [["4", "Estimativas das Quantidades"]],
  TR: [["1", "Definição do Objeto"]],
  COTACAO: [["5", "Metodologia e Preço de Referência"]],
  CONTRATO: [["2", "Do Objeto"], ["9", "Da Dotação Orçamentária"]],
}

type Item = { description: string; unit: string; quantity: number }

async function comServidorQueGuarda(page: Page) {
  await comSessao(page)
  await comProcessoEDocumento(page)
  const textos = new Map<string, string>()
  const estado = {
    itens: [] as Item[],
    dfds: [] as { id: string; fileName: string }[],
    creditos: [] as Record<string, unknown>[],
    metodo: null as string | null,
    textos,
  }
  // Da quantidade que a tela gravou, e não de um número pronto.
  const total = () => (estado.metodo ? estado.itens.reduce((soma, item) => soma + item.quantity * PRECO, 0) : 0)
  const partes = (url: string) => new URL(url).pathname.split("/documents/")[1]?.split("/") ?? []

  const documentos = Object.keys(SECOES)
  const atual = () => ({
    ...processo,
    dfdFileName: null,
    documents: documentos,
    priceEstimationMethod: estado.metodo,
    priceResearchSource: null,
  })
  await page.route(RAIZ, (r) => r.fulfill({ json: atual() }))
  await page.route(`${RAIZ}/trail`, (r) => r.fulfill({ json: [] }))

  const dfds = () =>
    estado.dfds.map((dfd) => ({
      ...dfd,
      departmentId: processo.departmentId,
      departmentName: processo.departmentName,
      submittedAt: "2026-12-23T12:00:00Z",
      items: estado.itens.map((item) => ({ specification: null, unitPrice: null, ...item })),
      file: null,
    }))
  await page.route("**/api/v1/organizations/*", (r) => r.fulfill({ json: { id: processo.organizationId, name: "Prefeitura Municipal de Ecoporanga", version: 1 } }))
  await page.route("**/api/v1/organizations/*/departments", (r) =>
    r.fulfill({ json: [{ id: processo.departmentId, name: processo.departmentName, organizationId: processo.organizationId, acronym: null, active: true, version: 0 }] }),
  )
  await page.route(`${RAIZ}/dfds`, (r) => {
    if (r.request().method() === "POST") estado.dfds.push({ id: "d1", fileName: "DFD 014/2026" })
    return r.fulfill({ json: r.request().method() === "POST" ? dfds()[0] : dfds() })
  })
  await page.route(`${RAIZ}/dfds/*/items`, (r) => {
    estado.itens = (r.request().postDataJSON() as { items: Item[] }).items
    return r.fulfill({ json: dfds()[0] })
  })
  await page.route(`${RAIZ}/demand-consolidation`, (r) => {
    const itens = estado.itens.map((item) => ({
      id: ITEM,
      description: item.description,
      unit: item.unit,
      total: item.quantity,
      summable: true,
      byDepartment: [{ departmentName: processo.departmentName, quantity: item.quantity, unit: item.unit }],
    }))
    return r.fulfill({ json: { items: itens, pricedItems: itens, incongruences: [] } })
  })

  await page.route(`${RAIZ}/price-quotes`, (r) => r.fulfill({ json: [] }))
  await page.route(`${RAIZ}/price-estimation`, (r) => {
    estado.metodo = (r.request().postDataJSON() as { method: string }).method
    return r.fulfill({ json: atual() })
  })
  await page.route(`${RAIZ}/price-reference`, (r) => {
    const apurado = estado.metodo !== null
    const itens = estado.itens.map((item) => ({
      itemId: ITEM,
      description: item.description,
      unit: item.unit,
      quantity: item.quantity,
      quotes: 3,
      considered: 3,
      series: { count: 3, lowest: 28, highest: 32, mean: PRECO, median: PRECO, variationPercent: 14, shortSeries: false, deviatingQuoteIds: [] },
      ...(apurado ? { unitPrice: PRECO, subtotal: item.quantity * PRECO } : { pending: "NO_METHOD" }),
    }))
    return r.fulfill({ json: { method: estado.metodo ?? undefined, items: itens, total: total(), complete: apurado } })
  })
  await page.route(`${RAIZ}/contract-value`, (r) =>
    r.fulfill({
      json: {
        amount: total() || processo.estimatedValue,
        source: estado.metodo ? "PRICE_RESEARCH" : "DECLARED",
        declared: processo.estimatedValue,
        declaredDiffers: estado.metodo !== null,
      },
    }),
  )
  await page.route(`${RAIZ}/budget-appropriations`, (r) => {
    if (r.request().method() === "POST") {
      estado.creditos.push({ id: "b1", registeredAt: "2026-12-23T12:00:00Z", ...(r.request().postDataJSON() as object) })
    }
    return r.fulfill({ json: r.request().method() === "POST" ? estado.creditos[0] : estado.creditos })
  })

  const documento = (tipo: string) => ({
    id: `doc-${tipo}`,
    processId: processo.id,
    documentType: tipo,
    currentVersion: 0,
    finalized: false,
    progress: 0,
    canGenerate: false,
    sections: (SECOES[tipo] ?? []).map(([sectionCode, title], i) => ({
      sectionCode,
      position: i + 1,
      title,
      legalBasis: "Lei 14.133/21",
      hint: "Demonstre o que a seção pede.",
      required: true,
      content: textos.get(`${tipo}/${sectionCode}`) ?? "",
      dispensationJustification: null,
      resolved: textos.has(`${tipo}/${sectionCode}`),
    })),
    pendingRequiredSections: [],
    silentGaps: [],
    body: [],
  })
  await page.route(`${RAIZ}/documents/*`, (r) => r.fulfill({ json: documento(partes(r.request().url())[0]!) }))
  await page.route(`${RAIZ}/documents/*/sections/*`, (r) => {
    const [tipo, , codigo] = partes(r.request().url())
    textos.set(`${tipo}/${codigo}`, (r.request().postDataJSON() as { content?: string }).content ?? "")
    return r.fulfill({ json: documento(tipo!) })
  })
  // O objeto do contrato vem do TR, com o texto que está gravado lá.
  await page.route(`${RAIZ}/documents/CONTRATO/sections/2/reuse`, (r) => {
    const objeto = textos.get("TR/1")
    return r.fulfill({
      json: objeto
        ? [{ sectionCode: "2", sourceDocumentType: "TR", sourceSectionCode: "1", sourceTitle: "Definição do Objeto",
            sourceLabel: "TR, em elaboração", text: objeto, hash: "a".repeat(64), readByAi: false, changed: false }]
        : [],
    })
  })
  return estado
}

async function abrirSecao(page: Page, tipo: string, titulo: RegExp) {
  await page.goto(rota(`/processos/documento?id=${processo.id}&tipo=${tipo}`))
  await page.getByRole("button", { name: titulo }).first().click()
  await expect(page.getByRole("heading", { name: titulo, level: 2 })).toBeVisible()
}

const salvar = async (page: Page) => {
  await page.keyboard.press("ControlOrMeta+s")
  await expect(page.getByRole("status").filter({ hasText: /^Salvo$/ })).toBeVisible()
}

test("o objeto e o valor atravessam o processo sem ser digitados de novo", async ({ page }) => {
  const estado = await comServidorQueGuarda(page)
  const preencher = page.getByRole("button", { name: "Preencher com dados do processo" })

  // O DFD e o item: a única vez em que o objeto é digitado.
  await page.goto(rota(`/processos/detalhe?id=${processo.id}`))
  await abrirBloco(page, "Demanda Consolidada")
  await page.getByRole("button", { name: "Registrar DFD" }).click()
  await page.getByLabel("Identificação do DFD").fill("DFD 014/2026")
  await page.getByRole("button", { name: "Secretaria que formalizou" }).click()
  await page.getByRole("option", { name: processo.departmentName }).click()
  await page.getByRole("button", { name: "Registrar DFD" }).last().click()
  await expect(page.getByText("DFD 014/2026", { exact: true }).first()).toBeVisible()
  await page.getByRole("button", { name: "Adicionar item" }).click()
  await page.getByPlaceholder("Ex: Papel A4 75 g/m2").fill("Papel A4 75 g/m2")
  await page.getByRole("button", { name: "Unidade", exact: true }).click()
  await page.getByRole("option", { name: /Resma/i }).first().click()
  await page.getByLabel("Quantidade").fill("500")
  // O código é sugerido pela descrição e confirmado aqui: nada é gravado antes de salvar o item (§199).
  await page.route("**/api/v1/catalog-items?*", (rota) =>
    rota.fulfill({
      json: {
        items: [
          { kind: "MATERIAL", code: "461819", name: "PAPEL A4", description: "PAPEL A4, 75 G/M2", active: true, matched: 3, matchedInName: 2 },
        ],
        terms: ["papel", "a4", "75"],
        mirror: [{ kind: "MATERIAL", items: 347425 }, { kind: "SERVICE", items: 2900 }],
      },
    }),
  )
  await page.getByRole("button", { name: "Sugerir Código" }).click()
  await page.getByRole("button", { name: "Usar o Código 461819" }).click()
  await expect(page.getByPlaceholder("Ex: 461777")).toHaveValue("461819")
  await page.getByRole("button", { name: "Adicionar item" }).last().click()
  await expect
    .poll(() => estado.itens)
    .toMatchObject([{ description: "Papel A4 75 g/m2", quantity: QUANTIDADE, catalogCode: "461819" }])

  // As quantidades do ETP e o objeto do TR saem dele.
  for (const [tipo, titulo, chave] of [
    ["etp", /Estimativas das Quantidades/, "ETP/4"],
    ["tr", /Definição do Objeto/, "TR/1"],
  ] as const) {
    await abrirSecao(page, tipo, titulo)
    await preencher.click()
    await salvar(page)
    expect(estado.textos.get(chave)).toMatch(/Papel A4 75 g\/m2[\s\S]*500/)
  }

  // A forma de cálculo fecha o preço de referência, e o valor da capa passa a ser o da pesquisa.
  await abrirSecao(page, "cotacao", /Metodologia e Preço de Referência/)
  await page.getByRole("button", { name: "Forma de Cálculo" }).click()
  await page.getByRole("option", { name: "Mediana dos preços obtidos" }).click()
  await expect(page.getByText("R$ 15.000,00").first()).toBeVisible()
  await preencher.click()
  await salvar(page)
  expect(estado.textos.get("COTACAO/5")).toMatch(/Papel A4 75 g\/m2[\s\S]*R\$ 15\.000,00/)

  await page.goto(rota(`/processos/detalhe?id=${processo.id}`))
  await expect(page.getByText("Da pesquisa de preços", { exact: true })).toBeVisible()
  await expect(page.getByText("R$ 15.000,00").first()).toBeVisible()
  await abrirBloco(page, "Demanda Consolidada")
  await page.getByRole("button", { name: "Declarar Dotação" }).click()
  await page.getByLabel("Unidade Orçamentária").fill("02.01 Secretaria de Educação")
  await page.getByLabel("Programa de Trabalho").fill("12.361.0004.2.045")
  await page.getByLabel("Natureza da Despesa").fill("3.3.90.30.00")
  await page.getByLabel("Fonte de Recurso").fill("1.500.1001")
  await page.getByLabel("Valor Previsto").fill("20.000,00")
  await page.getByRole("button", { name: "Declarar Dotação" }).last().click()
  await expect(page.getByText("A despesa está coberta").first()).toBeVisible()

  // O contrato: o objeto vem do TR, e a dotação cobre o valor da pesquisa.
  await abrirSecao(page, "contrato", /Do Objeto/)
  await page.getByRole("button", { name: "Trazer de TR, em elaboração" }).click()
  await salvar(page)
  expect(estado.textos.get("CONTRATO/2")).toBe(estado.textos.get("TR/1"))

  await abrirSecao(page, "contrato", /Da Dotação Orçamentária/)
  await expect(page.getByText("Total dos créditos R$ 20.000,00 · valor estimado R$ 15.000,00")).toBeVisible()
  await expect(page.getByText("A despesa está coberta").first()).toBeVisible()
  await preencher.click()
  await salvar(page)
  const dotacao = estado.textos.get("CONTRATO/9")
  expect(dotacao).toMatch(/12\.361\.0004\.2\.045/)
  expect(dotacao).toContain("Total dos créditos indicados: R$ 20.000,00. Valor estimado da contratação: R$ 15.000,00.")
})
