import { HttpResponse, http } from "msw"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { PainelAlternativasMercado } from "@/components/documentos/painel-alternativas-mercado"
import { problema, processoApi } from "@/lib/teste/fixtures-api"
import { urlDaApi } from "@/lib/teste/handlers"
import { renderizar, screen, userEvent, waitFor, within } from "@/lib/teste/renderizar"
import { servidor } from "@/lib/teste/servidor-msw"

const { toast } = vi.hoisted(() => ({ toast: vi.fn() }))
vi.mock("@/components/shared/providers", () => ({ useToast: () => toast }))

/** As contratações ligadas a cada alternativa do estudo de mercado, com a faixa de preço (§189). */
const RAIZ = `${urlDaApi}/procurement-processes/:id`
const PAPEL = { id: "papel", description: "Papel A4", unit: "Resma", total: 100, summable: true, byDepartment: [] }
const CANETA = { ...PAPEL, id: "caneta", description: "Caneta", unit: "Unidade" }
const LAPIS = { ...PAPEL, id: "lapis", description: "Lápis", unit: "Unidade" }
const ALTERNATIVA = { id: "alt-1", name: "Compra", description: "Comprar o papel.", selected: false, items: [] }

const compra = (numero: number, extras: object = {}) => ({
  id: `lig-${numero}`, itemId: "papel", item: "Papel A4", recordId: `11320964000133-1-00005${numero}/2026#1#1`,
  purchaseControlNumber: `11320964000133-1-00005${numero}/2026`,
  purchaseLink: `https://pncp.gov.br/app/editais/11320964000133/2026/5${numero}`,
  buyerName: `MUNICIPIO ${numero}`, city: "Teste", uf: "PE", description: "PAPEL SULFITE A4, 75 G", unit: "Resma",
  unitPrice: 20 + numero, resultDate: "2026-06-20", situation: "VALID", outOfDemand: false, ...extras,
})
const faixa = (extras: object = {}) => ({ itemId: "papel", item: "Papel A4", unit: "Resma", lowest: 21, highest: 24.9, count: 2, ...extras })

const estado = { precos: {} as { purchases: object[]; ranges: object[]; amountsHidden: boolean } }

function comAlternativa(purchases: object[], ranges: object[] = [], extras: { amountsHidden?: boolean; alternativa?: object } = {}) {
  estado.precos = { purchases, ranges, amountsHidden: extras.amountsHidden ?? false }
  servidor.use(
    http.get(`${RAIZ}/market-alternatives`, () => HttpResponse.json([{ ...ALTERNATIVA, ...extras.alternativa }])),
    http.get(`${RAIZ}/alternative-prices`, () => HttpResponse.json([{ alternativeId: "alt-1", ...estado.precos }])),
  )
  renderizar(<PainelAlternativasMercado processoId="processo" />)
}

const bloco = async () => within(await screen.findByRole("region", { name: "Contratações Ligadas a Compra" }))

beforeEach(() => toast.mockClear())

describe("ver as contratações da alternativa", () => {
  it("mostra a faixa por item e unidade, e de cada contratação o órgão, o preço, a data e a situação", async () => {
    comAlternativa(
      [
        compra(1),
        compra(2, { situation: "NOT_INFORMED" }),
        compra(3, { situation: "NO_LONGER_VALID", city: undefined, purchaseLink: "javascript:alert(1)" }),
      ],
      [faixa(), faixa({ unit: "Caixa", lowest: 200, highest: 200, count: 1 })],
    )
    const quadro = await bloco()
    const faixas = within(quadro.getByRole("list", { name: "Faixa de Preço" })).getAllByRole("listitem")
    expect(faixas[0]).toHaveTextContent(/^Papel A4, por Resma: R\$\s21,00 a R\$\s24,90 · 2 contratações$/)
    expect(faixas[1]).toHaveTextContent(/^Papel A4, por Caixa: R\$\s200,00 · 1 contratação$/)

    const [primeira, segunda, terceira] = within(quadro.getByRole("list", { name: "Contratações" })).getAllByRole("listitem")
    expect(primeira).toHaveTextContent(/R\$\s21,00 por Resma/)
    expect(primeira).toHaveTextContent("MUNICIPIO 1 (Teste/PE) · resultado em 20/06/2026")
    expect(primeira).toHaveTextContent("Válida no PNCP")
    expect(within(primeira!).getByRole("link", { name: "Ver a compra de MUNICIPIO 1 (abre em outra aba)" })).toHaveAttribute(
      "href", "https://pncp.gov.br/app/editais/11320964000133/2026/51",
    )
    expect(segunda).toHaveTextContent("O PNCP não respondeu: confira")
    expect(terceira).toHaveTextContent("Não vale mais, fora da faixa")
    expect(terceira).toHaveTextContent("MUNICIPIO 3 (PE)")
    expect(within(terceira!).queryByRole("link")).not.toBeInTheDocument()
  })

  it("a contratação de item que saiu da demanda continua na lista e diz que está fora da faixa", async () => {
    comAlternativa([compra(1, { outOfDemand: true }), compra(2)], [faixa({ lowest: 22, highest: 22, count: 1 })])
    const [fora, dentro] = within((await bloco()).getByRole("list", { name: "Contratações" })).getAllByRole("listitem")
    expect(fora).toHaveTextContent("Item fora da demanda, fora da faixa")
    expect(within(fora!).getByRole("button", { name: /^Desligar/ })).toBeEnabled()
    expect(dentro).not.toHaveTextContent("fora da faixa")
  })

  it("a situação antiga e a que a tela não conhece são para conferir", async () => {
    comAlternativa([compra(1, { situation: "NOT_RECORDED" }), compra(2, { situation: "NOVA" })])
    expect((await bloco()).getAllByText("Situação a conferir")).toHaveLength(2)
  })

  it("com o orçamento sigiloso não mostra preço nem faixa, e diz por quê", async () => {
    comAlternativa([compra(1, { unitPrice: undefined })], [faixa({ lowest: undefined, highest: undefined })], { amountsHidden: true })
    const quadro = await bloco()
    expect(quadro.getByText("Orçamento sigiloso: os preços não aparecem aqui nem no documento.")).toBeInTheDocument()
    expect(quadro.queryByText(/R\$/)).not.toBeInTheDocument()
    expect(quadro.queryByRole("list", { name: "Faixa de Preço" })).not.toBeInTheDocument()
    expect(quadro.getByText(/^MUNICIPIO 1 \(Teste/)).toBeInTheDocument()
  })

  it("a compra de origem entra na conta da faixa e não se desliga; as outras ficam atrás de Mostrar Todas", async () => {
    comAlternativa([compra(0, { id: undefined }), compra(1), compra(2), compra(3), compra(4)], [faixa({ count: 5 })])
    const quadro = await bloco()
    const lista = quadro.getByRole("list", { name: "Contratações" })
    expect(within(lista).getAllByRole("listitem")).toHaveLength(3)
    const [origem] = within(lista).getAllByRole("listitem")
    expect(origem).toHaveTextContent("Compra de Origem")
    expect(within(origem!).queryByRole("button")).not.toBeInTheDocument()
    await userEvent.click(quadro.getByRole("button", { name: "Mostrar Todas (5)" }))
    expect(within(lista).getAllByRole("listitem")).toHaveLength(5)
  })

  function comOrigem() {
    const link = "https://pncp.gov.br/app/editais/11320964000133/2026/50"
    servidor.use(
      http.get(`${RAIZ}/alternative-sources`, () =>
        HttpResponse.json([{
          alternativeId: "alt-1", kind: "PREVIOUS_PURCHASE", purchaseControlNumber: "c", buyerName: "MUNICIPIO 0", purchaseLink: link,
          checkStatus: "CONFIRMED", notices: [],
          items: [{ itemId: "papel", recordId: "r", description: "PAPEL SULFITE A4", unit: "Resma", unitPrice: 20, registeredQuantity: 180 }],
        }]),
      ),
    )
  }

  it("com o quadro da origem na tela, a compra de origem não se repete, e a faixa diz que a conta", async () => {
    comOrigem()
    comAlternativa([compra(0, { id: undefined }), compra(1)], [faixa({ lowest: 20, highest: 21 })])
    expect(await screen.findByRole("link", { name: /Ver a compra de MUNICIPIO 0/ })).toBeInTheDocument()
    const quadro = await bloco()
    await waitFor(() => expect(within(quadro.getByRole("list", { name: "Contratações" })).getAllByRole("listitem")).toHaveLength(1))
    expect(quadro.getByRole("list", { name: "Faixa de Preço" })).toHaveTextContent("2 contratações, com a de origem")
  })

  it("com o orçamento sigiloso o quadro da origem também sai sem o preço", async () => {
    comOrigem()
    comAlternativa([compra(0, { id: undefined, unitPrice: undefined }), compra(1, { unitPrice: undefined })], [], { amountsHidden: true })
    await bloco()
    const origem = (await screen.findByText("PAPEL SULFITE A4")).closest("li")!
    await waitFor(() => expect(origem).toHaveTextContent(/^PAPEL SULFITE A4: por Resma · quantidade 180$/))
    expect(screen.queryByText(/R\$/)).not.toBeInTheDocument()
  })

  it("sem contratação mostra só o botão de ligar", async () => {
    comAlternativa([])
    const quadro = await bloco()
    expect(quadro.queryByRole("list")).not.toBeInTheDocument()
    expect(quadro.getByRole("button", { name: "Ligar Contratação a Compra" })).toBeInTheDocument()
  })

  it("a leitura que falha avisa e não derruba as alternativas", async () => {
    servidor.use(
      http.get(`${RAIZ}/market-alternatives`, () => HttpResponse.json([ALTERNATIVA])),
      http.get(`${RAIZ}/alternative-prices`, () => HttpResponse.json({ status: 500 }, { status: 500 })),
    )
    renderizar(<PainelAlternativasMercado processoId="processo" />)
    expect(
      await screen.findByText("Não foi possível carregar as contratações ligadas. Recarregue a página.", {}, { timeout: 5000 }),
    ).toBeInTheDocument()
    expect(screen.getByText("Comprar o papel.")).toBeInTheDocument()
  })

  it("com o processo encerrado só mostra", async () => {
    servidor.use(http.get(RAIZ, () => HttpResponse.json({ ...processoApi, closedAt: "2026-12-20T12:00:00Z", closed: true })))
    comAlternativa([compra(1)], [faixa({ count: 1 })])
    const quadro = await bloco()
    expect(quadro.getByText(/^MUNICIPIO 1 \(Teste/)).toBeInTheDocument()
    await waitFor(() => expect(quadro.queryByRole("button")).not.toBeInTheDocument())
  })
})

describe("desligar", () => {
  it("tira a contratação da lista, avisa e devolve o foco ao quadro", async () => {
    comAlternativa([compra(1), compra(2)], [faixa()])
    const pedidos: string[] = []
    servidor.use(
      http.delete(`${RAIZ}/market-alternatives/:alt/purchases/:ligacao`, ({ params }) => {
        pedidos.push(`${String(params.alt)}/${String(params.ligacao)}`)
        estado.precos = { ...estado.precos, purchases: [compra(2)], ranges: [] }
        return new HttpResponse(null, { status: 204 })
      }),
    )
    const quadro = await bloco()
    await userEvent.click(quadro.getByRole("button", { name: "Desligar a contratação de MUNICIPIO 1" }))
    await waitFor(() => expect(quadro.queryByText(/MUNICIPIO 1/)).not.toBeInTheDocument())
    expect(pedidos).toEqual(["alt-1/lig-1"])
    expect(toast).toHaveBeenCalledWith("Contratação desligada.")
    expect(screen.getByRole("region", { name: "Contratações Ligadas a Compra" })).toHaveFocus()
  })

  it("a recusa mostra o motivo do servidor", async () => {
    comAlternativa([compra(1)])
    servidor.use(
      http.delete(`${RAIZ}/market-alternatives/:alt/purchases/:ligacao`, () =>
        HttpResponse.json(problema(400, "O processo está encerrado."), { status: 400 }),
      ),
    )
    await userEvent.click((await bloco()).getByRole("button", { name: /^Desligar/ }))
    await waitFor(() => expect(toast).toHaveBeenCalledWith("O processo está encerrado."))
  })
})

describe("ligar pela busca de compras semelhantes", () => {
  const candidato = (numero: number, extras: object = {}) => ({
    recordId: `27142058000126-1-000321/2026#${numero}#1`, controlNumber: "27142058000126-1-000321/2026", itemNumber: numero,
    publicLink: "https://pncp.gov.br/app/editais/27142058000126/2026/321", description: "PAPEL SULFITE", sourceUnit: "Resma",
    quantity: 20, sourcePrice: 30 + numero, unitPrice: 30 + numero, purchaseDate: "2026-10-02", resultDate: "2026-11-10",
    buyerName: `ORGAO ${numero}`, buyerUf: "ES", buyerCity: "Vila Velha", catalogKind: "MATERIAL", matchedTerms: 2,
    marks: [], blockers: [], importable: true, alreadyImported: false, ...extras,
  })

  function comBusca(candidatos: object[], itens: object = { items: [PAPEL], pricedItems: [PAPEL] }) {
    const buscas: { item: string; texto: string | null; escopo: string | null }[] = []
    servidor.use(
      http.get(`${RAIZ}/demand-consolidation`, () => HttpResponse.json({ incongruences: [], ...itens })),
      http.get(`${RAIZ}/price-quotes`, () => HttpResponse.json([])),
      http.get(`${urlDaApi}/price-search/reference-city`, () => HttpResponse.json({})),
      // A rota da alternativa: a dos preços registraria a busca na pesquisa, e aqui falharia por não existir.
      http.get(`${RAIZ}/market-alternatives/alt-1/purchase-candidates`, ({ request }) => {
        const filtros = new URL(request.url).searchParams
        const item = String(filtros.get("itemId"))
        buscas.push({ item, texto: filtros.get("query"), escopo: filtros.get("scope") })
        return HttpResponse.json({
          item: { id: item, description: "Papel A4", unit: "Resma" }, query: "Papel A4", terms: ["papel", "a4"],
          termsRequired: 2, from: "2025-12-24", to: "2026-12-24", triageAvailable: true,
          index: { state: "READY", loadedThrough: "2026-12-23" }, totalCandidates: candidatos.length, candidates: candidatos,
        })
      }),
    )
    return buscas
  }

  /** A rota de ligar: guarda o pedido e passa a devolver a contratação ligada. */
  function comLigacao(status = 201) {
    const corpos: unknown[] = []
    servidor.use(
      http.post(`${RAIZ}/market-alternatives/:alt/purchases`, async ({ request, params }) => {
        const corpo = (await request.json()) as { itemId: string; recordId: string }
        corpos.push([params.alt, corpo])
        estado.precos = { ...estado.precos, purchases: [compra(1, corpo)] }
        return HttpResponse.json({ alternativeId: "alt-1", ...estado.precos }, { status })
      }),
    )
    return corpos
  }

  it("busca em todas as compras, liga a escolhida e a marca como já ligada, sem importar preço", async () => {
    comAlternativa([])
    const buscas = comBusca([
      candidato(1, { marks: ["UNIT_DIFFERS_FROM_ITEM"] }),
      candidato(2, { blockers: ["ALREADY_IMPORTED"], importable: false }),
    ])
    const corpos = comLigacao()
    await userEvent.click((await bloco()).getByRole("button", { name: "Ligar Contratação a Compra" }))

    const busca = within(await screen.findByRole("region", { name: "Buscar Contratações para Ligar" }))
    expect(busca.queryByRole("button", { name: "Pelo Código, no Compras.gov.br" })).not.toBeInTheDocument()
    await waitFor(() => expect(busca.getByRole("textbox", { name: "Texto da Busca" })).toHaveValue("Papel A4"))
    await userEvent.click(busca.getByRole("button", { name: "Buscar" }))

    const ligar = await busca.findByRole("button", { name: /^Ligar a contratação de R\$\s31,00 de ORGAO 1/ })
    expect(busca.getByRole("button", { name: /^Ligar a contratação de R\$\s32,00/ })).toBeEnabled()
    expect(busca.queryByRole("checkbox")).not.toBeInTheDocument()
    // A faixa é por unidade: a que difere da do item não é problema aqui.
    expect(busca.queryByText("Unidade diferente da do item")).not.toBeInTheDocument()
    expect(busca.queryByRole("button", { name: /^Importar/ })).not.toBeInTheDocument()
    expect(buscas).toEqual([{ item: "papel", texto: "Papel A4", escopo: null }])

    await userEvent.click(ligar)
    expect((await busca.findByText("Já Ligada")).closest("li")).toHaveFocus()
    expect(corpos).toEqual([["alt-1", { itemId: "papel", recordId: "27142058000126-1-000321/2026#1#1" }]])
    expect(toast).toHaveBeenCalledWith("Contratação ligada a Compra.")
    expect((await bloco()).getByText(/^MUNICIPIO 1 \(Teste/)).toBeInTheDocument()

    await userEvent.click(busca.getByRole("button", { name: "Fechar" }))
    expect(screen.queryByRole("region", { name: "Buscar Contratações para Ligar" })).not.toBeInTheDocument()
  })

  it("oferece os itens da alternativa, os que se cotam e os da demanda, e busca pelo escolhido", async () => {
    const semItens = { quantity: 9000, replaces: [], warnings: [], assumptions: [] }
    comAlternativa([], [], { alternativa: { items: [{ id: "impressao", description: "Impressão sob demanda", unit: "Página", ...semItens }] } })
    // A solução escolhida é outra e trocou a caneta do DFD: nem ela nem a impressão se cotam agora.
    const buscas = comBusca([candidato(1)], { items: [PAPEL, CANETA], pricedItems: [PAPEL, LAPIS] })
    const corpos = comLigacao()
    await userEvent.click((await bloco()).getByRole("button", { name: "Ligar Contratação a Compra" }))
    const busca = within(await screen.findByRole("region", { name: "Buscar Contratações para Ligar" }))
    await userEvent.click(busca.getByRole("button", { name: "Item Pesquisado" }))
    expect(screen.getAllByRole("option").map((opcao) => opcao.textContent)).toEqual([
      "Impressão sob demanda · Página", "Papel A4 · Resma", "Lápis · Unidade", "Caneta · Unidade",
    ])
    await userEvent.click(screen.getByRole("option", { name: "Impressão sob demanda · Página" }))
    await userEvent.click(busca.getByRole("button", { name: "Buscar" }))
    await userEvent.click(await busca.findByRole("button", { name: /^Ligar a contratação/ }))
    expect(buscas).toEqual([{ item: "impressao", texto: "Impressão sob demanda", escopo: null }])
    await waitFor(() => expect(corpos).toEqual([["alt-1", { itemId: "impressao", recordId: "27142058000126-1-000321/2026#1#1" }]]))
  })

  it("com o orçamento sigiloso a busca também não mostra preço, nem no nome do botão", async () => {
    comAlternativa([], [], { amountsHidden: true })
    comBusca([candidato(1, { estimatedUnitPrice: 90, marks: ["PRICE_FAR_FROM_ESTIMATE"] })])
    await userEvent.click((await bloco()).getByRole("button", { name: "Ligar Contratação a Compra" }))
    const busca = within(await screen.findByRole("region", { name: "Buscar Contratações para Ligar" }))
    expect(
      busca.getByText("Compras de todo o país publicadas no PNCP. Orçamento sigiloso: os preços não aparecem aqui."),
    ).toBeInTheDocument()
    await waitFor(() => expect(busca.getByRole("textbox", { name: "Texto da Busca" })).toHaveValue("Papel A4"))
    await userEvent.click(busca.getByRole("button", { name: "Buscar" }))

    const ligar = await busca.findByRole("button", { name: "Ligar a contratação de ORGAO 1 (Vila Velha/ES): PAPEL SULFITE" })
    expect(ligar.closest("li")).toHaveTextContent("por Resma")
    expect(busca.queryByText(/R\$/)).not.toBeInTheDocument()
  })

  it("a recusa mostra o motivo e deixa tentar de novo", async () => {
    comAlternativa([])
    comBusca([candidato(1)])
    servidor.use(
      http.post(`${RAIZ}/market-alternatives/:alt/purchases`, () =>
        HttpResponse.json(problema(400, "A compra foi revogada, segundo o PNCP."), { status: 400 }),
      ),
    )
    await userEvent.click((await bloco()).getByRole("button", { name: "Ligar Contratação a Compra" }))
    const busca = within(await screen.findByRole("region", { name: "Buscar Contratações para Ligar" }))
    await waitFor(() => expect(busca.getByRole("textbox", { name: "Texto da Busca" })).toHaveValue("Papel A4"))
    await userEvent.click(busca.getByRole("button", { name: "Buscar" }))
    await userEvent.click(await busca.findByRole("button", { name: /^Ligar a contratação/ }))
    await waitFor(() => expect(toast).toHaveBeenCalledWith("A compra foi revogada, segundo o PNCP."))
    expect(busca.getByRole("button", { name: /^Ligar a contratação/ })).toBeEnabled()
  })
})
