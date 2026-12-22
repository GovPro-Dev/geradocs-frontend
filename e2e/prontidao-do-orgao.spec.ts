import { expect, test } from "@playwright/test"

import { comSessao, rota, sessaoServidor } from "./api"

/**
 * Prontidão do Órgão (ADR-101 do back-end): o coordenador e o servidor chegam
 * pelo menu de Configurações; o coordenador segue o atalho até a tela.
 */
const recemCriada = {
  regulatingDecree: { status: "MISSING", reason: "NOT_FOUND", decree: null },
  regulationsWithoutText: { status: "READY", regulations: [] },
  generalRegulations: {
    status: "READY",
    regulations: [{ code: "LEI-14133-2021", citation: "Lei nº 14.133/2021", version: 3, compiledOn: "2026-12-07" }],
  },
  dispensationLimits: { status: "READY", currentYear: 2026, fiscalYear: 2026, legalSource: "Decreto nº 12.807/2025" },
  letterhead: { status: "MISSING", configured: false, hasLogo: false },
  departments: { status: "MISSING", total: 1, incomplete: [{ id: "s1", name: "Administração", missing: ["ADDRESS"] }] },
  pca: { status: "MISSING", year: 2026 },
  staff: { status: "READY", activeCoordinators: 1, pendingCoordinators: 0, otherStaff: 2, occupiedSeats: 3, maxUsers: 10 },
  sizing: { status: "MISSING" },
  organizationModels: { status: "INFO", count: 0 },
  jurisprudence: { status: "INFO", count: 0 },
}

test("o coordenador abre a prontidão pelo menu e segue o atalho do timbre", async ({ page }) => {
  await comSessao(page, { ...sessaoServidor, user: { ...sessaoServidor.user, profileAccess: "COORDENADOR" } })
  await page.route("**/api/v1/organization-readiness", (r) => r.fulfill({ json: recemCriada }))

  await page.goto(rota("/processos"))
  await page.getByRole("link", { name: "Prontidão do Órgão" }).click()
  await expect(page).toHaveURL(/\/configuracoes\/prontidao\/?$/)
  await expect(page.getByText(/4 de 9 itens prontos\./)).toBeVisible()
  const timbre = page.getByRole("listitem", { name: "Timbre com Brasão" })
  await expect(timbre.getByText("Timbre não configurado.")).toBeVisible()
  await timbre.getByRole("link", { name: "Abrir Timbre" }).click()
  // O timbre é a primeira seção dos Padrões do Órgão (§163).
  await expect(page).toHaveURL(/\/configuracoes\/orgao\/?#timbre$/)
  await expect(page.getByRole("heading", { level: 1, name: "Padrões do Órgão" })).toBeVisible()
})

test("o servidor vê a prontidão pelo menu, sem atalho para as telas do coordenador", async ({ page }) => {
  await comSessao(page, sessaoServidor)
  await page.route("**/api/v1/organization-readiness", (r) => r.fulfill({ json: recemCriada }))

  await page.goto(rota("/processos"))
  await page.getByRole("link", { name: "Prontidão do Órgão" }).click()
  await expect(page).toHaveURL(/\/configuracoes\/prontidao\/?$/)
  const secretarias = page.getByRole("listitem", { name: "Ficha das Secretarias" })
  await expect(secretarias.getByText("Administração: falta endereço")).toBeVisible()
  await expect(secretarias.getByText("O coordenador do órgão resolve em Secretarias.")).toBeVisible()
  await expect(page.getByRole("main").getByRole("link")).toHaveCount(0)
  // As telas do coordenador seguem fechadas para o servidor.
  await expect(page.getByRole("link", { name: "Padrões do Órgão" })).toHaveCount(0)
  await expect(page.getByRole("link", { name: "Equipe" })).toHaveCount(0)
})
