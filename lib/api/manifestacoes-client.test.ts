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
  fileName: "Parecer 9.pdf",
  mediaType: "application/pdf",
  byteSize: 91_204,
  sha256: SHA,
  textAvailable: false,
  transcribed: true,
  transcribedByAi: true,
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
  issuerNumber: "9/2026",
  protocolNumber: "4321/2025",
  issuedOn: "2025-12-01",
  pieceReference: "fls. 40-44",
  label: "Parecer jurídico nº 9/2026 · Procuradoria Municipal",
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
    transcribedByAi: false,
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
        numeroDoEmissor: "9/2026",
        protocolo: "4321/2025",
        emitidaEm: "2025-12-01",
        peca: "fls. 40-44",
        rotulo: "Parecer jurídico nº 9/2026 · Procuradoria Municipal",
        versao: 3,
        arquivoVigente: {
          revisao: 2,
          vigente: true,
          nomeDoArquivo: "Parecer 9.pdf",
          formato: "PDF",
          tamanho: 91_204,
          sha256: SHA,
          temTexto: false,
          transcrito: true,
          transcritoPelaIa: true,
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
          transcritoPelaIa: false,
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
    const arquivo = new File(["%PDF-1.7"], "Parecer 9.pdf", { type: "application/pdf" })

    const anexada = await anexarManifestacao(PROCESSO, arquivo, DADOS)

    expect(capturado.arquivo?.name).toBe("Parecer 9.pdf")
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
              "Content-Disposition": "attachment; filename*=UTF-8''parecer%209.pdf",
            },
          }),
      ),
    )
    const { baixarArquivoDaManifestacao } = await cliente()
    const { conteudo, nomeSugerido } = await baixarArquivoDaManifestacao(PROCESSO, MANIFESTACAO, 1)
    expect(new Uint8Array(await conteudo.arrayBuffer())).toEqual(bytes)
    expect(nomeSugerido).toBe("parecer 9.pdf")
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

describe("a leitura pela IA (ADR-112)", () => {
  const LEITURA = `${BASE}/manifestations/${MANIFESTACAO}/reading`

  it("as Pendências internas vêm marcadas, com o arquivo de texto e os itens de origem Aviso", async () => {
    servidor.use(
      http.get(`${BASE}/manifestations/${MANIFESTACAO}`, () =>
        HttpResponse.json({
          manifestation: {
            ...manifestacaoMinimaApi,
            kind: "OTHER",
            internal: true,
            currentFile: { ...manifestacaoMinimaApi.currentFile, mediaType: "text/plain", fileName: "pendencias.txt" },
          },
          files: [],
          findings: [{ ...apontamentoMinimoApi, origin: "WARNING" }],
        }),
      ),
    )
    const { detalharManifestacao } = await cliente()
    const detalhe = await detalharManifestacao(PROCESSO, MANIFESTACAO)
    expect(detalhe.manifestacao.interna).toBe(true)
    expect(detalhe.manifestacao.arquivoVigente.formato).toBe("Texto")
    expect(detalhe.apontamentos[0]?.origem).toBe("aviso")
  })

  it("as Orientações herdadas vêm internas e herdadas; as outras, não herdadas (ADR-126)", async () => {
    servidor.use(
      http.get(`${BASE}/manifestations`, () =>
        HttpResponse.json([
          { ...manifestacaoMinimaApi, kind: "OTHER", internal: true, inherited: true },
          { ...manifestacaoMinimaApi, id: "outra", inherited: false },
        ]),
      ),
    )
    const { listarManifestacoes } = await cliente()
    const [herdada, comum] = await listarManifestacoes(PROCESSO)
    expect(herdada?.interna).toBe(true)
    expect(herdada?.herdada).toBe(true)
    expect(comum?.herdada).toBe(false)
  })

  it("a homologação ligada traz a manifestação e a revisão de origem", async () => {
    servidor.use(
      http.get(`${BASE}/manifestations`, () =>
        HttpResponse.json([{ ...manifestacaoMinimaApi, sourceManifestationId: "origem-1", sourceRevision: 2 }]),
      ),
    )
    const { listarManifestacoes } = await cliente()
    const [ligada] = await listarManifestacoes(PROCESSO)
    expect(ligada?.origem).toEqual({ manifestacaoId: "origem-1", revisao: 2 })
  })

  it("a prévia manda o intervalo e traduz os parágrafos, o processo citado e os limites", async () => {
    const capturado = capturarJson("post", `${LEITURA}/preview`, {
      revision: 2,
      pageCount: 3,
      paragraphs: [
        { index: 0, page: 1, text: "CPF [CPF], e-mail [EMAIL]", detections: ["CPF", "EMAIL"] },
        { index: 1, text: "Fone [TELEFONE], [OAB]", detections: ["PHONE", "OAB"] },
      ],
      processCheck: { cited: ["4321/2026"], expected: "4321/2026", matches: true, mismatch: false },
      linkedAlready: true,
      maxCalls: 3,
      maxCallLength: 60000,
      maxFindings: 15,
    })
    const { previaDaLeitura } = await cliente()

    const previa = await previaDaLeitura(PROCESSO, MANIFESTACAO, { paginaInicial: 2, paginaFinal: null })

    expect(capturado.corpo).toEqual({ pageFrom: 2, pageTo: null })
    expect(previa).toEqual({
      revisao: 2,
      paginas: 3,
      paragrafos: [
        { indice: 0, pagina: 1, texto: "CPF [CPF], e-mail [EMAIL]", dadosMascarados: ["cpf", "email"] },
        { indice: 1, texto: "Fone [TELEFONE], [OAB]", dadosMascarados: ["telefone", "oab"] },
      ],
      processo: { citados: ["4321/2026"], esperado: "4321/2026", confere: true, diverge: false },
      homologacaoJaLigada: true,
      maxChamadas: 3,
      tamanhoDaChamada: 60000,
      maxApontamentos: 15,
    })
  })

  it("sem páginas e sem número no processo, a prévia deixa os dois de fora", async () => {
    capturarJson("post", `${LEITURA}/preview`, {
      revision: 1,
      paragraphs: [],
      processCheck: { cited: [], matches: false, mismatch: false },
      linkedAlready: false,
      maxCalls: 3,
      maxCallLength: 60000,
      maxFindings: 15,
    })
    const { previaDaLeitura } = await cliente()
    const previa = await previaDaLeitura(PROCESSO, MANIFESTACAO, { paginaInicial: null, paginaFinal: null })
    expect(previa).not.toHaveProperty("paginas")
    expect(previa.processo).toEqual({ citados: [], confere: false, diverge: false })
  })

  it("ler manda a revisão, os tirados, o intervalo e a ciência, e traduz as propostas", async () => {
    const capturado = capturarJson("post", LEITURA, {
      revision: 2,
      proposals: [
        {
          index: 0,
          summary: "Juntar a CNDT",
          excerpt: "juntar a certidão",
          page: 2,
          targetDocument: "COTACAO",
          targetSectionCode: "COT-02",
          targetSectionTitle: "Metodologia",
          conditionsProgress: true,
          conditionedByHomologation: true, sectionSuggested: true, refersTo: [
            { manifestation: "Parecer 9", manifestationId: "m-9", item: "4", text: "Juntar a certidão", status: "ATTENDED" },
            { manifestation: "Parecer 8", manifestationId: "m-8", item: "2" },
          ],
          inHomologation: false,
          alreadyRecordedItem: 1,
          unplannedDocument: "EDITAL",
          conditionNotice: "Confira.",
        },
        {
          index: 1,
          summary: "Republicar",
          excerpt: "Determino a republicação",
          // Código sem título não vira seção.
          targetSectionCode: "X",
          conditionsProgress: false,
          conditionedByHomologation: false, sectionSuggested: false, refersTo: [],
          inHomologation: true,
        },
      ],
      homologation: { start: 120, page: 3, opening: "DESPACHO DE HOMOLOGAÇÃO" },
      linkedAlready: false,
      sentParagraphs: 6,
      calls: 1,
      moreFindings: true,
      interrupted: true,
      uncovered: [
        { paragraph: 3, page: 2, excerpt: "Solicita-se a certidão." },
        { paragraph: 5, excerpt: "Requer-se cópia." },
      ],
      leftOver: { paragraph: 7, page: 4 },
    })
    const { lerComIa } = await cliente()

    const leitura = await lerComIa(PROCESSO, MANIFESTACAO, {
      revisao: 2,
      tirados: [0],
      paginaInicial: null,
      paginaFinal: 3,
      ciencia: true,
    })

    expect(capturado.corpo).toEqual({
      revision: 2,
      excludedParagraphs: [0],
      pageFrom: null,
      pageTo: 3,
      acknowledged: true,
    })
    expect(leitura).toEqual({
      revisao: 2,
      propostas: [
        {
          indice: 0,
          resumo: "Juntar a CNDT",
          trecho: "juntar a certidão",
          pagina: 2,
          documentoAlvo: "Cotação",
          secaoAlvo: { codigo: "COT-02", titulo: "Metodologia" },
          condicionaSeguimento: true,
          citadoPelaHomologacao: true,
          naHomologacao: false,
          itemJaRegistrado: 1,
          documentoForaDoProcesso: "Edital",
          avisoDaCondicao: "Confira.",
          secaoPrevista: true,
          refereA: [
            { manifestacao: "Parecer 9", item: "4", texto: "Juntar a certidão", situacao: "atendido" },
            { manifestacao: "Parecer 8", item: "2" },
          ],
        },
        {
          indice: 1,
          resumo: "Republicar",
          trecho: "Determino a republicação",
          condicionaSeguimento: false,
          citadoPelaHomologacao: false,
          naHomologacao: true,
        },
      ],
      homologacao: { inicio: 120, pagina: 3, abertura: "DESPACHO DE HOMOLOGAÇÃO" },
      homologacaoJaLigada: false,
      paragrafosEnviados: 6,
      chamadas: 1,
      maisApontamentos: true,
      sobra: { paragrafo: 7, pagina: 4 },
      interrompida: true,
      semProposta: [
        { paragrafo: 3, pagina: 2, trecho: "Solicita-se a certidão." },
        { paragrafo: 5, trecho: "Requer-se cópia." },
      ],
    })
  })

  it("sem homologação e com sobra sem página, deixa de fora o que não veio", async () => {
    capturarJson("post", LEITURA, {
      revision: 1,
      proposals: [],
      homologation: { start: 10, opening: "HOMOLOGO" },
      linkedAlready: false,
      sentParagraphs: 2,
      calls: 1,
      moreFindings: false,
      interrupted: false,
      uncovered: [],
      leftOver: { paragraph: 3 },
    })
    const { lerComIa } = await cliente()
    const envio = { revisao: 1, tirados: [], paginaInicial: null, paginaFinal: null, ciencia: true }
    const leitura = await lerComIa(PROCESSO, MANIFESTACAO, envio)
    expect(leitura.homologacao).toEqual({ inicio: 10, abertura: "HOMOLOGO" })
    expect(leitura.sobra).toEqual({ paragrafo: 3 })

    capturarJson("post", LEITURA, {
      revision: 1,
      proposals: [],
      linkedAlready: true,
      sentParagraphs: 2,
      calls: 1,
      moreFindings: false,
      interrupted: false,
      uncovered: [],
    })
    const semNada = await lerComIa(PROCESSO, MANIFESTACAO, envio)
    expect(semNada).not.toHaveProperty("homologacao")
    expect(semNada).not.toHaveProperty("sobra")
  })

  it("confirmar manda os itens e a homologação com os dados aparados, e devolve o que foi gravado", async () => {
    const capturado = capturarJson("post", `${LEITURA}/confirmation`, {
      findings: [apontamentoMinimoApi],
      homologation: { ...manifestacaoMinimaApi, kind: "AUTHORITY_DECISION", sourceManifestationId: MANIFESTACAO, sourceRevision: 2 },
    })
    const { confirmarLeitura } = await cliente()

    const confirmada = await confirmarLeitura(PROCESSO, MANIFESTACAO, {
      revisao: 2,
      itens: [{ apontamento: NOVO, naHomologacao: true }],
      homologacao: { inicio: 120, dados: { ...DADOS, tipo: "AUTHORITY_DECISION" } },
    })

    expect(capturado.corpo).toEqual({
      revision: 2,
      items: [
        {
          finding: {
            summary: "Incluir a memória",
            excerpt: "justificativa do quantitativo estimado",
            page: 3,
            targetDocument: "COTACAO",
            targetSectionCode: "COT-02",
            conditionsProgress: true,
          },
          inHomologation: true,
        },
      ],
      homologation: {
        start: 120,
        details: {
          kind: "AUTHORITY_DECISION",
          issuer: "Controladoria",
          issuerNumber: "12/2025",
          protocolNumber: null,
          issuedOn: "2025-12-01",
          pieceReference: null,
        },
      },
    })
    expect(confirmada.apontamentos).toHaveLength(1)
    expect(confirmada.apontamentos[0]?.origem).toBe("ia")
    expect(confirmada.homologacao?.origem).toEqual({ manifestacaoId: MANIFESTACAO, revisao: 2 })
  })

  it("confirmar só itens manda a homologação nula e não devolve homologação", async () => {
    const capturado = capturarJson("post", `${LEITURA}/confirmation`, { findings: [] })
    const { confirmarLeitura } = await cliente()
    const confirmada = await confirmarLeitura(PROCESSO, MANIFESTACAO, { revisao: 1, itens: [], homologacao: null })
    expect(capturado.corpo).toEqual({ revision: 1, items: [], homologation: null })
    expect(confirmada).toEqual({ apontamentos: [] })
  })
})

describe("a leitura da imagem pela IA (ADR-127)", () => {
  const IMAGEM = `${BASE}/manifestations/${MANIFESTACAO}/image-reading`

  it("a prévia manda o intervalo e traduz as páginas, as chamadas e os limites", async () => {
    const capturado = capturarJson("post", `${IMAGEM}/preview`, {
      revision: 2,
      fileName: "Integra.pdf",
      byteSize: 36_200_000,
      pageCount: 222,
      pageFrom: 178,
      pageTo: 182,
      calls: 1,
      sentBytes: 900_000,
      rangeRequired: true,
      linkedAlready: false,
      maxPages: 15,
      maxPagesPerCall: 5,
      maxFindings: 15,
    })
    const { previaDaLeituraDaImagem } = await cliente()

    const previa = await previaDaLeituraDaImagem(PROCESSO, MANIFESTACAO, { paginaInicial: 178, paginaFinal: 182 })

    expect(capturado.corpo).toEqual({ pageFrom: 178, pageTo: 182 })
    expect(previa).toEqual({
      revisao: 2,
      nomeDoArquivo: "Integra.pdf",
      tamanho: 36_200_000,
      paginas: 222,
      paginaInicial: 178,
      paginaFinal: 182,
      chamadas: 1,
      bytesEnviados: 900_000,
      intervaloObrigatorio: true,
      homologacaoJaLigada: false,
      maxPaginas: 15,
      maxPaginasPorChamada: 5,
      maxApontamentos: 15,
    })
  })

  it("ler manda a revisão, o intervalo e a ciência, e devolve as páginas, as propostas e a homologação", async () => {
    const capturado = capturarJson("post", IMAGEM, {
      revision: 2,
      pageFrom: 3,
      pageTo: 4,
      pages: [
        { page: 3, text: "DESPACHO" },
        { page: 4, text: "", unread: true },
      ],
      proposals: [
        {
          index: 0,
          summary: "Juntar a CNDT",
          excerpt: "juntar a certidão negativa",
          page: 3,
          targetDocument: "TR",
          targetSectionCode: "TR-05",
          targetSectionTitle: "Habilitação",
          conditionsProgress: true,
          conditionedByHomologation: false, sectionSuggested: false, refersTo: [],
          inHomologation: false,
          alreadyRecordedItem: 2,
        },
        { index: 1, summary: "Ajustar", excerpt: "ajustar o objeto", conditionsProgress: false, conditionedByHomologation: true, sectionSuggested: false, refersTo: [], inHomologation: true },
      ],
      homologation: { page: 4, opening: "DESPACHO DE HOMOLOGAÇÃO" },
      linkedAlready: false,
      calls: 1,
      sentBytes: 400_000,
      moreFindings: true,
      interrupted: false,
      uncovered: [],
      processCheck: { cited: ["7788/2025"], expected: "3150/2026", matches: false, mismatch: true },
    })
    const { lerImagemComIa } = await cliente()

    const leitura = await lerImagemComIa(PROCESSO, MANIFESTACAO, {
      revisao: 2,
      paginaInicial: 3,
      paginaFinal: 4,
      ciencia: true,
    })

    expect(capturado.corpo).toEqual({ revision: 2, pageFrom: 3, pageTo: 4, acknowledged: true })
    expect(leitura).toEqual({
      revisao: 2,
      paginaInicial: 3,
      paginaFinal: 4,
      paginas: [
        { pagina: 3, texto: "DESPACHO" },
        { pagina: 4, texto: "", naoLida: true },
      ],
      propostas: [
        {
          indice: 0,
          resumo: "Juntar a CNDT",
          trecho: "juntar a certidão negativa",
          pagina: 3,
          documentoAlvo: "TR",
          secaoAlvo: { codigo: "TR-05", titulo: "Habilitação" },
          condicionaSeguimento: true,
          citadoPelaHomologacao: false,
          naHomologacao: false,
          itemJaRegistrado: 2,
        },
        {
          indice: 1,
          resumo: "Ajustar",
          trecho: "ajustar o objeto",
          condicionaSeguimento: false,
          citadoPelaHomologacao: true,
          naHomologacao: true,
        },
      ],
      homologacao: { pagina: 4, abertura: "DESPACHO DE HOMOLOGAÇÃO" },
      homologacaoJaLigada: false,
      chamadas: 1,
      bytesEnviados: 400_000,
      maisApontamentos: true,
      processo: { citados: ["7788/2025"], esperado: "3150/2026", confere: false, diverge: true },
    })
  })

  it("ler sem homologação nem página dela e sem processo esperado não inventa os campos", async () => {
    servidor.use(
      http.post(IMAGEM, () =>
        HttpResponse.json({
          revision: 1,
          pageFrom: 1,
          pageTo: 1,
          pages: [{ page: 1, text: "Despacho." }],
          proposals: [],
          linkedAlready: true,
          calls: 1,
          sentBytes: 10,
          moreFindings: false,
          interrupted: false,
          uncovered: [],
          processCheck: { cited: [], matches: false, mismatch: false },
        }),
      ),
    )
    const { lerImagemComIa } = await cliente()
    const envio = { revisao: 1, paginaInicial: null, paginaFinal: null, ciencia: true }
    const semNada = await lerImagemComIa(PROCESSO, MANIFESTACAO, envio)
    expect(semNada).not.toHaveProperty("homologacao")
    expect(semNada.processo).toEqual({ citados: [], confere: false, diverge: false })
    expect(semNada.homologacaoJaLigada).toBe(true)

    servidor.use(
      http.post(IMAGEM, () =>
        HttpResponse.json({
          revision: 1,
          pageFrom: 1,
          pageTo: 1,
          pages: [{ page: 1, text: "HOMOLOGO." }],
          proposals: [],
          homologation: { opening: "HOMOLOGO." },
          linkedAlready: false,
          calls: 1,
          sentBytes: 10,
          moreFindings: false,
          interrupted: false,
          uncovered: [],
          processCheck: { cited: [], matches: false, mismatch: false },
        }),
      ),
    )
    const semPagina = await lerImagemComIa(PROCESSO, MANIFESTACAO, envio)
    expect(semPagina.homologacao).toEqual({ abertura: "HOMOLOGO." })
  })

  it("confirmar manda a versão, as páginas, os itens e a homologação pela abertura, e devolve o que foi gravado", async () => {
    const capturado = capturarJson("post", `${IMAGEM}/confirmation`, {
      findings: [apontamentoMinimoApi],
      homologation: { ...manifestacaoMinimaApi, kind: "AUTHORITY_DECISION", sourceManifestationId: MANIFESTACAO, sourceRevision: 2 },
    })
    const { confirmarLeituraDaImagem } = await cliente()

    const confirmada = await confirmarLeituraDaImagem(PROCESSO, MANIFESTACAO, {
      revisao: 2,
      versao: 4,
      paginas: [
        { pagina: 3, texto: "DESPACHO" },
        { pagina: 4, texto: "DESPACHO DE HOMOLOGAÇÃO" },
      ],
      itens: [{ apontamento: NOVO, naHomologacao: true }],
      homologacao: { abertura: "DESPACHO DE HOMOLOGAÇÃO", dados: { ...DADOS, tipo: "AUTHORITY_DECISION" } },
    })

    expect(capturado.corpo).toEqual({
      revision: 2,
      version: 4,
      pages: [
        { page: 3, text: "DESPACHO" },
        { page: 4, text: "DESPACHO DE HOMOLOGAÇÃO" },
      ],
      items: [
        {
          finding: {
            summary: "Incluir a memória",
            excerpt: "justificativa do quantitativo estimado",
            page: 3,
            targetDocument: "COTACAO",
            targetSectionCode: "COT-02",
            conditionsProgress: true,
          },
          inHomologation: true,
        },
      ],
      homologation: {
        opening: "DESPACHO DE HOMOLOGAÇÃO",
        details: {
          kind: "AUTHORITY_DECISION",
          issuer: "Controladoria",
          issuerNumber: "12/2025",
          protocolNumber: null,
          issuedOn: "2025-12-01",
          pieceReference: null,
        },
      },
    })
    expect(confirmada.apontamentos).toHaveLength(1)
    expect(confirmada.homologacao?.origem).toEqual({ manifestacaoId: MANIFESTACAO, revisao: 2 })
  })

  it("confirmar só a transcrição manda os itens vazios e a homologação nula", async () => {
    const capturado = capturarJson("post", `${IMAGEM}/confirmation`, { findings: [] })
    const { confirmarLeituraDaImagem } = await cliente()
    const confirmada = await confirmarLeituraDaImagem(PROCESSO, MANIFESTACAO, {
      revisao: 1,
      versao: 0,
      paginas: [
        { pagina: 1, texto: "Despacho conferido." },
        { pagina: 2, texto: "", naoLida: true },
      ],
      itens: [],
      homologacao: null,
    })
    expect(capturado.corpo).toEqual({
      revision: 1,
      version: 0,
      pages: [
        { page: 1, text: "Despacho conferido." },
        { page: 2, text: "", unread: true },
      ],
      items: [],
      homologation: null,
    })
    expect(confirmada).toEqual({ apontamentos: [] })
  })
})

describe("a conferência dos apontamentos (ADR-113)", () => {
  const CONFERENCIA = `${BASE}/manifestations/${MANIFESTACAO}/check`
  const fatosVazios = { requestedInRecord: [], appropriationInRecord: false, similarAttended: [], otherPieces: [] }
  const completa = {
    situation: "POSSIBLE_DIVERGENCE",
    explanation: "O pedido e a norma não batem neste ponto.",
    document: "EDITAL",
    findingExcerpt: "inclusão da matriz de riscos",
    regulationCitation: "Decreto nº 10.210/2025, art. 4º",
    regulationProvision: "inciso II",
    regulationExcerpt: "II - grande vulto",
    regulationScope: "ORGANIZATION",
    regulationVersions: null,
    withoutRegulation: false,
    outdated: true,
    checkedBy: "Ana Souza",
    checkedAt: "2026-12-16T14:00:00Z",
  }

  it("a consulta traduz os fatos e a conferência completa; a vazia deixa de fora o que não veio", async () => {
    servidor.use(
      http.get(CONFERENCIA, () =>
        HttpResponse.json({
          findings: [
            {
              findingId: APONTAMENTO,
              position: 1,
              status: "OPEN",
              facts: {
                requestedInRecord: [{ document: "COTACAO", where: "v2" }],
                appropriationInRecord: true,
                otherPieces: ["Certidão nº 3"],
                similarAttended: [{ findingId: "a", manifestationId: "m", manifestation: "Parecer", position: 4 }],
              },
              lastCheck: completa,
            },
            {
              findingId: "outro",
              position: 2,
              status: "ATTENDED",
              facts: fatosVazios,
              lastCheck: {
                ...completa,
                situation: "NO_DIVERGENCE",
                document: null,
                findingExcerpt: null,
                regulationCitation: "Lei nº 14.133/2021, art. 18",
                regulationProvision: null,
                regulationExcerpt: null,
                regulationScope: "GENERAL",
                outdated: false,
              },
            },
            {
              findingId: "terceiro",
              position: 3,
              status: "NOT_ACCEPTED",
              facts: fatosVazios,
              lastCheck: {
                ...completa,
                situation: "UNDETERMINED",
                document: null,
                findingExcerpt: null,
                regulationCitation: null,
                regulationProvision: null,
                regulationExcerpt: null,
                regulationScope: null,
                withoutRegulation: true,
                sectionExcerpt: "O prazo é de 30 dias.",
              },
            },
            { findingId: "quarto", position: 4, status: "OPEN", facts: fatosVazios, lastCheck: null },
          ],
          checked: [],
          notChecked: [],
          calls: 0,
        }),
      ),
    )
    const { conferenciaDosApontamentos } = await cliente()
    const lida = await conferenciaDosApontamentos(PROCESSO, MANIFESTACAO)
    expect(lida.itens[0]).toEqual({
      apontamentoId: APONTAMENTO,
      ordem: 1,
      situacao: "aberto",
      fatos: {
        documentosNosAutos: [{ documento: "Cotação", onde: "v2" }],
        dotacaoNosAutos: true,
        outrasPecas: ["Certidão nº 3"],
        parecidosAtendidos: [{ apontamentoId: "a", manifestacaoId: "m", manifestacao: "Parecer", ordem: 4 }],
      },
      ultima: {
        situacao: "possivel_divergencia",
        explicacao: "O pedido e a norma não batem neste ponto.",
        documento: "Edital",
        trechoDoPedido: "inclusão da matriz de riscos",
        norma: {
          citacao: "Decreto nº 10.210/2025, art. 4º",
          dispositivo: "inciso II",
          trecho: "II - grande vulto",
          doOrgao: true,
        },
        semNorma: false,
        desatualizada: true,
        conferidaPor: "Ana Souza",
        conferidaEm: "2026-12-16T14:00:00Z",
      },
    })
    expect(lida.itens[1]?.situacao).toBe("atendido")
    expect(lida.itens[1]?.ultima).toEqual({
      situacao: "sem_divergencia",
      explicacao: "O pedido e a norma não batem neste ponto.",
      norma: { citacao: "Lei nº 14.133/2021, art. 18", doOrgao: false },
      semNorma: false,
      desatualizada: false,
      conferidaPor: "Ana Souza",
      conferidaEm: "2026-12-16T14:00:00Z",
    })
    expect(lida.itens[2]?.situacao).toBe("nao_acolhido")
    expect(lida.itens[2]?.ultima?.situacao).toBe("indeterminada")
    expect(lida.itens[2]?.ultima?.semNorma).toBe(true)
    expect(lida.itens[2]?.ultima).not.toHaveProperty("norma")
    expect(lida.itens[2]?.ultima?.daSecao).toEqual({ origem: "Texto do documento", trecho: "O prazo é de 30 dias." })
    expect(lida.itens[3]).not.toHaveProperty("ultima")
    expect(lida).toMatchObject({ conferidos: [], naoConferidos: [], chamadas: 0 })
  })

  it("a prévia manda os tirados e traduz o processo e os itens; sem natureza nem fundamento, deixa de fora", async () => {
    const processo = {
      object: "Papel A4",
      modality: "Pregão eletrônico",
      estimatedValue: "R$ 10,00",
      documents: [],
      appropriation: false,
      contexts: ["Serviço continuado"],
      urgent: true,
    }
    const capturado = capturarJson("post", `${CONFERENCIA}/preview`, {
      process: { ...processo, nature: "Bens", legalBasis: "Lei 14.133/2021, art. 75, II" },
      items: [
        {
          findingId: APONTAMENTO,
          position: 1,
          summary: "Juntar o TR",
          excerpt: "Joana, CPF [CPF], [E-MAIL], [TELEFONE], [OAB]",
          detections: ["CPF", "EMAIL", "PHONE", "OAB"],
          regulations: ["Lei nº 14.133/2021, art. 18"],
          sections: ["TR, seção 2"],
          facts: ["Prazo: 30 dias"],
          withoutRegulation: false,
          fits: false,
        },
      ],
      calls: 3,
      maxCalls: 3,
      maxTextLength: 60000,
      notice: "O valor é sigiloso.",
    })
    const { previaDaConferencia } = await cliente()
    const previa = await previaDaConferencia(PROCESSO, MANIFESTACAO, ["x"])
    expect(capturado.corpo).toEqual({ excludedFindings: ["x"] })
    expect(previa).toEqual({
      processo: {
        objeto: "Papel A4",
        modalidade: "Pregão eletrônico",
        natureza: "Bens",
        fundamento: "Lei 14.133/2021, art. 75, II",
        valor: "R$ 10,00",
        documentos: [],
        dotacao: false,
        contextos: ["Serviço continuado"],
        urgente: true,
      },
      aviso: "O valor é sigiloso.",
      itens: [
        {
          apontamentoId: APONTAMENTO,
          ordem: 1,
          resumo: "Juntar o TR",
          trecho: "Joana, CPF [CPF], [E-MAIL], [TELEFONE], [OAB]",
          dadosMascarados: ["cpf", "email", "telefone", "oab"],
          normas: ["Lei nº 14.133/2021, art. 18"],
          secoes: ["TR, seção 2"],
          autos: ["Prazo: 30 dias"],
          semNorma: false,
          cabe: false,
        },
      ],
      chamadas: 3,
      maxChamadas: 3,
      tamanhoDaChamada: 60000,
    })

    capturarJson("post", `${CONFERENCIA}/preview`, {
      process: { ...processo, nature: null, legalBasis: null },
      items: [],
      calls: 0,
      maxCalls: 3,
      maxTextLength: 60000,
    })
    const semDados = await previaDaConferencia(PROCESSO, MANIFESTACAO, [])
    expect(semDados.processo).not.toHaveProperty("natureza")
    expect(semDados.processo).not.toHaveProperty("fundamento")
  })

  it("conferir manda os tirados e a ciência, e devolve o que foi conferido", async () => {
    const capturado = capturarJson("post", CONFERENCIA, {
      findings: [],
      checked: [APONTAMENTO],
      notChecked: ["outro"],
      calls: 2,
      notice: "O valor é sigiloso.",
    })
    const { conferirComIa } = await cliente()
    const feita = await conferirComIa(PROCESSO, MANIFESTACAO, { tirados: ["x"], ciencia: true })
    expect(capturado.corpo).toEqual({ excludedFindings: ["x"], acknowledged: true })
    expect(feita).toEqual({ itens: [], conferidos: [APONTAMENTO], naoConferidos: ["outro"], chamadas: 2, aviso: "O valor é sigiloso." })
  })
})

describe("os apontamentos do documento (ADR-114)", () => {
  it("traduz os itens com a conferência, o motivo de vir desmarcado e o detalhe da retificação", async () => {
    servidor.use(
      http.get(`${BASE}/documents/ETP/findings`, () =>
        HttpResponse.json({
          findings: [
            {
              finding: apontamentoMinimoApi,
              manifestation: "Parecer jurídico nº 9/2026 · Procuradoria Municipal",
              checkSituation: "ALREADY_IN_RECORD",
              holdBack: "A conferência diz que o documento pedido já está nos autos.",
              readingCorrections: [{ where: "\"30 dias\"", read: "\"60 dias\"" }],
            },
            { finding: apontamentoApi, manifestation: "Despacho", readingCorrections: [] },
          ],
          rectificationDetail: "Atendimento ao Parecer jurídico nº 9/2026, item 1",
        }),
      ),
    )
    const { listarApontamentosDoDocumento } = await cliente()

    const lista = await listarApontamentosDoDocumento(PROCESSO, "ETP")
    expect(lista.detalheDaRetificacao).toBe("Atendimento ao Parecer jurídico nº 9/2026, item 1")
    expect(lista.itens).toHaveLength(2)
    expect(lista.itens[0]).toMatchObject({
      apontamento: { id: APONTAMENTO, ordem: 2, situacao: "aberto" },
      manifestacao: "Parecer jurídico nº 9/2026 · Procuradoria Municipal",
      conferencia: "nos_autos",
      motivoDesmarcado: "A conferência diz que o documento pedido já está nos autos.",
      trocas: [{ ondeSeLe: "\"30 dias\"", leiaSe: "\"60 dias\"" }],
    })
    expect(lista.itens[1]).toEqual({
      apontamento: expect.objectContaining({ versaoQueAtendeu: 4 }),
      manifestacao: "Despacho",
      trocas: [],
    })
  })

  it("sem item nem detalhe, a lista vem vazia e sem detalhe; servidor anterior à ADR-126, nenhum herdado", async () => {
    servidor.use(http.get(`${BASE}/documents/TR/findings`, () => HttpResponse.json({ findings: [] })))
    const { listarApontamentosDoDocumento } = await cliente()
    expect(await listarApontamentosDoDocumento(PROCESSO, "TR")).toEqual({ itens: [], herdadosAbertos: 0 })
  })

  it("traz os pontos de atenção herdados abertos, que valem para todo documento (ADR-126)", async () => {
    servidor.use(
      http.get(`${BASE}/documents/TR/findings`, () => HttpResponse.json({ findings: [], inheritedOpen: 3 })),
    )
    const { listarApontamentosDoDocumento } = await cliente()
    expect(await listarApontamentosDoDocumento(PROCESSO, "TR")).toEqual({ itens: [], herdadosAbertos: 3 })
  })
})

describe("o despacho de resposta", () => {
  const ROTA = `${BASE}/manifestations/${MANIFESTACAO}`
  const despachoApi = {
    id: "1d2e3f00-4444-4555-8666-777788889999",
    version: 2,
    text: "DO: Secretaria\nTexto.",
    board: "ITEM | APONTAMENTO\n1 | Juntar a CND",
    findingsTotal: 2,
    findingsOpen: 1,
    createdBy: "Ana Souza",
    createdAt: "2026-12-17T13:00:00Z",
    files: [
      { format: "DOCX", fileName: "P-DESPACHO-v2.docx", byteSize: 900, sha256: SHA, verificationCode: "ABCD-1234-EF00" },
      { format: "PDF", fileName: "P-DESPACHO-v2.pdf", byteSize: 800, sha256: SHA, verificationCode: "ABCD-1234-EF00" },
    ],
  }

  it("a proposta vem no vocabulário da tela", async () => {
    servidor.use(
      http.get(`${ROTA}/response/proposal`, () =>
        HttpResponse.json({
          text: "DO: Secretaria",
          board: [
            {
              position: 1,
              summary: "Juntar a CND",
              excerpt: '"juntar" (p. 2)',
              attendance: "Aberto",
              measure: "Sem providência registrada",
              open: true,
            },
          ],
          findingsTotal: 1,
          findingsOpen: 1,
          version: 0,
        }),
      ),
    )
    const { propostaDoDespacho } = await cliente()
    expect(await propostaDoDespacho(PROCESSO, MANIFESTACAO)).toEqual({
      texto: "DO: Secretaria",
      quadro: [
        {
          item: 1,
          apontamento: "Juntar a CND",
          trecho: '"juntar" (p. 2)',
          atendimento: "Aberto",
          providencia: "Sem providência registrada",
          aberto: true,
        },
      ],
      total: 1,
      abertos: 1,
      versao: 0,
    })
  })

  it("confirmar manda o texto e a versão esperada, e a lista vem com os arquivos", async () => {
    const capturado = capturarJson("post", `${ROTA}/responses`, despachoApi)
    servidor.use(http.get(`${ROTA}/responses`, () => HttpResponse.json([despachoApi])))
    const { confirmarDespacho, listarDespachos } = await cliente()

    const confirmado = await confirmarDespacho(PROCESSO, MANIFESTACAO, "DO: Secretaria\nTexto.", 1, false)

    expect(capturado.corpo).toEqual({ text: "DO: Secretaria\nTexto.", expectedVersion: 1, confidentialAcknowledged: false })
    expect(confirmado).toEqual({
      id: despachoApi.id,
      versao: 2,
      texto: "DO: Secretaria\nTexto.",
      quadro: "ITEM | APONTAMENTO\n1 | Juntar a CND",
      total: 2,
      abertos: 1,
      criadoPor: "Ana Souza",
      criadoEm: "2026-12-17T13:00:00Z",
      // O servidor manda em ordem alfabética; a tela mostra o PDF primeiro.
      arquivos: [
        // O código de verificação que a API ainda manda não entra no modelo da tela (ADR-146 do back-end).
        { formato: "PDF", nomeDoArquivo: "P-DESPACHO-v2.pdf", tamanho: 800, sha256: SHA },
        { formato: "DOCX", nomeDoArquivo: "P-DESPACHO-v2.docx", tamanho: 900, sha256: SHA },
      ],
    })
    expect(await listarDespachos(PROCESSO, MANIFESTACAO)).toEqual([confirmado])
  })

  it("o PDF vem primeiro em qualquer ordem do servidor, e dois iguais mantêm a ordem", async () => {
    type ArquivoApi = (typeof despachoApi.files)[number]
    const [docx, pdf] = despachoApi.files as [ArquivoApi, ArquivoApi]
    servidor.use(
      http.get(`${ROTA}/responses`, () =>
        HttpResponse.json([
          { ...despachoApi, files: [pdf, docx] },
          { ...despachoApi, files: [docx, { ...docx, fileName: "outro.docx" }] },
        ]),
      ),
    )
    const { listarDespachos } = await cliente()
    const [primeiro, segundo] = await listarDespachos(PROCESSO, MANIFESTACAO)
    expect(primeiro?.arquivos.map((a) => a.formato)).toEqual(["PDF", "DOCX"])
    expect(segundo?.arquivos.map((a) => a.nomeDoArquivo)).toEqual(["P-DESPACHO-v2.docx", "outro.docx"])
  })

  it("a redação pela IA manda a ciência e traz cada item com as citações e o motivo", async () => {
    const capturado = capturarJson("post", `${ROTA}/response/draft`, {
      text: "DO: Secretaria\n1. Parágrafo da IA.",
      board: [
        {
          position: 1,
          summary: "Matriz de riscos",
          excerpt: '"matriz"',
          attendance: "Justificativa de não aplicação · Atendido",
          measure: "A matriz não se aplica.",
          open: false,
        },
      ],
      findingsTotal: 2,
      findingsOpen: 0,
      version: 3,
      items: [
        {
          findingId: "f-1",
          position: 1,
          drafted: true,
          citations: [{ text: "art. 22", origin: "a nota do servidor" }],
        },
        { findingId: "f-2", position: 2, drafted: false, reason: "A IA não redigiu este item.", citations: [] },
      ],
      calls: 2,
    })
    const { redigirDespachoComIa } = await cliente()

    expect(await redigirDespachoComIa(PROCESSO, MANIFESTACAO)).toEqual({
      texto: "DO: Secretaria\n1. Parágrafo da IA.",
      quadro: [
        {
          item: 1,
          apontamento: "Matriz de riscos",
          trecho: '"matriz"',
          atendimento: "Justificativa de não aplicação · Atendido",
          providencia: "A matriz não se aplica.",
          aberto: false,
        },
      ],
      total: 2,
      abertos: 0,
      versao: 3,
      itens: [
        {
          apontamentoId: "f-1",
          item: 1,
          redigido: true,
          motivo: null,
          citacoes: [{ texto: "art. 22", origem: "a nota do servidor" }],
        },
        { apontamentoId: "f-2", item: 2, redigido: false, motivo: "A IA não redigiu este item.", citacoes: [] },
      ],
      chamadas: 2,
    })
    expect(capturado.corpo).toEqual({ acknowledged: true })
  })

  it("baixar pede a versão e o formato", async () => {
    const bytes = new Uint8Array([80, 75])
    servidor.use(
      http.get(`${ROTA}/responses/2/file`, ({ request }) =>
        new URL(request.url).searchParams.get("format") === "DOCX"
          ? new HttpResponse(bytes, {
              headers: { "Content-Disposition": "attachment; filename*=UTF-8''P-DESPACHO-v2.docx" },
            })
          : new HttpResponse(null, { status: 400 }),
      ),
    )
    const { baixarDespacho } = await cliente()
    const { conteudo, nomeSugerido } = await baixarDespacho(PROCESSO, MANIFESTACAO, 2, "DOCX")
    expect(new Uint8Array(await conteudo.arrayBuffer())).toEqual(bytes)
    expect(nomeSugerido).toBe("P-DESPACHO-v2.docx")
  })
})
