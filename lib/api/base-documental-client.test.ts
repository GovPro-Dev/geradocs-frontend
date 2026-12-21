import { HttpResponse, http } from "msw"
import { afterEach, describe, expect, it, vi } from "vitest"

import { urlDaApi } from "@/lib/teste/handlers"
import { servidor } from "@/lib/teste/servidor-msw"

/** A base documental do processo (ADR-143 do back-end), como a tela a lê, busca, dá ciência e baixa. */
async function cliente() {
  vi.resetModules()
  return import("@/lib/api/base-documental-client")
}

afterEach(() => vi.resetModules())

const PROCESSO = "3f2b1a00-1111-4222-8333-444455556666"
const PECA = "7c1d2e3f-0000-4000-8000-000000000009"
const DFD = "7c1d2e3f-0000-4000-8000-00000000000d"
const ROTA = `${urlDaApi}/procurement-processes/${PROCESSO}/documentary-base`

const versaoApi = {
  key: "EXTERNAL_VERSION:TR:3",
  kind: "EXTERNAL_VERSION",
  origin: "TR, revisão 3 (vigente)",
  historical: false,
  textAvailable: true,
  fileName: "tr-r3.pdf",
  mediaType: "application/pdf",
  byteSize: 1024,
  documentType: "TR",
  revision: 3,
} as const

const anteriorApi = {
  ...versaoApi,
  key: "EXTERNAL_VERSION:TR:1",
  origin: "TR, revisão 1",
  historical: true,
  fileName: "tr-r1.docx",
  mediaType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  revision: 1,
} as const

const pecaApi = {
  key: `OTHER_PIECE:${PECA}`,
  kind: "OTHER_PIECE",
  origin: "Parecer: Parecer jurídico",
  historical: false,
  textAvailable: false,
  fileName: "parecer.xlsx",
  mediaType: "application/vnd.ms-excel",
  byteSize: 2048,
  pieceId: PECA,
} as const

const dfdApi = {
  key: `DFD_FILE:${DFD}:2`,
  kind: "DFD_FILE",
  origin: "DFD, arquivo 2",
  historical: false,
  textAvailable: true,
  fileName: "dfd.pdf",
  mediaType: "application/pdf",
  byteSize: 512,
  dfdId: DFD,
  dfdVersion: 2,
} as const

const baseApi = {
  documents: [versaoApi, anteriorApi, pecaApi, dfdApi],
  token: "abc123",
  acknowledgementRequired: true,
}

describe("ler a base documental", () => {
  it("traduz cada espécie, o histórico, o formato e o que o download pede", async () => {
    servidor.use(http.get(ROTA, () => HttpResponse.json(baseApi)))
    const { obterBaseDocumental } = await cliente()

    const base = await obterBaseDocumental(PROCESSO)

    expect(base.codigo).toBe("abc123")
    expect(base.cienciaPendente).toBe(true)
    expect(base).not.toHaveProperty("cienteEm")
    expect(base).not.toHaveProperty("cientePor")
    expect(base.documentos).toEqual([
      {
        chave: "EXTERNAL_VERSION:TR:3",
        especie: "versao-externa",
        origem: "TR, revisão 3 (vigente)",
        historico: false,
        temTexto: true,
        nomeDoArquivo: "tr-r3.pdf",
        formato: "PDF",
        tamanho: 1024,
        arquivo: { especie: "versao-externa", tipo: "TR", revisao: 3 },
      },
      expect.objectContaining({ historico: true, formato: "DOCX", arquivo: { especie: "versao-externa", tipo: "TR", revisao: 1 } }),
      expect.objectContaining({ especie: "outra-peca", temTexto: false, formato: "Arquivo", arquivo: { especie: "outra-peca", pecaId: PECA } }),
      expect.objectContaining({ especie: "arquivo-do-dfd", arquivo: { especie: "arquivo-do-dfd", dfdId: DFD, versao: 2 } }),
    ])
  })

  it("com a ciência dada, traz quem e quando", async () => {
    servidor.use(
      http.get(ROTA, () =>
        HttpResponse.json({
          documents: [],
          token: "x",
          acknowledgementRequired: false,
          acknowledgedAt: "2026-12-20T12:00:00Z",
          acknowledgedBy: "Ana Souza",
        }),
      ),
    )
    const { obterBaseDocumental } = await cliente()
    expect(await obterBaseDocumental(PROCESSO)).toEqual({
      documentos: [],
      codigo: "x",
      cienciaPendente: false,
      cienteEm: "2026-12-20T12:00:00Z",
      cientePor: "Ana Souza",
    })
  })

  it("item sem os campos da sua espécie cai nos valores neutros, sem quebrar a tela", async () => {
    servidor.use(
      http.get(ROTA, () =>
        HttpResponse.json({
          documents: [
            { ...versaoApi, documentType: undefined, revision: undefined },
            { ...pecaApi, pieceId: undefined },
            { ...dfdApi, dfdId: undefined, dfdVersion: undefined },
          ],
          token: "x",
          acknowledgementRequired: false,
        }),
      ),
    )
    const { obterBaseDocumental } = await cliente()
    const base = await obterBaseDocumental(PROCESSO)
    expect(base.documentos.map((d) => d.arquivo)).toEqual([
      { especie: "versao-externa", tipo: "", revisao: 1 },
      { especie: "outra-peca", pecaId: "" },
      { especie: "arquivo-do-dfd", dfdId: "", versao: 1 },
    ])
  })
})

describe("buscar na base documental", () => {
  it("manda o texto aparado e codificado, e traz a página quando há", async () => {
    let procurado: string | null = null
    servidor.use(
      http.get(`${ROTA}/search`, ({ request }) => {
        procurado = new URL(request.url).searchParams.get("q")
        return HttpResponse.json([
          { document: versaoApi, page: 4, excerpt: "prazo de entrega de 30 dias" },
          { document: anteriorApi, excerpt: "prazo de entrega" },
        ])
      }),
    )
    const { buscarNaBaseDocumental } = await cliente()

    const achados = await buscarNaBaseDocumental(PROCESSO, "  prazo & entrega ")

    expect(procurado).toBe("prazo & entrega")
    expect(achados[0]).toEqual(expect.objectContaining({ pagina: 4, trecho: "prazo de entrega de 30 dias" }))
    expect(achados[0]!.documento.origem).toBe("TR, revisão 3 (vigente)")
    expect(achados[1]).not.toHaveProperty("pagina")
  })
})

describe("dar ciência", () => {
  it("manda o código da lista vista e devolve a base com a ciência", async () => {
    let corpo: unknown
    servidor.use(
      http.post(`${ROTA}/acknowledgement`, async ({ request }) => {
        corpo = await request.json()
        return HttpResponse.json({ ...baseApi, acknowledgementRequired: false, acknowledgedAt: "2026-12-20T12:00:00Z" })
      }),
    )
    const { darCienciaDaBaseDocumental } = await cliente()

    const base = await darCienciaDaBaseDocumental(PROCESSO, "abc123")

    expect(corpo).toEqual({ token: "abc123" })
    expect(base.cienciaPendente).toBe(false)
    expect(base.cienteEm).toBe("2026-12-20T12:00:00Z")
  })

  it("a lista mudou: o erro chega com o código do servidor", async () => {
    servidor.use(
      http.post(`${ROTA}/acknowledgement`, () =>
        HttpResponse.json(
          { title: "A lista mudou", detail: "Entrou documento novo.", code: "DOCUMENTARY_BASE_CHANGED" },
          { status: 409 },
        ),
      ),
    )
    const { darCienciaDaBaseDocumental } = await cliente()
    await expect(darCienciaDaBaseDocumental(PROCESSO, "velho")).rejects.toMatchObject({
      status: 409,
      code: "DOCUMENTARY_BASE_CHANGED",
    })
  })
})

describe("baixar o documento incorporado", () => {
  const bytes = new Uint8Array([37, 80, 68, 70])
  const arquivo = () => new HttpResponse(bytes, { headers: { "Content-Type": "application/pdf" } })

  it.each([
    ["a revisão da versão 0", versaoApi, `/procurement-processes/${PROCESSO}/documents/TR/external-versions/3/file`],
    ["a outra peça", pecaApi, `/procurement-processes/${PROCESSO}/other-pieces/${PECA}/file`],
    ["o arquivo do DFD", dfdApi, `/procurement-processes/${PROCESSO}/dfds/${DFD}/files/2`],
  ])("%s vem pela rota que já existe", async (_, item, caminho) => {
    let pedido = ""
    servidor.use(
      http.get(`${urlDaApi}${caminho}`, ({ request }) => {
        pedido = new URL(request.url).pathname
        return arquivo()
      }),
    )
    servidor.use(http.get(ROTA, () => HttpResponse.json({ ...baseApi, documents: [item] })))
    const { baixarDocumentoIncorporado, obterBaseDocumental } = await cliente()
    const [documento] = (await obterBaseDocumental(PROCESSO)).documentos

    const { conteudo } = await baixarDocumentoIncorporado(PROCESSO, documento!)

    expect(pedido).toContain(caminho)
    expect(new Uint8Array(await conteudo.arrayBuffer())).toEqual(bytes)
  })
})
