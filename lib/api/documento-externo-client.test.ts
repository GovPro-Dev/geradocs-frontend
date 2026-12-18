import { HttpResponse, http } from "msw"
import { afterEach, describe, expect, it, vi } from "vitest"

import { urlDaApi } from "@/lib/teste/handlers"
import { servidor } from "@/lib/teste/servidor-msw"

/** O documento feito fora, a versão 0 (ADR-105 do back-end), como a tela o envia e lê. */
async function cliente() {
  vi.resetModules()
  return import("@/lib/api/documento-externo-client")
}

afterEach(() => vi.resetModules())

const PROCESSO = "3f2b1a00-1111-4222-8333-444455556666"
const SHA = "0123456789abcdef".repeat(4)

const revisaoApi = {
  documentType: "ETP",
  revision: 2,
  current: true,
  fileName: "ETP assinado.pdf",
  mediaType: "application/pdf",
  byteSize: 182_431,
  sha256: SHA,
  textAvailable: true,
  externalAuthor: "Maria da Silva",
  externalDatedOn: "2025-10-20",
  attachedBy: "Ana Souza",
  attachedAt: "2026-12-13T01:30:00Z",
  segmentationConfirmedBy: "Ana Souza",
  segmentationConfirmedAt: "2026-12-14T12:00:00Z",
  pieceNumber: "000016",
}

describe("a lista das revisões de fora", () => {
  it("traduz o contrato para a tela, com e sem os dados opcionais", async () => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/${PROCESSO}/external-documents`, () =>
        HttpResponse.json([
          revisaoApi,
          {
            ...revisaoApi,
            documentType: "COTACAO",
            revision: 1,
            current: false,
            fileName: "cotacao.docx",
            mediaType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            textAvailable: false,
            externalAuthor: undefined,
            externalDatedOn: undefined,
            segmentationConfirmedBy: undefined,
            segmentationConfirmedAt: undefined,
            pieceNumber: null,
          },
        ]),
      ),
    )
    const { listarVersoesExternas } = await cliente()

    expect(await listarVersoesExternas(PROCESSO)).toEqual([
      {
        tipo: "ETP",
        revisao: 2,
        vigente: true,
        nomeDoArquivo: "ETP assinado.pdf",
        formato: "PDF",
        tamanho: 182_431,
        sha256: SHA,
        temTexto: true,
        autor: "Maria da Silva",
        datadoEm: "2025-10-20",
        peca: "000016",
        anexadoPor: "Ana Souza",
        anexadoEm: "2026-12-13T01:30:00Z",
        divisaoConferidaPor: "Ana Souza",
        divisaoConferidaEm: "2026-12-14T12:00:00Z",
      },
      {
        tipo: "Cotação",
        revisao: 1,
        vigente: false,
        nomeDoArquivo: "cotacao.docx",
        formato: "DOCX",
        tamanho: 182_431,
        sha256: SHA,
        temTexto: false,
        anexadoPor: "Ana Souza",
        anexadoEm: "2026-12-13T01:30:00Z",
      },
    ])
  })

  it("o erro do servidor chega à tela com o motivo", async () => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/${PROCESSO}/external-documents`, () =>
        HttpResponse.json({ detail: "Processo de compra não encontrado." }, { status: 404 }),
      ),
    )
    const { listarVersoesExternas } = await cliente()
    await expect(listarVersoesExternas(PROCESSO)).rejects.toThrow("Processo de compra não encontrado.")
  })
})

function capturarAnexo(resposta: () => Response = () => HttpResponse.json(revisaoApi, { status: 201 })) {
  const capturado: { url: string; arquivo: File | null; dados: unknown; tipoDosDados: string | null } = {
    url: "",
    arquivo: null,
    dados: undefined,
    tipoDosDados: null,
  }
  servidor.use(
    http.post(`${urlDaApi}/procurement-processes/:id/documents/:tipo/external-versions`, async ({ request }) => {
      capturado.url = request.url
      const corpo = await request.formData()
      capturado.arquivo = corpo.get("file") as File
      const dados = corpo.get("dados") as Blob | null
      capturado.tipoDosDados = dados?.type ?? null
      capturado.dados = dados ? JSON.parse(await dados.text()) : undefined
      return resposta()
    }),
  )
  return capturado
}

describe("anexar o documento feito fora", () => {
  it("envia o arquivo e os dados como JSON tipado, com quem elaborou sem espaços", async () => {
    const capturado = capturarAnexo()
    const { anexarVersaoExterna } = await cliente()
    const arquivo = new File(["%PDF-1.7"], "ETP assinado.pdf", { type: "application/pdf" })

    const versao = await anexarVersaoExterna(PROCESSO, "ETP", {
      arquivo,
      autor: "  Maria da Silva ",
      datadoEm: "2025-10-20",
    })

    expect(capturado.url).toBe(`${urlDaApi}/procurement-processes/${PROCESSO}/documents/ETP/external-versions`)
    expect(capturado.arquivo?.name).toBe("ETP assinado.pdf")
    expect(capturado.tipoDosDados).toBe("application/json")
    expect(capturado.dados).toEqual({
      externalAuthor: "Maria da Silva",
      externalDatedOn: "2025-10-20",
      pieceNumber: null,
    })
    expect(versao.revisao).toBe(2)
  })

  it("só com a data, quem elaborou vai nulo; só com quem elaborou, a data vai nula", async () => {
    const capturado = capturarAnexo()
    const { anexarVersaoExterna } = await cliente()
    const arquivo = new File(["PK"], "mapa.docx")

    await anexarVersaoExterna(PROCESSO, "Mapa", { arquivo, autor: "   ", datadoEm: "2025-10-20" })
    expect(capturado.url).toContain("/documents/MAPA/external-versions")
    expect(capturado.dados).toEqual({ externalAuthor: null, externalDatedOn: "2025-10-20", pieceNumber: null })

    await anexarVersaoExterna(PROCESSO, "Cotação", { arquivo, autor: "Maria" })
    expect(capturado.url).toContain("/documents/COTACAO/external-versions")
    expect(capturado.dados).toEqual({ externalAuthor: "Maria", externalDatedOn: null, pieceNumber: null })

    // Só o número da peça também manda a parte, sem os espaços das pontas.
    await anexarVersaoExterna(PROCESSO, "ETP", { arquivo, peca: "  000016 " })
    expect(capturado.dados).toEqual({ externalAuthor: null, externalDatedOn: null, pieceNumber: "000016" })
  })

  it("sem dados opcionais, a parte `dados` não vai", async () => {
    const capturado = capturarAnexo()
    const { anexarVersaoExterna } = await cliente()
    await anexarVersaoExterna(PROCESSO, "Contrato", { arquivo: new File(["%PDF"], "c.pdf"), peca: "   " })
    expect(capturado.url).toContain("/documents/CONTRATO/external-versions")
    expect(capturado.dados).toBeUndefined()
    expect(capturado.tipoDosDados).toBeNull()
  })

  it("a recusa do servidor chega com o motivo dele", async () => {
    capturarAnexo(() =>
      HttpResponse.json(
        { detail: "Os documentos feitos fora do órgão chegaram ao limite de 100 MB." },
        { status: 400 },
      ),
    )
    const { anexarVersaoExterna } = await cliente()
    await expect(
      anexarVersaoExterna(PROCESSO, "TR", { arquivo: new File(["%PDF"], "tr.pdf") }),
    ).rejects.toThrow("Os documentos feitos fora do órgão chegaram ao limite de 100 MB.")
  })
})

describe("corrigir o número da peça (ADR-109 do back-end)", () => {
  it("envia sem espaços, e em branco apaga", async () => {
    const corpos: unknown[] = []
    let url = ""
    servidor.use(
      http.put(
        `${urlDaApi}/procurement-processes/:id/documents/:tipo/external-versions/:revisao/piece-number`,
        async ({ request }) => {
          url = request.url
          const corpo = (await request.json()) as { pieceNumber: string | null }
          corpos.push(corpo)
          return HttpResponse.json({ ...revisaoApi, pieceNumber: corpo.pieceNumber })
        },
      ),
    )
    const { definirNumeroDaPeca } = await cliente()

    expect((await definirNumeroDaPeca(PROCESSO, "TR", 2, " 17 ")).peca).toBe("17")
    expect(url).toBe(`${urlDaApi}/procurement-processes/${PROCESSO}/documents/TR/external-versions/2/piece-number`)
    expect((await definirNumeroDaPeca(PROCESSO, "TR", 2, "  ")).peca).toBeUndefined()
    expect(corpos).toEqual([{ pieceNumber: "17" }, { pieceNumber: null }])
  })

  it("a recusa do servidor chega com o motivo dele", async () => {
    servidor.use(
      http.put(`${urlDaApi}/procurement-processes/:id/documents/:tipo/external-versions/:revisao/piece-number`, () =>
        HttpResponse.json(
          { detail: "O processo está encerrado. Reabra-o para corrigir o número da peça." },
          { status: 400 },
        ),
      ),
    )
    const { definirNumeroDaPeca } = await cliente()
    await expect(definirNumeroDaPeca(PROCESSO, "ETP", 1, "17")).rejects.toThrow(
      "O processo está encerrado. Reabra-o para corrigir o número da peça.",
    )
  })
})

describe("anexar vários, um a um", () => {
  it("segue depois de uma falha e diz o que entrou e o que não entrou", async () => {
    const tipos: string[] = []
    servidor.use(
      http.post(
        `${urlDaApi}/procurement-processes/:id/documents/:tipo/external-versions`,
        ({ params }) => {
          tipos.push(String(params.tipo))
          return params.tipo === "TR"
            ? HttpResponse.json({ detail: "O documento contém macro." }, { status: 400 })
            : HttpResponse.json({ ...revisaoApi, documentType: params.tipo }, { status: 201 })
        },
      ),
    )
    const { anexarVersoesExternas } = await cliente()
    const resultado = await anexarVersoesExternas(PROCESSO, [
      { tipo: "ETP", arquivo: new File(["%PDF"], "etp.pdf") },
      { tipo: "TR", arquivo: new File(["PK"], "tr.docx") },
      { tipo: "Edital", arquivo: new File(["%PDF"], "edital.pdf") },
    ])
    expect(tipos).toEqual(["ETP", "TR", "EDITAL"])
    expect(resultado).toEqual({
      anexados: ["ETP", "Edital"],
      falhas: [{ tipo: "TR", mensagem: "O documento contém macro." }],
    })
  })

  it("falha que não é erro conhecido vira a mensagem genérica", async () => {
    const { anexarVersoesExternas } = await cliente()
    const arquivo = new File(["%PDF"], "etp.pdf")
    vi.spyOn(FormData.prototype, "append").mockImplementationOnce(() => {
      throw "falhou"
    })
    const resultado = await anexarVersoesExternas(PROCESSO, [{ tipo: "ETP", arquivo }])
    expect(resultado).toEqual({
      anexados: [],
      falhas: [{ tipo: "ETP", mensagem: "Não foi possível anexar o documento." }],
    })
    vi.restoreAllMocks()
  })

  it("sem nada a anexar, não chama o servidor", async () => {
    const { anexarVersoesExternas } = await cliente()
    expect(await anexarVersoesExternas(PROCESSO, [])).toEqual({ anexados: [], falhas: [] })
  })
})

describe("baixar a revisão", () => {
  it("pede a revisão certa e devolve os bytes com o nome do servidor", async () => {
    const bytes = new Uint8Array([37, 80, 68, 70])
    servidor.use(
      http.get(
        `${urlDaApi}/procurement-processes/${PROCESSO}/documents/AVISO/external-versions/3/file`,
        () =>
          new HttpResponse(bytes, {
            headers: {
              "Content-Type": "application/pdf",
              "Content-Disposition": "attachment; filename*=UTF-8''aviso%20assinado.pdf",
            },
          }),
      ),
    )
    const { baixarVersaoExterna } = await cliente()
    const { conteudo, nomeSugerido } = await baixarVersaoExterna(PROCESSO, "Aviso", 3)
    expect(new Uint8Array(await conteudo.arrayBuffer())).toEqual(bytes)
    expect(nomeSugerido).toBe("aviso assinado.pdf")
  })
})

describe("o espaço dos documentos de fora", () => {
  const ENTIDADE = "615aa89a-215e-4591-add9-0264c0b4639e"

  it("lê o espaço da entidade e o traduz para a tela", async () => {
    servidor.use(
      http.get(`${urlDaApi}/organizations/${ENTIDADE}/external-storage`, () =>
        HttpResponse.json({ limitBytes: 262_144_000, usedBytes: 1_000, remainingBytes: 262_143_000, defined: true }),
      ),
    )
    const { lerEspacoExterno } = await cliente()
    expect(await lerEspacoExterno(ENTIDADE)).toEqual({
      teto: 262_144_000,
      ocupado: 1_000,
      restante: 262_143_000,
      definido: true,
    })
  })

  it("define o teto em megabytes inteiros, pelo PUT da entidade", async () => {
    let corpo: unknown
    servidor.use(
      http.put(`${urlDaApi}/organizations/${ENTIDADE}/external-storage`, async ({ request }) => {
        corpo = await request.json()
        return HttpResponse.json({ limitBytes: 0, usedBytes: 5, remainingBytes: 0, defined: true })
      }),
    )
    const { definirEspacoExterno } = await cliente()
    expect(await definirEspacoExterno(ENTIDADE, 0)).toEqual({ teto: 0, ocupado: 5, restante: 0, definido: true })
    expect(corpo).toEqual({ limitMegabytes: 0 })
  })

  it("a recusa do servidor chega como erro, com a mensagem dele", async () => {
    servidor.use(
      http.put(`${urlDaApi}/organizations/${ENTIDADE}/external-storage`, () =>
        HttpResponse.json({ detail: "Acesso negado." }, { status: 403 }),
      ),
    )
    const { definirEspacoExterno } = await cliente()
    await expect(definirEspacoExterno(ENTIDADE, 10)).rejects.toThrow("Acesso negado.")
  })
})
