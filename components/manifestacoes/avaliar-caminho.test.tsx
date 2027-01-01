import { HttpResponse, http, type JsonBodyType } from "msw"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { AvaliarCaminho } from "@/components/manifestacoes/avaliar-caminho"
import { caminhosVaziosApi, urlDaApi } from "@/lib/teste/handlers"
import { renderizar, screen, userEvent, waitFor, within } from "@/lib/teste/renderizar"
import { servidor } from "@/lib/teste/servidor-msw"

/**
 * "Avaliar caminho" (ADR-122 do back-end): os três caminhos com o que exigem,
 * a sugestão da IA com a ciência e os motivos, e a escolha do servidor, que
 * pede a nota quando troca a sugestão.
 */
const avisos = vi.hoisted(() => vi.fn())
vi.mock("@/components/shared/providers", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/shared/providers")>()),
  useToast: () => avisos,
}))

beforeEach(() => {
  avisos.mockClear()
})

const PROCESSO = "3f2b1a00-1111-4222-8333-444455556666"
const ROTA = `${urlDaApi}/procurement-processes/${PROCESSO}`
const AVALIACAO = "a1a1a1a1-0000-4000-8000-000000000001"

const opcoes = [
  {
    path: "RECTIFY",
    label: "Retificar",
    requires: ["Retificação: Estudo Técnico Preliminar, seção Estimativa (1 apontamento)."],
  },
  {
    path: "RESPOND",
    label: "Responder",
    requires: ["Despacho de resposta: Parecer jurídico nº 2/2026, fundamentando os 2 itens abertos."],
  },
  {
    path: "RESTART",
    label: "Recomeçar",
    requires: [
      "Despacho de sugestão de arquivamento à autoridade, com os vícios item a item.",
      "Prévia manifestação dos licitantes antes de desfazer o certame (art. 71, § 3º, da Lei 14.133/2021).",
    ],
  },
]

const avaliacao = {
  id: AVALIACAO,
  suggested: "RESTART",
  suggestedLabel: "Recomeçar",
  reasons: [
    {
      text: "A estimativa voltou ao mesmo ponto e mexe na base das propostas.",
      findings: [{ findingId: "f1", label: "Parecer jurídico nº 2/2026, item 1" }],
    },
  ],
  notes: [
    {
      path: "RESTART",
      text: "Refazer a pesquisa de preços no processo novo.",
      findings: [{ findingId: "f2", label: "Parecer jurídico nº 2/2026, item 2" }],
    },
    { path: "RESPOND", text: "Fundamentar a estimativa.", findings: [] },
  ],
  openFindings: 3,
  sentFindings: 3,
  stale: false,
  assessedBy: "Coordenadora de Compras",
  assessedAt: "2026-12-17T10:00:00Z",
}

function painel(extra: Record<string, unknown> = {}) {
  return { options: opcoes, openFindings: 3, ...extra }
}

/** O painel que o servidor tem: a avaliação e a escolha o trocam, e a releitura devolve o novo. */
let atual: JsonBodyType = null

function comPainel(dados: JsonBodyType) {
  atual = dados
  servidor.use(http.get(`${ROTA}/path-assessment`, () => HttpResponse.json(atual)))
}

/** Responde e, no sucesso, guarda o painel novo, como o servidor. */
async function guardar(resposta: Response): Promise<Response> {
  if (resposta.ok) atual = (await resposta.clone().json()) as JsonBodyType
  return resposta
}

function comIa() {
  servidor.use(http.get(`${urlDaApi}/ai/status`, () => HttpResponse.json({ available: true })))
}

function montar(somenteLeitura = false) {
  return renderizar(<AvaliarCaminho processoId={PROCESSO} somenteLeitura={somenteLeitura} />)
}

const caminho = (rotulo: string) => screen.getByRole("listitem", { name: rotulo })

describe("os caminhos", () => {
  it("mostra retificar e responder com o que cada um exige, e recomeçar em Mais Opções; sem item aberto, nada a fazer", async () => {
    servidor.use(http.get(`${ROTA}/path-assessment`, () => HttpResponse.json(caminhosVaziosApi)))
    montar()
    expect(await screen.findByRole("heading", { name: "Avaliar Caminho" })).toBeInTheDocument()
    expect(await screen.findByRole("listitem", { name: "Retificar" })).toHaveTextContent(
      "Nada a fazer neste caminho: não há item aberto.",
    )
    expect(caminho("Responder")).toBeInTheDocument()
    expect(screen.queryByRole("listitem", { name: "Recomeçar" })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: /^Mais Opções/ }))
    await userEvent.click(screen.getByRole("menuitem", { name: /^Recomeçar/ }))
    expect(screen.queryByRole("button", { name: /^Mais Opções/ })).not.toBeInTheDocument()
    const recomecar = within(caminho("Recomeçar")).getByRole("list", { name: "O que Recomeçar exige" })
    expect(within(recomecar).getAllByRole("listitem")).toHaveLength(3)
    expect(screen.queryByRole("region", { name: "Sugestão da IA" })).not.toBeInTheDocument()
    const avaliar = screen.getByRole("button", { name: "Avaliar com IA" })
    expect(avaliar).toBeDisabled()
    expect(avaliar).toHaveAccessibleDescription("Não há apontamento de terceiro aberto: não há caminho a avaliar.")
  })

  it("repete a linha igual sem confundir os itens: dois pareceres do mesmo emissor, sem número", async () => {
    const erro = vi.spyOn(console, "error")
    const igual = "Despacho de resposta: Parecer jurídico · Procuradoria Municipal, fundamentando o item aberto."
    comPainel(
      painel({
        options: opcoes.map((opcao) => (opcao.path === "RESPOND" ? { ...opcao, requires: [igual, igual] } : opcao)),
        assessment: {
          ...avaliacao,
          reasons: [avaliacao.reasons[0], avaliacao.reasons[0]],
          notes: [avaliacao.notes[1], avaliacao.notes[1]],
        },
      }),
    )
    montar()
    const responder = within(await screen.findByRole("listitem", { name: "Responder" }))
    expect(responder.getByRole("list", { name: "O que Responder exige" }).querySelectorAll("li")).toHaveLength(2)
    expect(responder.getByRole("list", { name: "Observações da IA sobre Responder" }).querySelectorAll("li")).toHaveLength(2)
    expect(screen.getByRole("list", { name: "Motivos da sugestão" }).querySelectorAll(":scope > li")).toHaveLength(2)
    expect(erro.mock.calls.filter(([mensagem]) => String(mensagem).includes("same key"))).toEqual([])
    erro.mockRestore()
  })

  it("carrega, e o erro da leitura deixa tentar de novo", async () => {
    let chamadas = 0
    servidor.use(
      http.get(`${ROTA}/path-assessment`, () => {
        chamadas += 1
        return chamadas === 1
          ? HttpResponse.json({ detail: "Falhou a leitura." }, { status: 500 })
          : HttpResponse.json(painel())
      }),
    )
    montar()
    expect(screen.getByText("Montando os caminhos...")).toBeInTheDocument()
    expect(await screen.findByText("Falhou a leitura.")).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: /tentar/i }))
    expect(await screen.findByRole("listitem", { name: "Responder" })).toBeInTheDocument()
  })

  it("processo encerrado: mostra caminhos, sugestão e escolha, sem avaliar nem escolher", async () => {
    comPainel(
      painel({
        assessment: avaliacao,
        choice: {
          path: "RESTART",
          label: "Recomeçar",
          assessmentId: AVALIACAO,
          followedSuggestion: true,
          chosenBy: "Coordenadora de Compras",
          chosenAt: "2026-12-17T11:00:00Z",
        },
      }),
    )
    montar(true)
    expect(await screen.findByRole("region", { name: "Sugestão da IA" })).toBeInTheDocument()
    expect(screen.getByRole("region", { name: "Caminho escolhido" })).toHaveTextContent(
      "Caminho escolhido: Recomeçar, seguiu a sugestão da IA.",
    )
    expect(screen.queryByRole("button", { name: "Avaliar com IA" })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: /^Escolher/ })).not.toBeInTheDocument()
  })
})

describe("a sugestão da IA", () => {
  it("mostra o sugerido, os motivos com os apontamentos e as observações em cada caminho", async () => {
    comPainel(painel({ assessment: avaliacao }))
    montar()
    const sugestao = await screen.findByRole("region", { name: "Sugestão da IA" })
    expect(sugestao).toHaveTextContent("Sugestão da IA: Recomeçar")
    const motivos = within(sugestao).getByRole("list", { name: "Motivos da sugestão" })
    expect(motivos).toHaveTextContent("A estimativa voltou ao mesmo ponto e mexe na base das propostas.")
    expect(motivos).toHaveTextContent("Parecer jurídico nº 2/2026, item 1")
    expect(sugestao).toHaveTextContent(/Avaliada por Coordenadora de Compras em .*a decisão é da autoridade/)
    expect(sugestao).not.toHaveTextContent("ficaram de fora")
    expect(within(sugestao).queryByText(/mudaram depois desta avaliação/)).not.toBeInTheDocument()

    expect(within(caminho("Recomeçar")).getByText("Sugerido pela IA")).toBeInTheDocument()
    expect(within(caminho("Retificar")).queryByText("Sugerido pela IA")).not.toBeInTheDocument()
    const doRecomecar = within(caminho("Recomeçar")).getByRole("list", { name: "Observações da IA sobre Recomeçar" })
    expect(doRecomecar).toHaveTextContent("Refazer a pesquisa de preços no processo novo.")
    expect(doRecomecar).toHaveTextContent("Parecer jurídico nº 2/2026, item 2")
    expect(within(caminho("Responder")).getByRole("list", { name: "Observações da IA sobre Responder" })).toHaveTextContent(
      "Fundamentar a estimativa.",
    )
    expect(within(caminho("Retificar")).queryByText("Neste processo, pela IA")).not.toBeInTheDocument()
    expect(screen.queryByRole("region", { name: "Caminho escolhido" })).not.toBeInTheDocument()
  })

  it("avisa quando os autos mudaram e quando nem todos os apontamentos foram", async () => {
    comPainel(painel({ assessment: { ...avaliacao, stale: true, openFindings: 18, sentFindings: 15 } }))
    montar()
    const sugestao = await screen.findByRole("region", { name: "Sugestão da IA" })
    expect(sugestao).toHaveTextContent("Os apontamentos abertos mudaram depois desta avaliação.")
    expect(sugestao).toHaveTextContent("Foram à IA 15 de 18 apontamentos abertos; os demais ficaram de fora")
  })

  it("sem IA na instalação, enquanto verifica e sem teto, o botão fica desligado e diz por quê", async () => {
    comPainel(painel())
    const { unmount } = montar()
    const botao = await screen.findByRole("button", { name: "Avaliar com IA" })
    expect(botao).toBeDisabled()
    await waitFor(() => expect(botao).toHaveAccessibleDescription(/Nenhum modelo de IA configurado/))
    unmount()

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

  it("pede com a ciência, mostra a sugestão que volta e registra", async () => {
    comIa()
    comPainel(painel())
    let corpo: unknown = null
    servidor.use(
      http.post(`${ROTA}/path-assessment`, async ({ request }) => {
        corpo = await request.json()
        return guardar(HttpResponse.json(painel({ assessment: avaliacao })))
      }),
    )
    montar()
    const botao = await screen.findByRole("button", { name: "Avaliar com IA" })
    await waitFor(() => expect(botao).toBeEnabled())
    expect(botao).toHaveAccessibleDescription(/A IA lê o quadro e os apontamentos abertos/)
    await userEvent.click(botao)
    const pedido = screen.getByRole("region", { name: "Avaliar com IA" })
    expect(pedido).toHaveTextContent("até 15 dos 3 apontamentos abertos")
    const enviar = within(pedido).getByRole("button", { name: "Enviar à IA" })
    expect(enviar).toBeDisabled()
    await userEvent.click(within(pedido).getByRole("checkbox", { name: /Estou ciente/ }))
    await userEvent.click(enviar)
    expect(await screen.findByRole("region", { name: "Sugestão da IA" })).toHaveTextContent("Recomeçar")
    expect(corpo).toEqual({ acknowledged: true })
    expect(avisos).toHaveBeenCalledWith("Sugestão da IA registrada.")
    expect(screen.queryByRole("region", { name: "Avaliar com IA" })).not.toBeInTheDocument()
  })

  it("um apontamento aberto fala no singular; cancelar volta ao botão", async () => {
    comIa()
    comPainel(painel({ openFindings: 1 }))
    montar()
    const botao = await screen.findByRole("button", { name: "Avaliar com IA" })
    await waitFor(() => expect(botao).toBeEnabled())
    await userEvent.click(botao)
    const pedido = screen.getByRole("region", { name: "Avaliar com IA" })
    expect(pedido).toHaveTextContent("até 15 dos 1 apontamento aberto")
    await userEvent.click(within(pedido).getByRole("button", { name: "Cancelar" }))
    expect(screen.getByRole("button", { name: "Avaliar com IA" })).toBeInTheDocument()
  })

  it("a resposta recusada tem a frase própria; outro erro mostra o do servidor; o limite fica com o aviso próprio", async () => {
    comIa()
    comPainel(painel())
    let chamadas = 0
    servidor.use(
      http.post(`${ROTA}/path-assessment`, () => {
        chamadas += 1
        if (chamadas === 1) {
          return HttpResponse.json(
            { code: "AI_GENERATED_DRAFT_REJECTED", detail: "Rascunho de IA rejeitado" },
            { status: 502 },
          )
        }
        if (chamadas === 2) {
          return HttpResponse.json({ detail: "Confirme a ciência." }, { status: 400 })
        }
        return HttpResponse.json({ code: "AI_BUDGET_EXHAUSTED", detail: "O limite acabou." }, { status: 402 })
      }),
    )
    montar()
    const botao = await screen.findByRole("button", { name: "Avaliar com IA" })
    await waitFor(() => expect(botao).toBeEnabled())
    await userEvent.click(botao)
    await userEvent.click(screen.getByRole("checkbox", { name: /Estou ciente/ }))
    const enviar = screen.getByRole("button", { name: "Enviar à IA" })
    await userEvent.click(enviar)
    expect(await screen.findByText(/A IA não devolveu uma sugestão conferida/)).toBeInTheDocument()
    expect(screen.queryByText("Rascunho de IA rejeitado")).not.toBeInTheDocument()

    await userEvent.click(enviar)
    expect(await screen.findByText("Confirme a ciência.")).toBeInTheDocument()

    await userEvent.click(enviar)
    await waitFor(() => expect(chamadas).toBe(3))
    await waitFor(() => expect(screen.queryByText("Confirme a ciência.")).not.toBeInTheDocument())
    expect(screen.queryByText("O limite acabou.", { selector: ".text-danger" })).not.toBeInTheDocument()
  })
})

describe("a escolha", () => {
  function comEscolha(resposta: (corpo: unknown) => Response | Promise<Response>) {
    const corpos: unknown[] = []
    servidor.use(
      http.put(`${ROTA}/path-choice`, async ({ request }) => {
        const corpo = await request.json()
        corpos.push(corpo)
        return guardar(await resposta(corpo))
      }),
    )
    return corpos
  }

  it("seguir a sugestão dispensa a nota e registra", async () => {
    comPainel(painel({ assessment: avaliacao }))
    const corpos = comEscolha(() =>
      HttpResponse.json(
        painel({
          assessment: avaliacao,
          choice: {
            path: "RESTART",
            label: "Recomeçar",
            assessmentId: AVALIACAO,
            followedSuggestion: true,
            chosenBy: "Coordenadora de Compras",
            chosenAt: "2026-12-17T11:00:00Z",
          },
        }),
      ),
    )
    montar()
    await screen.findByRole("region", { name: "Sugestão da IA" })
    await userEvent.click(within(caminho("Recomeçar")).getByRole("button", { name: "Escolher Recomeçar" }))
    const escolher = screen.getByRole("group", { name: "Escolher Recomeçar" })
    expect(within(escolher).getByLabelText("Nota (opcional)")).toBeInTheDocument()
    await userEvent.click(within(escolher).getByRole("button", { name: "Confirmar Escolha" }))
    expect(await screen.findByRole("region", { name: "Caminho escolhido" })).toHaveTextContent(
      "Caminho escolhido: Recomeçar, seguiu a sugestão da IA.",
    )
    expect(corpos).toEqual([{ path: "RESTART", assessmentId: AVALIACAO, note: null }])
    expect(avisos).toHaveBeenCalledWith("Caminho escolhido: Recomeçar.")
    expect(within(caminho("Recomeçar")).getByText("Escolhido")).toBeInTheDocument()
    expect(screen.queryByRole("group", { name: "Escolher Recomeçar" })).not.toBeInTheDocument()
  })

  it("trocar a sugestão pede a nota, limita o tamanho e mostra o erro do servidor", async () => {
    comPainel(painel({ assessment: avaliacao }))
    let chamadas = 0
    const corpos = comEscolha(() => {
      chamadas += 1
      return chamadas === 1
        ? HttpResponse.json({ detail: "Esta não é a última avaliação do caminho deste processo." }, { status: 400 })
        : HttpResponse.json(
            painel({
              assessment: avaliacao,
              choice: {
                path: "RESPOND",
                label: "Responder",
                assessmentId: AVALIACAO,
                note: "Os itens se resolvem por despacho.",
                followedSuggestion: false,
                chosenBy: "Coordenadora de Compras",
                chosenAt: "2026-12-17T11:00:00Z",
              },
            }),
          )
    })
    montar()
    await screen.findByRole("region", { name: "Sugestão da IA" })
    await userEvent.click(within(caminho("Responder")).getByRole("button", { name: "Escolher Responder" }))
    const escolher = screen.getByRole("group", { name: "Escolher Responder" })
    const confirmar = within(escolher).getByRole("button", { name: "Confirmar Escolha" })
    expect(confirmar).toBeDisabled()
    expect(confirmar).toHaveAccessibleDescription("Diga por que troca a sugestão da IA: a nota fica nos autos.")
    const nota = within(escolher).getByLabelText("Por que troca a sugestão da IA")

    await userEvent.click(nota)
    await userEvent.paste("x".repeat(2001))
    expect(confirmar).toBeDisabled()
    expect(confirmar).toHaveAccessibleDescription("A nota tem no máximo 2.000 caracteres.")

    await userEvent.clear(nota)
    await userEvent.type(nota, "  Os itens se resolvem por despacho.  ")
    expect(confirmar).toBeEnabled()
    await userEvent.click(confirmar)
    expect(await screen.findByText("Esta não é a última avaliação do caminho deste processo.")).toBeInTheDocument()

    await userEvent.click(confirmar)
    const vigente = await screen.findByRole("region", { name: "Caminho escolhido" })
    expect(vigente).toHaveTextContent("Caminho escolhido: Responder, trocou a sugestão da IA.")
    expect(vigente).toHaveTextContent("Nota: Os itens se resolvem por despacho.")
    expect(corpos[1]).toEqual({ path: "RESPOND", assessmentId: AVALIACAO, note: "Os itens se resolvem por despacho." })
  })

  it("sem avaliação, escolhe sem nota; a mesma escolha não se repete; cancelar fecha", async () => {
    const escolhida = {
      path: "RECTIFY",
      label: "Retificar",
      followedSuggestion: undefined,
      chosenBy: "Coordenadora de Compras",
      chosenAt: "2026-12-17T11:00:00Z",
    }
    comPainel(painel({ choice: escolhida }))
    const corpos = comEscolha(() => HttpResponse.json(painel({ choice: { ...escolhida, note: "Nota." } })))
    montar()
    expect(await screen.findByRole("region", { name: "Caminho escolhido" })).toHaveTextContent(
      "Caminho escolhido: Retificar, sem avaliação da IA.",
    )
    await userEvent.click(within(caminho("Retificar")).getByRole("button", { name: "Escolher Retificar" }))
    const escolher = screen.getByRole("group", { name: "Escolher Retificar" })
    const confirmar = within(escolher).getByRole("button", { name: "Confirmar Escolha" })
    expect(confirmar).toBeDisabled()
    expect(confirmar).toHaveAccessibleDescription("Este já é o caminho escolhido, com esta nota.")
    await userEvent.type(within(escolher).getByLabelText("Nota (opcional)"), "Nota.")
    await userEvent.click(confirmar)
    expect(await screen.findByText("Nota: Nota.")).toBeInTheDocument()
    expect(corpos).toEqual([{ path: "RECTIFY", assessmentId: null, note: "Nota." }])

    await userEvent.click(within(caminho("Responder")).getByRole("button", { name: "Escolher Responder" }))
    const outra = screen.getByRole("group", { name: "Escolher Responder" })
    expect(within(outra).getByRole("button", { name: "Confirmar Escolha" })).toBeEnabled()
    await userEvent.click(within(outra).getByRole("button", { name: "Cancelar" }))
    expect(screen.queryByRole("group", { name: "Escolher Responder" })).not.toBeInTheDocument()
  })

  it("a escolha feita sobre uma avaliação anterior diz isso", async () => {
    comPainel(
      painel({
        assessment: avaliacao,
        choice: {
          path: "RESPOND",
          label: "Responder",
          assessmentId: "b2b2b2b2-0000-4000-8000-000000000002",
          followedSuggestion: true,
          chosenBy: "Coordenadora de Compras",
          chosenAt: "2026-12-16T11:00:00Z",
        },
      }),
    )
    montar()
    expect(await screen.findByRole("region", { name: "Caminho escolhido" })).toHaveTextContent(
      "Escolhido sobre uma avaliação anterior à última.",
    )
  })
})

describe("o digitado e não confirmado sobrevive à atualização da página (decisão 150)", () => {
  it("a escolha volta aberta, no mesmo caminho, com a nota", async () => {
    comPainel(painel())
    const antes = montar()
    await userEvent.click(await within(await screen.findByRole("listitem", { name: "Responder" })).findByRole("button", { name: "Escolher Responder" }))
    await userEvent.type(within(screen.getByRole("group", { name: "Escolher Responder" })).getByRole("textbox"), "Nota longa.")
    antes.unmount()

    montar()
    const escolher = await screen.findByRole("group", { name: "Escolher Responder" })
    await waitFor(() => expect(within(escolher).getByRole("textbox")).toHaveValue("Nota longa."))
    expect(within(escolher).getByText("Recuperamos o que você digitou aqui e não salvou.")).toBeInTheDocument()
    await userEvent.click(within(escolher).getByRole("button", { name: "Cancelar" }))
    expect(window.sessionStorage.getItem(`geradocs:rascunho:caminho:${PROCESSO}:responder`)).toBeNull()
  })
})
