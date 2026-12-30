import { HttpResponse, http } from "msw"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { ApontamentosDaManifestacao } from "@/components/manifestacoes/apontamentos-da-manifestacao"
import { urlDaApi } from "@/lib/teste/handlers"
import { renderizar, screen, userEvent, waitFor, within } from "@/lib/teste/renderizar"
import { servidor } from "@/lib/teste/servidor-msw"
import type { Manifestacao } from "@/lib/types"

/**
 * A leitura do PDF sem texto pela IA (ADR-127 do back-end): a prévia diz quais
 * páginas vão e pede a ciência, a IA devolve a transcrição de cada página e as
 * propostas, e nada é gravado até o servidor conferir com o arquivo ao lado e
 * confirmar.
 */
const avisos = vi.hoisted(() => vi.fn())
vi.mock("@/components/shared/providers", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/shared/providers")>()),
  useToast: () => avisos,
}))

const criou = vi.fn(() => "blob:arquivo")
const revogou = vi.fn()

beforeEach(() => {
  avisos.mockClear()
  criou.mockClear()
  revogou.mockClear()
  Object.assign(URL, { createObjectURL: criou, revokeObjectURL: revogou })
})

const PROCESSO = "3f2b1a00-1111-4222-8333-444455556666"
const MANIFESTACAO = "7a1c2b00-2222-4333-8444-555566667777"
const BASE = `${urlDaApi}/procurement-processes/${PROCESSO}`
const IMAGEM = `${BASE}/manifestations/${MANIFESTACAO}/image-reading`
const ARQUIVO = `${BASE}/manifestations/${MANIFESTACAO}/files/1/file`

const manifestacao: Manifestacao = {
  id: MANIFESTACAO,
  tipo: "ORDER",
  tipoRotulo: "Despacho",
  emissor: "Secretaria de Obras",
  rotulo: "Despacho · Secretaria de Obras",
  versao: 4,
  arquivoVigente: {
    revisao: 1,
    vigente: true,
    nomeDoArquivo: "despacho.pdf",
    formato: "PDF",
    tamanho: 2048,
    sha256: "a".repeat(64),
    temTexto: false,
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
  interna: false,
  herdada: false,
}

const PREVIA = {
  revision: 1,
  fileName: "despacho.pdf",
  byteSize: 2048,
  pageCount: 5,
  pageFrom: 1,
  pageTo: 5,
  calls: 1,
  sentBytes: 2048,
  rangeRequired: false,
  linkedAlready: false,
  maxPages: 15,
  maxPagesPerCall: 5,
  maxFindings: 15,
}

/** A íntegra longa: o servidor mostra as primeiras páginas como exemplo e exige o intervalo. */
const PREVIA_LONGA = {
  ...PREVIA,
  fileName: "integra.pdf",
  byteSize: 3 * 1024 * 1024,
  pageCount: 30,
  pageTo: 15,
  calls: 3,
  sentBytes: 1024 * 1024,
  rangeRequired: true,
}

const DESPACHO = "DESPACHO Nº 88/2026\nRecomenda-se juntar a certidão negativa de débitos trabalhistas."
const MATRIZ = "Condiciona-se a publicação à inclusão da matriz de riscos."
const HOMOLOGACAO = "DESPACHO DE HOMOLOGAÇÃO\nDetermino a republicação do aviso depois da correção."

const PROPOSTAS = [
  {
    index: 0,
    summary: "Juntar a CNDT",
    excerpt: "juntar a certidão negativa de débitos trabalhistas",
    page: 3,
    targetDocument: "TR",
    conditionsProgress: false,
    conditionedByHomologation: false, sectionSuggested: false, refersTo: [],
    inHomologation: false,
  },
  {
    index: 1,
    summary: "Incluir a matriz de riscos",
    excerpt: "inclusão da matriz de riscos",
    page: 4,
    conditionsProgress: true,
    conditionedByHomologation: true, sectionSuggested: false, refersTo: [],
    inHomologation: false,
  },
  {
    index: 2,
    summary: "Republicar o aviso",
    excerpt: "Determino a republicação do aviso",
    page: 5,
    conditionsProgress: false,
    conditionedByHomologation: false, sectionSuggested: false, refersTo: [],
    inHomologation: true,
  },
]

const LEITURA = {
  revision: 1,
  pageFrom: 3,
  pageTo: 5,
  pages: [
    { page: 3, text: DESPACHO },
    { page: 4, text: MATRIZ },
    { page: 5, text: HOMOLOGACAO },
  ],
  proposals: PROPOSTAS,
  homologation: { page: 5, opening: "DESPACHO DE HOMOLOGAÇÃO" },
  linkedAlready: false,
  calls: 1,
  sentBytes: 1536,
  moreFindings: false,
  interrupted: false,
  uncovered: [],
  processCheck: { cited: ["4321/2026"], expected: "4321/2026", matches: true, mismatch: false },
}

/** O apontamento como o servidor devolve depois de gravar. */
function apontamentoApi(position: number) {
  return {
    id: `ap-${position}`,
    manifestationId: MANIFESTACAO,
    position,
    summary: "s",
    excerpt: "e",
    sourceRevision: 1,
    conditionsProgress: false,
    origin: "AI",
    status: "OPEN",
    statusLabel: "Aberto",
    version: 0,
    recordedBy: "Ana Souza",
    recordedAt: "2026-12-16T13:30:00Z",
  }
}

const homologacaoApi = {
  id: "homologacao-1",
  kind: "AUTHORITY_DECISION",
  kindLabel: "Homologação ou decisão da autoridade",
  issuer: "Gabinete do Prefeito",
  label: "Homologação ou decisão da autoridade · Gabinete do Prefeito",
  version: 0,
  currentFile: {
    revision: 1,
    current: true,
    fileName: "despacho.pdf",
    mediaType: "application/pdf",
    byteSize: 2048,
    sha256: "a".repeat(64),
    textAvailable: false,
    transcribed: true,
    transcribedByAi: true,
    attachedBy: "Ana Souza",
    attachedAt: "2026-12-15T13:00:00Z",
  },
  openFindings: 1,
  openConditioningFindings: 0,
  totalFindings: 1,
  createdBy: "Ana Souza",
  createdAt: "2026-12-16T13:30:00Z",
  excluded: false,
  sourceManifestationId: MANIFESTACAO,
  sourceRevision: 1,
}

function semTexto(precisaTranscricao = true) {
  servidor.use(
    http.get(`${BASE}/manifestations/${MANIFESTACAO}/text`, () =>
      HttpResponse.json({
        revision: 1,
        source: precisaTranscricao ? "NONE" : "TRANSCRIBED",
        text: precisaTranscricao ? "" : DESPACHO,
        needsTranscription: precisaTranscricao,
      }),
    ),
  )
}

function comIa() {
  servidor.use(http.get(`${urlDaApi}/ai/status`, () => HttpResponse.json({ available: true })))
}

function comArquivo() {
  servidor.use(
    http.get(ARQUIVO, () => new HttpResponse(new Uint8Array([37, 80, 68, 70]), { headers: { "Content-Type": "application/pdf" } })),
  )
}

/** Responde em ordem; o último se repete. Guarda cada corpo recebido. */
function responder(caminho: string, respostas: Array<() => Response>) {
  const corpos: unknown[] = []
  servidor.use(
    http.post(caminho, async ({ request }) => {
      corpos.push(await request.json())
      const resposta = respostas[Math.min(corpos.length - 1, respostas.length - 1)]
      return resposta!()
    }),
  )
  return corpos
}

const json = (corpo: object, status = 200) => () => HttpResponse.json(corpo, { status })

function montar(extra: { manifestacao?: Manifestacao; somenteLeitura?: boolean } = {}) {
  renderizar(
    <ApontamentosDaManifestacao
      processoId={PROCESSO}
      manifestacao={extra.manifestacao ?? manifestacao}
      apontamentos={[]}
      documentos={["ETP", "TR"]}
      somenteLeitura={extra.somenteLeitura ?? false}
    />,
  )
}

const botaoLer = () => screen.findByRole("button", { name: "Ler a Imagem com IA" })

async function abrirPrevia() {
  const botao = await botaoLer()
  await waitFor(() => expect(botao).toBeEnabled())
  await userEvent.click(botao)
  await screen.findByRole("button", { name: "Enviar à IA" })
}

async function enviarComCiencia() {
  await userEvent.click(screen.getByRole("checkbox", { name: /Estou ciente/ }))
  await userEvent.click(screen.getByRole("button", { name: "Enviar à IA" }))
}

describe("o botão", () => {
  it("sem IA na instalação, fica desligado e diz para colar a transcrição", async () => {
    semTexto()
    montar()
    const botao = await botaoLer()
    expect(botao).toBeDisabled()
    await waitFor(() =>
      expect(botao).toHaveAccessibleDescription("Nenhum modelo de IA configurado nesta instalação. Cole a transcrição."),
    )
    // O aviso de antes continua: colar a transcrição segue valendo.
    expect(screen.getByText(/Cole a transcrição antes de registrar/)).toBeInTheDocument()
  })

  it("enquanto verifica, diz que verifica; sem teto da entidade, diz que não está liberada", async () => {
    semTexto()
    let liberar: () => void = () => undefined
    const espera = new Promise<void>((resolve) => {
      liberar = resolve
    })
    servidor.use(
      http.get(`${urlDaApi}/ai/status`, async () => {
        await espera
        return HttpResponse.json({ available: true })
      }),
      http.get(`${urlDaApi}/organizations/:id/ai-budget`, () =>
        HttpResponse.json({ spentAmount: 0, defined: false, available: false }),
      ),
    )
    montar()
    expect(await screen.findByText("Verificando a IA...")).toBeInTheDocument()
    liberar()
    expect(await screen.findByText(/A IA não está liberada para esta entidade/)).toBeInTheDocument()
  })

  it("com IA, diz que nada é gravado até conferir", async () => {
    semTexto()
    comIa()
    montar()
    const botao = await botaoLer()
    await waitFor(() => expect(botao).toBeEnabled())
    expect(botao).toHaveAccessibleDescription(/A IA lê as páginas digitalizadas.*Nada é gravado até você conferir\./)
  })

  it("não aparece com texto no arquivo, no DOCX, na ligada, na interna nem só para leitura", async () => {
    comIa()
    semTexto(false)
    montar()
    await screen.findByRole("button", { name: "Novo Apontamento" })
    expect(screen.queryByRole("button", { name: "Ler a Imagem com IA" })).not.toBeInTheDocument()
  })

  it.each([
    ["DOCX", { ...manifestacao, arquivoVigente: { ...manifestacao.arquivoVigente, formato: "DOCX" as const } }],
    ["ligada", { ...manifestacao, origem: { manifestacaoId: "outra", revisao: 1 } }],
    ["interna", { ...manifestacao, interna: true }],
  ])("na %s, fica só o aviso da transcrição", async (_, outra) => {
    comIa()
    semTexto()
    montar({ manifestacao: outra })
    await screen.findByText(/Cole a transcrição antes de registrar/)
    expect(screen.queryByRole("button", { name: "Ler a Imagem com IA" })).not.toBeInTheDocument()
  })

  it("só para leitura, não aparece", async () => {
    comIa()
    semTexto()
    montar({ somenteLeitura: true })
    await screen.findByText(/Nenhum apontamento/)
    expect(screen.queryByRole("button", { name: "Ler a Imagem com IA" })).not.toBeInTheDocument()
  })
})

describe("a prévia", () => {
  it("diz as páginas, o tamanho e as chamadas, avisa dos dados pessoais e só envia com a ciência", async () => {
    semTexto()
    comIa()
    const previas = responder(`${IMAGEM}/preview`, [json(PREVIA)])
    const leituras = responder(IMAGEM, [json({ ...LEITURA, proposals: [], homologation: undefined })])
    comArquivo()
    montar()

    await abrirPrevia()
    expect(previas).toEqual([{ pageFrom: null, pageTo: null }])
    expect(screen.getByText(/O arquivo tem 5 páginas, 2,0 KB\. Cada leitura vai até 15 páginas, em chamadas de até 5/)).toBeInTheDocument()
    expect(
      screen.getByText("Vão as páginas 1 a 5 do arquivo, 2,0 KB, em 1 chamada. A IA transcreve cada página e propõe até 15 apontamentos."),
    ).toBeInTheDocument()
    expect(screen.getByText(/As páginas vão como estão, sem mascaramento/)).toBeInTheDocument()
    expect(screen.queryByText(/A homologação deste arquivo já foi registrada/)).not.toBeInTheDocument()

    const enviar = screen.getByRole("button", { name: "Enviar à IA" })
    expect(enviar).toBeDisabled()
    expect(enviar).toHaveAccessibleDescription("Marque a ciência do envio.")
    await enviarComCiencia()
    expect(await screen.findByText("A IA não achou apontamento nas páginas lidas. Grave a transcrição para seguir pelo texto.")).toBeInTheDocument()
    expect(leituras).toEqual([{ revision: 1, pageFrom: null, pageTo: null, acknowledged: true }])
  })

  it("a íntegra longa exige o intervalo; o intervalo pede outra prévia e vai no envio", async () => {
    semTexto()
    comIa()
    const previas = responder(`${IMAGEM}/preview`, [
      json(PREVIA_LONGA),
      json({ ...PREVIA_LONGA, pageFrom: 21, pageTo: 25, calls: 1, sentBytes: 300 * 1024 }),
      json({ ...PREVIA_LONGA, pageFrom: 3, pageTo: 3, calls: 1, sentBytes: 500 }),
    ])
    const leituras = responder(IMAGEM, [json({ ...LEITURA, proposals: [], homologation: undefined })])
    comArquivo()
    montar()
    await abrirPrevia()

    expect(screen.getByText(/O arquivo tem 30 páginas, 3,0 MB/)).toBeInTheDocument()
    expect(screen.getByText(/O arquivo passa de 15 páginas\. Escolha o intervalo das páginas da manifestação/)).toBeInTheDocument()
    expect(screen.queryByText(/Vão as páginas/)).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole("checkbox", { name: /Estou ciente/ }))
    const enviar = screen.getByRole("button", { name: "Enviar à IA" })
    expect(enviar).toBeDisabled()
    expect(enviar).toHaveAccessibleDescription("Escolha o intervalo das páginas.")

    const atualizar = screen.getByRole("button", { name: "Atualizar Prévia" })
    expect(atualizar).toBeDisabled()
    expect(screen.getByLabelText("Até a Página")).toHaveAttribute("placeholder", "30")
    // Só dígitos entram; fora do arquivo ou mais de 15 páginas não deixam atualizar.
    await userEvent.type(screen.getByLabelText("Da Página"), "2a1")
    await userEvent.type(screen.getByLabelText("Até a Página"), "31")
    expect(screen.getByText("Informe um intervalo de páginas entre 1 e 30, da menor para a maior.")).toBeInTheDocument()
    expect(atualizar).toBeDisabled()
    expect(atualizar).toHaveAccessibleDescription("Informe um intervalo de páginas entre 1 e 30, da menor para a maior.")
    await userEvent.clear(screen.getByLabelText("Da Página"))
    await userEvent.type(screen.getByLabelText("Da Página"), "1")
    await userEvent.clear(screen.getByLabelText("Até a Página"))
    await userEvent.type(screen.getByLabelText("Até a Página"), "16")
    expect(screen.getByText("Escolha até 15 páginas por leitura.")).toBeInTheDocument()

    await userEvent.clear(screen.getByLabelText("Da Página"))
    await userEvent.type(screen.getByLabelText("Da Página"), "21")
    await userEvent.clear(screen.getByLabelText("Até a Página"))
    await userEvent.type(screen.getByLabelText("Até a Página"), "25")
    expect(atualizar).toBeEnabled()
    expect(atualizar).not.toHaveAccessibleDescription()
    await userEvent.click(atualizar)
    expect(await screen.findByText(/Vão as páginas 21 a 25 do arquivo, 300 KB, em 1 chamada/)).toBeInTheDocument()
    expect(previas[1]).toEqual({ pageFrom: 21, pageTo: 25 })
    // A prévia nova pede a ciência de novo: as páginas mudaram.
    expect(screen.getByRole("checkbox", { name: /Estou ciente/ })).not.toBeChecked()
    expect(screen.getByRole("button", { name: "Atualizar Prévia" })).toBeDisabled()

    // Uma página só vem no singular.
    await userEvent.clear(screen.getByLabelText("Da Página"))
    await userEvent.type(screen.getByLabelText("Da Página"), "3")
    await userEvent.clear(screen.getByLabelText("Até a Página"))
    await userEvent.type(screen.getByLabelText("Até a Página"), "3")
    await userEvent.click(screen.getByRole("button", { name: "Atualizar Prévia" }))
    expect(await screen.findByText(/Vai a página 3 do arquivo, 500 B, em 1 chamada/)).toBeInTheDocument()

    await enviarComCiencia()
    await screen.findByRole("region", { name: "Transcrição da IA" })
    expect(leituras).toEqual([{ revision: 1, pageFrom: 3, pageTo: 3, acknowledged: true }])
  })

  it("avisa a homologação já registrada; cancelar volta ao botão", async () => {
    semTexto()
    comIa()
    responder(`${IMAGEM}/preview`, [json({ ...PREVIA, linkedAlready: true })])
    montar()
    await abrirPrevia()
    expect(screen.getByText(/A homologação deste arquivo já foi registrada/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Cancelar" }))
    expect(await botaoLer()).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Enviar à IA" })).not.toBeInTheDocument()
  })

  it("os erros da prévia e da leitura aparecem; o limite do plano fica com o aviso próprio", async () => {
    semTexto()
    comIa()
    responder(`${IMAGEM}/preview`, [
      json({ detail: "O arquivo da manifestação tem texto. Leia o texto com a IA." }, 400),
      json(PREVIA),
      json({ detail: "Escolha até 15 páginas por leitura." }, 400),
    ])
    responder(IMAGEM, [
      json({ detail: "A IA não respondeu a tempo." }, 503),
      json({ code: "AI_BUDGET_EXHAUSTED", detail: "O limite acabou." }, 402),
    ])
    montar()
    await userEvent.click(await botaoLer())
    expect(await screen.findByText("O arquivo da manifestação tem texto. Leia o texto com a IA.")).toBeInTheDocument()

    await abrirPrevia()
    await enviarComCiencia()
    expect(await screen.findByText("A IA não respondeu a tempo.")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Enviar à IA" })).toBeEnabled()

    await userEvent.click(screen.getByRole("button", { name: "Enviar à IA" }))
    await waitFor(() => expect(screen.queryByText("A IA não respondeu a tempo.")).not.toBeInTheDocument())
    expect(screen.queryByText("O limite acabou.", { selector: ".text-danger" })).not.toBeInTheDocument()

    // A atualização que falha mantém a prévia de antes na tela.
    await userEvent.type(screen.getByLabelText("Da Página"), "2")
    await userEvent.click(screen.getByRole("button", { name: "Atualizar Prévia" }))
    expect(await screen.findByText("Escolha até 15 páginas por leitura.")).toBeInTheDocument()
    expect(screen.getByText(/Vão as páginas 1 a 5 do arquivo/)).toBeInTheDocument()
  })
})

describe("a transcrição", () => {
  async function lerAte(leitura: object = LEITURA, extra: { manifestacao?: Manifestacao } = {}) {
    semTexto()
    comIa()
    responder(`${IMAGEM}/preview`, [json(PREVIA)])
    responder(IMAGEM, [json(leitura)])
    montar(extra)
    await abrirPrevia()
    await enviarComCiencia()
    return screen.findByRole("region", { name: "Transcrição da IA" })
  }

  it("mostra cada página editável ao lado do arquivo, que abre na página escolhida", async () => {
    comArquivo()
    await lerAte()
    expect(
      screen.getByText(/Páginas 3 a 5 lidas em 1 chamada, 1,5 KB enviados\..*Nada foi gravado\./),
    ).toBeInTheDocument()
    const paginas = screen.getByRole("list", { name: "Páginas transcritas" })
    expect(within(paginas).getAllByRole("listitem")).toHaveLength(3)
    expect(screen.getByLabelText("Página 3")).toHaveValue(DESPACHO)
    expect(screen.getByLabelText("Página 5")).toHaveValue(HOMOLOGACAO)

    const quadro = await screen.findByTitle("Página 3 do arquivo")
    expect(quadro).toHaveAttribute("src", "blob:arquivo#page=3")
    expect(screen.getByText("Arquivo · página 3")).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Ver a Página 5" }))
    expect(screen.getByTitle("Página 5 do arquivo")).toHaveAttribute("src", "blob:arquivo#page=5")
    expect(screen.queryByText(/Confira se o arquivo é deste processo/)).not.toBeInTheDocument()
    expect(screen.queryByText(/A IA achou mais apontamentos/)).not.toBeInTheDocument()
  })

  it("uma página lida vem no singular; o processo que não confere e o que sobrou são avisados", async () => {
    comArquivo()
    await lerAte({
      ...LEITURA,
      pageFrom: 3,
      pageTo: 3,
      pages: [{ page: 3, text: DESPACHO }],
      proposals: [PROPOSTAS[0]],
      homologation: undefined,
      calls: 1,
      moreFindings: true,
      interrupted: false,
      uncovered: [],
      processCheck: { cited: ["7788/2025"], expected: "4321/2026", matches: false, mismatch: true },
    })
    expect(screen.getByText(/Página 3 lida em 1 chamada/)).toBeInTheDocument()
    expect(screen.getByText(/cita o processo 7788\/2025, e este é o 4321\/2026\. Confira se o arquivo é deste processo/)).toBeInTheDocument()
    expect(screen.getByText(/A IA achou mais apontamentos do que cabem numa leitura/)).toBeInTheDocument()
  })

  it("a página que a IA não leu trava a gravação até ser transcrita ou declarada em branco", async () => {
    comArquivo()
    await lerAte({
      ...LEITURA,
      homologation: undefined,
      proposals: [PROPOSTAS[0]],
      interrupted: true,
      uncovered: [{ paragraph: 2, excerpt: "Solicita-se a certidão." }],
      pages: [
        { page: 3, text: DESPACHO },
        { page: 4, text: "", unread: true },
      ],
    })
    expect(screen.getByText(/A IA falhou antes de ler todo o texto transcrito/)).toBeInTheDocument()
    const gravar = screen.getByRole("button", { name: "Gravar a Transcrição e 1 Apontamento" })
    expect(gravar).toBeDisabled()
    expect(gravar).toHaveAccessibleDescription(
      "A IA não leu a página 4. Transcreva-a ou diga que ela está em branco.",
    )
    // Escrita, ela vale; apagada de novo, volta a travar.
    await userEvent.type(screen.getByLabelText("Página 4"), "x")
    expect(gravar).toBeEnabled()
    await userEvent.clear(screen.getByLabelText("Página 4"))
    expect(gravar).toBeDisabled()
    await userEvent.click(screen.getByRole("button", { name: "A Página 4 Está em Branco" }))
    expect(gravar).toBeEnabled()

    await userEvent.click(screen.getByRole("button", { name: "Registrar Como Apontamento o parágrafo 3" }))
    expect(screen.getByText(/Sem resumo/)).toBeInTheDocument()
    expect(screen.queryByRole("region", { name: "Pedidos sem proposta" })).not.toBeInTheDocument()
  })

  it("vários processos citados vêm no plural", async () => {
    comArquivo()
    await lerAte({
      ...LEITURA,
      processCheck: { cited: ["7788/2025", "9911/2025"], expected: "4321/2026", matches: false, mismatch: true },
    })
    expect(screen.getByText(/cita os processos 7788\/2025, 9911\/2025, e este é o 4321\/2026/)).toBeInTheDocument()
  })

  it("o arquivo que não abre manda baixar no painel; enquanto abre, diz que abre", async () => {
    let liberar: () => void = () => undefined
    const espera = new Promise<void>((resolve) => {
      liberar = resolve
    })
    servidor.use(
      http.get(ARQUIVO, async () => {
        await espera
        return HttpResponse.json({ detail: "Arquivo indisponível." }, { status: 404 })
      }),
    )
    await lerAte()
    expect(screen.getByText("Abrindo o arquivo... aguarde.")).toBeInTheDocument()
    liberar()
    expect(await screen.findByText(/Não foi possível abrir o arquivo aqui\. Baixe-o no painel da manifestação/)).toBeInTheDocument()
    expect(screen.queryByTitle(/do arquivo/)).not.toBeInTheDocument()
  })

  it("confirmar grava as páginas corrigidas, os marcados e a homologação, avisa e fecha", async () => {
    comArquivo()
    await lerAte()
    const confirmacoes = responder(`${IMAGEM}/confirmation`, [
      json({ findings: [apontamentoApi(1), apontamentoApi(2), apontamentoApi(3)], homologation: homologacaoApi }, 201),
    ])
    expect(screen.getByText("Homologação no mesmo arquivo, página 5")).toBeInTheDocument()
    const gravar = screen.getByRole("button", { name: "Gravar a Transcrição e 3 Apontamentos" })
    expect(gravar).toBeDisabled()
    expect(gravar).toHaveAccessibleDescription("Homologação: Informe o órgão ou a unidade que emitiu a manifestação.")
    await userEvent.type(screen.getByLabelText(/Órgão ou Unidade Emissora/), "Gabinete do Prefeito")

    // A página corrigida vai como ficou; o trecho continua dentro dela.
    const pagina4 = screen.getByLabelText("Página 4")
    await userEvent.clear(pagina4)
    await userEvent.type(pagina4, "Condiciona-se a publicação à inclusão da matriz de riscos atualizada.")
    expect(gravar).toBeEnabled()
    await userEvent.click(gravar)

    await waitFor(() =>
      expect(avisos).toHaveBeenCalledWith("Transcrição gravada, 3 apontamentos registrados e homologação registrada."),
    )
    expect(confirmacoes).toEqual([
      {
        revision: 1,
        version: 4,
        pages: [
          { page: 3, text: DESPACHO },
          { page: 4, text: "Condiciona-se a publicação à inclusão da matriz de riscos atualizada." },
          { page: 5, text: HOMOLOGACAO },
        ],
        items: [
          {
            finding: {
              summary: "Juntar a CNDT",
              excerpt: "juntar a certidão negativa de débitos trabalhistas",
              page: 3,
              targetDocument: "TR",
              targetSectionCode: null,
              conditionsProgress: false,
            },
            inHomologation: false,
          },
          {
            finding: {
              summary: "Incluir a matriz de riscos",
              excerpt: "inclusão da matriz de riscos",
              page: 4,
              targetDocument: null,
              targetSectionCode: null,
              conditionsProgress: true,
            },
            inHomologation: false,
          },
          {
            finding: {
              summary: "Republicar o aviso",
              excerpt: "Determino a republicação do aviso",
              page: 5,
              targetDocument: null,
              targetSectionCode: null,
              conditionsProgress: false,
            },
            inHomologation: true,
          },
        ],
        homologation: {
          opening: "DESPACHO DE HOMOLOGAÇÃO",
          details: {
            kind: "AUTHORITY_DECISION",
            issuer: "Gabinete do Prefeito",
            issuerNumber: null,
            protocolNumber: null,
            issuedOn: null,
            pieceReference: null,
          },
        },
      },
    ])
    await waitFor(() => expect(screen.queryByRole("region", { name: "Transcrição da IA" })).not.toBeInTheDocument())
  })

  it("a página corrigida que perde o trecho trava com o motivo; sem homologação, o item dela fica sem lugar", async () => {
    comArquivo()
    await lerAte()
    const confirmacoes = responder(`${IMAGEM}/confirmation`, [json({ findings: [apontamentoApi(1)] }, 201)])
    await userEvent.click(screen.getByRole("checkbox", { name: /Registrar a homologação como manifestação própria/ }))
    const republicar = screen.getByRole("checkbox", { name: "Registrar a proposta 3" })
    expect(republicar).toBeDisabled()
    expect(republicar).not.toBeChecked()
    await userEvent.click(screen.getByRole("checkbox", { name: "Registrar a proposta 2" }))

    const pagina3 = screen.getByLabelText("Página 3")
    await userEvent.clear(pagina3)
    await userEvent.type(pagina3, "DESPACHO Nº 88/2026")
    const gravar = screen.getByRole("button", { name: "Gravar a Transcrição e 1 Apontamento" })
    expect(gravar).toBeDisabled()
    expect(gravar).toHaveAccessibleDescription(
      "Proposta 1: O trecho não está no texto da manifestação. Copie o trecho exatamente como está nela.",
    )
    await userEvent.click(screen.getByRole("checkbox", { name: "Registrar a proposta 1" }))
    const soTranscricao = screen.getByRole("button", { name: "Gravar a Transcrição" })
    expect(soTranscricao).toBeEnabled()
    await userEvent.click(screen.getByRole("checkbox", { name: "Registrar a proposta 1" }))
    await userEvent.clear(pagina3)
    await userEvent.type(pagina3, DESPACHO)
    await userEvent.click(screen.getByRole("button", { name: "Gravar a Transcrição e 1 Apontamento" }))

    await waitFor(() => expect(avisos).toHaveBeenCalledWith("Transcrição gravada e 1 apontamento registrado."))
    expect(confirmacoes).toEqual([
      expect.objectContaining({ homologation: null, items: [expect.objectContaining({ inHomologation: false })] }),
    ])
  })

  it("a abertura da homologação apagada da página trava com o motivo", async () => {
    comArquivo()
    await lerAte()
    await userEvent.type(screen.getByLabelText(/Órgão ou Unidade Emissora/), "Gabinete do Prefeito")
    const pagina5 = screen.getByLabelText("Página 5")
    await userEvent.clear(pagina5)
    await userEvent.type(pagina5, "Determino a republicação do aviso depois da correção.")
    const gravar = screen.getByRole("button", { name: "Gravar a Transcrição e 3 Apontamentos" })
    expect(gravar).toBeDisabled()
    expect(gravar).toHaveAccessibleDescription(
      "O começo da homologação não está no começo de uma linha da transcrição. Confira o texto da página.",
    )
  })

  it("só a transcrição: sem texto em página nenhuma trava; gravar avisa e fecha", async () => {
    comArquivo()
    await lerAte({ ...LEITURA, pages: [{ page: 3, text: DESPACHO }], pageTo: 3, proposals: [], homologation: undefined })
    const confirmacoes = responder(`${IMAGEM}/confirmation`, [json({ findings: [] }, 201)])
    const pagina = screen.getByLabelText("Página 3")
    await userEvent.clear(pagina)
    const gravar = screen.getByRole("button", { name: "Gravar a Transcrição" })
    expect(gravar).toBeDisabled()
    expect(gravar).toHaveAccessibleDescription("A transcrição precisa ter texto, com até 200.000 caracteres.")
    expect(pagina).toHaveAttribute("placeholder", "Página sem texto.")
    await userEvent.type(pagina, "Despacho conferido.")
    await userEvent.click(gravar)
    await waitFor(() => expect(avisos).toHaveBeenCalledWith("Transcrição gravada."))
    expect(confirmacoes).toEqual([
      { revision: 1, version: 4, pages: [{ page: 3, text: "Despacho conferido." }], items: [], homologation: null },
    ])
  })

  it("o erro da gravação aparece e mantém a tela; descartar volta ao botão sem gravar", async () => {
    comArquivo()
    await lerAte()
    const confirmacoes = responder(`${IMAGEM}/confirmation`, [
      json({ detail: "A manifestação mudou desde a leitura. Leia de novo." }, 412),
    ])
    await userEvent.click(screen.getByRole("checkbox", { name: /Registrar a homologação como manifestação própria/ }))
    await userEvent.click(screen.getByRole("button", { name: "Gravar a Transcrição e 2 Apontamentos" }))
    expect(await screen.findByText("A manifestação mudou desde a leitura. Leia de novo.")).toBeInTheDocument()
    expect(screen.getByRole("region", { name: "Transcrição da IA" })).toBeInTheDocument()
    expect(confirmacoes).toHaveLength(1)

    await userEvent.click(screen.getByRole("button", { name: "Descartar" }))
    expect(await botaoLer()).toBeInTheDocument()
    expect(avisos).not.toHaveBeenCalled()
  })

  it("a homologação já registrada recebe o item dela sem pedir outra", async () => {
    comArquivo()
    await lerAte({ ...LEITURA, homologation: undefined, linkedAlready: true, proposals: [PROPOSTAS[2]] })
    const confirmacoes = responder(`${IMAGEM}/confirmation`, [json({ findings: [apontamentoApi(1)] }, 201)])
    expect(screen.queryByText(/Homologação no mesmo arquivo/)).not.toBeInTheDocument()
    expect(screen.getByRole("checkbox", { name: "Registrar a proposta 3" })).toBeEnabled()
    await userEvent.click(screen.getByRole("button", { name: "Gravar a Transcrição e 1 Apontamento" }))
    await waitFor(() => expect(confirmacoes).toHaveLength(1))
    expect(confirmacoes[0]).toEqual(
      expect.objectContaining({ homologation: null, items: [expect.objectContaining({ inHomologation: true })] }),
    )
  })
})
