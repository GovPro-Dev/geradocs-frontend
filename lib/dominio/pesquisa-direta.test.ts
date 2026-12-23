import { describe, expect, it } from "vitest"

import type { DadosDoPedido, PedidoDeCotacao } from "@/lib/api/pesquisa-direta-client"
import {
  andamentoDoPedido,
  cnpjFormatado,
  dadosDoPedido,
  etiquetaDoPedido,
  linhasDaPesquisaDireta,
  pedidoNovo,
  prazoVencido,
  precosDaProposta,
  problemaDaData,
  problemaDaProposta,
  problemaDoPedido,
  propostaNova,
  type FormularioDaProposta,
} from "@/lib/dominio/pesquisa-direta"

const HOJE = "2026-12-23"
const CNPJ = "11.222.333/0001-81"

const pedido = (extras: Partial<PedidoDeCotacao> = {}): PedidoDeCotacao => ({
  id: "p1",
  numero: 1,
  situacao: "NOT_SENT",
  fornecedor: "Alfa Papéis Ltda",
  documento: CNPJ,
  email: "vendas@alfa.test",
  telefone: "(27) 3333-0000",
  motivos: ["ACTIVE_IN_FIELD"],
  motivoLivre: "",
  escolha: "Atua no ramo do objeto.",
  prazoDeResposta: "2026-12-30",
  itens: [
    { itemId: "papel", descricao: "Papel A4", unidade: "RESMA", quantidade: 10 },
    { itemId: "caneta", descricao: "Caneta", unidade: null, quantidade: 5 },
  ],
  localDeEntrega: "Almoxarifado",
  prazoDeEntrega: "10 dias",
  pagamento: "30 dias",
  garantia: "12 meses",
  outrasCondicoes: "Frete incluído",
  responderPara: "compras@orgao.test",
  assina: "Servidor de Teste",
  emitidoEm: "2026-12-20",
  envio: null,
  desfecho: null,
  coletas: [],
  ...extras,
})
const ENVIO = { em: "2026-12-21", canal: "e-mail do órgão", observacao: null }
const enviado = (extras: Partial<PedidoDeCotacao> = {}) => pedido({ situacao: "WAITING", envio: ENVIO, ...extras })
const DESFECHO = { em: "2026-12-22", observacao: null, assina: null }

describe("o pedido novo", () => {
  it("nasce em branco, com sete dias para responder", () => {
    expect(pedidoNovo([], HOJE)).toMatchObject({
      fornecedor: "",
      motivos: [],
      prazoDeResposta: "2026-12-30",
      itens: [],
      localDeEntrega: "",
      responderPara: "",
    })
  })

  it("o primeiro nasce com as condições que os documentos já dizem; o segundo, com as do primeiro", () => {
    const condicoes = [
      { campo: "localDeEntrega" as const, texto: "Na sede.", origem: "Do TR. Confira." },
      { campo: "garantia" as const, texto: "24 meses.", origem: "Do TR. Confira." },
    ]
    expect(pedidoNovo([], HOJE, condicoes)).toMatchObject({
      localDeEntrega: "Na sede.",
      prazoDeEntrega: "",
      pagamento: "",
      garantia: "24 meses.",
    })
    expect(pedidoNovo([pedido()], HOJE, condicoes)).toMatchObject({
      localDeEntrega: "Almoxarifado",
      garantia: "12 meses",
    })
  })

  it("repete as condições do último, e não o fornecedor nem o motivo", () => {
    const novo = pedidoNovo([pedido({ localDeEntrega: "Outro" }), pedido({ prazoDeResposta: "2027-01-05" })], HOJE)

    expect(novo).toMatchObject({
      fornecedor: "",
      documento: "",
      motivos: [],
      motivoLivre: "",
      prazoDeResposta: "2027-01-05",
      itens: ["papel", "caneta"],
      localDeEntrega: "Almoxarifado",
      prazoDeEntrega: "10 dias",
      pagamento: "30 dias",
      garantia: "12 meses",
      outrasCondicoes: "Frete incluído",
      responderPara: "compras@orgao.test",
    })
    // O prazo do último já no fim não serve para quem recebe hoje.
    expect(pedidoNovo([pedido({ prazoDeResposta: HOJE })], HOJE).prazoDeResposta).toBe("2026-12-30")
  })

  it("a correção abre com o que está gravado, e passa na conferência", () => {
    const dados = dadosDoPedido(pedido({ motivoLivre: "Conhecido" }))
    expect(dados).toMatchObject({ fornecedor: "Alfa Papéis Ltda", itens: ["papel", "caneta"], motivoLivre: "Conhecido" })
    expect(problemaDoPedido(dados, HOJE)).toBeNull()
  })
})

describe("o que falta no pedido", () => {
  const certo = dadosDoPedido(pedido())

  it.each<[Partial<DadosDoPedido>, string]>([
    [{ fornecedor: " " }, "Informe o nome do fornecedor."],
    [{ documento: "11.222.333/0001-00" }, "O CNPJ ou CPF do fornecedor é inválido. Confira os dígitos."],
    [{ email: "alfa" }, "O e-mail do fornecedor é inválido."],
    [{ motivos: [] }, "Diga por que este fornecedor foi escolhido."],
    [{ itens: [] }, "Marque pelo menos um item."],
    [{ itens: Array.from({ length: 201 }, (_, i) => String(i)) }, "Marque até 200 itens por pedido."],
    [{ prazoDeResposta: "" }, "Informe o prazo de resposta."],
    [{ prazoDeResposta: "31/02/2027" }, "Esta data não existe. Confira o dia e o mês."],
    [{ prazoDeResposta: "2026-12-22" }, "O prazo de resposta já passou."],
    [{ responderPara: "" }, "Informe por onde o fornecedor responde."],
    [{ localDeEntrega: "" }, "Informe o local de entrega ou de execução."],
    [{ prazoDeEntrega: "" }, "Informe o prazo de entrega ou de execução."],
    [{ pagamento: "" }, "Informe a forma e o prazo de pagamento."],
    [{ motivoLivre: "x".repeat(1001) }, "Motivo da escolha: use até 1.000 caracteres."],
  ])("%o", (mudanca, problema) => {
    expect(problemaDoPedido({ ...certo, ...mudanca }, HOJE)).toBe(problema)
  })

  it("aceita o fornecedor só com o nome e o motivo escrito", () => {
    expect(
      problemaDoPedido(
        { ...certo, documento: "", email: "", telefone: "", motivos: [], motivoLivre: "Único na cidade", prazoDeResposta: HOJE },
        HOJE,
      ),
    ).toBeNull()
  })
})

describe("a data de um registro", () => {
  it.each([
    ["", "Informe a data."],
    ["23/12", "Data incompleta. Use dd/mm/aaaa."],
    ["2026-12-19", "A data fica entre 20/12/2026 e hoje."],
    ["2026-12-24", "A data fica entre 20/12/2026 e hoje."],
    ["2026-12-20", null],
    [HOJE, null],
  ])("%s", (data, problema) => expect(problemaDaData(data, "2026-12-20", HOJE)).toBe(problema))
})

describe("a proposta", () => {
  const certa: FormularioDaProposta = {
    ...propostaNova(enviado()),
    emitidaEm: "2026-12-22",
    assina: "Fulano de Teste",
    precos: { papel: "25,90", caneta: "" },
  }

  it("traz o documento do pedido e só os itens cotados", () => {
    expect(certa.documento).toBe(CNPJ)
    expect(precosDaProposta(enviado(), certa)).toEqual([{ itemId: "papel", valor: 25.9 }])
    expect(problemaDaProposta(enviado(), certa, true, HOJE)).toBeNull()
  })

  it.each<[Partial<FormularioDaProposta>, string]>([
    [{ precos: {} }, "Informe o preço de pelo menos um item."],
    [{ precos: { papel: "1.000.000.000,00" } }, "O preço passa de R$ 999.999.999,99. Confira as casas decimais."],
    [{ emitidaEm: "2026-12-20" }, "A data fica entre 21/12/2026 e hoje."],
    [{ assina: "" }, "Informe quem assina a proposta."],
    [{ documento: "" }, "Informe o CNPJ ou CPF que consta da proposta."],
    [{ documento: "123" }, "O CNPJ ou CPF do fornecedor é inválido. Confira os dígitos."],
    [{ validaAte: "1/1" }, "Data incompleta. Use dd/mm/aaaa."],
    [{ validaAte: "2026-12-21" }, "A validade da proposta é anterior à data dela."],
    [{ observacao: "x".repeat(1001) }, "Observação: use até 1.000 caracteres."],
  ])("%o", (mudanca, problema) => {
    expect(problemaDaProposta(enviado(), { ...certa, ...mudanca }, true, HOJE)).toBe(problema)
  })

  it("pede o arquivo por último, e sem o envio mede pela data do pedido", () => {
    expect(problemaDaProposta(enviado(), { ...certa, validaAte: "2027-02-20" }, false, HOJE)).toBe(
      "Anexe o arquivo da proposta.",
    )
    expect(problemaDaProposta(pedido(), { ...certa, emitidaEm: "2026-12-19" }, true, HOJE)).toBe(
      "A data fica entre 20/12/2026 e hoje.",
    )
  })
})

describe("o andamento", () => {
  it.each([
    [pedido(), "Não Enviado", "Gerado em 20/12/2026, resposta até 30/12/2026."],
    [enviado(), "Aguardando Resposta", "Enviado em 21/12/2026 por e-mail do órgão, resposta até 30/12/2026."],
    [
      enviado({ situacao: "ANSWERED", desfecho: DESFECHO }),
      "Respondeu",
      "Enviado em 21/12/2026 por e-mail do órgão, resposta até 30/12/2026. Proposta de 22/12/2026.",
    ],
    [
      enviado({ situacao: "DECLINED", desfecho: DESFECHO }),
      "Declinou",
      "Enviado em 21/12/2026 por e-mail do órgão, resposta até 30/12/2026. Declinou em 22/12/2026.",
    ],
    [
      enviado({ situacao: "NO_ANSWER", desfecho: DESFECHO }),
      "Não Respondeu",
      "Enviado em 21/12/2026 por e-mail do órgão, resposta até 30/12/2026. Sem resposta até 22/12/2026.",
    ],
  ])("diz o envio, o prazo e o desfecho", (um, etiqueta, frase) => {
    expect(etiquetaDoPedido(um).rotulo).toBe(etiqueta)
    expect(andamentoDoPedido(um)).toBe(frase)
  })

  it("só o pedido que aguarda vence, e só depois do último dia", () => {
    expect(prazoVencido(enviado({ prazoDeResposta: "2026-12-22" }), HOJE)).toBe(true)
    expect(prazoVencido(enviado({ prazoDeResposta: HOJE }), HOJE)).toBe(false)
    expect(prazoVencido(pedido({ prazoDeResposta: "2026-12-22" }), HOJE)).toBe(false)
  })

  it("escreve o CNPJ do PNCP com a pontuação, e deixa como veio o que não é CNPJ", () => {
    expect(cnpjFormatado("11222333000181")).toBe(CNPJ)
    expect(cnpjFormatado("12ABC34501DE35")).toBe("12.ABC.345/01DE-35")
    expect(cnpjFormatado("123")).toBe("123")
  })
})

describe("o texto das fontes", () => {
  it("cita os pedidos enviados com o motivo e quem não mandou proposta", () => {
    expect(
      linhasDaPesquisaDireta([
        enviado({ situacao: "ANSWERED", desfecho: DESFECHO }),
        enviado({ numero: 2, fornecedor: "Beta", situacao: "NO_ANSWER", desfecho: DESFECHO }),
        enviado({ numero: 3, fornecedor: "Gama" }),
        pedido({ numero: 4, fornecedor: "Delta" }),
      ]),
    ).toEqual([
      "Na pesquisa direta com fornecedores (Art. 23, § 1º, IV), foram enviados os seguintes pedidos de cotação:\n"
        + "- Pedido nº 1, Alfa Papéis Ltda. Enviado em 21/12/2026 por e-mail do órgão, resposta até 30/12/2026."
        + " Proposta de 22/12/2026. Motivo da escolha: Atua no ramo do objeto.\n"
        + "- Pedido nº 2, Beta. Enviado em 21/12/2026 por e-mail do órgão, resposta até 30/12/2026."
        + " Sem resposta até 22/12/2026. Motivo da escolha: Atua no ramo do objeto.\n"
        + "- Pedido nº 3, Gama. Enviado em 21/12/2026 por e-mail do órgão, resposta até 30/12/2026."
        + " Motivo da escolha: Atua no ramo do objeto.",
      "Consultados que não enviaram proposta: Beta; Gama.",
    ])
  })

  it("não cita pedido só gerado, e com todos respondidos não lista ausentes", () => {
    expect(linhasDaPesquisaDireta([pedido()])).toEqual([])
    expect(linhasDaPesquisaDireta([enviado({ situacao: "ANSWERED", desfecho: DESFECHO })])).toHaveLength(1)
  })
})
