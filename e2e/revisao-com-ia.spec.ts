import { expect, test } from "@playwright/test"

import { comProcessoEDocumento, comSessao, processo, rota, salvarSemAvancar } from "./api"

/**
 * A revisão do ETP inteiro na etapa final (decisão 205; ADR-196 do back-end): uma chamada, com os apontamentos na tela
 * e o texto intacto. A revisão por seção, dos outros documentos, está em revisao-com-ia.test.tsx.
 */
const API = "**/api/v1"

test("a revisão aponta a contradição, e o servidor a afasta com o motivo", async ({ page }) => {
  await comSessao(page)
  await comProcessoEDocumento(page)
  await page.route(`${API}/ai/status`, (r) => r.fulfill({ json: { available: true } }))
  await page.route(`${API}/organizations/*/ai-budget`, (r) =>
    r.fulfill({ json: { defined: true, available: true, limitAmount: 100, spentAmount: 1, remainingAmount: 99 } }),
  )
  const ponto = {
    id: "0b1c2d3e-1111-4222-8333-444455556666", sectionCode: "1", quote: "descrita pela secretaria",
    problem: "A necessidade não diz qual serviço é afetado.", reason: "Sem isso, a escolha fica sem base.",
    severity: "CRITICAL", correction: "Diga que atividade deixa de ser feita.", affectedSections: [], status: "OPEN",
    dismissal: null as string | null,
  }
  const metodos: string[] = []
  let revisao: object = { reviewedAt: null, points: [], sections: [] }
  await page.route(`${API}/procurement-processes/*/etp-review**`, (r) => {
    if (r.request().method() === "POST") {
      metodos.push("POST")
      revisao = { reviewedAt: "2026-12-30T15:00:00Z", points: [ponto], sections: [] }
    }
    return r.fulfill({ json: revisao })
  })
  await page.route(`${API}/procurement-processes/*/etp-review/points/*/dismissal`, (r) => {
    metodos.push("PUT")
    const { justification } = r.request().postDataJSON() as { justification: string }
    revisao = {
      reviewedAt: "2026-12-30T15:00:00Z", sections: [],
      points: [{ ...ponto, status: "DISMISSED", dismissal: justification }],
    }
    return r.fulfill({ json: revisao })
  })

  await page.goto(rota(`/processos/documento?id=${encodeURIComponent(processo.id)}&tipo=etp`))
  await page.getByLabel("Descrição da Necessidade").fill("Necessidade descrita pela secretaria.")
  await salvarSemAvancar(page)
  await page.getByRole("button", { name: /Revisão e Geração/ }).click()
  await page.getByRole("button", { name: "Revisar o ETP" }).click()

  await expect(page.getByText("A necessidade não diz qual serviço é afetado.")).toBeVisible()
  await page.getByRole("button", { name: "Não Se Aplica" }).click()
  await page.getByLabel("Por que não se aplica").fill("O serviço está no DFD anexo.")
  await page.getByRole("button", { name: "Afastar Apontamento" }).click()
  await expect(page.getByText("Motivo do afastamento: O serviço está no DFD anexo.")).toBeVisible()
  expect(metodos).toEqual(["POST", "PUT"])
})
