import { HttpResponse, http } from "msw"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { PainelDasColetas } from "@/components/documentos/paineis-da-cotacao"
import { secoesPorTipoBase } from "@/lib/documentos"
import { salvarArquivo } from "@/lib/navegador/salvar-arquivo"
import { buscaRealizadaApi, comBuscasRealizadas } from "@/lib/teste/buscas-realizadas"
import { problema, processoApi } from "@/lib/teste/fixtures-api"
import { urlDaApi } from "@/lib/teste/handlers"
import { renderizar, screen, userEvent, waitFor, within } from "@/lib/teste/renderizar"
import { servidor } from "@/lib/teste/servidor-msw"

/** Preços Coletados depois da conferência final (§199): as buscas, o motivo da retirada, a base e a cópia do registro. */
const avisar = vi.hoisted(() => vi.fn())
vi.mock("@/components/shared/providers", async (original) => ({
  ...(await original<typeof import("@/components/shared/providers")>()),
  useToast: () => avisar,
}))
vi.mock("@/lib/navegador/salvar-arquivo", () => ({ salvarArquivo: vi.fn() }))

const COLETAS = `${urlDaApi}/procurement-processes/:id/price-quotes`

const coletaApi = (extras: Record<string, unknown> = {}) => ({
  id: "coleta-1",
  itemId: "item-papel-a4",
  item: "Papel A4",
  unit: "RESMA",
  source: "Compras.gov.br",
  sourceKind: "OFFICIAL_SYSTEM",
  unitPrice: 24,
  collectedAt: "2026-12-20T14:30:00Z",
  registeredAt: "2026-12-20T14:30:00Z",
  ...extras,
})

const origemApi = (extras: Record<string, unknown> = {}) => ({
  base: "COMPRAS_GOV_PRICE_SEARCH",
  recordId: "9869147",
  resultDate: "2026-10-21",
  publicLink: "https://pncp.gov.br/app/editais/1",
  checkStatus: "NOT_FOUND",
  verified: false,
  checkedAt: "2026-12-22T22:00:00Z",
  recordSha256: "a".repeat(64),
  priceMatchesOrigin: true,
  marks: [],
  ...extras,
})

function abrir(coletas: object[] = [coletaApi()]) {
  servidor.use(http.get(COLETAS, () => HttpResponse.json(coletas)))
  const secao = secoesPorTipoBase["Cotação"].find((candidata) => candidata.titulo === "Preços Coletados")!
  renderizar(
    <PainelDasColetas
      secao={secao}
      processoId="p1"
      rascunho=""
      setRascunho={() => {}}
      gerando={false}
      onGerarComIa={() => {}}
    />,
  )
}

const clicar = async (nome: string | RegExp) => userEvent.click(await screen.findByRole("button", { name: nome }))

beforeEach(() => {
  avisar.mockClear()
  window.sessionStorage.clear()
})

describe("as buscas realizadas", () => {
  it("ficam recolhidas numa linha, e abrem com o que foi procurado, onde, quando, por quem e o que voltou", async () => {
    comBuscasRealizadas([
      buscaRealizadaApi(),
      buscaRealizadaApi({ source: "PNCP_INDEX", sourceLabel: "PNCP", query: "papel a4", catalogKind: null, uf: null, sphere: null, found: 12, searchedBy: null }),
      buscaRealizadaApi({ state: "UNAVAILABLE", query: "461820" }),
    ])
    abrir()

    expect(await screen.findByText("3 buscas realizadas em bases públicas.")).toBeInTheDocument()
    expect(screen.queryByRole("list", { name: "Buscas realizadas" })).not.toBeInTheDocument()
    await clicar("Ver Buscas")

    const linhas = within(screen.getByRole("list", { name: "Buscas realizadas" })).getAllByRole("listitem")
    expect(linhas[0]).toHaveTextContent("Papel A4 · Compras.gov.br · código do material 461819")
    expect(linhas[0]).toHaveTextContent("Nenhum preço")
    expect(linhas[0]).toHaveTextContent(
      "UF ES, esfera municipal · de 24/12/2025 a 24/12/2026 · feita em 24/12/2026 às 12:00 por Ana Souza",
    )
    expect(linhas[1]).toHaveTextContent("PNCP · “papel a4”")
    expect(linhas[1]).toHaveTextContent("12 preços")
    expect(linhas[1]).not.toHaveTextContent(" por ")
    expect(linhas[2]).toHaveTextContent("A fonte não respondeu")
  })

  it("com uma só, diz no singular", async () => {
    comBuscasRealizadas([buscaRealizadaApi()])
    abrir()
    expect(await screen.findByText("1 busca realizada em bases públicas.")).toBeInTheDocument()
  })

  it("sem busca feita, nada aparece", async () => {
    abrir()
    await screen.findByText("Compras.gov.br")
    expect(screen.queryByText(/realizada/)).not.toBeInTheDocument()
  })

  it("a lista que não veio diz isso e deixa tentar de novo", async () => {
    let vezes = 0
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/price-research/searches`, () => {
        vezes += 1
        return vezes === 1
          ? HttpResponse.json(problema(500, "Falha"), { status: 500 })
          : HttpResponse.json({ searches: [buscaRealizadaApi()] })
      }),
    )
    abrir()
    expect(await screen.findByText("Não foi possível listar as buscas realizadas.")).toBeInTheDocument()
    await clicar("Tentar de Novo")
    expect(await screen.findByText("1 busca realizada em bases públicas.")).toBeInTheDocument()
  })
})

/** Abre o menu da linha do preço e escolhe Retirar. */
async function retirar() {
  await userEvent.click(await screen.findByRole("button", { name: /^Opções/ }))
  await userEvent.click(screen.getByRole("menuitem", { name: /^Retirar/ }))
}

describe("retirar um preço, com o motivo", () => {
  function comRetirada() {
    const corpos: unknown[] = []
    servidor.use(
      http.post(`${COLETAS}/:coletaId/removal`, async ({ request }) => {
        corpos.push(await request.json())
        return new HttpResponse(null, { status: 204 })
      }),
    )
    return corpos
  }

  it("um toque escolhe o motivo pronto, que pode ser completado, e ele vai com a retirada", async () => {
    const corpos = comRetirada()
    abrir()
    await retirar()

    // O quadro recebe o foco sem abrir o teclado do celular: o motivo é opcional.
    expect(await screen.findByRole("group", { name: "Retirar o Preço da Pesquisa" })).toHaveFocus()
    await clicar("Preço repetido.")
    await userEvent.type(screen.getByRole("textbox", { name: "Motivo (Opcional)" }), " Mesma compra.")
    await clicar("Confirmar")

    await waitFor(() => expect(avisar).toHaveBeenCalledWith("Preço retirado da pesquisa."))
    expect(corpos).toEqual([{ reason: "Preço repetido. Mesma compra." }])
  })

  it("o motivo pronto não apaga o que já foi digitado, e troca o outro pronto", async () => {
    abrir()
    await retirar()
    const campo = screen.getByRole("textbox", { name: "Motivo (Opcional)" })
    await clicar("Preço repetido.")
    await clicar("É de outro item.")
    expect(campo).toHaveValue("É de outro item.")

    await userEvent.clear(campo)
    await userEvent.type(campo, "O fornecedor pediu para retirar")
    await clicar("É de outro item.")
    expect(campo).toHaveValue("O fornecedor pediu para retirar. É de outro item.")
    // Tocar de novo no mesmo motivo não o repete.
    await clicar("É de outro item.")
    expect(campo).toHaveValue("O fornecedor pediu para retirar. É de outro item.")
  })

  it("o motivo pronto que não cabe mais não corta o que foi digitado", async () => {
    abrir()
    await retirar()
    const campo = screen.getByRole("textbox", { name: "Motivo (Opcional)" })
    await userEvent.click(campo)
    await userEvent.paste("a".repeat(995))
    await clicar("Preço repetido.")
    expect(campo).toHaveValue("a".repeat(995))
  })

  it("sem motivo, segue do mesmo jeito", async () => {
    const corpos = comRetirada()
    abrir()
    await retirar()
    await clicar("Confirmar")
    await waitFor(() => expect(corpos).toEqual([{}]))
  })

  it("cancelar fecha o quadro, esquece o motivo e devolve o foco ao botão", async () => {
    abrir()
    await retirar()
    await clicar("Registrado por engano.")
    await clicar("Cancelar")
    expect(screen.getByRole("button", { name: /^Opções/ })).toHaveFocus()
    await retirar()
    expect(screen.getByRole("textbox", { name: "Motivo (Opcional)" })).toHaveValue("")
  })

  it("o motivo para nos 1.000 caracteres, e a recusa do servidor aparece", async () => {
    servidor.use(
      http.post(`${COLETAS}/:coletaId/removal`, () =>
        HttpResponse.json(problema(400, "O processo está encerrado."), { status: 400 }),
      ),
    )
    abrir()
    await retirar()
    const campo = screen.getByRole("textbox", { name: "Motivo (Opcional)" })
    await userEvent.click(campo)
    await userEvent.paste("a".repeat(1200))
    expect(campo).toHaveValue("a".repeat(1000))
    await clicar("Confirmar")
    await waitFor(() => expect(avisar).toHaveBeenCalledWith("O processo está encerrado."))
  })
})

describe("o preço importado de base pública", () => {
  function comReconferencia(checkedAt: string, extras: Record<string, unknown> = {}) {
    servidor.use(
      http.put(`${COLETAS}/:coletaId/origin-check`, () =>
        HttpResponse.json(coletaApi({ origin: origemApi({ checkedAt, ...extras }) })),
      ),
    )
  }

  it("reconferir sem resposta da base diz que vale a última resposta dela", async () => {
    comReconferencia("2026-12-22T22:00:00Z")
    abrir([coletaApi({ origin: origemApi() })])
    await clicar("Reconferir")
    await waitFor(() =>
      expect(avisar).toHaveBeenCalledWith("A base não respondeu agora. Vale a última resposta dela."),
    )
  })

  it("a base que segue fora do ar grava a data nova, e a tela diz que ela não respondeu", async () => {
    comReconferencia("2026-12-24T15:00:00Z", { checkStatus: "UNAVAILABLE" })
    abrir([coletaApi({ origin: origemApi({ checkStatus: "UNAVAILABLE" }) })])
    await clicar("Reconferir")
    await waitFor(() => expect(avisar).toHaveBeenCalledWith("A base não respondeu agora. Tente mais tarde."))
    expect(avisar).not.toHaveBeenCalledWith("Conferência refeita.")
  })

  it("com a data nova, a conferência foi refeita", async () => {
    comReconferencia("2026-12-24T15:00:00Z")
    abrir([coletaApi({ origin: origemApi() })])
    await clicar("Reconferir")
    await waitFor(() => expect(avisar).toHaveBeenCalledWith("Conferência refeita."))
  })

  function comCopia(coberto: boolean, comNome = true) {
    servidor.use(
      http.get(`${COLETAS}/:coletaId/origin-record`, () =>
        new HttpResponse("{}", {
          headers: {
            ...(comNome ? { "Content-Disposition": 'attachment; filename="registro.json"' } : {}),
            "X-Record-Cpf-Masked": String(coberto),
          },
        }),
      ),
    )
  }

  it("baixa a cópia do registro e avisa quando o CPF saiu coberto, também com o processo encerrado", async () => {
    comCopia(true)
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id`, () =>
        HttpResponse.json({ ...processoApi, status: "CLOSED", closedAt: "2026-12-20T12:00:00Z" }),
      ),
    )
    abrir([coletaApi({ origin: origemApi() })])
    await screen.findByText(/O processo está encerrado/)
    await clicar("Baixar Cópia do Registro")
    expect(await screen.findByRole("status")).toHaveTextContent(
      "O CPF saiu coberto. O SHA-256 é o do registro original.",
    )
    expect(salvarArquivo).toHaveBeenCalledWith(expect.anything(), "registro.json")
  })

  it("sem CPF coberto não há aviso, e o arquivo sem nome ganha um", async () => {
    comCopia(false, false)
    abrir([coletaApi({ origin: origemApi() })])
    await clicar("Baixar Cópia do Registro")
    await waitFor(() => expect(salvarArquivo).toHaveBeenLastCalledWith(expect.anything(), "copia-do-registro.json"))
    expect(screen.queryByText(/O CPF saiu coberto/)).not.toBeInTheDocument()
  })

  it("a cópia que não veio mostra a frase do servidor", async () => {
    servidor.use(
      http.get(`${COLETAS}/:coletaId/origin-record`, () =>
        HttpResponse.json(problema(404, "Este preço não tem cópia do registro."), { status: 404 }),
      ),
    )
    abrir([coletaApi({ origin: origemApi() })])
    await clicar("Baixar Cópia do Registro")
    await waitFor(() => expect(avisar).toHaveBeenCalledWith("Este preço não tem cópia do registro."))
  })

  it("sem cópia guardada, o botão não aparece", async () => {
    abrir([coletaApi({ origin: origemApi({ recordSha256: null }) })])
    expect(await screen.findByRole("button", { name: "Reconferir" })).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Baixar Cópia do Registro" })).not.toBeInTheDocument()
  })
})

describe("o rascunho do preço digitado", () => {
  /** O preço digitado antes da mudança do DFD, e a demanda de agora com o item dado. */
  function comRascunhoEDemanda(itemId: string, id: string, description: string, unit: string) {
    window.sessionStorage.setItem(
      "geradocs:rascunho:coleta:p1:nova",
      JSON.stringify({
        base: "{}",
        valores: { itemId, item: "Papel A4", unidade: "RESMA", fonte: "Compras.gov.br", valorUnitario: "24,00", coletadoEm: "" },
      }),
    )
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/demand-consolidation`, () => {
        const itens = [{ id, description, unit, total: 100, summable: true, byDepartment: [] }]
        return HttpResponse.json({ items: itens, pricedItems: itens, incongruences: [] })
      }),
    )
  }

  it("o item que saiu da demanda depois do rascunho é pedido de novo, e não enviado (§199)", async () => {
    comRascunhoEDemanda("item-antigo", "item-novo", "Papel A4 branco", "RESMA")
    abrir()

    const gravar = await screen.findByRole("button", { name: "Registrar Preço" })
    await waitFor(() => expect(gravar).toHaveAccessibleDescription("Informe a que item este preço se refere."))
    expect(gravar).toBeDisabled()
  })

  it("o item que mudou no DFD vai com a descrição e a unidade de agora, e a tela pede para conferir o valor", async () => {
    comRascunhoEDemanda("item-papel-a4", "item-papel-a4", "Papel A4 branco", "CX")
    abrir()
    const corpos: unknown[] = []
    servidor.use(
      http.post(COLETAS, async ({ request }) => {
        corpos.push(await request.json())
        return HttpResponse.json(coletaApi(), { status: 201 })
      }),
    )

    expect(await screen.findByText("O item passou de RESMA para CX na demanda: confira o valor.")).toBeInTheDocument()
    await clicar("Registrar Preço")
    await waitFor(() => expect(avisar).toHaveBeenCalledWith("Preço registrado na pesquisa."))
    expect(corpos).toEqual([
      expect.objectContaining({ itemId: "item-papel-a4", item: "Papel A4 branco", unit: "CX", unitPrice: 24 }),
    ])
  })
})
