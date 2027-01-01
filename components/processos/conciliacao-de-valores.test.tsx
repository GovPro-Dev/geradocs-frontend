import { HttpResponse, http } from "msw"
import { describe, expect, it } from "vitest"

import { ConciliacaoDeValores } from "@/components/processos/conciliacao-de-valores"
import { chaves } from "@/lib/api/hooks"
import { consultarPrecoDeReferencia } from "@/lib/api/procurement-client"
import { SEM_VALOR } from "@/lib/format"
import { urlDaApi } from "@/lib/teste/handlers"
import {
  comPrecoDeReferencia,
  itemDaReferenciaApi,
  referenciaApi,
  referenciaSemMetodoApi,
} from "@/lib/teste/preco-de-referencia"
import {
  clienteDeConsultas,
  renderizar,
  renderizarCom,
  screen,
  userEvent,
  waitFor,
  within,
} from "@/lib/teste/renderizar"
import { servidor } from "@/lib/teste/servidor-msw"
import { comValorDaContratacao } from "@/lib/teste/valor-da-contratacao"

/**
 * Os três valores do processo.
 *
 * <p>Eles têm estatutos jurídicos diferentes — estimativa preliminar do DFD
 * (Decreto 10.947/2022, Art. 8º, IV), valor declarado no processo e valor
 * apurado na pesquisa (Art. 23) —, e a plataforma os tratava como três números
 * soltos que nunca conversavam.
 *
 * <p>O apurado é o preço de referência que o servidor da API calculou (§166): o
 * teste diz o que o servidor devolveu e confere o que a capa mostrou.
 */
const PROCESSO = "3f2b1a00-1111-4222-8333-444455556666"

const consolidado = (id: string, description: string, total: number) => ({
  id, description, unit: "UN", total, summable: true, byDepartment: [],
})

/** @param cotados o que se cota, quando a solução escolhida compra outra coisa (§181) */
function comConsolidacao(itens: unknown[], cotados: unknown[] = itens) {
  servidor.use(
    http.get(`${urlDaApi}/procurement-processes/:id/demand-consolidation`, () =>
      HttpResponse.json({ items: itens, pricedItems: cotados, incongruences: [] }),
    ),
  )
}

/** Os DFDs do processo, um por secretaria, na ordem em que foram anexados. */
function comDfds(dfds: Array<{ secretaria: string; itens: unknown[] }>) {
  comConsolidacao([consolidado("item-papel-a4", "Papel A4", 100)])
  servidor.use(
    http.get(`${urlDaApi}/procurement-processes/:id/dfds`, () =>
      HttpResponse.json(
        dfds.map((dfd, posicao) => ({
          id: `d-${posicao + 1}`,
          fileName: `DFD 00${posicao + 3}/2026`,
          departmentId: "02753761-6201-45f7-a9d9-2a1abf6d4f3c",
          departmentName: dfd.secretaria,
          submittedAt: "2026-03-10T12:00:00Z",
          items: dfd.itens,
          file: null,
        })),
      ),
    ),
  )
}

function comDemanda(itens: unknown[]) {
  comDfds([{ secretaria: "Secretaria de Educação", itens }])
}

/** A consulta responde com erro, com o detalhe que o servidor da API mandou. */
function comErroEm(rota: "price-reference" | "dfds" | "demand-consolidation", detalhe: string) {
  servidor.use(
    http.get(`${urlDaApi}/procurement-processes/:id/${rota}`, () =>
      HttpResponse.json({ title: "Erro interno", status: 500, detail: detalhe }, { status: 500 }),
    ),
  )
}

const item = { description: "Papel A4", unit: "RESMA", quantity: 100, specification: null, unitPrice: 25 }
const caneta = {
  description: "Caneta esferográfica azul",
  unit: "UN",
  quantity: 50,
  specification: null,
  unitPrice: 2.4,
}
const pasta = { description: "Pasta suspensa", unit: "UN", quantity: 200, specification: null, unitPrice: 3.1 }

/** Um item da demanda para o qual ninguém coletou preço. */
const semPreco = (extras: Record<string, unknown>) =>
  itemDaReferenciaApi({
    quotes: 0,
    considered: 0,
    series: null,
    unitPrice: null,
    subtotal: null,
    pending: "NO_PRICES",
    ...extras,
  })

/** O preço coletado de um item que saiu da demanda: a série existe, o preço de referência não. */
const foraDaDemanda = () =>
  itemDaReferenciaApi({
    itemId: "item-grampeador",
    description: "Grampeador de mesa",
    unit: "UN",
    quantity: null,
    unitPrice: null,
    subtotal: null,
    pending: "NOT_IN_DEMAND",
  })

/** O bloco de um dos três valores, pelo rótulo dele. */
function valor(rotulo: string) {
  const bloco = screen.getByText(rotulo).parentElement
  if (!bloco) throw new Error(`Sem o valor ${rotulo}`)
  return within(bloco)
}

/** Os três valores ficam em Ver Composição (§215): a linha mostra só o que vale. */
async function verComposicao() {
  await userEvent.click(await screen.findByRole("button", { name: "Ver Composição" }))
}

describe("conciliação de valores", () => {
  it("nasce com o valor que vale e a origem, e os três só em Ver Composição (§215)", async () => {
    comDemanda([item])
    comPrecoDeReferencia(referenciaApi())
    comValorDaContratacao(3000, "PRICE_RESEARCH")
    renderizar(<ConciliacaoDeValores processoId={PROCESSO} valorDeclarado={3000} />)

    expect(await screen.findByText(/R\$\s*3\.000,00, da pesquisa de preços/)).toBeInTheDocument()
    expect(screen.queryByText("Apurado na pesquisa")).not.toBeInTheDocument()
    await verComposicao()
    expect(screen.getByText("Apurado na pesquisa")).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Ocultar Composição" }))
    expect(screen.queryByText("Apurado na pesquisa")).not.toBeInTheDocument()
  })

  it("com a solução que compra outro item, a preliminar dos DFDs não é oferecida como valor (decisão 181)", async () => {
    comDemanda([item])
    comConsolidacao([consolidado("p1", "Papel A4", 100)], [consolidado("i1", "Página impressa", 100000)])
    const pagina = itemDaReferenciaApi({ itemId: "i1", description: "Página impressa", unitPrice: null, subtotal: null,
      quotes: 0, considered: 0, series: null, pending: "NO_PRICES" })
    comPrecoDeReferencia(referenciaApi({ items: [pagina], total: 0, complete: false }))
    comValorDaContratacao(9000, "DECLARED")
    renderizar(<ConciliacaoDeValores processoId={PROCESSO} valorDeclarado={9000} />)
    await verComposicao()
    expect(await screen.findByText("Estimativa preliminar dos DFDs")).toBeInTheDocument()
    expect(screen.queryByText(/O valor declarado difere/)).not.toBeInTheDocument()
  })

  it("o DFD que pede o mesmo item da solução não devolve a oferta da preliminar (decisão 181)", async () => {
    comDemanda([item, { ...item, description: "Página impressa", quantity: 5000, unitPrice: 0.1 }])
    comConsolidacao(
      [consolidado("p1", "Papel A4", 100), consolidado("i1", "Página impressa", 5000)],
      [consolidado("i1", "Página impressa", 100000)],
    )
    comPrecoDeReferencia(referenciaApi({ total: 0, complete: false,
      items: [semPreco({ itemId: "i1", description: "Página impressa", quantity: 100000 })] }))
    renderizar(<ConciliacaoDeValores processoId={PROCESSO} valorDeclarado={9000} />)
    await verComposicao()
    expect(await screen.findByText("Estimativa preliminar dos DFDs")).toBeInTheDocument()
    expect(screen.queryByText(/O valor declarado difere/)).not.toBeInTheDocument()
  })

  it("sem saber o que se cota, diz o erro e não oferece a preliminar (decisão 181)", async () => {
    comDemanda([item])
    comErroEm("demand-consolidation", "Tente de novo.")
    comPrecoDeReferencia(referenciaApi({ total: 0, complete: false, items: [semPreco({})] }))
    renderizar(<ConciliacaoDeValores processoId={PROCESSO} valorDeclarado={9000} />)
    expect(await screen.findByText("Não foi possível carregar o que se cota. Tente de novo.")).toBeInTheDocument()
    expect(screen.queryByText(/O valor declarado difere/)).not.toBeInTheDocument()
  })

  it("mostra os três valores com o fundamento de cada um", async () => {
    comDemanda([item])
    renderizar(<ConciliacaoDeValores processoId={PROCESSO} valorDeclarado={2500} />)
    await verComposicao()

    expect(await screen.findByText("Declarado no processo")).toBeInTheDocument()
    expect(screen.getByText("Decreto 10.947/2022, Art. 8º, IV")).toBeInTheDocument()
    expect(screen.getByText("Nenhum item pesquisado")).toBeInTheDocument()
    // 100 resmas × R$ 25,00 preliminares = R$ 2.500,00, igual ao declarado.
    expect(screen.queryByText(/difere em/)).not.toBeInTheDocument()
  })

  it("aponta a divergência e oferece adotar o valor que a demanda sustenta", async () => {
    comDemanda([item])
    let enviado: Record<string, unknown> | null = null
    servidor.use(
      http.patch(`${urlDaApi}/procurement-processes/:id`, async ({ request }) => {
        enviado = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ detail: "ok" }, { status: 500 })
      }),
    )
    renderizar(<ConciliacaoDeValores processoId={PROCESSO} valorDeclarado={1000} />)

    expect(await screen.findByText(/difere em R\$\s*1\.500,00/)).toBeInTheDocument()
    // Adotar é ato de quem responde pelo processo: a plataforma não troca o
    // valor sozinha.
    await userEvent.click(screen.getByRole("button", { name: /Adotar R\$\s*2\.500,00/ }))
    await waitFor(() => expect(enviado).not.toBeNull())
  })

  it("com a pesquisa cobrindo todos os itens, o valor sugerido é o apurado", async () => {
    comDemanda([item])
    comPrecoDeReferencia(referenciaApi())
    renderizar(<ConciliacaoDeValores processoId={PROCESSO} valorDeclarado={2500} />)
    await verComposicao()

    // O servidor apurou R$ 30,00 por resma: R$ 3.000,00. É ele que passa a valer,
    // porque o valor da contratação é o do Art. 23.
    expect(await screen.findByText("1 de 1 item · Art. 23")).toBeInTheDocument()
    expect(valor("Apurado na pesquisa").getByText("R$ 3.000,00")).toBeInTheDocument()
    expect(screen.getByText(/difere em R\$\s*500,00/)).toBeInTheDocument()
    expect(screen.getByRole("button", { name: /Adotar R\$\s*3\.000,00/ })).toBeInTheDocument()
  })

  it("o apurado é o total que o servidor calculou, e não uma conta refeita na capa", async () => {
    comDemanda([
      { description: "Cabo flexível 2,5 mm²", unit: "M", quantity: 1250.5, specification: null, unitPrice: 4.5 },
    ])
    comPrecoDeReferencia(
      referenciaApi({
        items: [
          itemDaReferenciaApi({
            itemId: "item-cabo",
            description: "Cabo flexível 2,5 mm²",
            unit: "M",
            quantity: 1250.5,
            unitPrice: 4.85,
            subtotal: 6064.93,
          }),
        ],
        total: 6064.93,
      }),
    )
    renderizar(<ConciliacaoDeValores processoId={PROCESSO} valorDeclarado={6064.93} />)
    await verComposicao()

    // 1.250,50 m a R$ 4,85 são R$ 6.064,925, que o servidor arredonda para
    // R$ 6.064,93. Multiplicando aqui, em ponto flutuante, a capa mostraria
    // R$ 6.064,92 e acusaria um centavo de diferença do valor declarado.
    expect(await screen.findByText("1 de 1 item · Art. 23")).toBeInTheDocument()
    expect(valor("Apurado na pesquisa").getByText("R$ 6.064,93")).toBeInTheDocument()
    expect(screen.queryByText(/difere em/)).not.toBeInTheDocument()
  })

  it("conta os itens da demanda com preço apurado, sem o item que saiu dela", async () => {
    comDemanda([item, caneta, pasta])
    comPrecoDeReferencia(
      referenciaApi({
        items: [
          itemDaReferenciaApi(),
          itemDaReferenciaApi({
            itemId: "item-caneta",
            description: "Caneta esferográfica azul",
            unit: "UN",
            quantity: 50,
            unitPrice: 2.6,
            subtotal: 130,
          }),
          semPreco({ itemId: "item-pasta", description: "Pasta suspensa", unit: "UN", quantity: 200 }),
          foraDaDemanda(),
        ],
        total: 3130,
        complete: false,
      }),
    )
    renderizar(<ConciliacaoDeValores processoId={PROCESSO} valorDeclarado={3240} />)
    await verComposicao()

    // Dois dos três itens da demanda têm preço apurado. O grampeador tem preço
    // coletado e não está mais na demanda: não entra nem no "2" nem no "3".
    expect(await screen.findByText("2 de 3 itens · Art. 23")).toBeInTheDocument()
    expect(valor("Apurado na pesquisa").getByText("R$ 3.130,00")).toBeInTheDocument()
  })

  it("com a pesquisa incompleta, o valor sugerido continua sendo a estimativa preliminar", async () => {
    comDemanda([item, caneta])
    comPrecoDeReferencia(
      referenciaApi({
        items: [
          itemDaReferenciaApi(),
          semPreco({ itemId: "item-caneta", description: "Caneta esferográfica azul", unit: "UN", quantity: 50 }),
        ],
        total: 3000,
        complete: false,
      }),
    )
    renderizar(<ConciliacaoDeValores processoId={PROCESSO} valorDeclarado={3000} />)
    await verComposicao()

    // A preliminar é 100 × R$ 25,00 + 50 × R$ 2,40 = R$ 2.620,00. O apurado de
    // R$ 3.000,00 cobre só o papel: adotá-lo deixaria a caneta fora do valor.
    expect(await screen.findByText("1 de 2 itens · Art. 23")).toBeInTheDocument()
    expect(valor("Estimativa preliminar dos DFDs").getByText("R$ 2.620,00")).toBeInTheDocument()
    expect(screen.getByText(/difere em R\$\s*380,00/)).toBeInTheDocument()
    expect(screen.getByRole("button", { name: /Adotar R\$\s*2\.620,00/ })).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: /Adotar R\$\s*3\.000,00/ })).not.toBeInTheDocument()
  })

  it("com preços coletados e sem forma de cálculo, diz que ela não foi declarada", async () => {
    comDemanda([item])
    comPrecoDeReferencia(referenciaSemMetodoApi())
    renderizar(<ConciliacaoDeValores processoId={PROCESSO} valorDeclarado={2500} />)
    await verComposicao()

    // Nenhuma média é assumida: há três preços, e nenhum valor apurado.
    expect(await screen.findByText("Forma de cálculo não declarada")).toBeInTheDocument()
    expect(valor("Apurado na pesquisa").getByText("R$ 0,00")).toBeInTheDocument()
    expect(screen.queryByText("Nenhum item pesquisado")).not.toBeInTheDocument()
    // O valor que a demanda sustenta segue sendo a preliminar, igual ao declarado.
    expect(screen.queryByText(/difere em/)).not.toBeInTheDocument()
  })

  it("com a forma de cálculo que esta versão da tela não conhece, mostra o apurado sem dizer que ela não foi declarada", async () => {
    // Servidor da API mais novo: a forma está declarada, e a capa só não sabe o nome dela.
    comDemanda([item])
    comPrecoDeReferencia(referenciaApi({ method: "TRIMMED_MEAN" }))
    renderizar(<ConciliacaoDeValores processoId={PROCESSO} valorDeclarado={2500} />)
    await verComposicao()

    expect(await screen.findByText("1 de 1 item · Art. 23")).toBeInTheDocument()
    expect(valor("Apurado na pesquisa").getByText("R$ 3.000,00")).toBeInTheDocument()
    expect(screen.queryByText("Forma de cálculo não declarada")).not.toBeInTheDocument()
    // O cálculo está completo: o valor que a demanda sustenta é o apurado.
    expect(screen.getByRole("button", { name: /Adotar R\$\s*3\.000,00/ })).toBeInTheDocument()
  })

  it("sem preço coletado para os itens da demanda, diz que nenhum foi pesquisado", async () => {
    comDemanda([item])
    comPrecoDeReferencia(
      referenciaApi({ items: [semPreco({}), foraDaDemanda()], total: 0, complete: false }),
    )
    renderizar(<ConciliacaoDeValores processoId={PROCESSO} valorDeclarado={2500} />)
    await verComposicao()

    // O preço do item que saiu da demanda não faz dela uma demanda pesquisada.
    expect(await screen.findByText("Nenhum item pesquisado")).toBeInTheDocument()
    expect(valor("Apurado na pesquisa").getByText("R$ 0,00")).toBeInTheDocument()
  })

  it("só com preço de item que saiu da demanda, não cobra a forma de cálculo", async () => {
    comDemanda([item])
    comPrecoDeReferencia(referenciaSemMetodoApi({ items: [semPreco({}), foraDaDemanda()] }))
    renderizar(<ConciliacaoDeValores processoId={PROCESSO} valorDeclarado={2500} />)
    await verComposicao()

    expect(await screen.findByText("Nenhum item pesquisado")).toBeInTheDocument()
    expect(screen.queryByText("Forma de cálculo não declarada")).not.toBeInTheDocument()
  })

  it("item com preço coletado e sem preço apurado conta como pesquisado", async () => {
    comDemanda([item])
    comPrecoDeReferencia(
      referenciaApi({
        // Os três preços vieram por caixa, e o item é pedido em resma.
        items: [itemDaReferenciaApi({ unitPrice: null, subtotal: null, pending: "UNIT_MISMATCH" })],
        total: 0,
        complete: false,
      }),
    )
    renderizar(<ConciliacaoDeValores processoId={PROCESSO} valorDeclarado={2500} />)
    await verComposicao()

    expect(await screen.findByText("0 de 1 item · Art. 23")).toBeInTheDocument()
    expect(screen.queryByText("Nenhum item pesquisado")).not.toBeInTheDocument()
  })

  /**
   * O completo do servidor (ADR-145 do back-end): forma de cálculo declarada, demanda com item e
   * todo item da demanda com subtotal. A divergência que não impede a soma não o derruba.
   */
  describe("o valor sugerido segue o completo do servidor", () => {
    const canetaApurada = () =>
      itemDaReferenciaApi({
        itemId: "item-caneta",
        description: "Caneta esferográfica azul",
        unit: "UN",
        quantity: 50,
        unitPrice: 2.6,
        subtotal: 130,
      })

    it("com divergência de prazo na demanda e todos os itens com subtotal, sugere o apurado", async () => {
      // As duas secretarias pedem o papel com prazos de entrega diferentes: a demanda diverge,
      // e as 150 resmas somam assim mesmo.
      comDfds([
        { secretaria: "Secretaria de Educação", itens: [{ ...item, deliveryDays: 30 }, caneta] },
        {
          secretaria: "Secretaria de Saúde",
          itens: [{ ...item, quantity: 50, unitPrice: 26, deliveryDays: 45 }],
        },
      ])
      comPrecoDeReferencia(
        referenciaApi({
          items: [itemDaReferenciaApi({ quantity: 150, subtotal: 4500 }), canetaApurada()],
          total: 4630,
          complete: true,
        }),
      )
      // O declarado é a preliminar: 100 × R$ 25,00 + 50 × R$ 26,00 + 50 × R$ 2,40.
      renderizar(<ConciliacaoDeValores processoId={PROCESSO} valorDeclarado={3920} />)
      await verComposicao()

      expect(await screen.findByText("2 de 2 itens · Art. 23")).toBeInTheDocument()
      expect(valor("Estimativa preliminar dos DFDs").getByText("R$ 3.920,00")).toBeInTheDocument()
      expect(valor("Apurado na pesquisa").getByText("R$ 4.630,00")).toBeInTheDocument()
      // O valor que a demanda sustenta é o apurado, e a diferença é contra ele.
      expect(screen.getByText(/difere em R\$\s*710,00/)).toBeInTheDocument()
      expect(screen.getByRole("button", { name: /Adotar R\$\s*4\.630,00/ })).toBeInTheDocument()
    })

    it("com um item da demanda sem subtotal, sugere a estimativa preliminar", async () => {
      // A Saúde pede o papel por caixa: resma e caixa não somam, e o papel fica sem subtotal.
      comDfds([
        { secretaria: "Secretaria de Educação", itens: [{ ...item, deliveryDays: 30 }, caneta] },
        {
          secretaria: "Secretaria de Saúde",
          itens: [{ ...item, unit: "CX", quantity: 30, unitPrice: 250, deliveryDays: 45 }],
        },
      ])
      comPrecoDeReferencia(
        referenciaApi({
          items: [
            itemDaReferenciaApi({ quantity: 130, unitPrice: null, subtotal: null, pending: "NOT_SUMMABLE" }),
            canetaApurada(),
          ],
          total: 130,
          complete: false,
        }),
      )
      renderizar(<ConciliacaoDeValores processoId={PROCESSO} valorDeclarado={130} />)
      await verComposicao()

      // A preliminar é 100 × R$ 25,00 + 30 × R$ 250,00 + 50 × R$ 2,40 = R$ 10.120,00. O apurado
      // de R$ 130,00 cobre só a caneta: adotá-lo deixaria o papel fora do valor.
      expect(await screen.findByText("1 de 2 itens · Art. 23")).toBeInTheDocument()
      expect(valor("Apurado na pesquisa").getByText("R$ 130,00")).toBeInTheDocument()
      expect(screen.getByText(/difere em R\$\s*9\.990,00/)).toBeInTheDocument()
      expect(screen.getByRole("button", { name: /Adotar R\$\s*10\.120,00/ })).toBeInTheDocument()
      expect(screen.queryByRole("button", { name: /Adotar R\$\s*130,00/ })).not.toBeInTheDocument()
    })
  })

  describe("a consulta em erro ou carregando", () => {
    it("com o preço de referência em erro, mostra o erro, não mostra R$ 0,00 como apurado e não oferece adotar", async () => {
      comDemanda([item])
      comErroEm("price-reference", "O cálculo do preço de referência falhou.")
      // O declarado difere da preliminar de R$ 2.500,00: com a consulta respondendo, a capa ofereceria adotá-la.
      renderizar(<ConciliacaoDeValores processoId={PROCESSO} valorDeclarado={1000} />)
      await verComposicao()

      // A frase é a do painel da Cotação, com o que o servidor disse.
      expect(
        await screen.findByText(
          "Não foi possível calcular o preço de referência. O cálculo do preço de referência falhou.",
        ),
      ).toBeInTheDocument()
      expect(valor("Declarado no processo").getByText("R$ 1.000,00")).toBeInTheDocument()
      expect(valor("Estimativa preliminar dos DFDs").getByText("R$ 2.500,00")).toBeInTheDocument()
      // A capa não sabe o que a pesquisa apurou: não mostra zero nem diz que nada foi pesquisado.
      expect(valor("Apurado na pesquisa").getByText(SEM_VALOR)).toBeInTheDocument()
      expect(valor("Apurado na pesquisa").queryByText("R$ 0,00")).not.toBeInTheDocument()
      expect(screen.queryByText("Nenhum item pesquisado")).not.toBeInTheDocument()
      expect(screen.queryByText("Forma de cálculo não declarada")).not.toBeInTheDocument()
      // Sem o apurado não se sabe qual valor a demanda sustenta.
      expect(screen.queryByText(/difere em/)).not.toBeInTheDocument()
      expect(screen.queryByRole("button", { name: /Adotar/ })).not.toBeInTheDocument()
    })

    it("o erro do preço de referência sem mensagem fica só na frase", async () => {
      comDemanda([item])
      comErroEm("price-reference", "")
      renderizar(<ConciliacaoDeValores processoId={PROCESSO} valorDeclarado={2500} />)

      expect(await screen.findByText("Não foi possível calcular o preço de referência.")).toBeInTheDocument()
    })

    it("com os DFDs em erro, mostra o erro em vez de sumir como se não houvesse item", async () => {
      comErroEm("dfds", "Os DFDs do processo não puderam ser lidos.")
      comPrecoDeReferencia(referenciaApi())
      renderizar(<ConciliacaoDeValores processoId={PROCESSO} valorDeclarado={2500} />)

      expect(
        await screen.findByText(
          "Não foi possível carregar os itens dos DFDs. Os DFDs do processo não puderam ser lidos.",
        ),
      ).toBeInTheDocument()
      // Sem os itens não há valor a conciliar nem a adotar.
      expect(screen.queryByText("Apurado na pesquisa")).not.toBeInTheDocument()
      expect(screen.queryByRole("button", { name: /Adotar/ })).not.toBeInTheDocument()
    })

    it("enquanto o preço de referência carrega, não mostra valor nem oferece adotar", async () => {
      comDemanda([item])
      let liberar: () => void = () => {}
      servidor.use(
        http.get(`${urlDaApi}/procurement-processes/:id/price-reference`, async () => {
          await new Promise<void>((fim) => (liberar = fim))
          return HttpResponse.json(referenciaApi())
        }),
      )
      const { container } = renderizar(<ConciliacaoDeValores processoId={PROCESSO} valorDeclarado={2500} />)

      // Os DFDs já chegaram. A preliminar de R$ 2.500,00 seria provisória: o apurado é R$ 3.000,00.
      await new Promise((fim) => setTimeout(fim, 50))
      expect(container).toBeEmptyDOMElement()

      liberar()
      await verComposicao()
      expect(await screen.findByText("1 de 1 item · Art. 23")).toBeInTheDocument()
      expect(screen.getByRole("button", { name: /Adotar R\$\s*3\.000,00/ })).toBeInTheDocument()
    })
  })

  it("com o preço de referência em cache e a releitura em voo, não deixa adotar o valor antigo", async () => {
    comDemanda([item])
    // O que ficou da última vez que a capa leu o cálculo: R$ 3.000,00, com a pesquisa completa.
    comPrecoDeReferencia(referenciaApi())
    const queryClient = clienteDeConsultas()
    queryClient.setQueryData(chaves.precoDeReferencia(PROCESSO), await consultarPrecoDeReferencia(PROCESSO))
    // Depois disso um preço foi desconsiderado na Cotação: o servidor passa a devolver R$ 2.800,00.
    let liberar: () => void = () => {}
    const gravados: unknown[] = []
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/price-reference`, async () => {
        await new Promise<void>((fim) => (liberar = fim))
        return HttpResponse.json(
          referenciaApi({
            items: [itemDaReferenciaApi({ considered: 2, unitPrice: 28, subtotal: 2800 })],
            total: 2800,
          }),
        )
      }),
      http.put(`${urlDaApi}/procurement-processes/:id`, async ({ request }) => {
        gravados.push(await request.json())
        return HttpResponse.json({})
      }),
    )
    renderizarCom(queryClient, <ConciliacaoDeValores processoId={PROCESSO} valorDeclarado={2500} />)
    await verComposicao()

    // O apurado em cache aparece, e a capa não deixa gravá-lo como o valor do processo.
    expect(await screen.findByText("1 de 1 item · Art. 23")).toBeInTheDocument()
    expect(valor("Apurado na pesquisa").getByText(/3\.000,00/)).toBeInTheDocument()
    await new Promise((fim) => setTimeout(fim, 50))
    expect(screen.queryByRole("button", { name: /Adotar/ })).not.toBeInTheDocument()
    const conferindo = screen.getByRole("button", { name: "Conferindo o valor..." })
    expect(conferindo).toBeDisabled()
    await userEvent.click(conferindo)
    expect(gravados).toEqual([])

    liberar()
    expect(await screen.findByRole("button", { name: /Adotar R\$\s*2\.800,00/ })).toBeEnabled()
    expect(screen.queryByRole("button", { name: "Conferindo o valor..." })).not.toBeInTheDocument()
    expect(valor("Apurado na pesquisa").getByText(/2\.800,00/)).toBeInTheDocument()
  })

  it("sem item na demanda, não há o que conciliar", async () => {
    comDemanda([])
    const { container } = renderizar(
      <ConciliacaoDeValores processoId={PROCESSO} valorDeclarado={2500} />,
    )

    await waitFor(() => expect(container).toBeEmptyDOMElement())
  })
})

describe("o valor que vale nos documentos (§175)", () => {
  const valeNoCartaoDe = (rotulo: string) =>
    within(screen.getByText(rotulo).parentElement!).queryByText("Vale nos Documentos")

  it("é o apurado com a pesquisa completa, e o declarado sem ela", async () => {
    comDemanda([item])
    comPrecoDeReferencia(referenciaApi())
    comValorDaContratacao(3000, "PRICE_RESEARCH")
    const { unmount } = renderizar(<ConciliacaoDeValores processoId={PROCESSO} valorDeclarado={2500} />)
    await verComposicao()
    expect(await screen.findByText("Vale nos Documentos")).toBeInTheDocument()
    expect(valeNoCartaoDe("Apurado na pesquisa")).toBeInTheDocument()
    unmount()

    comPrecoDeReferencia(referenciaSemMetodoApi())
    comValorDaContratacao(2500, "DECLARED")
    renderizar(<ConciliacaoDeValores processoId={PROCESSO} valorDeclarado={2500} />)
    await verComposicao()
    expect(await screen.findByText("Vale nos Documentos")).toBeInTheDocument()
    expect(valeNoCartaoDe("Declarado no processo")).toBeInTheDocument()
  })

  it("o apurado com a Cotação por concluir é preliminar, e sem item apurado nada é dito (§199)", async () => {
    comDemanda([item])
    comPrecoDeReferencia(referenciaApi({ preliminary: true }))
    comValorDaContratacao(3000, "PRICE_RESEARCH", { preliminary: true })
    const { unmount } = renderizar(<ConciliacaoDeValores processoId={PROCESSO} valorDeclarado={2500} />)
    await verComposicao()
    const cartao = (await screen.findByText("Apurado na pesquisa")).parentElement!
    expect(within(cartao).getByText("Valor Preliminar")).toBeInTheDocument()
    unmount()

    comPrecoDeReferencia(referenciaSemMetodoApi({ preliminary: true }))
    renderizar(<ConciliacaoDeValores processoId={PROCESSO} valorDeclarado={2500} />)
    await verComposicao()
    expect(await screen.findByText("Apurado na pesquisa")).toBeInTheDocument()
    expect(screen.queryByText("Valor Preliminar")).not.toBeInTheDocument()
  })

  it("sem valor nenhum não aponta nenhum dos três", async () => {
    comDemanda([item])
    comPrecoDeReferencia(referenciaSemMetodoApi())
    comValorDaContratacao(0, "NONE")
    renderizar(<ConciliacaoDeValores processoId={PROCESSO} valorDeclarado={0} />)
    await verComposicao()
    expect(await screen.findByText("Declarado no processo")).toBeInTheDocument()
    expect(screen.queryByText("Vale nos Documentos")).not.toBeInTheDocument()
  })
})
