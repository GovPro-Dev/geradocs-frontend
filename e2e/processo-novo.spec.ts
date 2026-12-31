import { expect, test } from "@playwright/test"

import { comProcessoEDocumento, comSessao, processo, rota, sessaoServidor } from "./api"

/**
 * O processo novo a partir do antigo (ADR-126 do back-end): o processo
 * encerrado pela decisão da autoridade oferece o processo novo; o assistente
 * vem preenchido com os dados do antigo, sem o valor, o número no órgão e o
 * DFD, e herda os pontos de atenção escolhidos. As duas capas mostram o
 * vínculo, e o antigo não oferece um segundo.
 */
const API = "**/api/v1"

const ANTIGO = processo.id
const NOVO = "3f2b1a00-1111-4222-8333-000000000011"
const NUMERO_ANTIGO = "004321/2025"

const decisao = { outcome: "ARCHIVED", recordedAt: "2026-12-17T15:00:00Z" }

test("o antigo arquivado abre o processo novo, com os pontos escolhidos e o vínculo nas duas capas", async ({ page }) => {
  await comSessao(page)
  await comProcessoEDocumento(page)
  await page.route(`${API}/organizations/*`, (r) => r.fulfill({ json: { ...sessaoServidor.organization, version: 1 } }))
  await page.route(`${API}/organizations/*/departments`, (r) =>
    r.fulfill({
      json: [
        {
          id: processo.departmentId,
          name: processo.departmentName,
          organizationId: sessaoServidor.organization.id,
          acronym: null,
          active: true,
          version: 0,
        },
      ],
    }),
  )
  await page.route(`${API}/procurement-processes/*/trail`, (r) => r.fulfill({ json: [] }))

  let aberto = false
  const antigo = () => ({
    ...processo,
    status: "CLOSED",
    stage: "CLOSED",
    externalProtocolNumber: NUMERO_ANTIGO,
    authorityDecision: decisao,
    restartedInto: aberto ? { processId: NOVO, processNumber: "PROC-2026-000011", externalProtocolNumber: "004322/2026" } : null,
  })
  const novo = {
    ...processo,
    id: NOVO,
    processNumber: "PROC-2026-000011",
    estimatedValue: 0,
    dfdFileName: null,
    externalProtocolNumber: "004322/2026",
    restartedFrom: { processId: ANTIGO, processNumber: processo.processNumber, externalProtocolNumber: NUMERO_ANTIGO },
  }
  await page.route(/\/api\/v1\/procurement-processes\/[^/?]+$/, (r) =>
    r.fulfill({ json: r.request().url().endsWith(NOVO) ? novo : antigo() }),
  )
  await page.route(`${API}/procurement-processes/*/restart/proposal`, (r) =>
    r.fulfill({
      json: {
        processId: ANTIGO,
        processNumber: processo.processNumber,
        externalProtocolNumber: NUMERO_ANTIGO,
        data: {
          objectDescription: processo.objectDescription,
          demandObject: processo.demandObject,
          modality: processo.modality,
          dispensationGround: null,
          dispensationForm: null,
          departmentId: processo.departmentId,
          departmentName: processo.departmentName,
          legalBasis: processo.legalBasis,
          urgency: false,
          documents: processo.documents,
          objectNature: null,
        },
        candidates: [
          {
            key: "F:a-1",
            source: "Parecer jurídico nº 9/2026 · item 3",
            summary: "Refazer a pesquisa de preços",
            text: "Refazer a pesquisa de preços com três fontes.",
          },
          {
            key: "D:1:1",
            source: "Despacho de sugestão de arquivamento · versão 1 · item 6",
            summary: "Juntar o DFD assinado",
            text: "Juntar o DFD assinado",
          },
        ],
      },
    }),
  )
  const enviados: unknown[] = []
  await page.route(`${API}/procurement-processes/*/restart`, async (r) => {
    enviados.push(r.request().postDataJSON())
    aberto = true
    await r.fulfill({ status: 201, json: { processId: NOVO, processNumber: "PROC-2026-000011", inheritedPoints: 1 } })
  })

  // A capa do antigo oferece o processo novo.
  await page.goto(rota(`/processos/detalhe?id=${ANTIGO}`))
  await expect(page.getByText(/pontos de atenção que você escolher/)).toBeVisible()
  await page.getByRole("link", { name: "Abrir Processo Novo" }).click()
  await expect(page).toHaveURL(new RegExp(`/processos/processo-novo/?\\?id=${ANTIGO}$`))
  await expect(page.getByRole("heading", { level: 1, name: "Processo Novo a Partir do Antigo" })).toBeVisible()
  await expect(page.getByText(/Os dados vêm do antigo para revisar/)).toContainText(
    `Processo novo a partir do ${processo.processNumber} (nº ${NUMERO_ANTIGO} no órgão).`,
  )

  // A modalidade do antigo já vem escolhida; a identificação, preenchida.
  await page.getByRole("button", { name: /Continuar/ }).click()
  await expect(page.getByPlaceholder(/Modernização dos laboratórios/)).toHaveValue(processo.objectDescription)
  await expect(page.getByText("Vem zerado: a base econômica do processo novo é refeita.")).toBeVisible()
  await expect(page.getByText(/Os DFDs do processo antigo não vêm/)).toBeVisible()
  const numero = page.getByLabel(/Número do Processo no Órgão/)
  const continuar = page.getByRole("button", { name: /Continuar/ })
  await numero.fill(" 004321/2025 ")
  await numero.blur()
  await expect(
    page.getByText(`O processo novo precisa de outro número no órgão: ${NUMERO_ANTIGO} é o do processo antigo.`),
  ).toBeVisible()
  await expect(continuar).toBeDisabled()
  await numero.fill("004322/2026")
  await continuar.click()
  await page.getByRole("button", { name: /Continuar/ }).click()

  // Os pontos herdados: todos marcados; o servidor desmarca o que não vale.
  await expect(page.getByRole("heading", { name: "Pontos de Atenção Herdados" })).toBeVisible()
  await expect(page.getByText("2 de 2 marcados")).toBeVisible()
  await page.getByRole("checkbox", { name: "Herdar: Juntar o DFD assinado" }).uncheck()
  await expect(page.getByText("1 de 2 marcados")).toBeVisible()
  await page.getByRole("button", { name: "Abrir Processo Novo →" }).click()

  // A capa do novo mostra de onde veio.
  await expect(page).toHaveURL(new RegExp(`/processos/detalhe/?\\?id=${NOVO}$`))
  await expect(page.getByText("Processo novo PROC-2026-000011 aberto, 1 ponto de atenção herdado.")).toBeVisible()
  await expect(page.getByText(/Originado de/)).toContainText(
    `Originado de ${processo.processNumber} (nº ${NUMERO_ANTIGO} no órgão), que fica como referência.`,
  )
  expect(enviados).toHaveLength(1)
  expect(enviados[0]).toMatchObject({
    objectDescription: processo.objectDescription,
    modality: "ELECTRONIC_AUCTION",
    estimatedValue: 0,
    externalProtocolNumber: "004322/2026",
    points: ["F:a-1"],
  })

  // Na edição da capa do novo, o número do antigo também não passa.
  await page.getByRole("button", { name: "Editar Dados" }).click()
  await page.getByRole("textbox", { name: "Número do processo no órgão" }).fill(NUMERO_ANTIGO)
  await expect(
    page.locator("p:not(.sr-only)", { hasText: "precisa de outro número no órgão" }),
  ).toBeVisible()
  await expect(page.getByRole("button", { name: /^Salvar/ })).toBeDisabled()

  // O antigo mostra o novo e não oferece um segundo.
  await page.getByRole("link", { name: processo.processNumber }).click()
  await expect(page).toHaveURL(new RegExp(`/processos/detalhe/?\\?id=${ANTIGO}$`))
  await expect(page.getByText(/Processo novo aberto a partir deste:/)).toContainText("PROC-2026-000011")
  await expect(page.getByRole("link", { name: "Abrir Processo Novo" })).toHaveCount(0)
})
