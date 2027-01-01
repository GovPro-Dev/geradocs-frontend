import { HttpResponse, http } from "msw"
import { beforeEach, describe, expect, it } from "vitest"

import { BuscaDePrecos } from "@/components/documentos/busca-de-precos"
import { PainelAlternativasMercado } from "@/components/documentos/painel-alternativas-mercado"
import { Providers } from "@/components/shared/providers"
import { urlDaApi } from "@/lib/teste/handlers"
import { cleanup, renderizar, screen, userEvent, waitFor, within } from "@/lib/teste/renderizar"
import { servidor } from "@/lib/teste/servidor-msw"

const RAIZ = `${urlDaApi}/procurement-processes/:id`
const ESPERA = { timeout: 5000 }
const TONER = { id: "t1", description: "Toner preto", unit: "UN", total: 40, summable: true, byDepartment: [] }
const PAPEL = { id: "p1", description: "Papel A4", unit: "RESMA", total: 10, summable: false, byDepartment: [] }
const PAGINA = {
  id: "i1", description: "Página impressa", unit: "Página", quantity: 100000, catalogCode: "27502",
  calculation: "40 × 2.500 = 100.000", warnings: [] as string[], assumptions: ["2.500"],
  replaces: [{ itemId: "t1", description: "Toner preto", total: 40, unit: "UN" }],
}
const alternativa = (id: string, name: string, selected: boolean, items: object[] = []) => ({
  id, name, description: `Descrição de ${name}`, advantages: "Boa", disadvantages: null, sourceReference: null, selected,
  createdAt: "2026-12-23T12:00:00Z", updatedAt: "2026-12-23T12:00:00Z", items,
})

let lista: ReturnType<typeof alternativa>[] = []
let gravado: unknown = null

function comProposta(resposta: () => Response) {
  servidor.use(http.post(`${RAIZ}/market-alternatives/:a/items/proposal`, resposta))
}

beforeEach(() => {
  gravado = null
  lista = [alternativa("a1", "Compra", true), alternativa("a2", "Outsourcing", false, [PAGINA])]
  servidor.use(
    http.get(`${urlDaApi}/ai/status`, () => HttpResponse.json({ available: true })),
    http.get(`${RAIZ}/demand-consolidation`, () =>
      HttpResponse.json({ items: [TONER, PAPEL], pricedItems: [TONER, PAPEL], incongruences: [] })),
    http.get(`${RAIZ}/market-alternatives`, () => HttpResponse.json(lista)),
    http.put(`${RAIZ}/market-alternatives/:a`, async ({ request, params }) => {
      gravado = await request.json()
      lista = lista.map((item) => ({ ...item, selected: item.id === params.a }))
      return HttpResponse.json(lista.find((item) => item.id === params.a))
    }),
    http.put(`${RAIZ}/market-alternatives/:a/items`, async ({ request, params }) => {
      gravado = await request.json()
      lista = lista.map((item) => (item.id === params.a ? { ...item, items: [PAGINA] } : item))
      return HttpResponse.json(lista.find((item) => item.id === params.a))
    }),
  )
})

const abrir = () =>
  renderizar(
    <Providers>
      <PainelAlternativasMercado processoId="processo" />
    </Providers>,
  )

const botao = (name: string | RegExp) => screen.findByRole("button", { name }, ESPERA)

describe("a solução escolhida define o que se cota (decisão 181)", () => {
  it("escolhe outra solução pela lista, e ela passa a mostrar os itens dela para alterar", async () => {
    abrir()
    expect(await screen.findByText(/Os itens dos DFDs. Se esta solução compra outra coisa/)).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Alterar Itens" })).not.toBeInTheDocument()
    expect(screen.getByText(/100\.000,00 Página, no lugar de Toner preto/)).toBeInTheDocument()
    expect(screen.getByText("Conta: 40 × 2.500 = 100.000")).toBeInTheDocument()
    expect(screen.getByText("Confirme: 2.500 não vem dos DFDs.")).toBeInTheDocument()

    await userEvent.click(await botao("Escolher Esta Solução Outsourcing"))
    expect(await screen.findByText("Outsourcing é a solução escolhida.")).toBeInTheDocument()
    expect(gravado).toEqual({ name: "Outsourcing", description: "Descrição de Outsourcing", advantages: "Boa",
      disadvantages: null, sourceReference: null, selected: true })
    expect(await botao("Alterar Itens")).toBeInTheDocument()
  })

  it("o processo encerrado recusa a troca e a remoção, e a tela diz por quê", async () => {
    const recusa = () => HttpResponse.json({ title: "Regra", status: 400, detail: "O processo está encerrado." }, { status: 400 })
    servidor.use(
      http.put(`${RAIZ}/market-alternatives/:a`, recusa),
      http.delete(`${RAIZ}/market-alternatives/:a`, recusa),
    )
    abrir()
    await userEvent.click(await botao("Escolher Esta Solução Outsourcing"))
    expect(await screen.findByText("O processo está encerrado.")).toBeInTheDocument()
    await userEvent.click(await botao("Remover Compra"))
    await waitFor(() => expect(screen.getAllByText("O processo está encerrado.").length).toBeGreaterThan(0))
  })

  it("informa à mão o que se compra no lugar do toner", async () => {
    abrir()
    await userEvent.click(await botao("Cotar Outros Itens"))
    const item = within(await screen.findByRole("group", { name: "Item 1" }))
    expect(await botao("Salvar Itens")).toBeDisabled()
    expect(screen.getByText("Informe a descrição do item.")).toBeInTheDocument()
    await userEvent.type(item.getByRole("textbox", { name: /Descrição/ }), "Página impressa")
    await userEvent.click(item.getByRole("button", { name: /Unidade/ }))
    await userEvent.click(await screen.findByRole("option", { name: "Outra (informar)" }))
    await userEvent.type(item.getByRole("textbox", { name: "Unidade: informe qual" }), "Página")
    await userEvent.type(item.getByRole("textbox", { name: /Quantidade/ }), "100000")
    await userEvent.type(item.getByRole("textbox", { name: /Código do Catálogo/ }), "27.502")
    // O total só aparece no item que soma: as secretarias pediram o papel em unidades diferentes.
    expect(item.getByRole("checkbox", { name: /Toner preto \(40,00/ })).not.toBeChecked()
    expect(item.getByRole("checkbox", { name: "Papel A4" })).toBeInTheDocument()
    await userEvent.click(item.getByRole("checkbox", { name: /Toner preto/ }))
    await userEvent.click(item.getByRole("checkbox", { name: "Papel A4" }))
    await userEvent.click(item.getByRole("checkbox", { name: "Papel A4" }))
    await userEvent.type(item.getByRole("textbox", { name: /Conta/ }), "40 × 2.500 = 100.000")
    await userEvent.click(await botao("Salvar Itens"))

    expect(await screen.findByText("Itens salvos. A Cotação já usa a lista nova.")).toBeInTheDocument()
    expect(gravado).toEqual({ items: [{ description: "Página impressa", unit: "Página", quantity: 100000,
      catalogCode: "27502", calculation: "40 × 2.500 = 100.000", replaces: ["t1"] }] })
    expect(await botao("Alterar Itens")).toBeInTheDocument()
    expect(window.sessionStorage.getItem("geradocs:rascunho:itens-da-solucao:a1")).toBeNull()
  })

  it("a IA propõe, a pessoa confere, desfaz ou completa o que falta", async () => {
    comProposta(() => HttpResponse.json({ items: [
      { description: "Página impressa", unit: "Página", quantity: null, calculation: null, replaces: ["t1"],
        note: "Informe quantas páginas cada toner rende.", premises: [] },
    ] }))
    abrir()
    await userEvent.click(await botao("Cotar Outros Itens"))
    await userEvent.click(await botao("Propor com IA"))
    expect(await screen.findByText("Informe quantas páginas cada toner rende.")).toBeInTheDocument()
    expect(screen.getByRole("textbox", { name: /Descrição/ })).toHaveValue("Página impressa")
    expect(screen.getByRole("checkbox", { name: /Toner preto/ })).toBeChecked()
    expect(await botao("Salvar Itens")).toBeDisabled()
    expect(gravado).toBeNull()

    await userEvent.click(await botao("Desfazer"))
    expect(screen.getByRole("textbox", { name: /Descrição/ })).toHaveValue("")
    expect(screen.queryByText(/Proposta da IA/)).not.toBeInTheDocument()
  })

  it("enquanto a IA lê, os campos não aceitam o que se perderia, e desfazer devolve o digitado", async () => {
    let responder = () => {}
    const espera = new Promise<void>((fim) => (responder = fim))
    servidor.use(http.post(`${RAIZ}/market-alternatives/:a/items/proposal`, async () => {
      await espera
      return HttpResponse.json({ items: [
        { description: "Página impressa", unit: "Página", quantity: 5, calculation: null, replaces: [], note: null, premises: [] },
      ] })
    }))
    abrir()
    await userEvent.click(await botao("Cotar Outros Itens"))
    await userEvent.type(await screen.findByRole("textbox", { name: /Descrição/ }), "Digitado antes")
    await userEvent.click(await botao("Propor com IA"))

    expect(await botao("Lendo o Processo...")).toBeDisabled()
    expect(screen.getByRole("textbox", { name: /Descrição/ })).toBeDisabled()
    expect(screen.getByRole("textbox", { name: /Quantidade/ })).toBeDisabled()
    expect(screen.getByRole("button", { name: /Unidade/ })).toBeDisabled()
    expect(screen.getByRole("checkbox", { name: "Papel A4" })).toBeDisabled()
    expect(screen.getByRole("button", { name: "Adicionar Item" })).toBeDisabled()
    expect(screen.getByRole("button", { name: "Remover Item 1" })).toBeDisabled()

    responder()
    expect(await screen.findByText(/Proposta da IA/)).toBeInTheDocument()
    expect(screen.getByRole("textbox", { name: /Descrição/ })).toHaveValue("Página impressa")
    expect(screen.getByRole("textbox", { name: /Descrição/ })).toBeEnabled()
    await userEvent.click(await botao("Desfazer"))
    expect(screen.getByRole("textbox", { name: /Descrição/ })).toHaveValue("Digitado antes")
  })

  it("enquanto salva, os campos não aceitam o que se perderia", async () => {
    lista = [alternativa("a2", "Outsourcing", true, [PAGINA])]
    let responder = () => {}
    const espera = new Promise<void>((fim) => (responder = fim))
    servidor.use(http.put(`${RAIZ}/market-alternatives/:a/items`, async () => {
      await espera
      return HttpResponse.json(lista[0])
    }))
    abrir()
    await userEvent.click(await botao("Alterar Itens"))
    await userEvent.click(await botao("Salvar Itens"))
    expect(await botao("Salvando...")).toBeDisabled()
    expect(screen.getByRole("textbox", { name: /Descrição/ })).toBeDisabled()
    expect(screen.getByRole("button", { name: "Adicionar Item" })).toBeDisabled()
    responder()
    expect(await botao("Alterar Itens")).toBeInTheDocument()
  })

  it("o aviso do que falta sai com a quantidade informada, e volta se ela for apagada", async () => {
    comProposta(() => HttpResponse.json({ items: [
      { description: "Página impressa", unit: "Página", quantity: null, calculation: null, replaces: ["t1"],
        note: "Informe quantas páginas cada toner rende.", premises: [] },
    ] }))
    abrir()
    await userEvent.click(await botao("Cotar Outros Itens"))
    await userEvent.click(await botao("Propor com IA"))
    const falta = "Informe quantas páginas cada toner rende."
    expect(await screen.findByText(falta)).toBeInTheDocument()
    await userEvent.type(screen.getByRole("textbox", { name: /Quantidade/ }), "100000")
    expect(screen.queryByText(falta)).not.toBeInTheDocument()
    await userEvent.clear(screen.getByRole("textbox", { name: /Quantidade/ }))
    expect(screen.getByText(falta)).toBeInTheDocument()
  })

  it("remover um item não passa a escolha da unidade dele ao seguinte", async () => {
    abrir()
    await userEvent.click(await botao("Cotar Outros Itens"))
    await userEvent.click(await botao("Adicionar Item"))
    const escolher = async (numero: number, opcao: string) => {
      const item = within(screen.getByRole("group", { name: `Item ${numero}` }))
      await userEvent.click(item.getByRole("button", { name: /Unidade/ }))
      await userEvent.click(await screen.findByRole("option", { name: opcao }))
    }
    await escolher(1, "Outra (informar)")
    await escolher(2, "Unidade (UN)")
    await userEvent.click(await botao("Remover Item 1"))
    expect(screen.queryByRole("textbox", { name: "Unidade: informe qual" })).not.toBeInTheDocument()
    expect(screen.getByRole("button", { name: /Unidade/ })).toHaveTextContent("Unidade (UN)")
  })

  it("o rascunho não guarda a marca do item que saiu dos DFDs, e salvar não a envia", async () => {
    abrir()
    await userEvent.click(await botao("Cotar Outros Itens"))
    await userEvent.type(await screen.findByRole("textbox", { name: /Descrição/ }), "Serviço de impressão")
    await userEvent.click(screen.getByRole("button", { name: /Unidade/ }))
    await userEvent.click(await screen.findByRole("option", { name: "Unidade (UN)" }))
    await userEvent.type(screen.getByRole("textbox", { name: /Quantidade/ }), "5")
    await userEvent.click(screen.getByRole("checkbox", { name: /Toner preto/ }))
    await userEvent.click(screen.getByRole("checkbox", { name: "Papel A4" }))
    cleanup()
    // O DFD trocou o toner por outro item: o id de antes não existe mais.
    const outro = { ...TONER, id: "t2", description: "Toner colorido" }
    servidor.use(http.get(`${RAIZ}/demand-consolidation`, () =>
      HttpResponse.json({ items: [outro, PAPEL], pricedItems: [outro, PAPEL], incongruences: [] })))
    abrir()
    await waitFor(() => expect(screen.getByRole("textbox", { name: /Descrição/ })).toHaveValue("Serviço de impressão"), ESPERA)
    expect(window.sessionStorage.getItem("geradocs:rascunho:itens-da-solucao:a1")).not.toContain("t1")
    await userEvent.click(await botao("Salvar Itens"))
    await waitFor(() => expect(gravado).toMatchObject({ items: [{ replaces: ["p1"] }] }))
  })

  it("a marca de item que saiu dos DFDs com o formulário aberto não vai ao servidor", async () => {
    comProposta(() => HttpResponse.json({ items: [
      { description: "Página impressa", unit: "Página", quantity: 5, calculation: null, replaces: ["t1", "saiu"], note: null, premises: [] },
    ] }))
    abrir()
    await userEvent.click(await botao("Cotar Outros Itens"))
    await userEvent.click(await botao("Propor com IA"))
    expect(await screen.findByText(/Proposta da IA/)).toBeInTheDocument()
    await userEvent.click(await botao("Salvar Itens"))
    await waitFor(() => expect(gravado).toMatchObject({ items: [{ replaces: ["t1"] }] }))
  })

  it("a IA sem proposta e a IA que falha não mexem no formulário", async () => {
    comProposta(() => HttpResponse.json({ items: [] }))
    abrir()
    await userEvent.click(await botao("Cotar Outros Itens"))
    await userEvent.click(await botao("Propor com IA"))
    expect(await screen.findByText(/A IA não achou outro item/)).toBeInTheDocument()
    comProposta(() => HttpResponse.json({ title: "Regra", status: 400, detail: "Os DFDs ainda não têm itens." }, { status: 400 }))
    await userEvent.click(await botao("Propor com IA"))
    expect(await screen.findByText("Os DFDs ainda não têm itens.")).toBeInTheDocument()
    expect(screen.getByRole("textbox", { name: /Descrição/ })).toHaveValue("")
  })

  it("a IA que leu só parte da demanda avisa junto da proposta, e também quando não propõe nada (decisão 183)", async () => {
    const aviso = "A IA leu só os 100 primeiros itens da demanda. Itens de fora: 1, a partir de “Item 101”. Confira-os antes de salvar."
    comProposta(() => HttpResponse.json({ warnings: [aviso], items: [
      { description: "Página impressa", unit: "Página", quantity: 5, calculation: null, replaces: [], note: null, premises: [] },
    ] }))
    abrir()
    await userEvent.click(await botao("Cotar Outros Itens"))
    await userEvent.click(await botao("Propor com IA"))
    expect(await screen.findByText(aviso)).toBeInTheDocument()
    await userEvent.click(await botao("Desfazer"))
    expect(screen.queryByText(aviso)).not.toBeInTheDocument()

    comProposta(() => HttpResponse.json({ warnings: [aviso], items: [] }))
    await userEvent.click(await botao("Propor com IA"))
    expect(await screen.findByText(aviso)).toBeInTheDocument()
    expect(screen.queryByText(/Proposta da IA/)).not.toBeInTheDocument()
  })

  it("o que ficou fora do que a IA leu vem com a frase inteira, como o servidor a escreveu (§199)", async () => {
    const aviso = "A IA deixou de fora, da seção “Modelo de Gestão do Contrato” do documento TR, em elaboração: Fiscalização Técnica e Fiscalização Administrativa, em parte; começo da seção e Preposto, por tamanho; 3 cláusulas “(Se for o caso)” ainda não escolhidas."
    comProposta(() => HttpResponse.json({ warnings: [aviso], items: [] }))
    abrir()
    await userEvent.click(await botao("Cotar Outros Itens"))
    await userEvent.click(await botao("Propor com IA"))
    expect(await screen.findByText(aviso)).toBeInTheDocument()
  })

  it("sem IA na instalação, só o preenchimento à mão", async () => {
    servidor.use(http.get(`${urlDaApi}/ai/status`, () => HttpResponse.json({ available: false })))
    abrir()
    await userEvent.click(await botao("Cotar Outros Itens"))
    expect(await botao("Adicionar Item")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Propor com IA" })).not.toBeInTheDocument()
  })

  it("tirar todos os itens volta a cotar os dos DFDs; a recusa do servidor mantém o digitado", async () => {
    lista = [alternativa("a2", "Outsourcing", true, [{ ...PAGINA, warnings: ["O DFD mudou depois da conta."] }])]
    abrir()
    expect(await screen.findByText("O DFD mudou depois da conta.")).toBeInTheDocument()
    await userEvent.click(await botao("Alterar Itens"))
    await userEvent.click(await botao("Adicionar Item"))
    expect(screen.getByText("Informe a descrição do item 2.")).toBeInTheDocument()
    await userEvent.click(await botao("Remover Item 2"))

    servidor.use(http.put(`${RAIZ}/market-alternatives/:a/items`, () =>
      HttpResponse.json({ title: "Regra", status: 400, detail: "“Toner” já é item do DFD." }, { status: 400 })))
    await userEvent.click(await botao("Salvar Itens"))
    expect(await screen.findByText("“Toner” já é item do DFD.")).toBeInTheDocument()
    expect(screen.getByRole("textbox", { name: /Descrição/ })).toHaveValue("Página impressa")

    servidor.use(http.put(`${RAIZ}/market-alternatives/:a/items`, async ({ request }) => {
      gravado = await request.json()
      lista = [alternativa("a2", "Outsourcing", true)]
      return HttpResponse.json(lista[0])
    }))
    await userEvent.click(await botao("Remover Item 1"))
    expect(screen.getByText(/Sem itens aqui, o processo cota os itens dos DFDs/)).toBeInTheDocument()
    await userEvent.click(await botao("Salvar Itens"))
    expect(await screen.findByText("O processo volta a cotar os itens dos DFDs.")).toBeInTheDocument()
    expect(gravado).toEqual({ items: [] })
  })

  it("o digitado volta depois de atualizar, e cancelar o apaga (decisão 150)", async () => {
    abrir()
    await userEvent.click(await botao("Cotar Outros Itens"))
    await userEvent.type(await screen.findByRole("textbox", { name: /Descrição/ }), "Página")
    cleanup()
    abrir()
    await waitFor(() => expect(screen.getByRole("textbox", { name: /Descrição/ })).toHaveValue("Página"), ESPERA)
    await userEvent.click(await botao("Cancelar"))
    expect(await botao("Cotar Outros Itens")).toBeInTheDocument()
    expect(window.sessionStorage.getItem("geradocs:rascunho:itens-da-solucao:a1")).toBeNull()
  })

  it("sem os itens dos DFDs na mão, o formulário não abre em branco", async () => {
    servidor.use(http.get(`${RAIZ}/demand-consolidation`, () => new HttpResponse(null, { status: 500 })))
    abrir()
    await userEvent.click(await botao("Cotar Outros Itens"))
    expect(await screen.findByText(/Não foi possível carregar os itens dos DFDs/, undefined, ESPERA)).toBeInTheDocument()
    await userEvent.click(await botao("Fechar"))
    expect(await botao("Cotar Outros Itens")).toBeInTheDocument()
  })

  it("a busca de preços oferece o item da solução, e não o que ela substitui", async () => {
    servidor.use(
      http.get(`${RAIZ}/demand-consolidation`, () => HttpResponse.json({ items: [TONER, PAPEL], incongruences: [],
        pricedItems: [PAPEL, { ...TONER, id: "i1", description: "Página impressa", unit: "Página", total: 100000 }] })),
      http.get(`${RAIZ}/price-quotes`, () => HttpResponse.json([])),
    )
    renderizar(<Providers><BuscaDePrecos processoId="processo" onFechar={() => {}} /></Providers>)
    await userEvent.click(await screen.findByRole("button", { name: /Item/ }, ESPERA))
    expect(await screen.findByRole("option", { name: /Página impressa/ })).toBeInTheDocument()
    expect(screen.queryByRole("option", { name: /Toner/ })).not.toBeInTheDocument()
  })

  it("cada número da conta que não é da demanda mostra o trecho de onde veio", async () => {
    comProposta(() => HttpResponse.json({
      items: [{
        description: "Página impressa", unit: "Página", quantity: 100000, calculation: "40 × 2.500 = 100.000", replaces: [],
        premises: [{ number: "2.500", source: "cada toner rende 2.500 páginas" }],
      }],
      warnings: [],
    }))
    abrir()
    await userEvent.click(await botao("Cotar Outros Itens"))
    await userEvent.click(await botao("Propor com IA"))
    const origens = await screen.findByRole("list", { name: "De onde vêm os números da conta" })
    expect(origens).toHaveTextContent("2.500: “cada toner rende 2.500 páginas”")
  })

  it("a proposta que veio só com avisos não diz que a solução compra o que os DFDs pediram", async () => {
    comProposta(() => HttpResponse.json({ items: [], warnings: ["Descartado “Toner”: a conta não fecha."] }))
    abrir()
    await userEvent.click(await botao("Cotar Outros Itens"))
    await userEvent.click(await botao("Propor com IA"))
    expect(await screen.findByText("A IA não propôs itens. Veja o motivo no aviso.")).toBeInTheDocument()
    expect(screen.getByText("Descartado “Toner”: a conta não fecha.")).toBeInTheDocument()
    expect(screen.queryByText(/esta solução compra o que os DFDs pediram/)).not.toBeInTheDocument()
  })
})
