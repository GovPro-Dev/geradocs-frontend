import { HttpResponse, http } from "msw"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import IncorporarProcesso from "@/app/(app)/processos/incorporar/page"
import NovoProcesso from "@/app/(app)/processos/novo/page"
import { lerPendencias } from "@/lib/navegador/pendencias-da-incorporacao"
import { sessaoServidor } from "@/lib/teste/fixtures-api"
import { urlDaApi } from "@/lib/teste/handlers"
import { fireEvent, renderizar, screen, userEvent, waitFor, within } from "@/lib/teste/renderizar"
import { servidor } from "@/lib/teste/servidor-msw"

/**
 * Incorporar um processo aberto antes, no órgão (ADR-103 do back-end, §154).
 *
 * <p>Quatro passos: a modalidade vigente, os documentos do processo (de
 * qualquer tipo, com todas as versões, e os DFDs), os dados e a revisão. O
 * processo é criado, e os arquivos sobem depois, um a um; o que faltar fica
 * na tela para tentar de novo, sem criar o processo outra vez.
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
const PROCESSO_ID = "3f2b1a00-1111-4222-8333-444455556666"
const MB = 1024 * 1024

beforeEach(() => {
  push.mockReset()
  toast.mockReset()
  window.sessionStorage.clear()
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

function capturarCriacao(resposta: () => Response = () => HttpResponse.json({}, { status: 500 })) {
  const capturado: { dados: Record<string, unknown> | null; vezes: number } = { dados: null, vezes: 0 }
  servidor.use(
    http.post(`${urlDaApi}/procurement-processes`, async ({ request }) => {
      const corpo = await request.formData()
      capturado.vezes += 1
      capturado.dados = JSON.parse(await (corpo.get("dados") as Blob).text()) as Record<string, unknown>
      return resposta()
    }),
  )
  return capturado
}

/** O que cada envio levou, na ordem em que chegou: os DFDs e as versões de fora. */
interface Envio {
  tipo: string
  arquivo: string
  dados: Record<string, unknown> | null
}

/**
 * O servidor da incorporação: cria o processo, grava os DFDs e as versões.
 *
 * @param recusar o arquivo recusado e o motivo, até `liberar` ser chamado
 * @param dfdsNoProcesso o que a lista de DFDs devolve, ao retomar
 */
function servidorDaIncorporacao({
  recusar = {},
  dfdsNoProcesso = [],
}: {
  recusar?: Record<string, string>
  dfdsNoProcesso?: Array<{ fileName: string; byteSize: number }>
} = {}) {
  const envios: Envio[] = []
  const estado = { criacoes: 0, listasDeDfd: 0, recusar: { ...recusar } }
  const recusa = (nome: string) => {
    const motivo = estado.recusar[nome]
    return motivo ? HttpResponse.json({ detail: motivo }, { status: 400 }) : null
  }
  servidor.use(
    http.post(`${urlDaApi}/procurement-processes`, () => {
      estado.criacoes += 1
      return HttpResponse.json(incorporado)
    }),
    http.post(`${urlDaApi}/procurement-processes/:id/dfds`, async ({ request }) => {
      const corpo = await request.formData()
      const arquivo = (corpo.get("file") as File).name
      envios.push({
        tipo: "DFD",
        arquivo,
        dados: JSON.parse(await (corpo.get("dados") as Blob).text()) as Record<string, unknown>,
      })
      return recusa(arquivo) ?? HttpResponse.json({}, { status: 201 })
    }),
    http.get(`${urlDaApi}/procurement-processes/:id/dfds`, () => {
      estado.listasDeDfd += 1
      return HttpResponse.json(
        dfdsNoProcesso.map((dfd, i) => ({
          id: `dfd-${i}`,
          fileName: dfd.fileName,
          departmentId: DEPARTAMENTO_ID,
          departmentName: "Secretaria de Meio Ambiente",
          items: [],
          file: {
            fileName: dfd.fileName,
            mediaType: "application/pdf",
            byteSize: dfd.byteSize,
            sha256: "b".repeat(64),
          },
          createdAt: "2026-12-13T01:30:00Z",
          version: 0,
        })),
      )
    }),
    http.post(`${urlDaApi}/procurement-processes/:id/documents/:tipo/external-versions`, async ({ request, params }) => {
      const corpo = await request.formData()
      const dados = corpo.get("dados") as Blob | null
      const arquivo = (corpo.get("file") as File).name
      envios.push({
        tipo: String(params.tipo),
        arquivo,
        dados: dados ? (JSON.parse(await dados.text()) as Record<string, unknown>) : null,
      })
      return (
        recusa(arquivo) ??
        HttpResponse.json({
          documentType: String(params.tipo),
          revision: 1,
          current: true,
          fileName: arquivo,
          mediaType: "application/pdf",
          byteSize: 8,
          sha256: "a".repeat(64),
          textAvailable: true,
          attachedBy: "Maria",
          attachedAt: "2026-12-13T01:30:00Z",
          attachedAsPrevious: false,
        })
      )
    }),
    http.post(`${urlDaApi}/procurement-processes/:id/other-pieces`, async ({ request }) => {
      const corpo = await request.formData()
      const arquivo = (corpo.get("file") as File).name
      const dados = JSON.parse(await (corpo.get("dados") as Blob).text()) as Record<string, unknown>
      envios.push({ tipo: "OUTRA", arquivo, dados })
      return (
        recusa(arquivo) ??
        HttpResponse.json(
          {
            id: `peca-${envios.length}`,
            kind: dados.kind,
            kindLabel: "Parecer",
            name: dados.name,
            fileName: arquivo,
            mediaType: "application/pdf",
            byteSize: 8,
            sha256: "c".repeat(64),
            textAvailable: true,
            attachedBy: "Maria",
            attachedAt: "2026-12-20T12:00:00Z",
            version: 0,
            active: true,
          },
          { status: 201 },
        )
      )
    }),
  )
  return { envios, estado }
}

const continuar = () => screen.getByRole("button", { name: /Continuar/ })
const incorporarBotao = () => screen.getByRole("button", { name: "Incorporar Processo →" })
const pdf = (nome: string, bytes?: number) => {
  const arquivo = new File(["%PDF-1.7"], nome, { type: "application/pdf" })
  if (bytes !== undefined) Object.defineProperty(arquivo, "size", { value: bytes })
  return arquivo
}

async function escolherModalidade(nome: RegExp = /Pregão Eletrônico/) {
  await userEvent.click(await screen.findByRole("button", { name: nome }))
  await userEvent.click(continuar())
}

async function irAosDocumentos() {
  renderizar(<IncorporarProcesso />)
  await escolherModalidade()
  expect(await screen.findByRole("heading", { name: "Documentos do Processo" })).toBeInTheDocument()
}

function informarAbertura(valor: string) {
  fireEvent.change(screen.getByLabelText(/Data de Abertura no Órgão/), { target: { value: valor } })
}

async function preencherDados({ objetoDaDemanda = true }: { objetoDaDemanda?: boolean } = {}) {
  expect(await screen.findByRole("heading", { name: "Dados do Processo" })).toBeInTheDocument()
  await userEvent.click(screen.getByRole("button", { name: /Secretaria requisitante/ }))
  await userEvent.click(await screen.findByRole("option", { name: "Secretaria de Meio Ambiente" }))
  await userEvent.type(screen.getByPlaceholderText(/Modernização dos laboratórios/), "Aquisição de mobiliário escolar")
  if (objetoDaDemanda) {
    await userEvent.type(screen.getByPlaceholderText(/Aquisição de 150 microcomputadores/), "Carteiras e mesas")
  }
  await userEvent.type(screen.getByLabelText(/Número do Processo no Órgão/), "004521/2025")
  informarAbertura("2025-10-07")
}

/** Dos documentos até a revisão, com os dados preenchidos. */
async function irARevisao() {
  await userEvent.click(continuar())
  await preencherDados()
  await userEvent.click(continuar())
  expect(await screen.findByRole("heading", { name: "Revisão" })).toBeInTheDocument()
}

/** Solta arquivos na área única, como a janela do sistema os entrega. */
function soltar(...arquivos: File[]) {
  fireEvent.change(screen.getByLabelText("Arquivos do processo"), { target: { files: arquivos } })
}

const OPCAO_DO_TIPO: Record<string, string> = {
  "Arquivos do DFD": "Documento de Formalização de Demanda (DFD)",
  "Arquivos do ETP": "Estudo Técnico Preliminar",
  "Arquivos do TR": "Termo de Referência",
  "Arquivos do Mapa": "Mapa de Riscos",
  "Arquivos do Edital": "Edital de Licitação",
  "Arquivos do Aviso": "Aviso de Contratação Direta",
  "Arquivos das outras peças": "Outra Peça dos Autos",
}

/** Abre a escolha dos documentos do processo. */
async function abrirEscolha() {
  await userEvent.click(screen.getByRole("button", { name: "Escolher os Documentos do Processo" }))
}

/** Diz na linha do arquivo o tipo dele. */
function dizerTipo(nome: string, opcao: string) {
  fireEvent.click(screen.getByRole("button", { name: new RegExp(`^Tipo de ${nome.replace(/[.()]/g, "\\$&")}`) }))
  fireEvent.click(screen.getByRole("option", { name: opcao }))
}

/** Solta os arquivos e, ao que o nome não disse, dá o tipo na mão. */
function escolher(rotulo: string, ...arquivos: File[]) {
  soltar(...arquivos)
  const opcao = OPCAO_DO_TIPO[rotulo]
  if (!opcao) throw new Error(`sem o tipo de ${rotulo}`)
  for (const arquivo of arquivos) {
    const semTipo = screen.queryByRole("listitem", { name: `Sem tipo: ${arquivo.name}` })
    // O que não serve mostra o motivo e não pede tipo.
    if (semTipo && within(semTipo).queryByText("Que documento é este?")) dizerTipo(arquivo.name, opcao)
  }
}

/** As linhas das versões de um tipo, na ordem da tela. */
function versoesNaTela(tipo: string) {
  return screen
    .queryAllByRole("listitem")
    .map((linha) => linha.getAttribute("aria-label") ?? "")
    .filter((rotulo) => rotulo.startsWith(`${tipo}, versão `))
}

function linha(tipo: string, arquivo: string) {
  const achada = screen
    .getAllByRole("listitem")
    .find((item) => (item.getAttribute("aria-label") ?? "").match(new RegExp(`^${tipo}, versão \\d+ de \\d+: ${arquivo}$`)))
  if (!achada) throw new Error(`sem a linha de ${arquivo} em ${tipo}`)
  return achada
}

describe("incorporar processo: a modalidade vigente", () => {
  it("explica o que é incorporar e pergunta a modalidade de hoje, nos quatro passos novos", async () => {
    renderizar(<IncorporarProcesso />)
    expect(await screen.findByText(/já foi aberto no órgão, fora da plataforma/)).toBeInTheDocument()
    expect(screen.getByRole("heading", { name: "Modalidade Vigente" })).toBeInTheDocument()
    expect(screen.getByText(/Em que modalidade o processo está hoje\?/)).toBeInTheDocument()
    expect(screen.getByText(/os documentos da anterior entram no próximo passo, com os demais/)).toBeInTheDocument()
    for (const passo of ["Documentos do Processo", "Dados do Processo", "Revisão"]) {
      expect(screen.getAllByText(passo).length).toBeGreaterThan(0)
    }
    expect(continuar()).toBeDisabled()
  })
})

describe("incorporar processo: os dados", () => {
  async function irAosDados() {
    await irAosDocumentos()
    await userEvent.click(continuar())
    await preencherDados()
  }

  it("sem o número no órgão não segue: no incorporado ele é obrigatório", async () => {
    await irAosDados()
    await userEvent.clear(screen.getByLabelText(/Número do Processo no Órgão/))
    await userEvent.tab()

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
    await irAosDados()
    await userEvent.type(screen.getByLabelText(/Número do Processo no Órgão/), "9".repeat(61))
    await userEvent.tab()

    expect(screen.getByText("O número do processo no órgão tem até 60 caracteres.")).toBeInTheDocument()
    expect(continuar()).toBeDisabled()
  })

  it("sem a data de abertura no órgão não segue, e o resumo não mostra a data que não serve", async () => {
    await irAosDados()
    informarAbertura("")
    await userEvent.click(screen.getByLabelText(/Data de Abertura no Órgão/))
    await userEvent.click(screen.getByLabelText(/Número do Processo no Órgão/))

    expect(screen.getByText("Informe a data de abertura do processo no órgão.")).toBeInTheDocument()
    expect(continuar()).toBeDisabled()
    expect(screen.queryByText("Abertura no órgão")).not.toBeInTheDocument()
  })

  it("recusa a data futura pelo dia de Brasília, e aceita hoje", async () => {
    await irAosDados()

    informarAbertura("2026-12-13")
    expect(screen.getByText("A data de abertura no órgão não pode ser futura.")).toBeInTheDocument()
    expect(continuar()).toBeDisabled()

    informarAbertura("2026-12-12")
    expect(screen.queryByText("A data de abertura no órgão não pode ser futura.")).not.toBeInTheDocument()
    expect(continuar()).toBeEnabled()
  })

  it("recusa a data anterior à Lei 14.133, e aceita o dia da publicação", async () => {
    await irAosDados()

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

  it("sem DFD, o objeto da demanda é obrigatório e a tela diz onde anexar o DFD", async () => {
    await irAosDocumentos()
    await userEvent.click(continuar())
    await preencherDados({ objetoDaDemanda: false })
    await userEvent.click(screen.getByPlaceholderText(/Aquisição de 150 microcomputadores/))
    await userEvent.tab()

    expect(
      screen.getByText("Anexe o DFD em Documentos do Processo ou preencha o Objeto da Demanda para continuar."),
    ).toBeInTheDocument()
    expect(continuar()).toBeDisabled()
    // O upload do DFD não está nos dados: está no passo dos documentos.
    expect(screen.queryByLabelText("Arquivos do processo")).not.toBeInTheDocument()
  })

  it("com DFD, o objeto da demanda deixa de ser obrigatório", async () => {
    await irAosDocumentos()
    escolher("Arquivos do DFD", pdf("dfd.pdf"))
    await userEvent.click(continuar())
    await preencherDados({ objetoDaDemanda: false })

    expect(screen.queryByText(/preencha o Objeto da Demanda para continuar/)).not.toBeInTheDocument()
    expect(screen.getByText("Objeto da demanda").nextElementSibling).toHaveTextContent("Definido pelo DFD anexado")
    expect(continuar()).toBeEnabled()
  })
})

describe("incorporar processo: os limites dos textos (§156)", () => {
  it("descrição e objeto com menos de 3 caracteres não seguem e dizem o mínimo; corrigir libera", async () => {
    await irAosDocumentos()
    escolher("Arquivos do DFD", pdf("dfd.pdf"))
    await userEvent.click(continuar())
    await preencherDados({ objetoDaDemanda: false })
    const descricao = screen.getByPlaceholderText(/Modernização dos laboratórios/)
    const objeto = screen.getByPlaceholderText(/Aquisição de 150 microcomputadores/)

    await userEvent.clear(descricao)
    await userEvent.type(descricao, " ab ")
    await userEvent.tab()
    expect(screen.getByText("A descrição do processo precisa de ao menos 3 caracteres.")).toBeInTheDocument()
    expect(continuar()).toBeDisabled()
    await userEvent.type(descricao, "c")
    expect(screen.queryByText(/descrição do processo precisa/)).not.toBeInTheDocument()
    expect(continuar()).toBeEnabled()

    // Com DFD o objeto é opcional, mas o preenchido precisa caber no servidor.
    await userEvent.type(objeto, "ab")
    await userEvent.tab()
    expect(screen.getByText("O Objeto da Demanda precisa de ao menos 3 caracteres.")).toBeInTheDocument()
    expect(continuar()).toBeDisabled()
    await userEvent.clear(objeto)
    expect(screen.queryByText(/Objeto da Demanda precisa/)).not.toBeInTheDocument()
    expect(continuar()).toBeEnabled()
  })

  it("a descrição apagada diz que falta e não segue", async () => {
    await irAosDocumentos()
    await userEvent.click(continuar())
    await preencherDados()
    await userEvent.clear(screen.getByPlaceholderText(/Modernização dos laboratórios/))

    expect(screen.getByText("Informe a descrição do processo para continuar.")).toBeInTheDocument()
    expect(continuar()).toBeDisabled()
  })
})

describe("incorporar processo: os documentos do processo", () => {
  it("abre só com a área única e o que fica para elaborar; a escolha dos documentos é opcional", async () => {
    await irAosDocumentos()

    expect(screen.getByLabelText("Arquivos do processo")).toHaveAttribute("multiple")
    expect(screen.queryByRole("region", { name: "DFD" })).not.toBeInTheDocument()
    const elaborar = screen.getByRole("region", { name: "Para Elaborar na Plataforma" })
    expect(within(elaborar).getByText(/Sem arquivo, ficam para elaborar aqui: .*Termo de Referência/)).toBeInTheDocument()
    expect(within(elaborar).queryByRole("button", { name: /^.*Obrigatório/ })).not.toBeInTheDocument()

    await abrirEscolha()
    // Obrigatórios travados.
    expect(screen.getByRole("button", { name: /Termo de Referência/ })).toHaveAttribute("aria-pressed", "true")
    await userEvent.click(screen.getByRole("button", { name: /Termo de Referência/ }))
    expect(screen.getByRole("button", { name: /Termo de Referência/ })).toHaveAttribute("aria-pressed", "true")
    await userEvent.click(screen.getByRole("button", { name: "Fechar a Escolha" }))
    expect(screen.queryByRole("button", { name: /Termo de Referência/ })).not.toBeInTheDocument()
    // Sem arquivo nenhum, segue: tudo fica para elaborar na plataforma.
    expect(continuar()).toBeEnabled()
  })

  it("solta tudo de uma vez: o nome diz o tipo, e o de outra modalidade entra como histórico", async () => {
    await irAosDocumentos()
    soltar(pdf("dfd.pdf"), pdf("tr-v1.pdf"), pdf("tr-v2.pdf"), pdf("aviso de dispensa.pdf"), pdf("parecer 12.pdf"))

    expect(within(screen.getByRole("region", { name: "DFD" })).getByText("dfd.pdf")).toBeInTheDocument()
    expect(versoesNaTela("TR")).toEqual(["TR, versão 1 de 2: tr-v1.pdf", "TR, versão 2 de 2: tr-v2.pdf"])
    const aviso = screen.getByRole("region", { name: "Aviso de Contratação Direta" })
    expect(within(aviso).getByText("Fora da modalidade vigente")).toBeInTheDocument()
    expect(within(screen.getByRole("region", { name: "Outras Peças dos Autos" })).getByText("parecer 12.pdf")).toBeInTheDocument()
    expect(screen.queryByRole("region", { name: "Escolha o Tipo" })).not.toBeInTheDocument()
    expect(continuar()).toBeEnabled()
  })

  it("o não reconhecido pede a escolha e segura o passo; o tipo errado se corrige na linha", async () => {
    await irAosDocumentos()
    soltar(pdf("scan1.pdf"), pdf("scan2.pdf"), pdf("tr.pdf"))
    expect(screen.getByText(/Não deu para reconhecer estes 2 arquivos/)).toBeInTheDocument()
    expect(continuar()).toBeDisabled()

    dizerTipo("scan1.pdf", "Estudo Técnico Preliminar")
    expect(versoesNaTela("ETP")).toEqual(["ETP, versão 1 de 1: scan1.pdf"])
    expect(screen.getByText(/Não deu para reconhecer este arquivo/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Remover scan2.pdf" }))
    expect(continuar()).toBeEnabled()

    dizerTipo("tr.pdf", "Edital de Licitação")
    expect(versoesNaTela("TR")).toEqual([])
    expect(versoesNaTela("Edital")).toEqual(["Edital, versão 1 de 1: tr.pdf"])
  })

  it("os dados opcionais ficam recolhidos, com a data à vista", async () => {
    await irAosDocumentos()
    soltar(pdf("tr.pdf"))
    expect(screen.getByText("Sem data")).toBeInTheDocument()
    expect(screen.queryByRole("textbox", { name: "Quem Elaborou" })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: /Informar Data, Autor e Nº/ }))
    await userEvent.type(screen.getByRole("textbox", { name: "Quem Elaborou" }), "Ana")
    fireEvent.change(screen.getByLabelText("Data do Documento"), { target: { value: "2025-03-01" } })
    fireEvent.change(screen.getByLabelText("Nº da Peça"), { target: { value: "12" } })
    await userEvent.click(screen.getByRole("button", { name: /^Fechar/ }))
    expect(screen.getByText("De 01/03/2025 · Ana · peça 12")).toBeInTheDocument()
  })

  it("aceita várias versões de um tipo, na ordem escolhida; a última é a vigente, e as setas acertam a ordem", async () => {
    await irAosDocumentos()
    escolher("Arquivos do TR", pdf("tr-v1.pdf"), pdf("tr-v2.pdf"))
    escolher("Arquivos do TR", pdf("tr-v3.pdf"))

    expect(versoesNaTela("TR")).toEqual([
      "TR, versão 1 de 3: tr-v1.pdf",
      "TR, versão 2 de 3: tr-v2.pdf",
      "TR, versão 3 de 3: tr-v3.pdf",
    ])
    expect(within(linha("TR", "tr-v3.pdf")).getByText("Vigente")).toBeInTheDocument()
    expect(within(linha("TR", "tr-v1.pdf")).queryByText("Vigente")).not.toBeInTheDocument()
    expect(within(linha("TR", "tr-v1.pdf")).getByRole("button", { name: "Subir tr-v1.pdf" })).toBeDisabled()
    expect(within(linha("TR", "tr-v3.pdf")).getByRole("button", { name: "Descer tr-v3.pdf" })).toBeDisabled()

    await userEvent.click(screen.getByRole("button", { name: "Subir tr-v3.pdf" }))
    expect(versoesNaTela("TR")).toEqual([
      "TR, versão 1 de 3: tr-v1.pdf",
      "TR, versão 2 de 3: tr-v3.pdf",
      "TR, versão 3 de 3: tr-v2.pdf",
    ])
    await userEvent.click(screen.getByRole("button", { name: "Descer tr-v1.pdf" }))
    expect(versoesNaTela("TR")[0]).toBe("TR, versão 1 de 3: tr-v3.pdf")

    await userEvent.click(screen.getByRole("button", { name: "Remover tr-v1.pdf" }))
    expect(versoesNaTela("TR")).toEqual(["TR, versão 1 de 2: tr-v3.pdf", "TR, versão 2 de 2: tr-v2.pdf"])
    expect(screen.getByText("Documentos de fora").nextElementSibling).toHaveTextContent("TR (2 versões)")
  })

  it("o mesmo arquivo não entra de novo; se traz dois documentos, entra no outro tipo com aviso", async () => {
    await irAosDocumentos()
    escolher("Arquivos do TR", pdf("termo.pdf"))
    escolher("Arquivos do TR", pdf("termo.pdf"), pdf("termo-2.pdf"))

    expect(screen.getByText('"termo.pdf" já está anexado e não entrou de novo.')).toBeInTheDocument()
    
    expect(versoesNaTela("TR")).toEqual(["TR, versão 1 de 2: termo.pdf", "TR, versão 2 de 2: termo-2.pdf"])

    soltar(pdf("termo.pdf"))
    await userEvent.click(screen.getByRole("button", { name: "Ele Traz Outro Documento" }))
    const copia = within(screen.getByRole("listitem", { name: "Sem tipo: termo.pdf" }))
    fireEvent.click(copia.getByRole("button", { name: /^Tipo de termo\.pdf/ }))
    expect(screen.queryByRole("option", { name: "Termo de Referência" })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole("option", { name: "Estudo Técnico Preliminar" }))
    expect(
      within(linha("ETP", "termo.pdf")).getByText("O mesmo arquivo está também em TR. Confira se é o documento certo."),
    ).toBeInTheDocument()
    expect(continuar()).toBeEnabled()
  })

  it("cada versão segue as regras da versão 0, e corrigir libera", async () => {
    await irAosDocumentos()
    escolher("Arquivos do TR", new File(["texto"], "tr.txt"), new File([], "tr-vazio.pdf"), pdf("tr-grande.pdf", 20 * MB + 1))

    expect(within(linha("TR", "tr.txt")).getByText("O documento precisa ser PDF ou DOCX.")).toBeInTheDocument()
    expect(within(linha("TR", "tr-vazio.pdf")).getByText("O documento está vazio.")).toBeInTheDocument()
    expect(within(linha("TR", "tr-grande.pdf")).getByText("O documento precisa ter no máximo 20 MB.")).toBeInTheDocument()
    expect(continuar()).toBeDisabled()
    for (const nome of ["tr.txt", "tr-vazio.pdf", "tr-grande.pdf"]) {
      await userEvent.click(screen.getByRole("button", { name: `Remover ${nome}` }))
    }
    expect(continuar()).toBeEnabled()

    escolher("Arquivos do TR", pdf("tr.pdf"))
    const tr = linha("TR", "tr.pdf")
    fireEvent.change(within(tr).getByLabelText("Quem Elaborou"), { target: { value: "a".repeat(201) } })
    expect(within(tr).getByText("Quem elaborou o documento precisa ter no máximo 200 caracteres.")).toBeInTheDocument()
    expect(continuar()).toBeDisabled()
    fireEvent.change(within(tr).getByLabelText("Quem Elaborou"), { target: { value: "a".repeat(200) } })
    expect(continuar()).toBeEnabled()

    const data = within(tr).getByLabelText("Data do Documento")
    // Já é dia 13 em UTC, mas ainda 12 em Brasília: 13/12 é futura.
    fireEvent.change(data, { target: { value: "2026-12-13" } })
    expect(within(tr).getByText("A data do documento não pode ser futura.")).toBeInTheDocument()
    expect(continuar()).toBeDisabled()
    fireEvent.change(data, { target: { value: "2021-03-31" } })
    expect(within(tr).getByText(/não pode ser anterior a 01\/04\/2021/)).toBeInTheDocument()
    expect(continuar()).toBeDisabled()
    fireEvent.change(data, { target: { value: "2026-12-12" } })
    expect(continuar()).toBeEnabled()
  })

  it("avisa quando as datas contradizem a ordem, sem travar, e ordena pela data", async () => {
    await irAosDocumentos()
    escolher("Arquivos do TR", pdf("retificado.pdf"), pdf("original.pdf"))
    fireEvent.change(within(linha("TR", "retificado.pdf")).getByLabelText("Data do Documento"), {
      target: { value: "2025-11-10" },
    })
    fireEvent.change(within(linha("TR", "original.pdf")).getByLabelText("Data do Documento"), {
      target: { value: "2025-10-01" },
    })

    expect(screen.getByText(/As datas informadas não seguem a ordem da lista/)).toBeInTheDocument()
    expect(continuar()).toBeEnabled()
    await userEvent.click(screen.getByRole("button", { name: "Ordenar pela Data" }))
    expect(versoesNaTela("TR")).toEqual(["TR, versão 1 de 2: original.pdf", "TR, versão 2 de 2: retificado.pdf"])
    expect(screen.queryByText(/As datas informadas não seguem a ordem da lista/)).not.toBeInTheDocument()
  })

  it("o opcional com arquivo fica no processo até os arquivos saírem", async () => {
    await irAosDocumentos()
    await abrirEscolha()
    const mapa = () => screen.getByRole("button", { name: /Mapa de Riscos/ })
    expect(mapa()).toHaveAttribute("aria-pressed", "true")
    escolher("Arquivos do Mapa", pdf("mapa.pdf"))
    expect(screen.getByText("Remova os arquivos para tirar o documento do processo.")).toBeInTheDocument()

    await userEvent.click(mapa())
    expect(mapa()).toHaveAttribute("aria-pressed", "true")
    expect(versoesNaTela("Mapa")).toHaveLength(1)

    await userEvent.click(screen.getByRole("button", { name: "Remover mapa.pdf" }))
    await userEvent.click(mapa())
    expect(mapa()).toHaveAttribute("aria-pressed", "false")
    expect(screen.getByText(/ficam para elaborar aqui/)).not.toHaveTextContent("Mapa de Riscos")
  })

  it("na dispensa direta, o ETP opcional entra desmarcado e, marcado, recebe as versões", async () => {
    renderizar(<IncorporarProcesso />)
    await userEvent.click(await screen.findByRole("button", { name: /Dispensa/ }))
    await userEvent.click(screen.getByRole("button", { name: /^Dispensa Direta/ }))
    await userEvent.click(continuar())
    expect(await screen.findByRole("heading", { name: "Documentos do Processo" })).toBeInTheDocument()
    await abrirEscolha()
    expect(screen.getByText(/recomendados entram marcados/)).toBeInTheDocument()

    const etp = () => screen.getByRole("button", { name: /Estudo Técnico Preliminar/ })
    expect(etp()).toHaveAttribute("aria-pressed", "false")
    expect(screen.getByRole("button", { name: /Cotação de Mercado/ })).toHaveAttribute("aria-pressed", "true")

    await userEvent.click(etp())
    escolher("Arquivos do ETP", pdf("etp-v1.pdf"), pdf("etp-v2.pdf"))
    expect(versoesNaTela("ETP")).toEqual(["ETP, versão 1 de 2: etp-v1.pdf", "ETP, versão 2 de 2: etp-v2.pdf"])
    expect(within(screen.getByRole("button", { name: /Estudo Técnico Preliminar/ })).queryByText("Fora da modalidade vigente")).toBeNull()
  })

  it("o documento de outra modalidade só entra com arquivo, e sai quando o arquivo sai", async () => {
    await irAosDocumentos()
    escolher("Arquivos do Aviso", pdf("aviso.pdf"))
    expect(screen.getByText("Documentos").nextElementSibling).toHaveTextContent("Aviso")

    await userEvent.click(screen.getByRole("button", { name: "Remover aviso.pdf" }))
    expect(screen.getByText("Documentos").nextElementSibling).not.toHaveTextContent("Aviso")
  })

  it("trocar a modalidade vigente marca o documento com arquivo como de fora, sem perder as versões", async () => {
    await irAosDocumentos()
    escolher("Arquivos do Edital", pdf("edital-pregao.pdf"), pdf("edital-retificado.pdf"))
    await userEvent.click(screen.getByRole("button", { name: "Voltar" }))
    await escolherModalidade(/Dispensa/)
    expect(continuar()).toBeDisabled()
    await userEvent.click(screen.getByRole("button", { name: /^Dispensa Direta/ }))
    await userEvent.click(continuar())

    const edital = await screen.findByRole("region", { name: "Edital de Licitação" })
    expect(within(edital).getByText("Fora da modalidade vigente")).toBeInTheDocument()
    expect(versoesNaTela("Edital")).toEqual([
      "Edital, versão 1 de 2: edital-pregao.pdf",
      "Edital, versão 2 de 2: edital-retificado.pdf",
    ])
  })

  it("aceita vários DFDs de uma vez, recusa o que não serve, e o repetido não entra", async () => {
    await irAosDocumentos()
    escolher("Arquivos do DFD", pdf("dfd-1.pdf"), new File(["PK"], "dfd-2.docx"), new File(["texto"], "dfd.txt"))
    escolher("Arquivos do DFD", pdf("dfd-1.pdf"), pdf("dfd-grande.pdf", 10 * MB + 1))

    const dfds = within(screen.getByRole("region", { name: "DFD" }))
    expect(dfds.getByRole("listitem", { name: "DFD: dfd.txt" })).toHaveTextContent("O DFD precisa ser PDF, DOCX ou DOC.")
    expect(dfds.getByRole("listitem", { name: "DFD: dfd-grande.pdf" })).toHaveTextContent(
      "O DFD precisa ter no máximo 10 MB.",
    )
    expect(screen.getByText('"dfd-1.pdf" já está anexado e não entrou de novo.')).toBeInTheDocument()
    expect(continuar()).toBeDisabled()

    await userEvent.click(screen.getByRole("button", { name: "Remover dfd.txt" }))
    await userEvent.click(screen.getByRole("button", { name: "Remover dfd-grande.pdf" }))
    expect(dfds.getAllByRole("listitem").map((item) => item.getAttribute("aria-label"))).toEqual([
      "DFD: dfd-1.pdf",
      "DFD: dfd-2.docx",
    ])
    expect(continuar()).toBeEnabled()
  })
})

describe("incorporar processo: a revisão e o envio", () => {
  it("a revisão lista o que entra e avisa, sem travar, o obrigatório sem arquivo", async () => {
    await irAosDocumentos()
    escolher("Arquivos do DFD", pdf("dfd-1.pdf"), pdf("dfd-2.pdf"))
    escolher("Arquivos do TR", pdf("tr-v1.pdf"), pdf("tr-v2.pdf"))
    escolher("Arquivos do ETP", pdf("etp.pdf"))
    escolher("Arquivos do Aviso", pdf("aviso.pdf"))
    await irARevisao()

    const lista = within(screen.getByRole("list", { name: "Documentos a incorporar" }))
    expect(lista.getByText("2 arquivos, um DFD cada")).toBeInTheDocument()
    expect(lista.getByText("Termo de Referência").parentElement).toHaveTextContent("2 versões de fora; a última é a vigente")
    expect(lista.getByText("Estudo Técnico Preliminar").parentElement).toHaveTextContent("1 versão de fora")
    expect(lista.getByText("Edital de Licitação").parentElement).toHaveTextContent("Elaborar na plataforma")
    expect(lista.getByText("Aviso de Contratação Direta").parentElement).toHaveTextContent("Fora da modalidade vigente")
    expect(screen.getByText("Sem arquivo, fica para elaborar na plataforma: Edital.")).toBeInTheDocument()
    expect(incorporarBotao()).toBeEnabled()
  })

  it("cria o processo e sobe os DFDs e depois cada versão, na ordem, e confere só os da modalidade vigente", async () => {
    const { envios } = servidorDaIncorporacao()
    // Depois do servidor da incorporação: este é o que responde à criação.
    const criacao: { dados: Record<string, unknown> | null; vezes: number; comArquivo: boolean } = {
      dados: null,
      vezes: 0,
      comArquivo: false,
    }
    servidor.use(
      http.post(`${urlDaApi}/procurement-processes`, async ({ request }) => {
        const corpo = await request.formData()
        criacao.vezes += 1
        criacao.comArquivo = corpo.get("file") !== null
        criacao.dados = JSON.parse(await (corpo.get("dados") as Blob).text()) as Record<string, unknown>
        return HttpResponse.json(incorporado)
      }),
    )
    await irAosDocumentos()
    escolher("Arquivos do DFD", pdf("dfd-secretaria.pdf"), pdf("dfd-retificado.pdf"))
    escolher("Arquivos do TR", pdf("tr-v1.pdf"), pdf("tr-v2.pdf"))
    const v1 = linha("TR", "tr-v1.pdf")
    fireEvent.change(within(v1).getByLabelText("Quem Elaborou"), { target: { value: "  Maria da Silva " } })
    fireEvent.change(within(v1).getByLabelText("Data do Documento"), { target: { value: "2025-10-20" } })
    fireEvent.change(within(v1).getByLabelText("Nº da Peça"), { target: { value: " 000016 " } })
    escolher("Arquivos do ETP", pdf("etp.pdf"))
    escolher("Arquivos do Aviso", pdf("aviso.pdf"))
    await irARevisao()
    await userEvent.click(incorporarBotao())

    await waitFor(() =>
      expect(push).toHaveBeenCalledWith(`/processos/conferir-divisao?id=${PROCESSO_ID}&tipo=etp&fila=tr`),
    )
    expect(criacao.vezes).toBe(1)
    // Ao incorporar, o DFD não vai na criação: sobe depois, como os outros arquivos.
    expect(criacao.comArquivo).toBe(false)
    expect(criacao.dados).toMatchObject({
      origin: "IMPORTED",
      externalOpenedOn: "2025-10-07",
      externalProtocolNumber: "004521/2025",
      modality: "ELECTRONIC_AUCTION",
      departmentId: DEPARTAMENTO_ID,
    })
    // O de outra modalidade entra no processo, como os da vigente.
    expect(criacao.dados?.documents).toEqual(expect.arrayContaining(["ETP", "TR", "EDITAL", "AVISO"]))
    expect(envios).toEqual([
      {
        tipo: "DFD",
        arquivo: "dfd-secretaria.pdf",
        dados: expect.objectContaining({ departmentId: DEPARTAMENTO_ID, fileName: "dfd-secretaria.pdf" }),
      },
      {
        tipo: "DFD",
        arquivo: "dfd-retificado.pdf",
        dados: expect.objectContaining({ departmentId: DEPARTAMENTO_ID, fileName: "dfd-retificado.pdf" }),
      },
      { tipo: "ETP", arquivo: "etp.pdf", dados: null },
      {
        tipo: "TR",
        arquivo: "tr-v1.pdf",
        dados: { externalAuthor: "Maria da Silva", externalDatedOn: "2025-10-20", pieceNumber: "000016" },
      },
      { tipo: "TR", arquivo: "tr-v2.pdf", dados: null },
      { tipo: "AVISO", arquivo: "aviso.pdf", dados: null },
    ])
    expect(toast).toHaveBeenCalledWith(
      "Processo incorporado com 6 arquivos. Confira a divisão em seções da versão vigente de cada documento.",
    )
    expect(lerPendencias(PROCESSO_ID)).toEqual({})
  })

  it("com um arquivo só de outra modalidade, a mensagem fala no singular e vai ao processo", async () => {
    const { envios } = servidorDaIncorporacao()
    await irAosDocumentos()
    escolher("Arquivos do Aviso", pdf("aviso.pdf"))
    await irARevisao()
    await userEvent.click(incorporarBotao())

    await waitFor(() => expect(push).toHaveBeenCalledWith(`/processos/detalhe?id=${PROCESSO_ID}`))
    expect(envios.map((envio) => envio.arquivo)).toEqual(["aviso.pdf"])
    expect(toast).toHaveBeenCalledWith("Processo incorporado com 1 arquivo.")
  })

  it("sem arquivo nenhum, incorpora sem enviar e vai ao processo", async () => {
    const { envios, estado } = servidorDaIncorporacao()
    await irAosDocumentos()
    await irARevisao()
    await userEvent.click(incorporarBotao())

    await waitFor(() => expect(push).toHaveBeenCalledWith(`/processos/detalhe?id=${PROCESSO_ID}`))
    expect(estado.criacoes).toBe(1)
    expect(envios).toEqual([])
    expect(toast).not.toHaveBeenCalled()
  })

  it("enquanto o servidor responde, o botão diz que está incorporando, e a recusa volta ao botão", async () => {
    let liberar: () => void = () => {}
    const resposta = new Promise<void>((resolver) => {
      liberar = resolver
    })
    servidor.use(
      http.post(`${urlDaApi}/procurement-processes`, async () => {
        await resposta
        return HttpResponse.json({ detail: "Recusado." }, { status: 400 })
      }),
    )
    await irAosDocumentos()
    await irARevisao()
    await userEvent.click(incorporarBotao())

    expect(await screen.findByRole("button", { name: "Incorporando processo..." })).toBeDisabled()
    liberar()
    await waitFor(() => expect(incorporarBotao()).toBeEnabled())
    expect(push).not.toHaveBeenCalled()
  })

  it("se um arquivo é recusado, o tipo para nele, os outros sobem, e a tela fica com o que faltou", async () => {
    const { envios, estado } = servidorDaIncorporacao({ recusar: { "tr-v2.pdf": "O documento contém macro." } })
    await irAosDocumentos()
    escolher("Arquivos do TR", pdf("tr-v1.pdf"), pdf("tr-v2.pdf"), pdf("tr-v3.pdf"))
    escolher("Arquivos do Edital", pdf("edital.pdf"))
    await irARevisao()
    await userEvent.click(incorporarBotao())

    const painel = within(await screen.findByRole("region", { name: "Arquivos que não subiram" }))
    expect(painel.getByText(/O processo foi criado, mas alguns arquivos não subiram/)).toBeInTheDocument()
    expect(painel.getByText("Termo de Referência:").parentElement).toHaveTextContent(
      "Termo de Referência: tr-v2.pdf, tr-v3.pdf",
    )
    expect(painel.getByText("Motivo: O documento contém macro.")).toBeInTheDocument()
    expect(envios.map((envio) => envio.arquivo)).toEqual(["tr-v1.pdf", "tr-v2.pdf", "edital.pdf"])
    expect(push).not.toHaveBeenCalled()
    // O que faltou fica na aba, para o cartão do documento mostrar.
    expect(lerPendencias(PROCESSO_ID)).toEqual({
      TR: { nomes: ["tr-v2.pdf", "tr-v3.pdf"], motivo: "O documento contém macro." },
    })
    // As ações dos passos saem: o processo já existe.
    expect(screen.queryByRole("button", { name: "Voltar" })).not.toBeInTheDocument()

    // Tentar de novo retoma do arquivo recusado, sem criar o processo outra vez.
    delete estado.recusar["tr-v2.pdf"]
    await userEvent.click(painel.getByRole("button", { name: "Tentar de Novo" }))
    await waitFor(() =>
      expect(push).toHaveBeenCalledWith(`/processos/conferir-divisao?id=${PROCESSO_ID}&tipo=tr&fila=edital`),
    )
    expect(estado.criacoes).toBe(1)
    expect(envios.map((envio) => envio.arquivo)).toEqual([
      "tr-v1.pdf",
      "tr-v2.pdf",
      "edital.pdf",
      "tr-v2.pdf",
      "tr-v3.pdf",
    ])
    expect(lerPendencias(PROCESSO_ID)).toEqual({})
  })

  it("com o que faltou, a pessoa pode ir ao processo e anexar pelo cartão", async () => {
    servidorDaIncorporacao({ recusar: { "etp.pdf": "Falhou." } })
    await irAosDocumentos()
    escolher("Arquivos do ETP", pdf("etp.pdf"))
    await irARevisao()
    await userEvent.click(incorporarBotao())

    await userEvent.click(await screen.findByRole("button", { name: "Ir para o Processo" }))
    expect(push).toHaveBeenCalledWith(`/processos/detalhe?id=${PROCESSO_ID}`)
    expect(lerPendencias(PROCESSO_ID)).toEqual({ ETP: { nomes: ["etp.pdf"], motivo: "Falhou." } })
  })

  it("ao retomar os DFDs, o que já está no processo não é gravado de novo", async () => {
    const { envios, estado } = servidorDaIncorporacao({
      recusar: { "dfd-2.pdf": "Sem rede." },
      // A resposta do dfd-2 se perdeu depois de gravar: na retomada, ele já está lá.
      dfdsNoProcesso: [{ fileName: "dfd-2.pdf", byteSize: 8 }],
    })
    await irAosDocumentos()
    escolher("Arquivos do DFD", pdf("dfd-1.pdf"), pdf("dfd-2.pdf"), pdf("dfd-3.pdf"))
    await irARevisao()
    await userEvent.click(incorporarBotao())

    const painel = within(await screen.findByRole("region", { name: "Arquivos que não subiram" }))
    expect(painel.getByText("DFD:").parentElement).toHaveTextContent("DFD: dfd-2.pdf, dfd-3.pdf")
    expect(estado.listasDeDfd).toBe(0)

    await userEvent.click(painel.getByRole("button", { name: "Tentar de Novo" }))
    await waitFor(() => expect(push).toHaveBeenCalledWith(`/processos/detalhe?id=${PROCESSO_ID}`))
    expect(estado.listasDeDfd).toBe(1)
    expect(envios.map((envio) => envio.arquivo)).toEqual(["dfd-1.pdf", "dfd-2.pdf", "dfd-3.pdf"])
    expect(toast).toHaveBeenCalledWith("Processo incorporado com 3 arquivos.")
  })
})

describe("incorporar processo: as outras peças dos autos (ADR-141 do back-end)", () => {
  function peca(arquivo: string) {
    const achada = screen.getAllByRole("listitem").find((item) => item.getAttribute("aria-label") === `Peça: ${arquivo}`)
    if (!achada) throw new Error(`sem a peça ${arquivo}`)
    return achada
  }

  it("cada arquivo é uma peça com o nome do arquivo e a espécie do nome; sobem por último, com os dados", async () => {
    const { envios } = servidorDaIncorporacao()
    await irAosDocumentos()
    escolher("Arquivos das outras peças", pdf("Parecer_juridico 31-2025.pdf"), pdf("ata da sessão.pdf"))

    const parecer = peca("Parecer_juridico 31-2025.pdf")
    expect(within(parecer).getByLabelText(/Nome da Peça/)).toHaveValue("Parecer juridico 31-2025")
    expect(within(parecer).getByLabelText(/Espécie/)).toHaveTextContent("Parecer")
    fireEvent.change(within(parecer).getByLabelText("Data da Peça"), { target: { value: "2025-04-02" } })
    fireEvent.change(within(parecer).getByLabelText("Nº da Peça"), { target: { value: " 000031 " } })

    const ata = peca("ata da sessão.pdf")
    expect(within(ata).getByLabelText(/Espécie/)).toHaveTextContent("Outra peça")
    await userEvent.click(within(ata).getByLabelText(/Espécie/))
    await userEvent.click(await screen.findByRole("option", { name: "Certidão" }))
    expect(within(ata).getByLabelText(/Espécie/)).toHaveTextContent("Certidão")

    escolher("Arquivos do ETP", pdf("etp.pdf"))
    await irARevisao()
    const revisao = within(screen.getByRole("list", { name: "Documentos a incorporar" }))
    expect(revisao.getByText("Outras Peças dos Autos").parentElement).toHaveTextContent("2 peças")
    await userEvent.click(incorporarBotao())

    await waitFor(() => expect(push).toHaveBeenCalledWith(`/processos/conferir-divisao?id=${PROCESSO_ID}&tipo=etp&fila=`))
    expect(envios).toEqual([
      { tipo: "ETP", arquivo: "etp.pdf", dados: null },
      {
        tipo: "OUTRA",
        arquivo: "Parecer_juridico 31-2025.pdf",
        dados: { kind: "OPINION", name: "Parecer juridico 31-2025", datedOn: "2025-04-02", pieceNumber: "000031" },
      },
      {
        tipo: "OUTRA",
        arquivo: "ata da sessão.pdf",
        dados: { kind: "CERTIFICATE", name: "ata da sessão", datedOn: null, pieceNumber: null },
      },
    ])
    expect(toast).toHaveBeenCalledWith(
      "Processo incorporado com 3 arquivos. Confira a divisão em seções da versão vigente de cada documento.",
    )
  })

  it("sem nome, com arquivo que não serve ou com data futura não segue; o repetido não entra; tirar libera", async () => {
    await irAosDocumentos()
    escolher("Arquivos das outras peças", pdf("despacho.pdf"))
    expect(continuar()).toBeEnabled()

    fireEvent.change(within(peca("despacho.pdf")).getByLabelText(/Nome da Peça/), { target: { value: "  " } })
    expect(screen.getByText("Informe o nome da peça.")).toBeInTheDocument()
    expect(continuar()).toBeDisabled()
    fireEvent.change(within(peca("despacho.pdf")).getByLabelText(/Nome da Peça/), { target: { value: "Despacho" } })
    expect(continuar()).toBeEnabled()

    fireEvent.change(within(peca("despacho.pdf")).getByLabelText("Data da Peça"), { target: { value: "2099-01-01" } })
    expect(continuar()).toBeDisabled()
    fireEvent.change(within(peca("despacho.pdf")).getByLabelText("Data da Peça"), { target: { value: "" } })
    expect(continuar()).toBeEnabled()

    escolher("Arquivos das outras peças", pdf("despacho.pdf"), new File(["x"], "planilha.xlsx"))
    expect(screen.getByText('"despacho.pdf" já está anexado e não entrou de novo.')).toBeInTheDocument()
    expect(screen.getByText("O documento precisa ser PDF ou DOCX.")).toBeInTheDocument()
    expect(continuar()).toBeDisabled()
    await userEvent.click(screen.getByRole("button", { name: "Remover planilha.xlsx" }))
    expect(continuar()).toBeEnabled()
  })

  it("as peças somam no espaço do órgão com as versões", async () => {
    servidor.use(
      http.get(`${urlDaApi}/organizations/:id/external-storage`, () =>
        HttpResponse.json({ limitBytes: 20 * MB, usedBytes: 0, remainingBytes: 20 * MB, defined: true }),
      ),
    )
    await irAosDocumentos()
    await screen.findByText(/20 MB livres de 20 MB/)
    escolher("Arquivos do TR", pdf("tr.pdf", 12 * MB))
    escolher("Arquivos das outras peças", pdf("parecer.pdf", 9 * MB))
    expect(screen.getByText(/Os documentos de fora somam 21 MB/)).toBeInTheDocument()
    expect(continuar()).toBeDisabled()
  })

  it("a peça recusada fica na lista do que faltou, com as seguintes; tentar de novo sobe só elas", async () => {
    const { envios, estado } = servidorDaIncorporacao({ recusar: { "b.pdf": "O documento contém macro." } })
    await irAosDocumentos()
    escolher("Arquivos das outras peças", pdf("a.pdf"), pdf("b.pdf"), pdf("c.pdf"))
    await irARevisao()
    await userEvent.click(incorporarBotao())

    const painel = within(await screen.findByRole("region", { name: "Arquivos que não subiram" }))
    expect(painel.getByText("Outras Peças dos Autos:").parentElement).toHaveTextContent(
      "Outras Peças dos Autos: b.pdf, c.pdf",
    )
    expect(lerPendencias(PROCESSO_ID)).toEqual({
      Outras: { nomes: ["b.pdf", "c.pdf"], motivo: "O documento contém macro." },
    })

    delete estado.recusar["b.pdf"]
    await userEvent.click(painel.getByRole("button", { name: "Tentar de Novo" }))
    await waitFor(() => expect(push).toHaveBeenCalledWith(`/processos/detalhe?id=${PROCESSO_ID}`))
    expect(estado.criacoes).toBe(1)
    expect(envios.map((envio) => envio.arquivo)).toEqual(["a.pdf", "b.pdf", "b.pdf", "c.pdf"])
    expect(lerPendencias(PROCESSO_ID)).toEqual({})
  })
})

describe("processo novo: nada muda", () => {
  async function preencherIdentificacaoDoNovo() {
    await userEvent.click(await screen.findByRole("button", { name: "Já Sei o Caminho" }))
    await userEvent.click(screen.getByRole("button", { name: /Pregão Eletrônico/ }))
    await userEvent.click(continuar())
    await userEvent.click(screen.getByRole("button", { name: /Secretaria requisitante/ }))
    await userEvent.click(await screen.findByRole("option", { name: "Secretaria de Meio Ambiente" }))
    await userEvent.type(screen.getByPlaceholderText(/Modernização dos laboratórios/), "Aquisição de mobiliário escolar")
    await userEvent.type(screen.getByPlaceholderText(/Aquisição de 150 microcomputadores/), "Carteiras e mesas")
  }

  it("não pede a data, mantém o número opcional e não vai como incorporado", async () => {
    const capturado = capturarCriacao()
    renderizar(<NovoProcesso />)
    expect(await screen.findByRole("heading", { name: "O Que o Órgão Precisa?" })).toBeInTheDocument()
    expect(screen.queryByText(/já foi aberto no órgão, fora da plataforma/)).not.toBeInTheDocument()
    await preencherIdentificacaoDoNovo()

    expect(screen.getByRole("heading", { name: "Identificação do Processo" })).toBeInTheDocument()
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

  it("o assistente tem três passos, sem os documentos de fora", async () => {
    renderizar(<NovoProcesso />)
    expect(await screen.findByText("Identificação")).toBeInTheDocument()
    expect(screen.queryByText("Documentos do Processo")).not.toBeInTheDocument()
    expect(screen.queryByText("Documentos de fora")).not.toBeInTheDocument()
  })

  it("o DFD continua um arquivo só, nos dados", async () => {
    renderizar(<NovoProcesso />)
    await preencherIdentificacaoDoNovo()
    expect(screen.getByText("Documento de Formalização de Demanda (DFD)")).toBeInTheDocument()
    expect(screen.queryByLabelText("Arquivos do processo")).not.toBeInTheDocument()
  })
})

/** O espaço do órgão (ADR-106 do back-end): todas as versões somam, antes de criar o processo. */
describe("incorporar processo: o espaço do órgão", () => {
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
    await irAosDocumentos()

    expect(await screen.findByText("Espaço do órgão para documentos de fora: 60 MB livres de 100 MB.")).toBeInTheDocument()
    expect(new Set(lidas)).toEqual(new Set([ORGANIZACAO]))
  })

  it("as versões somadas que não cabem não deixam seguir; tirar uma libera; o DFD não conta", async () => {
    comEspaco(20 * MB, 0)
    await irAosDocumentos()
    await screen.findByText(/20 MB livres de 20 MB/)

    escolher("Arquivos do TR", pdf("tr-v1.pdf", 12 * MB))
    escolher("Arquivos do DFD", pdf("dfd.pdf", 9 * MB))
    expect(continuar()).toBeEnabled()
    escolher("Arquivos do TR", pdf("tr-v2.pdf", 9 * MB))
    expect(
      screen.getByText(
        "Os documentos de fora somam 21 MB, e restam 20 MB de 20 MB no espaço do órgão. Fale com o administrador da plataforma para ampliar o limite.",
      ),
    ).toBeInTheDocument()
    expect(continuar()).toBeDisabled()

    await userEvent.click(screen.getByRole("button", { name: "Remover tr-v2.pdf" }))
    expect(screen.queryByText(/somam/)).not.toBeInTheDocument()
    expect(continuar()).toBeEnabled()
  })

  it("um arquivo só que não cabe é barrado; o já recusado por tamanho não soma", async () => {
    comEspaco(20 * MB, 15 * MB)
    await irAosDocumentos()
    await screen.findByText(/5 MB livres de 20 MB/)

    escolher("Arquivos do Edital", pdf("edital.pdf", 21 * MB))
    expect(screen.getByText("O documento precisa ter no máximo 20 MB.")).toBeInTheDocument()
    expect(screen.queryByText(/não cabe/)).not.toBeInTheDocument()

    escolher("Arquivos do ETP", pdf("etp.pdf", 6 * MB))
    expect(
      screen.getByText(
        "O arquivo não cabe no espaço dos documentos feitos fora do órgão: restam 5 MB de 20 MB. Fale com o administrador da plataforma para ampliar o limite.",
      ),
    ).toBeInTheDocument()
    expect(continuar()).toBeDisabled()
  })

  it("com o envio desligado, só incorpora sem arquivo de fora", async () => {
    comEspaco(0, 0)
    await irAosDocumentos()
    expect(await screen.findByText("Envio de documentos de fora desligado para o órgão.")).toBeInTheDocument()
    expect(continuar()).toBeEnabled()

    escolher("Arquivos do ETP", pdf("etp.pdf", 1))
    expect(screen.getByText(/está desligado para o órgão/)).toBeInTheDocument()
    expect(continuar()).toBeDisabled()
  })

  it("sem a leitura do espaço, não mostra nem barra: o servidor decide", async () => {
    servidor.use(
      http.get(`${urlDaApi}/organizations/:id/external-storage`, () =>
        HttpResponse.json({ detail: "Falhou." }, { status: 500 }),
      ),
    )
    await irAosDocumentos()

    escolher("Arquivos do ETP", pdf("etp.pdf", 20 * MB))
    escolher("Arquivos do TR", pdf("tr.pdf", 20 * MB))
    expect(screen.queryByText(/Espaço do órgão/)).not.toBeInTheDocument()
    expect(continuar()).toBeEnabled()
  })

  it("o processo novo não lê o espaço: não tem documento de fora", async () => {
    const lidas = comEspaco(100 * MB, 0)
    renderizar(<NovoProcesso />)
    expect(await screen.findByText("Identificação")).toBeInTheDocument()
    await userEvent.click(await screen.findByRole("button", { name: "Já Sei o Caminho" }))
    await userEvent.click(screen.getByRole("button", { name: /Pregão Eletrônico/ }))
    await userEvent.click(continuar())
    expect(lidas).toEqual([])
  })
})
