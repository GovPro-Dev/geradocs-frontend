import { HttpResponse, http } from "msw"
import { describe, expect, it, vi } from "vitest"

import { documentoApi } from "@/lib/teste/fixtures-api"
import { urlDaApi } from "@/lib/teste/handlers"
import { servidor } from "@/lib/teste/servidor-msw"

/**
 * O documento retificado fora (ADR-117 do back-end) no cliente: as rotas, a
 * tradução do contrato e o corpo da confirmação.
 */
async function carregarClienteLimpo() {
  vi.resetModules()
  return import("@/lib/api/authoring-client")
}

const PROCESSO = documentoApi.processId
const ROTA = `${urlDaApi}/procurement-processes/${PROCESSO}/documents/ETP/external-rectifications`

const revisaoApi = {
  documentType: "ETP",
  revision: 1,
  fileName: "ETP retificado.pdf",
  mediaType: "application/pdf",
  byteSize: 2048,
  sha256: "a".repeat(64),
  textAvailable: true,
  basedOnVersion: 1,
  attachedBy: "Coordenadora de Compras",
  attachedAt: "2026-12-17T10:00:00Z",
  // A revisão ainda não aplicada vem com `null`, não sem os campos: a tradução não pode tomá-la por confirmada.
  appliedVersion: null,
  appliedBy: null,
  appliedAt: null,
}

describe("os arquivos retificados fora", () => {
  it("lista da revisão mais nova para a mais antiga e traduz a confirmada", async () => {
    servidor.use(
      http.get(ROTA, () =>
        HttpResponse.json([
          revisaoApi,
          {
            ...revisaoApi,
            revision: 2,
            fileName: "ETP.docx",
            mediaType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            textAvailable: false,
            appliedVersion: 2,
            appliedBy: "Pregoeira",
            appliedAt: "2026-12-17T11:00:00Z",
          },
        ]),
      ),
    )
    const { listarRetificacoesExternas } = await carregarClienteLimpo()

    const lista = await listarRetificacoesExternas(PROCESSO, "ETP")

    expect(lista).toEqual([
      {
        tipo: "ETP",
        revisao: 2,
        nomeDoArquivo: "ETP.docx",
        formato: "DOCX",
        tamanho: 2048,
        sha256: "a".repeat(64),
        temTexto: false,
        sobreAVersao: 1,
        enviadoPor: "Coordenadora de Compras",
        enviadoEm: "2026-12-17T10:00:00Z",
        virouAVersao: 2,
        confirmadoPor: "Pregoeira",
        confirmadoEm: "2026-12-17T11:00:00Z",
      },
      {
        tipo: "ETP",
        revisao: 1,
        nomeDoArquivo: "ETP retificado.pdf",
        formato: "PDF",
        tamanho: 2048,
        sha256: "a".repeat(64),
        temTexto: true,
        sobreAVersao: 1,
        enviadoPor: "Coordenadora de Compras",
        enviadoEm: "2026-12-17T10:00:00Z",
      },
    ])
  })

  it("envia o arquivo na parte file e devolve a revisão guardada", async () => {
    let recebido: File | null = null
    servidor.use(
      http.post(ROTA, async ({ request }) => {
        recebido = (await request.formData()).get("file") as File
        return HttpResponse.json(revisaoApi, { status: 201 })
      }),
    )
    const { enviarRetificacaoExterna } = await carregarClienteLimpo()

    const enviada = await enviarRetificacaoExterna(
      PROCESSO,
      "ETP",
      new File(["%PDF"], "ETP retificado.pdf", { type: "application/pdf" }),
    )

    expect((recebido as File | null)?.name).toBe("ETP retificado.pdf")
    expect(enviada.revisao).toBe(1)
    expect(enviada.virouAVersao).toBeUndefined()
  })

  it("baixa os bytes da revisão com o nome do servidor", async () => {
    const bytes = new Uint8Array([37, 80, 68, 70])
    servidor.use(
      http.get(
        `${ROTA}/1/file`,
        () =>
          new HttpResponse(bytes, {
            headers: {
              "Content-Type": "application/pdf",
              "Content-Disposition": "attachment; filename*=UTF-8''ETP%20retificado.pdf",
            },
          }),
      ),
    )
    const { baixarRetificacaoExterna } = await carregarClienteLimpo()

    const { conteudo, nomeSugerido } = await baixarRetificacaoExterna(PROCESSO, "ETP", 1)

    expect(new Uint8Array(await conteudo.arrayBuffer())).toEqual(bytes)
    expect(nomeSugerido).toBe("ETP retificado.pdf")
  })

  it("a divisão usa a rota da revisão e o mesmo formato da proposta da versão 0", async () => {
    servidor.use(
      http.post(`${ROTA}/1/segmentation`, () =>
        HttpResponse.json({
          documentType: "ETP",
          revision: 1,
          structureTitle: "Estudo Técnico Preliminar",
          text: "1. OBJETO\nTexto",
          sections: [],
          segments: [{ kind: "SECTION", start: 0, end: 15, block: 1, heading: "1. OBJETO", sectionCode: "1" }],
          documentSections: [{ code: "1", title: "Objeto", anchor: true, written: true }],
          warnings: [],
        }),
      ),
    )
    const { proporDivisaoDaRetificacao } = await carregarClienteLimpo()

    const proposta = await proporDivisaoDaRetificacao(PROCESSO, "ETP", 1)

    expect(proposta).toEqual({
      tipo: "ETP",
      revisao: 1,
      estrutura: "Estudo Técnico Preliminar",
      texto: "1. OBJETO\nTexto",
      trechos: [{ inicio: 0, fim: 15, bloco: 1, tipo: "secao", titulo: "1. OBJETO", secao: "1" }],
      secoes: [{ codigo: "1", titulo: "Objeto", ancora: true, escrita: true }],
      avisos: [],
    })
  })

  it("a comparação manda os destinos e traduz as seções e as alterações do rascunho", async () => {
    let corpo: unknown
    servidor.use(
      http.post(`${ROTA}/1/comparison`, async ({ request }) => {
        corpo = await request.json()
        return HttpResponse.json({
          basedOnVersion: 1,
          nextVersion: 2,
          fileChangesSomething: true,
          sections: [
            { sectionCode: "1", title: "Objeto", status: "UNCHANGED", versionText: "A", newText: "A" },
            { sectionCode: "2", title: "Prazo", status: "CHANGED_BY_FILE", versionText: "15 dias", newText: "5 dias" },
            { sectionCode: "AH-1", title: "Garantia", status: "NEW_SECTION", versionText: null, newText: "5%" },
            { sectionCode: "3", title: "Foro", status: "DRAFT_CHANGE", versionText: "Vitória", newText: null },
          ],
          draftChanges: [{ sectionCode: "3", title: "Foro", replacedByFile: false }],
        })
      }),
    )
    const { compararRetificacao } = await carregarClienteLimpo()

    const comparacao = await compararRetificacao(PROCESSO, "ETP", 1, [
      { bloco: 0, destino: { tipo: "fora" } },
      { bloco: 1, destino: { tipo: "secao", secao: "2" } },
      { bloco: 2, inicio: 40, destino: { tipo: "nova", ancora: "2" } },
    ])

    expect(corpo).toEqual({
      choices: [
        { block: 0, destination: "OUT" },
        { block: 1, destination: "SECTION", sectionCode: "2" },
        { block: 2, start: 40, destination: "NEW_SECTION", anchorSectionCode: "2" },
      ],
    })
    expect(comparacao).toEqual({
      versaoVigente: 1,
      versaoNova: 2,
      arquivoMudaAlgo: true,
      secoes: [
        { codigo: "1", titulo: "Objeto", situacao: "igual", textoDaVersao: "A", textoNovo: "A" },
        { codigo: "2", titulo: "Prazo", situacao: "mudada-pelo-arquivo", textoDaVersao: "15 dias", textoNovo: "5 dias" },
        { codigo: "AH-1", titulo: "Garantia", situacao: "nova", textoNovo: "5%" },
        { codigo: "3", titulo: "Foro", situacao: "do-rascunho", textoDaVersao: "Vitória" },
      ],
      alteracoesDoRascunho: [{ codigo: "3", titulo: "Foro", substituidaPeloArquivo: false }],
    })
  })

  it("a confirmação leva a natureza, o detalhe, quem elaborou, o ato e a marcação do rascunho", async () => {
    let corpo: unknown
    servidor.use(
      http.put(`${ROTA}/1/segmentation`, async ({ request }) => {
        corpo = await request.json()
        return HttpResponse.json({ ...documentoApi, currentVersion: 2 })
      }),
    )
    const { confirmarRetificacao } = await carregarClienteLimpo()

    const documento = await confirmarRetificacao(PROCESSO, "ETP", 1, {
      destinos: [{ bloco: 1, destino: { tipo: "secao", secao: "2" } }],
      retificacao: { motivo: "erro_material", detalhe: "Prazo corrigido" },
      elaboracao: { responsavel: { nome: "Ana Souza", cpf: "52998224725" }, ato: { citacao: "Portaria 1/2026" } },
      aceitarRascunho: true,
    })

    expect(corpo).toEqual({
      choices: [{ block: 1, destination: "SECTION", sectionCode: "2" }],
      rectificationKind: "MATERIAL_ERROR",
      rectificationDetail: "Prazo corrigido",
      preparedByName: "Ana Souza",
      preparedByCpf: "52998224725",
      legalActCitation: "Portaria 1/2026",
      acceptDraftChanges: true,
    })
    expect(documento.tipo).toBe("ETP")
  })

  it("sem a marcação e sem elaboração, o corpo não as leva; a recusa chega com o código", async () => {
    let corpo: unknown
    servidor.use(
      http.put(`${ROTA}/1/segmentation`, async ({ request }) => {
        corpo = await request.json()
        return HttpResponse.json(
          { status: 409, code: "DRAFT_HAS_CHANGES", detail: "O rascunho tem alteração que ainda não virou versão em: Foro." },
          { status: 409 },
        )
      }),
    )
    const { confirmarRetificacao } = await carregarClienteLimpo()

    await expect(
      confirmarRetificacao(PROCESSO, "ETP", 1, {
        destinos: [],
        retificacao: { motivo: "alteracao_substancial", detalhe: "Garantia incluída" },
        aceitarRascunho: false,
      }),
    ).rejects.toMatchObject({ status: 409, code: "DRAFT_HAS_CHANGES" })
    expect(corpo).toEqual({
      choices: [],
      rectificationKind: "SUBSTANTIAL_CHANGE",
      rectificationDetail: "Garantia incluída",
    })
  })
})
