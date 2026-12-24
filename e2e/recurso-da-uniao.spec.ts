import { expect, test } from "@playwright/test"

import { CONFERENCIA_NEUTRA, comDocumentoDe, comProcessoEDocumento, comSessao, processo, rota } from "./api"

/**
 * O recurso da União por transferência voluntária (IN 65/2021, art. 1º, § 2º): a resposta "Sim" faz valer a IN 65
 * na pesquisa do processo, mesmo no órgão que escolheu outra norma (§172).
 */
test("respondido que sim, a norma do órgão dá lugar à IN 65, e a resposta se desfaz", async ({ page }) => {
  await comSessao(page)
  await comProcessoEDocumento(page)
  await comDocumentoDe(page, "COTACAO", "5", "Metodologia e Preço de Referência")
  const respostas: unknown[] = []
  let resposta: boolean | null = null
  const conferencia = () => ({
    ...CONFERENCIA_NEUTRA,
    unionVoluntaryTransfer: resposta,
    norm: resposta
      ? { ...CONFERENCIA_NEUTRA.norm, reason: "UNION_TRANSFER" }
      : {
          label: "Só a Lei nº 14.133/2021",
          reason: "CONFIGURED",
          regulationCitation: null,
          parameters: { ...CONFERENCIA_NEUTRA.norm.parameters, kind: "LAW_ONLY", minimumPrices: 1 },
        },
  })
  const RAIZ = "**/api/v1/procurement-processes/*/price-research"
  await page.route(`${RAIZ}/compliance`, (r) => r.fulfill({ json: conferencia() }))
  await page.route(`${RAIZ}/union-transfer`, (r) => {
    const corpo = r.request().postDataJSON() as { unionVoluntaryTransfer: boolean | null }
    respostas.push(corpo)
    resposta = corpo.unionVoluntaryTransfer
    return r.fulfill({ json: conferencia() })
  })

  await page.goto(rota(`/processos/documento?id=${processo.id}&tipo=cotacao`))
  await page.getByRole("button", { name: /Metodologia e Preço de Referência/ }).first().click()
  const tela = page.getByRole("main")
  await expect(tela.getByText("Só a Lei nº 14.133/2021")).toBeVisible()
  await expect(tela.getByText("Sem resposta, vale a norma do órgão.")).toBeVisible()

  await tela.getByRole("button", { name: "Sim", exact: true }).click()
  await expect(tela.getByText("Respondido: sim.")).toBeVisible()
  await expect(tela.getByText("IN SEGES/ME nº 65/2021", { exact: true })).toBeVisible()
  await expect(tela.getByText(/mínimo de 3 preços por item/)).toBeVisible()

  // Marcar de novo a mesma resposta volta a "não respondido".
  await tela.getByRole("button", { name: "Sim", exact: true }).click()
  await expect(tela.getByText("Sem resposta, vale a norma do órgão.")).toBeVisible()
  expect(respostas).toEqual([{ unionVoluntaryTransfer: true }, { unionVoluntaryTransfer: null }])
})
