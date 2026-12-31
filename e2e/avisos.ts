import type { Page } from "@playwright/test"

import { comProcessoEDocumento, comSessao, processo } from "./api"

/**
 * O ETP com uma pendência no texto e um aviso de coerência na seção 1
 * (ADR-115 do back-end). Levar ao painel e dar ciência mudam o que a próxima
 * leitura devolve, como no servidor.
 */
const API = "**/api/v1"
const TEXTO = "Adota-se o pregão eletrônico. Verificar com o setor de compras."

const documento = {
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
      content: TEXTO,
      dispensationJustification: null,
      resolved: true,
    },
  ],
  pendingRequiredSections: [],
  silentGaps: [],
  body: [{ sectionCode: "1", title: "Seção 1 do ETP", text: TEXTO, dispensed: false }],
}

const PENDENCIA = {
  key: "1:INTERNAL_PENDING:abc",
  kind: "INTERNAL_PENDING",
  kindLabel: "Pendência interna",
  pending: true,
  sectionCode: "1",
  sectionTitle: "Seção 1 do ETP",
  start: 30,
  end: 38,
  subject: "Verificar",
  sentence: "Verificar com o setor de compras.",
}

const COERENCIA = {
  id: "7e6d5c4b-1111-4222-8333-444455556666",
  datum: "MODALITY",
  datumLabel: "modalidade",
  oldText: "Pregão Eletrônico",
  newText: "Concorrência",
  sectionCode: "1",
  sectionTitle: "Seção 1 do ETP",
  sentence: "Adota-se o pregão eletrônico.",
  source: "PROCESS_DATA",
  createdAt: "2026-12-16T10:00:00Z",
}

const PESQUISA = {
  code: "PRELIMINARY_ESTIMATE",
  message: "A estimativa vem de preços que a conclusão da Cotação ainda não confirmou, e o valor pode mudar.",
  legalBasis: "Lei 14.133/2021, art. 6º, XXIII, i",
}

export async function comAvisos(page: Page) {
  await comSessao(page)
  await comProcessoEDocumento(page)
  const estado = { levado: false, ciente: false, pedidos: [] as string[] }
  await page.route(`${API}/procurement-processes/*/documents/*`, (r) => r.fulfill({ json: documento }))
  await page.route(`${API}/procurement-processes/*/documents/*/warnings`, (r) =>
    r.fulfill({
      json: {
        warnings: [estado.levado ? { ...PENDENCIA, findingId: "ap-1" } : PENDENCIA],
        coherence: estado.ciente ? [] : [COERENCIA],
        research: [PESQUISA],
      },
    }),
  )
  await page.route(`${API}/procurement-processes/*/documents/*/warnings/*/finding`, async (r) => {
    estado.pedidos.push(`${r.request().method()} ${new URL(r.request().url()).pathname}`)
    estado.levado = true
    await r.fulfill({
      status: 201,
      json: {
        id: "ap-1",
        manifestationId: "m-int",
        position: 1,
        summary: PENDENCIA.sentence,
        excerpt: PENDENCIA.sentence,
        sourceRevision: 1,
        targetDocument: "ETP",
        targetSectionCode: "1",
        targetSectionTitle: "Seção 1 do ETP",
        conditionsProgress: false,
        origin: "WARNING",
        status: "OPEN",
        statusLabel: "Aberto",
        version: 0,
        recordedBy: "Ana Souza",
        recordedAt: "2026-12-16T12:00:00Z",
      },
    })
  })
  await page.route(`${API}/procurement-processes/*/documents/*/coherence-notices/*/acknowledge`, async (r) => {
    estado.pedidos.push(`${r.request().method()} ${new URL(r.request().url()).pathname}`)
    estado.ciente = true
    await r.fulfill({ status: 204, body: "" })
  })
  return estado
}

