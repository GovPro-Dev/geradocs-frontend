import { HttpResponse, http } from "msw"
import { describe, expect, it, vi } from "vitest"

import NovoProcesso from "@/app/(app)/processos/novo/page"
import { processoApi, sessaoServidor } from "@/lib/teste/fixtures-api"
import { semCaminhos, urlDaApi } from "@/lib/teste/handlers"
import { fireEvent, renderizar, screen, userEvent, waitFor, within } from "@/lib/teste/renderizar"
import { servidor } from "@/lib/teste/servidor-msw"

/** O processo novo começa pela necessidade, e as regras dizem que caminhos cabem (decisão 206; ADR-197 do back-end). */
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }))

const UNIDADE = "3f2b1a00-1111-4222-8333-444455557777"

const caminho = (modality: string, status: string, reason: string, conditions: string[] = []) => ({
  modality,
  status,
  reason,
  legalBasis: `Base de ${modality}`,
  conditions,
})

const COMPRA = {
  ...semCaminhos,
  kind: "PURCHASE",
  kindSuggested: true,
  questions: [
    { code: "USUAL_STANDARD", text: "Usual?" },
    { code: "SOLE_SUPPLIER", text: "Único?" },
    { code: "YEAR_SPEND", text: "Gasto?" },
  ],
  paths: [
    caminho("ELECTRONIC_AUCTION", "APPLICABLE", "É o caminho dos bens comuns."),
    caminho("COMPETITION", "NOT_APPLICABLE", "Bem comum vai a pregão."),
    caminho("AUCTION", "NOT_APPLICABLE", "Serve para vender bens."),
    caminho("DIRECT_AWARD_ARTICLE_75", "MISSING_INFORMATION", "Falta o gasto do exercício."),
    caminho("SOLE_SOURCE", "CONDITIONAL", "Cabe com prova.", ["Junte o atestado de exclusividade."]),
  ],
  checks: ["Verifique se uma ata vigente já atende."],
  recommended: "ELECTRONIC_AUCTION",
}

type Corpo = Record<string, unknown>

/** Responde à análise com o que `responder` disser, e guarda cada pedido. */
function comAnalise(responder: (corpo: Corpo) => object = () => COMPRA) {
  const pedidos: Corpo[] = []
  servidor.use(
    http.get(`${urlDaApi}/organizations/:id`, () => HttpResponse.json({ ...sessaoServidor.organization, version: 1 })),
    http.get(`${urlDaApi}/organizations/:id/departments`, () =>
      HttpResponse.json([
        {
          id: UNIDADE,
          name: "Secretaria de Saúde",
          organizationId: sessaoServidor.organization.id,
          acronym: null,
          active: true,
          version: 0,
        },
      ]),
    ),
    http.post(`${urlDaApi}/procurement-paths`, async ({ request }) => {
      const corpo = (await request.json()) as Corpo
      pedidos.push(corpo)
      return HttpResponse.json(responder(corpo))
    }),
  )
  return pedidos
}

const escrever = (campo: HTMLElement, texto: string) => fireEvent.change(campo, { target: { value: texto } })
const necessidade = () => screen.getByPlaceholderText(/precisa de 3 veículos/)
const continuar = () => screen.getByRole("button", { name: /Continuar/ })

async function analisar(texto: string) {
  renderizar(<NovoProcesso />)
  await screen.findByRole("heading", { name: "O Que o Órgão Precisa?" })
  escrever(necessidade(), texto)
  await userEvent.click(screen.getByRole("button", { name: "Ver o Caminho" }))
  return screen.findByRole("region", { name: "Caminho Indicado" })
}

const verOutros = async () => {
  await userEvent.click(await screen.findByRole("button", { name: "Ver Outros Caminhos" }))
  return screen.findByRole("region", { name: "Caminhos Possíveis" })
}

/** As regras não reconhecem, e quem responde é a rota do tipo. */
const comTipo = (kind: string | null, source: string) =>
  servidor.use(
    http.post(`${urlDaApi}/procurement-paths/kind-suggestion`, () => HttpResponse.json({ kind, source })),
  )

async function escolher(rotulo: string, opcao: string) {
  await userEvent.click(screen.getByRole("button", { name: rotulo }))
  await userEvent.click(await screen.findByRole("option", { name: opcao }))
}

describe("novo processo: a necessidade antes da modalidade", () => {
  it("mostra um caminho com o motivo e um botão, e o resto fica em Ver Outros Caminhos", async () => {
    comAnalise()
    const indicado = await analisar("Veículos para a saúde")
    expect(indicado).toHaveTextContent("Pregão Eletrônico")
    expect(indicado).toHaveTextContent("É o caminho dos bens comuns.")
    expect(indicado).not.toHaveTextContent("Base de")
    expect(screen.queryByRole("region", { name: "Caminhos Possíveis" })).not.toBeInTheDocument()
    // Um botão só para seguir.
    expect(screen.queryByRole("button", { name: /Continuar/ })).not.toBeInTheDocument()

    await userEvent.click(within(indicado).getByRole("button", { name: /Seguir por Este Caminho/ }))
    // O passo seguinte já vem preenchido, e a única secretaria também.
    expect(screen.getByPlaceholderText(/Aquisição de 150 microcomputadores/)).toHaveValue("Veículos para a saúde")
    expect(screen.getByPlaceholderText(/Modernização dos laboratórios/)).toHaveValue("Veículos para a saúde")
    expect(screen.getByRole("radio", { name: "Bens" })).toBeChecked()
    expect(screen.getByRole("button", { name: /Secretaria requisitante/ })).toHaveTextContent("Secretaria de Saúde")
    expect(continuar()).toBeEnabled()
  })

  it("cria o processo simples em quatro cliques com uma secretaria só, e o texto novo refaz o que veio dele", async () => {
    comAnalise()
    let criado: Corpo = {}
    servidor.use(
      http.post(`${urlDaApi}/procurement-processes`, async ({ request }) => {
        criado = JSON.parse(await ((await request.formData()).get("dados") as Blob).text()) as Corpo
        return HttpResponse.json(processoApi, { status: 201 })
      }),
    )
    await analisar("Cadeiras por R$ 50 mil")
    await userEvent.click(screen.getByRole("button", { name: /Seguir por Este Caminho/ }))
    await userEvent.click(screen.getByRole("button", { name: "Voltar" }))
    escrever(necessidade(), "Mesas por R$ 30 mil")
    // Texto novo é pedido novo: o caminho do anterior sai da tela.
    expect(screen.queryByRole("region", { name: "Caminho Indicado" })).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole("button", { name: "Ver o Caminho" }))
    await userEvent.click(await screen.findByRole("button", { name: /Seguir por Este Caminho/ }))
    await userEvent.click(continuar())
    await userEvent.click(await screen.findByRole("button", { name: /Criar Processo/ }))
    await waitFor(() => expect(criado.objectDescription).toBe("Mesas por R$ 30 mil"))
    expect(criado).toMatchObject({ estimatedValue: 30000, objectNature: "GOODS", modality: "ELECTRONIC_AUCTION" })
  })

  it("a IA propõe o tipo, e o caminho só aparece depois que o servidor confirma", async () => {
    const pedidos = comAnalise((corpo) => (corpo.kind ? { ...COMPRA, kind: corpo.kind } : semCaminhos))
    comTipo("PURCHASE", "AI")
    renderizar(<NovoProcesso />)
    await screen.findByRole("heading", { name: "O Que o Órgão Precisa?" })
    escrever(necessidade(), "Os alunos sentam no chão")
    await userEvent.click(screen.getByRole("button", { name: "Ver o Caminho" }))
    const confirmar = await screen.findByRole("region", { name: "Confirme o Tipo da Demanda" })
    expect(confirmar).toHaveTextContent("Compra de bens")
    expect(screen.queryByRole("region", { name: "Caminho Indicado" })).not.toBeInTheDocument()

    await userEvent.click(within(confirmar).getByRole("button", { name: "Sim, É Isso" }))
    expect(await screen.findByRole("region", { name: "Caminho Indicado" })).toBeInTheDocument()
    expect(pedidos.at(-1)).toMatchObject({ kind: "PURCHASE" })
  })

  it("a proposta recusada abre a lista curta, com os outros tipos num botão", async () => {
    comAnalise((corpo) => (corpo.kind ? { ...COMPRA, kind: corpo.kind } : semCaminhos))
    comTipo("PURCHASE", "AI")
    renderizar(<NovoProcesso />)
    await screen.findByRole("heading", { name: "O Que o Órgão Precisa?" })
    escrever(necessidade(), "Os carros velhos do pátio")
    await userEvent.click(screen.getByRole("button", { name: "Ver o Caminho" }))
    await userEvent.click(await screen.findByRole("button", { name: "Não, Escolher Outro" }))
    const lista = screen.getByRole("region", { name: "Escolha o Tipo da Demanda" })
    expect(within(lista).queryByRole("button", { name: /Venda ou outra/ })).not.toBeInTheDocument()
    await userEvent.click(within(lista).getByRole("button", { name: "Ver Outros Tipos" }))
    await userEvent.click(within(lista).getByRole("button", { name: /Venda ou outra/ }))
    expect(await screen.findByText("Venda ou outra alienação de bens do órgão")).toBeInTheDocument()
    expect(screen.queryByRole("region", { name: "Escolha o Tipo da Demanda" })).not.toBeInTheDocument()
  })

  it("a rota do tipo fora do ar não trava: valem as regras", async () => {
    comAnalise()
    servidor.use(
      http.post(`${urlDaApi}/procurement-paths/kind-suggestion`, () => HttpResponse.json({}, { status: 500 })),
    )
    expect(await analisar("Cadeiras")).toBeInTheDocument()
  })

  it("os outros caminhos trazem os três grupos, os artigos, as condições e as conferências", async () => {
    comAnalise()
    await analisar("Veículos para a saúde")
    const possiveis = await verOutros()

    expect(within(possiveis).getByRole("button", { name: /Pregão Eletrônico/ })).toHaveTextContent(
      "É o caminho dos bens comuns. Base de ELECTRONIC_AUCTION.",
    )
    const condicao = screen.getByRole("region", { name: "Caminhos com Condição" })
    expect(within(condicao).getAllByRole("button")).toHaveLength(2)
    expect(within(condicao).getByText("Junte o atestado de exclusividade.")).toBeInTheDocument()
    const inadequados = screen.getByRole("region", { name: "Caminhos Inadequados" })
    expect(within(inadequados).getAllByRole("button")).toHaveLength(2)
    expect(screen.getByText("Verifique se uma ata vigente já atende.")).toBeInTheDocument()

    // Outro caminho escolhido fica à vista, com o Continuar de sempre.
    await userEvent.click(within(condicao).getByRole("button", { name: /Inexigibilidade/ }))
    expect(continuar()).toBeEnabled()
    await userEvent.click(screen.getByRole("button", { name: "Ocultar Outros Caminhos" }))
    expect(screen.queryByRole("region", { name: "Caminhos Possíveis" })).not.toBeInTheDocument()
  })

  it("cada resposta refaz a análise, com os números que o servidor informou", async () => {
    const pedidos = comAnalise((corpo) =>
      corpo.soleSupplier === undefined ? COMPRA : { ...COMPRA, questions: [], recommended: null },
    )
    await analisar("Veículos")
    expect(pedidos).toEqual([{ description: "Veículos" }])

    await userEvent.click(screen.getByRole("button", { name: "Trocar o tipo da demanda" }))
    expect(screen.getByText(/Sugerido pelo que você escreveu/)).toBeInTheDocument()
    await escolher("Tipo da demanda", "Compra de bens")
    await verOutros()
    await escolher("Especificação usual de mercado", "Sim")
    await escolher("Fornecedor único", "Não")
    const [valor, gasto] = screen.getAllByPlaceholderText("0,00")
    escrever(valor!, "20000,00")
    escrever(gasto!, "0")
    await waitFor(() =>
      expect(pedidos.at(-1)).toEqual({
        description: "Veículos",
        kind: "PURCHASE",
        usualStandard: true,
        soleSupplier: false,
        estimatedValue: 20000,
        yearSpend: 0,
      }),
    )
    // As perguntas respondidas continuam na tela, para mudar a resposta.
    expect(await screen.findByText(/Nenhum caminho pode ser indicado ainda/)).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Fornecedor único" })).toHaveTextContent("Não")
  })

  it("o fornecedor único dito no texto já vem respondido", async () => {
    comAnalise(() => ({ ...COMPRA, soleSupplier: true, questions: [] }))
    await analisar("Produto de fornecedor exclusivo")
    await verOutros()
    expect(screen.getByRole("button", { name: "Fornecedor único" })).toHaveTextContent("Sim")
  })

  it("sem tipo no texto, pede o tipo e não mostra caminho", async () => {
    comAnalise((corpo) => (corpo.kind ? COMPRA : semCaminhos))
    renderizar(<NovoProcesso />)
    await screen.findByRole("heading", { name: "O Que o Órgão Precisa?" })
    expect(screen.getByRole("button", { name: "Ver o Caminho" })).toBeDisabled()
    escrever(necessidade(), "Atender a secretaria")
    await userEvent.click(screen.getByRole("button", { name: "Ver o Caminho" }))
    const lista = await screen.findByRole("region", { name: "Escolha o Tipo da Demanda" })
    expect(screen.queryByRole("region", { name: "Caminho Indicado" })).not.toBeInTheDocument()

    await userEvent.click(within(lista).getByRole("button", { name: "Compra de bens" }))
    expect(await screen.findByRole("region", { name: "Caminho Indicado" })).toBeInTheDocument()
  })

  it("o caminho inadequado pede justificativa, que vai com o processo", async () => {
    comAnalise()
    let criado: Corpo = {}
    servidor.use(
      http.post(`${urlDaApi}/procurement-processes`, async ({ request }) => {
        criado = JSON.parse(await ((await request.formData()).get("dados") as Blob).text()) as Corpo
        return HttpResponse.json(processoApi, { status: 201 })
      }),
    )
    await analisar("Notebooks")
    await verOutros()
    await userEvent.click(screen.getByRole("button", { name: /Concorrência/ }))
    const aviso = await screen.findByRole("region", { name: "Caminho Inadequado" })
    expect(aviso).toHaveTextContent("Bem comum vai a pregão.")
    expect(continuar()).toBeDisabled()
    expect(continuar()).toHaveAccessibleDescription(/não atende a um requisito da lei/)

    escrever(within(aviso).getByRole("textbox"), " O parecer jurídico pede. ")
    await userEvent.click(continuar())
    escrever(screen.getByPlaceholderText(/Modernização dos laboratórios/), "Notebooks da saúde")
    await userEvent.click(continuar())
    await userEvent.click(await screen.findByRole("button", { name: /Criar Processo/ }))
    await waitFor(() => expect(criado.pathJustification).toBe("O parecer jurídico pede."))
  })

  it("corrigir o tipo da demanda também resolve o conflito", async () => {
    comAnalise((corpo) =>
      corpo.kind === "WORKS" ? { ...COMPRA, kind: "WORKS", paths: [caminho("COMPETITION", "APPLICABLE", "É obra.")] } : COMPRA,
    )
    renderizar(<NovoProcesso />)
    await userEvent.click(await screen.findByRole("button", { name: "Já Sei o Caminho" }))
    await userEvent.click(screen.getByRole("button", { name: /Concorrência/ }))
    escrever(necessidade(), "Escola modular")
    await screen.findByRole("region", { name: "Caminho Inadequado" })
    await escolher("Tipo da demanda", "Obra")
    await waitFor(() => expect(screen.queryByRole("region", { name: "Caminho Inadequado" })).not.toBeInTheDocument())
    expect(continuar()).toBeEnabled()
  })

  it("quem já sabe o caminho escolhe na lista, e as mesmas regras conferem depois", async () => {
    comAnalise()
    renderizar(<NovoProcesso />)
    await userEvent.click(await screen.findByRole("button", { name: "Já Sei o Caminho" }))
    await userEvent.click(screen.getByRole("button", { name: /Concorrência/ }))
    await userEvent.click(continuar())
    escrever(screen.getByPlaceholderText(/Modernização dos laboratórios/), "Notebooks da saúde")
    expect(await screen.findByRole("region", { name: "Caminho Inadequado" })).toBeInTheDocument()
  })

  it("leilão para comprar não avança nem com justificativa", async () => {
    comAnalise()
    await analisar("Aquisição de veículos")
    await verOutros()
    await userEvent.click(screen.getByRole("button", { name: /Leilão/ }))
    expect(await screen.findByText(/O leilão serve para o órgão vender bens/)).toBeInTheDocument()
    expect(screen.queryByRole("region", { name: "Caminho Inadequado" })).not.toBeInTheDocument()
    expect(continuar()).toBeDisabled()
  })

  it("sem resposta do servidor, a lista de sempre aparece e nada trava", async () => {
    comAnalise()
    servidor.use(http.post(`${urlDaApi}/procurement-paths`, () => HttpResponse.json({}, { status: 404 })))
    renderizar(<NovoProcesso />)
    await screen.findByRole("heading", { name: "O Que o Órgão Precisa?" })
    escrever(necessidade(), "Notebooks")
    await userEvent.click(screen.getByRole("button", { name: "Ver o Caminho" }))
    expect(await screen.findByText(/Não foi possível analisar os caminhos agora/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: /Concorrência/ }))
    expect(continuar()).toBeEnabled()
  })

  it("o DFD anexado preenche a necessidade vazia, e o que a pessoa escreveu fica", async () => {
    comAnalise()
    let leitura: object = {
      fileName: "dfd.pdf",
      format: "PDF",
      textAvailable: true,
      text: "DFD",
      demandObject: { value: "Aquisição de 3 ambulâncias", excerpt: "Objeto: aquisição de 3 ambulâncias" },
    }
    servidor.use(http.post(`${urlDaApi}/external-readings`, () => HttpResponse.json(leitura)))
    const { container } = renderizar(<NovoProcesso />)
    await screen.findByRole("heading", { name: "O Que o Órgão Precisa?" })
    const anexar = async (nome: string) =>
      userEvent.upload(
        container.querySelector<HTMLInputElement>('input[type="file"]')!,
        new File(["%PDF-1.7"], nome, { type: "application/pdf" }),
      )
    await anexar("dfd.pdf")
    await waitFor(() => expect(necessidade()).toHaveValue("Aquisição de 3 ambulâncias"))
    expect(screen.getByText(/O objeto do DFD está no campo acima/)).toBeInTheDocument()

    escrever(necessidade(), "")
    leitura = { fileName: "dfd.pdf", format: "PDF", textAvailable: false }
    await userEvent.click(screen.getByRole("button", { name: "Remover arquivo" }))
    await anexar("outro.pdf")
    expect(await screen.findByText(/Não achamos o objeto no DFD/)).toBeInTheDocument()
  })
})
