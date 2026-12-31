import { HttpResponse, http } from "msw"
import { describe, expect, it } from "vitest"

import {
  baixarOficioDoPedido,
  gravarPedidoDeCotacao,
  listarPedidosDeCotacao,
  sugerirFornecedores,
  type DadosDoPedido,
  type GravacaoDoPedido,
} from "@/lib/api/pesquisa-direta-client"
import { urlDaApi } from "@/lib/teste/handlers"
import { comPedidosDeCotacao, enviadoApi, pedidoApi, ROTA_DOS_PEDIDOS } from "@/lib/teste/pesquisa-direta"
import { servidor } from "@/lib/teste/servidor-msw"

const DADOS: DadosDoPedido = {
  fornecedor: " Alfa Papéis Ltda ",
  documento: " ",
  email: "",
  telefone: "",
  motivos: ["SERVES_CITY"],
  motivoLivre: " ",
  prazoDeResposta: "2026-12-30",
  itens: ["item-papel"],
  localDeEntrega: " Almoxarifado ",
  prazoDeEntrega: "10 dias",
  pagamento: "30 dias",
  garantia: "",
  outrasCondicoes: "",
  responderPara: "compras@orgao.test",
}

describe("os pedidos de cotação", () => {
  it("leem o pedido inteiro, com o envio e o desfecho", async () => {
    comPedidosDeCotacao([
      pedidoApi({
        status: "ANSWERED",
        reasons: ["REGISTERED", "NOVO_MOTIVO"],
        sending: { sentOn: "2026-12-21", channel: "PROTOCOL", channelLabel: "protocolo do órgão", note: "nº 12" },
        outcome: { kind: "ANSWERED", on: "2026-12-22", note: "Por e-mail", proposalSigner: "Fulano de Teste" },
        quoteIds: ["coleta-1"],
      }),
    ])

    const [pedido] = await listarPedidosDeCotacao("proc-1")

    expect(pedido).toEqual({
      id: "pedido-1",
      numero: 1,
      situacao: "ANSWERED",
      fornecedor: "Alfa Papéis Ltda",
      documento: "11.222.333/0001-81",
      email: "vendas@alfa.test",
      telefone: "(27) 3333-0000",
      motivos: ["REGISTERED"],
      motivoLivre: "Fornece na região.",
      escolha: "Atua no ramo do objeto. Fornece na região.",
      prazoDeResposta: "2026-12-30",
      itens: [
        { itemId: "item-papel", descricao: "Papel A4", unidade: "RESMA", quantidade: 1500 },
        { itemId: "item-caneta", descricao: "Caneta azul", unidade: null, quantidade: 200 },
      ],
      localDeEntrega: "Almoxarifado Central",
      prazoDeEntrega: "10 dias",
      pagamento: "Até 30 dias",
      garantia: "12 meses",
      outrasCondicoes: "Frete incluído",
      responderPara: "compras@orgao.test",
      assina: "Servidor de Teste",
      emitidoEm: "2026-12-20",
      envio: { em: "2026-12-21", canal: "protocolo do órgão", observacao: "nº 12" },
      desfecho: { em: "2026-12-22", observacao: "Por e-mail", assina: "Fulano de Teste" },
      coletas: ["coleta-1"],
    })
  })

  it("leem vazio o que o pedido não tem", async () => {
    comPedidosDeCotacao([
      enviadoApi({
        status: "NO_ANSWER",
        supplierDocument: undefined,
        supplierEmail: undefined,
        supplierPhone: undefined,
        choiceNote: undefined,
        warranty: undefined,
        otherConditions: undefined,
        outcome: { kind: "NO_ANSWER", on: "2026-12-22" },
      }),
      pedidoApi(),
    ])

    const [semNada, novo] = await listarPedidosDeCotacao("proc-1")

    expect(semNada).toMatchObject({
      documento: "",
      email: "",
      telefone: "",
      motivoLivre: "",
      garantia: "",
      outrasCondicoes: "",
      envio: { observacao: null },
      desfecho: { observacao: null, assina: null },
    })
    expect(novo).toMatchObject({ envio: null, desfecho: null })
  })
})

describe("as gravações do pedido", () => {
  const CORPO_DO_PEDIDO = {
    supplierName: "Alfa Papéis Ltda",
    supplierDocument: null,
    supplierEmail: null,
    supplierPhone: null,
    reasons: ["SERVES_CITY"],
    choiceNote: null,
    responseDeadline: "2026-12-30",
    itemIds: ["item-papel"],
    deliveryPlace: "Almoxarifado",
    deliveryDeadline: "10 dias",
    payment: "30 dias",
    warranty: null,
    otherConditions: null,
    replyTo: "compras@orgao.test",
  }

  it.each<[GravacaoDoPedido, string, string, unknown]>([
    [{ acao: "gerar", dados: DADOS }, "POST", "", CORPO_DO_PEDIDO],
    [{ acao: "corrigir", pedidoId: "p1", dados: DADOS }, "PUT", "/p1", CORPO_DO_PEDIDO],
    [{ acao: "excluir", pedidoId: "p1" }, "DELETE", "/p1", null],
    [
      { acao: "enviar", pedidoId: "p1", envio: { em: "2026-12-21", canal: "PROTOCOL", observacao: " nº 1 " } },
      "PUT",
      "/p1/sending",
      { sentOn: "2026-12-21", channel: "PROTOCOL", note: "nº 1" },
    ],
    [{ acao: "desfazer-envio", pedidoId: "p1" }, "DELETE", "/p1/sending", null],
    [
      { acao: "sem-resposta", pedidoId: "p1", desfecho: { tipo: "DECLINED", em: "2026-12-22", observacao: "" } },
      "PUT",
      "/p1/no-response",
      { kind: "DECLINED", on: "2026-12-22", note: null },
    ],
    [{ acao: "desfazer-desfecho", pedidoId: "p1" }, "DELETE", "/p1/outcome", null],
  ])("%o vai pela rota dela", async (gravacao, metodo, caminho, corpo) => {
    const vistos: unknown[] = []
    servidor.use(
      http.all(`${ROTA_DOS_PEDIDOS}${caminho}`, async ({ request }) => {
        const texto = await request.text()
        vistos.push([request.method, texto === "" ? null : JSON.parse(texto)])
        return gravacao.acao === "excluir" ? new HttpResponse(null, { status: 204 }) : HttpResponse.json(pedidoApi())
      }),
    )

    await gravarPedidoDeCotacao("proc-1", gravacao)

    expect(vistos).toEqual([[metodo, corpo]])
  })

  it("a proposta vai com o arquivo e os dados em JSON com o tipo declarado", async () => {
    let enviado: { arquivo: unknown; tipo: string; dados: unknown } | null = null
    servidor.use(
      http.post(`${ROTA_DOS_PEDIDOS}/p1/response`, async ({ request }) => {
        const partes = await request.formData()
        const dados = partes.get("dados") as File
        enviado = { arquivo: (partes.get("file") as File).name, tipo: dados.type, dados: JSON.parse(await dados.text()) }
        return HttpResponse.json(pedidoApi())
      }),
    )

    await gravarPedidoDeCotacao("proc-1", {
      acao: "responder",
      pedidoId: "p1",
      proposta: {
        emitidaEm: "2026-12-22",
        assina: " Fulano de Teste ",
        documento: "11.222.333/0001-81",
        validaAte: "",
        precos: [{ itemId: "item-papel", valor: 25.9 }],
        observacao: "",
        arquivo: new File(["%PDF-1.4"], "proposta.pdf", { type: "application/pdf" }),
      },
    })

    expect(enviado).toEqual({
      arquivo: "proposta.pdf",
      tipo: "application/json",
      dados: {
        proposalDate: "2026-12-22",
        signer: "Fulano de Teste",
        supplierDocument: "11.222.333/0001-81",
        validUntil: null,
        prices: [{ itemId: "item-papel", unitPrice: 25.9 }],
        note: null,
      },
    })
  })

  it("o ofício é baixado no formato pedido", async () => {
    let formato: string | null = null
    servidor.use(
      http.get(`${ROTA_DOS_PEDIDOS}/p1/letter`, ({ request }) => {
        formato = new URL(request.url).searchParams.get("format")
        return new HttpResponse("docx", { headers: { "Content-Disposition": 'attachment; filename="oficio.docx"' } })
      }),
    )

    expect((await baixarOficioDoPedido("proc-1", "p1", "DOCX")).nomeSugerido).toBe("oficio.docx")
    expect(formato).toBe("DOCX")
  })
})

describe("a sugestão de fornecedores", () => {
  const sugerido = (extras: object) => ({
    name: "Beta Papéis Ltda",
    document: "11222333000181",
    wins: 3,
    lastWin: "2026-11-10",
    lastBuyer: "Prefeitura de Teste",
    alreadyRequested: false,
    ...extras,
  })

  it("lê os vencedores do PNCP, com o lugar e a proximidade quando a compra os diz", async () => {
    let item: string | null = null
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/proc-1/price-research/supplier-suggestions`, ({ request }) => {
        item = new URL(request.url).searchParams.get("itemId")
        return HttpResponse.json({
          indexEmpty: false,
          nearCity: "Vitória/ES",
          suppliers: [
            sugerido({ lastCity: "Vitória", lastUf: "ES", proximity: "CITY", alreadyRequested: true, alreadyQuoted: true }),
            sugerido({ lastCity: "Vitória" }),
            sugerido({ lastUf: "ES", proximity: "PLANETA" }),
            sugerido({}),
          ],
        })
      }),
    )

    const sugestoes = await sugerirFornecedores("proc-1", "item-papel")

    expect(item).toBe("item-papel")
    expect(sugestoes).toMatchObject({ indiceVazio: false, perto: "Vitória/ES" })
    expect(sugestoes.fornecedores.map((f) => [f.local, f.proximidade, f.jaPedido, f.jaDeuPreco])).toEqual([
      ["Vitória/ES", "CITY", true, true],
      ["Vitória", null, false, false],
      ["ES", null, false, false],
      [null, null, false, false],
    ])
    expect(sugestoes.fornecedores[0]).toMatchObject({
      nome: "Beta Papéis Ltda",
      documento: "11222333000181",
      vitorias: 3,
      ultimaVitoria: "2026-11-10",
      orgao: "Prefeitura de Teste",
    })
  })

  it("sem município de referência, não diz de onde mediu", async () => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/proc-1/price-research/supplier-suggestions`, () =>
        HttpResponse.json({ indexEmpty: true, suppliers: [] }),
      ),
    )
    expect(await sugerirFornecedores("proc-1", "x")).toEqual({ indiceVazio: true, pendente: false, perto: null, fornecedores: [] })
  })
})
