import { HttpResponse, http } from "msw"

import {
  autenticacao,
  documentoApi,
  geracaoApi,
  normasGeraisApi,
  processoApi,
  sessaoServidor,
} from "@/lib/teste/fixtures-api"

const API = "http://localhost:8080/api/v1"

/** A conferência da pesquisa de preços sem nada a resolver, pela IN 65 (§172). */
export const conferenciaNeutraApi = {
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
  findings: [],
  ceilings: [],
}

/** A análise dos caminhos quando o texto não sugere o tipo: nada a conferir. */
export const semCaminhos = {
  kind: null,
  kindSuggested: false,
  soleSupplier: null,
  kinds: [
    { code: "PURCHASE", label: "Compra de bens" },
    { code: "WORKS", label: "Obra" },
    { code: "DISPOSAL", label: "Venda ou outra alienação de bens do órgão" },
  ],
  questions: [],
  paths: [],
  checks: [],
  recommended: null,
}

/** Caminho feliz. Cada teste sobrescreve o que precisa com `servidor.use`. */
/** O quadro do caminho do processo novo: sem publicação, sem rodada, sem valor citado. */
export const quadroVazioApi = {
  phase: { signs: [], bidders: false },
  timing: { openedOn: "2026-12-01", ageInDays: 16, crossedFiscalYear: false },
  rounds: { manifestations: [], returned: [], modalityQuestioned: [] },
  reach: { open: 0, conditioning: 0, targets: [], economicTopics: [] },
  values: { registered: 12500, cited: [], diverge: false },
}

/** "Avaliar caminho" do processo novo: os três caminhos, sem item aberto, sem avaliação nem escolha. */
export const caminhosVaziosApi = {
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

export const handlers = [
  http.post(`${API}/auth/login`, () => HttpResponse.json(autenticacao)),
  http.post(`${API}/auth/refresh`, () => HttpResponse.json(autenticacao)),
  http.post(`${API}/auth/logout`, () => new HttpResponse(null, { status: 204 })),
  http.get(`${API}/me`, () => HttpResponse.json(sessaoServidor)),
  http.get(`${API}/general-regulations`, () => HttpResponse.json(normasGeraisApi)),
  http.post(`${API}/auth/password-recovery`, () => new HttpResponse(null, { status: 202 })),
  http.post(`${API}/auth/password-reset`, () => new HttpResponse(null, { status: 204 })),

  // Sem modelo de IA, que é o padrão da instalação e o que roda hoje. Um teste
  // que queira o contrário troca este handler — mas o caminho feliz é a
  // plataforma inteira funcionando sem assistência nenhuma (ADR-029).
  http.get(`${API}/ai/status`, () => HttpResponse.json({ available: false })),
  // O teto de IA da entidade (ADR-064): no caminho feliz, definido e com saldo.
  // Um teste do aviso o troca por `sem teto` ou `esgotado`.
  http.get(`${API}/organizations/:id/ai-budget`, () =>
    HttpResponse.json({
      period: "2026-11",
      limitAmount: 100,
      spentAmount: 0,
      remainingAmount: 100,
      defined: true,
      available: true,
    }),
  ),

  // O espaço dos documentos de fora do órgão (ADR-106): no caminho feliz, o
  // padrão de 100 MB, vazio. Um teste do aviso o troca por cheio ou desligado.
  http.get(`${API}/organizations/:id/external-storage`, () =>
    HttpResponse.json({ limitBytes: 104857600, usedBytes: 0, remainingBytes: 104857600, defined: false }),
  ),

  // O aproveitamento da IA da entidade (ADR-071): no caminho feliz, ainda sem proposta decidida.
  http.get(`${API}/organizations/:id/ai-proposals/summary`, () =>
    HttpResponse.json({
      month: "2026-11",
      pending: 0,
      acceptedAsIs: 0,
      acceptedEdited: 0,
      rejected: 0,
      superseded: 0,
      decided: 0,
    }),
  ),

  // Processos e elaboração de documento — o caminho feliz. Cada teste
  // sobrescreve o que precisa com `servidor.use`.
  http.get(`${API}/procurement-processes/:id`, () => HttpResponse.json(processoApi)),
  // Sem pesquisa de preços, o preço de referência vem vazio (§166); o teste que precisa dele o troca.
  http.get(`${API}/procurement-processes/:id/price-reference`, () =>
    HttpResponse.json({ items: [], total: 0, complete: false, preliminary: false }),
  ),
  // O valor da contratação (§175): sem pesquisa, vale o declarado no processo do caminho feliz.
  http.get(`${API}/procurement-processes/:id/contract-value`, () =>
    HttpResponse.json({
      amount: processoApi.estimatedValue,
      source: "DECLARED",
      declared: processoApi.estimatedValue,
      declaredDiffers: false,
      preliminary: false,
    }),
  ),
  http.get(`${API}/procurement-processes/:id/instrument-decisions`, () => HttpResponse.json({})),
  http.get(`${API}/procurement-processes/:id/confidential-budget`, () => HttpResponse.json({ confidential: false })),
  http.get(`${API}/procurement-processes/:id/market-examples`, () => HttpResponse.json({ count: 0, text: "" })),
  // A conferência da pesquisa de preços (§172): sem nada a resolver, pela IN 65. O teste que precisa de
  // achado a troca (lib/teste/conferencia-da-pesquisa.ts).
  http.get(`${API}/procurement-processes/:id/price-research/compliance`, () =>
    HttpResponse.json(conferenciaNeutraApi),
  ),
  // A pesquisa direta com fornecedores (§174): sem pedido de cotação.
  http.get(`${API}/procurement-processes/:id/price-research/supplier-requests`, () => HttpResponse.json([])),
  // As buscas de preço já feitas (§199): nenhuma.
  http.get(`${API}/procurement-processes/:id/price-research/searches`, () => HttpResponse.json({ searches: [] })),
  http.get(`${API}/price-search/research-norm`, () =>
    HttpResponse.json({ configured: null, effective: conferenciaNeutraApi.norm }),
  ),
  http.patch(`${API}/procurement-processes/:id`, () => HttpResponse.json(processoApi)),
  http.get(`${API}/procurement-processes/:id/documents/:tipo`, () => HttpResponse.json(documentoApi)),
  // A análise dos caminhos (ADR-197) sem tipo sugerido: nenhum caminho, nenhuma conferência.
  http.post(`${API}/procurement-paths`, () => HttpResponse.json(semCaminhos)),
  http.post(`${API}/procurement-paths/kind-suggestion`, () => HttpResponse.json({ kind: null, source: "NONE" })),
  http.get(`${API}/procurement-processes/:id/documents/:tipo/review`, () =>
    HttpResponse.json({ reviewedAt: null, points: [], sections: [] }),
  ),
  http.get(`${API}/procurement-processes/:id/etp-review`, () =>
    HttpResponse.json({ reviewedAt: null, points: [], sections: [] }),
  ),
  http.put(
    `${API}/procurement-processes/:id/documents/:tipo/sections/:secao`,
    () => HttpResponse.json(documentoApi),
  ),
  http.post(
    `${API}/procurement-processes/:id/documents/:tipo/sections/:secao/generate`,
    () => HttpResponse.json({ text: "Texto proposto pelo servidor." }),
  ),
  http.post(
    `${API}/procurement-processes/:id/documents/:tipo/finalize`,
    () => HttpResponse.json({ ...documentoApi, finalized: true, currentVersion: 1 }),
  ),
  http.get(`${API}/procurement-processes/:id/documents/:tipo/versions`, () =>
    HttpResponse.json([]),
  ),
  // O documento sem versão 0 feita fora: a etapa final e a errata perguntam
  // sempre, e o caso comum não pede escolha (ADR-109 do back-end).
  http.get(`${API}/procurement-processes/:id/documents/:tipo/version-zero`, () =>
    HttpResponse.json({
      revision: null,
      pieceNumber: null,
      choiceRequired: false,
      incorporationBlockedReason: null,
      differences: [],
      errataAvailable: false,
      pagesAvailable: false,
    }),
  ),
  // A impressão do arquivo, desde o 11.1: gerar um documento passa por aqui, e
  // sem a rota toda geração no teste falharia por rota ausente.
  http.post(`${API}/procurement-processes/:id/documents/:tipo/generations`, () =>
    HttpResponse.json(geracaoApi),
  ),
  // Acervo vazio: o caminho feliz é o processo que ainda não gerou nada. Quem
  // precisa de documento gerado — a troca de modalidade, por exemplo — declara
  // o seu com `servidor.use`.
  http.get(`${API}/generated-documents`, () => HttpResponse.json([])),

  http.get(`${API}/procurement-processes/:id/documents/:tipo/generations`, () =>
    HttpResponse.json([geracaoApi]),
  ),
  // Nenhum fato nos autos e nenhuma conferência (ADR-113 do back-end): a lista
  // de apontamentos lê isto sempre. Quem testa a conferência declara a sua.
  http.get(`${API}/procurement-processes/:id/manifestations/:m/check`, () =>
    HttpResponse.json({ findings: [], checked: [], notChecked: [], calls: 0 }),
  ),
  // Nenhum despacho de resposta confirmado (ADR-118 do back-end): a manifestação
  // aberta lê isto sempre. Quem testa o despacho declara o seu.
  http.get(`${API}/procurement-processes/:id/manifestations/:m/responses`, () => HttpResponse.json([])),
  // Os despachos que podem abrir a juntada (ADR-120): nenhum confirmado é o caminho comum.
  http.get(`${API}/procurement-processes/:id/bundle/responses`, () => HttpResponse.json([])),
  // Nenhum apontamento para o documento (ADR-114 do back-end): o editor e a
  // etapa final leem isto sempre. Quem testa o atendimento declara o seu.
  http.get(`${API}/procurement-processes/:id/documents/:tipo/findings`, () => HttpResponse.json({ findings: [] })),
  // O quadro do caminho (ADR-121 do back-end): o processo novo, sem manifestação.
  // Quem testa o quadro declara o seu.
  http.get(`${API}/procurement-processes/:id/path-board`, () => HttpResponse.json(quadroVazioApi)),
  // "Avaliar caminho" (ADR-122 do back-end): o do processo novo. Quem testa a avaliação declara a sua.
  http.get(`${API}/procurement-processes/:id/path-assessment`, () => HttpResponse.json(caminhosVaziosApi)),
  // Nenhum despacho de sugestão de arquivamento (ADR-123 do back-end). Quem testa o despacho declara o seu.
  http.get(`${API}/procurement-processes/:id/archive-suggestions`, () => HttpResponse.json([])),
  // Os avisos sem IA (ADR-115 do back-end): por padrão, nenhum.
  http.get(`${API}/procurement-processes/:id/documents/:tipo/warnings`, () =>
    HttpResponse.json({ warnings: [], coherence: [], research: [] }),
  ),
  // O texto de outros documentos na seção (ADR-163 do back-end): por padrão, nada a trazer nem mudado.
  http.get(`${API}/procurement-processes/:id/documents/:tipo/sections/:secao/reuse`, () => HttpResponse.json([])),
  http.get(`${API}/procurement-processes/:id/check`, () => HttpResponse.json([])),
  http.get(`${API}/procurement-processes/:id/documents/:tipo/reuse-changes`, () => HttpResponse.json([])),
  // Os contextos da contratação (ADR-061): nenhum confirmado. O edital e o aviso perguntam na etapa final (§199).
  http.get(`${API}/procurement-processes/:id/contracting-contexts`, () =>
    HttpResponse.json({ catalogVersion: "2026-11", contexts: [], natures: [] }),
  ),
  // As condições da compra que os documentos já dizem (§180): nenhum documento disse nada.
  http.get(`${API}/procurement-processes/:id/purchase-conditions`, () => HttpResponse.json([])),
  // As alternativas de mercado do ETP (§181): por padrão, nenhuma. Quem testa a solução escolhida declara a sua.
  http.get(`${API}/procurement-processes/:id/market-alternatives`, () => HttpResponse.json([])),
  // As alternativas que saíram de uma compra do PNCP e os CNPJs do órgão (§182): por padrão, nenhum.
  http.get(`${API}/procurement-processes/:id/alternative-sources`, () => HttpResponse.json([])),
  // As contratações ligadas a cada alternativa (§199): por padrão, nenhuma.
  http.get(`${API}/procurement-processes/:id/alternative-prices`, () => HttpResponse.json([])),
  http.get(`${API}/price-search/own-buyers`, () => HttpResponse.json({ buyers: [], suggestions: [], max: 60 })),
]

export const urlDaApi = API

