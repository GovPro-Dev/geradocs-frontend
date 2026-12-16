import { HttpResponse, http } from "msw"
import { afterEach, describe, expect, it, vi } from "vitest"

import { urlDaApi } from "@/lib/teste/handlers"
import { servidor } from "@/lib/teste/servidor-msw"
import type { ApontamentoInput, DadosDaManifestacao } from "@/lib/types"

/** As manifestações e os apontamentos (ADR-111 do back-end), como a tela os envia e lê. */
async function cliente() {
  vi.resetModules()
  return import("@/lib/api/manifestacoes-client")
}

afterEach(() => vi.resetModules())

const PROCESSO = "3f2b1a00-1111-4222-8333-444455556666"
const MANIFESTACAO = "7a1c2b00-2222-4333-8444-555566667777"
const APONTAMENTO = "9b3d4e00-3333-4444-8555-666677778888"
const SHA = "fedcba9876543210".repeat(4)
const BASE = `${urlDaApi}/procurement-processes/${PROCESSO}`

const arquivoApi = {
  revision: 2,
  current: true,
  fileName: "Parecer 471.pdf",
  mediaType: "application/pdf",
  byteSize: 91_204,
  sha256: SHA,
  textAvailable: false,
  transcribed: true,
  transcribedBy: "Ana Souza",
  transcribedAt: "2026-12-15T14:00:00Z",
  attachedBy: "Ana Souza",
  attachedAt: "2026-12-15T13:00:00Z",
}

const manifestacaoApi = {
  id: MANIFESTACAO,
  kind: "LEGAL_OPINION",
  kindLabel: "Parecer jurídico",
  issuer: "Procuradoria Municipal",
  issuerNumber: "471/2025",
  protocolNumber: "6178/2025",
  issuedOn: "2025-12-01",
  pieceReference: "fls. 40-44",
  label: "Parecer jurídico nº 471/2025 · Procuradoria Municipal",
  version: 3,
  currentFile: arquivoApi,
  openFindings: 2,
  openConditioningFindings: 1,
  totalFindings: 3,
  createdBy: "Ana Souza",
  createdAt: "2026-12-15T13:00:00Z",
  excluded: true,
  excludedBy: "Ana Souza",
  excludedAt: "2026-12-16T09:00:00Z",
  exclusionReason: "Anexada em duplicidade.",
}

const apontamentoApi = {
  id: APONTAMENTO,
  manifestationId: MANIFESTACAO,
  position: 1,
  summary: "Incluir a memória de cálculo",
  excerpt: "justificativa do quantitativo estimado",
  sourceRevision: 2,
  page: 3,
  targetDocument: "COTACAO",
  targetSectionCode: "COT-02",
  targetSectionTitle: "Metodologia",
  conditionsProgress: true,
  origin: "MANUAL",
  status: "ATTENDED",
  statusLabel: "Atendido",
  resolutionForm: "DOCUMENT_RECTIFICATION",
  resolutionFormLabel: "Retificação do documento",
  resolutionNote: "Memória incluída.",
  attendedVersion: 4,
  resolvedBy: "Ana Souza",
  resolvedAt: "2026-12-16T10:00:00Z",
  version: 2,
  recordedBy: "Ana Souza",
  recordedAt: "2026-12-15T13:30:00Z",
}

/** O mínimo que o contrato exige: tudo o que é opcional fica de fora. */
const manifestacaoMinimaApi = {
  id: MANIFESTACAO,
  kind: "ORDER",
  kindLabel: "Despacho",
  issuer: "Secretaria de Saúde",
  label: "Despacho · Secretaria de Saúde",
  version: 0,
  currentFile: {
    revision: 1,
    current: true,
    fileName: "despacho.docx",
    mediaType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    byteSize: 10,
    sha256: SHA,
    textAvailable: true,
    transcribed: false,
    attachedBy: "Ana Souza",
    attachedAt: "2026-12-15T13:00:00Z",
  },
  openFindings: 0,
  openConditioningFindings: 0,
  totalFindings: 0,
  createdBy: "Ana Souza",
  createdAt: "2026-12-15T13:00:00Z",
  excluded: false,
}

const apontamentoMinimoApi = {
  id: APONTAMENTO,
  manifestationId: MANIFESTACAO,
  position: 2,
  summary: "Juntar a certidão",
  excerpt: "juntar a certidão negativa",
  sourceRevision: 1,
  // Código sem título não vira seção: a tela precisa dos dois.
  targetSectionCode: "ETP-04",
  conditionsProgress: false,
  origin: "AI",
  status: "OPEN",
  statusLabel: "Aberto",
  version: 0,
  recordedBy: "Ana Souza",
  recordedAt: "2026-12-15T13:30:00Z",
}

const detalheApi = { manifestation: manifestacaoApi, files: [arquivoApi], findings: [apontamentoApi] }

const DADOS: DadosDaManifestacao = {
  tipo: "TECHNICAL_OPINION",
  emissor: "  Controladoria ",
  numeroDoEmissor: " 12/2025 ",
  protocolo: "",
  emitidaEm: "2025-12-01",
  peca: "   ",
}

const NOVO: ApontamentoInput = {
  resumo: " Incluir a memória ",
  trecho: " justificativa do quantitativo estimado ",
  pagina: 3,
  documentoAlvo: "Cotação",
  secaoAlvo: "COT-02",
  condicionaSeguimento: true,
}

describe("a lista das manifestações", () => {
  it("traduz o contrato para a tela, com e sem os dados opcionais", async () => {
    servidor.use(http.get(`${BASE}/manifestations`, () => HttpResponse.json([manifestacaoApi, manifestacaoMinimaApi])))
    const { listarManifestacoes } = await cliente()

    expect(await listarManifestacoes(PROCESSO)).toEqual([
      {
        id: MANIFESTACAO,
        tipo: "LEGAL_OPINION",
        tipoRotulo: "Parecer jurídico",
        emissor: "Procuradoria Municipal",
        numeroDoEmissor: "471/2025",
        protocolo: "6178/2025",
        emitidaEm: "2025-12-01",
        peca: "fls. 40-44",
        rotulo: "Parecer jurídico nº 471/2025 · Procuradoria Municipal",
        versao: 3,
        arquivoVigente: {
          revisao: 2,
          vigente: true,
          nomeDoArquivo: "Parecer 471.pdf",
          formato: "PDF",
          tamanho: 91_204,
          sha256: SHA,
          temTexto: false,
          transcrito: true,
          transcritoPor: "Ana Souza",
          transcritoEm: "2026-12-15T14:00:00Z",
          anexadoPor: "Ana Souza",
          anexadoEm: "2026-12-15T13:00:00Z",
        },
        apontamentosAbertos: 2,
        abertosQueCondicionam: 1,
        totalDeApontamentos: 3,
        criadaPor: "Ana Souza",
        criadaEm: "2026-12-15T13:00:00Z",
        excluida: true,
        excluidaPor: "Ana Souza",
        excluidaEm: "2026-12-16T09:00:00Z",
        motivoDaExclusao: "Anexada em duplicidade.",
      },
      {
        id: MANIFESTACAO,
        tipo: "ORDER",
        tipoRotulo: "Despacho",
        emissor: "Secretaria de Saúde",
        rotulo: "Despacho · Secretaria de Saúde",
        versao: 0,
        arquivoVigente: {
          revisao: 1,
          vigente: true,
          nomeDoArquivo: "despacho.docx",
          formato: "DOCX",
          tamanho: 10,
          sha256: SHA,
          temTexto: true,
          transcrito: false,
          anexadoPor: "Ana Souza",
          anexadoEm: "2026-12-15T13:00:00Z",
        },
        apontamentosAbertos: 0,
        abertosQueCondicionam: 0,
        totalDeApontamentos: 0,
        criadaPor: "Ana Souza",
        criadaEm: "2026-12-15T13:00:00Z",
        excluida: false,
      },
    ])
  })

  it("o erro do servidor chega à tela com o motivo", async () => {
    servidor.use(
      http.get(`${BASE}/manifestations`, () =>
        HttpResponse.json({ detail: "Processo de compra não encontrado." }, { status: 404 }),
      ),
    )
    const { listarManifestacoes } = await cliente()
    await expect(listarManifestacoes(PROCESSO)).rejects.toThrow("Processo de compra não encontrado.")
  })
})

describe("o detalhe e o texto", () => {
  it("o detalhe traz a manifestação, as revisões e os apontamentos, com e sem os opcionais", async () => {
    servidor.use(
      http.get(`${BASE}/manifestations/${MANIFESTACAO}`, () =>
        HttpResponse.json({ ...detalheApi, findings: [apontamentoApi, apontamentoMinimoApi] }),
      ),
    )
    const { detalharManifestacao } = await cliente()
    const detalhe = await detalharManifestacao(PROCESSO, MANIFESTACAO)

    expect(detalhe.manifestacao.rotulo).toBe(manifestacaoApi.label)
    expect(detalhe.arquivos).toHaveLength(1)
    expect(detalhe.apontamentos).toEqual([
      {
        id: APONTAMENTO,
        manifestacaoId: MANIFESTACAO,
        ordem: 1,
        resumo: "Incluir a memória de cálculo",
        trecho: "justificativa do quantitativo estimado",
        revisaoDeOrigem: 2,
        pagina: 3,
        documentoAlvo: "Cotação",
        secaoAlvo: { codigo: "COT-02", titulo: "Metodologia" },
        condicionaSeguimento: true,
        origem: "manual",
        situacao: "atendido",
        situacaoRotulo: "Atendido",
        forma: "DOCUMENT_RECTIFICATION",
        formaRotulo: "Retificação do documento",
        nota: "Memória incluída.",
        versaoQueAtendeu: 4,
        resolvidoPor: "Ana Souza",
        resolvidoEm: "2026-12-16T10:00:00Z",
        versao: 2,
        registradoPor: "Ana Souza",
        registradoEm: "2026-12-15T13:30:00Z",
      },
      {
        id: APONTAMENTO,
        manifestacaoId: MANIFESTACAO,
        ordem: 2,
        resumo: "Juntar a certidão",
        trecho: "juntar a certidão negativa",
        revisaoDeOrigem: 1,
        condicionaSeguimento: false,
        origem: "ia",
        situacao: "aberto",
        situacaoRotulo: "Aberto",
        versao: 0,
        registradoPor: "Ana Souza",
        registradoEm: "2026-12-15T13:30:00Z",
      },
    ])
  })

  it("o não acolhido vira a situação da tela", async () => {
    servidor.use(
      http.get(`${BASE}/manifestations/${MANIFESTACAO}`, () =>
        HttpResponse.json({ ...detalheApi, findings: [{ ...apontamentoMinimoApi, status: "NOT_ACCEPTED" }] }),
      ),
    )
    const { detalharManifestacao } = await cliente()
    expect((await detalharManifestacao(PROCESSO, MANIFESTACAO)).apontamentos[0]?.situacao).toBe("nao_acolhido")
  })

  it.each([
    ["EXTRACTED", "extraido"],
    ["TRANSCRIPTION", "transcricao"],
    ["NONE", "nenhum"],
  ])("o texto de fonte %s vira %s", async (fonte, esperada) => {
    servidor.use(
      http.get(`${BASE}/manifestations/${MANIFESTACAO}/text`, () =>
        HttpResponse.json({ revision: 2, source: fonte, text: "o texto", needsTranscription: fonte === "NONE" }),
      ),
    )
    const { lerTextoDaManifestacao } = await cliente()
    expect(await lerTextoDaManifestacao(PROCESSO, MANIFESTACAO)).toEqual({
      revisao: 2,
      fonte: esperada,
      texto: "o texto",
      precisaTranscricao: fonte === "NONE",
    })
  })
})

function capturarMultipart(caminho: string) {
  const capturado: { arquivo: File | null; dados: unknown; tipoDosDados: string | null } = {
    arquivo: null,
    dados: undefined,
    tipoDosDados: null,
  }
  servidor.use(
    http.post(caminho, async ({ request }) => {
      const corpo = await request.formData()
      capturado.arquivo = corpo.get("file") as File
      const dados = corpo.get("dados") as Blob
      capturado.tipoDosDados = dados.type
      capturado.dados = JSON.parse(await dados.text())
      return HttpResponse.json(caminho.endsWith("/files") ? detalheApi : manifestacaoApi, { status: 201 })
    }),
  )
  return capturado
}

function capturarJson(metodo: "put" | "post", caminho: string, resposta: Record<string, unknown>) {
  const capturado: { corpo: unknown } = { corpo: undefined }
  servidor.use(
    http[metodo](caminho, async ({ request }) => {
      capturado.corpo = await request.json()
      return HttpResponse.json(resposta)
    }),
  )
  return capturado
}

describe("a manifestação", () => {
  it("anexar manda o arquivo e os dados aparados, com o branco como nulo", async () => {
    const capturado = capturarMultipart(`${BASE}/manifestations`)
    const { anexarManifestacao } = await cliente()
    const arquivo = new File(["%PDF-1.7"], "Parecer 471.pdf", { type: "application/pdf" })

    const anexada = await anexarManifestacao(PROCESSO, arquivo, DADOS)

    expect(capturado.arquivo?.name).toBe("Parecer 471.pdf")
    expect(capturado.tipoDosDados).toBe("application/json")
    expect(capturado.dados).toEqual({
      kind: "TECHNICAL_OPINION",
      issuer: "Controladoria",
      issuerNumber: "12/2025",
      protocolNumber: null,
      issuedOn: "2025-12-01",
      pieceReference: null,
    })
    expect(anexada.id).toBe(MANIFESTACAO)
  })

  it("corrigir manda os dados e a versão lida; sem data, a data vai nula", async () => {
    const capturado = capturarJson("put", `${BASE}/manifestations/${MANIFESTACAO}`, detalheApi)
    const { corrigirManifestacao } = await cliente()

    const detalhe = await corrigirManifestacao(PROCESSO, MANIFESTACAO, { ...DADOS, emitidaEm: "" }, 3)

    expect(capturado.corpo).toEqual({
      kind: "TECHNICAL_OPINION",
      issuer: "Controladoria",
      issuerNumber: "12/2025",
      protocolNumber: null,
      issuedOn: null,
      pieceReference: null,
      version: 3,
    })
    expect(detalhe.manifestacao.versao).toBe(3)
  })

  it("corrigir com versão velha chega à tela com o motivo do servidor", async () => {
    servidor.use(
      http.put(`${BASE}/manifestations/${MANIFESTACAO}`, () =>
        HttpResponse.json(
          { detail: "Outra pessoa mudou esta manifestação. Recarregue para ver a versão atual." },
          { status: 412 },
        ),
      ),
    )
    const { corrigirManifestacao } = await cliente()
    await expect(corrigirManifestacao(PROCESSO, MANIFESTACAO, DADOS, 1)).rejects.toThrow(
      "Outra pessoa mudou esta manifestação. Recarregue para ver a versão atual.",
    )
  })

  it("trocar o arquivo manda o arquivo novo e a versão lida", async () => {
    const capturado = capturarMultipart(`${BASE}/manifestations/${MANIFESTACAO}/files`)
    const { trocarArquivoDaManifestacao } = await cliente()
    const arquivo = new File(["PK"], "parecer corrigido.docx")

    const detalhe = await trocarArquivoDaManifestacao(PROCESSO, MANIFESTACAO, arquivo, 3)

    expect(capturado.arquivo?.name).toBe("parecer corrigido.docx")
    expect(capturado.tipoDosDados).toBe("application/json")
    expect(capturado.dados).toEqual({ version: 3 })
    expect(detalhe.arquivos[0]?.revisao).toBe(2)
  })

  it("transcrever manda o texto e a versão", async () => {
    const capturado = capturarJson("put", `${BASE}/manifestations/${MANIFESTACAO}/transcription`, detalheApi)
    const { transcreverManifestacao } = await cliente()
    await transcreverManifestacao(PROCESSO, MANIFESTACAO, "O texto do parecer.", 3)
    expect(capturado.corpo).toEqual({ transcription: "O texto do parecer.", version: 3 })
  })

  it("excluir manda o motivo aparado e a versão", async () => {
    const capturado = capturarJson("post", `${BASE}/manifestations/${MANIFESTACAO}/exclusion`, detalheApi)
    const { excluirManifestacao } = await cliente()
    const detalhe = await excluirManifestacao(PROCESSO, MANIFESTACAO, "  Anexada em duplicidade. ", 3)
    expect(capturado.corpo).toEqual({ reason: "Anexada em duplicidade.", version: 3 })
    expect(detalhe.manifestacao.excluida).toBe(true)
  })

  it("baixar pede a revisão certa e devolve os bytes com o nome do servidor", async () => {
    const bytes = new Uint8Array([37, 80, 68, 70])
    servidor.use(
      http.get(
        `${BASE}/manifestations/${MANIFESTACAO}/files/1/file`,
        () =>
          new HttpResponse(bytes, {
            headers: {
              "Content-Type": "application/pdf",
              "Content-Disposition": "attachment; filename*=UTF-8''parecer%20471.pdf",
            },
          }),
      ),
    )
    const { baixarArquivoDaManifestacao } = await cliente()
    const { conteudo, nomeSugerido } = await baixarArquivoDaManifestacao(PROCESSO, MANIFESTACAO, 1)
    expect(new Uint8Array(await conteudo.arrayBuffer())).toEqual(bytes)
    expect(nomeSugerido).toBe("parecer 471.pdf")
  })
})

describe("o apontamento", () => {
  it("registrar manda o texto aparado e o documento no código da API", async () => {
    const capturado = capturarJson("post", `${BASE}/manifestations/${MANIFESTACAO}/findings`, apontamentoApi)
    const { registrarApontamento } = await cliente()

    const registrado = await registrarApontamento(PROCESSO, MANIFESTACAO, NOVO)

    expect(capturado.corpo).toEqual({
      summary: "Incluir a memória",
      excerpt: "justificativa do quantitativo estimado",
      page: 3,
      targetDocument: "COTACAO",
      targetSectionCode: "COT-02",
      conditionsProgress: true,
    })
    expect(registrado.ordem).toBe(1)
  })

  it("o trecho fora do texto chega com o motivo do servidor", async () => {
    servidor.use(
      http.post(`${BASE}/manifestations/${MANIFESTACAO}/findings`, () =>
        HttpResponse.json(
          { detail: "O trecho não está no texto da manifestação. Copie o trecho exatamente como está nela." },
          { status: 400 },
        ),
      ),
    )
    const { registrarApontamento } = await cliente()
    await expect(registrarApontamento(PROCESSO, MANIFESTACAO, NOVO)).rejects.toThrow(
      "O trecho não está no texto da manifestação.",
    )
  })

  it("corrigir sem documento manda documento e seção nulos, com a versão", async () => {
    const capturado = capturarJson("put", `${BASE}/findings/${APONTAMENTO}`, apontamentoMinimoApi)
    const { corrigirApontamento } = await cliente()

    await corrigirApontamento(
      PROCESSO,
      APONTAMENTO,
      { ...NOVO, pagina: null, documentoAlvo: null, secaoAlvo: "COT-02", condicionaSeguimento: false },
      2,
    )

    expect(capturado.corpo).toEqual({
      summary: "Incluir a memória",
      excerpt: "justificativa do quantitativo estimado",
      page: null,
      targetDocument: null,
      targetSectionCode: null,
      conditionsProgress: false,
      version: 2,
    })
  })

  it("excluir manda a versão na consulta e aceita a resposta vazia", async () => {
    let url = ""
    servidor.use(
      http.delete(`${BASE}/findings/${APONTAMENTO}`, ({ request }) => {
        url = request.url
        return new HttpResponse(null, { status: 204 })
      }),
    )
    const { excluirApontamento } = await cliente()
    await expect(excluirApontamento(PROCESSO, APONTAMENTO, 2)).resolves.toBeUndefined()
    expect(new URL(url).searchParams.get("version")).toBe("2")
  })

  it("atender manda a forma, a nota aparada, a versão do documento e a do apontamento", async () => {
    const capturado = capturarJson("put", `${BASE}/findings/${APONTAMENTO}/resolution`, apontamentoApi)
    const { atenderApontamento } = await cliente()

    const atendido = await atenderApontamento(
      PROCESSO,
      APONTAMENTO,
      { forma: "DOCUMENT_RECTIFICATION", nota: " Memória incluída. ", versaoQueAtendeu: 4 },
      1,
    )

    expect(capturado.corpo).toEqual({
      form: "DOCUMENT_RECTIFICATION",
      note: "Memória incluída.",
      attendedVersion: 4,
      version: 1,
    })
    expect(atendido.situacao).toBe("atendido")
  })

  it("atender sem nota manda a nota nula", async () => {
    const capturado = capturarJson("put", `${BASE}/findings/${APONTAMENTO}/resolution`, apontamentoApi)
    const { atenderApontamento } = await cliente()
    await atenderApontamento(PROCESSO, APONTAMENTO, { forma: "DOCUMENT_ATTACHMENT", nota: "  ", versaoQueAtendeu: null }, 1)
    expect(capturado.corpo).toEqual({ form: "DOCUMENT_ATTACHMENT", note: null, attendedVersion: null, version: 1 })
  })

  it("reabrir manda a versão na consulta e devolve o apontamento aberto", async () => {
    let url = ""
    servidor.use(
      http.delete(`${BASE}/findings/${APONTAMENTO}/resolution`, ({ request }) => {
        url = request.url
        return HttpResponse.json(apontamentoMinimoApi)
      }),
    )
    const { reabrirApontamento } = await cliente()
    const reaberto = await reabrirApontamento(PROCESSO, APONTAMENTO, 3)
    expect(new URL(url).searchParams.get("version")).toBe("3")
    expect(reaberto.situacao).toBe("aberto")
  })
})
