import { expect, test } from "@playwright/test"

import { CONFERENCIA_NEUTRA, comSessao, rota, sessaoServidor } from "./api"

// As normas são uma seção dos Padrões do Órgão, do coordenador (lib/auth/acesso.ts, §163).
const coordenador = { ...sessaoServidor, user: { ...sessaoServidor.user, profileAccess: "COORDENADOR" } }

/**
 * Pesquisa de Preços em Normas do Órgão (§172; ADR-157 do back-end): a coordenação diz qual norma a
 * Cotação segue ao conferir a pesquisa. A IN 65 vale enquanto ninguém escolhe.
 */
test("a coordenação troca a norma da pesquisa de preços para só a lei", async ({ page }) => {
  await comSessao(page, coordenador)
  const gravadas: unknown[] = []
  let norma = { configured: null as object | null, effective: CONFERENCIA_NEUTRA.norm }
  await page.route("**/api/v1/price-search/research-norm", async (r) => {
    if (r.request().method() === "PUT") {
      gravadas.push(r.request().postDataJSON())
      const parametros = {
        ...CONFERENCIA_NEUTRA.norm.parameters,
        kind: "LAW_ONLY",
        minimumPrices: 1,
        approvalWhenBelowMinimum: false,
      }
      norma = {
        configured: parametros,
        effective: {
          label: "Só a Lei nº 14.133/2021",
          reason: "CONFIGURED",
          regulationCitation: null,
          parameters: parametros,
        },
      }
    }
    await r.fulfill({ json: norma })
  })

  await page.goto(rota("/configuracoes/orgao#normas"))
  const quadro = page.getByRole("region", { name: "Pesquisa de Preços" })
  await expect(quadro.getByText("IN SEGES/ME nº 65/2021")).toBeVisible()
  await expect(quadro.getByText("O órgão ainda não escolheu a norma: vale a Instrução Normativa 65.")).toBeVisible()

  await quadro.getByRole("button", { name: "Alterar Norma" }).click()
  await quadro.getByRole("button", { name: "Norma da pesquisa de preços" }).click()
  await page.getByRole("option", { name: "Só a Lei nº 14.133/2021" }).click()
  await quadro.getByRole("button", { name: "Salvar Norma" }).click()

  await expect(quadro.getByText(/mínimo de 1 preço por item/)).toBeVisible()
  await expect(quadro.getByText(/sem aprovação da autoridade abaixo do mínimo/)).toBeVisible()
  expect(gravadas).toEqual([{ kind: "LAW_ONLY" }])
})
