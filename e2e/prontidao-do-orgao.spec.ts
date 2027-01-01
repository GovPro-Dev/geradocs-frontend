import { expect, test } from "@playwright/test"

import { comSessao, rota, sessaoServidor } from "./api"

/**
 * Prontidão do Órgão (ADR-101 do back-end): o servidor chega pelo menu; para o coordenador
 * ela é o topo dos Padrões do Órgão, e o atalho abre a seção recolhida (§220).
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

test("o coordenador vê o que falta no topo dos Padrões do Órgão, e o atalho abre o timbre", async ({ page }) => {
  await comSessao(page, { ...sessaoServidor, user: { ...sessaoServidor.user, profileAccess: "COORDENADOR" } })
  await page.route("**/api/v1/organization-readiness", (r) => r.fulfill({ json: recemCriada }))

  // O endereço antigo leva ao topo dos Padrões.
  await page.goto(rota("/configuracoes/prontidao"))
  await expect(page).toHaveURL(/\/configuracoes\/orgao\/?$/)
  await expect(page.getByText("2 de 6 prontos.")).toBeVisible()
  const cabecalho = page.getByRole("textbox", { name: "Cabeçalho dos Documentos" })
  await expect(page.getByRole("button", { name: "Timbre", exact: true })).toHaveAttribute("aria-expanded", "false")
  await expect(cabecalho).toBeHidden()
  const timbre = page.getByRole("listitem", { name: "Timbre" })
  await expect(timbre.getByText("Não configurado.")).toBeVisible()
  await timbre.getByRole("link", { name: "Abrir Timbre" }).click()
  await expect(page).toHaveURL(/\/configuracoes\/orgao\/?#timbre$/)
  await expect(cabecalho).toBeVisible()
  await expect(page.getByRole("region", { name: "Timbre" })).toBeInViewport()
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
