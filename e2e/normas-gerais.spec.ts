import { expect, test } from "@playwright/test"

import { comNormasGerais, comSessao, rota, sessaoServidor } from "./api"

// As normas são uma seção dos Padrões do Órgão, do coordenador (lib/auth/acesso.ts, §163).
const coordenador = { ...sessaoServidor, user: { ...sessaoServidor.user, profileAccess: "COORDENADOR" } }

/**
 * Normas gerais (ADR-098 do back-end): a Lei 14.133 compilada e o decreto de
 * valores ficam numa dica ao lado da contagem do acervo (§163), só para leitura,
 * e o texto se baixa pela requisição autenticada.
 */
test("o coordenador vê as normas gerais e baixa o texto da lei", async ({ page }) => {
  await comSessao(page, coordenador)
  await comNormasGerais(page)
  let autorizacao: string | undefined
  await page.route("**/api/v1/general-regulations/LEI-14133-2021/text", async (r) => {
    autorizacao = r.request().headers()["authorization"]
    await r.fulfill({
      body: "Art. 1º Esta Lei estabelece normas gerais de licitação e contratação.",
      headers: {
        "Content-Type": "text/plain; charset=UTF-8",
        "Content-Disposition": 'attachment; filename="LEI-14133-2021-compilada-v1.txt"',
      },
    })
  })

  await page.goto(rota("/configuracoes/orgao#normas"))
  await expect(page.getByRole("article", { name: /Lei nº 14\.133/ })).toHaveCount(0)
  await page.getByRole("button", { name: "Lei 14.133 já incluída" }).click()
  const lei = page.getByRole("article", { name: "Lei nº 14.133, de 1º de abril de 2021" })
  await expect(lei.getByText("Texto vigente, lido no Planalto em 12/12/2026.")).toBeVisible()
  await expect(page.getByRole("article", { name: "Decreto nº 12.807, de 29 de dezembro de 2025" })).toBeVisible()
  await expect(page.getByRole("button", { name: "Revogar" })).toHaveCount(0)

  const download = page.waitForEvent("download")
  await lei.getByRole("button", { name: /Baixar o texto/ }).click()
  expect((await download).suggestedFilename()).toBe("LEI-14133-2021-compilada-v1.txt")
  expect(autorizacao).toMatch(/^Bearer /)
})

test("a Lei 14.133 atualizada diz o que mudou e o que ainda vai mudar (ADR-099)", async ({
  page,
}) => {
  await comSessao(page, coordenador)
  await comNormasGerais(page, {
    version: 2,
    compiledOn: "2026-12-15",
    validFrom: "2026-12-15",
    amendedBy: "Lei nº 15.298, de 2026",
    changedProvisions: ["art. 75, I"],
    annotationsOnly: false,
    upcoming: {
      version: 3,
      validFrom: "2027-01-09",
      amendedBy: "Lei nº 15.299, de 2026",
      changedProvisions: ["art. 75, II"],
    },
  })

  await page.goto(rota("/configuracoes/orgao#normas"))
  await expect(page.getByRole("article", { name: /Lei nº 14\.133/ })).toHaveCount(0)
  await page.getByRole("button", { name: "Lei 14.133 já incluída" }).click()
  const lei = page.getByRole("article", { name: "Lei nº 14.133, de 1º de abril de 2021" })
  await expect(lei.getByText("Texto vigente, lido no Planalto em 15/12/2026.")).toBeVisible()
  await expect(lei.getByText("Mudou em 15/12/2026: art. 75, I, pela Lei nº 15.298, de 2026.")).toBeVisible()
  await expect(
    lei.getByText("Muda em 09/01/2027: art. 75, II, pela Lei nº 15.299, de 2026. O GeraDocs troca o texto nessa data."),
  ).toBeVisible()
  const decreto = page.getByRole("article", { name: "Decreto nº 12.807, de 29 de dezembro de 2025" })
  await expect(decreto.getByText(/Mud(ou|a) em/)).toHaveCount(0)
})

test("o coordenador que cadastra a Lei 14.133 é avisado de que ela já vem com a plataforma", async ({ page }) => {
  await comSessao(page, coordenador)
  await comNormasGerais(page)

  await page.goto(rota("/configuracoes/orgao#normas"))
  await page.getByRole("button", { name: "Nova Norma" }).click()
  await page.getByRole("button", { name: "Espécie da norma" }).click()
  await page.getByRole("option", { name: "Lei" }).click()
  await page.getByPlaceholder("Ex.: 10.210/2025").fill("14.133")

  await expect(page.getByText(/A Lei nº 14\.133\/2021 já vem com a plataforma/)).toBeVisible()
  await page.getByPlaceholder("Ex.: 10.210/2025").fill("10.520")
  await expect(page.getByText(/já vem com a plataforma/)).toHaveCount(0)
})

test("com o back-end ainda sem a base geral, a tela de Normas segue sem a seção e sem erro", async ({ page }) => {
  await comSessao(page, coordenador)
  await page.route("**/api/v1/regulations", (r) => r.fulfill({ json: [] }))
  let pedidos = 0
  await page.route("**/api/v1/general-regulations", (r) => {
    pedidos++
    return r.fulfill({ status: 404, json: { detail: "Não encontrado." } })
  })

  await page.goto(rota("/configuracoes/orgao#normas"))
  await expect(page.getByText(/Nenhuma norma própria cadastrada/)).toBeVisible()
  await expect.poll(() => pedidos).toBe(1)
  await expect(page.getByRole("button", { name: "Lei 14.133 já incluída" })).toHaveCount(0)
  await expect(page.getByRole("button", { name: /tentar novamente/i })).toHaveCount(0)
})
