import { HttpResponse, http } from "msw"
import { afterEach, describe, expect, it, vi } from "vitest"

import { urlDaApi } from "@/lib/teste/handlers"
import { servidor } from "@/lib/teste/servidor-msw"

/** Os avisos sem IA do documento (ADR-115 do back-end), como a tela os lê e responde. */
async function cliente() {
  vi.resetModules()
  return import("@/lib/api/avisos-client")
}

afterEach(() => vi.resetModules())

const PROCESSO = "3f2b1a00-1111-4222-8333-444455556666"
const BASE = `${urlDaApi}/procurement-processes/${PROCESSO}/documents`

const TIPOS = [
  ["INTERNAL_PENDING", "pendencia"],
  ["UNFILLED_MARKER", "marcador"],
  ["REVOKED_FEDERAL_LAW", "lei_revogada"],
  ["REVOKED_ORGANIZATION_REGULATION", "norma_revogada"],
  ["OTHER_PROCESS_NUMBER", "outro_processo"],
  ["JURISPRUDENCE_OUTSIDE_COLLECTION", "acordao"],
  ["CHATBOT_TEXT", "chatbot"],
] as const

function aviso(kind: string, extra: Record<string, unknown> = {}) {
  return {
    key: `S1:${kind}:x`,
    kind,
    kindLabel: "Rótulo",
    pending: false,
    start: 0,
    end: 4,
    subject: "assunto",
    sentence: "A frase.",
    ...extra,
  }
}

describe("avisos do documento", () => {
  it("lê os avisos do texto com seção, apontamento e cada tipo, e os de coerência das duas origens", async () => {
    let rota = ""
    servidor.use(
      http.get(`${BASE}/:tipo/warnings`, ({ request }) => {
        rota = new URL(request.url).pathname
        return HttpResponse.json({
          warnings: [
            aviso("INTERNAL_PENDING", {
              pending: true,
              sectionCode: "3",
              sectionTitle: "Requisitos",
              findingId: "ap-1",
            }),
            aviso("UNFILLED_MARKER", { sectionCode: "4" }),
            ...TIPOS.slice(2).map(([kind]) => aviso(kind)),
          ],
          coherence: [
            {
              id: "c-1",
              datum: "MODALITY",
              datumLabel: "modalidade",
              oldText: "Pregão Eletrônico",
              newText: "Concorrência",
              sectionCode: "2",
              sectionTitle: "Fundamentação",
              sentence: "Adota-se o pregão eletrônico.",
              source: "PROCESS_DATA",
              createdAt: "2026-12-16T10:00:00Z",
            },
            {
              id: "c-2",
              datum: "LOT",
              datumLabel: "lote",
              oldText: "lote 3",
              sentence: "O lote 3 reúne os insumos.",
              source: "DOCUMENT_VERSION",
              sourceDocumentType: "ETP",
              sourceDocumentLabel: "ETP",
              sourceVersion: 2,
              createdAt: "2026-12-16T11:00:00Z",
            },
            {
              id: "c-3",
              datum: "LOT",
              datumLabel: "lote",
              oldText: "lote 1",
              sentence: "O lote 1.",
              source: "DOCUMENT_VERSION",
              sourceDocumentType: "TR",
              createdAt: "2026-12-16T11:00:00Z",
            },
          ],
          research: [
            { code: "PRELIMINARY_ESTIMATE", message: "O valor pode mudar.", legalBasis: "Lei 14.133/2021, art. 6º" },
          ],
        })
      }),
    )
    const { lerAvisosDoDocumento } = await cliente()

    const lidos = await lerAvisosDoDocumento(PROCESSO, "Cotação")

    expect(rota).toBe(`/api/v1/procurement-processes/${PROCESSO}/documents/COTACAO/warnings`)
    expect(lidos.avisos[0]).toEqual({
      chave: "S1:INTERNAL_PENDING:x",
      tipo: "pendencia",
      tipoRotulo: "Rótulo",
      vaiAoPainel: true,
      secao: { codigo: "3", titulo: "Requisitos" },
      assunto: "assunto",
      frase: "A frase.",
      apontamentoId: "ap-1",
    })
    // Código sem título fica só com o código; sem código, sem seção.
    expect(lidos.avisos[1]?.secao).toEqual({ codigo: "4" })
    expect(lidos.avisos[2]).not.toHaveProperty("secao")
    expect(lidos.avisos[2]).not.toHaveProperty("apontamentoId")
    expect(lidos.avisos.map((a) => a.tipo)).toEqual(TIPOS.map(([, tipo]) => tipo))
    expect(lidos.coerencia).toEqual([
      {
        id: "c-1",
        secao: { codigo: "2", titulo: "Fundamentação" },
        origem: { tipo: "cadastro" },
        dadoRotulo: "modalidade",
        antes: "Pregão Eletrônico",
        depois: "Concorrência",
        frase: "Adota-se o pregão eletrônico.",
        criadoEm: "2026-12-16T10:00:00Z",
      },
      {
        id: "c-2",
        origem: { tipo: "versao", documento: "ETP", versao: 2 },
        dadoRotulo: "lote",
        antes: "lote 3",
        frase: "O lote 3 reúne os insumos.",
        criadoEm: "2026-12-16T11:00:00Z",
      },
      {
        id: "c-3",
        // Sem rótulo nem número o contrato não chega, mas a tela não quebra.
        origem: { tipo: "versao", documento: "TR", versao: 0 },
        dadoRotulo: "lote",
        antes: "lote 1",
        frase: "O lote 1.",
        criadoEm: "2026-12-16T11:00:00Z",
      },
    ])
    expect(lidos.pesquisa).toEqual([
      { codigo: "PRELIMINARY_ESTIMATE", mensagem: "O valor pode mudar.", fundamento: "Lei 14.133/2021, art. 6º" },
    ])
  })

  it("o servidor de antes, sem os avisos da pesquisa, não quebra a tela", async () => {
    servidor.use(http.get(`${BASE}/:tipo/warnings`, () => HttpResponse.json({ warnings: [], coherence: [] })))
    const { lerAvisosDoDocumento } = await cliente()
    expect(await lerAvisosDoDocumento(PROCESSO, "Edital")).toEqual({ avisos: [], coerencia: [], pesquisa: [], escolhas: [] })
  })

  it("dá ciência do aviso e da coerência, com a chave e o id no caminho", async () => {
    const pedidos: string[] = []
    servidor.use(
      http.post(`${BASE}/ETP/warnings/:chave/acknowledge`, ({ request }) => {
        pedidos.push(new URL(request.url).pathname)
        return new HttpResponse(null, { status: 204 })
      }),
      http.post(`${BASE}/TR/coherence-notices/:id/acknowledge`, ({ request }) => {
        pedidos.push(new URL(request.url).pathname)
        return new HttpResponse(null, { status: 204 })
      }),
    )
    const { darCienciaDoAviso, darCienciaDaCoerencia } = await cliente()

    await darCienciaDoAviso(PROCESSO, "ETP", "S1:INTERNAL_PENDING:a/b")
    await darCienciaDaCoerencia(PROCESSO, "TR", "c-1")

    expect(pedidos).toEqual([
      `/api/v1/procurement-processes/${PROCESSO}/documents/ETP/warnings/S1%3AINTERNAL_PENDING%3Aa%2Fb/acknowledge`,
      `/api/v1/procurement-processes/${PROCESSO}/documents/TR/coherence-notices/c-1/acknowledge`,
    ])
  })

  it("levar ao painel devolve o apontamento de origem Aviso", async () => {
    servidor.use(
      http.post(`${BASE}/EDITAL/warnings/:chave/finding`, () =>
        HttpResponse.json(
          {
            id: "ap-9",
            manifestationId: "m-int",
            position: 1,
            summary: "Verificar com o setor.",
            excerpt: "Verificar com o setor.",
            sourceRevision: 1,
            targetDocument: "EDITAL",
            conditionsProgress: false,
            origin: "WARNING",
            status: "OPEN",
            statusLabel: "Aberto",
            version: 0,
            recordedBy: "Ana Souza",
            recordedAt: "2026-12-16T12:00:00Z",
          },
          { status: 201 },
        ),
      ),
    )
    const { levarAvisoAoPainel } = await cliente()

    const apontamento = await levarAvisoAoPainel(PROCESSO, "Edital", "S1:INTERNAL_PENDING:x")

    expect(apontamento).toMatchObject({ id: "ap-9", origem: "aviso", documentoAlvo: "Edital" })
  })

  it("o erro do servidor chega como mensagem", async () => {
    servidor.use(
      http.post(`${BASE}/ETP/warnings/:chave/finding`, () =>
        HttpResponse.json(
          { type: "about:blank", title: "Conflito", status: 409, detail: "O aviso já está no painel." },
          { status: 409 },
        ),
      ),
    )
    const { levarAvisoAoPainel } = await cliente()

    await expect(levarAvisoAoPainel(PROCESSO, "ETP", "k")).rejects.toThrow("O aviso já está no painel.")
  })

  it("lê o texto que contraria a escolha do processo, com e sem seção (§213)", async () => {
    servidor.use(
      http.get(`${BASE}/EDITAL/warnings`, () =>
        HttpResponse.json({
          warnings: [], coherence: [], research: [],
          choices: [
            { code: "DISPUTE_MODE", message: "O texto diz fechado.", sectionCode: "4", sectionTitle: "Disputa" },
            { code: "ANNUAL_PLAN", message: "O texto diz fora do plano." },
          ],
        }),
      ),
    )
    const { lerAvisosDoDocumento } = await cliente()
    expect((await lerAvisosDoDocumento(PROCESSO, "Edital")).escolhas).toEqual([
      { codigo: "DISPUTE_MODE", mensagem: "O texto diz fechado.", secao: { codigo: "4", titulo: "Disputa" } },
      { codigo: "ANNUAL_PLAN", mensagem: "O texto diz fora do plano." },
    ])
  })
})
