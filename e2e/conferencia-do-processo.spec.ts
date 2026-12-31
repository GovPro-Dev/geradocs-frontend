import AxeBuilder from "@axe-core/playwright"
import { expect, test, type Page } from "@playwright/test"

import { comProcessoEDocumento, comSessao, processo, rota } from "./api"

/** Onde os documentos não dizem a mesma coisa (§179): a capa mostra, leva à seção e guarda a justificativa. */
const CHAVE = "c".repeat(64)

const divergencia = {
  key: CHAVE,
  subject: "TERM",
  subjectLabel: "vigência do contrato",
  statements: [
    { documentType: "ETP", sectionCode: "1", sectionTitle: "Descrição da Necessidade", value: "12 meses", sentence: "A vigência do contrato é de 12 meses." },
    { documentType: "CONTRATO", sectionCode: "2", sectionTitle: "Vigência e Prorrogação", value: "24 meses", sentence: "A vigência é de 24 meses." },
  ],
}

async function comDivergencia(page: Page) {
  await comSessao(page)
  await comProcessoEDocumento(page)
  const estado = { atual: { ...divergencia } as Record<string, unknown>, gravadas: [] as unknown[] }
  await page.route("**/api/v1/procurement-processes/*/check", (r) => r.fulfill({ json: [estado.atual] }))
  await page.route(`**/api/v1/procurement-processes/*/check/${CHAVE}/justification`, (r) => {
    const { reason } = r.request().postDataJSON() as { reason: string }
    estado.gravadas.push(reason)
    estado.atual = { ...divergencia, justification: { reason, at: "2026-12-23T16:00:00Z", by: "Servidora de Compras" } }
    return r.fulfill({ json: [estado.atual] })
  })
  return estado
}

test("a capa mostra a divergência, leva à seção e guarda a justificativa", async ({ page }) => {
  const estado = await comDivergencia(page)
  await page.goto(rota(`/processos/detalhe?id=${processo.id}`))
  const conferencia = page.getByRole("region", { name: "Conferência do Processo" })
  await expect(conferencia).toContainText("ETP: 12 meses · Contrato: 24 meses")

  await conferencia.getByRole("button", { name: "Ver e Resolver" }).click()
  await expect(conferencia).toContainText("“A vigência é de 24 meses.”")
  await expect(conferencia.getByRole("link", { name: "Abrir Vigência e Prorrogação (Contrato)" })).toHaveAttribute("href", /tipo=contrato&secao=2/)
  // O menu escuro tem exceção própria (acessibilidade.spec): aqui vale o conteúdo da página.
  const { violations } = await new AxeBuilder({ page }).include("main").analyze()
  expect(violations.filter(({ impact }) => impact === "serious" || impact === "critical")).toEqual([])

  await conferencia.getByRole("button", { name: /cita uma alternativa/ }).click()
  await conferencia.getByRole("button", { name: "Salvar Justificativa" }).click()
  await expect(conferencia).toContainText("diferença justificada")
  expect(estado.gravadas).toEqual(["O documento cita uma alternativa que não foi a escolhida."])
})

test("o atalho da capa abre o editor na seção", async ({ page }) => {
  await comDivergencia(page)
  await page.goto(rota(`/processos/detalhe?id=${processo.id}`))
  await page.getByRole("button", { name: "Ver e Resolver" }).click()
  await page.getByRole("link", { name: "Abrir Descrição da Necessidade (ETP)" }).click()
  await expect(page.getByRole("textbox", { name: "Descrição da Necessidade" })).toBeVisible()
})
