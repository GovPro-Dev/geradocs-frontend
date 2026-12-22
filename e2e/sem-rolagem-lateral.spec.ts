import { expect, type Page, test } from "@playwright/test"

import { comSessao, rota, sessaoAdmin, sessaoServidor } from "./api"

/**
 * As telas da administração cabem na janela, sem rolagem lateral (§163): a de
 * Entidades pedia 1.180px e cortava o Desativar.
 */
const API = "**/api/v1"
const NOME = "Consórcio Intermunicipal de Desenvolvimento Sustentável da Região Norte do Espírito Santo"

async function comAdministracao(page: Page) {
  await comSessao(page, sessaoAdmin)
  const id = sessaoServidor.organization.id
  await page.route(`${API}/organizations`, (r) =>
    r.fulfill({
      json: [
        { id, name: NOME, unit: null, entityType: "CONSORCIO", maxUsers: 3, activeUsers: 3, status: "ACTIVE", version: 1 },
      ],
    }),
  )
  // Só a lista: a foto de cada pessoa é outro endereço, com a mesma raiz.
  await page.route((url) => url.pathname.endsWith("/api/v1/users"), (r) =>
    r.fulfill({
      json: [
        {
          id: "9f1c1c62-0f1a-4a6e-9a53-2a9f4b7f1a01",
          name: "Maria Aparecida Costa Andrade de Albuquerque",
          cpf: "***.***.***-35",
          email: "maria@exemplo.test",
          jobTitle: "Coordenadora de Planejamento das Contratações",
          registrationNumber: "MAT-4471",
          appointmentDecree: null,
          profileAccess: "COORDENADOR",
          status: "ACTIVE",
          memberships: [{ organizationId: id, departmentId: null, active: true }],
          lastAccessAt: "2026-12-20T14:30:00-03:00",
          version: 1,
        },
      ],
    }),
  )
}

/** O que passa da largura da janela, na página ou dentro de um bloco com rolagem própria. */
const sobras = (page: Page) =>
  page.evaluate(() =>
    [document.documentElement, ...document.querySelectorAll<HTMLElement>("main, main *")]
      .filter((e) => {
        const rola = e === document.documentElement || ["auto", "scroll"].includes(getComputedStyle(e).overflowX)
        return rola && e.scrollWidth > e.clientWidth + 1
      })
      .map((e) => `${e.tagName} ${e.scrollWidth} > ${e.clientWidth}`),
  )

for (const largura of [390, 768, 1024, 1280, 1440]) {
  test(`Entidades e Servidores cabem em ${largura}px`, async ({ page }) => {
    await page.setViewportSize({ width: largura, height: 900 })
    await comAdministracao(page)

    await page.goto(rota("/admin/entidades"))
    const entidade = page.getByRole("article", { name: NOME })
    await expect(entidade.getByText("Limite atingido")).toBeVisible()
    await expect(entidade.getByRole("button", { name: "Editar" })).toBeInViewport({ ratio: 1 })
    expect(await sobras(page)).toEqual([])
    await entidade.getByRole("button", { name: "Editar" }).click()
    await expect(page.getByRole("textbox", { name: /Limite de Usuários/ })).toBeVisible()
    expect(await sobras(page)).toEqual([])

    await page.goto(rota("/admin/servidores"))
    await expect(page.getByRole("button", { name: /^(?!Desativar).*Maria Aparecida/ })).toBeVisible()
    await expect(page.getByRole("button", { name: /Desativar Maria/ })).toBeInViewport({ ratio: 1 })
    // O perfil está sempre à vista, na coluna ou embaixo do nome.
    await expect(page.getByRole("main").getByText("Coordenador", { exact: true }).filter({ visible: true })).toHaveCount(1)
    expect(await sobras(page)).toEqual([])
  })
}
