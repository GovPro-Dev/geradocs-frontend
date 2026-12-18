import { HttpResponse, http } from "msw"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import IncorporarProcesso from "@/app/(app)/processos/incorporar/page"
import NovoProcesso from "@/app/(app)/processos/novo/page"
import { sessaoServidor } from "@/lib/teste/fixtures-api"
import { urlDaApi } from "@/lib/teste/handlers"
import { fireEvent, renderizar, screen, userEvent, waitFor, within } from "@/lib/teste/renderizar"
import { servidor } from "@/lib/teste/servidor-msw"

/**
 * Incorporar um processo aberto antes, no órgão (ADR-103 do back-end).
 *
 * <p>É o mesmo assistente do processo novo: o que muda é a identificação. O
 * número no órgão passa a ser obrigatório, a data de abertura lá entra, com as
 * regras do servidor (nem futura pelo dia de Brasília, nem anterior à Lei
 * 14.133), e o processo vai ao servidor marcado como incorporado.
 */
const push = vi.fn()
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }))
const toast = vi.fn()
vi.mock("@/components/shared/providers", async (original) => ({
  ...(await original<typeof import("@/components/shared/providers")>()),
  useToast: () => toast,
}))

const ORGANIZACAO = sessaoServidor.organization.id
const DEPARTAMENTO_ID = "02753761-6201-45f7-a9d9-2a1abf6d4f3c"

beforeEach(() => {
  push.mockReset()
  toast.mockReset()
  // 22h30 do dia 12 em Brasília, já dia 13 em UTC: "hoje" é o dia de Brasília.
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-13T01:30:00Z") })
  servidor.use(
    http.get(`${urlDaApi}/organizations/:id`, () =>
      HttpResponse.json({ ...sessaoServidor.organization, version: 1 }),
    ),
    http.get(`${urlDaApi}/organizations/:id/departments`, () =>
      HttpResponse.json([
        {
          id: DEPARTAMENTO_ID,
          name: "Secretaria de Meio Ambiente",
          organizationId: ORGANIZACAO,
          acronym: null,
          active: true,
          version: 0,
        },
      ]),
    ),
  )
})

afterEach(() => vi.useRealTimers())

function capturarCriacao(resposta: () => Response = () => HttpResponse.json({}, { status: 500 })) {
  const capturado: { dados: Record<string, unknown> | null } = { dados: null }
  servidor.use(
    http.post(`${urlDaApi}/procurement-processes`, async ({ request }) => {
      const corpo = await request.formData()
      capturado.dados = JSON.parse(await (corpo.get("dados") as Blob).text()) as Record<string, unknown>
      return resposta()
    }),
  )
  return capturado
}

async function preencherIdentificacao() {
  await userEvent.click(await screen.findByRole("button", { name: /Pregão Eletrônico/ }))
  await userEvent.click(screen.getByRole("button", { name: /Continuar/ }))
  await userEvent.click(screen.getByRole("button", { name: /Secretaria requisitante/ }))
  await userEvent.click(await screen.findByRole("option", { name: "Secretaria de Meio Ambiente" }))
  await userEvent.type(screen.getByPlaceholderText(/Modernização dos laboratórios/), "Aquisição de mobiliário escolar")
  await userEvent.type(screen.getByPlaceholderText(/Aquisição de 150 microcomputadores/), "Carteiras e mesas")
}

function informarAbertura(valor: string) {
  // O campo `date` do jsdom não recebe digitação: o valor chega como o navegador o entrega.
  fireEvent.change(screen.getByLabelText(/Data de Abertura no Órgão/), { target: { value: valor } })
}

const continuar = () => screen.getByRole("button", { name: /Continuar/ })

describe("incorporar processo: a identificação", () => {
  it("explica o que é incorporar antes de tudo", async () => {
    renderizar(<IncorporarProcesso />)
    expect(await screen.findByText(/já foi aberto no órgão, fora da plataforma/)).toBeInTheDocument()
  })

  it("sem o número no órgão não segue: no incorporado ele é obrigatório", async () => {
    renderizar(<IncorporarProcesso />)
    await preencherIdentificacao()
    informarAbertura("2025-10-07")

    expect(
      screen.getByText("Informe o número do processo no órgão: o processo incorporado precisa dele."),
    ).toBeInTheDocument()
    expect(continuar()).toBeDisabled()
    await userEvent.type(screen.getByLabelText(/Número do Processo no Órgão/), "   ")
    expect(continuar()).toBeDisabled()
    await userEvent.type(screen.getByLabelText(/Número do Processo no Órgão/), "004521/2025")
    expect(continuar()).toBeEnabled()
  })

  it("o número acima de 60 caracteres diz o limite e não segue", async () => {
    renderizar(<IncorporarProcesso />)
    await preencherIdentificacao()
    informarAbertura("2025-10-07")
    await userEvent.type(screen.getByLabelText(/Número do Processo no Órgão/), "9".repeat(61))

    expect(screen.getByText("O número do processo no órgão tem até 60 caracteres.")).toBeInTheDocument()
    expect(continuar()).toBeDisabled()
  })

  it("sem a data de abertura no órgão não segue", async () => {
    renderizar(<IncorporarProcesso />)
    await preencherIdentificacao()
    await userEvent.type(screen.getByLabelText(/Número do Processo no Órgão/), "004521/2025")

    expect(screen.getByText("Informe a data de abertura do processo no órgão.")).toBeInTheDocument()
    expect(continuar()).toBeDisabled()
    // O resumo não mostra data que não serve.
    expect(screen.getByText("Abertura no órgão").nextElementSibling).toHaveTextContent("Não definido")
  })

  it("recusa a data futura pelo dia de Brasília, e aceita hoje", async () => {
    renderizar(<IncorporarProcesso />)
    await preencherIdentificacao()
    await userEvent.type(screen.getByLabelText(/Número do Processo no Órgão/), "004521/2025")

    informarAbertura("2026-12-13")
    expect(screen.getByText("A data de abertura no órgão não pode ser futura.")).toBeInTheDocument()
    expect(continuar()).toBeDisabled()

    informarAbertura("2026-12-12")
    expect(screen.queryByText("A data de abertura no órgão não pode ser futura.")).not.toBeInTheDocument()
    expect(continuar()).toBeEnabled()
  })

  it("recusa a data anterior à Lei 14.133, e aceita o dia da publicação", async () => {
    renderizar(<IncorporarProcesso />)
    await preencherIdentificacao()
    await userEvent.type(screen.getByLabelText(/Número do Processo no Órgão/), "004521/2025")

    informarAbertura("2021-03-31")
    expect(
      screen.getByText(
        "A data de abertura no órgão não pode ser anterior a 01/04/2021, quando a Lei 14.133 foi publicada.",
      ),
    ).toBeInTheDocument()
    expect(continuar()).toBeDisabled()

    informarAbertura("2021-04-01")
    expect(continuar()).toBeEnabled()
  })
})

describe("incorporar processo: o envio", () => {
  it("vai ao servidor marcado como incorporado, com o número e a abertura no órgão", async () => {
    const capturado = capturarCriacao(() =>
      HttpResponse.json({
        id: "3f2b1a00-1111-4222-8333-444455556666",
        processNumber: "PROC-2026-000008",
        externalProtocolNumber: "004521/2025",
        origin: "IMPORTED",
        externalOpenedOn: "2025-10-07",
        importedAt: "2026-12-13T01:30:00Z",
        organizationId: ORGANIZACAO,
        departmentId: DEPARTAMENTO_ID,
        departmentName: "Secretaria de Meio Ambiente",
        responsibleUserName: "Maria",
        objectDescription: "Aquisição de mobiliário escolar",
        modality: "ELECTRONIC_AUCTION",
        estimatedValue: 0,
        urgency: false,
        documents: ["ETP", "TR", "EDITAL"],
        status: "DRAFT",
        createdAt: "2026-12-13T01:30:00Z",
        updatedAt: "2026-12-13T01:30:00Z",
        version: 0,
      }),
    )
    renderizar(<IncorporarProcesso />)
    await preencherIdentificacao()
    await userEvent.type(screen.getByLabelText(/Número do Processo no Órgão/), " 004521/2025 ")
    informarAbertura("2025-10-07")

    // O resumo acompanha: o número e a data no formato brasileiro.
    expect(screen.getByText("Número no órgão").nextElementSibling).toHaveTextContent("004521/2025")
    expect(screen.getByText("Abertura no órgão").nextElementSibling).toHaveTextContent("07/10/2025")

    await userEvent.click(continuar())
    await userEvent.click(await screen.findByRole("button", { name: /Continuar/ }))
    await userEvent.click(await screen.findByRole("button", { name: "Incorporar Processo →" }))

    await waitFor(() => expect(push).toHaveBeenCalledWith("/processos"))
    expect(capturado.dados).toMatchObject({
      origin: "IMPORTED",
      externalOpenedOn: "2025-10-07",
      externalProtocolNumber: "004521/2025",
      modality: "ELECTRONIC_AUCTION",
      departmentId: DEPARTAMENTO_ID,
    })
  })

  it("enquanto o servidor responde, o botão diz que está incorporando", async () => {
    let liberar: () => void = () => {}
    const resposta = new Promise<void>((resolver) => {
      liberar = resolver
    })
    servidor.use(
      http.post(`${urlDaApi}/procurement-processes`, async () => {
        await resposta
        return HttpResponse.json({}, { status: 500 })
      }),
    )
    renderizar(<IncorporarProcesso />)
    await preencherIdentificacao()
    await userEvent.type(screen.getByLabelText(/Número do Processo no Órgão/), "004521/2025")
    informarAbertura("2025-10-07")
    await userEvent.click(continuar())
    await userEvent.click(await screen.findByRole("button", { name: /Continuar/ }))
    await userEvent.click(await screen.findByRole("button", { name: "Incorporar Processo →" }))

    expect(await screen.findByRole("button", { name: "Incorporando processo..." })).toBeDisabled()
    liberar()
    await waitFor(() => expect(screen.getByRole("button", { name: "Incorporar Processo →" })).toBeEnabled())
    expect(push).not.toHaveBeenCalled()
  })
})

describe("processo novo: nada muda", () => {
  it("não pede a data, mantém o número opcional e não vai como incorporado", async () => {
    const capturado = capturarCriacao()
    renderizar(<NovoProcesso />)
    expect(await screen.findByRole("button", { name: /Pregão Eletrônico/ })).toBeInTheDocument()
    expect(screen.queryByText(/já foi aberto no órgão, fora da plataforma/)).not.toBeInTheDocument()
    await preencherIdentificacao()

    expect(screen.queryByLabelText(/Data de Abertura no Órgão/)).not.toBeInTheDocument()
    expect(screen.queryByText("Abertura no órgão")).not.toBeInTheDocument()
    expect(continuar()).toBeEnabled()
    await userEvent.click(continuar())
    await userEvent.click(await screen.findByRole("button", { name: "Criar Processo →" }))

    await waitFor(() => expect(capturado.dados).not.toBeNull())
    expect(capturado.dados).not.toHaveProperty("origin")
    expect(capturado.dados).not.toHaveProperty("externalOpenedOn")
    expect(capturado.dados?.externalProtocolNumber).toBeNull()
  })
})

const PROCESSO_ID = "3f2b1a00-1111-4222-8333-444455556666"

const incorporado = {
  id: PROCESSO_ID,
  processNumber: "PROC-2026-000008",
  externalProtocolNumber: "004521/2025",
  origin: "IMPORTED",
  externalOpenedOn: "2025-10-07",
  importedAt: "2026-12-13T01:30:00Z",
  organizationId: ORGANIZACAO,
  departmentId: DEPARTAMENTO_ID,
  departmentName: "Secretaria de Meio Ambiente",
  responsibleUserName: "Maria",
  objectDescription: "Aquisição de mobiliário escolar",
  modality: "ELECTRONIC_AUCTION",
  estimatedValue: 0,
  urgency: false,
  documents: ["ETP", "TR", "EDITAL"],
  status: "DRAFT",
  createdAt: "2026-12-13T01:30:00Z",
  updatedAt: "2026-12-13T01:30:00Z",
  version: 0,
}

/** O que cada envio de documento de fora levou, na ordem em que chegou. */
interface EnvioDeFora {
  tipo: string
  arquivo: string
  dados: Record<string, unknown> | null
}

function capturarDocumentosDeFora(recusar: Record<string, string> = {}) {
  const envios: EnvioDeFora[] = []
  servidor.use(
    http.post(`${urlDaApi}/procurement-processes`, () => HttpResponse.json(incorporado)),
    http.post(
      `${urlDaApi}/procurement-processes/:id/documents/:tipo/external-versions`,
      async ({ request, params }) => {
        const corpo = await request.formData()
        const dados = corpo.get("dados") as Blob | null
        const tipo = String(params.tipo)
        envios.push({
          tipo,
          arquivo: (corpo.get("file") as File).name,
          dados: dados ? (JSON.parse(await dados.text()) as Record<string, unknown>) : null,
        })
        const motivo = recusar[tipo]
        if (motivo) return HttpResponse.json({ detail: motivo }, { status: 400 })
        return HttpResponse.json({
          documentType: tipo,
          revision: 1,
          current: true,
          fileName: (corpo.get("file") as File).name,
          mediaType: "application/pdf",
          byteSize: 8,
          sha256: "a".repeat(64),
          textAvailable: true,
          attachedBy: "Maria",
          attachedAt: "2026-12-13T01:30:00Z",
        })
      },
    ),
  )
  return envios
}

async function irAosDocumentosDeFora() {
  await preencherIdentificacao()
  await userEvent.type(screen.getByLabelText(/Número do Processo no Órgão/), "004521/2025")
  informarAbertura("2025-10-07")
  await userEvent.click(continuar())
  await userEvent.click(await screen.findByRole("button", { name: /Continuar/ }))
  expect(await screen.findByRole("heading", { name: "Documentos de Fora" })).toBeInTheDocument()
}

function documento(titulo: string) {
  return screen.getByRole("region", { name: titulo })
}

function escolherArquivo(titulo: string, arquivo: File) {
  const campo = documento(titulo).querySelector<HTMLInputElement>('input[type="file"]')
  if (!campo) throw new Error(`sem campo de arquivo em ${titulo}`)
  fireEvent.change(campo, { target: { files: [arquivo] } })
}

const pdf = (nome: string) => new File(["%PDF-1.7"], nome, { type: "application/pdf" })
const incorporarBotao = () => screen.getByRole("button", { name: "Incorporar Processo →" })

describe("incorporar processo: os documentos de fora", () => {
  it("o quarto passo lista os documentos escolhidos, todos para elaborar até ganharem arquivo", async () => {
    renderizar(<IncorporarProcesso />)
    expect(await screen.findByText("Documentos de Fora")).toBeInTheDocument()
    await irAosDocumentosDeFora()

    for (const titulo of ["Estudo Técnico Preliminar", "Termo de Referência", "Edital de Licitação"]) {
      expect(within(documento(titulo)).getByText("Elaborar na plataforma")).toBeInTheDocument()
    }
    expect(screen.getByText("Documentos de fora").nextElementSibling).toHaveTextContent("Não definido")
    // Sem arquivo, quem elaborou e a data não aparecem: não há documento a descrever.
    expect(within(documento("Estudo Técnico Preliminar")).queryByLabelText("Quem Elaborou")).toBeNull()
    expect(incorporarBotao()).toBeEnabled()
  })

  it("recusa arquivo que não é PDF nem DOCX, vazio ou acima de 20 MB, e tirar o arquivo libera", async () => {
    renderizar(<IncorporarProcesso />)
    await irAosDocumentosDeFora()
    const etp = "Estudo Técnico Preliminar"

    escolherArquivo(etp, new File(["texto"], "etp.txt", { type: "text/plain" }))
    expect(within(documento(etp)).getByText("O documento precisa ser PDF ou DOCX.")).toBeInTheDocument()
    expect(incorporarBotao()).toBeDisabled()

    await userEvent.click(within(documento(etp)).getByRole("button", { name: "Remover arquivo" }))
    escolherArquivo(etp, new File([], "etp.pdf", { type: "application/pdf" }))
    expect(within(documento(etp)).getByText("O documento está vazio.")).toBeInTheDocument()
    expect(incorporarBotao()).toBeDisabled()

    await userEvent.click(within(documento(etp)).getByRole("button", { name: "Remover arquivo" }))
    const grande = pdf("etp.pdf")
    Object.defineProperty(grande, "size", { value: 20 * 1024 * 1024 + 1 })
    escolherArquivo(etp, grande)
    expect(within(documento(etp)).getByText("O documento precisa ter no máximo 20 MB.")).toBeInTheDocument()
    expect(incorporarBotao()).toBeDisabled()

    await userEvent.click(within(documento(etp)).getByRole("button", { name: "Remover arquivo" }))
    expect(within(documento(etp)).getByText("Elaborar na plataforma")).toBeInTheDocument()
    expect(incorporarBotao()).toBeEnabled()
  })

  it("quem elaborou acima de 200 caracteres e a data fora do intervalo não seguem", async () => {
    renderizar(<IncorporarProcesso />)
    await irAosDocumentosDeFora()
    const etp = documento("Estudo Técnico Preliminar")
    escolherArquivo("Estudo Técnico Preliminar", pdf("etp.pdf"))
    expect(within(etp).getByText("Versão 0 feita fora")).toBeInTheDocument()

    fireEvent.change(within(etp).getByLabelText("Quem Elaborou"), { target: { value: "a".repeat(201) } })
    expect(within(etp).getByText("Quem elaborou o documento precisa ter no máximo 200 caracteres.")).toBeInTheDocument()
    expect(incorporarBotao()).toBeDisabled()
    fireEvent.change(within(etp).getByLabelText("Quem Elaborou"), { target: { value: "a".repeat(200) } })
    expect(incorporarBotao()).toBeEnabled()

    const data = within(etp).getByLabelText("Data do Documento")
    // Já é dia 13 em UTC, mas ainda 12 em Brasília: 13/12 é futura.
    fireEvent.change(data, { target: { value: "2026-12-13" } })
    expect(within(etp).getByText("A data do documento não pode ser futura.")).toBeInTheDocument()
    expect(incorporarBotao()).toBeDisabled()
    fireEvent.change(data, { target: { value: "2021-03-31" } })
    expect(within(etp).getByText(/não pode ser anterior a 01\/04\/2021/)).toBeInTheDocument()
    expect(incorporarBotao()).toBeDisabled()
    fireEvent.change(data, { target: { value: "2021-04-01" } })
    expect(incorporarBotao()).toBeEnabled()
    fireEvent.change(data, { target: { value: "2026-12-12" } })
    expect(incorporarBotao()).toBeEnabled()
  })

  it("cria o processo e anexa cada arquivo, em ordem, com os dados opcionais só quando informados", async () => {
    const envios = capturarDocumentosDeFora()
    renderizar(<IncorporarProcesso />)
    await irAosDocumentosDeFora()
    escolherArquivo("Estudo Técnico Preliminar", pdf("ETP assinado.pdf"))
    const etp = documento("Estudo Técnico Preliminar")
    fireEvent.change(within(etp).getByLabelText("Quem Elaborou"), { target: { value: "  Maria da Silva " } })
    fireEvent.change(within(etp).getByLabelText("Data do Documento"), { target: { value: "2025-10-20" } })
    fireEvent.change(within(etp).getByLabelText("Nº da Peça"), { target: { value: " 000016 " } })
    escolherArquivo("Termo de Referência", new File(["PK"], "tr.docx"))
    expect(screen.getByText("Documentos de fora").nextElementSibling).toHaveTextContent("ETP · TR")

    await userEvent.click(incorporarBotao())

    // A incorporação segue para a conferência da divisão, um documento por vez, na ordem do fluxo.
    await waitFor(() =>
      expect(push).toHaveBeenCalledWith(`/processos/conferir-divisao?id=${PROCESSO_ID}&tipo=etp&fila=tr`),
    )
    expect(envios).toEqual([
      { tipo: "ETP", arquivo: "ETP assinado.pdf", dados: { externalAuthor: "Maria da Silva", externalDatedOn: "2025-10-20", pieceNumber: "000016" } },
      { tipo: "TR", arquivo: "tr.docx", dados: null },
    ])
    expect(toast).toHaveBeenCalledWith(
      "Processo incorporado com 2 documentos de fora. Confira a divisão de cada um em seções.",
    )
  })

  it("com um documento só, a mensagem fala dele no singular", async () => {
    const envios = capturarDocumentosDeFora()
    renderizar(<IncorporarProcesso />)
    await irAosDocumentosDeFora()
    escolherArquivo("Edital de Licitação", pdf("edital.pdf"))
    fireEvent.change(within(documento("Edital de Licitação")).getByLabelText("Data do Documento"), {
      target: { value: "2025-11-03" },
    })
    await userEvent.click(incorporarBotao())

    await waitFor(() =>
      expect(push).toHaveBeenCalledWith(`/processos/conferir-divisao?id=${PROCESSO_ID}&tipo=edital&fila=`),
    )
    expect(envios).toEqual([{ tipo: "EDITAL", arquivo: "edital.pdf", dados: { externalAuthor: null, externalDatedOn: "2025-11-03", pieceNumber: null } }])
    expect(toast).toHaveBeenCalledWith(
      "Processo incorporado com 1 documento de fora. Confira a divisão dele em seções.",
    )
  })

  it("se um arquivo é recusado, os outros sobem e a pessoa vai ao processo para anexar de novo", async () => {
    const envios = capturarDocumentosDeFora({ ETP: "O documento contém macro." })
    renderizar(<IncorporarProcesso />)
    await irAosDocumentosDeFora()
    escolherArquivo("Estudo Técnico Preliminar", pdf("etp.pdf"))
    escolherArquivo("Termo de Referência", pdf("tr.pdf"))
    await userEvent.click(incorporarBotao())

    await waitFor(() => expect(push).toHaveBeenCalledWith(`/processos/detalhe?id=${PROCESSO_ID}`))
    expect(envios.map((e) => e.tipo)).toEqual(["ETP", "TR"])
    expect(toast).toHaveBeenCalledWith(
      "Processo incorporado. Não foi possível anexar: ETP (O documento contém macro.). Anexe pelo cartão do documento.",
    )
  })

  it("documento que saiu do processo não leva o arquivo escolhido antes", async () => {
    const envios = capturarDocumentosDeFora()
    renderizar(<IncorporarProcesso />)
    await irAosDocumentosDeFora()
    escolherArquivo("Estudo Técnico Preliminar", pdf("etp.pdf"))
    // Volta à modalidade e troca para a dispensa direta, em que o edital não cabe.
    await userEvent.click(screen.getByRole("button", { name: "Voltar" }))
    await userEvent.click(screen.getByRole("button", { name: "Voltar" }))
    await userEvent.click(screen.getByRole("button", { name: "Voltar" }))
    await userEvent.click(screen.getByRole("button", { name: /Dispensa/ }))
    await userEvent.click(screen.getByRole("button", { name: /^Dispensa Direta/ }))
    await userEvent.click(continuar())
    await userEvent.click(continuar())
    await userEvent.click(await screen.findByRole("button", { name: /Continuar/ }))
    expect(screen.queryByRole("region", { name: "Edital de Licitação" })).toBeNull()

    await userEvent.click(incorporarBotao())
    await waitFor(() => expect(push).toHaveBeenCalled())
    expect(envios.map((e) => e.tipo)).not.toContain("EDITAL")
  })

  it("sem arquivo nenhum, incorpora sem anexar e vai à lista como antes", async () => {
    const envios = capturarDocumentosDeFora()
    renderizar(<IncorporarProcesso />)
    await irAosDocumentosDeFora()
    await userEvent.click(incorporarBotao())
    await waitFor(() => expect(push).toHaveBeenCalledWith("/processos"))
    expect(envios).toEqual([])
    expect(toast).not.toHaveBeenCalled()
  })
})

describe("processo novo: sem o passo dos documentos de fora", () => {
  it("o assistente tem três passos", async () => {
    renderizar(<NovoProcesso />)
    expect(await screen.findByText("Identificação")).toBeInTheDocument()
    expect(screen.queryByText("Documentos de Fora")).not.toBeInTheDocument()
    expect(screen.queryByText("Documentos de fora")).not.toBeInTheDocument()
  })
})

/** O espaço do órgão no quarto passo (ADR-106 do back-end): barra antes de criar o processo. */
describe("incorporar processo: o espaço do órgão", () => {
  const MB = 1024 * 1024
  const pdfDe = (nome: string, bytes: number) => {
    const arquivo = pdf(nome)
    Object.defineProperty(arquivo, "size", { value: bytes })
    return arquivo
  }

  function comEspaco(limitBytes: number, usedBytes: number) {
    const lidas: string[] = []
    servidor.use(
      http.get(`${urlDaApi}/organizations/:id/external-storage`, ({ params }) => {
        lidas.push(String(params.id))
        return HttpResponse.json({
          limitBytes,
          usedBytes,
          remainingBytes: Math.max(0, limitBytes - usedBytes),
          defined: true,
        })
      }),
    )
    return lidas
  }

  it("mostra o espaço da entidade de quem incorpora", async () => {
    const lidas = comEspaco(100 * MB, 40 * MB)
    renderizar(<IncorporarProcesso />)
    await irAosDocumentosDeFora()

    expect(await screen.findByText("Espaço do órgão para documentos de fora: 60 MB livres de 100 MB.")).toBeInTheDocument()
    expect(new Set(lidas)).toEqual(new Set([ORGANIZACAO]))
  })

  it("os arquivos que, somados, não cabem não criam o processo; tirar um libera", async () => {
    comEspaco(20 * MB, 0)
    const envios = capturarDocumentosDeFora()
    let criou = false
    servidor.use(
      http.post(`${urlDaApi}/procurement-processes`, () => {
        criou = true
        return HttpResponse.json(incorporado)
      }),
    )
    renderizar(<IncorporarProcesso />)
    await irAosDocumentosDeFora()
    await screen.findByText(/20 MB livres de 20 MB/)

    escolherArquivo("Estudo Técnico Preliminar", pdfDe("etp.pdf", 12 * MB))
    expect(incorporarBotao()).toBeEnabled()
    escolherArquivo("Termo de Referência", pdfDe("tr.pdf", 9 * MB))
    expect(
      screen.getByText(
        "Os documentos de fora somam 21 MB, e restam 20 MB de 20 MB no espaço do órgão. Fale com o administrador da plataforma para ampliar o limite.",
      ),
    ).toBeInTheDocument()
    expect(incorporarBotao()).toBeDisabled()
    await userEvent.click(incorporarBotao())
    expect(criou).toBe(false)

    await userEvent.click(within(documento("Termo de Referência")).getByRole("button", { name: "Remover arquivo" }))
    expect(screen.queryByText(/somam/)).not.toBeInTheDocument()
    await userEvent.click(incorporarBotao())
    await waitFor(() => expect(envios.map((e) => e.tipo)).toEqual(["ETP"]))
    expect(criou).toBe(true)
  })

  it("um arquivo só que não cabe recebe a recusa do servidor; o já recusado por tamanho não soma", async () => {
    comEspaco(20 * MB, 15 * MB)
    renderizar(<IncorporarProcesso />)
    await irAosDocumentosDeFora()
    await screen.findByText(/5 MB livres de 20 MB/)

    escolherArquivo("Edital de Licitação", pdfDe("edital.pdf", 21 * MB))
    expect(screen.getByText("O documento precisa ter no máximo 20 MB.")).toBeInTheDocument()
    expect(screen.queryByText(/não cabe/)).not.toBeInTheDocument()

    escolherArquivo("Estudo Técnico Preliminar", pdfDe("etp.pdf", 6 * MB))
    expect(
      screen.getByText(
        "O arquivo não cabe no espaço dos documentos feitos fora do órgão: restam 5 MB de 20 MB. Fale com o administrador da plataforma para ampliar o limite.",
      ),
    ).toBeInTheDocument()
    expect(incorporarBotao()).toBeDisabled()
  })

  it("com o envio desligado, só incorpora sem arquivo", async () => {
    comEspaco(0, 0)
    renderizar(<IncorporarProcesso />)
    await irAosDocumentosDeFora()
    expect(await screen.findByText("Envio de documentos de fora desligado para o órgão.")).toBeInTheDocument()
    expect(incorporarBotao()).toBeEnabled()

    escolherArquivo("Estudo Técnico Preliminar", pdfDe("etp.pdf", 1))
    expect(screen.getByText(/está desligado para o órgão/)).toBeInTheDocument()
    expect(incorporarBotao()).toBeDisabled()
  })

  it("sem a leitura do espaço, não mostra nem barra: o servidor decide", async () => {
    servidor.use(
      http.get(`${urlDaApi}/organizations/:id/external-storage`, () =>
        HttpResponse.json({ detail: "Falhou." }, { status: 500 }),
      ),
    )
    renderizar(<IncorporarProcesso />)
    await irAosDocumentosDeFora()

    escolherArquivo("Estudo Técnico Preliminar", pdfDe("etp.pdf", 20 * MB))
    escolherArquivo("Termo de Referência", pdfDe("tr.pdf", 20 * MB))
    expect(screen.queryByText(/Espaço do órgão/)).not.toBeInTheDocument()
    expect(incorporarBotao()).toBeEnabled()
  })

  it("o processo novo não lê o espaço: não tem documento de fora", async () => {
    const lidas = comEspaco(100 * MB, 0)
    renderizar(<NovoProcesso />)
    expect(await screen.findByText("Identificação")).toBeInTheDocument()
    await preencherIdentificacao()
    expect(lidas).toEqual([])
  })
})
