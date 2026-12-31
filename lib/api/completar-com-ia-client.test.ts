import { HttpResponse, http } from "msw"
import { afterEach, describe, expect, it, vi } from "vitest"

import type { FonteDaIa } from "@/lib/dominio"
import { urlDaApi } from "@/lib/teste/handlers"
import { servidor } from "@/lib/teste/servidor-msw"

/** O "Completar com IA" da incorporação (ADR-144 do back-end, §161), como a tela o pede e lê. */
async function cliente() {
  vi.resetModules()
  return import("@/lib/api/completar-com-ia-client")
}

afterEach(() => vi.resetModules())

const PREVIA = `${urlDaApi}/external-readings/ai-completion/preview`
const ENVIO = `${urlDaApi}/external-readings/ai-completion`
const LEITURA = "0b1e5f8a-2c3d-4e5f-8a9b-0c1d2e3f4a5b"

const FONTES: FonteDaIa[] = [
  { lista: "Tipo", tipo: "Cotação", revisao: 2, vigente: true, nome: "cotacao.pdf", texto: "COTAÇÃO" },
  { lista: "Tipo", tipo: "TR", revisao: 1, vigente: false, nome: "tr-v1.pdf", texto: "TR antigo" },
  { lista: "DFD", nome: "dfd.pdf", texto: "DFD" },
  { lista: "Outras", especie: "Certidão", nome: "Certidão negativa", texto: "" },
]

const RESPOSTA = {
  documents: [
    { origin: "Cotação, revisão 2 (vigente)", sending: "FULL", characters: 7 },
    { origin: "DFD «dfd.pdf»", sending: "CUT", characters: 3 },
    { origin: "Certidão «Certidão negativa»", sending: "LEFT_OUT", characters: 0 },
    { origin: "TR, revisão 1 (anterior)", sending: "PREVIOUS", characters: 0 },
    { origin: "Edital, revisão 1 (vigente)", sending: "NO_TEXT", characters: 0 },
  ],
  characters: 10,
  masked: [{ marker: "[CPF]", count: 2 }],
  missing: [],
  suggestions: [],
  conflicts: [],
  warnings: [{ kind: "CONFIDENTIAL_BUDGET", origin: "TR", excerpt: "orçamento sigiloso" }],
}

const PREVIA_ESPERADA = {
  arquivos: [
    { origem: "Cotação, revisão 2 (vigente)", envio: "inteiro", caracteres: 7 },
    { origem: "DFD «dfd.pdf»", envio: "cortado", caracteres: 3 },
    { origem: "Certidão «Certidão negativa»", envio: "fora", caracteres: 0 },
    { origem: "TR, revisão 1 (anterior)", envio: "anterior", caracteres: 0 },
    { origem: "Edital, revisão 1 (vigente)", envio: "sem-texto", caracteres: 0 },
  ],
  caracteres: 10,
  mascarados: [{ marcador: "[CPF]", quantidade: 2 }],
  sigilosos: [{ origem: "TR", trecho: "orçamento sigiloso" }],
}

describe("previaDoCompletar", () => {
  it("manda cada arquivo com o tipo e a espécie do contrato, sem ciência, e traduz o envio", async () => {
    let corpo: unknown = null
    servidor.use(
      http.post(PREVIA, async ({ request }) => {
        corpo = await request.json()
        return HttpResponse.json(RESPOSTA)
      }),
    )
    const { previaDoCompletar } = await cliente()

    const previa = await previaDoCompletar({ fontes: FONTES, campos: ["secretaria", "valorRef", "naturezaDoObjeto"], modalidade: "Concorrência" })

    expect(corpo).toEqual({
      acknowledged: false,
      documents: [
        { kind: "DOCUMENT", type: "COTACAO", revision: 2, current: true, name: "cotacao.pdf", text: "COTAÇÃO" },
        { kind: "DOCUMENT", type: "TR", revision: 1, current: false, name: "tr-v1.pdf", text: "TR antigo" },
        { kind: "DFD", current: true, name: "dfd.pdf", text: "DFD" },
        { kind: "OTHER_PIECE", pieceKind: "CERTIFICATE", current: true, name: "Certidão negativa", text: "" },
      ],
      fields: ["DEPARTMENT", "ESTIMATED_VALUE", "NATURE"],
      modality: "COMPETITION",
    })
    expect(previa).toEqual(PREVIA_ESPERADA)
  })
})

describe("completarComIa", () => {
  it("manda o código e a ciência, e traz as sugestões e os que faltaram com o campo da tela", async () => {
    let corpo: Record<string, unknown> | null = null
    servidor.use(
      http.post(ENVIO, async ({ request }) => {
        corpo = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({
          ...RESPOSTA,
          readingId: LEITURA,
          suggestions: [
            { field: "PROCESS_NUMBER", value: "4521/2025", display: "4521/2025", origin: "TR", excerpt: "Nº 004521/2025" },
            { field: "DEMAND_OBJECT", value: "Papel", display: "Papel", origin: "TR", excerpt: "OBJETO: Papel" },
            { field: "DESCRIPTION", value: "Papel A4", display: "Papel A4", origin: "TR", excerpt: "OBJETO: Papel A4" },
            { field: "LEGAL_BASIS", value: "Art. 75", display: "Art. 75", origin: "TR", excerpt: "art. 75, II" },
          ],
          missing: ["DEPARTMENT", "ESTIMATED_VALUE", "NATURE"],
          conflicts: [{ field: "ESTIMATED_VALUE", options: [{ value: "10.00", origin: "TR", excerpt: "R$ 10,00" }] }],
        })
      }),
    )
    const { completarComIa } = await cliente()

    const resultado = await completarComIa({
      fontes: FONTES.slice(2, 3),
      campos: ["numeroNoOrgao", "objetoDemanda", "objeto", "fundamento"],
      leitura: LEITURA,
      ciencia: true,
    })

    expect(corpo).toMatchObject({ acknowledged: true, readingId: LEITURA })
    expect(resultado).toEqual({
      ...PREVIA_ESPERADA,
      leitura: LEITURA,
      sugestoes: [
        { campo: "numeroNoOrgao", valor: "4521/2025", exibicao: "4521/2025", origem: "TR", trecho: "Nº 004521/2025" },
        { campo: "objetoDemanda", valor: "Papel", exibicao: "Papel", origem: "TR", trecho: "OBJETO: Papel" },
        { campo: "objeto", valor: "Papel A4", exibicao: "Papel A4", origem: "TR", trecho: "OBJETO: Papel A4" },
        { campo: "fundamento", valor: "Art. 75", exibicao: "Art. 75", origem: "TR", trecho: "art. 75, II" },
      ],
      faltaram: ["secretaria", "valorRef", "naturezaDoObjeto"],
      divergencias: [{ campo: "valorRef", opcoes: [{ valor: "10.00", origem: "TR", trecho: "R$ 10,00" }] }],
    })
  })

  it("sem o código na resposta, fica o que a tela mandou; a recusa do servidor vira o erro dele", async () => {
    servidor.use(http.post(ENVIO, () => HttpResponse.json(RESPOSTA)))
    const { completarComIa } = await cliente()
    expect((await completarComIa({ fontes: FONTES, campos: ["objeto"], leitura: LEITURA, ciencia: true })).leitura).toBe(
      LEITURA,
    )

    servidor.use(
      http.post(ENVIO, () =>
        HttpResponse.json(
          { title: "Regra", status: 400, detail: "Confirme a ciência de que o texto dos documentos será processado." },
          { status: 400, headers: { "Content-Type": "application/problem+json" } },
        ),
      ),
    )
    await expect(completarComIa({ fontes: FONTES, campos: ["objeto"], leitura: LEITURA, ciencia: false })).rejects.toThrow(
      "Confirme a ciência",
    )
  })
})

describe("registrarCompletarComIa", () => {
  it("manda o código e os campos que ficaram", async () => {
    let corpo: unknown = null
    servidor.use(
      http.post(`${urlDaApi}/procurement-processes/p-1/ai-completion`, async ({ request }) => {
        corpo = await request.json()
        return new HttpResponse(null, { status: 204 })
      }),
    )
    const { registrarCompletarComIa } = await cliente()

    await registrarCompletarComIa("p-1", LEITURA, ["valorRef", "secretaria"])

    expect(corpo).toEqual({ readingId: LEITURA, fields: ["ESTIMATED_VALUE", "DEPARTMENT"] })
  })
})
