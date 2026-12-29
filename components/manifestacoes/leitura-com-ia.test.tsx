import { HttpResponse, http } from "msw"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { ApontamentosDaManifestacao } from "@/components/manifestacoes/apontamentos-da-manifestacao"
import { urlDaApi } from "@/lib/teste/handlers"
import { cleanup, renderizar, screen, userEvent, waitFor, within } from "@/lib/teste/renderizar"
import { servidor } from "@/lib/teste/servidor-msw"
import type { Manifestacao } from "@/lib/types"

/**
 * A leitura da manifestação pela IA (ADR-112 do back-end): a prévia mostra os
 * parágrafos mascarados e pede a ciência, a IA propõe, e nada é gravado até o
 * servidor conferir, editar, marcar e confirmar.
 */
const avisos = vi.hoisted(() => vi.fn())
vi.mock("@/components/shared/providers", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/shared/providers")>()),
  useToast: () => avisos,
}))

beforeEach(() => avisos.mockClear())

const PROCESSO = "3f2b1a00-1111-4222-8333-444455556666"
const MANIFESTACAO = "7a1c2b00-2222-4333-8444-555566667777"
const BASE = `${urlDaApi}/procurement-processes/${PROCESSO}`
const LEITURA = `${BASE}/manifestations/${MANIFESTACAO}/reading`
const TEXTO = `PARECER JURÍDICO Nº 123/2026
Recomenda-se juntar a certidão negativa de débitos trabalhistas.
Condiciona-se a publicação à inclusão da matriz de riscos.
DESPACHO DE HOMOLOGAÇÃO
Determino a republicação do aviso depois da correção.`

const manifestacao: Manifestacao = {
  id: MANIFESTACAO,
  tipo: "LEGAL_OPINION",
  tipoRotulo: "Parecer jurídico",
  emissor: "Procuradoria Municipal",
  rotulo: "Parecer jurídico nº 9/2026 · Procuradoria Municipal",
  versao: 1,
  arquivoVigente: {
    revisao: 1,
    vigente: true,
    nomeDoArquivo: "parecer.pdf",
    formato: "PDF",
    tamanho: 1000,
    sha256: "a".repeat(64),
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
  interna: false,
  herdada: false,
}

const PREVIA = {
  revision: 1,
  pageCount: 3,
  paragraphs: [
    { index: 0, page: 1, text: "PARECER JURÍDICO Nº 123/2026\nInteressada: CPF [CPF]", detections: ["CPF"] },
    { index: 1, page: 2, text: "Recomenda-se juntar a certidão negativa de débitos trabalhistas.", detections: [] },
    { index: 2, page: 3, text: "DESPACHO DE HOMOLOGAÇÃO", detections: [] },
  ],
  processCheck: { cited: ["4321/2026"], expected: "4321/2026", matches: true, mismatch: false },
  linkedAlready: false,
  maxCalls: 3,
  maxCallLength: 60000,
  maxFindings: 15,
}

const PROPOSTAS = [
  {
    index: 0,
    summary: "Juntar a CNDT",
    excerpt: "juntar a certidão negativa de débitos trabalhistas",
    page: 2,
    targetDocument: "TR",
    conditionsProgress: false,
    conditionedByHomologation: false, sectionSuggested: false, refersTo: [],
    inHomologation: false,
    alreadyRecordedItem: 1,
  },
  {
    index: 1,
    summary: "Incluir a matriz de riscos",
    excerpt: "inclusão da matriz de riscos",
    page: 2,
    conditionsProgress: true,
    conditionedByHomologation: true, sectionSuggested: false, refersTo: [],
    inHomologation: false,
  },
  {
    index: 2,
    summary: "Republicar o aviso",
    excerpt: "Determino a republicação do aviso",
    page: 3,
    conditionsProgress: false,
    conditionedByHomologation: false, sectionSuggested: false, refersTo: [],
    inHomologation: true,
  },
]

const LEITURA_COM_HOMOLOGACAO = {
  revision: 1,
  proposals: PROPOSTAS,
  homologation: { start: 150, page: 3, opening: "DESPACHO DE HOMOLOGAÇÃO" },
  linkedAlready: false,
  sentParagraphs: 2,
  calls: 1,
  moreFindings: false,
  interrupted: false,
  uncovered: [],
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
    fileName: "parecer.pdf",
    mediaType: "application/pdf",
    byteSize: 1000,
    sha256: "a".repeat(64),
    textAvailable: true,
    transcribed: false,
    transcribedByAi: false,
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

function comTexto(precisaTranscricao = false) {
  servidor.use(
    http.get(`${BASE}/manifestations/${MANIFESTACAO}/text`, () =>
      HttpResponse.json({
        revision: 1,
        source: precisaTranscricao ? "NONE" : "EXTRACTED",
        text: precisaTranscricao ? "" : TEXTO,
        needsTranscription: precisaTranscricao,
      }),
    ),
  )
}

function comIa() {
  servidor.use(http.get(`${urlDaApi}/ai/status`, () => HttpResponse.json({ available: true })))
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

function montar(extra: { manifestacao?: Manifestacao } = {}) {
  renderizar(
    <ApontamentosDaManifestacao
      processoId={PROCESSO}
      manifestacao={extra.manifestacao ?? manifestacao}
      apontamentos={[]}
      documentos={["ETP", "TR"]}
      somenteLeitura={false}
    />,
  )
}

const botaoLer = (nome = "Ler com IA") => screen.findByRole("button", { name: nome })

async function abrirPrevia(nome?: string) {
  const botao = await botaoLer(nome)
  await waitFor(() => expect(botao).toBeEnabled())
  await userEvent.click(botao)
  await screen.findByRole("list", { name: "Parágrafos" })
}

async function enviarComCiencia() {
  await userEvent.click(screen.getByRole("checkbox", { name: /Estou ciente/ }))
  await userEvent.click(screen.getByRole("button", { name: "Enviar à IA" }))
}

describe("o botão", () => {
  it("sem IA na instalação, fica desligado e diz para registrar à mão", async () => {
    comTexto()
    montar()
    const botao = await botaoLer()
    expect(botao).toBeDisabled()
    await waitFor(() => expect(botao).toHaveAccessibleDescription(/Registre os apontamentos à mão/))
  })

  it("enquanto verifica, diz que verifica; sem teto da entidade, diz que não está liberada", async () => {
    comTexto()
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

  it("não aparece na homologação ligada nem sem o texto do arquivo", async () => {
    comTexto()
    montar({ manifestacao: { ...manifestacao, origem: { manifestacaoId: "outra", revisao: 1 } } })
    await screen.findByRole("button", { name: "Novo Apontamento" })
    expect(screen.queryByRole("button", { name: "Ler com IA" })).not.toBeInTheDocument()
  })

  it("sem texto, só o aviso da transcrição", async () => {
    comTexto(true)
    montar()
    await screen.findByText(/Cole a transcrição antes de registrar/)
    expect(screen.queryByRole("button", { name: "Ler com IA" })).not.toBeInTheDocument()
  })
})

describe("a prévia", () => {
  it("mostra os parágrafos mascarados com a página, conta as chamadas e só envia com a ciência", async () => {
    comTexto()
    comIa()
    const previas = responder(`${LEITURA}/preview`, [json(PREVIA)])
    const leituras = responder(LEITURA, [json({ ...LEITURA_COM_HOMOLOGACAO, proposals: [], homologation: undefined })])
    montar()

    expect(await screen.findByText(/A IA propõe os apontamentos com o trecho de cada um/)).toBeInTheDocument()
    await abrirPrevia()
    expect(previas).toEqual([{ pageFrom: null, pageTo: null }])
    expect(screen.getByText(/O arquivo tem 3 páginas/)).toBeInTheDocument()
    expect(screen.getByText(/Página 1 · 51 caracteres/)).toBeInTheDocument()
    expect(screen.getByText("CPF mascarado")).toBeInTheDocument()
    expect(screen.getByText(/3 parágrafos vão em 1 chamada\. A IA propõe até 15 apontamentos\./)).toBeInTheDocument()
    expect(screen.queryByText(/Confira se o arquivo é deste processo/)).not.toBeInTheDocument()

    const enviar = screen.getByRole("button", { name: "Enviar à IA" })
    expect(enviar).toBeDisabled()
    expect(enviar).toHaveAccessibleDescription("Marque a ciência do envio.")

    // Tirar todos trava com o motivo; devolver dois destrava.
    for (const n of [1, 2, 3]) await userEvent.click(screen.getByRole("checkbox", { name: `Enviar o parágrafo ${n}` }))
    expect(screen.getByText("Nenhum parágrafo marcado.")).toBeInTheDocument()
    expect(enviar).toHaveAccessibleDescription("Marque ao menos um parágrafo.")
    await userEvent.click(screen.getByRole("checkbox", { name: "Enviar o parágrafo 2" }))
    await userEvent.click(screen.getByRole("checkbox", { name: "Enviar o parágrafo 3" }))
    expect(screen.getByText(/2 parágrafos vão em 1 chamada/)).toBeInTheDocument()

    await enviarComCiencia()
    expect(await screen.findByText("A IA não achou apontamento nos parágrafos enviados.")).toBeInTheDocument()
    expect(leituras).toEqual([{ revision: 1, excludedParagraphs: [0], pageFrom: null, pageTo: null, acknowledged: true }])
  })

  it("avisa o processo citado que não confere e a homologação já registrada", async () => {
    comTexto()
    comIa()
    responder(`${LEITURA}/preview`, [
      json({
        ...PREVIA,
        processCheck: { cited: ["7788/2025", "9911/2025"], expected: "4321/2026", matches: false, mismatch: true },
        linkedAlready: true,
      }),
    ])
    montar()
    await abrirPrevia()
    expect(
      screen.getByText(/cita os processos 7788\/2025, 9911\/2025, e este é o 4321\/2026\. Confira se o arquivo é deste processo/),
    ).toBeInTheDocument()
    expect(screen.getByText(/A homologação deste arquivo já foi registrada/)).toBeInTheDocument()
  })

  it("um processo citado vem no singular", async () => {
    comTexto()
    comIa()
    responder(`${LEITURA}/preview`, [
      json({ ...PREVIA, processCheck: { cited: ["7788/2025"], expected: "4321/2026", matches: false, mismatch: true } }),
    ])
    montar()
    await abrirPrevia()
    expect(screen.getByText(/cita o processo 7788\/2025, e este é o 4321\/2026/)).toBeInTheDocument()
  })

  it("o intervalo de páginas pede outra prévia e vai no envio; final antes da inicial não deixa atualizar", async () => {
    comTexto()
    comIa()
    const previas = responder(`${LEITURA}/preview`, [
      json(PREVIA),
      json({ ...PREVIA, paragraphs: [PREVIA.paragraphs[1]] }),
      json(PREVIA),
      json({ ...PREVIA, paragraphs: [] }),
    ])
    const leituras = responder(LEITURA, [json({ ...LEITURA_COM_HOMOLOGACAO, proposals: [], homologation: undefined })])
    montar()
    await abrirPrevia()

    const atualizar = screen.getByRole("button", { name: "Atualizar Prévia" })
    expect(atualizar).toBeDisabled()
    await userEvent.type(screen.getByLabelText("Da Página"), "3a")
    await userEvent.type(screen.getByLabelText("Até a Página"), "2")
    expect(screen.getByText("A página final vem depois da inicial.")).toBeInTheDocument()
    expect(atualizar).toBeDisabled()
    expect(atualizar).toHaveAccessibleDescription("A página final vem depois da inicial.")

    await userEvent.clear(screen.getByLabelText("Da Página"))
    await userEvent.type(screen.getByLabelText("Da Página"), "2")
    await userEvent.click(atualizar)
    await waitFor(() => expect(screen.getAllByRole("checkbox", { name: /Enviar o parágrafo/ })).toHaveLength(1))
    expect(previas[1]).toEqual({ pageFrom: 2, pageTo: 2 })

    await enviarComCiencia()
    await screen.findByText("A IA não achou apontamento nos parágrafos enviados.")
    expect(leituras).toEqual([{ revision: 1, excludedParagraphs: [], pageFrom: 2, pageTo: 2, acknowledged: true }])
    await userEvent.click(screen.getByRole("button", { name: "Descartar" }))

    // Intervalo sem texto: diz e não oferece envio.
    await abrirPrevia()
    await userEvent.type(screen.getByLabelText("Da Página"), "3")
    await userEvent.click(screen.getByRole("button", { name: "Atualizar Prévia" }))
    expect(await screen.findByText("Não há texto nessas páginas. Escolha outro intervalo.")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Enviar à IA" })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Cancelar" }))
    expect(await botaoLer()).toBeInTheDocument()
  })

  it("sem páginas (DOCX), sem intervalo; o que passa das chamadas é avisado", async () => {
    comTexto()
    comIa()
    const grande = "x".repeat(40)
    responder(`${LEITURA}/preview`, [
      json({
        ...PREVIA,
        pageCount: undefined,
        maxCalls: 2,
        maxCallLength: 50,
        paragraphs: [0, 1, 2, 3].map((index) => ({ index, text: grande, detections: [] })),
      }),
    ])
    montar()
    await abrirPrevia()
    expect(screen.queryByLabelText("Da Página")).not.toBeInTheDocument()
    expect(screen.queryByText(/O arquivo tem/)).not.toBeInTheDocument()
    expect(screen.getAllByText(/40 caracteres · não cabe no envio/)).toHaveLength(2)
    expect(screen.getByText(/2 parágrafos vão em 2 chamadas/)).toBeInTheDocument()
    expect(screen.getByText(/O texto passa de 2 chamadas de 50 caracteres\. 2 parágrafos não vão/)).toBeInTheDocument()
  })

  it("os erros da prévia e da leitura aparecem; o limite do plano fica com o aviso próprio", async () => {
    comTexto()
    comIa()
    responder(`${LEITURA}/preview`, [
      json({ detail: "A homologação veio no arquivo de outra manifestação." }, 400),
      json(PREVIA),
      json({ detail: "A página inicial passa do fim do arquivo." }, 400),
    ])
    responder(LEITURA, [
      json({ detail: "A IA não respondeu a tempo." }, 503),
      json({ code: "AI_BUDGET_EXHAUSTED", detail: "O limite acabou." }, 402),
    ])
    montar()
    await userEvent.click(await botaoLer())
    expect(await screen.findByText("A homologação veio no arquivo de outra manifestação.")).toBeInTheDocument()

    await abrirPrevia()
    await enviarComCiencia()
    expect(await screen.findByText("A IA não respondeu a tempo.")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Enviar à IA" })).toBeEnabled()

    await userEvent.click(screen.getByRole("button", { name: "Enviar à IA" }))
    await waitFor(() => expect(screen.queryByText("A IA não respondeu a tempo.")).not.toBeInTheDocument())
    expect(screen.queryByText("O limite acabou.", { selector: ".text-danger" })).not.toBeInTheDocument()

    // A atualização que falha mantém a prévia e o intervalo dela: o envio segue com o que está na tela.
    await userEvent.type(screen.getByLabelText("Da Página"), "9")
    await userEvent.click(screen.getByRole("button", { name: "Atualizar Prévia" }))
    expect(await screen.findByText("A página inicial passa do fim do arquivo.")).toBeInTheDocument()
    expect(screen.getAllByRole("checkbox", { name: /Enviar o parágrafo/ })).toHaveLength(3)
  })
})

describe("as propostas", () => {
  async function lerAte(leitura: object = LEITURA_COM_HOMOLOGACAO) {
    comTexto()
    comIa()
    responder(`${LEITURA}/preview`, [json(PREVIA)])
    responder(LEITURA, [json(leitura)])
    montar()
    await abrirPrevia()
    await enviarComCiencia()
    return screen.findByRole("list", { name: "Propostas" })
  }

  it("a leitura paga e a revisão dela sobrevivem à atualização da página; descartar as apaga (decisão 150)", async () => {
    comTexto()
    comIa()
    responder(`${LEITURA}/preview`, [json(PREVIA)])
    const leituras = responder(LEITURA, [json(LEITURA_COM_HOMOLOGACAO)])
    montar()
    await abrirPrevia()
    await enviarComCiencia()
    await screen.findByRole("list", { name: "Propostas" })
    await userEvent.click(screen.getByRole("checkbox", { name: "Registrar a proposta 2" }))
    cleanup()

    montar()
    const lista = await screen.findByRole("list", { name: "Propostas" })
    await waitFor(() =>
      expect(within(lista).getByRole("checkbox", { name: "Registrar a proposta 2" })).not.toBeChecked(),
    )
    expect(screen.getByText("Recuperamos o que você digitou aqui e não salvou.")).toBeInTheDocument()
    // A IA não foi chamada de novo.
    expect(leituras).toHaveLength(1)

    await userEvent.click(screen.getByRole("button", { name: "Descartar" }))
    expect(screen.queryByRole("list", { name: "Propostas" })).not.toBeInTheDocument()
    expect(window.sessionStorage.getItem(`geradocs:rascunho:leitura-ia:${MANIFESTACAO}`)).toBeNull()
    expect(window.sessionStorage.getItem(`geradocs:rascunho:leitura-ia:revisao:${MANIFESTACAO}`)).toBeNull()
  })

  it("vêm com o alvo e as marcas; a já registrada vem desmarcada; nada foi gravado", async () => {
    const lista = await lerAte()
    expect(screen.getByText(/2 parágrafos lidos em 1 chamada\..*Nada foi gravado\./)).toBeInTheDocument()
    const [cndt, matriz, republicar] = within(lista).getAllByRole("listitem")
    expect(within(cndt!).getByRole("checkbox", { name: "Registrar a proposta 1" })).not.toBeChecked()
    expect(within(cndt!).getByText("Já registrado: item 1")).toBeInTheDocument()
    expect(within(cndt!).getByText("Termo de Referência · pág. 2")).toBeInTheDocument()
    expect(within(matriz!).getByRole("checkbox", { name: "Registrar a proposta 2" })).toBeChecked()
    expect(within(matriz!).getByText("Condiciona o seguimento")).toBeInTheDocument()
    expect(within(matriz!).getByText("Citado pela homologação")).toBeInTheDocument()
    expect(within(matriz!).getByText("Processo · pág. 2")).toBeInTheDocument()
    expect(within(republicar!).getByText("Na homologação")).toBeInTheDocument()
    expect(within(republicar!).getByText("Determino a republicação do aviso")).toBeInTheDocument()
  })

  it("confirmar grava os marcados e a homologação com o emissor, avisa e fecha", async () => {
    await lerAte()
    const confirmacoes = responder(`${LEITURA}/confirmation`, [
      json({ findings: [apontamentoApi(2), apontamentoApi(1)], homologation: homologacaoApi }, 201),
    ])
    expect(screen.getByText("Homologação no mesmo arquivo, página 3")).toBeInTheDocument()
    expect(screen.getByText("Homologação ou decisão da autoridade")).toBeInTheDocument()

    const registrar = screen.getByRole("button", { name: "Registrar 2 Apontamentos" })
    expect(registrar).toBeDisabled()
    expect(registrar).toHaveAccessibleDescription(
      "Homologação: Informe o órgão ou a unidade que emitiu a manifestação.",
    )
    await userEvent.type(screen.getByLabelText(/Órgão ou Unidade Emissora/), "Gabinete do Prefeito")
    expect(registrar).toBeEnabled()
    await userEvent.click(registrar)

    await waitFor(() => expect(avisos).toHaveBeenCalledWith("2 apontamentos registrados e homologação registrada."))
    expect(confirmacoes).toEqual([
      {
        revision: 1,
        items: [
          {
            finding: {
              summary: "Incluir a matriz de riscos",
              excerpt: "inclusão da matriz de riscos",
              page: 2,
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
              page: 3,
              targetDocument: null,
              targetSectionCode: null,
              conditionsProgress: false,
            },
            inHomologation: true,
          },
        ],
        homologation: {
          start: 150,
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
    expect(screen.queryByRole("list", { name: "Propostas" })).not.toBeInTheDocument()
    expect(await botaoLer()).toBeInTheDocument()
  })

  it("sem o registro da homologação, o item dela fica sem lugar e não vai", async () => {
    await lerAte()
    const confirmacoes = responder(`${LEITURA}/confirmation`, [json({ findings: [apontamentoApi(1)] }, 201)])
    await userEvent.click(screen.getByRole("checkbox", { name: /Registrar a homologação como manifestação própria/ }))
    expect(screen.queryByLabelText(/Órgão ou Unidade Emissora/)).not.toBeInTheDocument()

    const republicar = screen.getByRole("checkbox", { name: "Registrar a proposta 3" })
    expect(republicar).toBeDisabled()
    expect(republicar).not.toBeChecked()
    expect(republicar).toHaveAccessibleDescription(
      "O trecho é da homologação. Marque o registro da homologação para gravá-lo.",
    )
    await userEvent.click(screen.getByRole("button", { name: "Registrar 1 Apontamento" }))
    await waitFor(() => expect(avisos).toHaveBeenCalledWith("1 apontamento registrado."))
    expect(confirmacoes).toEqual([expect.objectContaining({ homologation: null, items: [expect.anything()] })])
  })

  it("editar confere o trecho no texto; o problema trava e diz qual proposta", async () => {
    await lerAte({ ...LEITURA_COM_HOMOLOGACAO, homologation: undefined, proposals: [PROPOSTAS[1]] })
    const confirmacoes = responder(`${LEITURA}/confirmation`, [json({ findings: [apontamentoApi(1)] }, 201)])
    await userEvent.click(screen.getByRole("button", { name: "Editar" }))
    const trecho = screen.getByLabelText(/Trecho da Manifestação/)
    await userEvent.clear(trecho)
    await userEvent.type(trecho, "um trecho que não está no parecer")
    const registrar = screen.getByRole("button", { name: "Registrar 1 Apontamento" })
    expect(registrar).toBeDisabled()
    expect(registrar).toHaveAccessibleDescription(
      "Proposta 2: O trecho não está no texto da manifestação. Copie o trecho exatamente como está nela.",
    )

    await userEvent.clear(trecho)
    await userEvent.type(trecho, "matriz de riscos")
    const resumo = screen.getByLabelText(/Resumo/)
    await userEvent.clear(resumo)
    await userEvent.type(resumo, "Juntar a matriz")
    await userEvent.click(screen.getByRole("button", { name: "Fechar Edição" }))
    expect(screen.getByText("2. Juntar a matriz")).toBeInTheDocument()
    expect(screen.getByText("matriz de riscos", { selector: "blockquote" })).toBeInTheDocument()
    await userEvent.click(registrar)
    await waitFor(() => expect(confirmacoes).toHaveLength(1))
    expect(confirmacoes[0]).toEqual(
      expect.objectContaining({
        items: [expect.objectContaining({ finding: expect.objectContaining({ summary: "Juntar a matriz", excerpt: "matriz de riscos" }) })],
      }),
    )
  })

  it("só a homologação, sem item marcado, registra a homologação", async () => {
    await lerAte({ ...LEITURA_COM_HOMOLOGACAO, proposals: [PROPOSTAS[0]] })
    responder(`${LEITURA}/confirmation`, [json({ findings: [], homologation: homologacaoApi }, 201)])
    await userEvent.type(screen.getByLabelText(/Órgão ou Unidade Emissora/), "Gabinete do Prefeito")
    await userEvent.click(screen.getByRole("button", { name: "Registrar a Homologação" }))
    await waitFor(() => expect(avisos).toHaveBeenCalledWith("Homologação registrada."))
  })

  it("desmarcar tudo trava; a recusa do servidor aparece; descartar fecha sem gravar", async () => {
    await lerAte({ ...LEITURA_COM_HOMOLOGACAO, homologation: undefined, proposals: [PROPOSTAS[1]] })
    const confirmacoes = responder(`${LEITURA}/confirmation`, [
      json({ detail: "O arquivo desta manifestação mudou. Leia de novo." }, 412),
    ])
    const marcar = screen.getByRole("checkbox", { name: "Registrar a proposta 2" })
    await userEvent.click(marcar)
    const registrar = screen.getByRole("button", { name: "Registrar a Homologação" })
    expect(registrar).toBeDisabled()
    expect(registrar).toHaveAccessibleDescription("Marque ao menos um apontamento para registrar.")
    await userEvent.click(marcar)
    await userEvent.click(screen.getByRole("button", { name: "Registrar 1 Apontamento" }))
    expect(await screen.findByText("O arquivo desta manifestação mudou. Leia de novo.")).toBeInTheDocument()

    await userEvent.click(screen.getByRole("button", { name: "Descartar" }))
    expect(screen.queryByRole("list", { name: "Propostas" })).not.toBeInTheDocument()
    expect(confirmacoes).toHaveLength(1)
    // Descartar não deixa aviso de resto.
    expect(screen.queryByText(/não foi lido/)).not.toBeInTheDocument()
  })

  it("com a homologação já registrada, o item dela vai sem homologação nova", async () => {
    await lerAte({ ...LEITURA_COM_HOMOLOGACAO, homologation: undefined, linkedAlready: true, proposals: [PROPOSTAS[2]] })
    const confirmacoes = responder(`${LEITURA}/confirmation`, [json({ findings: [apontamentoApi(2)] }, 201)])
    const republicar = screen.getByRole("checkbox", { name: "Registrar a proposta 3" })
    expect(republicar).toBeEnabled()
    expect(republicar).toBeChecked()
    await userEvent.click(screen.getByRole("button", { name: "Registrar 1 Apontamento" }))
    await waitFor(() => expect(confirmacoes).toHaveLength(1))
    expect(confirmacoes[0]).toEqual(
      expect.objectContaining({ homologation: null, items: [expect.objectContaining({ inHomologation: true })] }),
    )
  })
})

describe("o que não foi lido", () => {
  async function lerEConfirmar(leitura: object) {
    comTexto()
    comIa()
    const previas = responder(`${LEITURA}/preview`, [json(PREVIA)])
    responder(LEITURA, [json(leitura)])
    responder(`${LEITURA}/confirmation`, [json({ findings: [apontamentoApi(1)] }, 201)])
    montar()
    await abrirPrevia()
    await enviarComCiencia()
    await screen.findByRole("list", { name: "Propostas" })
    return previas
  }

  const UMA = { ...LEITURA_COM_HOMOLOGACAO, homologation: undefined, proposals: [PROPOSTAS[1]] }

  it("a sobra com página reabre a prévia dali, sem os parágrafos já lidos", async () => {
    const previas = await lerEConfirmar({ ...UMA, moreFindings: true, leftOver: { paragraph: 1, page: 2 } })
    expect(
      screen.getByText(
        "A IA achou mais apontamentos do que cabem numa leitura. O texto a partir da página 2 não foi lido. Depois de confirmar, leia o resto.",
      ),
    ).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Registrar 1 Apontamento" }))
    expect(
      await screen.findByText(
        "A IA achou mais apontamentos do que cabem numa leitura. O texto a partir da página 2 não foi lido. Leia o resto para ver o que falta.",
      ),
    ).toBeInTheDocument()

    await abrirPrevia("Ler o Resto com IA")
    expect(previas[1]).toEqual({ pageFrom: 2, pageTo: null })
    expect(screen.getByLabelText("Da Página")).toHaveValue("2")
    expect(screen.getByRole("checkbox", { name: "Enviar o parágrafo 1" })).not.toBeChecked()
    expect(screen.getByRole("checkbox", { name: "Enviar o parágrafo 2" })).toBeChecked()
    // A prévia nova some com o aviso do resto.
    expect(screen.queryByText(/não foi lido/)).not.toBeInTheDocument()
  })

  it("a sobra sem página diz o parágrafo; mais apontamentos sem sobra pede outra leitura", async () => {
    await lerEConfirmar({ ...UMA, leftOver: { paragraph: 40 } })
    expect(screen.getByText(/O texto a partir do parágrafo 41 não foi lido\. Depois de confirmar/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Registrar 1 Apontamento" }))
    expect(await screen.findByText(/a partir do parágrafo 41 não foi lido\. Leia o resto/)).toBeInTheDocument()
  })

  it("a leitura interrompida diz por que parou", async () => {
    await lerEConfirmar({ ...UMA, interrupted: true, leftOver: { paragraph: 1, page: 2 } })
    expect(screen.getByText(/A IA falhou no meio da leitura\. O texto a partir da página 2/)).toBeInTheDocument()
  })

  it("o pedido sem proposta entra na lista para o servidor resumir, ou é descartado", async () => {
    await lerEConfirmar({
      ...UMA,
      uncovered: [
        { paragraph: 4, page: 2, excerpt: "inclusão da matriz de riscos" },
        { paragraph: 7, excerpt: "Solicita-se cópia do parecer anterior." },
      ],
    })
    expect(screen.getByText(/2 parágrafos parecem pedir algo e a IA não propôs/)).toBeInTheDocument()
    expect(screen.getByText("Página 2")).toBeInTheDocument()

    await userEvent.click(screen.getByRole("button", { name: "Registrar Como Apontamento o parágrafo 5" }))
    const itens = within(screen.getByRole("list", { name: "Propostas" })).getAllByRole("checkbox", {
      name: /Registrar a proposta/,
    })
    expect(itens).toHaveLength(2)
    expect(itens[1]).toBeChecked()
    expect(screen.getByText(/Sem resumo/)).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Registrar 2 Apontamentos" })).toBeDisabled()

    await userEvent.click(screen.getByRole("button", { name: "Descartar o parágrafo 8" }))
    expect(screen.queryByRole("region", { name: "Pedidos sem proposta" })).not.toBeInTheDocument()
  })

  it("cada proposta diz o documento fora do processo, a condição a conferir, a seção prevista e o item citado", async () => {
    await lerEConfirmar({
      ...UMA,
      proposals: [
        { ...PROPOSTAS[1], unplannedDocument: "EDITAL", conditionNotice: "O trecho não diz com clareza. Confira." },
        {
          ...PROPOSTAS[1],
          index: 5,
          targetDocument: "TR",
          targetSectionCode: "5",
          targetSectionTitle: "Execução",
          sectionSuggested: true,
          refersTo: [
            { manifestation: "Parecer nº 9/2026", manifestationId: "m", item: "4", text: "Juntar a certidão", status: "ATTENDED" },
            { manifestation: "Parecer nº 8/2026", manifestationId: "n", item: "2" },
          ],
        },
      ],
    })
    expect(screen.getByText(/O pedido é sobre .*Edital.*, que não está previsto neste/)).toBeInTheDocument()
    expect(screen.getByText("O trecho não diz com clareza. Confira.")).toBeInTheDocument()
    expect(screen.getByText(/A seção é a prevista no modelo/)).toBeInTheDocument()
    expect(screen.getByText("Cita o item 4 de Parecer nº 9/2026, atendido: “Juntar a certidão”")).toBeInTheDocument()
    expect(screen.getByText("Cita o item 2 de Parecer nº 8/2026.")).toBeInTheDocument()
  })

  it("mais apontamentos sem sobra", async () => {
    const previas = await lerEConfirmar({ ...UMA, moreFindings: true })
    expect(screen.getByText(/Depois de confirmar, leia de novo para ver o que falta\./)).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Registrar 1 Apontamento" }))
    expect(await screen.findByText(/Leia de novo para ver o que falta\./)).toBeInTheDocument()
    await abrirPrevia("Ler com IA")
    expect(previas[1]).toEqual({ pageFrom: null, pageTo: null })
  })
})
