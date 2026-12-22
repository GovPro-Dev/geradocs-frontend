import { expect, type Page, test } from "@playwright/test"

import { comProcessoEDocumento, comSessao, processo, rota } from "./api"

/**
 * O despacho de resposta na juntada e os apontamentos abertos na lista
 * (ADR-120 do back-end): o despacho confirmado abre a juntada, antes dos
 * documentos, e o painel e a lista de processos contam o que segue aberto.
 */
const API = "**/api/v1"

/** O processo como a listagem o devolve, com a contagem. */
async function comListagem(page: Page, extra: Record<string, unknown>) {
  await page.route(`${API}/procurement-processes**`, (r) => {
    if (new URL(r.request().url()).pathname.endsWith("/procurement-processes")) {
      return r.fulfill({
        json: { content: [{ ...processo, ...extra }], totalElements: 1, number: 0, totalPages: 1 },
      })
    }
    return r.fallback()
  })
}

test.describe("apontamentos abertos na lista", () => {
  test("o painel e a lista mostram a contagem, em destaque quando algum condiciona", async ({ page }) => {
    await comSessao(page)
    await comListagem(page, { openFindings: 3, openConditioningFindings: 1 })

    await page.goto(rota("/painel"))
    const recentes = page.getByRole("table")
    await expect(recentes.getByText("Aquisição de material de expediente")).toBeVisible()
    // No painel, o aviso é texto sem selo, em violeta quando algum condiciona
    // (§162). Está na coluna Status e na célula do processo; o CSS mostra um.
    const aviso = recentes.getByText("3 apontamentos abertos, 1 condiciona").filter({ visible: true })
    await expect(aviso).toBeVisible()
    await expect(aviso).toHaveClass(/text-tint-violet-fg/)

    await page.goto(rota("/processos"))
    await expect(page.getByRole("table").getByText("3 apontamentos abertos · 1 condiciona")).toBeVisible()
  })

  test("sem apontamento aberto, nada aparece", async ({ page }) => {
    await comSessao(page)
    await comListagem(page, { openFindings: 0, openConditioningFindings: 0 })

    await page.goto(rota("/processos"))
    await expect(page.getByRole("table").getByText("Aquisição de material de expediente")).toBeVisible()
    await expect(page.getByText(/apontamentos? abert/)).toHaveCount(0)
  })
})

test.describe("despacho na juntada", () => {
  test("o despacho confirmado abre a juntada e vai na consulta antes dos documentos", async ({ page }) => {
    await comSessao(page)
    await comProcessoEDocumento(page)
    await page.route(`${API}/generated-documents`, (r) =>
      r.fulfill({
        json: ["ETP", "TR"].map((documentType) => ({
          processId: processo.id,
          processNumber: processo.processNumber,
          processObject: processo.objectDescription,
          documentType,
          documentVersion: 1,
          generatedAt: "2026-12-13T01:30:00Z",
          files: [
            {
              id: `${documentType}-PDF`,
              format: "PDF",
              fileName: `${documentType}.pdf`,
              byteSize: 10,
              sha256: "a".repeat(64),
              documentVersion: 1,
              templateVersion: 1,
              generatedAt: "2026-12-13T01:30:00Z",
            },
          ],
        })),
      }),
    )
    await page.route(`${API}/procurement-processes/*/bundle/responses`, (r) =>
      r.fulfill({
        json: [
          {
            manifestationId: "m-1",
            manifestationLabel: "Parecer jurídico nº 9/2026 · Procuradoria Municipal",
            version: 2,
            confirmedAt: "2026-12-16T10:00:00Z",
            findingsTotal: 2,
            findingsOpen: 0,
          },
        ],
      }),
    )
    let consulta = new URLSearchParams()
    await page.route((url) => url.pathname.endsWith("/bundle"), (r) => {
      consulta = new URL(r.request().url()).searchParams
      return r.fulfill({
        body: "%PDF-1.7",
        headers: {
          "Content-Type": "application/pdf",
          "Access-Control-Expose-Headers": "Content-Disposition",
          "Content-Disposition": 'attachment; filename="PROC-2026-000007-JUNTADA-DESPACHO-v2-ETP-v1-TR-v1.pdf"',
        },
      })
    })

    await page.goto(rota(`/processos/detalhe?id=${processo.id}`))
    await page.getByRole("button", { name: "Exportar Juntada" }).click()

    const despachos = page.getByRole("list", { name: "Despachos de resposta da juntada, na ordem" })
    await expect(despachos.getByRole("listitem")).toHaveText([
      /1\.Despacho de Respostav2Parecer jurídico nº 9\/2026 · Procuradoria Municipal/,
    ])
    await expect(page.getByRole("list", { name: "Documentos da juntada, na ordem" }).getByRole("listitem").first())
      .toContainText("2.Estudo Técnico Preliminar")

    const download = page.waitForEvent("download")
    await page.getByRole("button", { name: "Baixar Juntada em PDF (2 documentos e 1 despacho)" }).click()
    expect((await download).suggestedFilename()).toBe("PROC-2026-000007-JUNTADA-DESPACHO-v2-ETP-v1-TR-v1.pdf")
    expect(consulta.getAll("responses")).toEqual(["m-1"])
    expect(consulta.getAll("documents")).toEqual(["ETP", "TR"])

    // Sem documento marcado, o despacho sozinho não baixa.
    await page.getByRole("button", { name: "Incluir Estudo Técnico Preliminar na juntada" }).click()
    await page.getByRole("button", { name: "Incluir Termo de Referência na juntada" }).click()
    await expect(page.getByText("O despacho acompanha os documentos: escolha ao menos um documento gerado.")).toBeVisible()
    await expect(page.getByRole("button", { name: /Baixar Juntada em PDF \(0 documentos e 1 despacho\)/ })).toBeDisabled()
  })
})
