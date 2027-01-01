import { expect, test } from "@playwright/test"

import { abrirBloco } from "./blocos"
import { comProcessoEDocumento, comSessao, processo, rota } from "./api"

/**
 * A conferência do valor contra o limite da dispensa (Art. 75, I e II).
 *
 * <p>Ela informa e **não impede**: contratação direta fora das hipóteses legais
 * é nulidade do ato, mas quem escolhe o fundamento é quem responde pelo
 * processo. O que a jornada cobra é que o alerta apareça onde a decisão é
 * tomada, e que nada trave por causa dele.
 */
const API = "**/api/v1"

const conferencia = (sobrescrever: Record<string, unknown> = {}) => ({
  dispensation: true,
  applicable: true,
  ground: "VALUE_GENERAL",
  legalBasis: "Art. 75, II, Lei 14.133/21",
  limitAmount: 65492.11,
  limitSource: "Decreto nº 12.807/2025",
  estimatedValue: 485000,
  yearTotal: 485000,
  yearTotalExceeds: true,
  doubledLimit: false,
  fiscalYear: 2026,
  exceeds: true,
  pendingGround: false,
  pendingLimit: false,
  ...sobrescrever,
})

async function comConferencia(
  page: import("@playwright/test").Page,
  corpo: Record<string, unknown>,
) {
  await page.route(`${API}/procurement-processes/*/dispensation-check`, (rota) =>
    rota.fulfill({ json: corpo }),
  )
}

test.describe("dispensa em razão do valor", () => {
  test("acima do limite, o processo avisa sem travar nada", async ({ page }) => {
    await comSessao(page)
    await comProcessoEDocumento(page)
    await comConferencia(page, conferencia())

    await page.goto(rota(`/processos/detalhe?id=${processo.id}`))

    await expect(page.getByText(/ultrapassa o limite/)).toBeVisible()
    await expect(page.getByText(/Decreto nº 12.807\/2025/)).toBeVisible()
    // Informa e não impede: os documentos continuam acessíveis.
    await expect(page.getByRole("heading", { name: "Documentos do Processo" })).toBeVisible()
  })

  test("dentro do limite, confirma sem alarde", async ({ page }) => {
    await comSessao(page)
    await comProcessoEDocumento(page)
    await comConferencia(
      page,
      conferencia({
        estimatedValue: 12500,
        exceeds: false,
        yearTotal: 12500,
        yearTotalExceeds: false,
      }),
    )

    await page.goto(rota(`/processos/detalhe?id=${processo.id}`))

    await abrirBloco(page, "Dados da Contratação")
    await expect(page.getByText("Valor dentro do limite da dispensa")).toBeVisible()
  })

  test("fora da dispensa, a tela não diz nada sobre limite", async ({ page }) => {
    await comSessao(page)
    await comProcessoEDocumento(page)
    await comConferencia(
      page,
      conferencia({
        dispensation: false,
        applicable: false,
        ground: null,
        exceeds: false,
        yearTotalExceeds: false,
      }),
    )

    await page.goto(rota(`/processos/detalhe?id=${processo.id}`))

    await expect(page.getByRole("heading", { name: "Documentos do Processo" })).toBeVisible()
    await expect(page.getByText(/limite da dispensa/)).toHaveCount(0)
  })

  test("sem inciso declarado, o processo oferece declará-lo", async ({ page }) => {
    await comSessao(page)
    await comProcessoEDocumento(page)
    await comConferencia(
      page,
      conferencia({
        applicable: false,
        ground: null,
        pendingGround: true,
        exceeds: false,
        yearTotalExceeds: false,
      }),
    )

    await page.goto(rota(`/processos/detalhe?id=${processo.id}`))

    // Declara-se em "Editar Dados", com o resto da capa.
    await expect(page.getByText(/Declare o inciso do Art. 75/)).toBeVisible()
    await expect(page.getByRole("button", { name: "Declarar" })).toHaveCount(0)
  })

  test("o fracionamento aparece mesmo com o processo dentro do limite", async ({ page }) => {
    await comSessao(page)
    await comProcessoEDocumento(page)
    await comConferencia(
      page,
      conferencia({
        estimatedValue: 20000,
        exceeds: false,
        yearTotal: 200000,
        yearTotalExceeds: true,
      }),
    )

    await page.goto(rota(`/processos/detalhe?id=${processo.id}`))

    // É o que ninguém vê olhando um processo por vez.
    await expect(page.getByText(/já dispensou/)).toBeVisible()
    await expect(page.getByText(/Art. 75, § 1º/)).toBeVisible()
  })
})
