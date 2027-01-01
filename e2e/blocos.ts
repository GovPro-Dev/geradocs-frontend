import { expect, type Page } from "@playwright/test"

type Bloco = "Dados da Contratação" | "Demanda Consolidada" | "Outras Peças dos Autos"

/** Abre um bloco recolhido da capa do processo (§215). O que tem pendência já se abre sozinho: aí não há o que fazer. */
export async function abrirBloco(page: Page, nome: Bloco) {
  const botao = page.getByRole("button", { name: nome, exact: true })
  await expect(async () => {
    if ((await botao.getAttribute("aria-expanded", { timeout: 2000 })) === "false") await botao.click()
    await expect(botao).toHaveAttribute("aria-expanded", "true", { timeout: 500 })
  }).toPass()
}
