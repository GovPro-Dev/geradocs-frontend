import { HttpResponse, http } from "msw"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { PesquisaDireta } from "@/components/documentos/pesquisa-direta"
import { Providers } from "@/components/shared/providers"
import { achadoApi, comConferenciaDaPesquisa, conferenciaComAchadosApi } from "@/lib/teste/conferencia-da-pesquisa"
import { problema } from "@/lib/teste/fixtures-api"
import { urlDaApi } from "@/lib/teste/handlers"
import { comPedidosDeCotacao, enviadoApi, PAPEL, pedidoApi, ROTA_DOS_PEDIDOS } from "@/lib/teste/pesquisa-direta"
import { cleanup, renderizar, screen, userEvent, waitFor, within } from "@/lib/teste/renderizar"
import { servidor } from "@/lib/teste/servidor-msw"
import { salvarArquivo } from "@/lib/navegador/salvar-arquivo"

/**
 * A pesquisa direta com fornecedores na tela (§174): o servidor gera o ofício, envia por fora e registra o que
 * aconteceu. Nada aqui espera o fornecedor nem outra pessoa.
 */
vi.mock("@/lib/navegador/salvar-arquivo", () => ({ salvarArquivo: vi.fn() }))

const PROCESSO = "proc-1"
/** A consulta que falha é tentada de novo antes de virar erro na tela. */
const COM_NOVA_TENTATIVA = { timeout: 5000 }
const ITENS = [
  { id: "item-papel", description: "Papel A4", unit: "RESMA", total: 1500, summable: true, byDepartment: [] },
  { id: "item-caneta", description: "Caneta azul", unit: "UN", total: 200, summable: true, byDepartment: [] },
]
const DESFECHO = { kind: "NO_ANSWER", on: "2026-12-22" }

const comDemanda = (itens: object[] = ITENS) =>
  servidor.use(
    http.get(`${urlDaApi}/procurement-processes/:id/demand-consolidation`, () =>
      HttpResponse.json({ items: itens, incongruences: [] }),
    ),
  )

/** Grava pela rota, guarda o corpo e troca a lista pelo que o servidor passa a responder. */
function gravando(metodo: "post" | "put" | "delete", caminho: string, inicial: object[], depois: object[]) {
  const corpos: unknown[] = []
  let lista = inicial
  comPedidosDeCotacao(() => lista)
  servidor.use(
    http[metodo](`${ROTA_DOS_PEDIDOS}${caminho}`, async ({ request }) => {
      if (request.headers.get("content-type")?.includes("multipart")) {
        const partes = await request.formData()
        corpos.push(JSON.parse(await (partes.get("dados") as File).text()))
      } else {
        const texto = await request.text()
        corpos.push(texto === "" ? null : JSON.parse(texto))
      }
      lista = depois
      return depois.length === 0 ? new HttpResponse(null, { status: 204 }) : HttpResponse.json(depois.at(-1))
    }),
  )
  return corpos
}

const abrir = (somenteLeitura = false) =>
  renderizar(
    <Providers>
      <PesquisaDireta processoId={PROCESSO} somenteLeitura={somenteLeitura} />
    </Providers>,
  )
const botao = (name: string | RegExp) => screen.findByRole("button", { name })
const clicar = async (name: string | RegExp) => userEvent.click(await botao(name))
const digitar = async (name: string, texto: string) => {
  const campo = screen.getByRole("textbox", { name })
  await userEvent.clear(campo)
  await userEvent.type(campo, texto)
}
const semBotao = (name: string | RegExp) => expect(screen.queryByRole("button", { name })).not.toBeInTheDocument()

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-23T15:00:00Z") })
  sessionStorage.clear()
  comDemanda()
})
afterEach(() => {
  vi.useRealTimers()
  vi.mocked(salvarArquivo).mockClear()
})

describe("o pedido de cotação", () => {
  it("é gerado com os itens da demanda já marcados, e o botão diz o que falta", async () => {
    const corpos = gravando("post", "", [], [pedidoApi()])
    abrir()

    await clicar("Novo Pedido")
    const gerar = await botao("Gerar Ofício")
    expect(gerar).toBeDisabled()
    expect(gerar).toHaveAccessibleDescription("Informe o nome do fornecedor.")
    expect(screen.getByText("Itens do Pedido * (2 de 2)")).toBeInTheDocument()

    await digitar("Fornecedor", "Alfa Papéis Ltda")
    expect(gerar).toHaveAccessibleDescription("Diga por que este fornecedor foi escolhido.")
    await userEvent.click(screen.getByRole("checkbox", { name: "Atende o município" }))
    await userEvent.click(screen.getByRole("checkbox", { name: "Tem cadastro no órgão" }))
    await userEvent.click(screen.getByRole("checkbox", { name: "Tem cadastro no órgão" }))
    await digitar("Outro motivo da escolha", "Entrega no dia")
    await userEvent.click(screen.getByRole("checkbox", { name: /Papel A4/ }))
    await userEvent.click(screen.getByRole("checkbox", { name: /Papel A4/ }))
    await userEvent.click(screen.getByRole("checkbox", { name: /Caneta azul/ }))
    await digitar("Por Onde Responder", "compras@orgao.test")
    await digitar("Local de Entrega ou Execução", "Almoxarifado")
    await digitar("Prazo de Entrega ou Execução", "10 dias")
    await digitar("Pagamento", "30 dias")
    expect(gerar).toBeEnabled()
    await userEvent.click(gerar)

    expect(await screen.findByText("Nº 1 · Alfa Papéis Ltda")).toBeInTheDocument()
    expect(screen.getByText("Não Enviado")).toBeInTheDocument()
    expect(corpos).toEqual([
      expect.objectContaining({
        supplierName: "Alfa Papéis Ltda",
        reasons: ["SERVES_CITY"],
        choiceNote: "Entrega no dia",
        itemIds: ["item-papel"],
        responseDeadline: "2026-12-30",
      }),
    ])
    await waitFor(() => semBotao("Gerar Ofício"))
    // O pedido gravado não deixa rascunho: abrir de novo começa um fornecedor em branco.
    await clicar("Novo Pedido")
    expect(await screen.findByRole("textbox", { name: "Fornecedor" })).toHaveValue("")
    // As condições do anterior vêm preenchidas, para as propostas serem comparáveis.
    expect(screen.getByRole("textbox", { name: "Pagamento" })).toHaveValue("Até 30 dias")
  })

  it("nasce com as condições que o TR já diz, e a origem some quando o servidor muda o texto", async () => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/purchase-conditions`, () =>
        HttpResponse.json([
          { field: "PAYMENT", value: "Em até 10 dias.", documentType: "TR", sectionCode: "7", sectionTitle: "Pagamento" },
          { field: "DELIVERY_DEADLINE", value: "30 dias" },
        ]),
      ),
    )
    abrir()
    await clicar("Novo Pedido")

    expect(await screen.findByRole("textbox", { name: "Pagamento" })).toHaveValue("Em até 10 dias.")
    expect(screen.getByText('Do TR, "Pagamento". Confira.')).toBeInTheDocument()
    expect(screen.getByRole("textbox", { name: "Prazo de Entrega ou Execução" })).toHaveValue("30 dias")
    expect(screen.getByText("Do DFD. Confira.")).toBeInTheDocument()
    expect(screen.getByRole("textbox", { name: "Garantia" })).toHaveValue("")

    // No ofício, a condição é uma linha só: a quebra vira espaço.
    await digitar("Pagamento", "Em até{enter}20 dias.")
    expect(screen.getByRole("textbox", { name: "Pagamento" })).toHaveValue("Em até 20 dias.")
    expect(screen.queryByText('Do TR, "Pagamento". Confira.')).not.toBeInTheDocument()
  })

  it("abre em branco quando as condições não carregam", async () => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/purchase-conditions`, () => new HttpResponse(null, { status: 500 })),
    )
    abrir()
    await clicar("Novo Pedido")

    expect(await screen.findByRole("textbox", { name: "Pagamento" })).toHaveValue("")
  })

  it("o rascunho com item que saiu da demanda não leva o item antigo ao ofício (§199)", async () => {
    const corpos = gravando("post", "", [], [pedidoApi()])
    const rascunho = {
      fornecedor: "Alfa Papéis Ltda",
      documento: "",
      email: "",
      telefone: "",
      motivos: ["SERVES_CITY"],
      motivoLivre: "",
      prazoDeResposta: "2026-12-30",
      itens: ["item-que-saiu", "item-papel"],
      localDeEntrega: "Almoxarifado",
      prazoDeEntrega: "10 dias",
      pagamento: "30 dias",
      garantia: "",
      outrasCondicoes: "",
      responderPara: "compras@orgao.test",
    }
    sessionStorage.setItem(
      `geradocs:rascunho:pedido-de-cotacao:${PROCESSO}:novo`,
      JSON.stringify({ base: "{}", valores: rascunho }),
    )
    abrir()

    // A saída de um item diz que a compra mudou: o que entrou no lugar dele também vai.
    expect(await screen.findByText("Itens do Pedido * (2 de 2)")).toBeInTheDocument()
    await userEvent.click(screen.getByRole("checkbox", { name: /Caneta azul/ }))
    expect(screen.getByText("Itens do Pedido * (1 de 2)")).toBeInTheDocument()
    await clicar("Gerar Ofício")
    await waitFor(() => expect(corpos).toEqual([expect.objectContaining({ itemIds: ["item-papel"] })]))
  })

  it("o pedido novo marca tudo o que se cota quando a solução trocou um item do anterior (decisão 181)", async () => {
    const pagina = { ...ITENS[1]!, id: "item-pagina", description: "Página impressa" }
    servidor.use(http.get(`${urlDaApi}/procurement-processes/:id/demand-consolidation`, () =>
      HttpResponse.json({ items: ITENS, pricedItems: [ITENS[0], pagina], incongruences: [] })))
    comPedidosDeCotacao([pedidoApi()])
    abrir()
    await clicar("Novo Pedido")
    expect(await screen.findByText("Itens do Pedido * (2 de 2)")).toBeInTheDocument()
    expect(screen.getByRole("checkbox", { name: /Página impressa/ })).toBeChecked()
    await clicar("Cancelar")
    // A correção é do ofício que foi feito com aqueles itens: o novo não entra sozinho.
    await clicar("Corrigir")
    expect(await screen.findByText("Itens do Pedido * (1 de 2)")).toBeInTheDocument()
  })

  it("o pedido novo repete a escolha do anterior enquanto o que se cota é o mesmo", async () => {
    comPedidosDeCotacao([pedidoApi({ items: [PAPEL] })])
    abrir()
    await clicar("Novo Pedido")
    expect(await screen.findByText("Itens do Pedido * (1 de 2)")).toBeInTheDocument()
  })

  it("não enviado se corrige, com o item que saiu da demanda desmarcado", async () => {
    comDemanda([ITENS[0]!])
    const corpos = gravando("put", "/pedido-1", [pedidoApi()], [pedidoApi({ supplierName: "Alfa e Filhos Ltda" })])
    abrir()

    await clicar("Corrigir")
    await screen.findByText("Itens do Pedido * (1 de 1)")
    await digitar("Fornecedor", "Alfa e Filhos Ltda")
    await clicar("Salvar e Gerar Ofício")

    expect(await screen.findByText("Nº 1 · Alfa e Filhos Ltda")).toBeInTheDocument()
    expect(corpos).toEqual([expect.objectContaining({ supplierName: "Alfa e Filhos Ltda", itemIds: ["item-papel"] })])
  })

  it("não enviado se exclui depois de confirmar", async () => {
    const corpos = gravando("delete", "/pedido-1", [pedidoApi()], [])
    abrir()

    await clicar("Excluir")
    await clicar("Cancelar")
    await clicar("Excluir")
    await clicar("Excluir Pedido")

    expect(await screen.findByText("Pedido excluído.")).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByText(/Nº 1/)).not.toBeInTheDocument())
    expect(corpos).toEqual([null])
  })

  it("o que foi digitado e não gravado volta aberto depois de atualizar", async () => {
    comPedidosDeCotacao([])
    abrir()
    await clicar("Novo Pedido")
    await screen.findByRole("textbox", { name: "Fornecedor" })
    await digitar("Fornecedor", "Alfa")
    cleanup()

    abrir()
    await waitFor(() => expect(screen.getByRole("textbox", { name: "Fornecedor" })).toHaveValue("Alfa"))
    await clicar("Cancelar")
    await clicar("Novo Pedido")
    expect(await screen.findByRole("textbox", { name: "Fornecedor" })).toHaveValue("")
  })

  it("sem item na demanda, ou sem conseguir lê-la, a tela diz e fecha", async () => {
    comPedidosDeCotacao([])
    comDemanda([])
    abrir()
    await clicar("Novo Pedido")
    expect(await screen.findByText(/O processo ainda não tem itens/)).toBeInTheDocument()
    await clicar("Fechar")
    await botao("Novo Pedido")
    cleanup()

    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/demand-consolidation`, () => new HttpResponse(null, { status: 500 })),
    )
    abrir()
    await clicar("Novo Pedido")
    expect(await screen.findByText(/Não foi possível carregar os itens do processo/, {}, COM_NOVA_TENTATIVA)).toBeInTheDocument()
  })

  it("a recusa do servidor aparece e o formulário fica", async () => {
    comPedidosDeCotacao([pedidoApi()])
    servidor.use(
      http.put(`${ROTA_DOS_PEDIDOS}/pedido-1`, () =>
        HttpResponse.json(problema(400, "Este pedido já foi enviado."), { status: 400 }),
      ),
    )
    abrir()
    await clicar("Corrigir")
    await clicar("Salvar e Gerar Ofício")
    expect(await screen.findByText("Este pedido já foi enviado.")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Salvar e Gerar Ofício" })).toBeInTheDocument()
  })
})

describe("o ofício", () => {
  it("é baixado em PDF e em DOCX, com o nome do servidor ou um da tela", async () => {
    comPedidosDeCotacao([pedidoApi()])
    servidor.use(
      http.get(`${ROTA_DOS_PEDIDOS}/pedido-1/letter`, ({ request }) =>
        new URL(request.url).searchParams.get("format") === "PDF"
          ? new HttpResponse("pdf", { headers: { "Content-Disposition": 'attachment; filename="PEDIDO-1.pdf"' } })
          : new HttpResponse("docx"),
      ),
    )
    abrir()

    await clicar("Ofício PDF")
    await waitFor(() => expect(salvarArquivo).toHaveBeenCalledWith(expect.anything(), "PEDIDO-1.pdf"))
    await clicar("Ofício DOCX")
    await waitFor(() => expect(salvarArquivo).toHaveBeenCalledWith(expect.anything(), "pedido-de-cotacao-1.docx"))
  })

  it("que não baixou diz por quê", async () => {
    comPedidosDeCotacao([pedidoApi()])
    servidor.use(
      http.get(`${ROTA_DOS_PEDIDOS}/pedido-1/letter`, () =>
        HttpResponse.json(problema(404, "Ofício do pedido de cotação não encontrado."), { status: 404 }),
      ),
    )
    abrir()
    await clicar("Ofício PDF")
    expect(await screen.findByText("Ofício do pedido de cotação não encontrado.")).toBeInTheDocument()
    expect(salvarArquivo).not.toHaveBeenCalled()
  })
})

describe("o envio e o desfecho", () => {
  it("o envio é registrado com a data, o meio e a observação", async () => {
    const corpos = gravando("put", "/pedido-1/sending", [pedidoApi()], [enviadoApi()])
    abrir()

    await clicar("Registrar Envio")
    expect(screen.getByText(/A plataforma não envia o ofício/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: /Por Onde/ }))
    await userEvent.click(await screen.findByRole("option", { name: "Protocolo do órgão" }))
    await digitar("Observação do envio", "protocolo nº 12")
    await clicar("Registrar Envio")

    expect(await screen.findByText("Aguardando Resposta")).toBeInTheDocument()
    expect(corpos).toEqual([{ sentOn: "2026-12-23", channel: "PROTOCOL", note: "protocolo nº 12" }])
    semBotao("Corrigir")
    semBotao("Excluir")
  })

  it("a data do envio fica entre a do pedido e hoje", async () => {
    comPedidosDeCotacao([pedidoApi()])
    abrir()
    await clicar("Registrar Envio")
    await digitar("Enviado Em", "19/12/2026")
    expect(await botao("Registrar Envio")).toHaveAccessibleDescription("A data fica entre 20/12/2026 e hoje.")
  })

  it("'não respondeu' vale com o prazo ainda correndo", async () => {
    const corpos = gravando("put", "/pedido-1/no-response", [enviadoApi()], [
      enviadoApi({ status: "DECLINED", outcome: { kind: "DECLINED", on: "2026-12-23", note: "Sem estoque" } }),
    ])
    abrir()

    await clicar("Não Respondeu")
    expect(screen.getByText(/Registre agora: a resposta que chegar depois ainda entra\./)).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: /O Que Houve/ }))
    await userEvent.click(await screen.findByRole("option", { name: "Declinou de cotar" }))
    await digitar("Observação do desfecho", "Sem estoque")
    await clicar("Registrar")

    expect(await screen.findByText("Declinou")).toBeInTheDocument()
    expect(screen.getByText("Sem estoque")).toBeInTheDocument()
    expect(corpos).toEqual([{ kind: "DECLINED", on: "2026-12-23", note: "Sem estoque" }])
  })

  it("o prazo vencido é avisado, e o registro não fala mais em prazo", async () => {
    comPedidosDeCotacao([enviadoApi({ responseDeadline: "2026-12-22" })])
    abrir()
    expect(await screen.findByText("Prazo Vencido")).toBeInTheDocument()
    await clicar("Não Respondeu")
    expect(screen.queryByText(/Registre agora: a resposta que chegar depois ainda entra\./)).not.toBeInTheDocument()
  })

  it.each([
    ["Desfazer Envio", "/pedido-1/sending", enviadoApi(), pedidoApi(), "Não Enviado"],
    ["Desfazer", "/pedido-1/outcome", enviadoApi({ status: "NO_ANSWER", outcome: DESFECHO }), enviadoApi(), "Aguardando Resposta"],
    [
      "Desfazer Resposta",
      "/pedido-1/outcome",
      enviadoApi({ status: "ANSWERED", outcome: { kind: "ANSWERED", on: "2026-12-22" } }),
      enviadoApi(),
      "Aguardando Resposta",
    ],
  ])("%s volta o pedido um passo", async (rotulo, caminho, antes, depois, etiqueta) => {
    const corpos = gravando("delete", caminho, [antes], [depois])
    abrir()
    await clicar(rotulo)
    expect(await screen.findByText(etiqueta)).toBeInTheDocument()
    expect(corpos).toHaveLength(1)
  })

  it("a resposta com preços na pesquisa diz como refazer, em vez de oferecer desfazer", async () => {
    comPedidosDeCotacao([
      enviadoApi({ status: "ANSWERED", outcome: { kind: "ANSWERED", on: "2026-12-22" }, quoteIds: ["c1"] }),
      enviadoApi({ id: "pedido-2", number: 2, status: "ANSWERED", outcome: { kind: "ANSWERED", on: "2026-12-22" }, quoteIds: ["c2", "c3"] }),
    ])
    abrir()
    expect(await screen.findByText(/1 preço está em Preços Coletados/)).toBeInTheDocument()
    expect(screen.getByText(/2 preços estão em Preços Coletados/)).toBeInTheDocument()
    semBotao("Desfazer Resposta")
  })

  it("a recusa do servidor ao registrar aparece", async () => {
    comPedidosDeCotacao([enviadoApi()])
    servidor.use(
      http.delete(`${ROTA_DOS_PEDIDOS}/pedido-1/sending`, () =>
        HttpResponse.json(problema(400, "O processo está encerrado."), { status: 400 }),
      ),
    )
    abrir()
    await clicar("Desfazer Envio")
    expect(await screen.findByText("O processo está encerrado.")).toBeInTheDocument()
  })
})

describe("a proposta", () => {
  it("vira preço coletado dos itens cotados, com o arquivo", async () => {
    const corpos = gravando("post", "/pedido-1/response", [enviadoApi({ status: "NO_ANSWER", outcome: DESFECHO })], [
      enviadoApi({ status: "ANSWERED", outcome: { kind: "ANSWERED", on: "2026-12-22" }, quoteIds: ["c1"] }),
    ])
    abrir()

    // A resposta que chega depois de "não respondeu" ainda entra.
    await clicar("Registrar Resposta")
    const registrar = await botao("Registrar Proposta")
    expect(registrar).toHaveAccessibleDescription("Informe o preço de pelo menos um item.")
    await digitar("Preço de Papel A4", "25,90")
    await digitar("Data da Proposta", "22/12/2026")
    await digitar("Válida Até", "20/02/2027")
    await digitar("Quem Assina", "Fulano de Teste")
    expect(screen.getByRole("textbox", { name: "CNPJ ou CPF da Proposta" })).toHaveValue("11.222.333/0001-81")
    await digitar("CNPJ ou CPF da Proposta", "11222333000181")
    await digitar("Observação da proposta", "Frete incluído")
    expect(registrar).toHaveAccessibleDescription("Anexe o arquivo da proposta.")
    await userEvent.upload(
      screen.getByLabelText("Arquivo da Proposta", { selector: "input" }),
      new File(["%PDF"], "proposta.pdf", { type: "application/pdf" }),
    )
    await userEvent.click(registrar)

    expect(await screen.findByText("Respondeu")).toBeInTheDocument()
    expect(screen.getByText("Proposta registrada, com 1 preço em Preços Coletados.")).toBeInTheDocument()
    expect(corpos).toEqual([
      {
        proposalDate: "2026-12-22",
        signer: "Fulano de Teste",
        supplierDocument: "11222333000181",
        validUntil: "2027-02-20",
        prices: [{ itemId: "item-papel", unitPrice: 25.9 }],
        note: "Frete incluído",
      },
    ])
  })

  it("recusada pelo servidor, fica na tela com o que foi digitado", async () => {
    comPedidosDeCotacao([enviadoApi()])
    servidor.use(
      http.post(`${ROTA_DOS_PEDIDOS}/pedido-1/response`, () =>
        HttpResponse.json(problema(400, "O arquivo não é um PDF válido."), { status: 400 }),
      ),
    )
    abrir()
    await clicar("Registrar Resposta")
    await digitar("Preço de Papel A4", "25,90")
    await digitar("Preço de Caneta azul", "1,20")
    await digitar("Data da Proposta", "22/12/2026")
    await digitar("Quem Assina", "Fulano de Teste")
    await userEvent.upload(
      screen.getByLabelText("Arquivo da Proposta", { selector: "input" }),
      new File(["x"], "proposta.pdf", { type: "application/pdf" }),
    )
    await clicar("Registrar Proposta")
    expect(await screen.findByText("O arquivo não é um PDF válido.")).toBeInTheDocument()
    expect(screen.getByRole("textbox", { name: "Preço de Papel A4" })).toHaveValue("25,90")
    cleanup()

    // Atualizar a página não perde a proposta digitada; só o arquivo é escolhido de novo.
    abrir()
    await waitFor(() => expect(screen.getByRole("textbox", { name: "Preço de Papel A4" })).toHaveValue("25,90"))
    expect(await botao("Registrar Proposta")).toHaveAccessibleDescription("Anexe o arquivo da proposta.")
  })
})

describe("a sugestão de fornecedores", () => {
  const ROTA = `${urlDaApi}/procurement-processes/:id/price-research/supplier-suggestions`
  const sugerido = (extras: object = {}) => ({
    name: "Beta Papéis Ltda",
    document: "11444777000161",
    wins: 3,
    lastWin: "2026-11-10",
    lastBuyer: "Prefeitura de Teste",
    lastCity: "Vitória",
    lastUf: "ES",
    proximity: "CITY",
    alreadyRequested: false,
    ...extras,
  })

  it("preenche o fornecedor e o motivo, por item, e marca quem já tem pedido", async () => {
    const itens: (string | null)[] = []
    comPedidosDeCotacao([])
    servidor.use(
      http.get(ROTA, ({ request }) => {
        itens.push(new URL(request.url).searchParams.get("itemId"))
        return HttpResponse.json({
          indexEmpty: false,
          nearCity: "Vitória/ES",
          suppliers: [
            sugerido(),
            sugerido({ name: "Gama", document: "11222333000181", wins: 1, alreadyRequested: true, proximity: null, lastCity: null, lastUf: null }),
            sugerido({ name: "Delta", document: "55666777000188", alreadyQuoted: true }),
          ],
        })
      }),
    )
    abrir()
    await clicar("Novo Pedido")
    await clicar("Sugerir Fornecedores")

    const lista = await screen.findByRole("list", { name: "Fornecedores sugeridos" })
    expect(within(lista).getByText(/11\.444\.777\/0001-61 · 3 vitórias, a última em 10\/11\/2026 · Prefeitura de Teste · Vitória\/ES/)).toBeInTheDocument()
    expect(within(lista).getByText(/1 vitória,/)).toBeInTheDocument()
    // "Já Tem Pedido" virou "Já Consultado": vale a raiz do CNPJ, e o pedido pode ter sido para outra filial (§199).
    const [, gama, delta] = within(lista).getAllByRole("listitem")
    expect(within(gama!).getByText("Já Consultado")).toBeInTheDocument()
    expect(within(gama!).queryByRole("button")).not.toBeInTheDocument()
    expect(within(delta!).getByText("Já Deu Preço")).toBeInTheDocument()
    expect(within(delta!).queryByRole("button")).not.toBeInTheDocument()
    expect(within(lista).getAllByRole("button", { name: "Usar" })).toHaveLength(1)
    expect(screen.getByText(/os mais próximos de Vitória\/ES primeiro/)).toBeInTheDocument()

    await userEvent.click(screen.getByRole("button", { name: /Item da sugestão/ }))
    await userEvent.click(await screen.findByRole("option", { name: "Caneta azul" }))
    await waitFor(() => expect(itens).toEqual(["item-papel", "item-caneta"]))

    await clicar("Usar")
    expect(screen.getByRole("textbox", { name: "Fornecedor" })).toHaveValue("Beta Papéis Ltda")
    expect(screen.getByRole("textbox", { name: "CNPJ ou CPF" })).toHaveValue("11.444.777/0001-61")
    expect(screen.getByRole("checkbox", { name: "Já forneceu à Administração Pública" })).toBeChecked()
    expect(screen.queryByRole("list", { name: "Fornecedores sugeridos" })).not.toBeInTheDocument()
  })

  it.each([
    [HttpResponse.json({ indexEmpty: true, suppliers: [] }), /Compras do PNCP indisponíveis/],
    [HttpResponse.json({ indexEmpty: false, suppliers: [] }), /Nenhum vencedor de compra parecida em 12 meses\./],
    [HttpResponse.json(problema(400, "Falhou a sugestão."), { status: 400 }), /Falhou a sugestão/],
  ])("sem o que sugerir, diz o motivo e segue", async (resposta, frase) => {
    comDemanda([ITENS[0]!])
    comPedidosDeCotacao([])
    servidor.use(http.get(ROTA, () => resposta.clone()))
    abrir()
    await clicar("Novo Pedido")
    await clicar("Sugerir Fornecedores")
    expect(await screen.findByText(frase, {}, COM_NOVA_TENTATIVA)).toBeInTheDocument()
    expect(screen.getByRole("textbox", { name: "Fornecedor" })).toBeInTheDocument()
  })
})

describe("a sugestão enquanto o PNCP responde (§210)", () => {
  const ROTA = `${urlDaApi}/procurement-processes/:id/price-research/supplier-suggestions`

  it("espera em vez de dizer que não há vencedor, e relê sozinha", async () => {
    comDemanda([ITENS[0]!])
    comPedidosDeCotacao([])
    let vezes = 0
    servidor.use(
      http.get(ROTA, () => HttpResponse.json({ indexEmpty: false, suppliers: [], pending: ++vezes === 1 })),
    )
    abrir()
    await clicar("Novo Pedido")
    await clicar("Sugerir Fornecedores")
    await waitFor(() => expect(vezes).toBe(1))
    expect(screen.queryByText(/Nenhum vencedor de compra parecida em 12 meses\./)).not.toBeInTheDocument()
    expect(await screen.findByText(/Nenhum vencedor de compra parecida em 12 meses\./, {}, { timeout: 8000 })).toBeInTheDocument()
    expect(vezes).toBe(2)
  }, 15_000)
})

describe("o quadro", () => {
  it("com o processo encerrado só lê e baixa", async () => {
    comPedidosDeCotacao([pedidoApi(), enviadoApi({ id: "pedido-2", number: 2 })])
    abrir(true)
    expect(await screen.findByText("Nº 2 · Alfa Papéis Ltda")).toBeInTheDocument()
    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual([
      "Ofício PDF", "Ofício DOCX", "Ofício PDF", "Ofício DOCX",
    ])
    expect(screen.queryByText(/Gere o ofício/)).not.toBeInTheDocument()
    cleanup()

    comPedidosDeCotacao([])
    abrir(true)
    expect(await screen.findByText("Nenhum pedido de cotação neste processo.")).toBeInTheDocument()
    expect(screen.queryByRole("button")).not.toBeInTheDocument()
  })

  it("mostra a justificativa de menos de três fornecedores e o aviso do prazo vencido", async () => {
    comPedidosDeCotacao([enviadoApi()])
    const regra = { element: "VIII", itemId: null, item: null }
    comConferenciaDaPesquisa(
      conferenciaComAchadosApi([
        achadoApi({ ...regra, rule: "DIRECT_FEWER_THAN_THREE", message: "A pesquisa direta consultou 1 fornecedor." }),
        achadoApi({ ...regra, rule: "REQUEST_WITHOUT_OUTCOME", level: "WARN", open: false, message: "1 pedido vencido." }),
        achadoApi(),
      ]),
    )
    abrir()
    expect(await screen.findByText(/A pesquisa direta consultou 1 fornecedor/)).toBeInTheDocument()
    expect(screen.getByRole("textbox", { name: "Justificativa" })).toBeInTheDocument()
    expect(screen.getByText(/1 pedido vencido/)).toBeInTheDocument()
    expect(screen.queryByText(/2 preços considerados/)).not.toBeInTheDocument()
  })

  it("a lista que não veio diz o erro, e não oferece pedido novo", async () => {
    servidor.use(http.get(ROTA_DOS_PEDIDOS, () => HttpResponse.json(problema(400, "Falha ao listar."), { status: 400 })))
    abrir()
    expect(await screen.findByText("Falha ao listar.", {}, COM_NOVA_TENTATIVA)).toBeInTheDocument()
    semBotao("Novo Pedido")
  })
})
