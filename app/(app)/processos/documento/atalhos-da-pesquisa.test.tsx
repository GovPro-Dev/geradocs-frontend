import { HttpResponse, http } from "msw"
import { beforeEach, describe, expect, it, vi } from "vitest"

import EditorDocumento from "@/app/(app)/processos/documento/page"
import { achadoApi, comConferenciaDaPesquisa, conferenciaComAchadosApi } from "@/lib/teste/conferencia-da-pesquisa"
import { documentoApi, processoApi } from "@/lib/teste/fixtures-api"
import { urlDaApi } from "@/lib/teste/handlers"
import { comPedidosDeCotacao } from "@/lib/teste/pesquisa-direta"
import { comPrecoDeReferencia, itemDaReferenciaApi, referenciaApi } from "@/lib/teste/preco-de-referencia"
import { renderizar, screen, userEvent, waitFor } from "@/lib/teste/renderizar"
import { servidor } from "@/lib/teste/servidor-msw"

/** Da análise crítica à busca e ao pedido, dentro do editor da Cotação (§188). */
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

function abrirNaAnalise(processo: object = {}) {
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
  comConferenciaDaPesquisa(conferenciaComAchadosApi([achadoApi()]))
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
