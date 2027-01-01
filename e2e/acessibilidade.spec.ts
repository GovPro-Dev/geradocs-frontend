import { abrirBloco } from "./blocos"
import AxeBuilder from "@axe-core/playwright"
import { expect, test, type Page } from "@playwright/test"

import {
  comNormasGerais,
  comProcessoEDocumento,
  comSessao,
  processo,
  rota,
  sessaoAdmin,
  sessaoServidor,
  semSessao,
} from "./api"
import { comAvisos } from "./avisos"
import { naConferencia } from "./divisao"

/**
 * Acessibilidade tem peso próprio aqui: o produto é usado por servidores
 * públicos, e acessibilidade digital é obrigação legal do órgão, não cortesia.
 *
 * O gate é `serious` e `critical` — as violações que impedem o uso. `minor` e
 * `moderate` entram no relatório para tratar, sem reprovar o build.
 */

const graves = ["serious", "critical"]

/**
 * A varredura roda com movimento reduzido, e não é preferência de estilo: o axe
 * compõe a cor de um elemento **no instante em que olha**, e um card ainda a
 * meio caminho da transição de opacidade tem contraste menor que o do repouso.
 *
 * Sem isto, o teste do detalhe do processo reprovava em duas de cada três
 * execuções da suíte inteira — e passava sempre quando rodava sozinho, que é o
 * pior formato de defeito de teste: some justamente quando se vai investigá-lo.
 *
 * De quebra, exercita o produto no modo que a própria folha de estilo declara
 * respeitar.
 */
test.use({ reducedMotion: "reduce" })

/**
 * `color-contrast` **entrou no gate em 22/08/2026**, para superfície clara.
 *
 * A exceção anterior tirava a regra inteira e dizia que as violações eram "todas
 * na sidebar navy". A parte da sidebar era verdade; o "todas" não — a varredura
 * nunca tinha visitado uma tela de formulário. Ao visitar, apareceu
 * `text-faint` a **1,35:1** sobre `#F1F5F9`, em texto de conteúdo.
 *
 * Os três cinzas de texto foram escurecidos (ver `app/globals.css`) e a regra
 * passou a valer. O que continua fora é **só o que está sobre o navy**: os
 * tokens `text-on-dark-*` dão de 2,65:1 a 3,73:1 sobre `#071a3d`, e corrigi-los
 * é mudar a paleta da sidebar — decisão de quem mantém o design system, com o
 * problema medido e registrado no plano.
 *
 * A exclusão é por token, e não por seletor de página: excluir a `<nav>` inteira
 * apagaria também as outras regras graves justamente onde fica a navegação.
 */
const TOKENS_SOBRE_NAVY = /text-on-dark-\d+/

async function violacoesGraves(page: Parameters<typeof AxeBuilder>[0]["page"]) {
  // Espera a página assentar: no meio da hidratação o <title> some por um
  // instante, e o axe analisava esse instante — `document-title` intermitente
  // (2 em 110 execuções, já antes do §85).
  await expect(page).toHaveTitle(/GeraDocs/)
  await page.waitForLoadState("networkidle")
  // A cor de um atalho no meio da transição não é a cor dele.
  await page.evaluate(() =>
    Promise.allSettled(document.getAnimations().filter((a) => a instanceof CSSTransition).map((a) => a.finished)),
  )
  const { violations } = await new AxeBuilder({ page }).analyze()
  return violations
    .filter((violacao) => graves.includes(violacao.impact ?? ""))
    .map((violacao) => ({
      ...violacao,
      nodes: violacao.nodes.filter(
        (no) => !(violacao.id === "color-contrast" && TOKENS_SOBRE_NAVY.test(no.html ?? "")),
      ),
    }))
    .filter((violacao) => violacao.nodes.length > 0)
    .map((violacao) => `${violacao.id} (${violacao.impact}): ${violacao.nodes.length} ocorrência(s)`)
}

test("o login não tem violação grave", async ({ page }) => {
  await semSessao(page)
  await page.goto(rota("/login"))

  expect(await violacoesGraves(page)).toEqual([])
})

test("o painel do sistema não tem violação grave", async ({ page }) => {
  // O painel é do administrador geral: com o servidor, a tela levava à lista
  // de processos e a varredura passava pela lista (§163).
  await comSessao(page, sessaoAdmin)
  await page.goto(rota("/painel"))
  await expect(page.getByRole("main").getByRole("heading", { level: 1 })).toBeVisible()

  expect(await violacoesGraves(page)).toEqual([])
})

test("a lista de processos não tem violação grave", async ({ page }) => {
  await comSessao(page)
  await page.goto(rota("/processos"))

  expect(await violacoesGraves(page)).toEqual([])
})

/**
 * As telas de formulário entraram em 22/08/2026, e não deviam ter demorado: até
 * então a varredura visitava login, painel e lista — **nenhuma com formulário**.
 *
 * O que estas quatro **não** guardam é a associação entre rótulo e campo. Isso
 * foi medido, e não suposto: com a associação removida de propósito, o axe
 * relata exatamente o mesmo, porque aceita `placeholder` como nome acessível.
 * Quem guarda aquela regra é `components/ui/forms.test.tsx`, controle a
 * controle. Registrar isso aqui evita que alguém leia estas quatro linhas como
 * cobertura que elas não dão.
 */
test("o cadastro de processo não tem violação grave", async ({ page }) => {
  await comSessao(page)
  await page.goto(rota("/processos/novo"))

  expect(await violacoesGraves(page)).toEqual([])
})

test("a análise da necessidade, com os três grupos e o caminho inadequado, não tem violação grave", async ({ page }) => {
  await comSessao(page)
  const caminho = (modality: string, status: string, reason: string, conditions: string[] = []) => ({
    modality, status, reason, conditions, legalBasis: "Art. 29, Lei 14.133/21",
  })
  await page.route("**/api/v1/procurement-paths", (rotaApi) =>
    rotaApi.fulfill({
      json: {
        kind: "PURCHASE",
        kindSuggested: true,
        soleSupplier: null,
        kinds: [{ code: "PURCHASE", label: "Compra de bens" }, { code: "WORKS", label: "Obra" }],
        questions: [
          { code: "USUAL_STANDARD", text: "Usual?" },
          { code: "SOLE_SUPPLIER", text: "Único?" },
          { code: "ESTIMATED_VALUE", text: "Valor?" },
          { code: "YEAR_SPEND", text: "Gasto?" },
        ],
        paths: [
          caminho("ELECTRONIC_AUCTION", "APPLICABLE", "É o caminho dos bens e serviços comuns.", ["Confirme o padrão."]),
          caminho("DIRECT_AWARD_ARTICLE_75", "MISSING_INFORMATION", "Depende do valor e do gasto no exercício."),
          caminho("COMPETITION", "NOT_APPLICABLE", "Bem comum, sem particularidade, vai a pregão."),
        ],
        checks: ["Verifique se um contrato ou uma ata vigente do órgão já atende à mesma necessidade."],
        recommended: "ELECTRONIC_AUCTION",
      },
    }),
  )
  await page.goto(rota("/processos/novo"))
  await page.getByLabel("Necessidade").fill("Notebooks para as escolas")
  await page.getByRole("button", { name: "Ver o Caminho" }).click()
  await expect(page.getByRole("region", { name: "Caminho Indicado" })).toBeVisible()
  expect(await violacoesGraves(page)).toEqual([])
  await page.getByRole("button", { name: "Ver Outros Caminhos" }).click()
  await expect(page.getByRole("region", { name: "Caminhos Possíveis" })).toBeVisible()
  await page.getByRole("button", { name: /Concorrência/ }).click()
  await expect(page.getByRole("region", { name: "Caminho Inadequado" })).toBeVisible()

  expect(await violacoesGraves(page)).toEqual([])
})

test("a incorporação de processo não tem violação grave", async ({ page }) => {
  await comSessao(page)
  await page.goto(rota("/processos/incorporar"))

  expect(await violacoesGraves(page)).toEqual([])
})

test("os documentos da incorporação, com versões, DFDs e avisos, não têm violação grave", async ({ page }) => {
  await comSessao(page)
  await page.goto(rota("/processos/incorporar"))
  await page.getByRole("button", { name: /Pregão Eletrônico/ }).click()
  await page.getByRole("button", { name: /Continuar/ }).click()
  const pdf = (nome: string) => ({ name: nome, mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.7\n%%EOF") })
  await page.getByLabel("Arquivos do processo").setInputFiles(pdf("dfd.pdf"))
  await page.getByLabel("Arquivos do processo").setInputFiles([pdf("tr-v1.pdf"), pdf("tr-v2.pdf")])
  // As datas fora de ordem trazem o aviso com o botão de ordenar.
  await page.getByRole("button", { name: "Informar Data, Autor e Nº de tr-v1.pdf" }).click()
  await page.getByRole("listitem", { name: "TR, versão 1 de 2: tr-v1.pdf" }).getByLabel("Data do Documento").fill("2025-06-01")
  await page.getByRole("button", { name: "Informar Data, Autor e Nº de tr-v2.pdf" }).click()
  await page.getByRole("listitem", { name: "TR, versão 2 de 2: tr-v2.pdf" }).getByLabel("Data do Documento").fill("2025-01-01")
  await expect(page.getByRole("button", { name: "Ordenar pela Data" })).toBeVisible()
  await page.getByLabel("Arquivos do processo").setInputFiles([pdf("aviso.pdf"), pdf("scan0001.pdf")])
  await expect(page.getByRole("region", { name: "Escolha o Tipo" })).toBeVisible()
  await page.getByRole("button", { name: "Escolher os Documentos do Processo" }).click()

  expect(await violacoesGraves(page)).toEqual([])
})

test("a conferência da divisão do documento feito fora não tem violação grave", async ({ page }) => {
  await naConferencia(page)
  await page.goto(rota(`/processos/conferir-divisao?id=${processo.id}&tipo=etp`))
  await expect(page.getByRole("button", { name: "Confirmar Divisão" })).toBeVisible()
  expect(await violacoesGraves(page)).toEqual([])
})

test("a etapa final com avisos do texto e de coerência não tem violação grave", async ({ page }) => {
  await comAvisos(page)
  await page.goto(rota(`/processos/documento?id=${processo.id}&tipo=etp&etapa=revisao`))
  await expect(page.getByRole("heading", { name: /^O Que Conferir no Documento/ })).toBeVisible()
  expect(await violacoesGraves(page)).toEqual([])
})

/** Abre as seções recolhidas dos Padrões do Órgão. */
async function abrirSecoes(page: Page) {
  for (const nome of ["Timbre", "Dados do Órgão", "Normas", "Modelos"]) {
    await page.getByRole("button", { name: nome, exact: true }).click()
  }
}

const coordenador = { ...sessaoServidor, user: { ...sessaoServidor.user, profileAccess: "COORDENADOR" } }

test("os padrões do órgão não têm violação grave: timbre, dados, normas e modelos", async ({ page }) => {
  // A tela é do coordenador: com o servidor, ela levava à lista de processos e
  // a varredura passava pela lista.
  await comSessao(page, coordenador)
  await comNormasGerais(page)
  await page.route("**/api/v1/organizations/*/letterhead", (r) =>
    r.fulfill({ json: { hasLogo: false, headerText: "Prefeitura Municipal de Ecoporanga", footerText: "", version: 1 } }),
  )
  await page.route("**/api/v1/organization-sizing", (r) =>
    r.fulfill({ json: { staffCount: 120, monthlyProcesses: 6, processesOpenedThisMonth: 4, version: 0 } }),
  )
  await page.goto(rota("/configuracoes/orgao"))

  await expect(page.getByRole("heading", { level: 1, name: "Padrões do Órgão" })).toBeVisible()
  // As seções nascem recolhidas (§220): com todas abertas, a varredura passa por tudo.
  expect(await violacoesGraves(page)).toEqual([])
  await abrirSecoes(page)
  // O axe aceita o placeholder como nome: o nome de cada campo é conferido à parte.
  await expect(page.getByRole("textbox", { name: "Cabeçalho dos Documentos" })).toBeVisible()
  await expect(page.getByRole("textbox", { name: "Rodapé dos Documentos" })).toBeVisible()
  await expect(page.getByText(/Processos abertos neste mês/)).toBeVisible()
  await page.getByRole("button", { name: "Lei 14.133 já incluída" }).click()
  await expect(page.getByRole("article", { name: "Lei nº 14.133, de 1º de abril de 2021" })).toBeVisible()
  // As seções, na ordem pedida: a prontidão, o timbre, os dados, as normas e os modelos.
  await expect(page.getByRole("navigation", { name: "Seções desta página" }).getByRole("link")).toHaveText([
    "Prontidão",
    "Timbre",
    "Dados do Órgão",
    "Normas",
    "Modelos",
  ])
  expect(await violacoesGraves(page)).toEqual([])
})

test("os padrões do órgão com a norma da pesquisa de preços em erro não têm violação grave (§172)", async ({ page }) => {
  // Regressão do CI: sem API no ar o quadro caía neste estado, e o texto do erro não tinha contraste.
  await comSessao(page, coordenador)
  await comNormasGerais(page)
  await page.route("**/api/v1/organizations/*/letterhead", (r) =>
    r.fulfill({ json: { hasLogo: false, headerText: "Prefeitura Municipal de Ecoporanga", footerText: "", version: 1 } }),
  )
  await page.route("**/api/v1/organization-sizing", (r) =>
    r.fulfill({ json: { staffCount: 120, monthlyProcesses: 6, processesOpenedThisMonth: 4, version: 0 } }),
  )
  await page.route("**/api/v1/price-search/research-norm", (r) => r.abort())
  await page.goto(rota("/configuracoes/orgao#normas"))

  await expect(page.getByText("Não foi possível ler a norma da pesquisa de preços.")).toBeVisible()
  expect(await violacoesGraves(page)).toEqual([])
})

test("no alto das páginas com seções, as linhas coincidem com as do menu lateral, parada e rolada (§163)", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 700 })
  await comSessao(page, coordenador)
  await comNormasGerais(page)
  const fim = async (seletor: string) => {
    const caixa = await page.locator(seletor).boundingBox()
    return caixa ? caixa.y + caixa.height : NaN
  }
  for (const [caminho, secao] of [["/configuracoes/orgao", "Timbre"], ["/configuracoes/equipe", "Secretarias"]] as const) {
    await page.goto(rota(caminho))
    await expect(page.getByRole("heading", { level: 2, name: secao, exact: true })).toBeVisible()
    expect(await fim("main nav")).toBeCloseTo(await fim("aside > div:nth-child(2)"), 0)
  }

  // Rolada, a navegação fica na altura do logo.
  await page.goto(rota("/configuracoes/orgao"))
  await abrirSecoes(page)
  await expect(page.getByRole("button", { name: "Salvar Cabeçalho e Rodapé" })).toBeVisible()
  await page.locator("main").evaluate((area) => area.scrollTo(0, 400))
  await expect.poll(() => fim("main nav")).toBeCloseTo(await fim("aside > div:nth-child(1)"), 0)
})

test("a equipe não tem violação grave: secretarias e usuários", async ({ page }) => {
  await comSessao(page, coordenador)
  await page.goto(rota("/configuracoes/equipe"))

  await expect(page.getByRole("heading", { level: 1, name: "Equipe" })).toBeVisible()
  await expect(page.getByRole("heading", { level: 2, name: "Secretarias" })).toBeVisible()
  await expect(page.getByRole("heading", { level: 2, name: "Usuários" })).toBeVisible()
  expect(await violacoesGraves(page)).toEqual([])
})

test("a prontidão do órgão não tem violação grave, com itens em cada situação", async ({ page }) => {
  await comSessao(page, sessaoServidor)
  await page.route("**/api/v1/organization-readiness", (r) =>
    r.fulfill({
      json: {
        regulatingDecree: { status: "ATTENTION", reason: "WITHOUT_TEXT", decree: { id: "d1", citation: "Decreto nº 10.210" } },
        regulationsWithoutText: { status: "ATTENTION", regulations: [{ id: "d1", citation: "Decreto nº 10.210" }] },
        generalRegulations: {
          status: "READY",
          regulations: [{ code: "LEI-14133-2021", citation: "Lei nº 14.133/2021", version: 3, compiledOn: "2026-12-07" }],
        },
        dispensationLimits: { status: "ATTENTION", currentYear: 2027, fiscalYear: 2026, legalSource: "Decreto nº 12.807/2025" },
        letterhead: { status: "MISSING", configured: false, hasLogo: false },
        departments: { status: "READY", total: 2, incomplete: [] },
        pca: { status: "MISSING", year: 2026 },
        staff: { status: "READY", activeCoordinators: 1, pendingCoordinators: 0, otherStaff: 2, occupiedSeats: 3, maxUsers: 10 },
        sizing: { status: "READY" },
        organizationModels: { status: "INFO", count: 1 },
        jurisprudence: { status: "INFO", count: 0 },
      },
    }),
  )
  await page.goto(rota("/configuracoes/prontidao"))
  await expect(page.getByText(/de 6 prontos/)).toBeVisible()

  expect(await violacoesGraves(page)).toEqual([])
})

test("a administração de servidores não tem violação grave", async ({ page }) => {
  await comSessao(page, sessaoAdmin)
  // Com um servidor na lista: vazia, a tela não tinha a tabela nem a busca.
  await page.route(
    (url) => url.pathname.endsWith("/api/v1/users"),
    (r) =>
      r.fulfill({
        json: [
          {
            ...sessaoServidor.user,
            cpf: "***.***.***-35",
            registrationNumber: "MAT-4471",
            appointmentDecree: "Decreto 1.234/2026",
            memberships: [sessaoServidor.activeMembership],
            version: 1,
          },
        ],
      }),
  )
  await page.goto(rota("/admin/servidores"))
  await expect(page.getByRole("row", { name: /Maria Costa Andrade/ })).toBeVisible()
  await expect(page.getByRole("textbox", { name: "Buscar por nome ou matrícula" })).toBeVisible()

  // Tabela com linha clicável: é onde "abre no clique mas não no teclado"
  // passaria despercebido.
  expect(await violacoesGraves(page)).toEqual([])
})

test("o meu perfil não tem violação grave", async ({ page }) => {
  await comSessao(page)
  await page.goto(rota("/perfil"))

  // Tela de formulário com campos de senha e um seletor de arquivo escondido —
  // é exatamente onde rótulo sem associação passa despercebido.
  expect(await violacoesGraves(page)).toEqual([])
})

test("o editor de documento não tem violação grave", async ({ page }) => {
  await comSessao(page)
  await comProcessoEDocumento(page)
  await page.goto(rota(`/processos/documento?id=${encodeURIComponent(processo.id)}&tipo=etp`))

  expect(await violacoesGraves(page)).toEqual([])
})

test("o detalhe do processo não tem violação grave", async ({ page }) => {
  await comSessao(page)
  await comProcessoEDocumento(page)
  await page.goto(rota(`/processos/detalhe?id=${encodeURIComponent(processo.id)}`))

  expect(await violacoesGraves(page)).toEqual([])
})

test("o detalhe do processo com os blocos abertos não tem violação grave", async ({ page }) => {
  await comSessao(page)
  await comProcessoEDocumento(page)
  await page.goto(rota(`/processos/detalhe?id=${encodeURIComponent(processo.id)}`))
  await abrirBloco(page, "Dados da Contratação")
  await abrirBloco(page, "Demanda Consolidada")
  await abrirBloco(page, "Outras Peças dos Autos")

  expect(await violacoesGraves(page)).toEqual([])
})

test("no celular, a tabela larga da demanda recebe foco do teclado para rolar (§221)", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await comSessao(page)
  await comProcessoEDocumento(page)
  const secretarias = ["Educação", "Saúde", "Obras"]
  const item = { id: "item-1", description: "Papel sulfite A4", unit: "RESMA", total: 90, summable: true, catalogCode: null }
  await page.route("**/api/v1/procurement-processes/*/dfds", (r) =>
    r.fulfill({
      json: secretarias.map((departmentName, i) => ({
        id: `dfd-${i}`, fileName: `dfd-${i}.pdf`, departmentName, departmentId: `s-${i}`, submittedAt: "2026-08-10T10:00:00-03:00",
        items: [{ description: item.description, unit: item.unit, quantity: 30, catalogCode: null }],
        file: null, expectedCompletionDate: null, problemDescription: null,
      })),
    }),
  )
  await page.route("**/api/v1/procurement-processes/*/demand-consolidation", (r) =>
    r.fulfill({
      json: {
        items: [{ ...item, byDepartment: secretarias.map((departmentName) => ({ departmentName, quantity: 30, unit: item.unit })) }],
        incongruences: [],
      },
    }),
  )
  await page.goto(rota(`/processos/detalhe?id=${encodeURIComponent(processo.id)}`))
  await abrirBloco(page, "Demanda Consolidada")
  const areas = page.locator("main .overflow-x-auto:has(table)")
  await expect(areas.first()).toBeVisible()
  const semFoco = await areas.evaluateAll(
    (todas) => todas.filter((a) => a.scrollWidth > a.clientWidth && a.getAttribute("tabindex") !== "0" && !a.querySelector("a,button,input")).length,
  )
  expect(semFoco).toBe(0)

  expect(await violacoesGraves(page)).toEqual([])
})

test("as manifestações com o quadro do caminho não têm violação grave", async ({ page }) => {
  await comSessao(page)
  await comProcessoEDocumento(page)
  await page.goto(rota(`/processos/manifestacoes?id=${encodeURIComponent(processo.id)}`))
  await expect(page.getByText("Edital não publicado.")).toBeVisible()

  expect(await violacoesGraves(page)).toEqual([])
})

test("a confirmação de encerramento com pendências não tem violação grave", async ({ page }) => {
  await comSessao(page)
  await comProcessoEDocumento(page)
  await page.goto(rota(`/processos/detalhe?id=${encodeURIComponent(processo.id)}`))
  await page.getByRole("button", { name: "Encerrar Processo" }).click()
  await expect(page.getByRole("dialog", { name: /Encerrar processo com pendências/ })).toBeVisible()

  expect(await violacoesGraves(page)).toEqual([])
})
