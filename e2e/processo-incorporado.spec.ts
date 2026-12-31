import { expect, test } from "@playwright/test"

import { comProcessoEDocumento, comSessao, processo, rota, sessaoServidor } from "./api"

/**
 * O processo incorporado (ADR-103 do back-end): aberto antes, no órgão, e
 * trazido para a plataforma pelo mesmo assistente do processo novo, com o
 * número e a data de abertura de lá. Na capa ganha a etiqueta, a data se
 * corrige e o número não pode ficar em branco; na trilha, a incorporação
 * aparece no lugar da criação.
 */
const API = "**/api/v1"

const DEPARTAMENTO_ID = "8a7b6c5d-4e3f-4a2b-9c8d-7e6f5a4b3c2d"

const incorporado = {
  ...processo,
  processNumber: "PROC-2026-000008",
  externalProtocolNumber: "004521/2025",
  origin: "IMPORTED",
  externalOpenedOn: "2025-10-07",
  importedAt: "2026-12-13T01:30:00Z",
}

test("incorpora pelo assistente: número e abertura obrigatórios, e o processo vai marcado", async ({ page }) => {
  await comSessao(page)
  await page.route(`${API}/organizations/*`, (r) =>
    r.fulfill({ json: { ...sessaoServidor.organization, version: 1 } }),
  )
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
  const criados: string[] = []
  let lista: unknown[] = []
  await page.route(`${API}/procurement-processes**`, async (r) => {
    if (r.request().method() === "POST") {
      criados.push(r.request().postData() ?? "")
      lista = [incorporado]
      await r.fulfill({ json: incorporado })
      return
    }
    await r.fulfill({ json: { content: lista, totalElements: lista.length, number: 0, totalPages: 1 } })
  })

  await page.goto(rota("/processos"))
  await page.getByRole("link", { name: "Incorporar Processo" }).click()
  await expect(page).toHaveURL(/\/processos\/incorporar\/?$/)
  await expect(page.getByRole("heading", { level: 1, name: "Incorporar Processo" })).toBeVisible()
  await expect(page.getByText(/já foi aberto no órgão, fora da plataforma/)).toBeVisible()

  // A modalidade de hoje primeiro; depois os documentos, que podem ficar todos para elaborar.
  await expect(page.getByRole("heading", { name: "Modalidade Vigente" })).toBeVisible()
  await page.getByRole("button", { name: /Pregão Eletrônico/ }).click()
  await page.getByRole("button", { name: /Continuar/ }).click()
  await expect(page.getByRole("heading", { name: "Documentos do Processo" })).toBeVisible()
  await page.getByRole("button", { name: /Continuar/ }).click()
  await expect(page.getByRole("heading", { name: "Dados do Processo" })).toBeVisible()
  await page.getByRole("button", { name: /Secretaria requisitante/ }).click()
  await page.getByRole("option", { name: "Secretaria de Administração" }).click()
  await page.getByPlaceholder(/Modernização dos laboratórios/).fill("Aquisição de mobiliário escolar")
  await page.getByPlaceholder(/Aquisição de 150 microcomputadores/).fill("Carteiras e mesas")

  const continuar = page.getByRole("button", { name: /Continuar/ })
  // Nada em vermelho antes da hora: uma linha diz o que falta (decisão 212).
  await expect(page.getByText("Falta preencher: Número do Processo no Órgão e Data de Abertura no Órgão.")).toBeVisible()
  await expect(page.getByText("Informe a data de abertura do processo no órgão.")).toHaveCount(0)
  await expect(continuar).toBeDisabled()

  await page.getByLabel(/Número do Processo no Órgão/).fill("004521/2025")
  const abertura = page.getByLabel(/Data de Abertura no Órgão/)
  await abertura.fill("2021-03-31")
  await abertura.blur()
  await expect(page.getByText(/não pode ser anterior a 01\/04\/2021/)).toBeVisible()
  await expect(continuar).toBeDisabled()
  await abertura.fill("2099-01-01")
  await expect(page.getByText("A data de abertura no órgão não pode ser futura.")).toBeVisible()
  await expect(continuar).toBeDisabled()
  // Digitada como se lê: a máscara põe as barras, e o servidor recebe o ISO.
  await abertura.fill("")
  await abertura.pressSequentially("07102025")
  await expect(abertura).toHaveValue("07/10/2025")
  await expect(page.getByText("Abertura no órgão", { exact: true }).locator("xpath=following-sibling::dd")).toHaveText(
    "07/10/2025",
  )
  await continuar.click()
  // Na revisão, sem arquivo, todos se elaboram aqui.
  await expect(page.getByRole("heading", { name: "Revisão" })).toBeVisible()
  await expect(page.getByText(/Sem arquivo, ficam para elaborar na plataforma/)).toBeVisible()
  await page.getByRole("button", { name: "Incorporar Processo →" }).click()

  await expect(page).toHaveURL(/\/processos\/detalhe\/?\?id=/)
  await expect.poll(() => criados.length).toBe(1)
  expect(criados[0]).toContain('"origin":"IMPORTED"')
  expect(criados[0]).toContain('"externalOpenedOn":"2025-10-07"')
  expect(criados[0]).toContain('"externalProtocolNumber":"004521/2025"')
  // Na lista, o incorporado se distingue pela etiqueta.
  await page.goto(rota("/processos"))
  const linha = page.getByRole("row", { name: /PROC-2026-000008/ })
  await expect(linha.getByText("Incorporado", { exact: true })).toBeVisible()
})

test("na capa: a etiqueta, as datas, a correção da abertura e a trilha da incorporação", async ({ page }) => {
  await comSessao(page)
  await comProcessoEDocumento(page)
  const patches: Record<string, unknown>[] = []
  let atual: Record<string, unknown> = { ...incorporado }
  await page.route(`${API}/procurement-processes/*`, async (r) => {
    if (r.request().method() === "PATCH") {
      const corpo = r.request().postDataJSON() as Record<string, unknown>
      patches.push(corpo)
      atual = {
        ...atual,
        ...(corpo.externalOpenedOn === undefined ? {} : { externalOpenedOn: corpo.externalOpenedOn }),
        ...(corpo.externalProtocolNumber === undefined ? {} : { externalProtocolNumber: corpo.externalProtocolNumber }),
        version: Number(atual.version) + 1,
      }
    }
    await r.fulfill({ json: atual })
  })
  await page.route(`${API}/procurement-processes/*/trail`, (r) =>
    r.fulfill({
      json: [
        {
          event: "PROCUREMENT_PROCESS_IMPORTED",
          actorName: "Maria Costa Andrade",
          occurredAt: "2026-12-13T01:30:00Z",
          reason: null,
        },
      ],
    }),
  )

  await page.goto(rota(`/processos/detalhe?id=${processo.id}`))
  await expect(page.getByText(/Processo no órgão nº/)).toContainText("004521/2025")
  await expect(page.getByText("Incorporado", { exact: true })).toBeVisible()
  // O dia e a hora de Brasília: 01h30 UTC do dia 13 é 22h30 do dia 12.
  await expect(page.getByText(/Aberto no órgão em 07\/10\/2025\./)).toContainText(
    "Incorporado à plataforma em 12/12/2026 às 22:30.",
  )
  await expect(page.getByText("Incorporação do Processo")).toBeVisible()
  await expect(page.getByText("Criação do Processo")).toHaveCount(0)

  await page.getByRole("button", { name: "Editar Dados" }).click()
  const data = page.getByLabel("Data de abertura no órgão")
  const numero = page.getByRole("textbox", { name: "Número do processo no órgão" })
  const salvar = page.getByRole("button", { name: /^Salvar/ })
  await expect(data).toHaveValue("07/10/2025")
  await expect(numero).toHaveValue("004521/2025")

  // O incorporado não fica sem número.
  await numero.fill("   ")
  await expect(
    page.locator("p:not(.sr-only)", {
      hasText: "Informe o número do processo no órgão: o processo incorporado precisa dele.",
    }),
  ).toBeVisible()
  await expect(salvar).toBeDisabled()
  await numero.fill("004521/2025")

  await data.fill("2099-01-01")
  await expect(page.locator("p:not(.sr-only)", { hasText: "A data de abertura no órgão não pode ser futura." })).toBeVisible()
  await expect(salvar).toBeDisabled()
  // Escolhida no calendário da plataforma, e não no do navegador.
  await data.fill("2025-10-07")
  await page.getByRole("button", { name: "Abrir calendário" }).click()
  const calendario = page.getByRole("dialog", { name: "Calendário" })
  await expect(calendario.getByRole("button", { name: /^Outubro de 2025/ })).toBeVisible()
  await calendario.getByRole("button", { name: "8 de outubro de 2025", exact: true }).click()
  await expect(calendario).toHaveCount(0)
  await expect(data).toHaveValue("08/10/2025")
  await salvar.click()

  await expect.poll(() => patches.length).toBe(1)
  expect(patches[0]?.externalOpenedOn).toBe("2025-10-08")
  // O número não mudou: não vai, e o servidor mantém o atual.
  expect(patches[0]).not.toHaveProperty("externalProtocolNumber")
  expect(patches[0]).not.toHaveProperty("origin")
  await expect(page.getByText(/Aberto no órgão em 08\/10\/2025\./)).toBeVisible()

  // Salvar outro campo não reenvia a data: o servidor mantém a atual.
  await page.getByRole("button", { name: "Editar Dados" }).click()
  await page.getByRole("radiogroup", { name: "Natureza do Objeto" }).getByRole("radio", { name: "Bens" }).click()
  await salvar.click()
  await expect.poll(() => patches.length).toBe(2)
  expect(patches[1]).not.toHaveProperty("externalOpenedOn")
})

test("o processo nativo segue sem etiqueta, sem datas e sem o campo da abertura", async ({ page }) => {
  await comSessao(page)
  await comProcessoEDocumento(page)

  await page.goto(rota(`/processos/detalhe?id=${processo.id}`))
  await expect(page.getByText(processo.processNumber)).toBeVisible()
  await expect(page.getByText("Incorporado", { exact: true })).toHaveCount(0)
  await expect(page.getByText(/Aberto no órgão em/)).toHaveCount(0)
  await page.getByRole("button", { name: "Editar Dados" }).click()
  await expect(page.getByRole("textbox", { name: "Número do processo no órgão" })).toBeVisible()
  await expect(page.getByLabel("Data de abertura no órgão")).toHaveCount(0)
  await expect(page.getByText(/Opcional\. Sai na abertura dos documentos/)).toBeVisible()
})
