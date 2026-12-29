import { HttpResponse, http } from "msw"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { AlternativasPropostas } from "@/components/documentos/alternativas-propostas"
import { processoApi } from "@/lib/teste/fixtures-api"
import { urlDaApi } from "@/lib/teste/handlers"
import { renderizar, screen, userEvent, waitFor, within } from "@/lib/teste/renderizar"
import { servidor } from "@/lib/teste/servidor-msw"

const toast = vi.hoisted(() => vi.fn())
vi.mock("@/components/shared/providers", () => ({ useToast: () => toast }))

const COMPRA = {
  id: "p1",
  name: "Compra",
  description: "Aquisição definitiva dos veículos.",
  advantages: "Bem próprio.",
  disadvantages: "Manutenção a cargo do órgão.",
  sourceReference: "https://pncp.gov.br/app/editais/1",
}
const LOCACAO = {
  id: "p2",
  name: "Locação",
  description: "Uso dos veículos por prazo certo.",
  advantages: null,
  disadvantages: null,
  sourceReference: null,
}
const RECOMENDACAO = { name: "Compra", reason: "Atende ao uso contínuo descrito no DFD." }

const VAZIO = { proposals: [], recommendation: null }
const CHEIO = { proposals: [COMPRA, LOCACAO], recommendation: RECOMENDACAO }
const base = `${urlDaApi}/procurement-processes/:id/market-alternative-proposals`

let chamadas: Array<{ rota: string; corpo?: unknown }> = []

function comServidor({ inicial = CHEIO as object, ia = true, encerrado = false } = {}) {
  servidor.use(
    http.get(`${urlDaApi}/ai/status`, () => HttpResponse.json({ available: ia })),
    http.get(`${urlDaApi}/procurement-processes/:id`, () =>
      HttpResponse.json({ ...processoApi, ...(encerrado ? { closedAt: "2026-12-20T12:00:00Z" } : {}) }),
    ),
    http.get(base, () => {
      chamadas.push({ rota: "listar" })
      return HttpResponse.json(inicial)
    }),
    http.post(base, () => {
      chamadas.push({ rota: "propor" })
      return HttpResponse.json(CHEIO)
    }),
    http.post(`${base}/:proposta/accept`, async ({ params, request }) => {
      chamadas.push({ rota: `aceitar ${String(params.proposta)}`, corpo: await request.json() })
      return HttpResponse.json({ proposals: [LOCACAO], recommendation: RECOMENDACAO })
    }),
    http.post(`${base}/:proposta/discard`, ({ params }) => {
      chamadas.push({ rota: `descartar ${String(params.proposta)}` })
      return HttpResponse.json({ proposals: [COMPRA], recommendation: RECOMENDACAO })
    }),
  )
}

const abrir = () => renderizar(<AlternativasPropostas processoId={processoApi.id} />)
const quadro = (nome: string) => screen.findByRole("group", { name: nome })
const decisoes = () => chamadas.filter((chamada) => chamada.rota !== "listar")

describe("AlternativasPropostas (decisão 189)", () => {
  beforeEach(() => {
    chamadas = []
    toast.mockReset()
  })

  it("propõe a pedido e mostra a recomendação com o motivo, sem aceitar nada", async () => {
    comServidor({ inicial: VAZIO })
    abrir()
    const botao = await screen.findByRole("button", { name: "Propor Alternativas com IA" })
    await waitFor(() => expect(botao).toBeEnabled())
    await userEvent.click(botao)

    const compra = await quadro("Compra")
    expect(within(compra).getByText("Recomendada pela IA")).toBeInTheDocument()
    expect(within(compra).getByText("Fonte: https://pncp.gov.br/app/editais/1")).toBeInTheDocument()
    expect(within(await quadro("Locação")).getByText(/Sem fonte/)).toBeInTheDocument()
    expect(within(await quadro("Locação")).queryByText("Recomendada pela IA")).not.toBeInTheDocument()
    expect(screen.getByText(/Atende ao uso contínuo/)).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Propor Outras" })).toBeInTheDocument()
    expect(screen.getByText(/Propor outras troca as que estão abaixo/)).toBeInTheDocument()
    expect(decisoes()).toEqual([{ rota: "propor" }])
  })

  it("sem modelo de IA, o botão fica desabilitado e diz por quê", async () => {
    comServidor({ inicial: VAZIO, ia: false })
    abrir()
    expect(await screen.findByText(/Nenhum modelo de IA configurado/)).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Propor Alternativas com IA" })).toHaveAccessibleDescription(
      /Nenhum modelo de IA configurado/,
    )
  })

  it("aceita a proposta como veio, sem marcar a solução escolhida", async () => {
    comServidor()
    abrir()
    await userEvent.click(within(await quadro("Compra")).getByRole("button", { name: "Aceitar Compra" }))
    await waitFor(() => expect(toast).toHaveBeenCalledWith("Alternativa levada ao levantamento de mercado."))
    await waitFor(() => expect(screen.queryByRole("group", { name: "Compra" })).not.toBeInTheDocument())
    expect(decisoes()[0]?.rota).toBe("aceitar p1")
    expect(decisoes()[0]?.corpo).toMatchObject({
      name: "Compra",
      description: COMPRA.description,
      advantages: COMPRA.advantages,
      disadvantages: COMPRA.disadvantages,
      sourceReference: COMPRA.sourceReference,
    })
    expect(decisoes()[0]?.corpo).not.toMatchObject({ selected: true })
  })

  it("leva o que o servidor ajustou, e exige nome e descrição", async () => {
    comServidor()
    abrir()
    const locacao = await quadro("Locação")
    await userEvent.click(within(locacao).getByRole("button", { name: /Editar Antes de Aceitar/ }))
    const campo = (nome: RegExp) => within(locacao).getByRole("textbox", { name: nome })

    await userEvent.clear(campo(/Nome da alternativa/))
    const aceitar = within(locacao).getByRole("button", { name: /^Aceitar/ })
    expect(aceitar).toBeDisabled()
    expect(aceitar).toHaveAccessibleDescription("Informe o nome e a descrição para aceitar.")

    await userEvent.type(campo(/Nome da alternativa/), "Locação anual")
    await userEvent.type(campo(/Descrição da solução/), " Com motorista.")
    await userEvent.type(campo(/Vantagens/), "Sem imobilizar recurso")
    await userEvent.type(campo(/Limitações/), "Custo recorrente")
    await userEvent.type(campo(/Fonte/), "Consulta a fornecedor")
    await userEvent.click(aceitar)
    await waitFor(() => expect(decisoes()).toHaveLength(1))
    expect(decisoes()[0]).toMatchObject({
      rota: "aceitar p2",
      corpo: {
        name: "Locação anual",
        description: "Uso dos veículos por prazo certo. Com motorista.",
        advantages: "Sem imobilizar recurso",
        disadvantages: "Custo recorrente",
        sourceReference: "Consulta a fornecedor",
      },
    })
  })

  it("cancelar a edição volta ao texto proposto", async () => {
    comServidor()
    abrir()
    const compra = await quadro("Compra")
    await userEvent.click(within(compra).getByRole("button", { name: /Editar Antes de Aceitar/ }))
    await userEvent.type(within(compra).getByRole("textbox", { name: /Nome da alternativa/ }), " parcelada")
    await userEvent.click(within(compra).getByRole("button", { name: /Cancelar Edição/ }))
    expect(within(compra).getByText(COMPRA.description)).toBeInTheDocument()
    expect(within(compra).queryByText(/parcelada/)).not.toBeInTheDocument()
  })

  it("descarta só a proposta indicada", async () => {
    comServidor()
    abrir()
    await userEvent.click(within(await quadro("Locação")).getByRole("button", { name: "Descartar Locação" }))
    await waitFor(() => expect(toast).toHaveBeenCalledWith("Proposta descartada."))
    await waitFor(() => expect(screen.queryByRole("group", { name: "Locação" })).not.toBeInTheDocument())
    expect(screen.getByRole("group", { name: "Compra" })).toBeInTheDocument()
    expect(decisoes()).toEqual([{ rota: "descartar p2" }])
  })

  it.each([
    ["aceitar", "accept", "Aceitar Compra"],
    ["descartar", "discard", "Descartar Compra"],
  ])("quando não dá para %s, diz o motivo e recarrega a lista", async (_acao, rota, botao) => {
    comServidor()
    servidor.use(
      http.post(`${base}/:proposta/${rota}`, () =>
        HttpResponse.json({ detail: "Esta proposta já foi decidida." }, { status: 400 }),
      ),
    )
    abrir()
    await userEvent.click(await screen.findByRole("button", { name: botao }))
    await waitFor(() => expect(toast).toHaveBeenCalledWith("Esta proposta já foi decidida."))
    await waitFor(() => expect(chamadas.filter(({ rota: r }) => r === "listar")).toHaveLength(2))
  })

  it("quando a IA falha, a mensagem do servidor aparece; no limite do plano, não há segundo aviso", async () => {
    comServidor({ inicial: VAZIO })
    servidor.use(http.post(base, () => HttpResponse.json({ detail: "A IA não devolveu alternativas." }, { status: 502 })))
    abrir()
    const botao = await screen.findByRole("button", { name: "Propor Alternativas com IA" })
    await waitFor(() => expect(botao).toBeEnabled())
    await userEvent.click(botao)
    await waitFor(() => expect(toast).toHaveBeenCalledWith("A IA não devolveu alternativas."))

    servidor.use(
      http.post(base, () => HttpResponse.json({ detail: "Limite atingido.", code: "AI_BUDGET_EXHAUSTED" }, { status: 402 })),
    )
    await userEvent.click(botao)
    await waitFor(() => expect(botao).toBeEnabled())
    expect(toast).toHaveBeenCalledTimes(1)
  })

  it("avisa quando não consegue carregar as propostas", async () => {
    comServidor()
    servidor.use(http.get(base, () => HttpResponse.json({}, { status: 400 })))
    abrir()
    expect(await screen.findByRole("alert")).toHaveTextContent("Não foi possível carregar as propostas")
  })

  it("no processo encerrado, o quadro não aparece", async () => {
    comServidor({ encerrado: true })
    abrir()
    await waitFor(() =>
      expect(screen.queryByRole("heading", { name: "Alternativas Propostas pela IA" })).not.toBeInTheDocument(),
    )
  })
})
