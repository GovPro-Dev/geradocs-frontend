import type { Page } from "@playwright/test"

import { comProcessoEDocumento, comSessao, processo } from "./api"

/**
 * O dublê da conferência da divisão (ADR-129 do back-end): o ETP feito fora,
 * com preâmbulo, um bloco achado e um sem seção.
 */
const API = "**/api/v1"

const TEXTO = [
  "PREFEITURA MUNICIPAL DE TESTE",
  "Contato: compras@teste.gov.br",
  "1. DESCRIÇÃO DA NECESSIDADE",
  "A merenda escolar precisa de reposição.",
  "5. DO FORO",
  "Fica eleito o foro da comarca.",
].join("\n")

function inicio(trecho: string) {
  return TEXTO.indexOf(trecho)
}

const propostaApi = {
  documentType: "ETP",
  revision: 1,
  structureTitle: "Estudo Técnico Preliminar",
  text: TEXTO,
  sections: [],
  segments: [
    { kind: "UNPLACED", start: 0, end: inicio("1. DESCRIÇÃO"), block: 0, reason: "PREAMBLE" },
    {
      kind: "SECTION",
      start: inicio("1. DESCRIÇÃO"),
      end: inicio("5. DO FORO"),
      block: 1,
      heading: "1. DESCRIÇÃO DA NECESSIDADE",
      sectionCode: "1",
    },
    { kind: "UNPLACED", start: inicio("5. DO FORO"), end: TEXTO.length, block: 2, heading: "5. DO FORO", reason: "NO_SECTION" },
  ],
  documentSections: [
    { code: "1", title: "Seção 1 do ETP", anchor: true, written: false },
    { code: "2", title: "Seção 2 do ETP", anchor: true, written: false },
  ],
  // Os avisos sem IA da versão 0 (ADR-115): o original limpo não tem nenhum.
  warnings: [],
}

/** O ETP depois da confirmação, como o servidor o devolve. */
const documentoDividido = {
  id: "5c4d3e2f-1111-4222-8333-444455556666",
  processId: processo.id,
  documentType: "ETP",
  currentVersion: 0,
  finalized: false,
  progress: 50,
  canGenerate: true,
  sections: [
    {
      sectionCode: "1",
      position: 1,
      title: "Seção 1 do ETP",
      legalBasis: "Art. 18, § 1º, 1, Lei 14.133/21",
      hint: "Demonstre o que a seção pede.",
      required: true,
      content: "A merenda escolar precisa de reposição.",
      resolved: true,
    },
  ],
  pendingRequiredSections: [],
  silentGaps: [],
  body: [],
}

export async function naConferencia(page: Page) {
  await comSessao(page)
  await comProcessoEDocumento(page)
  await page.route(`${API}/procurement-processes/*/external-documents`, (r) =>
    r.fulfill({
      json: [
        {
          documentType: "ETP",
          revision: 1,
          current: true,
          fileName: "etp.docx",
          mediaType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
          byteSize: 20_480,
          sha256: "0123456789abcdef".repeat(4),
          textAvailable: true,
          attachedBy: "Maria Costa Andrade",
          attachedAt: "2026-12-13T01:30:00Z",
        },
      ],
    }),
  )
  const confirmacoes: unknown[] = []
  await page.route(`${API}/procurement-processes/*/documents/ETP/external-versions/1/segmentation`, async (r) => {
    if (r.request().method() === "POST") return r.fulfill({ json: propostaApi })
    confirmacoes.push(r.request().postDataJSON())
    // O editor abre com o documento que a confirmação devolve.
    return r.fulfill({ json: documentoDividido })
  })
  return confirmacoes
}


/** O começo da linha do contato no preâmbulo: o corte que a IA sugere (ADR-110 do back-end). */
export const CORTE_DO_CONTATO = inicio("Contato:")

/**
 * A IA ligada, com saldo, e o dublê da sugestão: a prévia mostra o e-mail que
 * a máscara tira; a sugestão corta o preâmbulo e põe o foro na seção 2.
 */
export async function comIaNaDivisao(page: Page) {
  await page.route(`${API}/ai/status`, (r) => r.fulfill({ json: { available: true } }))
  await page.route(`${API}/organizations/*/ai-budget`, (r) =>
    r.fulfill({ json: { defined: true, available: true, limitAmount: 100, spentAmount: 1, remainingAmount: 99 } }),
  )
  const rotaDaIa = `${API}/procurement-processes/*/documents/ETP/external-versions/1/segmentation/ai`
  await page.route(`${rotaDaIa}/preview`, (r) =>
    r.fulfill({
      json: {
        revision: 1,
        calls: 1,
        maxCalls: 3,
        maxCallLength: 60000,
        blocks: [
          {
            block: 0,
            start: 0,
            end: inicio("1. DESCRIÇÃO"),
            length: 50,
            detections: [{ kind: "EMAIL", value: "compras@teste.gov.br" }],
          },
          { block: 2, heading: "5. DO FORO", start: inicio("5. DO FORO"), end: TEXTO.length, length: 41, detections: [] },
        ],
        leftOut: [],
      },
    }),
  )
  const envios: unknown[] = []
  await page.route(`${rotaDaIa}/suggestions`, (r) => {
    envios.push(r.request().postDataJSON())
    return r.fulfill({
      json: {
        revision: 1,
        suggestions: [
          { block: 0, destination: "OUT", reason: "Cabeçalho do órgão." },
          { block: 0, start: CORTE_DO_CONTATO, destination: "OUT", reason: "Contato de quem assina." },
          { block: 2, destination: "SECTION", sectionCode: "2", reason: "Cláusula de foro." },
        ],
        sent: [0, 2],
        leftOut: [],
        truncated: [],
        unplaced: [],
      },
    })
  })
  return envios
}
