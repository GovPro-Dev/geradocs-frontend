import { HttpResponse, http } from "msw"
import { describe, expect, it } from "vitest"

import { ItensDaDemanda } from "@/components/processos/itens-da-demanda"
import { SomenteLeitura } from "@/components/shared/somente-leitura"
import { problema } from "@/lib/teste/fixtures-api"
import { urlDaApi } from "@/lib/teste/handlers"
import { renderizar, screen, userEvent, waitFor, within } from "@/lib/teste/renderizar"
import { servidor } from "@/lib/teste/servidor-msw"

/**
 * A sugestão do CATMAT ou CATSER no item da demanda (§199). O servidor pede, escolhe e salva: a tela não busca nem
 * grava sozinha, e o código digitado segue valendo com o catálogo vazio ou fora do ar.
 */
const PROCESSO = "3f2b1a00-1111-4222-8333-444455556666"
const CARREGADOS = [{ kind: "MATERIAL", items: 347425 }, { kind: "SERVICE", items: 2900 }]

const papel = { kind: "MATERIAL", code: "461819", name: "PAPEL A4", description: "PAPEL A4, GRAMATURA 75 G/M2", active: true, matched: 2, matchedInName: 2 }
const impressao = { kind: "SERVICE", code: "2771", name: "IMPRESSÃO", description: "IMPRESSÃO", active: true, matched: 1, matchedInName: 1 }

/** Responde a busca no catálogo e guarda os pedidos. */
function comCatalogo(itens: Array<{ kind: string }> = [papel, impressao], mirror: object[] = CARREGADOS) {
  const pedidos: Record<string, string>[] = []
  servidor.use(
    http.get(`${urlDaApi}/catalog-items`, ({ request }) => {
      const filtros = Object.fromEntries(new URL(request.url).searchParams)
      pedidos.push(filtros)
      return HttpResponse.json({
        items: itens.filter((item) => !filtros.kind || item.kind === filtros.kind),
        terms: [],
        mirror,
      })
    }),
  )
  return pedidos
}

/** Um DFD com os itens dados; guarda o que for gravado. */
function comDfd(items: object[] = []) {
  const gravados: Array<Array<Record<string, unknown>>> = []
  servidor.use(
    http.get(`${urlDaApi}/procurement-processes/:id/dfds`, () =>
      HttpResponse.json([
        {
          id: "d-1",
          fileName: "DFD 003/2026",
          departmentId: "02753761-6201-45f7-a9d9-2a1abf6d4f3c",
          departmentName: "Secretaria de Educação",
          submittedAt: "2026-03-10T12:00:00Z",
          items,
          file: null,
        },
      ]),
    ),
    http.put(`${urlDaApi}/procurement-processes/:id/dfds/:dfdId/items`, async ({ request }) => {
      gravados.push(((await request.json()) as { items: Array<Record<string, unknown>> }).items)
      return HttpResponse.json({})
    }),
  )
  return gravados
}

const botaoSugerir = () => screen.getByRole("button", { name: "Sugerir Código" })
const campoDoCodigo = () => screen.getByPlaceholderText("Ex: 461777")

async function abrirItemNovo(descricao = "") {
  renderizar(<ItensDaDemanda processoId={PROCESSO} />)
  await userEvent.click(await screen.findByRole("button", { name: "Adicionar item" }))
  if (descricao) await userEvent.type(screen.getByLabelText(/Descrição do item/), descricao)
}

describe("sugestão do código no item da demanda", () => {
  it("só busca quando o servidor pede, mostra material e serviço, e o escolhido só preenche o campo", async () => {
    const pedidos = comCatalogo()
    const gravados = comDfd()
    await abrirItemNovo("Papel A4")
    expect(pedidos).toEqual([])

    await userEvent.click(botaoSugerir())

    const linhas = within(await screen.findByRole("list", { name: "Sugestões de Código" })).getAllByRole("listitem")
    expect(linhas[0]).toHaveTextContent("461819 · PAPEL A4")
    expect(linhas[0]).toHaveTextContent("Material · PAPEL A4, GRAMATURA 75 G/M2")
    expect(linhas[1]).toHaveTextContent("2771 · IMPRESSÃO")
    expect(linhas[1]).toHaveTextContent(/Serviço(?! ·)/)
    expect(pedidos).toEqual([{ query: "Papel A4" }])

    await userEvent.click(screen.getByRole("button", { name: "Usar o Código 461819" }))

    expect(campoDoCodigo()).toHaveValue("461819")
    expect(campoDoCodigo()).toHaveFocus()
    expect(screen.queryByRole("list", { name: "Sugestões de Código" })).not.toBeInTheDocument()
    expect(gravados).toEqual([])
  })

  it("o código escolhido vai com o item ao salvar, e o digitado por cima dele vale", async () => {
    comCatalogo()
    const gravados = comDfd([{ description: "Papel A4", unit: "RESMA", quantity: 10, specification: null }])
    renderizar(<ItensDaDemanda processoId={PROCESSO} />)
    await userEvent.click(await screen.findByRole("button", { name: "Editar" }))
    await userEvent.click(botaoSugerir())
    await userEvent.click(await screen.findByRole("button", { name: "Usar o Código 461819" }))
    await userEvent.clear(campoDoCodigo())
    await userEvent.type(campoDoCodigo(), "123456")
    await userEvent.click(screen.getByRole("button", { name: "Salvar item" }))

    await waitFor(() => expect(gravados).toHaveLength(1))
    expect(gravados[0]?.[0]).toMatchObject({ description: "Papel A4", catalogCode: "123456" })
  })

  it("com muitos itens na tela, nenhum é buscado sozinho, nem ao abrir a edição", async () => {
    const pedidos = comCatalogo()
    comDfd(Array.from({ length: 60 }, (_, i) => ({ description: `Item ${i}`, unit: "UN", quantity: 1, specification: null })))
    renderizar(<ItensDaDemanda processoId={PROCESSO} />)
    await userEvent.click(await screen.findByRole("button", { name: "Ver Todos" }))
    await userEvent.click((await screen.findAllByRole("button", { name: "Editar" }))[30]!)

    expect(botaoSugerir()).toBeEnabled()
    expect(pedidos).toEqual([])
  })

  it("o tipo separa serviço de material", async () => {
    const pedidos = comCatalogo()
    comDfd()
    await abrirItemNovo("Impressão")
    await userEvent.click(botaoSugerir())
    await screen.findByRole("list", { name: "Sugestões de Código" })

    await userEvent.click(screen.getByRole("button", { name: "Tipo do Código" }))
    await userEvent.click(await screen.findByRole("option", { name: "Serviço" }))

    await waitFor(() => expect(screen.queryByText(/461819/)).not.toBeInTheDocument())
    expect(await screen.findByRole("button", { name: "Usar o Código 2771" })).toBeInTheDocument()
    expect(pedidos).toEqual([{ query: "Impressão" }, { query: "Impressão", kind: "SERVICE" }])
  })

  it("a descrição curta demais trava o botão e diz por quê", async () => {
    const pedidos = comCatalogo()
    comDfd()
    await abrirItemNovo("de")

    expect(botaoSugerir()).toBeDisabled()
    expect(botaoSugerir()).toHaveAccessibleDescription("Descreva o item para sugerir o código.")
    await userEvent.type(screen.getByLabelText(/Descrição do item/), " papel")
    expect(botaoSugerir()).toBeEnabled()
    expect(pedidos).toEqual([])
  })

  it("com o catálogo sem carga, diz e deixa digitar", async () => {
    comCatalogo([], [{ kind: "MATERIAL", items: 0 }, { kind: "SERVICE", items: 0 }])
    comDfd()
    await abrirItemNovo("Papel A4")
    await userEvent.click(botaoSugerir())

    expect(
      await screen.findByText("O catálogo ainda não foi carregado nesta instalação. Informe o código no campo acima."),
    ).toBeInTheDocument()
    expect(screen.queryByText(/Nenhum código/)).not.toBeInTheDocument()
    await userEvent.type(campoDoCodigo(), "461819")
    expect(campoDoCodigo()).toHaveValue("461819")
  })

  it("com só um dos catálogos carregado, diz qual falta", async () => {
    comCatalogo([papel], [{ kind: "MATERIAL", items: 347425 }, { kind: "SERVICE", items: 0 }])
    comDfd()
    await abrirItemNovo("Papel A4")
    await userEvent.click(botaoSugerir())

    expect(await screen.findByText("O catálogo de serviços ainda não foi carregado.")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Usar o Código 461819" })).toBeInTheDocument()
  })

  it("sem código que case, diz o que fazer; a descrição nova é buscada de novo", async () => {
    const pedidos = comCatalogo([])
    comDfd()
    await abrirItemNovo("Papel")
    await userEvent.click(botaoSugerir())
    expect(
      await screen.findByText("Nenhum código casa com “Papel”. Mude a descrição ou informe o código no campo acima."),
    ).toBeInTheDocument()

    await userEvent.type(screen.getByLabelText(/Descrição do item/), " sulfite")
    expect(pedidos).toHaveLength(1)
    await userEvent.click(botaoSugerir())
    await waitFor(() => expect(pedidos).toEqual([{ query: "Papel" }, { query: "Papel sulfite" }]))
  })

  it("a falha da busca diz o que houve, o campo segue valendo e o botão tenta de novo", async () => {
    servidor.use(
      http.get(`${urlDaApi}/catalog-items`, () => HttpResponse.json(problema(503, "Catálogo indisponível."), { status: 503 })),
    )
    comDfd()
    await abrirItemNovo("Papel A4")
    await userEvent.click(botaoSugerir())
    expect(
      await screen.findByText(/Não foi possível procurar no catálogo. Informe o código no campo acima./),
    ).toBeInTheDocument()

    comCatalogo()
    await userEvent.click(botaoSugerir())
    expect(await screen.findByRole("button", { name: "Usar o Código 461819" })).toBeInTheDocument()
  })

  it("mostra cinco e as demais a pedido; Fechar tira o quadro sem mexer no campo", async () => {
    comCatalogo(Array.from({ length: 8 }, (_, i) => ({ ...papel, code: String(100 + i) })))
    comDfd()
    await abrirItemNovo("Papel A4")
    await userEvent.type(campoDoCodigo(), "99")
    await userEvent.click(botaoSugerir())
    const lista = await screen.findByRole("list", { name: "Sugestões de Código" })
    expect(within(lista).getAllByRole("listitem")).toHaveLength(5)

    await userEvent.click(screen.getByRole("button", { name: "Mostrar Todas (8)" }))
    expect(within(lista).getAllByRole("listitem")).toHaveLength(8)

    await userEvent.click(screen.getByRole("button", { name: "Fechar Sugestões" }))
    expect(screen.queryByRole("list", { name: "Sugestões de Código" })).not.toBeInTheDocument()
    expect(campoDoCodigo()).toHaveValue("99")
  })

  it("com o processo encerrado não há sugestão", async () => {
    comDfd([{ description: "Papel A4", unit: "RESMA", quantity: 10, specification: null }])
    renderizar(
      <SomenteLeitura value={true}>
        <ItensDaDemanda processoId={PROCESSO} />
      </SomenteLeitura>,
    )
    expect(await screen.findByText("Papel A4")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Sugerir Código" })).not.toBeInTheDocument()
  })
})
