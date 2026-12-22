import { HttpResponse, http } from "msw"
import { PDFDocument } from "pdf-lib"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { AnexarManifestacao } from "@/components/manifestacoes/anexar-manifestacao"
import { PainelDaManifestacao } from "@/components/manifestacoes/painel-da-manifestacao"
import { ManifestacoesDoProcesso } from "@/components/processos/manifestacoes-do-processo"
import { urlDaApi } from "@/lib/teste/handlers"
import { renderizar, screen, userEvent, waitFor } from "@/lib/teste/renderizar"
import { servidor } from "@/lib/teste/servidor-msw"
import type { ArquivoDaManifestacao, Manifestacao } from "@/lib/types"

/**
 * A manifestação aberta, o anexo de uma nova e o cartão do processo
 * (ADR-111 do back-end). Nada aqui chama a IA.
 */
const avisos = vi.hoisted(() => vi.fn())
vi.mock("@/components/shared/providers", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/shared/providers")>()),
  useToast: () => avisos,
}))
const salvar = vi.hoisted(() => vi.fn())
vi.mock("@/lib/navegador/salvar-arquivo", () => ({ salvarArquivo: salvar }))

beforeEach(() => {
  avisos.mockClear()
  salvar.mockClear()
})

const PROCESSO = "3f2b1a00-1111-4222-8333-444455556666"
const MANIFESTACAO = "7a1c2b00-2222-4333-8444-555566667777"
const BASE = `${urlDaApi}/procurement-processes/${PROCESSO}`
const PDF = "application/pdf"
const MB = 1024 * 1024

/**
 * Um PDF de verdade, com a largura 100 + i na página i; `tamanho` finge a
 * íntegra grande, sem gastar a memória dela (o recorte lê o conteúdo real).
 */
async function pdfDe(paginas: number, nome: string, tamanho?: number): Promise<File> {
  const documento = await PDFDocument.create()
  for (let i = 1; i <= paginas; i++) documento.addPage([100 + i, 300])
  const arquivo = new File([new Uint8Array(await documento.save())], nome, { type: PDF })
  if (tamanho !== undefined) Object.defineProperty(arquivo, "size", { value: tamanho })
  return arquivo
}

/** O que chegou ao servidor: o nome, o tamanho e a largura de cada página. */
async function chegou(arquivo: File) {
  const documento = await PDFDocument.load(new Uint8Array(await arquivo.arrayBuffer()))
  return { nome: arquivo.name, bytes: arquivo.size, larguras: documento.getPages().map((p) => p.getWidth()) }
}

async function recortarPaginas(de: string, ate: string) {
  await userEvent.click(screen.getByRole("button", { name: "Recortar Páginas" }))
  await userEvent.type(await screen.findByLabelText("Da Página"), de)
  await userEvent.type(screen.getByLabelText("Até a Página"), ate)
  await userEvent.click(screen.getByRole("button", { name: "Recortar" }))
  await screen.findByText(/Vai só o recorte/)
}

const revisao2: ArquivoDaManifestacao = {
  revisao: 2,
  vigente: true,
  nomeDoArquivo: "parecer corrigido.pdf",
  formato: "PDF",
  tamanho: 2048,
  sha256: "a".repeat(64),
  temTexto: true,
  transcrito: false,
  transcritoPelaIa: false,
  anexadoPor: "Ana Souza",
  anexadoEm: "2026-12-16T10:00:00Z",
}
const revisao1: ArquivoDaManifestacao = { ...revisao2, revisao: 1, vigente: false, nomeDoArquivo: "parecer.pdf" }

const manifestacao: Manifestacao = {
  id: MANIFESTACAO,
  tipo: "LEGAL_OPINION",
  tipoRotulo: "Parecer jurídico",
  emissor: "Procuradoria Municipal",
  numeroDoEmissor: "9/2026",
  protocolo: "4321/2025",
  emitidaEm: "2025-12-01",
  peca: "fls. 40-44",
  rotulo: "Parecer jurídico nº 9/2026 · Procuradoria Municipal",
  versao: 5,
  arquivoVigente: revisao2,
  apontamentosAbertos: 1,
  abertosQueCondicionam: 0,
  totalDeApontamentos: 1,
  criadaPor: "Ana Souza",
  criadaEm: "2026-12-15T13:00:00Z",
  excluida: false,
  interna: false,
  herdada: false,
}

/** A resposta das mudanças: o detalhe, no formato do servidor. */
const detalheApi = {
  manifestation: {
    id: MANIFESTACAO,
    kind: "LEGAL_OPINION",
    kindLabel: "Parecer jurídico",
    issuer: "Procuradoria Municipal",
    label: "Parecer jurídico · Procuradoria Municipal",
    version: 6,
    currentFile: {
      revision: 2,
      current: true,
      fileName: "parecer corrigido.pdf",
      mediaType: PDF,
      byteSize: 2048,
      sha256: "a".repeat(64),
      textAvailable: true,
      transcribed: false,
      transcribedByAi: false,
      attachedBy: "Ana Souza",
      attachedAt: "2026-12-16T10:00:00Z",
    },
    openFindings: 0,
    openConditioningFindings: 0,
    totalFindings: 0,
    createdBy: "Ana Souza",
    createdAt: "2026-12-15T13:00:00Z",
    excluded: false,
  },
  files: [],
  findings: [],
}

function renderizarPainel(m: Manifestacao = manifestacao, somenteLeitura = false) {
  return renderizar(
    <PainelDaManifestacao
      processoId={PROCESSO}
      manifestacao={m}
      arquivos={[revisao1, revisao2]}
      somenteLeitura={somenteLeitura}
    />,
  )
}

describe("o painel", () => {
  it("mostra os dados, o arquivo vigente e as revisões anteriores sob demanda", async () => {
    renderizarPainel()
    expect(screen.getByRole("heading", { name: manifestacao.rotulo })).toBeInTheDocument()
    expect(screen.getByText(/Protocolo 4321\/2025 · de 01\/12\/2025 · fls\. 40-44/)).toBeInTheDocument()
    expect(screen.getByText("Arquivo · revisão 2")).toBeInTheDocument()
    expect(screen.getByText("parecer corrigido.pdf")).toBeInTheDocument()
    expect(screen.queryByText(/Revisão 1 · parecer\.pdf/)).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole("button", { name: "Revisões anteriores (1)" }))
    expect(screen.getByText(/Revisão 1 · parecer\.pdf/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Ocultar revisões anteriores" }))
    expect(screen.queryByText(/Revisão 1 · parecer\.pdf/)).not.toBeInTheDocument()
  })

  it("a homologação ligada diz de onde veio, leva à de origem e não troca nem transcreve o arquivo", async () => {
    const onAbrir = vi.fn()
    const ligada: Manifestacao = {
      ...manifestacao,
      tipo: "AUTHORITY_DECISION",
      arquivoVigente: { ...revisao2, temTexto: false, transcrito: false },
      origem: { manifestacaoId: "parecer-1", revisao: 2 },
    }
    const { unmount } = renderizar(
      <PainelDaManifestacao
        processoId={PROCESSO}
        manifestacao={ligada}
        arquivos={[revisao2]}
        somenteLeitura={false}
        origem={{ rotulo: "Parecer jurídico nº 9/2026", onAbrir }}
      />,
    )
    expect(screen.getByText(/Veio no arquivo de Parecer jurídico nº 9\/2026, revisão 2/)).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Trocar Arquivo" })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: /Transcri/ })).not.toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Corrigir Dados" })).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Abrir a de origem" }))
    expect(onAbrir).toHaveBeenCalledOnce()
    unmount()

    // Sem a de origem na lista (excluída e filtrada, por exemplo), o aviso fica genérico e sem o atalho.
    renderizarPainel(ligada)
    expect(screen.getByText(/Veio no arquivo de outra manifestação, revisão 2/)).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Abrir a de origem" })).not.toBeInTheDocument()
  })

  it("as Pendências internas explicam o grupo e não se corrigem, não trocam arquivo nem se excluem", () => {
    renderizarPainel({ ...manifestacao, interna: true })
    expect(screen.getByText(/Escrita pela plataforma com as frases levadas dos avisos do texto/)).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Corrigir Dados" })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Trocar Arquivo" })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: /^Excluir/ })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: /Transcri/ })).not.toBeInTheDocument()
  })

  it("as Orientações herdadas explicam de onde vieram e seguem as regras do grupo interno (ADR-126)", () => {
    renderizarPainel({ ...manifestacao, interna: true, herdada: true })
    expect(
      screen.getByText(/Escrita pela plataforma na abertura do processo novo, com os pontos de atenção herdados/),
    ).toBeInTheDocument()
    expect(screen.queryByText(/frases levadas dos avisos do texto/)).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Corrigir Dados" })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Trocar Arquivo" })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: /^Excluir/ })).not.toBeInTheDocument()
  })

  it("sem os dados opcionais, não mostra a linha deles", () => {
    renderizarPainel({ ...manifestacao, protocolo: undefined, emitidaEm: undefined, peca: undefined } as Manifestacao)
    expect(screen.queryByText(/Protocolo/)).not.toBeInTheDocument()
  })

  it("baixa a revisão pedida com o nome do servidor; sem nome, com o do arquivo; a falha avisa", async () => {
    let comNome = true
    servidor.use(
      http.get(`${BASE}/manifestations/${MANIFESTACAO}/files/:revisao/file`, ({ params }) => {
        if (params.revisao === "9") return HttpResponse.json({ detail: "Arquivo não encontrado." }, { status: 404 })
        return new HttpResponse(new Uint8Array([1]), {
          headers: comNome ? { "Content-Disposition": "attachment; filename=\"PROC-1 parecer.pdf\"" } : {},
        })
      }),
    )
    const { rerender } = renderizarPainel()

    await userEvent.click(screen.getByRole("button", { name: "Baixar parecer corrigido.pdf, revisão 2" }))
    await waitFor(() => expect(salvar).toHaveBeenCalledWith(expect.any(Blob), "PROC-1 parecer.pdf"))

    comNome = false
    await userEvent.click(screen.getByRole("button", { name: "Revisões anteriores (1)" }))
    await userEvent.click(screen.getByRole("button", { name: "Baixar parecer.pdf, revisão 1" }))
    await waitFor(() => expect(salvar).toHaveBeenLastCalledWith(expect.any(Blob), "parecer.pdf"))

    rerender(
      <PainelDaManifestacao
        processoId={PROCESSO}
        manifestacao={{ ...manifestacao, arquivoVigente: { ...revisao2, revisao: 9 } }}
        arquivos={[]}
        somenteLeitura={false}
      />,
    )
    await userEvent.click(screen.getByRole("button", { name: "Baixar parecer corrigido.pdf, revisão 9" }))
    await waitFor(() => expect(avisos).toHaveBeenCalledWith("Arquivo não encontrado."))
  })

  it("corrigir os dados manda a versão lida e fecha; dado inválido explica o que falta", async () => {
    let corpo: Record<string, unknown> | undefined
    servidor.use(
      http.put(`${BASE}/manifestations/${MANIFESTACAO}`, async ({ request }) => {
        corpo = (await request.json()) as Record<string, unknown>
        return HttpResponse.json(detalheApi)
      }),
    )
    renderizarPainel()

    await userEvent.click(screen.getByRole("button", { name: "Corrigir Dados" }))
    const emissor = screen.getByLabelText(/Órgão ou Unidade Emissora/)
    expect(emissor).toHaveValue("Procuradoria Municipal")
    await userEvent.clear(emissor)
    const salvarDados = screen.getByRole("button", { name: "Salvar Dados" })
    expect(salvarDados).toBeDisabled()
    expect(document.getElementById(salvarDados.getAttribute("aria-describedby") as string)).toHaveTextContent(
      "Informe o órgão ou a unidade que emitiu a manifestação.",
    )
    await userEvent.type(emissor, "Controladoria")
    await userEvent.click(screen.getByRole("button", { name: /^Tipo/ }))
    await userEvent.click(screen.getByRole("option", { name: "Parecer técnico" }))
    await userEvent.click(salvarDados)

    await waitFor(() =>
      expect(corpo).toEqual({
        kind: "TECHNICAL_OPINION",
        issuer: "Controladoria",
        issuerNumber: "9/2026",
        protocolNumber: "4321/2025",
        issuedOn: "2025-12-01",
        pieceReference: "fls. 40-44",
        version: 5,
      }),
    )
    await waitFor(() => expect(avisos).toHaveBeenCalledWith("Dados da manifestação corrigidos."))
    expect(screen.queryByRole("button", { name: "Salvar Dados" })).not.toBeInTheDocument()
  })

  it("a correção recusada avisa e fica aberta; cancelar fecha", async () => {
    servidor.use(
      http.put(`${BASE}/manifestations/${MANIFESTACAO}`, () =>
        HttpResponse.json({ detail: "Outra pessoa mudou esta manifestação." }, { status: 412 }),
      ),
    )
    renderizarPainel({ ...manifestacao, numeroDoEmissor: undefined, protocolo: undefined, emitidaEm: undefined, peca: undefined } as Manifestacao)
    await userEvent.click(screen.getByRole("button", { name: "Corrigir Dados" }))
    await userEvent.click(screen.getByRole("button", { name: "Salvar Dados" }))
    await waitFor(() => expect(avisos).toHaveBeenCalledWith("Outra pessoa mudou esta manifestação."))
    await userEvent.click(screen.getByRole("button", { name: "Cancelar" }))
    expect(screen.queryByRole("button", { name: "Salvar Dados" })).not.toBeInTheDocument()
  })

  it("trocar o arquivo diz a revisão nova, recusa o formato errado e manda a versão lida", async () => {
    let recebido: { nome: string; dados: unknown } | undefined
    servidor.use(
      http.post(`${BASE}/manifestations/${MANIFESTACAO}/files`, async ({ request }) => {
        const corpo = await request.formData()
        recebido = {
          nome: (corpo.get("file") as File).name,
          dados: JSON.parse(await (corpo.get("dados") as Blob).text()),
        }
        return HttpResponse.json(detalheApi, { status: 201 })
      }),
    )
    renderizarPainel()

    await userEvent.click(screen.getByRole("button", { name: "Trocar Arquivo" }))
    expect(screen.getByText(/vira a revisão 3/)).toBeInTheDocument()
    const enviar = () => screen.getAllByRole("button", { name: "Trocar Arquivo" }).at(-1) as HTMLElement
    expect(enviar()).toBeDisabled()
    expect(document.getElementById(enviar().getAttribute("aria-describedby") as string)).toHaveTextContent(
      "Escolha o arquivo novo.",
    )

    await userEvent.upload(
      screen.getByLabelText(/arquivo novo/),
      new File(["x"], "planilha.xlsx", { type: "application/vnd.ms-excel" }),
      { applyAccept: false },
    )
    expect(enviar()).toBeDisabled()
    await userEvent.click(screen.getByRole("button", { name: "Remover arquivo" }))

    await userEvent.upload(screen.getByLabelText(/arquivo novo/), new File(["%PDF-1.7"], "novo.pdf", { type: PDF }))
    await userEvent.click(enviar())
    await waitFor(() => expect(recebido).toEqual({ nome: "novo.pdf", dados: { version: 5 } }))
    await waitFor(() => expect(avisos).toHaveBeenCalledWith("Arquivo trocado."))
  })

  it("a troca recusada avisa", async () => {
    servidor.use(
      http.post(`${BASE}/manifestations/${MANIFESTACAO}/files`, () =>
        HttpResponse.json({ detail: "O espaço do órgão acabou." }, { status: 413 }),
      ),
    )
    renderizarPainel()
    await userEvent.click(screen.getByRole("button", { name: "Trocar Arquivo" }))
    await userEvent.upload(screen.getByLabelText(/arquivo novo/), new File(["%PDF-1.7"], "novo.pdf", { type: PDF }))
    await userEvent.click(screen.getAllByRole("button", { name: "Trocar Arquivo" }).at(-1) as HTMLElement)
    await waitFor(() => expect(avisos).toHaveBeenCalledWith("O espaço do órgão acabou."))
  })

  it("a troca pelo PDF acima de 20 MB só vai recortada (ADR-128)", async () => {
    let recebido: File | undefined
    servidor.use(
      http.post(`${BASE}/manifestations/${MANIFESTACAO}/files`, async ({ request }) => {
        recebido = (await request.formData()).get("file") as File
        return HttpResponse.json(detalheApi, { status: 201 })
      }),
    )
    renderizarPainel()
    await userEvent.click(screen.getByRole("button", { name: "Trocar Arquivo" }))
    const enviar = () => screen.getAllByRole("button", { name: "Trocar Arquivo" }).at(-1) as HTMLElement
    await userEvent.upload(screen.getByLabelText(/arquivo novo/), await pdfDe(8, "integra nova.pdf", 290 * MB))
    expect(screen.getByText(/O arquivo tem 290,0 MB, acima de 20 MB/)).toBeInTheDocument()
    expect(enviar()).toBeDisabled()
    expect(screen.getAllByText("Recorte as páginas da manifestação: o arquivo passa de 20 MB.")).toHaveLength(1)
    expect(document.getElementById(enviar().getAttribute("aria-describedby") as string)).toHaveTextContent(
      "Recorte as páginas da manifestação: o arquivo passa de 20 MB.",
    )

    await recortarPaginas("6", "8")
    expect(enviar()).toBeEnabled()
    await userEvent.click(enviar())
    await waitFor(() => expect(recebido).toBeDefined())
    const peca = await chegou(recebido as File)
    expect(peca).toMatchObject({ nome: "integra nova (páginas 6 a 8).pdf", larguras: [106, 107, 108] })
    expect(peca.bytes).toBeLessThan(20 * 1024)
    await waitFor(() => expect(avisos).toHaveBeenCalledWith("Arquivo trocado."))
  })

  it("sem texto, pede a transcrição; colada, manda o texto e a versão", async () => {
    let corpo: unknown
    servidor.use(
      http.get(`${BASE}/manifestations/${MANIFESTACAO}/text`, () =>
        HttpResponse.json({ revision: 2, source: "NONE", text: "", needsTranscription: true }),
      ),
      http.put(`${BASE}/manifestations/${MANIFESTACAO}/transcription`, async ({ request }) => {
        corpo = await request.json()
        return HttpResponse.json(detalheApi)
      }),
    )
    renderizarPainel({ ...manifestacao, arquivoVigente: { ...revisao2, temTexto: false } })

    expect(screen.getByText(/O arquivo não tem texto\. Cole a transcrição/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Colar Transcrição" }))
    const salvarTexto = screen.getByRole("button", { name: "Salvar Transcrição" })
    await waitFor(() =>
      expect(document.getElementById(salvarTexto.getAttribute("aria-describedby") as string)).toHaveTextContent(
        "Cole o texto da manifestação",
      ),
    )
    await userEvent.type(screen.getByLabelText("Transcrição da manifestação"), "Recomenda-se a inclusão.")
    await userEvent.click(salvarTexto)
    await waitFor(() => expect(corpo).toEqual({ transcription: "Recomenda-se a inclusão.", version: 5 }))
    await waitFor(() => expect(avisos).toHaveBeenCalledWith("Transcrição salva."))
  })

  it("já transcrito, diz quem colou e abre a correção com o texto atual", async () => {
    servidor.use(
      http.get(`${BASE}/manifestations/${MANIFESTACAO}/text`, () =>
        HttpResponse.json({ revision: 2, source: "TRANSCRIPTION", text: "O texto colado.", needsTranscription: false }),
      ),
      http.put(`${BASE}/manifestations/${MANIFESTACAO}/transcription`, () =>
        HttpResponse.json({ detail: "Outra pessoa mudou esta manifestação." }, { status: 412 }),
      ),
    )
    renderizarPainel({
      ...manifestacao,
      arquivoVigente: {
        ...revisao2,
        temTexto: false,
        transcrito: true,
        transcritoPor: "Bruno Lima",
        transcritoEm: "2026-12-16T11:00:00Z",
      },
    })
    expect(screen.getByText(/Transcrição colada por Bruno Lima/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Corrigir Transcrição" }))
    await waitFor(() => expect(screen.getByLabelText("Transcrição da manifestação")).toHaveValue("O texto colado."))
    await userEvent.click(screen.getByRole("button", { name: "Salvar Transcrição" }))
    await waitFor(() => expect(avisos).toHaveBeenCalledWith("Outra pessoa mudou esta manifestação."))
  })

  it("lida da imagem pela IA, diz quem conferiu", async () => {
    servidor.use(
      http.get(`${BASE}/manifestations/${MANIFESTACAO}/text`, () =>
        HttpResponse.json({ revision: 2, source: "TRANSCRIPTION", text: "O texto lido.", needsTranscription: false }),
      ),
    )
    renderizarPainel({
      ...manifestacao,
      arquivoVigente: {
        ...revisao2,
        temTexto: false,
        transcrito: true,
        transcritoPelaIa: true,
        transcritoPor: "Bruno Lima",
        transcritoEm: "2026-12-16T11:00:00Z",
      },
    })
    expect(
      screen.getByText(/Sem texto no arquivo\. Transcrição lida da imagem pela IA, conferida por Bruno Lima em/),
    ).toBeInTheDocument()
    expect(screen.queryByText(/Transcrição colada por/)).not.toBeInTheDocument()
  })

  it("excluir pede o motivo e manda a versão lida", async () => {
    let corpo: unknown
    servidor.use(
      http.post(`${BASE}/manifestations/${MANIFESTACAO}/exclusion`, async ({ request }) => {
        corpo = await request.json()
        return HttpResponse.json(detalheApi)
      }),
    )
    renderizarPainel()
    await userEvent.click(screen.getByRole("button", { name: "Excluir" }))
    const excluir = screen.getByRole("button", { name: "Excluir Manifestação" })
    expect(excluir).toBeDisabled()
    await userEvent.type(screen.getByLabelText(/Por que a manifestação sai do processo/), "Anexada em duplicidade.")
    await userEvent.click(excluir)
    await waitFor(() => expect(corpo).toEqual({ reason: "Anexada em duplicidade.", version: 5 }))
    await waitFor(() => expect(avisos).toHaveBeenCalledWith("Manifestação excluída."))
  })

  it("a exclusão recusada avisa", async () => {
    servidor.use(
      http.post(`${BASE}/manifestations/${MANIFESTACAO}/exclusion`, () =>
        HttpResponse.json({ detail: "O processo está encerrado." }, { status: 409 }),
      ),
    )
    renderizarPainel()
    await userEvent.click(screen.getByRole("button", { name: "Excluir" }))
    await userEvent.type(screen.getByLabelText(/Por que a manifestação sai do processo/), "Duplicada.")
    await userEvent.click(screen.getByRole("button", { name: "Excluir Manifestação" }))
    await waitFor(() => expect(avisos).toHaveBeenCalledWith("O processo está encerrado."))
  })

  it("excluída, mostra quem excluiu e por quê, e não muda nada; baixar continua", () => {
    renderizarPainel({
      ...manifestacao,
      arquivoVigente: { ...revisao2, temTexto: false },
      excluida: true,
      excluidaPor: "Ana Souza",
      excluidaEm: "2026-12-16T12:00:00Z",
      motivoDaExclusao: "Anexada em duplicidade",
    })
    expect(screen.getByText("Excluída")).toBeInTheDocument()
    expect(screen.getByText(/Excluída por Ana Souza em .*: Anexada em duplicidade\./)).toBeInTheDocument()
    for (const nome of ["Corrigir Dados", "Excluir", "Trocar Arquivo", "Colar Transcrição"]) {
      expect(screen.queryByRole("button", { name: nome })).not.toBeInTheDocument()
    }
    expect(screen.getByRole("button", { name: /^Baixar/ })).toBeInTheDocument()
  })

  it("processo encerrado é só leitura", () => {
    renderizarPainel(manifestacao, true)
    expect(screen.queryByRole("button", { name: "Corrigir Dados" })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Trocar Arquivo" })).not.toBeInTheDocument()
  })
})

describe("anexar", () => {
  function anexada(temTexto: boolean) {
    return { ...detalheApi.manifestation, currentFile: { ...detalheApi.manifestation.currentFile, textAvailable: temTexto } }
  }

  it("sem arquivo explica o que falta; com o PDF e o emissor, manda tudo e avisa", async () => {
    let recebido: { nome: string; dados: unknown } | undefined
    servidor.use(
      http.post(`${BASE}/manifestations`, async ({ request }) => {
        const corpo = await request.formData()
        recebido = {
          nome: (corpo.get("file") as File).name,
          dados: JSON.parse(await (corpo.get("dados") as Blob).text()),
        }
        return HttpResponse.json(anexada(true), { status: 201 })
      }),
    )
    const onAnexada = vi.fn()
    renderizar(<AnexarManifestacao processoId={PROCESSO} onAnexada={onAnexada} onCancelar={vi.fn()} />)

    const anexar = screen.getByRole("button", { name: "Anexar" })
    expect(anexar).toBeDisabled()
    expect(document.getElementById(anexar.getAttribute("aria-describedby") as string)).toHaveTextContent(
      "Escolha o arquivo da manifestação.",
    )
    await userEvent.upload(
      screen.getByLabelText(/parecer ou despacho/),
      new File(["%PDF-1.7"], "Parecer 9.pdf", { type: PDF }),
    )
    expect(screen.getByText("8 B")).toBeInTheDocument()
    expect(document.getElementById(anexar.getAttribute("aria-describedby") as string)).toHaveTextContent(
      "Informe o órgão ou a unidade que emitiu a manifestação.",
    )
    await userEvent.type(screen.getByLabelText(/Órgão ou Unidade Emissora/), "Procuradoria Municipal")
    await userEvent.type(screen.getByLabelText(/Nº do Emissor/), "9/2026")
    await userEvent.type(screen.getByLabelText(/Nº no Protocolo/), "4321/2025")
    await userEvent.type(screen.getByLabelText(/Peça ou Folhas/), "fls. 40")
    await userEvent.click(anexar)

    await waitFor(() =>
      expect(recebido).toEqual({
        nome: "Parecer 9.pdf",
        dados: {
          kind: "LEGAL_OPINION",
          issuer: "Procuradoria Municipal",
          issuerNumber: "9/2026",
          protocolNumber: "4321/2025",
          issuedOn: null,
          pieceReference: "fls. 40",
        },
      }),
    )
    await waitFor(() => expect(avisos).toHaveBeenCalledWith("Manifestação anexada. Registre os apontamentos dela."))
    expect(onAnexada).toHaveBeenCalledWith(expect.objectContaining({ id: MANIFESTACAO }))
  })

  it("o arquivo sem texto é avisado para a transcrição", async () => {
    servidor.use(http.post(`${BASE}/manifestations`, () => HttpResponse.json(anexada(false), { status: 201 })))
    renderizar(<AnexarManifestacao processoId={PROCESSO} onAnexada={vi.fn()} onCancelar={vi.fn()} />)
    await userEvent.upload(screen.getByLabelText(/parecer ou despacho/), new File(["%PDF"], "scan.pdf", { type: PDF }))
    await userEvent.type(screen.getByLabelText(/Órgão ou Unidade Emissora/), "Gabinete")
    await userEvent.click(screen.getByRole("button", { name: "Anexar" }))
    await waitFor(() =>
      expect(avisos).toHaveBeenCalledWith(
        "Manifestação anexada. O arquivo não tem texto: cole a transcrição antes dos apontamentos.",
      ),
    )
  })

  it("o formato errado é recusado na tela; a recusa do servidor avisa; cancelar devolve", async () => {
    servidor.use(
      http.post(`${BASE}/manifestations`, () =>
        HttpResponse.json({ detail: "O espaço do órgão acabou." }, { status: 413 }),
      ),
    )
    const onCancelar = vi.fn()
    renderizar(<AnexarManifestacao processoId={PROCESSO} onAnexada={vi.fn()} onCancelar={onCancelar} />)
    await userEvent.upload(
      screen.getByLabelText(/parecer ou despacho/),
      new File(["x"], "planilha.xlsx", { type: "application/vnd.ms-excel" }),
      { applyAccept: false },
    )
    expect(screen.getByRole("button", { name: "Anexar" })).toBeDisabled()
    await userEvent.click(screen.getByRole("button", { name: "Remover arquivo" }))
    await userEvent.upload(screen.getByLabelText(/parecer ou despacho/), new File(["%PDF"], "p.pdf", { type: PDF }))
    await userEvent.type(screen.getByLabelText(/Órgão ou Unidade Emissora/), "Gabinete")
    await userEvent.click(screen.getByRole("button", { name: "Anexar" }))
    await waitFor(() => expect(avisos).toHaveBeenCalledWith("O espaço do órgão acabou."))
    await userEvent.click(screen.getByRole("button", { name: "Cancelar" }))
    expect(onCancelar).toHaveBeenCalled()
  })

  it("o PDF acima de 20 MB só anexa recortado: vai o recorte, e a íntegra fica no computador (ADR-128)", async () => {
    let recebido: File | undefined
    servidor.use(
      http.post(`${BASE}/manifestations`, async ({ request }) => {
        recebido = (await request.formData()).get("file") as File
        return HttpResponse.json(anexada(false), { status: 201 })
      }),
    )
    renderizar(<AnexarManifestacao processoId={PROCESSO} onAnexada={vi.fn()} onCancelar={vi.fn()} />)
    await userEvent.upload(screen.getByLabelText(/parecer ou despacho/), await pdfDe(12, "integra.pdf", 290 * MB))
    await userEvent.type(screen.getByLabelText(/Órgão ou Unidade Emissora/), "Gabinete")
    const anexar = screen.getByRole("button", { name: "Anexar" })
    expect(anexar).toBeDisabled()
    // O motivo aparece uma vez, no botão; o aviso do recorte explica o resto.
    expect(screen.getAllByText("Recorte as páginas da manifestação: o arquivo passa de 20 MB.")).toHaveLength(1)
    expect(document.getElementById(anexar.getAttribute("aria-describedby") as string)).toHaveTextContent(
      "Recorte as páginas da manifestação: o arquivo passa de 20 MB.",
    )
    expect(screen.queryByText("O documento precisa ter no máximo 20 MB.")).not.toBeInTheDocument()
    expect(screen.queryByText("290,0 MB")).not.toBeInTheDocument()

    await recortarPaginas("3", "5")
    expect(screen.getByText(/Vai só o recorte: integra \(páginas 3 a 5\)\.pdf, /)).toBeInTheDocument()
    expect(anexar).toBeEnabled()
    await userEvent.click(anexar)

    await waitFor(() => expect(recebido).toBeDefined())
    const peca = await chegou(recebido as File)
    expect(peca).toMatchObject({ nome: "integra (páginas 3 a 5).pdf", larguras: [103, 104, 105] })
    expect(peca.bytes).toBeLessThan(20 * 1024)
    await waitFor(() =>
      expect(avisos).toHaveBeenCalledWith(
        "Manifestação anexada. O arquivo não tem texto: cole a transcrição antes dos apontamentos.",
      ),
    )
  })

  it("o PDF pequeno pode ir recortado; outro arquivo desfaz o recorte", async () => {
    let recebido: File | undefined
    servidor.use(
      http.post(`${BASE}/manifestations`, async ({ request }) => {
        recebido = (await request.formData()).get("file") as File
        return HttpResponse.json(anexada(true), { status: 201 })
      }),
    )
    renderizar(<AnexarManifestacao processoId={PROCESSO} onAnexada={vi.fn()} onCancelar={vi.fn()} />)
    const pequeno = await pdfDe(4, "integra.pdf")
    await userEvent.upload(screen.getByLabelText(/parecer ou despacho/), pequeno)
    expect(screen.getByText(/Se o arquivo for a íntegra/)).toBeInTheDocument()
    expect(screen.getByText(`${pequeno.size} B`)).toBeInTheDocument()
    await recortarPaginas("2", "2")
    expect(screen.queryByText(`${pequeno.size} B`)).not.toBeInTheDocument()

    // Outro arquivo começa do zero: sem recorte, vai inteiro.
    await userEvent.click(screen.getByRole("button", { name: "Remover arquivo" }))
    expect(screen.queryByRole("region", { name: "Recorte do PDF" })).not.toBeInTheDocument()
    await userEvent.upload(screen.getByLabelText(/parecer ou despacho/), await pdfDe(3, "parecer.pdf"))
    expect(screen.queryByText(/Vai só o recorte/)).not.toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Recortar Páginas" })).toBeInTheDocument()
    await userEvent.type(screen.getByLabelText(/Órgão ou Unidade Emissora/), "Gabinete")
    await userEvent.click(screen.getByRole("button", { name: "Anexar" }))
    await waitFor(() => expect(recebido).toBeDefined())
    expect(await chegou(recebido as File)).toMatchObject({ nome: "parecer.pdf", larguras: [101, 102, 103] })
  })

  it("o PDF acima de 500 MB não abre: só a orientação do GPI, sem mandar recortar", async () => {
    renderizar(<AnexarManifestacao processoId={PROCESSO} onAnexada={vi.fn()} onCancelar={vi.fn()} />)
    await userEvent.upload(screen.getByLabelText(/parecer ou despacho/), await pdfDe(1, "integra.pdf", 500 * MB + 1))
    expect(
      screen.getByText("O arquivo passa de 500 MB e não abre no navegador. Baixe a peça no GPI e anexe-a."),
    ).toBeInTheDocument()
    expect(screen.queryByText(/Recorte as páginas/)).not.toBeInTheDocument()
    const anexar = screen.getByRole("button", { name: "Anexar" })
    expect(anexar).toBeDisabled()
    expect(document.getElementById(anexar.getAttribute("aria-describedby") as string)).toHaveTextContent(
      "Anexe a peça baixada do GPI: o arquivo passa de 500 MB.",
    )
  })

  it("o recorte não vale para o DOCX nem para o PDF vazio", async () => {
    renderizar(<AnexarManifestacao processoId={PROCESSO} onAnexada={vi.fn()} onCancelar={vi.fn()} />)
    const docx = new File(["x"], "parecer.docx", { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" })
    Object.defineProperty(docx, "size", { value: 21 * MB })
    await userEvent.upload(screen.getByLabelText(/parecer ou despacho/), docx)
    expect(screen.queryByRole("region", { name: "Recorte do PDF" })).not.toBeInTheDocument()
    expect(screen.getAllByText("O documento precisa ter no máximo 20 MB.").length).toBeGreaterThan(0)

    await userEvent.click(screen.getByRole("button", { name: "Remover arquivo" }))
    await userEvent.upload(screen.getByLabelText(/parecer ou despacho/), new File([], "vazio.pdf", { type: PDF }))
    expect(screen.queryByRole("region", { name: "Recorte do PDF" })).not.toBeInTheDocument()
    expect(screen.getAllByText("O documento está vazio.").length).toBeGreaterThan(0)
    expect(screen.getByRole("button", { name: "Anexar" })).toBeDisabled()
  })
})

describe("o cartão do processo", () => {
  function comLista(itens: unknown[] | "erro") {
    servidor.use(
      http.get(`${BASE}/manifestations`, () =>
        itens === "erro" ? HttpResponse.json({ detail: "falhou" }, { status: 500 }) : HttpResponse.json(itens),
      ),
    )
  }
  const item = (mudanca: Record<string, unknown>) => ({ ...detalheApi.manifestation, ...mudanca })

  it("sem manifestação, diz para que serve e leva à página", async () => {
    comLista([])
    renderizar(<ManifestacoesDoProcesso processoId={PROCESSO} />)
    expect(await screen.findByText(/Pareceres e despachos que o processo recebeu/)).toBeInTheDocument()
    expect(screen.getByRole("link", { name: /Abrir Manifestações/ })).toHaveAttribute(
      "href",
      `/processos/manifestacoes?id=${PROCESSO}`,
    )
  })

  it("conta só as ativas e soma os abertos e os que condicionam", async () => {
    comLista([
      item({ openFindings: 2, openConditioningFindings: 1 }),
      item({ id: "m-2", openFindings: 1, openConditioningFindings: 1 }),
      item({ id: "m-3", excluded: true, openFindings: 5, openConditioningFindings: 5 }),
    ])
    renderizar(<ManifestacoesDoProcesso processoId={PROCESSO} />)
    expect(await screen.findByText("2 manifestações.")).toBeInTheDocument()
    expect(screen.getByText("3 apontamentos a responder")).toBeInTheDocument()
    expect(screen.getByText("2 são condição para seguir")).toBeInTheDocument()
  })

  it("uma só, sem aberto, diz que está tudo atendido; um que condiciona fica no singular", async () => {
    comLista([item({})])
    const { unmount } = renderizar(<ManifestacoesDoProcesso processoId={PROCESSO} />)
    expect(await screen.findByText("1 manifestação, sem apontamento a responder.")).toBeInTheDocument()
    expect(screen.queryByText(/condição para seguir/)).not.toBeInTheDocument()
    unmount()

    comLista([item({ openFindings: 1, openConditioningFindings: 1 })])
    renderizar(<ManifestacoesDoProcesso processoId={PROCESSO} />)
    expect(await screen.findByText("1 é condição para seguir")).toBeInTheDocument()
    expect(screen.getByText("1 apontamento a responder")).toBeInTheDocument()
  })

  it("carregando e com erro, diz o estado", async () => {
    comLista("erro")
    renderizar(<ManifestacoesDoProcesso processoId={PROCESSO} />)
    expect(screen.getByText("Carregando...")).toBeInTheDocument()
    expect(await screen.findByText("Não foi possível carregar as manifestações.")).toBeInTheDocument()
  })
})

describe("o digitado e não salvo sobrevive à atualização da página (decisão 150)", () => {
  it("a correção dos dados volta aberta, com o que foi digitado", async () => {
    const antes = renderizarPainel()
    await userEvent.click(screen.getByRole("button", { name: "Corrigir Dados" }))
    await userEvent.clear(screen.getByLabelText(/Órgão ou Unidade Emissora/))
    await userEvent.type(screen.getByLabelText(/Órgão ou Unidade Emissora/), "Controladoria")
    antes.unmount()

    renderizarPainel()
    await waitFor(() => expect(screen.getByLabelText(/Órgão ou Unidade Emissora/)).toHaveValue("Controladoria"))
    expect(screen.getByText("Recuperamos o que você digitou aqui e não salvou.")).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Cancelar" }))
    expect(window.sessionStorage.getItem(`geradocs:rascunho:manifestacao:dados:${MANIFESTACAO}`)).toBeNull()
  })

  it("a transcrição e o motivo da exclusão voltam abertos", async () => {
    servidor.use(
      http.get(`${BASE}/manifestations/${MANIFESTACAO}/text`, () =>
        HttpResponse.json({ revision: 2, source: "NONE", text: "", needsTranscription: true }),
      ),
    )
    const semTexto = { ...manifestacao, arquivoVigente: { ...revisao2, temTexto: false } }
    const antes = renderizarPainel(semTexto)
    await userEvent.click(screen.getByRole("button", { name: "Colar Transcrição" }))
    await userEvent.type(await screen.findByLabelText("Transcrição da manifestação"), "Recomenda-se a inclusão.")
    antes.unmount()

    const depois = renderizarPainel(semTexto)
    await waitFor(() => expect(screen.getByLabelText("Transcrição da manifestação")).toHaveValue("Recomenda-se a inclusão."))
    await userEvent.click(screen.getByRole("button", { name: "Cancelar" }))
    await userEvent.click(screen.getByRole("button", { name: "Excluir" }))
    await userEvent.type(screen.getByLabelText(/Por que a manifestação sai do processo/), "Em duplicidade.")
    depois.unmount()

    renderizarPainel(semTexto)
    await waitFor(() => expect(screen.getByLabelText(/Por que a manifestação sai do processo/)).toHaveValue("Em duplicidade."))
  })
})
