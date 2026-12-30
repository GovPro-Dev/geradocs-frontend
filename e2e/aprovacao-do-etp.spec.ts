import { expect, test, type Page } from "@playwright/test"

import { comProcessoEDocumento, comSessao, processo, rota } from "./api"

/**
 * A aprovação das seções do ETP e a minuta (decisão 200; ADR-191 do back-end).
 *
 * O servidor da API de mentira reprova o texto com colchete, como o de verdade: o texto é salvo, a seção volta com o
 * motivo e a tela não avança sozinha.
 */
const API = "**/api/v1"

async function comEtpQueConfere(page: Page) {
  const secoes = new Map([
    ["3", { content: "", approved: false }],
    ["9", { content: "", approved: false }],
  ])
  const pedidos: Record<string, unknown>[] = []
  const verificacaoDa = (secao: { content: string; approved: boolean }) => {
    const campo = /\[[^\]]+\]/.exec(secao.content)?.[0]
    if (secao.content === "") return { state: "NOT_STARTED", issues: [], reopenedBy: [] }
    if (campo) {
      return {
        state: "PENDING_ORGANIZATION_DATA",
        issues: [{ kind: "UNFILLED_FIELD", passage: campo, message: "Preencha o campo." }],
        reopenedBy: [],
      }
    }
    return { state: secao.approved ? "VALIDATED" : "DRAFT", issues: [], reopenedBy: [] }
  }
  const documento = () => {
    const completo = [...secoes.values()].every((secao) => verificacaoDa(secao).state === "VALIDATED")
    return {
      id: "5c4d3e2f-1111-4222-8333-444455556666",
      processId: processo.id,
      documentType: "ETP",
      currentVersion: 0,
      finalized: false,
      progress: 0,
      canGenerate: completo,
      sections: [...secoes.entries()].map(([code, secao], i) => ({
        sectionCode: code,
        position: i + 1,
        title: `Seção ${code} do ETP`,
        legalBasis: `Art. 18, § 1º, ${code}, Lei 14.133/21`,
        hint: "Demonstre o que a seção pede.",
        required: true,
        content: secao.content,
        resolved: secao.content !== "",
        verification: verificacaoDa(secao),
      })),
      pendingRequiredSections: [],
      silentGaps: [],
      body: [],
      verification: { complete: completo, conclusion: "NOT_DEMONSTRATED", pending: [] },
    }
  }
  await page.route(`${API}/procurement-processes/*/documents/*`, (r) => r.fulfill({ json: documento() }))
  await page.route(`${API}/procurement-processes/*/documents/*/sections/*`, async (r) => {
    const corpo = r.request().postDataJSON() as { content?: string; approve?: boolean }
    pedidos.push(corpo)
    secoes.set(new URL(r.request().url()).pathname.split("/").pop() ?? "3", {
      content: corpo.content ?? "",
      approved: corpo.approve === true,
    })
    await r.fulfill({ json: documento() })
  })
  await page.route(`${API}/procurement-processes/*/documents/ETP/generations/draft-file*`, (r) =>
    r.fulfill({
      body: "%PDF-1.7",
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": 'attachment; filename="PROC-2026-000001-ETP-minuta.pdf"',
        "Access-Control-Expose-Headers": "Content-Disposition",
      },
    }),
  )
  return pedidos
}

test("com pendência o texto é salvo e a tela fica na seção; corrigido, aprova e avança", async ({ page }) => {
  await comSessao(page)
  await comProcessoEDocumento(page)
  const pedidos = await comEtpQueConfere(page)
  await page.goto(rota(`/processos/documento?id=${processo.id}&tipo=etp`))

  const titulo = page.getByRole("heading", { level: 2, name: /Seção \d do ETP/ })
  await expect(titulo).toHaveText("Seção 3 do ETP")
  // Em branco não há o que aprovar.
  await expect(page.getByRole("button", { name: "Avançar →" })).toBeVisible()

  const campo = page.getByPlaceholder("Preencha o conteúdo desta seção...")
  await campo.fill("Atender a [secretaria] do município.")
  await page.getByRole("button", { name: "Aprovar e Avançar →" }).click()
  const estado = page.getByRole("region", { name: "Estado da seção" })
  await expect(estado).toContainText("Aguarda dado do órgão")
  await expect(estado).toContainText("[secretaria]")
  await expect(titulo).toHaveText("Seção 3 do ETP")
  await expect(page.getByRole("button", { name: "Avançar sem Aprovar" })).toBeVisible()

  await campo.fill("Atender a Secretaria de Saúde do município.")
  await page.getByRole("button", { name: "Aprovar e Avançar →" }).click()
  await expect(titulo).toHaveText("Seção 9 do ETP")
  expect(pedidos.map((pedido) => pedido.approve)).toEqual([true, true])
  await expect(page.getByText("1 de 2 validadas, 1 não iniciada")).toBeVisible()
})

test("na etapa final, o ETP com pendência não é gerado e a minuta é baixada", async ({ page }) => {
  await comSessao(page)
  await comProcessoEDocumento(page)
  await comEtpQueConfere(page)
  await page.goto(rota(`/processos/documento?id=${processo.id}&tipo=etp`))
  await page.getByPlaceholder("Preencha o conteúdo desta seção...").fill("Atender a Secretaria de Saúde.")
  await page.getByRole("button", { name: "Aprovar e Avançar →" }).click()
  await page.getByRole("button", { name: /Revisão e Geração/ }).click()

  const pendencias = page.getByRole("region", { name: "Pendências do ETP" })
  await expect(pendencias).toContainText("Seção 9 do ETP")
  await expect(pendencias).not.toContainText("Seção 3 do ETP")
  await expect(page.getByRole("button", { name: /Finalizar e Gerar/ })).toBeDisabled()
  const [arquivo] = await Promise.all([
    page.waitForEvent("download"),
    pendencias.getByRole("button", { name: "Baixar Minuta em PDF" }).click(),
  ])
  expect(arquivo.suggestedFilename()).toMatch(/minuta\.pdf$/)

  await pendencias.getByRole("button", { name: "Seção 9 do ETP" }).click()
  await expect(page.getByRole("heading", { level: 2, name: "Seção 9 do ETP" })).toBeVisible()
})
