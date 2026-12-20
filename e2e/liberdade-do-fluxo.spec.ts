import { expect, test } from "@playwright/test"

import { comProcessoEDocumento, comSessao, processo, rota } from "./api"

/**
 * A liberdade de decisão ao longo do fluxo.
 *
 * <p>Três travas que a auditoria do fluxo encontrou (§80): documento dependente
 * sem botão nenhum, documento que entrava no processo e não saía, e o rascunho
 * divergindo da versão gerada em silêncio. A plataforma orienta; quem decide é
 * quem responde pelo processo.
 */
const API = "**/api/v1"

test.describe("liberdade no fluxo do processo", () => {
  test("enquanto as seções carregam, o cartão não diz 0% nem Elaborar", async ({ page }) => {
    // Homologação, 24/11/2026: no Render frio, documentos já completos ficavam até 15 s como "0% · Elaborar".
    await comSessao(page)
    await comProcessoEDocumento(page)
    let liberar: () => void = () => {}
    const segura = new Promise<void>((resolve) => (liberar = resolve))
    await page.route(`${API}/procurement-processes/*/documents/TR`, async (rotaDaApi) => {
      if (rotaDaApi.request().method() === "GET") await segura
      await rotaDaApi.fallback()
    })

    await page.goto(rota(`/processos/detalhe?id=${processo.id}`))

    await expect(page.getByRole("button", { name: "Abrir TR" })).toBeVisible()
    await expect(page.getByRole("status").filter({ hasText: "Carregando..." }).first()).toBeVisible()
    await expect(page.getByRole("button", { name: /Elaborar TR|Continuar TR/ })).toHaveCount(0)
    liberar()
    await expect(page.getByRole("button", { name: /Elaborar TR|Continuar TR|Revisar e Gerar/ }).first()).toBeVisible()
  })

  test("documento que depende de outro pode ser aberto e elaborado", async ({ page }) => {
    await comSessao(page)
    await comProcessoEDocumento(page)

    await page.goto(rota(`/processos/detalhe?id=${processo.id}`))

    // O TR se fundamenta no ETP e nada impede redigi-lo antes: a ordem é do
    // fluxo, não da lei. A dependência continua dita, e deixou de ser trava.
    await expect(page.getByText(/Fundamenta-se em Estudo Técnico Preliminar/)).toBeVisible()
    await expect(
      page.getByRole("button", { name: /Elaborar TR|Continuar TR/ }),
    ).toBeVisible()
  })

  test("documento opcional sai do processo; o obrigatório da modalidade, não", async ({ page }) => {
    await comSessao(page)
    await comProcessoEDocumento(page)
    const comMapa = { ...processo, documents: [...processo.documents, "MAPA"] }
    let enviado: Record<string, unknown> | null = null
    await page.route(`${API}/procurement-processes/*`, async (rota) => {
      if (rota.request().method() === "PATCH") {
        enviado = rota.request().postDataJSON() as Record<string, unknown>
        await rota.fulfill({ json: processo })
        return
      }
      await rota.fulfill({ json: comMapa })
    })

    await page.goto(rota(`/processos/detalhe?id=${processo.id}`))

    // Só o Mapa de Riscos oferece a retirada: o ETP e o TR são exigidos pela
    // modalidade, e o encerramento os cobraria logo depois (ADR-047).
    await expect(page.getByRole("button", { name: "Retirar do processo" })).toHaveCount(1)
    await page.getByRole("button", { name: "Retirar do processo" }).click()

    await expect.poll(() => enviado?.documents).toEqual(["ETP", "TR"])
  })

  test("alteração depois da versão gerada aparece no editor", async ({ page }) => {
    await comSessao(page)
    await comProcessoEDocumento(page)
    await page.route(`${API}/procurement-processes/*/documents/*`, (rota) =>
      rota.fulfill({
        json: {
          id: "5c4d3e2f-1111-4222-8333-444455556666",
          processId: processo.id,
          documentType: "ETP",
          currentVersion: 1,
          finalized: true,
          changedSinceVersion: true,
          progress: 100,
          canGenerate: true,
          sections: [
            {
              sectionCode: "1",
              position: 1,
              title: "Seção 1 do ETP",
              legalBasis: "Art. 18, § 1º, I, Lei 14.133/21",
              hint: "Demonstre o que a seção pede.",
              required: true,
              content: "Texto trocado depois de concluir.",
              dispensationJustification: null,
              resolved: true,
            },
          ],
          pendingRequiredSections: [],
          silentGaps: [],
          body: [],
        },
      }),
    )

    await page.goto(rota(`/processos/documento?id=${processo.id}&tipo=etp`))

    // O arquivo anexado ao processo diz uma coisa e a tela mostra outra: o que
    // não pode é ninguém avisar.
    await expect(page.getByText(/Alterado desde a última geração/)).toBeVisible()
  })

  test("o atalho de gerar leva à prévia, e não gera na hora", async ({ page }) => {
    await comSessao(page)
    await comProcessoEDocumento(page)
    let gerou = false
    await page.route(`${API}/procurement-processes/*/documents/*/generations`, async (rota) => {
      gerou = true
      await rota.fulfill({ json: { files: [] } })
    })
    // Todas as indispensáveis resolvidas: é quando o atalho aparecia.
    await page.route(`${API}/procurement-processes/*/documents/*`, (rota) =>
      rota.fulfill({
        json: {
          id: "5c4d3e2f-1111-4222-8333-444455556666",
          processId: processo.id,
          documentType: "ETP",
          currentVersion: 0,
          finalized: false,
          changedSinceVersion: false,
          progress: 100,
          canGenerate: true,
          sections: [
            {
              sectionCode: "1",
              position: 1,
              title: "Seção 1 do ETP",
              legalBasis: "Art. 18, § 1º, I, Lei 14.133/21",
              hint: "Demonstre o que a seção pede.",
              required: true,
              content: "Conteúdo da seção.",
              dispensationJustification: null,
              resolved: true,
            },
          ],
          pendingRequiredSections: [],
          silentGaps: [],
          body: [
            {
              sectionCode: "1",
              title: "Seção 1 do ETP",
              text: "Conteúdo da seção.",
              dispensed: false,
            },
          ],
        },
      }),
    )

    await page.goto(rota(`/processos/detalhe?id=${processo.id}`))
    await page.getByRole("button", { name: "Revisar e Gerar" }).first().click()

    // Abre o editor já na etapa final, com a prévia à vista — em vez de gerar
    // sem que ninguém pudesse ver o que ia sair (§69).
    await expect(page).toHaveURL(/etapa=revisao/)
    await expect(page.getByRole("heading", { name: "Revisão e Geração" })).toBeVisible()
    expect(gerou).toBe(false)
  })

  test("encerrar com documento pendente pede justificativa na própria tela", async ({ page }) => {
    await comSessao(page)
    await comProcessoEDocumento(page)
    let enviado: Record<string, unknown> | null = null
    await page.route(`${API}/procurement-processes/*/closure`, async (rota) => {
      enviado = rota.request().postDataJSON() as Record<string, unknown>
      await rota.fulfill({ json: { ...processo, status: "CLOSED" } })
    })

    await page.goto(rota(`/processos/detalhe?id=${processo.id}`))
    await page.getByRole("button", { name: "Encerrar Processo" }).click()

    // Era o window.prompt do navegador: campo de uma linha, sem a cara da
    // plataforma, e confirmar em branco não fazia nada sem dizer por quê.
    const dialogo = page.getByRole("dialog", { name: /Encerrar processo com pendências/ })
    await expect(dialogo).toBeVisible()
    const confirmar = dialogo.getByRole("button", { name: "Encerrar mesmo assim" })
    await expect(confirmar).toBeDisabled()

    await page.getByRole("textbox", { name: /Justificativa/ }).fill("O TR será feito no sistema da entidade.")
    await confirmar.click()

    await expect(dialogo).toBeHidden()
    expect(enviado).toEqual({ justification: "O TR será feito no sistema da entidade." })
  })

  test("o documento fora da modalidade vigente não aparece como opcional por gerar (§155)", async ({ page }) => {
    await comSessao(page)
    await comProcessoEDocumento(page)
    // Pregão com o Aviso de uma dispensa anterior, como a incorporação deixa entrar (§154).
    await page.route(`${API}/procurement-processes/*`, (rota) =>
      rota.fulfill({ json: { ...processo, documents: ["COTACAO", "ETP", "TR", "EDITAL", "AVISO"] } }),
    )

    await page.goto(rota(`/processos/detalhe?id=${processo.id}`))
    const ajuda = page.locator("#ajuda-encerrar")
    await expect(ajuda).toContainText("Faltam: Estudo Técnico Preliminar, Termo de Referência, Edital de Licitação.")
    await expect(ajuda).toContainText("Opcionais ainda não gerados: Cotação de Mercado.")
    await expect(ajuda).not.toContainText("Aviso")
  })
})
