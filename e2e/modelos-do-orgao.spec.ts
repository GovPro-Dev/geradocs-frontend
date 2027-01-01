import { expect, test } from "@playwright/test"

import { comSessao, rota, sessaoServidor } from "./api"

/**
 * Modelos do Órgão (§88, ADR-056 do back-end): a lista nos Padrões do Órgão (§163), com a
 * justificativa do Art. 19, § 2º, e o aviso da minuta da AGU mais nova.
 */
const API = "**/api/v1"

const coordenador = { ...sessaoServidor, user: { ...sessaoServidor.user, profileAccess: "COORDENADOR" } }

test("o modelo do órgão aparece com a justificativa e o aviso da minuta nova", async ({ page }) => {
  // Só o coordenador mantém os modelos do órgão (§89).
  await comSessao(page, coordenador)
  await page.route(`${API}/structure-models`, (r) =>
    r.fulfill({
      json: {
        agu: [
          {
            code: "AGU-EDITAL-PC",
            version: "2025-11",
            documentType: "EDITAL",
            title: "Minuta AGU: Pregão",
            description: "Menor preço.",
            publishedIn: "nov/2025",
            source: "AGU",
            sectionCount: 17,
          },
        ],
        organization: [
          {
            code: "ORG-0A1B2C3D",
            version: "001",
            documentType: "EDITAL",
            title: "Edital do Município",
            description: "",
            publishedIn: "out/2026",
            justification: "Lei Municipal 1.234/2024.",
            baseCode: "AGU-EDITAL-PC",
            baseVersion: "2025-11",
            active: true,
            createdByName: "Maria Costa",
            createdAt: "2026-10-27T12:00:00Z",
            newerBase: {
              code: "AGU-EDITAL-PC",
              version: "2026-04",
              documentType: "EDITAL",
              title: "Minuta AGU: Pregão",
              description: "",
              publishedIn: "abr/2026",
              source: "AGU",
              sectionCount: 17,
            },
          },
        ],
      },
    }),
  )

  await page.goto(rota("/processos"))
  await page.getByRole("link", { name: "Padrões do Órgão" }).click()
  await page.getByRole("navigation", { name: "Seções desta página" }).getByRole("link", { name: "Modelos" }).click()
  await expect(page).toHaveURL(/\/configuracoes\/orgao\/?#modelos$/)

  await expect(page.getByRole("heading", { name: "Edital do Município" })).toBeVisible()
  await page.getByText("Justificativa (Art. 19, § 2º, Lei 14.133/21)").click()
  await expect(page.getByText("Lei Municipal 1.234/2024.")).toBeVisible()
  await expect(page.getByText(/A AGU publicou a versão abr\/2026 desta minuta/)).toBeVisible()
})

test("o servidor não tem os padrões do órgão no menu, e as rotas voltam para os processos", async ({ page }) => {
  await comSessao(page)
  await page.goto(rota("/processos"))
  await expect(page.getByRole("link", { name: "Processos" }).first()).toBeVisible()
  await expect(page.getByRole("link", { name: "Padrões do Órgão" })).toHaveCount(0)
  await expect(page.getByRole("link", { name: "Equipe" })).toHaveCount(0)

  for (const caminho of ["/modelos", "/normas", "/configuracoes/orgao", "/configuracoes/equipe"]) {
    await page.goto(rota(caminho))
    await expect(page).toHaveURL(/\/processos\/?$/)
  }
})

test("os endereços antigos levam o coordenador à seção que os substituiu (§163)", async ({ page }) => {
  await comSessao(page, coordenador)
  for (const [antigo, novo, secao] of [
    ["/modelos", /\/configuracoes\/orgao\/?#modelos$/, "Modelos"],
    ["/normas", /\/configuracoes\/orgao\/?#normas$/, "Normas"],
    ["/configuracoes/timbre", /\/configuracoes\/orgao\/?#timbre$/, "Timbre"],
    ["/configuracoes", /\/configuracoes\/orgao\/?$/, "Prontidão"],
    ["/configuracoes/secretarias", /\/configuracoes\/equipe\/?#secretarias$/, "Secretarias"],
    ["/configuracoes/usuarios", /\/configuracoes\/equipe\/?#usuarios$/, "Usuários"],
  ] as const) {
    await page.goto(rota(antigo))
    await expect(page).toHaveURL(novo)
    await expect(
      page.getByRole("navigation", { name: "Seções desta página" }).locator('[aria-current="location"]'),
    ).toHaveText(secao)
  }
})
