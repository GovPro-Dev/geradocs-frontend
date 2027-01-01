import { HttpResponse, http } from "msw"
import { beforeEach, describe, expect, it } from "vitest"

import { LevantamentoDeMercado } from "@/components/documentos/levantamento-de-mercado"
import { Providers } from "@/components/shared/providers"
import { processoApi } from "@/lib/teste/fixtures-api"
import { urlDaApi } from "@/lib/teste/handlers"
import { renderizar, screen, userEvent, waitFor, within } from "@/lib/teste/renderizar"
import { servidor } from "@/lib/teste/servidor-msw"

const RAIZ = `${urlDaApi}/procurement-processes/:id`
const alternativa = (id: string, name: string, selected = false) => ({ id, name, description: name, selected, items: [] })

let alternativas: ReturnType<typeof alternativa>[] = []
let propostas: object[] = []

beforeEach(() => {
  alternativas = []
  propostas = []
  servidor.use(
    http.get(`${RAIZ}/market-alternatives`, () => HttpResponse.json(alternativas)),
    http.get(`${RAIZ}/market-alternative-proposals`, () => HttpResponse.json({ proposals: propostas, recommendation: null })),
    http.put(`${RAIZ}/market-alternatives/:a`, ({ params }) => {
      alternativas = alternativas.map((item) => ({ ...item, selected: item.id === params.a }))
      return HttpResponse.json(alternativas[0])
    }),
  )
})

const abrir = (props: { encerrado?: boolean; temTexto?: boolean } = {}) =>
  renderizar(
    <Providers>
      <LevantamentoDeMercado processoId="processo" encerrado={props.encerrado ?? false} temTexto={props.temTexto ?? false}>
        <textarea aria-label="Texto" />
      </LevantamentoDeMercado>
    </Providers>,
  )
const passoAtual = async () =>
  within(await screen.findByRole("list", { name: "Passos do levantamento" }))
    .getAllByRole("listitem")
    .find((item) => item.getAttribute("aria-current") === "step")

describe("LevantamentoDeMercado em três passos (decisão 217)", () => {
  it("vazio, começa por levantar, com um botão de IA só, e escrever agora não é travado", async () => {
    abrir()
    expect(await passoAtual()).toHaveTextContent("Levantar as Alternativas")
    expect(screen.getAllByRole("button", { name: /IA/ })).toHaveLength(1)
    expect(screen.queryByRole("textbox", { name: "Texto" })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Escrever Agora" }))
    expect(screen.getByRole("textbox", { name: "Texto" })).toBeInTheDocument()
  })

  it("escolher a solução abre o texto, e propor outras vai para Adicionar Alternativa", async () => {
    alternativas = [alternativa("a", "Compra"), alternativa("b", "Locação")]
    abrir()
    await waitFor(async () => expect(await passoAtual()).toHaveTextContent("Escolher Uma"))
    expect(screen.getByText("2 levantadas")).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Escolher Esta Solução Compra" }))

    expect(await screen.findByRole("textbox", { name: "Texto" })).toBeInTheDocument()
    expect(await passoAtual()).toHaveTextContent("Escrever o Texto")
    expect(screen.queryByRole("region", { name: "Alternativas Propostas pela IA" })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Adicionar Alternativa" }))
    await userEvent.click(screen.getByRole("menuitem", { name: /^Pedir Propostas à IA/ }))
    expect(screen.getByRole("region", { name: "Alternativas Propostas pela IA" })).toBeInTheDocument()
  })

  it("proposta que espera resposta continua na tela depois da escolha", async () => {
    alternativas = [alternativa("a", "Compra", true)]
    propostas = [{ id: "p", name: "Locação", description: "Alugar" }]
    abrir()
    expect(await screen.findByRole("group", { name: "Locação" })).toBeInTheDocument()
    expect(screen.getByText("1 levantada")).toBeInTheDocument()
  })

  it("com texto escrito, o campo vem aberto mesmo sem alternativa", async () => {
    abrir({ temTexto: true })
    expect(screen.getByRole("textbox", { name: "Texto" })).toBeInTheDocument()
    expect(await screen.findByText("Com texto")).toBeInTheDocument()
  })

  it("se as alternativas não carregam, o texto não fica escondido", async () => {
    servidor.use(http.get(`${RAIZ}/market-alternatives`, () => HttpResponse.json({}, { status: 500 })))
    abrir()
    expect(await screen.findByRole("textbox", { name: "Texto" }, { timeout: 5000 })).toBeInTheDocument()
    expect(screen.queryByRole("list", { name: "Passos do levantamento" })).not.toBeInTheDocument()
  })

  it("no processo encerrado não há passo nem proposta, e tudo está à vista", async () => {
    servidor.use(http.get(RAIZ, () => HttpResponse.json({ ...processoApi, closedAt: "2026-12-20T12:00:00Z", closed: true })))
    alternativas = [alternativa("a", "Compra")]
    abrir({ encerrado: true })
    expect(await screen.findByText("Compra", { selector: "div" })).toBeInTheDocument()
    expect(screen.getByRole("textbox", { name: "Texto" })).toBeInTheDocument()
    expect(screen.queryByRole("list", { name: "Passos do levantamento" })).not.toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole("button")).not.toBeInTheDocument())
  })

  it("a ata anexada não se perde ao passar por outro caminho", async () => {
    abrir()
    const ir = async (nome: RegExp) => {
      await userEvent.click(await screen.findByRole("button", { name: "Adicionar Alternativa" }))
      await userEvent.click(screen.getByRole("menuitem", { name: nome }))
    }
    await ir(/^Aderir a uma Ata/)
    await userEvent.upload(
      document.querySelector("input[type=file]") as HTMLInputElement,
      new File(["%PDF-1.4"], "ata.pdf", { type: "application/pdf" }),
    )
    expect(screen.getByText("ata.pdf")).toBeVisible()
    await ir(/^Escrever por Conta Própria/)
    expect(screen.getByText("ata.pdf")).not.toBeVisible()
    await userEvent.click(screen.getByRole("button", { name: "Fechar" }))
    expect(screen.queryByRole("textbox", { name: /Nome da alternativa/ })).not.toBeInTheDocument()
    await ir(/^Aderir a uma Ata/)
    expect(screen.getByText("ata.pdf")).toBeVisible()
  })
})
