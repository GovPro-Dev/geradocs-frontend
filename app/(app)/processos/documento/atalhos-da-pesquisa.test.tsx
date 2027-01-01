import { HttpResponse, http } from "msw"
import { beforeEach, describe, expect, it, vi } from "vitest"

import EditorDocumento from "@/app/(app)/processos/documento/page"
import { achadoApi, comConferenciaDaPesquisa, conferenciaComAchadosApi } from "@/lib/teste/conferencia-da-pesquisa"
import { documentoApi, processoApi } from "@/lib/teste/fixtures-api"
import { urlDaApi } from "@/lib/teste/handlers"
import { comPedidosDeCotacao } from "@/lib/teste/pesquisa-direta"
import { comPrecoDeReferencia, itemDaReferenciaApi, referenciaApi } from "@/lib/teste/preco-de-referencia"
import { renderizar, screen, userEvent, waitFor, within } from "@/lib/teste/renderizar"
import { servidor } from "@/lib/teste/servidor-msw"

/** Da análise crítica à busca e ao pedido, dentro do editor da Cotação (§199). */
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams({ id: processoApi.id, tipo: "cotacao", secao: "4" }),
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND")
  },
}))
vi.mock("@/components/shared/providers", async (original) => ({
  ...(await original<typeof import("@/components/shared/providers")>()),
  useToast: () => vi.fn(),
}))

const BASE = `${urlDaApi}/procurement-processes/:id`
const TITULOS = ["Fontes Consultadas", "Preços Coletados", "Análise Crítica", "Preço de Referência"]
const PAPEL = { id: "item-papel-a4", description: "Papel A4", unit: "RESMA", total: 100, summable: true, byDepartment: [], catalogCode: "461819" }
const CANETA = { ...PAPEL, id: "item-caneta", description: "Caneta azul", unit: "UN", catalogCode: null }

beforeEach(() => window.sessionStorage.clear())

function abrirNaAnalise(processo: object = {}, achados: object[] = [achadoApi()]) {
  const gravacoes: Array<{ secao: string; corpo: unknown }> = []
  const documento = {
    ...documentoApi,
    documentType: "COTACAO",
    sections: TITULOS.map((title, i) => ({
      ...documentoApi.sections[0],
      sectionCode: String(i + 2),
      position: i + 2,
      title,
      content: "O texto gravado.",
      resolved: true,
    })),
  }
  servidor.use(
    http.get(BASE, () => HttpResponse.json({ ...processoApi, ...processo })),
    http.get(`${BASE}/documents/:tipo`, () => HttpResponse.json(documento)),
    http.put(`${BASE}/documents/:tipo/sections/:secao`, async ({ request, params }) => {
      gravacoes.push({ secao: String(params.secao), corpo: await request.json() })
      return HttpResponse.json(documento)
    }),
    http.get(`${BASE}/documents/:tipo/sections/:secao/ai-proposal`, () => new HttpResponse(null, { status: 204 })),
    http.get(`${BASE}/documentary-base`, () => HttpResponse.json({ documents: [], token: "vazia", acknowledgementRequired: false })),
    http.get(`${BASE}/dfds`, () => HttpResponse.json([])),
    http.get(`${BASE}/external-documents`, () => HttpResponse.json([])),
    http.get(`${BASE}/demand-consolidation`, () =>
      HttpResponse.json({ items: [CANETA, PAPEL], pricedItems: [CANETA, PAPEL], incongruences: [] }),
    ),
    http.get(`${BASE}/price-quotes`, () =>
      HttpResponse.json([
        {
          id: "c-1", itemId: PAPEL.id, item: "Papel A4", unit: "RESMA", source: "Painel de Preços", sourceKind: "OFFICIAL_SYSTEM",
          unitPrice: 24, collectedAt: "2026-08-20T14:30:00Z", registeredAt: "2026-08-28T12:00:00Z", disregardedAt: null, disregardedReason: null,
        },
      ]),
    ),
  )
  comPedidosDeCotacao([])
  comPrecoDeReferencia(referenciaApi({ items: [itemDaReferenciaApi()] }))
  comConferenciaDaPesquisa(conferenciaComAchadosApi(achados))
  renderizar(<EditorDocumento />)
  return gravacoes
}

const REGIAO_DA_BUSCA = { name: "Buscar Preços em Base Pública" }

describe("os atalhos do item com menos de três preços", () => {
  it("Buscar em Todo o País abre a busca nos Preços Coletados com o item, grava o que foi digitado, e não reabre depois", async () => {
    const gravacoes = abrirNaAnalise()
    await userEvent.type(await screen.findByRole("textbox", { name: "Análise Crítica" }), " Digitado.")
    await userEvent.click(await screen.findByRole("button", { name: "Buscar em Todo o País" }))

    expect(await screen.findByRole("heading", { name: "Preços Coletados", level: 2 })).toBeInTheDocument()
    expect(await screen.findByRole("region", REGIAO_DA_BUSCA)).toHaveFocus()
    await waitFor(() => expect(screen.getByRole("button", { name: "Item Pesquisado" })).toHaveTextContent("Papel A4 · RESMA"))
    await userEvent.click(within(screen.getByRole("region", REGIAO_DA_BUSCA)).getByRole("button", { name: /^Mais Opções/ }))
    expect(screen.getByRole("button", { name: "UF do Órgão Comprador" })).toHaveTextContent("Todo o país")
    await waitFor(() => expect(gravacoes).toMatchObject([{ secao: "4", corpo: { content: "O texto gravado. Digitado." } }]))

    // Fechada, fica fechada; e quem volta à seção pelo caminho comum não a encontra aberta.
    await userEvent.click(screen.getByRole("button", { name: "Fechar" }))
    expect(screen.queryByRole("region", REGIAO_DA_BUSCA)).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: /Seção Anterior/ }))
    await screen.findByRole("heading", { name: "Fontes Consultadas", level: 2 })
    expect(screen.getByRole("region", { name: "Pesquisa Direta com Fornecedores" })).not.toHaveFocus()
    await userEvent.click(screen.getByRole("button", { name: /Preços Coletados/ }))
    await screen.findByRole("heading", { name: "Preços Coletados", level: 2 })
    expect(await screen.findByRole("button", { name: "Buscar Preços" })).toBeInTheDocument()
    expect(screen.queryByRole("region", REGIAO_DA_BUSCA)).not.toBeInTheDocument()
  })

  it("Pedir a Fornecedores leva ao quadro do pedido na seção das fontes", async () => {
    abrirNaAnalise()
    await userEvent.click(await screen.findByRole("button", { name: "Pedir a Fornecedores" }))

    expect(await screen.findByRole("heading", { name: "Fontes Consultadas", level: 2 })).toBeInTheDocument()
    expect(await screen.findByRole("region", { name: "Pesquisa Direta com Fornecedores" })).toHaveFocus()
    expect(await screen.findByRole("button", { name: "Novo Pedido" })).toBeInTheDocument()
  })

  it("com o processo encerrado, não há atalho", async () => {
    abrirNaAnalise({ status: "CLOSED", closedAt: "2026-12-20T12:00:00Z" })
    expect(await screen.findByText("Sem justificativa gravada.")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Buscar em Todo o País" })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Pedir a Fornecedores" })).not.toBeInTheDocument()
  })
})

describe("os atalhos dos achados da origem e dos fornecedores (§199)", () => {
  const ACHADOS = [
    achadoApi({ rule: "ORIGIN_NOT_VALID", message: "1 preço não achado na origem: desconsidere com motivo ou justifique por que fica." }),
    achadoApi({ rule: "ORIGIN_NOT_CHECKED", level: "WARN", open: false, message: "1 preço ainda não conferido na origem." }),
    achadoApi({ rule: "SUPPLIER_NOT_IDENTIFIED", level: "WARN", open: false, itemId: null, item: null, message: "1 preço sem fornecedor." }),
    achadoApi({ rule: "SAME_COMPANY_SUPPLIERS", level: "WARN", open: false, itemId: null, item: null, message: "Têm a mesma raiz de CNPJ." }),
    achadoApi({ rule: "SOLE_SOURCE_COMPETITION", level: "WARN", open: false, message: "2 fornecedores deram preço para este item." }),
  ]

  it("nos Preços Coletados, Ver os Preços leva aos preços do item quantas vezes for clicado", async () => {
    abrirNaAnalise({}, ACHADOS)
    await userEvent.click(await screen.findByRole("button", { name: /Preços Coletados/ }))

    expect(await screen.findByText(/1 preço não achado na origem/)).toBeInTheDocument()
    expect(screen.getByRole("textbox", { name: "Justificativa" })).toBeInTheDocument()
    // O aviso sem item não tem para onde levar.
    const atalhos = screen.getAllByRole("button", { name: "Ver os Preços de Papel A4" })
    expect(atalhos).toHaveLength(2)
    for (const atalho of atalhos) {
      await userEvent.click(atalho)
      expect(await screen.findByRole("group", { name: "Preços de Papel A4" })).toHaveFocus()
    }
    expect(screen.getByRole("heading", { name: "Preços Coletados", level: 2 })).toBeInTheDocument()
  })

  it("no quadro dos fornecedores, um leva ao pedido e o outro à modalidade do processo", async () => {
    abrirNaAnalise({}, ACHADOS)
    await userEvent.click(await screen.findByRole("button", { name: /Fontes Consultadas/ }))

    const quadro = await screen.findByRole("region", { name: "Pesquisa Direta com Fornecedores" })
    expect(await within(quadro).findByRole("link", { name: "Conferir a Modalidade" })).toHaveAttribute(
      "href",
      expect.stringContaining(processoApi.id),
    )
    await userEvent.click(within(quadro).getByRole("button", { name: "Pedir a Fornecedores" }))
    expect(quadro).toHaveFocus()
  })

  it("com o processo encerrado, o achado fica sem atalho", async () => {
    abrirNaAnalise({ status: "CLOSED", closedAt: "2026-12-20T12:00:00Z" }, ACHADOS)
    await userEvent.click(await screen.findByRole("button", { name: /Fontes Consultadas/ }))
    expect(await screen.findByText(/Têm a mesma raiz de CNPJ/)).toBeInTheDocument()
    expect(screen.queryByRole("link", { name: "Conferir a Modalidade" })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Pedir a Fornecedores" })).not.toBeInTheDocument()
  })
})
