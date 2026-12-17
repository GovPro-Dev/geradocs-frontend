import { expect, test } from "@playwright/test"

import { comProcessoEDocumento, comSessao, processo, rota } from "./api"

/**
 * O número do processo no sistema do órgão (ADR-096 do back-end): aparece ao
 * lado do PROC no topo da capa, edita-se em "Editar Dados", vai ao servidor só
 * quando muda e, em branco, é apagado.
 */
const API = "**/api/v1"

test("o número no órgão aparece no topo, edita-se na capa e em branco é apagado", async ({ page }) => {
  await comSessao(page)
  await comProcessoEDocumento(page)
  const patches: Record<string, unknown>[] = []
  let atual: Record<string, unknown> = { ...processo }
  await page.route(`${API}/procurement-processes/*`, async (r) => {
    if (r.request().method() === "PATCH") {
      const corpo = r.request().postDataJSON() as Record<string, unknown>
      patches.push(corpo)
      const numero = corpo.externalProtocolNumber
      atual = {
        ...atual,
        ...(numero === undefined ? {} : { externalProtocolNumber: numero === "" ? null : numero }),
        version: Number(atual.version) + 1,
      }
    }
    await r.fulfill({ json: atual })
  })

  await page.goto(rota(`/processos/detalhe?id=${processo.id}`))
  await expect(page.getByText(processo.processNumber)).toBeVisible()
  // Sem o número, o topo mostra só o PROC, como antes.
  await expect(page.getByText(/Processo no órgão nº/)).toHaveCount(0)

  await page.getByRole("button", { name: "Editar Dados" }).click()
  const campo = page.getByRole("textbox", { name: "Número do processo no órgão" })
  await expect(campo).toHaveValue("")
  await campo.fill("9".repeat(61))
  await expect(page.locator("p:not(.sr-only)", { hasText: "O número do processo no órgão tem até 60 caracteres." })).toBeVisible()
  await expect(page.getByRole("button", { name: /^Salvar/ })).toBeDisabled()
  await campo.fill("  004321/2025 ")
  await page.getByRole("button", { name: /^Salvar/ }).click()

  await expect.poll(() => patches.length).toBe(1)
  expect(patches[0]?.externalProtocolNumber).toBe("004321/2025")
  await expect(page.getByText(/Processo no órgão nº/)).toContainText("004321/2025")
  await expect(page.getByText(processo.processNumber)).toBeVisible()

  // Salvar outro campo não reenvia o número: o servidor mantém o atual.
  await page.getByRole("button", { name: "Editar Dados" }).click()
  await expect(page.getByRole("textbox", { name: "Número do processo no órgão" })).toHaveValue("004321/2025")
  await page.getByRole("radiogroup", { name: "Natureza do Objeto" }).getByRole("radio", { name: "Bens" }).click()
  await page.getByRole("button", { name: /^Salvar/ }).click()
  await expect.poll(() => patches.length).toBe(2)
  expect(patches[1]).not.toHaveProperty("externalProtocolNumber")
  await expect(page.getByText(/Processo no órgão nº/)).toContainText("004321/2025")

  // Em branco apaga.
  await page.getByRole("button", { name: "Editar Dados" }).click()
  await page.getByRole("textbox", { name: "Número do processo no órgão" }).fill("   ")
  await page.getByRole("button", { name: /^Salvar/ }).click()
  await expect.poll(() => patches.length).toBe(3)
  expect(patches[2]?.externalProtocolNumber).toBe("")
  await expect(page.getByText(/Processo no órgão nº/)).toHaveCount(0)
})
