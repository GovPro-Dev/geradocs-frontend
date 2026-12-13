import { HttpResponse, http } from "msw"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import IncorporarProcesso from "@/app/(app)/processos/incorporar/page"
import NovoProcesso from "@/app/(app)/processos/novo/page"
import { sessaoServidor } from "@/lib/teste/fixtures-api"
import { urlDaApi } from "@/lib/teste/handlers"
import { fireEvent, renderizar, screen, userEvent, waitFor } from "@/lib/teste/renderizar"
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

const ORGANIZACAO = sessaoServidor.organization.id
const DEPARTAMENTO_ID = "02753761-6201-45f7-a9d9-2a1abf6d4f3c"

beforeEach(() => {
  push.mockReset()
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
