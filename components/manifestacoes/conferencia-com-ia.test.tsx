import { HttpResponse, http } from "msw"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { ApontamentosDaManifestacao } from "@/components/manifestacoes/apontamentos-da-manifestacao"
import { urlDaApi } from "@/lib/teste/handlers"
import { renderizar, screen, userEvent, waitFor, within } from "@/lib/teste/renderizar"
import { servidor } from "@/lib/teste/servidor-msw"
import type { Apontamento, Manifestacao } from "@/lib/types"

/**
 * A conferência dos apontamentos (ADR-113 do back-end): os fatos dos autos
 * aparecem sempre, sem IA; a IA confere os abertos com as normas do acervo,
 * depois da prévia e da ciência; a possível divergência só chega com os dois
 * trechos, e a tela nunca diz que o parecer está errado.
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
const CONFERENCIA = `${BASE}/manifestations/${MANIFESTACAO}/check`
const TEXTO = `PARECER JURÍDICO Nº 12/2026
Recomenda-se juntar o termo de referência aos autos.
Condiciona-se a publicação à inclusão da matriz de riscos no edital.`

const manifestacao: Manifestacao = {
  id: MANIFESTACAO,
  tipo: "LEGAL_OPINION",
  tipoRotulo: "Parecer jurídico",
  emissor: "Procuradoria Municipal",
  rotulo: "Parecer jurídico nº 12/2026 · Procuradoria Municipal",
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
  apontamentosAbertos: 2,
  abertosQueCondicionam: 1,
  totalDeApontamentos: 3,
  criadaPor: "Ana Souza",
  criadaEm: "2026-12-15T13:00:00Z",
  excluida: false,
  interna: false,
  herdada: false,
}

function apontamento(id: string, ordem: number, mudanca: Partial<Apontamento> = {}): Apontamento {
  return {
    id,
    manifestacaoId: MANIFESTACAO,
    ordem,
    resumo: `Resumo do item ${ordem}`,
    trecho: "juntar o termo de referência",
    revisaoDeOrigem: 1,
    condicionaSeguimento: false,
    origem: "manual",
    situacao: "aberto",
    situacaoRotulo: "Aberto",
    versao: 0,
    registradoPor: "Ana Souza",
    registradoEm: "2026-12-15T13:30:00Z",
    ...mudanca,
  }
}

const TR = apontamento("ap-tr", 1, { resumo: "Juntar o TR", documentoAlvo: "TR" })
const MATRIZ = apontamento("ap-matriz", 2, {
  resumo: "Incluir a matriz de riscos",
  trecho: "inclusão da matriz de riscos no edital",
  documentoAlvo: "Edital",
  condicionaSeguimento: true,
})
const ATENDIDO = apontamento("ap-ok", 3, {
  resumo: "Juntar a certidão",
  situacao: "atendido",
  situacaoRotulo: "Atendido",
  forma: "DOCUMENT_ATTACHMENT",
  formaRotulo: "Documento juntado",
  resolvidoPor: "Ana Souza",
  resolvidoEm: "2026-12-16T10:00:00Z",
})

const semFatos = { requestedInRecord: [], appropriationInRecord: false, similarAttended: [], otherPieces: [] }

const DIVERGENCIA = {
  situation: "POSSIBLE_DIVERGENCE",
  explanation: "O edital só precisa da matriz em grande vulto ou contratação integrada.",
  document: null,
  findingExcerpt: "inclusão da matriz de riscos",
  regulationCitation: "Lei nº 14.133/2021, art. 22",
  regulationProvision: "§ 3º",
  regulationExcerpt: "§ 3º Quando a contratação se referir a obras e serviços de grande vulto",
  regulationScope: "GENERAL",
  regulationVersions: "Lei nº 14.133/2021: compilada em 2026-12-12",
  withoutRegulation: false,
  outdated: false,
  checkedBy: "Ana Souza",
  checkedAt: "2026-12-16T14:00:00Z",
}

const NOS_AUTOS = {
  ...DIVERGENCIA,
  situation: "ALREADY_IN_RECORD",
  explanation: "O documento pedido já está no processo.",
  document: "TR",
  findingExcerpt: null,
  regulationCitation: null,
  regulationProvision: null,
  regulationExcerpt: null,
  regulationScope: null,
  regulationVersions: null,
}

function consulta(findings: object[], extra: object = {}) {
  return { findings, checked: [], notChecked: [], calls: 0, ...extra }
}

const COM_FATOS = consulta([
  {
    findingId: "ap-tr",
    position: 1,
    status: "OPEN",
    facts: { ...semFatos, requestedInRecord: [{ document: "TR", where: "versão 0, peça 4" }] },
    lastCheck: NOS_AUTOS,
  },
  {
    findingId: "ap-matriz",
    position: 2,
    status: "OPEN",
    facts: {
      requestedInRecord: [],
      appropriationInRecord: true,
      otherPieces: ["Certidão nº 3"],
      similarAttended: [
        {
          findingId: "ap-velho",
          manifestationId: "m-velha",
          manifestation: "Parecer jurídico nº 9/2026 · PGM",
          position: 4,
        },
      ],
    },
    lastCheck: DIVERGENCIA,
  },
  { findingId: "ap-ok", position: 3, status: "ATTENDED", facts: semFatos, lastCheck: { ...DIVERGENCIA } },
])

const PREVIA = {
  process: {
    object: "Locação de software de gestão",
    modality: "Pregão eletrônico",
    nature: "Serviços",
    legalBasis: null,
    estimatedValue: "R$ 45.939,66",
    documents: ["Termo de Referência (versão 0, peça 4)"],
    appropriation: true,
    contexts: ["Serviço continuado"],
    urgent: true,
  },
  notice: "O valor do orçamento é sigiloso e não vai à IA.",
  items: [
    {
      findingId: "ap-tr",
      position: 1,
      summary: "Juntar o TR",
      excerpt: "juntar o termo de referência, com ciência de [CPF]",
      detections: ["CPF"],
      regulations: ["Lei nº 14.133/2021, art. 18"],
      sections: ["TR, seção 2"],
      facts: ["A peça pedida já está nos autos: TR."],
      withoutRegulation: false,
      fits: true,
    },
    {
      findingId: "ap-matriz",
      position: 2,
      summary: "Incluir a matriz de riscos",
      excerpt: "inclusão da matriz de riscos no edital",
      detections: [],
      regulations: [],
      sections: [],
      facts: [],
      withoutRegulation: true,
      fits: true,
    },
  ],
  calls: 1,
  maxCalls: 3,
  maxTextLength: 60000,
}

function comTexto() {
  servidor.use(
    http.get(`${BASE}/manifestations/${MANIFESTACAO}/text`, () =>
      HttpResponse.json({ revision: 1, source: "EXTRACTED", text: TEXTO, needsTranscription: false }),
    ),
  )
}

function comIa() {
  servidor.use(http.get(`${urlDaApi}/ai/status`, () => HttpResponse.json({ available: true })))
}

function comConsulta(corpo: object) {
  servidor.use(http.get(CONFERENCIA, () => HttpResponse.json(corpo)))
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

function montar(
  extra: { apontamentos?: Apontamento[]; somenteLeitura?: boolean; manifestacao?: Manifestacao } = {},
) {
  renderizar(
    <ApontamentosDaManifestacao
      processoId={PROCESSO}
      manifestacao={extra.manifestacao ?? manifestacao}
      apontamentos={extra.apontamentos ?? [TR, MATRIZ, ATENDIDO]}
      documentos={["ETP", "TR", "Edital"]}
      somenteLeitura={extra.somenteLeitura ?? false}
    />,
  )
}

const botaoConferir = () => screen.findByRole("button", { name: "Conferir com IA" })

async function abrirPrevia() {
  const botao = await botaoConferir()
  await waitFor(() => expect(botao).toBeEnabled())
  await userEvent.click(botao)
  await screen.findByRole("list", { name: "Itens da conferência" })
}

describe("os fatos dos autos e a última conferência", () => {
  it("mostram, em cada item, o que está nos autos e a conferência com os dois trechos, sem juízo", async () => {
    comTexto()
    comConsulta(COM_FATOS)
    montar()

    const tr = await screen.findByLabelText("Conferência do item 1")
    expect(within(tr).getByText("Termo de Referência já está no processo (versão 0, peça 4).")).toBeInTheDocument()
    expect(within(tr).getByText("Documento já nos autos")).toBeInTheDocument()
    expect(within(tr).getByText("O documento pedido já está no processo.")).toBeInTheDocument()

    const matriz = screen.getByLabelText("Conferência do item 2")
    expect(within(matriz).getByText("A dotação orçamentária já está informada no processo.")).toBeInTheDocument()
    expect(
      within(matriz).getByText("Item parecido já atendido: item 4 de Parecer jurídico nº 9/2026 · PGM."),
    ).toBeInTheDocument()
    expect(within(matriz).getByText("Possível divergência com norma")).toBeInTheDocument()
    expect(within(matriz).getByText("O pedido e o art. 22, § 3º, não batem neste ponto.")).toBeInTheDocument()
    expect(within(matriz).getByText(/“inclusão da matriz de riscos”/)).toBeInTheDocument()
    expect(within(matriz).getByText(/Lei nº 14.133\/2021, art. 22, § 3º:/)).toBeInTheDocument()
    expect(within(matriz).getByText(/Quem decide é você/)).toBeInTheDocument()
    expect(within(matriz).getByText(/Conferida por Ana Souza em/)).toBeInTheDocument()
    expect(matriz).not.toHaveTextContent(/errad|ilegal|equivoc/i)

    // O atendido guarda a conferência, mas a decisão já foi tomada.
    const atendido = screen.getByLabelText("Conferência do item 3")
    expect(within(atendido).getByText("Possível divergência com norma")).toBeInTheDocument()
    expect(within(atendido).queryByText(/Quem decide é você/)).not.toBeInTheDocument()
  })

  it("avisam a conferência velha, a norma do órgão e o item sem norma; sem nada, o item fica como estava", async () => {
    comTexto()
    comConsulta(
      consulta([
        {
          findingId: "ap-tr",
          position: 1,
          status: "OPEN",
          facts: semFatos,
          lastCheck: {
            ...DIVERGENCIA,
            outdated: true,
            regulationCitation: "Decreto nº 10.210/2025, art. 4º",
            regulationProvision: null,
            regulationExcerpt: "Art. 4º Considera-se de grande vulto a contratação acima de R$ 10.000.000,00.",
            regulationScope: "ORGANIZATION",
          },
        },
        {
          findingId: "ap-matriz",
          position: 2,
          status: "OPEN",
          facts: semFatos,
          lastCheck: {
            ...NOS_AUTOS,
            situation: "UNDETERMINED",
            document: null,
            explanation: "Não há norma cadastrada que trate deste ponto. Cadastre a norma do órgão para conferir com ela.",
            withoutRegulation: true,
          },
        },
        { findingId: "ap-ok", position: 3, status: "ATTENDED", facts: semFatos, lastCheck: null },
      ]),
    )
    montar()

    const tr = await screen.findByLabelText("Conferência do item 1")
    expect(within(tr).getByText("O item mudou depois desta conferência. Confira de novo.")).toBeInTheDocument()
    expect(within(tr).getByText("O pedido e o art. 4º, não batem neste ponto.")).toBeInTheDocument()
    expect(within(tr).getByText(/Decreto nº 10.210\/2025, art. 4º \(norma do órgão\):/)).toBeInTheDocument()
    const matriz = screen.getByLabelText("Conferência do item 2")
    expect(within(matriz).getByText("Indeterminada")).toBeInTheDocument()
    expect(within(matriz).getByText(/Não há norma cadastrada que trate deste ponto/)).toBeInTheDocument()
    expect(screen.queryByLabelText("Conferência do item 3")).not.toBeInTheDocument()
  })

  it("o que já está no texto mostra a seção e o trecho", async () => {
    comConsulta(
      consulta([
        {
          findingId: "ap-tr",
          position: 1,
          status: "OPEN",
          facts: semFatos,
          lastCheck: {
            ...NOS_AUTOS,
            situation: "ALREADY_IN_TEXT",
            document: null,
            explanation: "A seção já diz o prazo pedido.",
            sectionOrigin: "Termo de Referência, seção 5",
            sectionExcerpt: "O prazo de entrega é de 30 dias.",
          },
        },
      ]),
    )
    montar()
    const item = await screen.findByLabelText("Conferência do item 1")
    expect(within(item).getByText("Já está no texto")).toBeInTheDocument()
    expect(within(item).getByText(/Termo de Referência, seção 5:/)).toBeInTheDocument()
    expect(within(item).getByText(/O prazo de entrega é de 30 dias/)).toBeInTheDocument()
  })

  it("aparecem também no processo encerrado, sem o botão; e o erro da consulta não esconde os itens", async () => {
    comConsulta(COM_FATOS)
    montar({ somenteLeitura: true })
    expect(await screen.findByLabelText("Conferência do item 2")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Conferir com IA" })).not.toBeInTheDocument()
  })

  it("a falha da consulta avisa e deixa os itens à vista", async () => {
    comTexto()
    servidor.use(
      http.get(CONFERENCIA, () => HttpResponse.json({ detail: "Falha na consulta." }, { status: 500 })),
    )
    montar()
    expect(await screen.findByText(/Os itens seguem abaixo/)).toBeInTheDocument()
    expect(screen.getByText("Juntar o TR")).toBeInTheDocument()
  })

  it("na manifestação excluída, não consulta", async () => {
    let consultas = 0
    servidor.use(
      http.get(CONFERENCIA, () => {
        consultas++
        return HttpResponse.json(consulta([]))
      }),
    )
    montar({ manifestacao: { ...manifestacao, excluida: true } })
    expect(await screen.findByText("Juntar o TR")).toBeInTheDocument()
    expect(consultas).toBe(0)
  })
})

describe("o botão", () => {
  it("sem IA na instalação, fica desligado e diz que os fatos dos autos continuam", async () => {
    comTexto()
    montar()
    const botao = await botaoConferir()
    expect(botao).toBeDisabled()
    await waitFor(() => expect(botao).toHaveAccessibleDescription(/Os fatos dos autos continuam em cada item/))
  })

  it("sem item aberto, fica desligado e diz por quê", async () => {
    comTexto()
    comIa()
    montar({ apontamentos: [ATENDIDO] })
    const botao = await botaoConferir()
    expect(botao).toBeDisabled()
    expect(botao).toHaveAccessibleDescription("Não há apontamento aberto a conferir.")
  })

  it("sem apontamento nenhum, não aparece", async () => {
    comTexto()
    comIa()
    montar({ apontamentos: [] })
    expect(await screen.findByText(/Nenhum apontamento registrado/)).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Conferir com IA" })).not.toBeInTheDocument()
  })
})

describe("a prévia e o envio", () => {
  it("mostra o que vai, pede a ciência, refaz a prévia ao tirar um item e confere", async () => {
    comTexto()
    comIa()
    const previas = responder(`${CONFERENCIA}/preview`, [
      json(PREVIA),
      json({ ...PREVIA, items: [PREVIA.items[1]], calls: 0 }),
      json(PREVIA),
    ])
    const envios = responder(CONFERENCIA, [
      json(
        consulta(
          [
            {
              findingId: "ap-tr",
              position: 1,
              status: "OPEN",
              facts: semFatos,
              lastCheck: NOS_AUTOS,
            },
          ],
          { checked: ["ap-tr"], notChecked: ["ap-x"], calls: 1 },
        ),
      ),
    ])
    montar()
    await abrirPrevia()

    // Os dados do processo que vão, sem dado pessoal, e cada item mascarado com as normas.
    expect(screen.getByText("Locação de software de gestão")).toBeInTheDocument()
    expect(screen.getByText("R$ 45.939,66")).toHaveClass("font-mono")
    expect(screen.getByText("Não informado")).toBeInTheDocument()
    expect(screen.getByText("Informada")).toBeInTheDocument()
    expect(screen.getByText("Termo de Referência (versão 0, peça 4)")).toBeInTheDocument()
    expect(screen.getByText("CPF mascarado")).toBeInTheDocument()
    expect(screen.getByText("Normas: Lei nº 14.133/2021, art. 18")).toBeInTheDocument()
    expect(screen.getByText(/Sem norma cadastrada sobre este ponto: não vai à IA\./)).toBeInTheDocument()
    expect(screen.getByText(/Sem a norma, a IA não aponta divergência\./)).toBeInTheDocument()
    expect(screen.getByText(/1 item vai em 1 chamada\. 1 fica indeterminado sem norma cadastrada\./)).toBeInTheDocument()
    expect(previas[0]).toEqual({ excludedFindings: [] })

    // Sem a ciência, nada vai.
    const enviar = screen.getByRole("button", { name: "Enviar à IA" })
    expect(enviar).toBeDisabled()

    // Tirar o TR refaz a prévia sem ele; devolver, com ele.
    await userEvent.click(screen.getByRole("checkbox", { name: "Conferir o item 1" }))
    await waitFor(() => expect(previas).toHaveLength(2))
    expect(previas[1]).toEqual({ excludedFindings: ["ap-tr"] })
    await waitFor(() => expect(screen.getByText(/0 itens vão em 0 chamadas\./)).toBeInTheDocument())
    await userEvent.click(screen.getByRole("checkbox", { name: "Conferir o item 1" }))
    await waitFor(() => expect(previas[2]).toEqual({ excludedFindings: [] }))
    await waitFor(() => expect(screen.getByText(/1 item vai em 1 chamada\./)).toBeInTheDocument())

    await userEvent.click(screen.getByRole("checkbox", { name: /Estou ciente/ }))
    await waitFor(() => expect(enviar).toBeEnabled())
    await userEvent.click(enviar)

    expect(
      await screen.findByText("1 item conferido em 1 chamada. 1 item ficou de fora do envio: confira de novo para eles."),
    ).toBeInTheDocument()
    expect(envios[0]).toEqual({ excludedFindings: [], acknowledged: true })
    expect(avisos).toHaveBeenCalledWith("Conferência registrada.")
    expect(screen.queryByRole("list", { name: "Itens da conferência" })).not.toBeInTheDocument()
  })

  it("marca o que não cabe nas chamadas, e sem item marcado não envia", async () => {
    comTexto()
    comIa()
    const cheia = {
      ...PREVIA,
      items: [{ ...PREVIA.items[0], detections: [] }, { ...PREVIA.items[1], withoutRegulation: false, regulations: ["Lei nº 14.133/2021, art. 22"], fits: false }],
      calls: 3,
    }
    responder(`${CONFERENCIA}/preview`, [json(cheia), json({ ...cheia, items: [cheia.items[1]] }), json({ ...cheia, items: [] , calls: 0})])
    montar()
    await abrirPrevia()
    expect(screen.getByText("Não cabe no envio")).toBeInTheDocument()
    expect(screen.getByText(/O envio leva até 15 itens, em até 3 chamadas de 60.000 caracteres\. 1 item fica de fora/)).toBeInTheDocument()
    expect(screen.getByText(/1 item vai em 3 chamadas\./)).toBeInTheDocument()

    await userEvent.click(screen.getByRole("checkbox", { name: "Conferir o item 1" }))
    await userEvent.click(screen.getByRole("checkbox", { name: "Conferir o item 2" }))
    await waitFor(() => expect(screen.getByText("Nenhum item marcado.")).toBeInTheDocument())
    expect(screen.queryByText("Não cabe no envio")).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole("checkbox", { name: /Estou ciente/ }))
    expect(screen.getByRole("button", { name: "Enviar à IA" })).toBeDisabled()

    // Cancelar fecha a prévia sem enviar.
    await userEvent.click(screen.getByRole("button", { name: "Cancelar" }))
    expect(screen.queryByRole("list", { name: "Itens da conferência" })).not.toBeInTheDocument()
    expect(await botaoConferir()).toBeEnabled()
  })

  it("os erros da prévia e do envio aparecem; o limite do plano fica com o aviso próprio", async () => {
    comTexto()
    comIa()
    responder(`${CONFERENCIA}/preview`, [
      json({ detail: "O processo está encerrado." }, 400),
      json(PREVIA),
    ])
    const envios = responder(CONFERENCIA, [
      json({ detail: "A IA não respondeu." }, 502),
      json({ code: "AI_BUDGET_EXHAUSTED", detail: "O limite acabou." }, 402),
      json(consulta([], { checked: [], notChecked: [], calls: 0 })),
    ])
    montar()
    await userEvent.click(await botaoConferir())
    expect(await screen.findByText("O processo está encerrado.")).toBeInTheDocument()

    await abrirPrevia()
    await userEvent.click(screen.getByRole("checkbox", { name: /Estou ciente/ }))
    await userEvent.click(screen.getByRole("button", { name: "Enviar à IA" }))
    expect(await screen.findByText("A IA não respondeu.")).toBeInTheDocument()

    await userEvent.click(screen.getByRole("button", { name: "Enviar à IA" }))
    await waitFor(() => expect(envios).toHaveLength(2))
    expect(screen.queryByText("O limite acabou.", { selector: ".text-danger" })).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole("button", { name: "Enviar à IA" }))
    expect(await screen.findByText("Nenhum item foi à IA.")).toBeInTheDocument()
  })
})
