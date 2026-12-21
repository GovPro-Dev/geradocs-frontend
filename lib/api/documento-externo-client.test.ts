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
  attachedAsPrevious: false,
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
            attachedAsPrevious: true,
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
        anexadaComoAnterior: true,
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

  it("a versão anterior manda `previous`, com ou sem os outros dados (ADR-140 do back-end)", async () => {
    const capturado = capturarAnexo()
    const { anexarVersaoExterna } = await cliente()
    const arquivo = new File(["%PDF"], "tr-antigo.pdf")

    await anexarVersaoExterna(PROCESSO, "TR", { arquivo, anterior: true })
    expect(capturado.tipoDosDados).toBe("application/json")
    expect(capturado.dados).toEqual({ externalAuthor: null, externalDatedOn: null, pieceNumber: null, previous: true })

    await anexarVersaoExterna(PROCESSO, "TR", { arquivo, anterior: true, datadoEm: "2025-01-10", peca: "12" })
    expect(capturado.dados).toEqual({
      externalAuthor: null,
      externalDatedOn: "2025-01-10",
      pieceNumber: "12",
      previous: true,
    })

    // Em ordem, `previous` nem vai: o servidor entende como a revisão seguinte.
    await anexarVersaoExterna(PROCESSO, "TR", { arquivo, anterior: false, autor: "Ana" })
    expect(capturado.dados).toEqual({ externalAuthor: "Ana", externalDatedOn: null, pieceNumber: null })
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

const SECRETARIA = "9a1b2c3d-0000-4000-8000-000000000001"

function dfdApi(fileName: string, byteSize: number) {
  return {
    id: `dfd-${fileName}`,
    fileName,
    departmentName: "Secretaria de Saúde",
    departmentId: SECRETARIA,
    submittedAt: "2026-12-20T10:00:00Z",
    items: [],
    file: { mediaType: "application/pdf", byteSize, sha256: SHA },
  }
}

/** O que chega ao servidor, na ordem: os DFDs e as versões, cada um com o que a tela mandou. */
function capturarEnvio({
  recusar = () => null,
  noProcesso = [],
  listaFalha = false,
}: {
  recusar?: (chave: string, nome: string) => string | null
  noProcesso?: Array<ReturnType<typeof dfdApi>>
  listaFalha?: boolean
} = {}) {
  const chegou: Array<{ chave: string; nome: string; dados: Record<string, unknown> | null }> = []
  let listou = 0
  servidor.use(
    http.get(`${urlDaApi}/procurement-processes/:id/dfds`, () => {
      listou += 1
      return listaFalha
        ? HttpResponse.json({ detail: "Sem conexão com o servidor." }, { status: 503 })
        : HttpResponse.json(noProcesso)
    }),
    http.post(`${urlDaApi}/procurement-processes/:id/dfds`, async ({ request }) => {
      const corpo = await request.formData()
      const nome = (corpo.get("file") as File).name
      const dados = JSON.parse(await (corpo.get("dados") as Blob).text()) as Record<string, unknown>
      chegou.push({ chave: "DFD", nome, dados })
      const recusa = recusar("DFD", nome)
      return recusa
        ? HttpResponse.json({ detail: recusa }, { status: 400 })
        : HttpResponse.json(dfdApi(nome, 4), { status: 201 })
    }),
    http.post(
      `${urlDaApi}/procurement-processes/:id/documents/:tipo/external-versions`,
      async ({ params, request }) => {
        const corpo = await request.formData()
        const nome = (corpo.get("file") as File).name
        const dados = corpo.get("dados") as Blob | null
        chegou.push({
          chave: String(params.tipo),
          nome,
          dados: dados ? (JSON.parse(await dados.text()) as Record<string, unknown>) : null,
        })
        const recusa = recusar(String(params.tipo), nome)
        return recusa
          ? HttpResponse.json({ detail: recusa }, { status: 400 })
          : HttpResponse.json({ ...revisaoApi, documentType: params.tipo, fileName: nome }, { status: 201 })
      },
    ),
    http.post(`${urlDaApi}/procurement-processes/:id/other-pieces`, async ({ request }) => {
      const corpo = await request.formData()
      const nome = (corpo.get("file") as File).name
      const dados = JSON.parse(await (corpo.get("dados") as Blob).text()) as Record<string, unknown>
      chegou.push({ chave: "Outras", nome, dados })
      const recusa = recusar("Outras", nome)
      return recusa
        ? HttpResponse.json({ detail: recusa }, { status: 400 })
        : HttpResponse.json(
            {
              id: "p1",
              kind: dados.kind,
              kindLabel: "Parecer",
              name: dados.name,
              fileName: nome,
              mediaType: "application/pdf",
              byteSize: 4,
              sha256: SHA,
              textAvailable: true,
              attachedBy: "Ana Souza",
              attachedAt: "2026-12-20T12:00:00Z",
              version: 0,
              active: true,
            },
            { status: 201 },
          )
    }),
  )
  return { chegou, listou: () => listou }
}

const pdf = (nome: string, conteudo = "%PDF") => new File([conteudo], nome, { type: "application/pdf" })

describe("enviar os documentos da incorporação", () => {
  it("envia os DFDs e depois as versões de cada tipo na ordem do fluxo, da mais antiga à vigente", async () => {
    const { chegou, listou } = capturarEnvio()
    const { enviarDocumentosDoIncorporado } = await cliente()

    const resultado = await enviarDocumentosDoIncorporado(PROCESSO, {
      dfds: [pdf("DFD 000088-2025.pdf"), pdf("DFD 000004-2026.pdf")],
      secretariaId: SECRETARIA,
      versoes: {
        TR: [
          { arquivo: pdf("TR v1.pdf"), datadoEm: "2025-03-01", peca: "10" },
          { arquivo: pdf("TR v2.pdf"), autor: "Ana" },
        ],
        ETP: [{ arquivo: pdf("ETP.pdf") }],
      },
    })

    expect(chegou.map(({ chave, nome }) => `${chave}:${nome}`)).toEqual([
      "DFD:DFD 000088-2025.pdf",
      "DFD:DFD 000004-2026.pdf",
      "ETP:ETP.pdf",
      "TR:TR v1.pdf",
      "TR:TR v2.pdf",
    ])
    // O DFD entra na secretaria do processo, com o nome do arquivo e sem itens.
    expect(chegou[0]?.dados).toEqual({
      departmentId: SECRETARIA,
      fileName: "DFD 000088-2025.pdf",
      items: [],
      expectedCompletionDate: null,
      problemDescription: null,
    })
    expect(chegou[3]?.dados).toEqual({ externalAuthor: null, externalDatedOn: "2025-03-01", pieceNumber: "10" })
    expect(chegou[2]?.dados).toBeNull()
    // Na primeira vez o processo acabou de nascer: não há DFD a conferir.
    expect(listou()).toBe(0)
    expect(resultado).toEqual({ enviados: { DFD: 2, ETP: 1, TR: 2 }, falhas: {} })
  })

  it("quando uma versão falha, as seguintes do tipo esperam e os outros tipos seguem", async () => {
    const { chegou } = capturarEnvio({ recusar: (_chave, nome) => (nome === "TR v2.pdf" ? "O documento contém macro." : null) })
    const { enviarDocumentosDoIncorporado } = await cliente()

    const resultado = await enviarDocumentosDoIncorporado(PROCESSO, {
      dfds: [],
      secretariaId: SECRETARIA,
      versoes: {
        TR: [{ arquivo: pdf("TR v1.pdf") }, { arquivo: pdf("TR v2.pdf") }, { arquivo: pdf("TR v3.pdf") }],
        Edital: [{ arquivo: pdf("Edital.pdf") }],
      },
    })

    expect(chegou.map(({ nome }) => nome)).toEqual(["TR v1.pdf", "TR v2.pdf", "Edital.pdf"])
    expect(resultado).toEqual({ enviados: { TR: 1, Edital: 1 }, falhas: { TR: "O documento contém macro." } })
  })

  it("quando um DFD falha, os seguintes esperam e as versões seguem", async () => {
    const { chegou } = capturarEnvio({ recusar: (chave, nome) => (chave === "DFD" && nome === "b.pdf" ? "O DFD precisa ser PDF, DOCX ou DOC." : null) })
    const { enviarDocumentosDoIncorporado } = await cliente()

    const resultado = await enviarDocumentosDoIncorporado(PROCESSO, {
      dfds: [pdf("a.pdf"), pdf("b.pdf"), pdf("c.pdf")],
      secretariaId: SECRETARIA,
      versoes: { ETP: [{ arquivo: pdf("ETP.pdf") }] },
    })

    expect(chegou.map(({ nome }) => nome)).toEqual(["a.pdf", "b.pdf", "ETP.pdf"])
    expect(resultado).toEqual({ enviados: { DFD: 1, ETP: 1 }, falhas: { DFD: "O DFD precisa ser PDF, DOCX ou DOC." } })
  })

  it("ao retomar, segue de onde parou e não grava de novo o DFD que já está no processo", async () => {
    // O "b.pdf" foi gravado, mas a resposta se perdeu: está no processo com o mesmo nome e tamanho.
    const { chegou, listou } = capturarEnvio({ noProcesso: [dfdApi("a.pdf", 4), dfdApi("b.pdf", 4), dfdApi("c.pdf", 99)] })
    const { enviarDocumentosDoIncorporado } = await cliente()

    const resultado = await enviarDocumentosDoIncorporado(
      PROCESSO,
      {
        dfds: [pdf("a.pdf"), pdf("b.pdf"), pdf("c.pdf")],
        secretariaId: SECRETARIA,
        versoes: { TR: [{ arquivo: pdf("TR v1.pdf") }, { arquivo: pdf("TR v2.pdf") }], ETP: [{ arquivo: pdf("ETP.pdf") }] },
      },
      { DFD: 1, TR: 1, ETP: 1 },
    )

    expect(listou()).toBe(1)
    // O "c.pdf" do processo tem outro tamanho: é outro arquivo, e o da tela sobe.
    expect(chegou.map(({ chave, nome }) => `${chave}:${nome}`)).toEqual(["DFD:c.pdf", "TR:TR v2.pdf"])
    expect(resultado).toEqual({ enviados: { DFD: 3, TR: 2, ETP: 1 }, falhas: {} })
  })

  it("ao retomar, se a lista dos DFDs não vem, o DFD fica pendente e as versões seguem", async () => {
    const { chegou } = capturarEnvio({ listaFalha: true })
    const { enviarDocumentosDoIncorporado } = await cliente()

    const resultado = await enviarDocumentosDoIncorporado(
      PROCESSO,
      { dfds: [pdf("a.pdf"), pdf("b.pdf")], secretariaId: SECRETARIA, versoes: { ETP: [{ arquivo: pdf("ETP.pdf") }] } },
      { DFD: 1, ETP: 0 },
    )

    expect(chegou.map(({ nome }) => nome)).toEqual(["ETP.pdf"])
    expect(resultado).toEqual({ enviados: { DFD: 1, ETP: 1 }, falhas: { DFD: "Sem conexão com o servidor." } })
  })

  it("o que já subiu inteiro não volta ao servidor, e sem nada a enviar não há chamada", async () => {
    const { chegou, listou } = capturarEnvio()
    const { enviarDocumentosDoIncorporado } = await cliente()

    expect(
      await enviarDocumentosDoIncorporado(
        PROCESSO,
        { dfds: [pdf("a.pdf")], secretariaId: SECRETARIA, versoes: { ETP: [{ arquivo: pdf("ETP.pdf") }], Mapa: undefined } },
        { DFD: 1, ETP: 1 },
      ),
    ).toEqual({ enviados: { DFD: 1, ETP: 1, Mapa: 0 }, falhas: {} })
    expect(await enviarDocumentosDoIncorporado(PROCESSO, { dfds: [], secretariaId: SECRETARIA, versoes: {} })).toEqual({
      enviados: {},
      falhas: {},
    })
    expect(chegou).toEqual([])
    expect(listou()).toBe(0)
  })

  it("o nome do DFD vai até o limite do servidor, e a falha que não é erro conhecido vira a mensagem genérica", async () => {
    const { chegou } = capturarEnvio()
    const { enviarDocumentosDoIncorporado } = await cliente()
    const longo = `${"x".repeat(300)}.pdf`

    await enviarDocumentosDoIncorporado(PROCESSO, { dfds: [pdf(longo)], secretariaId: SECRETARIA, versoes: {} })
    expect(chegou[0]?.dados?.fileName).toBe("x".repeat(255))

    vi.spyOn(FormData.prototype, "append").mockImplementationOnce(() => {
      throw "falhou"
    })
    const resultado = await enviarDocumentosDoIncorporado(PROCESSO, {
      dfds: [],
      secretariaId: SECRETARIA,
      versoes: { ETP: [{ arquivo: pdf("ETP.pdf") }] },
    })
    expect(resultado).toEqual({ enviados: { ETP: 0 }, falhas: { ETP: "Não foi possível anexar o documento." } })
    vi.restoreAllMocks()
  })
})

describe("enviar as outras peças dos autos na incorporação (ADR-141 do back-end)", () => {
  const parecer = { especie: "Parecer" as const, nome: "Parecer jurídico", datadaEm: "2025-04-02", peca: "31" }

  it("sobem por último, depois das versões, com a espécie e o nome de cada uma", async () => {
    const { chegou } = capturarEnvio()
    const { enviarDocumentosDoIncorporado } = await cliente()

    const resultado = await enviarDocumentosDoIncorporado(PROCESSO, {
      dfds: [pdf("DFD.pdf")],
      secretariaId: SECRETARIA,
      versoes: { ETP: [{ arquivo: pdf("ETP.pdf") }] },
      outras: [
        { arquivo: pdf("parecer.pdf"), dados: parecer },
        { arquivo: pdf("extrato.pdf"), dados: { especie: "Publicação", nome: "Extrato no DOM" } },
      ],
    })

    expect(chegou.map(({ chave, nome }) => `${chave}:${nome}`)).toEqual([
      "DFD:DFD.pdf",
      "ETP:ETP.pdf",
      "Outras:parecer.pdf",
      "Outras:extrato.pdf",
    ])
    expect(chegou[2]?.dados).toEqual({
      kind: "OPINION",
      name: "Parecer jurídico",
      datedOn: "2025-04-02",
      pieceNumber: "31",
    })
    expect(chegou[3]?.dados).toEqual({ kind: "PUBLICATION", name: "Extrato no DOM", datedOn: null, pieceNumber: null })
    expect(resultado).toEqual({ enviados: { DFD: 1, ETP: 1, Outras: 2 }, falhas: {} })
  })

  it("quando uma peça falha, as seguintes esperam com ela, e a retomada segue de onde parou", async () => {
    let recusar = true
    const { chegou } = capturarEnvio({
      recusar: (chave, nome) => (recusar && chave === "Outras" && nome === "b.pdf" ? "O documento contém macro." : null),
    })
    const { enviarDocumentosDoIncorporado } = await cliente()
    const documentos = {
      dfds: [],
      secretariaId: SECRETARIA,
      versoes: {},
      outras: ["a.pdf", "b.pdf", "c.pdf"].map((nome) => ({ arquivo: pdf(nome), dados: parecer })),
    }

    const primeira = await enviarDocumentosDoIncorporado(PROCESSO, documentos)
    expect(chegou.map(({ nome }) => nome)).toEqual(["a.pdf", "b.pdf"])
    expect(primeira).toEqual({ enviados: { Outras: 1 }, falhas: { Outras: "O documento contém macro." } })

    recusar = false
    const segunda = await enviarDocumentosDoIncorporado(PROCESSO, documentos, primeira.enviados)
    expect(chegou.map(({ nome }) => nome)).toEqual(["a.pdf", "b.pdf", "b.pdf", "c.pdf"])
    expect(segunda).toEqual({ enviados: { Outras: 3 }, falhas: {} })
  })

  it("sem peças, ou com todas já enviadas, nada sobe", async () => {
    const { chegou } = capturarEnvio()
    const { enviarDocumentosDoIncorporado } = await cliente()

    expect(
      await enviarDocumentosDoIncorporado(PROCESSO, { dfds: [], secretariaId: SECRETARIA, versoes: {}, outras: [] }),
    ).toEqual({ enviados: {}, falhas: {} })
    expect(
      await enviarDocumentosDoIncorporado(
        PROCESSO,
        { dfds: [], secretariaId: SECRETARIA, versoes: {}, outras: [{ arquivo: pdf("a.pdf"), dados: parecer }] },
        { Outras: 1 },
      ),
    ).toEqual({ enviados: { Outras: 1 }, falhas: {} })
    expect(chegou).toEqual([])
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
