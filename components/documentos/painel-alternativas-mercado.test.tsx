import { HttpResponse, http } from "msw"
import { describe, expect, it, beforeEach, vi } from "vitest"

import { exemplosNaSecao, PainelAlternativasMercado } from "@/components/documentos/painel-alternativas-mercado"
import { processoApi } from "@/lib/teste/fixtures-api"
import { urlDaApi } from "@/lib/teste/handlers"
import { cleanup, renderizar, screen, userEvent, waitFor } from "@/lib/teste/renderizar"
import { servidor } from "@/lib/teste/servidor-msw"

const toast = vi.hoisted(() => vi.fn())
vi.mock("@/components/shared/providers", () => ({ useToast: () => toast }))

type AlternativaDaApi = {
  id: string
  name: string
  description: string
  advantages?: string | null
  disadvantages?: string | null
  sourceReference?: string | null
  selected: boolean
}

async function adicionar(caminho: string) {
  await userEvent.click(await screen.findByRole("button", { name: "Adicionar Alternativa" }))
  await userEvent.click(screen.getByRole("menuitem", { name: new RegExp(`^${caminho}`) }))
}

describe("PainelAlternativasMercado", () => {
  beforeEach(() => toast.mockReset())

  it("explica a lacuna quando ainda não existe pesquisa", async () => {
    servidor.use(http.get(`${urlDaApi}/procurement-processes/:id/market-alternatives`, () => HttpResponse.json([])))
    renderizar(<PainelAlternativasMercado processoId="processo" />)
    expect(await screen.findByText(/Nenhuma alternativa cadastrada/)).toBeInTheDocument()
  })

  it("registra alternativa real e apresenta a solução escolhida", async () => {
    let values: AlternativaDaApi[] = []
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/market-alternatives`, () => HttpResponse.json(values)),
      http.post(`${urlDaApi}/procurement-processes/:id/market-alternatives`, async ({ request }) => {
        const body = (await request.json()) as Omit<AlternativaDaApi, "id">
        values = [{ id: "alt-1", ...body }]
        return HttpResponse.json(values[0], { status: 201 })
      }),
    )
    renderizar(<PainelAlternativasMercado processoId="processo" />)
    await adicionar("Escrever por Conta Própria")
    await userEvent.type(screen.getByRole("textbox", { name: /Nome da alternativa/ }), "Compra")
    await userEvent.type(screen.getByRole("textbox", { name: /Descrição da solução/ }), "Aquisição definitiva")
    await userEvent.click(screen.getByText("Solução escolhida pela Administração"))
    await userEvent.click(screen.getByRole("button", { name: "Registrar Alternativa" }))
    await waitFor(() => expect(screen.getByText(/Compra · Solução Escolhida/)).toBeInTheDocument())
    expect(window.sessionStorage.getItem("geradocs:rascunho:alternativas:processo")).toBeNull()
  })

  it("a alternativa digitada volta aberta depois de atualizar; descartar a apaga (decisão 150)", async () => {
    servidor.use(http.get(`${urlDaApi}/procurement-processes/:id/market-alternatives`, () => HttpResponse.json([])))
    renderizar(<PainelAlternativasMercado processoId="processo" />)
    await adicionar("Escrever por Conta Própria")
    await userEvent.type(screen.getByRole("textbox", { name: /Nome da alternativa/ }), "Locação")
    cleanup()

    renderizar(<PainelAlternativasMercado processoId="processo" />)
    await waitFor(() => expect(screen.getByRole("textbox", { name: /Nome da alternativa/ })).toHaveValue("Locação"))
    await userEvent.click(screen.getByRole("button", { name: "Descartar o recuperado" }))
    expect(screen.getByRole("textbox", { name: /Nome da alternativa/ })).toHaveValue("")
    expect(window.sessionStorage.getItem("geradocs:rascunho:alternativas:processo")).toBeNull()
  })

  it("marca como escolhida uma alternativa já cadastrada, sem mudar o resto dela (decisão 189)", async () => {
    const base = { description: "Descrição", advantages: "Rápida", disadvantages: null, sourceReference: null }
    let values: AlternativaDaApi[] = [
      { id: "alt-1", name: "Compra", ...base, selected: true },
      { id: "alt-2", name: "Locação", ...base, selected: false },
    ]
    let corpo: unknown
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/market-alternatives`, () => HttpResponse.json(values)),
      http.put(`${urlDaApi}/procurement-processes/:id/market-alternatives/alt-2`, async ({ request }) => {
        corpo = await request.json()
        values = values.map((item) => ({ ...item, selected: item.id === "alt-2" }))
        return HttpResponse.json(values[1])
      }),
    )
    renderizar(<PainelAlternativasMercado processoId="processo" />)
    await userEvent.click(await screen.findByRole("button", { name: "Escolher Esta Solução Locação" }))
    expect(await screen.findByText(/Locação · Solução Escolhida/)).toBeInTheDocument()
    expect(toast).toHaveBeenCalledWith("Locação é a solução escolhida.")
    expect(corpo).toMatchObject({ name: "Locação", description: "Descrição", advantages: "Rápida", selected: true })
  })

  it("diz por que a escolha não foi registrada", async () => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/market-alternatives`, () =>
        HttpResponse.json([{ id: "alt-1", name: "Compra", description: "Descrição", selected: false }]),
      ),
      http.put(`${urlDaApi}/procurement-processes/:id/market-alternatives/alt-1`, () =>
        HttpResponse.json({ detail: "O processo está encerrado." }, { status: 400 }),
      ),
    )
    renderizar(<PainelAlternativasMercado processoId="processo" />)
    await userEvent.click(await screen.findByRole("button", { name: /Escolher Esta Solução/ }))
    await waitFor(() => expect(toast).toHaveBeenCalledWith("O processo está encerrado."))
  })
})

describe("a alternativa que saiu de uma compra do PNCP (§182)", () => {
  const LINK = "https://pncp.gov.br/app/editais/11320964000133/2026/50"
  const ADESAO = { id: "alt-1", name: "Adesão a Ata", description: "Aderir", sourceReference: LINK, selected: false }
  const LOCACAO = { id: "alt-2", name: "Locação", description: "Alugar", sourceReference: "Consulta ao mercado", selected: true }
  const item = (id: string, descricao: string, extras: object = {}) => ({
    itemId: id, recordId: `r-${id}`, description: descricao, unit: "KG", unitPrice: 15, registeredQuantity: 180, ...extras,
  })
  const ata = { ataControlNumber: "c-1", label: "12/2026", validUntil: "2027-06-30", link: "https://pncp.gov.br/app/atas/1" }
  const origem = (extras: object = {}) => ({
    alternativeId: "alt-1", kind: "ADHESION", purchaseControlNumber: "c", buyerName: "MUNICIPIO DE TESTE", city: "Teste", uf: "PE",
    purchaseLink: LINK, checkStatus: "CONFIRMED", checkedAt: "2026-12-23T12:00:00Z",
    items: [item("gas", "GÁS", { ata: { ...ata, status: "IN_FORCE" } }), item("agua", "ÁGUA", { unit: undefined, registeredQuantity: undefined })],
    notices: [
      { code: "REMINDER", level: "INFO", text: "Para aderir, a lei exige justificar a vantagem." },
      { code: "WHICH_REGISTRY", level: "WARN", itemId: "agua", text: "Confira em qual Ata da compra está o item." },
      { code: "AVISO_NOVO", level: "WARN", text: "Aviso que a tela não conhece." },
    ],
    ...extras,
  })

  function comAlternativas(origens: () => Response) {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/market-alternatives`, () => HttpResponse.json([ADESAO, LOCACAO])),
      http.get(`${urlDaApi}/procurement-processes/:id/alternative-sources`, origens),
    )
  }

  it("mostra o órgão, o preço, a Ata e o que conferir, sem repetir o endereço", async () => {
    comAlternativas(() => HttpResponse.json([origem()]))
    renderizar(<PainelAlternativasMercado processoId="processo" />)

    expect(await screen.findByText("MUNICIPIO DE TESTE (Teste/PE)")).toBeInTheDocument()
    expect(screen.getByRole("link", { name: /Ver a compra de MUNICIPIO DE TESTE/ })).toHaveAttribute("href", LINK)
    expect(screen.getByText(/Ata 12\/2026, vigente até 30\/06\/2027/)).toBeInTheDocument()
    const gas = screen.getByText("GÁS").closest("li")
    expect(gas).toHaveTextContent("GÁS: R$ 15,00 por KG · quantidade 180")
    expect(screen.getByText("ÁGUA").closest("li")).toHaveTextContent(/^ÁGUA: R\$\s15,00$/)
    const conferir = screen.getByRole("list", { name: "O que Conferir" })
    expect(conferir).toHaveTextContent("ÁGUA: Confira em qual Ata da compra está o item.")
    expect(conferir).toHaveTextContent("Aviso que a tela não conhece.")
    expect(conferir).not.toHaveTextContent("a lei exige")
    expect(screen.getByText("Para aderir, a lei exige justificar a vantagem.")).toBeInTheDocument()
    expect(screen.queryByText(`Fonte: ${LINK}`)).not.toBeInTheDocument()
    expect(screen.getByText("Fonte: Consulta ao mercado")).toBeInTheDocument()
  })

  it("com dois lotes para o mesmo item, o limite fica na linha de cada lote", async () => {
    const limite = { code: "LIMIT_UNKNOWN", level: "WARN", itemId: "gas", text: "Confira o limite de 50% do registrado." }
    comAlternativas(() => HttpResponse.json([origem({
      items: [
        item("gas", "PAPEL COTA PRINCIPAL", { limit: 90 }),
        item("gas", "PAPEL COTA RESERVADA", { recordId: "r-2", registeredQuantity: 20, limit: 10 }),
      ],
      notices: [limite, limite],
    })]))
    renderizar(<PainelAlternativasMercado processoId="processo" />)

    const principal = (await screen.findByText("PAPEL COTA PRINCIPAL")).closest("li")
    expect(principal).toHaveTextContent("quantidade 180 · até 90 por adesão (Art. 86, § 4º)")
    expect(screen.getByText("PAPEL COTA RESERVADA").closest("li")).toHaveTextContent("quantidade 20 · até 10 por adesão (Art. 86, § 4º)")
    expect(screen.getAllByText("Confira o limite de 50% do registrado.")).toHaveLength(1)
  })

  it("a origem que não carrega avisa, e as alternativas seguem na tela", async () => {
    comAlternativas(() => HttpResponse.json({ status: 500 }, { status: 500 }))
    renderizar(<PainelAlternativasMercado processoId="processo" />)
    expect(await screen.findByText(/Não foi possível conferir as Atas/, {}, { timeout: 5000 })).toBeInTheDocument()
    expect(screen.getByText(`Fonte: ${LINK}`)).toBeInTheDocument()
  })

  it("edita qualquer alternativa sem mudar a escolha; o rascunho volta aberto", async () => {
    comAlternativas(() => HttpResponse.json([]))
    const corpos: unknown[] = []
    servidor.use(
      http.put(`${urlDaApi}/procurement-processes/:id/market-alternatives/:alt`, async ({ request, params }) => {
        corpos.push([params.alt, await request.json()])
        return corpos.length === 1
          ? HttpResponse.json({ status: 400, detail: "O nome é longo." }, { status: 400 })
          : HttpResponse.json(LOCACAO)
      }),
    )
    renderizar(<PainelAlternativasMercado processoId="processo" />)
    await userEvent.click(await screen.findByRole("button", { name: "Editar Locação" }))
    const nome = screen.getByRole("textbox", { name: /Nome da alternativa/ })
    await userEvent.clear(nome)
    expect(screen.getByRole("button", { name: "Salvar Alternativa" })).toBeDisabled()
    await userEvent.type(nome, "Locação anual")
    cleanup()

    renderizar(<PainelAlternativasMercado processoId="processo" />)
    expect(await screen.findByRole("textbox", { name: /Nome da alternativa/ })).toHaveValue("Locação anual")
    await userEvent.type(screen.getByRole("textbox", { name: /Vantagens/ }), "Sem compra")
    await userEvent.click(screen.getByRole("button", { name: "Salvar Alternativa" }))
    // A recusa deixa o formulário aberto com o que foi digitado.
    await waitFor(() => expect(corpos).toHaveLength(1))
    await waitFor(() => expect(screen.getByRole("button", { name: "Salvar Alternativa" })).toBeEnabled())
    await userEvent.click(screen.getByRole("button", { name: "Salvar Alternativa" }))
    await waitFor(() => expect(screen.queryByRole("textbox", { name: /Nome da alternativa/ })).not.toBeInTheDocument())
    expect(corpos[1]).toEqual(["alt-2", {
      name: "Locação anual", description: "Alugar", advantages: "Sem compra", disadvantages: null,
      sourceReference: "Consulta ao mercado", selected: true,
    }])
    expect(window.sessionStorage.getItem("geradocs:rascunho:alternativa:alt-2")).toBeNull()

    await userEvent.click(await screen.findByRole("button", { name: "Editar Adesão a Ata" }))
    await userEvent.click(screen.getByRole("button", { name: "Cancelar" }))
    expect(screen.getByRole("button", { name: "Editar Adesão a Ata" })).toBeInTheDocument()
  })

  it("a busca de Atas só é montada quando aberta, e não aparece com o processo encerrado", async () => {
    comAlternativas(() => HttpResponse.json([]))
    renderizar(<PainelAlternativasMercado processoId="processo" />)
    const nome = "Buscar Compras Parecidas"
    await screen.findByRole("button", { name: "Adicionar Alternativa" })
    expect(screen.queryByRole("region", { name: nome })).not.toBeInTheDocument()
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/demand-consolidation`, () => HttpResponse.json({ items: [], incongruences: [] })),
      http.get(`${urlDaApi}/procurement-processes/:id/price-quotes`, () => HttpResponse.json([])),
      http.get(`${urlDaApi}/price-search/reference-city`, () => HttpResponse.json({})),
    )
    await adicionar(nome)
    expect(await screen.findByRole("region", { name: nome })).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Fechar" }))
    expect(screen.queryByRole("region", { name: nome })).not.toBeInTheDocument()
    cleanup()

    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id`, () =>
        HttpResponse.json({ ...processoApi, closedAt: "2026-12-20T12:00:00Z", closed: true }),
      ),
    )
    renderizar(<PainelAlternativasMercado processoId="processo" />)
    await screen.findByText("Locação · Solução Escolhida")
    await waitFor(() => expect(screen.queryByRole("button", { name: "Adicionar Alternativa" })).not.toBeInTheDocument())
  })
})

describe("as contratações semelhantes no estudo de mercado (§175, §182)", () => {
  it("só são oferecidas quando a pesquisa achou alguma, e entram no fim do texto", () => {
    expect(exemplosNaSecao(undefined)).toEqual([])
    expect(exemplosNaSecao({ quantidade: 0, texto: "" })).toEqual([])
    const [uma] = exemplosNaSecao({ quantidade: 1, texto: "tabela" })
    expect(uma).toMatchObject({ modo: "acrescentar", botao: "Inserir Contratações Semelhantes" })
    expect(uma!.dica).toContain("a contratação semelhante")
    expect(uma!.texto()).toBe("tabela")
    expect(exemplosNaSecao({ quantidade: 3, texto: "t" })[0]!.dica).toContain("as 3 contratações semelhantes")
  })
})
