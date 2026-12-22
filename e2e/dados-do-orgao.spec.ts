import { expect, test } from "@playwright/test"

import { comSessao, rota, sessaoServidor } from "./api"

/**
 * Dados do Órgão (ADR-097 do back-end): o coordenador chega pelos Padrões do
 * Órgão, declara os dois números e vê o uso real do mês ao lado.
 */
test("o coordenador declara servidores e processos por mês nos Padrões do Órgão", async ({ page }) => {
  await comSessao(page, { ...sessaoServidor, user: { ...sessaoServidor.user, profileAccess: "COORDENADOR" } })
  const enviados: Record<string, unknown>[] = []
  let atual: Record<string, unknown> = { processesOpenedThisMonth: 4 }
  await page.route("**/api/v1/organization-sizing", async (r) => {
    if (r.request().method() === "PUT") {
      const corpo = r.request().postDataJSON() as Record<string, unknown>
      enviados.push(corpo)
      atual = { ...corpo, processesOpenedThisMonth: 4, version: enviados.length - 1 }
    }
    await r.fulfill({ json: atual })
  })

  // Os dados do órgão são uma seção dos Padrões do Órgão (§163).
  await page.goto(rota("/processos"))
  await page.getByRole("link", { name: "Padrões do Órgão" }).click()
  await expect(page).toHaveURL(/\/configuracoes\/orgao\/?$/)
  await page.getByRole("navigation", { name: "Seções desta página" }).getByRole("link", { name: "Dados do Órgão" }).click()
  await expect(page).toHaveURL(/\/configuracoes\/orgao\/?#dados-do-orgao$/)
  // A página tem outros botões de salvar (o do timbre): o dos dados é o da seção.
  const dados = page.getByRole("region", { name: "Dados do Órgão" })
  await expect(dados).toBeInViewport()
  await expect(page.getByText(/Processos abertos neste mês/)).toHaveText("Processos abertos neste mês: 4")

  await page.getByRole("textbox", { name: "Número de servidores do órgão" }).fill("1.200")
  await page.getByRole("textbox", { name: "Média de processos de contratação por mês" }).fill("6")
  await dados.getByRole("button", { name: "Salvar", exact: true }).click()

  await expect.poll(() => enviados).toEqual([{ staffCount: 1200, monthlyProcesses: 6 }])
  await expect(page.getByText(/Processos abertos neste mês/)).toHaveText(
    "Processos abertos neste mês: 4 (média declarada: 6)",
  )
  await expect(dados.getByRole("button", { name: "Salvar", exact: true })).toBeDisabled()
})
