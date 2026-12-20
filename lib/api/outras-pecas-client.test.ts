import { HttpResponse, http } from "msw"
import { afterEach, describe, expect, it, vi } from "vitest"

import { urlDaApi } from "@/lib/teste/handlers"
import { servidor } from "@/lib/teste/servidor-msw"

/** As outras peças dos autos (ADR-141 do back-end), como a tela as envia e lê. */
async function cliente() {
  vi.resetModules()
  return import("@/lib/api/outras-pecas-client")
}

afterEach(() => vi.resetModules())

const PROCESSO = "3f2b1a00-1111-4222-8333-444455556666"
const PECA = "7c1d2e3f-0000-4000-8000-000000000009"
const SHA = "0123456789abcdef".repeat(4)
const ROTA = `${urlDaApi}/procurement-processes/${PROCESSO}/other-pieces`

const pecaApi = {
  id: PECA,
  kind: "OPINION",
  kindLabel: "Parecer",
  name: "Parecer jurídico sobre o edital",
  datedOn: "2025-04-02",
  pieceNumber: "000031",
  fileName: "parecer.pdf",
  mediaType: "application/pdf",
  byteSize: 182_431,
  sha256: SHA,
  textAvailable: true,
  attachedBy: "Ana Souza",
  attachedAt: "2026-12-20T12:00:00Z",
  version: 2,
  active: true,
}

const pecaDaTela = {
  id: PECA,
  especie: "Parecer",
  nome: "Parecer jurídico sobre o edital",
  datadaEm: "2025-04-02",
  peca: "000031",
  nomeDoArquivo: "parecer.pdf",
  formato: "PDF",
  tamanho: 182_431,
  sha256: SHA,
  temTexto: true,
  anexadaPor: "Ana Souza",
  anexadaEm: "2026-12-20T12:00:00Z",
  versao: 2,
}

describe("a lista das outras peças", () => {
  it("traduz o contrato para a tela: cada espécie, a peça sem os opcionais e a retirada", async () => {
    servidor.use(
      http.get(ROTA, () =>
        HttpResponse.json([
          pecaApi,
          { ...pecaApi, id: "d", kind: "ORDER", datedOn: undefined, pieceNumber: null },
          { ...pecaApi, id: "c", kind: "CERTIFICATE" },
          { ...pecaApi, id: "p", kind: "PUBLICATION" },
          {
            ...pecaApi,
            id: "o",
            kind: "OTHER",
            mediaType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            textAvailable: false,
            active: false,
            retiredBy: "Bruno Lima",
            retiredAt: "2026-12-21T09:00:00Z",
            retirementReason: "Anexada por engano",
          },
          { ...pecaApi, id: "r", active: false },
        ]),
      ),
    )
    const { listarOutrasPecas } = await cliente()
    const lista = await listarOutrasPecas(PROCESSO)

    expect(lista[0]).toEqual(pecaDaTela)
    expect(lista[1]).toEqual({
      ...pecaDaTela,
      id: "d",
      especie: "Despacho",
      datadaEm: undefined,
      peca: undefined,
    })
    expect(lista[1]).not.toHaveProperty("datadaEm")
    expect(lista[1]).not.toHaveProperty("peca")
    expect(lista.map((peca) => peca.especie)).toEqual(["Parecer", "Despacho", "Certidão", "Publicação", "Outra", "Parecer"])
    expect(lista[4]).toMatchObject({
      formato: "DOCX",
      temTexto: false,
      retirada: { por: "Bruno Lima", em: "2026-12-21T09:00:00Z", motivo: "Anexada por engano" },
    })
    // Sem os dados da retirada, a tela não quebra: mostra em branco.
    expect(lista[5]?.retirada).toEqual({ por: "", em: "", motivo: "" })
  })
})

describe("anexar a peça", () => {
  it("envia o arquivo e os dados como JSON tipado; os opcionais em branco vão nulos", async () => {
    const chegou: Array<{ arquivo: File; tipo: string; dados: unknown }> = []
    servidor.use(
      http.post(ROTA, async ({ request }) => {
        const corpo = await request.formData()
        const dados = corpo.get("dados") as Blob
        chegou.push({ arquivo: corpo.get("file") as File, tipo: dados.type, dados: JSON.parse(await dados.text()) })
        return HttpResponse.json(pecaApi, { status: 201 })
      }),
    )
    const { anexarOutraPeca } = await cliente()
    const arquivo = new File(["%PDF-1.7"], "parecer.pdf", { type: "application/pdf" })

    expect(
      await anexarOutraPeca(PROCESSO, arquivo, {
        especie: "Parecer",
        nome: "  Parecer jurídico sobre o edital ",
        datadaEm: "2025-04-02",
        peca: " 000031 ",
      }),
    ).toEqual(pecaDaTela)
    await anexarOutraPeca(PROCESSO, arquivo, { especie: "Outra", nome: "Ata", peca: "  " })

    expect(chegou[0]?.arquivo.name).toBe("parecer.pdf")
    expect(chegou[0]?.tipo).toBe("application/json")
    expect(chegou[0]?.dados).toEqual({
      kind: "OPINION",
      name: "Parecer jurídico sobre o edital",
      datedOn: "2025-04-02",
      pieceNumber: "000031",
    })
    expect(chegou[1]?.dados).toEqual({ kind: "OTHER", name: "Ata", datedOn: null, pieceNumber: null })
  })

  it("a recusa do servidor chega como erro com a mensagem dele", async () => {
    servidor.use(
      http.post(ROTA, () =>
        HttpResponse.json(
          { detail: "Este arquivo já está no processo como Parecer «X». Corrija os dados dessa peça em vez de anexá-lo de novo." },
          { status: 400 },
        ),
      ),
    )
    const { anexarOutraPeca } = await cliente()
    await expect(
      anexarOutraPeca(PROCESSO, new File(["%PDF"], "a.pdf"), { especie: "Certidão", nome: "Certidão" }),
    ).rejects.toThrow("Este arquivo já está no processo como Parecer «X».")
  })
})

describe("corrigir e retirar", () => {
  it("corrigir manda a versão lida e os dados, na rota da peça", async () => {
    let corpo: unknown
    servidor.use(
      http.put(`${ROTA}/${PECA}`, async ({ request }) => {
        corpo = await request.json()
        return HttpResponse.json({ ...pecaApi, version: 3, kind: "PUBLICATION" })
      }),
    )
    const { corrigirOutraPeca } = await cliente()
    const corrigida = await corrigirOutraPeca(PROCESSO, PECA, 2, { especie: "Publicação", nome: "Extrato" })

    expect(corpo).toEqual({ version: 2, kind: "PUBLICATION", name: "Extrato", datedOn: null, pieceNumber: null })
    expect(corrigida).toMatchObject({ especie: "Publicação", versao: 3 })
  })

  it("retirar manda a versão e o motivo sem os espaços das pontas", async () => {
    let corpo: unknown
    servidor.use(
      http.post(`${ROTA}/${PECA}/retirement`, async ({ request }) => {
        corpo = await request.json()
        return HttpResponse.json({
          ...pecaApi,
          version: 3,
          active: false,
          textAvailable: false,
          retiredBy: "Ana Souza",
          retiredAt: "2026-12-21T09:00:00Z",
          retirementReason: "É de outro processo",
        })
      }),
    )
    const { retirarOutraPeca } = await cliente()
    const retirada = await retirarOutraPeca(PROCESSO, PECA, 2, "  É de outro processo ")

    expect(corpo).toEqual({ version: 2, reason: "É de outro processo" })
    expect(retirada.retirada).toEqual({ por: "Ana Souza", em: "2026-12-21T09:00:00Z", motivo: "É de outro processo" })
  })
})

describe("baixar a peça", () => {
  it("pede a peça certa e devolve os bytes com o nome do servidor", async () => {
    const bytes = new Uint8Array([37, 80, 68, 70])
    servidor.use(
      http.get(
        `${ROTA}/${PECA}/file`,
        () =>
          new HttpResponse(bytes, {
            headers: {
              "Content-Type": "application/pdf",
              "Content-Disposition": "attachment; filename*=UTF-8''parecer%20assinado.pdf",
            },
          }),
      ),
    )
    const { baixarOutraPeca } = await cliente()
    const { conteudo, nomeSugerido } = await baixarOutraPeca(PROCESSO, PECA)
    expect(new Uint8Array(await conteudo.arrayBuffer())).toEqual(bytes)
    expect(nomeSugerido).toBe("parecer assinado.pdf")
  })
})
