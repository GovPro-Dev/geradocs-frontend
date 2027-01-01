import { expect, type Page } from "@playwright/test"

/**
 * Dublê da API para a jornada de ponta a ponta.
 *
 * Nunca aponte o e2e para a API real: além de exigir backend no ar, ele passaria
 * a depender de dados de gente de verdade — e a suíte deixaria de ser executável
 * por qualquer pessoa a qualquer hora.
 */

const API = "**/api/v1"

/** A conferência da pesquisa de preços sem nada a resolver, pela IN 65 (§172). */
export const CONFERENCIA_NEUTRA = {
  norm: {
    label: "IN SEGES/ME nº 65/2021",
    reason: "DEFAULT",
    regulationCitation: null,
    parameters: {
      kind: "IN_65",
      regulationId: null,
      minimumPrices: 3,
      similarContractMonths: 12,
      directQuoteMonths: 6,
      approvalWhenBelowMinimum: true,
    },
  },
  unionVoluntaryTransfer: null,
  suggestedMethod: null,
  approvalLine: false,
  canFinalize: true,
  elements: [
    ["I", "Descrição do objeto"],
    ["II", "Agente ou equipe responsável"],
    ["III", "Caracterização das fontes"],
    ["IV", "Série de preços"],
    ["V", "Método estatístico"],
    ["VI", "Justificativas"],
    ["VII", "Memória de cálculo e documentos de suporte"],
    ["VIII", "Escolha dos fornecedores na pesquisa direta"],
  ].map(([number, title]) => ({ number, title, applicable: number !== "VIII", pending: false })),
  findings: [] as object[],
}

/** Prefixo do app no GitHub Pages. Toda navegação do e2e passa por aqui. */
export const APP = process.env.NEXT_PUBLIC_BASE_PATH ?? ""

/**
 * Salva a seção aberta no editor sem avançar, e espera a gravação.
 *
 * O editor não tem mais o botão "Salvar Rascunho" (§163): o texto é salvo ao
 * avançar, ao trocar de seção e ao sair. Para guardar sem declarar a seção
 * concluída, o atalho é Ctrl+S (Cmd+S no Mac).
 */
export async function salvarSemAvancar(page: Page) {
  await page.keyboard.press("ControlOrMeta+s")
  await expect(page.getByRole("status").filter({ hasText: /^Salvo$/ })).toBeVisible()
}

/** Caminho absoluto de uma rota do app — com o prefixo da publicação, se houver. */
export function rota(caminho = "/") {
  return `${APP}${caminho}`.replace(/\/$/, "") || APP
}

export const sessaoServidor = {
  user: {
    id: "9f1c1c62-0f1a-4a6e-9a53-2a9f4b7f1a01",
    name: "Maria Costa Andrade",
    cpf: "33333333333",
    email: "maria.costa@ecoporanga.es.gov.br",
    jobTitle: "Servidora de Compras",
    profileAccess: "SERVIDOR",
    status: "ACTIVE",
    lastAccessAt: "2026-08-20T14:30:00-03:00",
  },
  organization: {
    id: "1b7c8e10-2d3f-4a5b-8c9d-0e1f2a3b4c5d",
    name: "Prefeitura Municipal de Ecoporanga",
    unit: "Administração Central",
    status: "ACTIVE",
  },
  activeMembership: {
    organizationId: "1b7c8e10-2d3f-4a5b-8c9d-0e1f2a3b4c5d",
    departmentId: null,
    active: true,
  },
  permissions: [],
}

export const sessaoAdmin = {
  ...sessaoServidor,
  user: { ...sessaoServidor.user, name: "Ana Paula Ribeiro", profileAccess: "ADMIN_GERAL" },
  organization: null,
  activeMembership: null,
}

type Sessao = typeof sessaoServidor

/** Deixa a API responder como se ninguém estivesse autenticado. */
export async function semSessao(page: Page) {
  await page.route(`${API}/auth/refresh`, (rota) =>
    rota.fulfill({ status: 401, contentType: "application/problem+json", body: JSON.stringify({ detail: "Sem sessão." }) }),
  )
  await page.route(`${API}/auth/login`, (rota) =>
    rota.fulfill({
      status: 401,
      contentType: "application/problem+json",
      body: JSON.stringify({ detail: "Credenciais inválidas." }),
    }),
  )
}

/**
 * Estado de quem chega deslogado e digita a credencial certa: a renovação falha
 * (não há cookie ainda) e só o POST de login responde.
 *
 * Existe porque `comSessao` autentica antes da tela aparecer — a guarda leva
 * direto ao painel, e o formulário de login nunca fica clicável.
 */
export async function prestesALogar(page: Page, sessao: Sessao = sessaoServidor) {
  await page.route(`${API}/auth/refresh`, (rota) =>
    rota.fulfill({ status: 401, contentType: "application/problem+json", body: JSON.stringify({ detail: "Sem sessão." }) }),
  )
  await page.route(`${API}/auth/login`, (rota) =>
    rota.fulfill({
      json: {
        accessToken: "token-de-teste",
        tokenType: "Bearer",
        expiresIn: 600,
        expiresAt: "2099-01-01T00:00:00-03:00",
        session: sessao,
      },
    }),
  )
  await page.route(`${API}/me`, (rota) => rota.fulfill({ json: sessao }))
}

/** Deixa a API responder como se a pessoa já estivesse autenticada. */
export async function comSessao(page: Page, sessao: Sessao = sessaoServidor) {
  const autenticacao = {
    accessToken: "token-de-teste",
    tokenType: "Bearer",
    expiresIn: 600,
    expiresAt: "2099-01-01T00:00:00-03:00",
    session: sessao,
  }
  await page.route(`${API}/auth/refresh`, (rota) => rota.fulfill({ json: autenticacao }))
  await page.route(`${API}/auth/login`, (rota) => rota.fulfill({ json: autenticacao }))
  await page.route(`${API}/me`, (rota) => rota.fulfill({ json: sessao }))
  await page.route(`${API}/auth/logout`, (rota) => rota.fulfill({ status: 204, body: "" }))
  // A norma da pesquisa de preços (§172) abre os Padrões do Órgão: sem a rota a consulta saía para a rede,
  // e a tela era varrida no estado de erro só onde não há API no ar (o CI).
  await page.route(`${API}/price-search/research-norm`, (rota) =>
    rota.fulfill({ json: { configured: null, effective: CONFERENCIA_NEUTRA.norm } }),
  )
  // Os CNPJs do órgão na busca de preços (§182): nenhum informado.
  await page.route(`${API}/price-search/own-buyers`, (rota) =>
    rota.fulfill({ json: { buyers: [], suggestions: [], max: 60 } }),
  )
  await page.route(`${API}/procurement-processes**`, (rota) =>
    rota.fulfill({ json: { content: [], totalElements: 0, number: 0, totalPages: 1 } }),
  )
  // Antes de `/procurement-processes**`: as rotas mais específicas primeiro, ou
  // a página de processos responderia à contagem do painel.
  await page.route(`${API}/procurement-processes/statistics`, (rota) =>
    rota.fulfill({
      json: {
        active: 0,
        closed: 0,
        createdThisMonth: 0,
        started: 0,
        pendingDocuments: 0,
        completionRate: 0,
      },
    }),
  )
  // Depois de `/procurement-processes**`: o quadro do caminho (ADR-121) do
  // processo novo, sem publicação, sem rodada e sem valor citado.
  await page.route(`${API}/procurement-processes/*/path-board`, (rota) =>
    rota.fulfill({ json: quadroVazio }),
  )
  // "Avaliar caminho" (ADR-122): os três caminhos do processo novo, sem avaliação.
  await page.route(`${API}/procurement-processes/*/path-assessment`, (rota) =>
    rota.fulfill({ json: caminhosVazios }),
  )
  // Nenhum despacho de sugestão de arquivamento (ADR-123).
  await page.route(`${API}/procurement-processes/*/archive-suggestions`, (rota) => rota.fulfill({ json: [] }))
  // Nenhum registro da decisão da autoridade (ADR-125).
  await page.route(`${API}/procurement-processes/*/authority-decisions`, (rota) => rota.fulfill({ json: [] }))
  await page.route(`${API}/generated-documents`, (rota) => rota.fulfill({ json: [] }))
  // As juntadas exportadas (ADR-049): o órgão sem nenhuma é o caminho feliz.
  await page.route(`${API}/document-bundles**`, (rota) => rota.fulfill({ json: [] }))
  await page.route(`${API}/generated-documents/summary`, (rota) =>
    rota.fulfill({
      json: { total: 0, thisMonth: 0, lastSevenDays: 0, storageBytes: 0, finishedEtps: 0 },
    }),
  )
  await page.route(`${API}/organizations**`, (rota) => rota.fulfill({ json: [] }))
  // Depois de `/organizations**`: o espaço dos documentos de fora (ADR-106) no
  // padrão de 100 MB, vazio. Um `[]` aqui viraria um espaço sem número na tela.
  await page.route(`${API}/organizations/*/external-storage`, (rota) =>
    rota.fulfill({ json: { limitBytes: 104_857_600, usedBytes: 0, remainingBytes: 104_857_600, defined: false } }),
  )
  // A leitura do documento de fora (ADR-142): sem nada achado, o assistente segue como antes.
  await page.route(`${API}/external-readings`, (rota) =>
    rota.fulfill({ json: { fileName: "arquivo.pdf", format: "PDF", pageCount: 1, textAvailable: true, text: "" } }),
  )
  // Sem modelo de IA: é o padrão da instalação e o que roda hoje (ADR-029).
  await page.route(`${API}/ai/status`, (rota) => rota.fulfill({ json: { available: false } }))
  // Antes de `/users**`: a rota da foto é mais específica e devolve binário, não
  // JSON. Sem ela, `[]` chegaria como se fosse uma imagem.
  await page.route(`${API}/users/*/avatar`, (rota) => rota.fulfill({ status: 404, body: "" }))
  await page.route(`${API}/users**`, (rota) => rota.fulfill({ json: [] }))
}

/** O quadro do caminho do processo novo, como o servidor o devolve. */
export const quadroVazio = {
  phase: { signs: [], bidders: false },
  timing: { openedOn: "2026-08-20", ageInDays: 0, crossedFiscalYear: false },
  rounds: { manifestations: [], returned: [], modalityQuestioned: [] },
  reach: { open: 0, conditioning: 0, targets: [], economicTopics: [] },
  values: { registered: 485000, cited: [], diverge: false },
}

/** "Avaliar caminho" do processo novo, como o servidor o devolve. */
export const caminhosVazios = {
  options: [
    { path: "RECTIFY", label: "Retificar", requires: [] },
    { path: "RESPOND", label: "Responder", requires: [] },
    {
      path: "RESTART",
      label: "Recomeçar",
      requires: [
        "Despacho de sugestão de arquivamento à autoridade, com os vícios item a item.",
        "Decisão da autoridade: revogação ou anulação.",
        "Processo novo com DFDs novos e os documentos refeitos.",
      ],
    },
  ],
  openFindings: 0,
}

/** Um processo com ETP previsto, como o servidor o devolve. */
export const processo = {
  id: "3f2b1a00-1111-4222-8333-444455556666",
  processNumber: "PROC-2026-000007",
  organizationId: sessaoServidor.organization.id,
  departmentId: "8a7b6c5d-4e3f-4a2b-9c8d-7e6f5a4b3c2d",
  departmentName: "Secretaria de Administração",
  responsibleUserName: "Maria Costa Andrade",
  objectDescription: "Aquisição de material de expediente",
  demandObject: "Papel A4, canetas e pastas",
  modality: "ELECTRONIC_AUCTION",
  estimatedValue: 485000,
  legalBasis: "Art. 28, I, Lei 14.133/21",
  urgency: false,
  documents: ["ETP", "TR"],
  dfdFileName: "dfd-2026-014.pdf",
  status: "DRAFT",
  createdAt: "2026-08-20T10:00:00-03:00",
  updatedAt: "2026-08-20T10:30:00-03:00",
  version: 0,
}

function secao(sectionCode: string, position: number, required: boolean, content = "") {
  return {
    sectionCode,
    position,
    title: `Seção ${sectionCode} do ETP`,
    legalBasis: `Art. 18, § 1º, ${sectionCode}, Lei 14.133/21`,
    hint: "Demonstre o que a seção pede.",
    required,
    content,
    resolved: content !== "",
  }
}

/**
 * O processo e o ETP servidos pela API, com o texto sobrevivendo à edição.
 *
 * O dublê guarda o que foi escrito porque é justamente isso que a jornada
 * verifica: o que a pessoa digitou continua lá depois de recarregar a página.
 */
export async function comProcessoEDocumento(page: Page) {
  // `comSessao` registra a listagem vazia. Sem retirá-la, ela também casa com
  // `/procurement-processes/{id}` e o processo volta no formato de página — o
  // mapeamento então reclama de uma modalidade que nunca veio.
  await page.unroute(`${API}/procurement-processes**`)
  const escrito = new Map<string, string>()

  const documento = () => ({
    id: "5c4d3e2f-1111-4222-8333-444455556666",
    processId: processo.id,
    documentType: "ETP",
    currentVersion: 0,
    finalized: false,
    progress: escrito.size > 0 ? 50 : 0,
    canGenerate: escrito.has("1"),
    sections: [
      secao("1", 1, true, escrito.get("1") ?? ""),
      secao("2", 2, false, escrito.get("2") ?? ""),
    ],
    pendingRequiredSections: escrito.has("1") ? [] : ["Seção 1 do ETP"],
    silentGaps: escrito.has("2") ? [] : ["Seção 2 do ETP"],
    body: [...escrito.entries()].map(([codigo, texto]) => ({
      sectionCode: codigo,
      title: `Seção ${codigo} do ETP`,
      text: texto,
      dispensed: false,
    })),
  })

  // Da mais genérica para a mais específica: no Playwright a rota registrada
  // por último vence, então a listagem precisa vir primeiro — senão o `**`
  // engoliria também o detalhe do processo e o documento.
  await page.route(`${API}/procurement-processes**`, (rota) =>
    rota.fulfill({
      json: { content: [processo], totalElements: 1, number: 0, totalPages: 1 },
    }),
  )
  await page.route(`${API}/procurement-processes/*`, (rota) => rota.fulfill({ json: processo }))
  // O preço de referência (§166): sem pesquisa de preços, vem vazio e sem forma de cálculo. Sem esta
  // rota a consulta caía na listagem e virava erro. O teste que precisa do cálculo registra a própria
  // depois desta, e a registrada por último vence.
  await page.route(`${API}/procurement-processes/*/price-reference`, (rota) =>
    rota.fulfill({ json: { items: [], total: 0, complete: false, preliminary: false } }),
  )
  // O que se cota (§181): sem outra solução escolhida, valem os itens dos DFDs.
  await page.route(`${API}/procurement-processes/*/demand-consolidation`, (rota) =>
    rota.fulfill({ json: { items: [], pricedItems: [], incongruences: [] } }),
  )
  // Nenhuma alternativa de mercado (§181): sem a resposta, a memória das quantidades não é oferecida.
  await page.route(`${API}/procurement-processes/*/market-alternatives`, (rota) => rota.fulfill({ json: [] }))
  await page.route(`${API}/procurement-processes/*/ata-readings`, (rota) => rota.fulfill({ json: [] }))
  // Nenhuma alternativa saiu de uma compra do PNCP (§182).
  await page.route(`${API}/procurement-processes/*/alternative-sources`, (rota) => rota.fulfill({ json: [] }))
  // Nenhuma contratação ligada às alternativas (§199).
  await page.route(`${API}/procurement-processes/*/alternative-prices`, (rota) => rota.fulfill({ json: [] }))
  // O valor da contratação, o sigilo e os exemplos de mercado (§175): vale o declarado, orçamento público.
  await page.route(`${API}/procurement-processes/*/contract-value`, (rota) =>
    rota.fulfill({
      json: {
        amount: processo.estimatedValue,
        source: "DECLARED",
        declared: processo.estimatedValue,
        declaredDiffers: false,
        preliminary: false,
      },
    }),
  )
  await page.route(`${API}/procurement-processes/*/instrument-decisions`, (rota) => rota.fulfill({ json: {} }))
  await page.route(`${API}/procurement-processes/*/confidential-budget`, (rota) =>
    rota.fulfill({ json: { confidential: false } }),
  )
  // O texto de outros documentos na seção (§178): nada a trazer nem mudado.
  await page.route(`${API}/procurement-processes/*/documents/*/sections/*/reuse`, (rota) => rota.fulfill({ json: [] }))
  await page.route(`${API}/procurement-processes/*/purchase-conditions`, (rota) => rota.fulfill({ json: [] }))
  await page.route(`${API}/procurement-processes/*/check`, (rota) => rota.fulfill({ json: [] }))
  await page.route(`${API}/procurement-processes/*/documents/*/reuse-changes`, (rota) => rota.fulfill({ json: [] }))
  await page.route(`${API}/procurement-processes/*/market-examples`, (rota) =>
    rota.fulfill({ json: { count: 0, text: "" } }),
  )
  // A conferência da pesquisa de preços (§172): sem nada a resolver, pela IN 65. O teste que precisa de
  // achado registra a própria rota depois desta.
  await page.route(`${API}/procurement-processes/*/price-research/compliance`, (rota) =>
    rota.fulfill({ json: CONFERENCIA_NEUTRA }),
  )
  // A pesquisa direta com fornecedores (§174): sem pedido de cotação.
  await page.route(`${API}/procurement-processes/*/price-research/supplier-requests`, (rota) =>
    rota.fulfill({ json: [] }),
  )
  // As buscas já feitas em base pública (§199): nenhuma.
  await page.route(`${API}/procurement-processes/*/price-research/searches`, (rota) =>
    rota.fulfill({ json: { searches: [] } }),
  )
  // Os contextos da contratação (ADR-061): sem nenhum no catálogo, a capa
  // mostra a lista vazia em vez de um erro em toda jornada que passa por ela.
  await page.route(`${API}/procurement-processes/*/contracting-contexts`, (rota) =>
    rota.fulfill({ json: { catalogVersion: "2026-11", contexts: [] } }),
  )
  // Os documentos feitos fora (ADR-105): o processo nativo não tem nenhum.
  await page.route(`${API}/procurement-processes/*/external-documents`, (rota) => rota.fulfill({ json: [] }))
  // As manifestações (ADR-111): o processo de partida não recebeu nenhuma.
  await page.route(`${API}/procurement-processes/*/manifestations`, (rota) => rota.fulfill({ json: [] }))
  // A análise dos caminhos (ADR-197): o texto não sugere o tipo, e nada é conferido.
  await page.route(`${API}/procurement-paths`, (rota) =>
    rota.fulfill({
      json: {
        kind: null, kindSuggested: false, soleSupplier: null, kinds: [], questions: [], paths: [], checks: [], recommended: null,
      },
    }),
  )
  // O tipo da demanda (ADR-227): nem as regras nem a IA reconhecem.
  await page.route(`${API}/procurement-paths/kind-suggestion`, (rota) =>
    rota.fulfill({ json: { kind: null, source: "NONE" } }),
  )
  // A revisão do ETP inteiro (ADR-196): ninguém revisou ainda.
  for (const endereco of ["etp-review", "documents/*/review"]) {
    await page.route(`${API}/procurement-processes/*/${endereco}`, (rota) =>
      rota.fulfill({ json: { reviewedAt: null, points: [], sections: [] } }),
    )
  }
  // As outras peças dos autos (ADR-141): o processo de partida não tem nenhuma.
  await page.route(`${API}/procurement-processes/*/other-pieces`, (rota) => rota.fulfill({ json: [] }))
  // A base documental (ADR-143): sem nada de fora, o editor não mostra o painel e a IA não pede ciência.
  await page.route(`${API}/procurement-processes/*/documentary-base`, (rota) =>
    rota.fulfill({ json: { documents: [], token: "vazia", acknowledgementRequired: false } }),
  )
  // O quadro do caminho (ADR-121): o do processo novo.
  await page.route(`${API}/procurement-processes/*/path-board`, (rota) => rota.fulfill({ json: quadroVazio }))
  // "Avaliar caminho" (ADR-122): os três caminhos, sem avaliação.
  await page.route(`${API}/procurement-processes/*/path-assessment`, (rota) => rota.fulfill({ json: caminhosVazios }))
  // Nenhum despacho de sugestão de arquivamento (ADR-123).
  await page.route(`${API}/procurement-processes/*/archive-suggestions`, (rota) => rota.fulfill({ json: [] }))
  // Nenhum registro da decisão da autoridade (ADR-125).
  await page.route(`${API}/procurement-processes/*/authority-decisions`, (rota) => rota.fulfill({ json: [] }))
  // Nenhum despacho de resposta confirmado (ADR-118).
  await page.route(`${API}/procurement-processes/*/manifestations/*/responses`, (rota) => rota.fulfill({ json: [] }))
  // Os despachos que podem abrir a juntada (ADR-120): nenhum confirmado.
  await page.route(`${API}/procurement-processes/*/bundle/responses`, (rota) => rota.fulfill({ json: [] }))
  // E, sem manifestação, nenhum apontamento para o documento (ADR-114).
  await page.route(`${API}/procurement-processes/*/documents/*/findings`, (rota) =>
    rota.fulfill({ json: { findings: [] } }),
  )
  // E nenhum aviso sem IA no texto (ADR-115).
  await page.route(`${API}/procurement-processes/*/documents/*/warnings`, (rota) =>
    rota.fulfill({ json: { warnings: [], coherence: [], research: [] } }),
  )
  await page.route(`${API}/procurement-processes/*/documents/*`, (rota) =>
    rota.fulfill({ json: documento() }),
  )
  await page.route(`${API}/procurement-processes/*/documents/*/sections/*`, async (rota) => {
    const corpo = rota.request().postDataJSON() as { content?: string }
    const codigo = new URL(rota.request().url()).pathname.split("/").pop() ?? "1"
    escrito.set(codigo, corpo.content ?? "")
    await rota.fulfill({ json: documento() })
  })

  // A seção 2 do ETP é a do inciso II e carrega o painel do PCA. Sem estas
  // rotas, abrir o editor deixaria o painel em erro em toda jornada.
  let informado: string | null = null
  const verificacao = () => ({
    plan: {
      year: 2026,
      sourceFileName: "pca-2026.csv",
      importedAt: "2026-08-22T12:00:00-03:00",
      indexedItems: 247,
    },
    foreseen: false,
    citable: true,
    citation: CITACAO_PCA,
    declaredNote: informado,
    findings: [
      {
        demand: "Papel A4 75 g/m2",
        foreseen: true,
        kind: "TERMS",
        code: "2026-0142",
        description: "Papel A4 75 g/m2, resma com 500 folhas",
        unit: "RESMA",
        quantity: 1200,
        estimatedValue: 28800,
      },
      { demand: "Cimento CP-II 50 kg", foreseen: false },
    ],
  })
  await page.route(`${API}/procurement-processes/*/pca`, (rota) =>
    rota.fulfill({ json: verificacao() }),
  )
  await page.route(`${API}/procurement-processes/*/pca/declaration`, async (rota) => {
    const corpo = rota.request().postDataJSON() as { note?: string | null }
    informado = corpo.note ?? null
    await rota.fulfill({ json: verificacao() })
  })
  await page.route(`${API}/procurement-processes/*/pca/citation`, async (rota) => {
    // É o servidor que grava a citação na seção; o dublê faz o mesmo, para que
    // a jornada possa conferir que o texto ficou no documento.
    escrito.set("2", CITACAO_PCA)
    await rota.fulfill({ json: verificacao() })
  })
}

/** A citação como o servidor a compõe, com o item previsto e o que ficou de fora. */
export const CITACAO_PCA = [
  "A presente contratação está prevista no Plano de Contratações Anual de 2026, nos seguintes itens:",
  // Em tabela, como o servidor passou a escrever (ADR-062 do back-end, §100).
  "Item do plano | Objeto | Quantidade prevista | Unidade | Valor estimado\n"
    + "2026-0142 | Papel A4 75 g/m2, resma com 500 folhas | 1200 | RESMA | R$ 28.800,00",
  "Os itens a seguir não constam do plano:",
  "- Cimento CP-II 50 kg.",
  "Quanto a eles, registra-se: [justificar a contratação não prevista no Plano de Contratações Anual].",
].join("\n\n")

const normasGerais = [
  {
    code: "LEI-14133-2021",
    kind: "LAW",
    kindLabel: "Lei",
    number: "14.133",
    publishedOn: "2021-04-01",
    title: "Lei de Licitações e Contratos Administrativos.",
    citation: "Lei nº 14.133, de 1º de abril de 2021",
    sourceUrl: "https://www.planalto.gov.br/ccivil_03/_ato2019-2022/2021/lei/l14133.htm",
    compiledOn: "2026-12-12",
    version: 1,
    characters: 267673,
  },
  {
    code: "DECRETO-12807-2025",
    kind: "DECREE",
    kindLabel: "Decreto",
    number: "12.807",
    publishedOn: "2025-12-29",
    title: "Atualiza os valores estabelecidos na Lei nº 14.133, de 1º de abril de 2021.",
    citation: "Decreto nº 12.807, de 29 de dezembro de 2025",
    sourceUrl: "https://www.planalto.gov.br/ccivil_03/_ato2023-2026/2025/decreto/d12807.htm",
    compiledOn: "2026-12-12",
    version: 1,
    characters: 1865,
  },
]

/**
 * O acervo do órgão vazio e as normas gerais da plataforma (ADR-098). Sem
 * argumento, a resposta é a do back-end anterior à ADR-099, sem os campos da
 * atualização; `daLei` acrescenta campos à Lei 14.133.
 */
export async function comNormasGerais(page: Page, daLei: Record<string, unknown> = {}) {
  await page.route("**/api/v1/regulations", (r) => r.fulfill({ json: [] }))
  await page.route("**/api/v1/general-regulations", (r) =>
    r.fulfill({ json: [{ ...normasGerais[0], ...daLei }, normasGerais[1]] }),
  )
}

/**
 * O documento do tipo pedido, com o código da seção que carrega o painel.
 *
 * <p>O painel é ligado por **código de seção** dentro do tipo — 9 no Contrato,
 * 12 no Edital —, e o fixture geral devolve as seções do ETP. Sem isto, a seção
 * da dotação simplesmente não existiria na trilha.
 */
export async function comDocumentoDe(
  page: Page,
  tipo: string,
  codigo: string,
  titulo: string,
  /** O que o servidor acrescenta depois das seções, lido a cada pedido. */
  depoisDasSecoes: () => unknown[] = () => [],
) {
  const secoes = new Map<string, string>()
  const documento = () => ({
    id: "5c4d3e2f-1111-4222-8333-444455556666",
    processId: processo.id,
    documentType: tipo,
    currentVersion: 0,
    finalized: false,
    progress: 0,
    canGenerate: false,
    sections: [
      {
        sectionCode: "1",
        position: 1,
        title: `Seção 1 do ${tipo}`,
        legalBasis: "Art. 25, caput, Lei 14.133/21",
        hint: "Demonstre o que a seção pede.",
        required: true,
        content: secoes.get("1") ?? "",
        dispensationJustification: null,
        resolved: false,
      },
      {
        sectionCode: codigo,
        position: 2,
        title: titulo,
        legalBasis: "Art. 150, Lei 14.133/21",
        hint: "Indique a dotação orçamentária que suportará a despesa.",
        required: true,
        content: secoes.get(codigo) ?? "",
        dispensationJustification: null,
        resolved: false,
      },
    ],
    pendingRequiredSections: [],
    silentGaps: [],
    body: depoisDasSecoes(),
  })
  await page.route(`${API}/procurement-processes/*/documents/*`, (rota) =>
    rota.fulfill({ json: documento() }),
  )
  await page.route(`${API}/procurement-processes/*/documents/*/sections/*`, async (rota) => {
    const corpo = rota.request().postDataJSON() as { content?: string }
    const alvo = new URL(rota.request().url()).pathname.split("/").pop() ?? "1"
    secoes.set(alvo, corpo.content ?? "")
    await rota.fulfill({ json: documento() })
  })
}

/** Na seção com texto, as formas de pedir à IA ficam no botão único (decisão 216). */
export async function melhorarComIa(page: Page, forma: "Completar" | "Melhorar a Redação" | "Gerar de Novo") {
  const botao = page.getByRole("button", { name: "Melhorar com IA" })
  await expect(botao).toBeEnabled()
  await botao.click()
  await page.getByRole("menuitem", { name: new RegExp(`^${forma}`) }).click()
}
