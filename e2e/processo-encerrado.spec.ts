import { abrirBloco } from "./blocos"
import AxeBuilder from "@axe-core/playwright"
import { expect, test, type Page } from "@playwright/test"

import { comProcessoEDocumento, comSessao, processo, rota } from "./api"

/**
 * O processo encerrado (§183): a API recusa toda escrita, e a tela só mostra e baixa. Reabrir, com o motivo,
 * devolve a edição.
 */
const API = "**/api/v1"
const RAIZ = `${API}/procurement-processes/*`

const DFD = {
  id: "d1",
  fileName: "DFD 014/2026",
  departmentId: processo.departmentId,
  departmentName: processo.departmentName,
  submittedAt: "2026-08-20T12:00:00Z",
  problem: "Faltam folhas para as provas.",
  items: [{ description: "Papel A4", unit: "RESMA", quantity: 500, specification: null, unitPrice: 30 }],
  file: { fileName: "dfd-2026-014.pdf", mediaType: "application/pdf", byteSize: 2048, sha256: "a".repeat(64) },
}

async function comProcessoEncerrado(page: Page) {
  await comSessao(page)
  await comProcessoEDocumento(page)
  const estado = { encerrado: true, motivos: [] as unknown[], escritas: [] as string[] }
  const atual = () => ({
    ...processo,
    documents: [...processo.documents, "MAPA"],
    status: estado.encerrado ? "CLOSED" : "DRAFT",
    closedAt: estado.encerrado ? "2026-12-18T16:20:00-03:00" : null,
  })
  await page.route(RAIZ, (r) => r.fulfill({ json: atual() }))
  await page.route(`${RAIZ}/trail`, (r) => r.fulfill({ json: [] }))
  await page.route(`${RAIZ}/dfds`, (r) => r.fulfill({ json: [DFD] }))
  await page.route(`${RAIZ}/budget-appropriations`, (r) => r.fulfill({ json: [] }))
  await page.route(`${RAIZ}/dfds/*/file`, (r) =>
    r.fulfill({ contentType: "application/pdf", body: "%PDF-1.4 teste" }),
  )
  await page.route(`${RAIZ}/reopening`, (r) => {
    estado.motivos.push(r.request().postDataJSON())
    estado.encerrado = false
    return r.fulfill({ json: atual() })
  })
  page.on("request", (pedido) => {
    if (pedido.method() !== "GET" && pedido.url().includes("/procurement-processes/")) {
      estado.escritas.push(`${pedido.method()} ${new URL(pedido.url()).pathname}`)
    }
  })
  return estado
}

const semProblemaGrave = async (page: Page) => {
  const { violations } = await new AxeBuilder({ page }).include("main").analyze()
  expect(violations.filter(({ impact }) => impact === "serious" || impact === "critical")).toEqual([])
}

test("a capa e o editor ficam em leitura, e nenhuma escrita sai da tela", async ({ page }) => {
  const estado = await comProcessoEncerrado(page)
  await page.goto(rota(`/processos/detalhe?id=${processo.id}`))
  const tela = page.getByRole("main")

  await expect(tela.getByText("Processo encerrado.", { exact: true })).toBeVisible()
  await abrirBloco(page, "Demanda Consolidada")
  await expect(tela.getByText("DFD 014/2026").first()).toBeVisible()
  await expect(tela.getByText("Papel A4").filter({ visible: true }).first()).toBeVisible()
  for (const acao of [
    /^Editar/, /^Adicionar/, /^Anexar/, /^Substituir/, /^Remover/, /^Retirar/, /^Registrar/, /^Declarar/, /^Elaborar/,
    /^Continuar/, /^Revisar/, /^Encerrar/, /^Tornar/, /^Informar/, /^Avaliar/,
  ]) {
    await expect(tela.getByRole("button", { name: acao })).toHaveCount(0)
  }
  await expect(tela.getByRole("textbox")).toHaveCount(0)
  await semProblemaGrave(page)

  // Baixar segue.
  const baixado = page.waitForEvent("download")
  await tela.getByRole("button", { name: /^Baixar/ }).first().click()
  await baixado

  await tela.getByRole("button", { name: "Ver Seções" }).first().click()
  await expect(page).toHaveURL(/\/processos\/documento/)
  await expect(tela.getByText(/O processo está encerrado/)).toBeVisible()
  await expect(tela.getByText("Seção sem texto.")).toBeVisible()
  await expect(tela.getByRole("textbox")).toHaveCount(0)
  await expect(tela.getByRole("button", { name: /Gerar com IA|Preencher com|Salvar|Dispensar/ })).toHaveCount(0)
  await semProblemaGrave(page)

  await tela.getByRole("button", { name: "Próxima Seção →" }).click()
  await expect(tela.getByRole("heading", { name: "Seção 2 do ETP", level: 2 })).toBeVisible()
  await expect(tela.getByText("Não encontrado no plano.")).toBeVisible()
  await tela.getByRole("button", { name: "Próxima Seção →" }).click()
  await expect(tela.getByRole("heading", { name: "Revisão e Geração" })).toBeVisible()
  await expect(tela.getByRole("button", { name: /Gerar/ })).toHaveCount(0)
  expect(estado.escritas).toEqual([])

  // O aviso do editor leva ao cartão que reabre.
  await tela.getByRole("link", { name: "Abrir o Processo" }).click()
  await expect(page).toHaveURL(/#reabrir-processo$/)
  await expect(tela.getByRole("button", { name: "Reabrir Processo" })).toBeInViewport()
})

test("reabrir, com o motivo, devolve a edição", async ({ page }) => {
  const estado = await comProcessoEncerrado(page)
  await page.goto(rota(`/processos/detalhe?id=${processo.id}`))
  await expect(page.getByRole("link", { name: "Reabrir Processo" })).toHaveAttribute("href", "#reabrir-processo")
  await page.getByRole("button", { name: "Reabrir Processo" }).click()

  const janela = page.getByRole("dialog", { name: "Reabrir Processo" })
  await expect(janela.getByRole("button", { name: "Confirmar Reabertura" })).toBeDisabled()
  await janela.getByRole("textbox", { name: "Motivo da Reabertura" }).fill("Corrigir a pesquisa de preços.")
  await janela.getByRole("button", { name: "Confirmar Reabertura" }).click()

  await expect(page.getByText("Processo reaberto.")).toBeVisible()
  await expect(page.getByText("Processo encerrado.", { exact: true })).toHaveCount(0)
  await expect(page.getByRole("button", { name: "Editar Dados" })).toBeVisible()
  await abrirBloco(page, "Demanda Consolidada")
  await expect(page.getByRole("button", { name: "Registrar DFD" })).toBeVisible()
  expect(estado.motivos).toEqual([{ reason: "Corrigir a pesquisa de preços." }])
})
