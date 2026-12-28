import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, renderHook, waitFor } from "@testing-library/react"
import { HttpResponse, http } from "msw"
import type { ReactNode } from "react"
import { describe, expect, it } from "vitest"

import {
  useAnexarDocumentoDaColeta,
  useAtualizarColeta,
  useAtualizarItensDoDfd,
  useBuscasRealizadas,
  useColetasDoProcesso,
  useConferenciaDaPesquisa,
  useDeclararIndiceDeAtualizacao,
  useDeclararEstimativa,
  useDesconsiderarColeta,
  useDocumentoEmElaboracao,
  useEncerrarProcesso,
  useJustificarRegraDaPesquisa,
  useNormaDaPesquisa,
  useFornecedoresSugeridos,
  useGerarDocumento,
  useNormas,
  usePrevisaoNoPca,
  usePedidosDeCotacao,
  usePrecoDeReferencia,
  useProcesso,
  useReabrirProcesso,
  useReconsiderarColeta,
  useRegistrarColeta,
  useRegistrarDfd,
  useRemoverColeta,
  useRemoverDfd,
  useResponderRecursoDaUniao,
  useTrilhaDoProcesso,
  useTrocarNormaDaPesquisa,
  useValorDaContratacao,
} from "@/lib/api/hooks"
import {
  achadoApi,
  conferenciaApi,
  conferenciaComAchadosApi,
  normaDaPesquisaApi,
  normaQueValeApi,
} from "@/lib/teste/conferencia-da-pesquisa"
import { buscaRealizadaApi, comBuscasRealizadas } from "@/lib/teste/buscas-realizadas"
import { comEstimativaQueGrava } from "@/lib/teste/estimativa"
import { documentoApi, problema, processoApi } from "@/lib/teste/fixtures-api"
import { urlDaApi } from "@/lib/teste/handlers"
import { itemDaReferenciaApi, referenciaApi, referenciaSemMetodoApi } from "@/lib/teste/preco-de-referencia"
import { servidor } from "@/lib/teste/servidor-msw"

/**
 * O preço de referência nos hooks da tela (§166, ADR-145 do back-end).
 *
 * O cálculo é do servidor e depende de três coisas que mudam em telas diferentes: os preços
 * coletados, a demanda e a forma de cálculo. O que estes testes cobram é que nenhuma dessas
 * gravações deixe na tela o total de antes: depois de cada uma, o servidor é consultado de novo.
 *
 * Aqui o cliente é o de verdade e o servidor é o MSW. O que se conta são as consultas que
 * chegaram à rota, e não as chaves que a mutação mandou recarregar.
 *
 * Duas leituras vizinhas entram pelo mesmo caminho: a trilha do processo, que ganha um evento a
 * cada alteração de preço, e o processo reaberto, que a Cotação lê para liberar a pesquisa.
 */
const PROCESSO = processoApi.id
const COLETA = "c1c2d3e4-0000-4111-8222-333344445555"
const DFD = "d1d2d3e4-0000-4111-8222-333344445555"

/** Em constante: o gitleaks lê `secretariaId: "<uuid>"` como credencial (ver procurement-client.test.ts). */
const DEPARTAMENTO_ID = "8a7b6c5d-4e3f-4a2b-9c8d-7e6f5a4b3c2d"

const RECUSA_DO_ENCERRADO = "O processo está encerrado. Reabra-o para alterar a pesquisa de preços."

/** A coleta como o servidor a devolve: o terceiro preço do Papel A4, o de R$ 40,00. */
const coletaApi = {
  id: COLETA,
  itemId: "item-papel-a4",
  item: "Papel A4",
  unit: "RESMA",
  source: "Pesquisa direta com no mínimo três fornecedores, mediante solicitação formal",
  unitPrice: 40,
  collectedAt: "2026-08-20T14:30:00Z",
  supplier: "Papelaria Central",
  supplierDocument: "12.345.678/0001-90",
  proposalValidUntil: "2026-10-20",
  note: null,
  registeredAt: "2026-08-28T12:00:00Z",
  sourceKind: "DIRECT_SUPPLIER",
  disregardedAt: null,
  disregardedReason: null,
}

/** O que o formulário manda ao registrar ou corrigir um preço. */
const dadosDaColeta = {
  itemId: "item-papel-a4",
  item: "Papel A4",
  unidade: "RESMA",
  fonte: "Pesquisa direta com no mínimo três fornecedores, mediante solicitação formal",
  valorUnitario: "40,00",
  coletadoEm: "2026-08-20T14:30:00Z",
  fornecedor: "Papelaria Central",
  documentoDoFornecedor: "12.345.678/0001-90",
  validaAte: "2026-10-20",
}

/**
 * O Papel A4 com dois preços considerados, R$ 20,00 e R$ 30,00: média de R$ 25,00 em 100 resmas,
 * R$ 2.500,00. É a pesquisa sem o preço de R$ 40,00, retirado (dois coletados) ou desconsiderado
 * (três coletados).
 */
const semOPrecoDeQuarenta = (coletados: number) =>
  referenciaApi({
    items: [
      itemDaReferenciaApi({
        quotes: coletados,
        considered: 2,
        series: {
          count: 2,
          lowest: 20,
          highest: 30,
          mean: 25,
          median: 25,
          variationPercent: 50,
          shortSeries: true,
          deviatingQuoteIds: [],
        },
        unitPrice: 25,
        subtotal: 2500,
      }),
    ],
    total: 2500,
  })

function ambiente(consultas: { staleTime?: number; gcTime?: number } = { gcTime: 0 }) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, ...consultas }, mutations: { retry: false } },
  })
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  )
  return { wrapper }
}

/**
 * Uma rota de leitura do processo responde uma resposta por consulta, e a última dali em diante.
 *
 * @returns o processo de cada consulta que chegou ao servidor, na ordem
 */
function consultaEmSequencia(caminho: string, respostas: object[]) {
  const consultas: string[] = []
  servidor.use(
    http.get(`${urlDaApi}/procurement-processes/:id${caminho}`, ({ params }) => {
      const resposta = respostas[Math.min(consultas.length, respostas.length - 1)]
      consultas.push(String(params.id))
      return HttpResponse.json(resposta)
    }),
  )
  return consultas
}

/** A rota do preço de referência, uma resposta por consulta. */
const precoDeReferenciaEmSequencia = (...respostas: object[]) => consultaEmSequencia("/price-reference", respostas)

/** A rota da trilha, uma lista de eventos por consulta, do mais recente ao mais antigo. */
const trilhaEmSequencia = (...respostas: object[][]) => consultaEmSequencia("/trail", respostas)

/**
 * Declara a rota de uma gravação do processo.
 *
 * @param resposta o JSON devolvido; `null` é o 204 das exclusões
 * @returns o caminho de cada pedido, a partir do processo, e o corpo quando é JSON
 */
function rotaDeGravacao(metodo: "post" | "put" | "delete", caminho: string, resposta: object | null) {
  const pedidos: Array<{ caminho: string; corpo?: unknown }> = []
  servidor.use(
    http[metodo](`${urlDaApi}/procurement-processes/:id${caminho}`, async ({ request }) => {
      const ehJson = request.headers.get("content-type")?.includes("application/json") ?? false
      pedidos.push({
        caminho: new URL(request.url).pathname.replace(`/api/v1/procurement-processes/${PROCESSO}`, ""),
        ...(ehJson ? { corpo: await request.json() } : {}),
      })
      return resposta === null ? new HttpResponse(null, { status: 204 }) : HttpResponse.json(resposta)
    }),
  )
  return pedidos
}

/** O servidor recusa a gravação com 400 e a frase dele, como nas regras de negócio. */
function recusaDaGravacao(caminho: string, frase: string) {
  servidor.use(
    http.post(`${urlDaApi}/procurement-processes/:id${caminho}`, () =>
      HttpResponse.json(problema(400, frase, "BUSINESS_RULE_VIOLATION"), { status: 400 }),
    ),
  )
}

/**
 * Abre o preço de referência numa tela, grava pela mutação e espera a tela mostrar o cálculo que
 * o servidor passou a devolver.
 */
async function gravarComOPrecoAberto<Entrada>(
  usar: () => { mutate: (entrada: Entrada) => void },
  entrada: NoInfer<Entrada>,
  calculo: { antes: { total: number }; depois: { total: number } },
) {
  const consultas = precoDeReferenciaEmSequencia(calculo.antes, calculo.depois)
  const { wrapper } = ambiente()
  const { result } = renderHook(
    () => ({ referencia: usePrecoDeReferencia(PROCESSO), gravacao: usar() }),
    { wrapper },
  )
  await waitFor(() => expect(result.current.referencia.data?.total).toBe(calculo.antes.total))
  expect(consultas).toEqual([PROCESSO])

  act(() => result.current.gravacao.mutate(entrada))

  await waitFor(() => expect(consultas).toHaveLength(2))
  await waitFor(() => expect(result.current.referencia.data?.total).toBe(calculo.depois.total))
  return { consultas, referencia: () => result.current.referencia.data }
}

/** A trilha de antes da gravação: só a abertura do processo. */
const aberturaNaTrilha = {
  event: "PROCUREMENT_PROCESS_CREATED",
  occurredAt: "2026-08-20T10:00:00-03:00",
  actorName: "Maria Costa Andrade",
  reason: null,
}

/** O preço na trilha, como o servidor o resume: o item, a fonte e o valor. */
const RESUMO_DO_PRECO =
  "Papel A4 · Pesquisa direta com no mínimo três fornecedores, mediante solicitação formal · 40.00"

/** Um evento como o servidor o grava na trilha: a ação e a nota que a explica. */
const eventoNaTrilha = (event: string, reason: string) => ({
  event,
  occurredAt: "2026-09-02T13:45:00Z",
  actorName: "Maria Costa Andrade",
  reason,
})

/**
 * Abre a trilha numa tela, grava pela mutação e espera a trilha ser lida de novo.
 *
 * A validade das consultas é a do cliente da aplicação, 30 segundos: sem a gravação mandar
 * recarregar, a tela ficaria com a trilha de antes.
 *
 * @param evento o que o servidor passa a devolver no topo da trilha depois da gravação
 */
async function gravarComATrilhaAberta<Entrada>(
  usar: () => { mutate: (entrada: Entrada) => void },
  entrada: NoInfer<Entrada>,
  evento: object,
) {
  const consultas = trilhaEmSequencia([aberturaNaTrilha], [evento, aberturaNaTrilha])
  const { wrapper } = ambiente({ staleTime: 30_000 })
  const { result } = renderHook(
    () => ({ trilha: useTrilhaDoProcesso(PROCESSO), gravacao: usar() }),
    { wrapper },
  )
  await waitFor(() => expect(result.current.trilha.data).toHaveLength(1))
  expect(consultas).toEqual([PROCESSO])

  act(() => result.current.gravacao.mutate(entrada))

  await waitFor(() => expect(consultas).toEqual([PROCESSO, PROCESSO]))
  return { ultimoEvento: () => result.current.trilha.data?.[0] }
}

describe("usePrecoDeReferencia: a leitura do cálculo do servidor", () => {
  it("consulta o preço de referência do processo e o entrega com os nomes da tela", async () => {
    const consultas = precoDeReferenciaEmSequencia(referenciaApi())
    const { wrapper } = ambiente()

    const { result } = renderHook(() => usePrecoDeReferencia(PROCESSO), { wrapper })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(consultas).toEqual([PROCESSO])
    expect(result.current.data).toEqual({
      metodo: "media",
      itens: [
        {
          itemId: "item-papel-a4",
          descricao: "Papel A4",
          unidade: "RESMA",
          quantidade: 100,
          coletados: 3,
          considerados: 3,
          serie: {
            precos: 3,
            menor: 20,
            maior: 40,
            media: 30,
            mediana: 30,
            variacaoPercentual: 100,
            curta: false,
            destoantes: [],
          },
          precoUnitario: 30,
          subtotal: 3000,
          pendencia: null,
        },
      ],
      total: 3000,
      completo: true,
    })
  })

  it("sem processo, não pergunta nada", () => {
    const consultas = precoDeReferenciaEmSequencia(referenciaApi())
    const { wrapper } = ambiente()

    const { result } = renderHook(() => usePrecoDeReferencia(""), { wrapper })

    expect(result.current.fetchStatus).toBe("idle")
    expect(consultas).toEqual([])
  })

  /*
    O valor depende das coletas, da demanda e da forma de cálculo, que mudam em outras telas e em
    outras abas. Com os 30 segundos de validade que o cliente da aplicação dá às consultas, a capa
    do processo mostraria o total que a Cotação leu antes da última gravação.
  */
  it("cada tela que abre o preço consulta o servidor de novo, mesmo com a resposta de há pouco guardada", async () => {
    const consultas = precoDeReferenciaEmSequencia(referenciaApi(), semOPrecoDeQuarenta(3))
    const { wrapper } = ambiente({ staleTime: 30_000 })
    const cotacao = renderHook(() => usePrecoDeReferencia(PROCESSO), { wrapper })
    await waitFor(() => expect(cotacao.result.current.data?.total).toBe(3000))
    cotacao.unmount()

    const capa = renderHook(() => usePrecoDeReferencia(PROCESSO), { wrapper })

    await waitFor(() => expect(capa.result.current.data?.total).toBe(2500))
    expect(consultas).toEqual([PROCESSO, PROCESSO])
  })

  it("a falha do servidor chega à tela como erro, e não como total zero", async () => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/price-reference`, () =>
        HttpResponse.json({ title: "Recurso não encontrado", status: 404, detail: "Processo de compra não encontrado." }, { status: 404 }),
      ),
    )
    const { wrapper } = ambiente()

    const { result } = renderHook(() => usePrecoDeReferencia(PROCESSO), { wrapper })

    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(result.current.error?.message).toBe("Processo de compra não encontrado.")
    expect(result.current.data).toBeUndefined()
  })
})

describe("o preço de referência é lido de novo quando os preços coletados mudam", () => {
  it("registrar um preço: a tela passa a mostrar o total com ele", async () => {
    const pedidos = rotaDeGravacao("post", "/price-quotes", coletaApi)

    const { consultas, referencia } = await gravarComOPrecoAberto(() => useRegistrarColeta(PROCESSO), dadosDaColeta, {
      antes: semOPrecoDeQuarenta(2),
      depois: referenciaApi(),
    })

    expect(pedidos).toMatchObject([{ caminho: "/price-quotes", corpo: { item: "Papel A4", unitPrice: 40 } }])
    expect(referencia()).toMatchObject({ total: 3000, itens: [{ coletados: 3, considerados: 3, precoUnitario: 30 }] })
    expect(consultas).toEqual([PROCESSO, PROCESSO])
  })

  it("corrigir um preço: a tela passa a mostrar o total com o valor corrigido", async () => {
    const pedidos = rotaDeGravacao("put", "/price-quotes/:coletaId", { ...coletaApi, unitPrice: 34 })
    // R$ 20,00, R$ 30,00 e R$ 34,00: média de R$ 28,00 em 100 resmas.
    const corrigido = referenciaApi({
      items: [
        itemDaReferenciaApi({
          series: {
            count: 3,
            lowest: 20,
            highest: 34,
            mean: 28,
            median: 30,
            variationPercent: 70,
            shortSeries: false,
            deviatingQuoteIds: [],
          },
          unitPrice: 28,
          subtotal: 2800,
        }),
      ],
      total: 2800,
    })

    const { consultas, referencia } = await gravarComOPrecoAberto(
      () => useAtualizarColeta(PROCESSO),
      { coletaId: COLETA, dados: { ...dadosDaColeta, valorUnitario: "34,00" } },
      { antes: referenciaApi(), depois: corrigido },
    )

    expect(pedidos).toMatchObject([{ caminho: `/price-quotes/${COLETA}`, corpo: { unitPrice: 34 } }])
    expect(referencia()).toMatchObject({ total: 2800, itens: [{ precoUnitario: 28, subtotal: 2800 }] })
    expect(consultas).toEqual([PROCESSO, PROCESSO])
  })

  it("retirar um preço: a tela passa a mostrar o total sem ele", async () => {
    const pedidos = rotaDeGravacao("post", "/price-quotes/:coletaId/removal", null)

    const { consultas, referencia } = await gravarComOPrecoAberto(() => useRemoverColeta(PROCESSO), { coletaId: COLETA }, {
      antes: referenciaApi(),
      depois: semOPrecoDeQuarenta(2),
    })

    expect(pedidos).toEqual([{ caminho: `/price-quotes/${COLETA}/removal`, corpo: {} }])
    expect(referencia()).toMatchObject({ total: 2500, itens: [{ coletados: 2, considerados: 2 }] })
    expect(consultas).toEqual([PROCESSO, PROCESSO])
  })

  it("desconsiderar um preço: ele segue coletado, e a tela passa a mostrar o total sem ele", async () => {
    const pedidos = rotaDeGravacao("put", "/price-quotes/:coletaId/disregard", {
      ...coletaApi,
      disregardedAt: "2026-09-02T13:45:00Z",
      disregardedReason: "É o preço da caixa com 10 resmas, e não o da resma.",
    })

    const { consultas, referencia } = await gravarComOPrecoAberto(
      () => useDesconsiderarColeta(PROCESSO),
      { coletaId: COLETA, motivo: "É o preço da caixa com 10 resmas, e não o da resma." },
      { antes: referenciaApi(), depois: semOPrecoDeQuarenta(3) },
    )

    expect(pedidos).toEqual([
      {
        caminho: `/price-quotes/${COLETA}/disregard`,
        corpo: { reason: "É o preço da caixa com 10 resmas, e não o da resma." },
      },
    ])
    expect(referencia()).toMatchObject({
      total: 2500,
      itens: [{ coletados: 3, considerados: 2, precoUnitario: 25, serie: { curta: true } }],
    })
    expect(consultas).toEqual([PROCESSO, PROCESSO])
  })

  it("reconsiderar um preço: a tela passa a mostrar o total com ele de volta", async () => {
    const pedidos = rotaDeGravacao("delete", "/price-quotes/:coletaId/disregard", coletaApi)

    const { consultas, referencia } = await gravarComOPrecoAberto(() => useReconsiderarColeta(PROCESSO), COLETA, {
      antes: semOPrecoDeQuarenta(3),
      depois: referenciaApi(),
    })

    expect(pedidos).toEqual([{ caminho: `/price-quotes/${COLETA}/disregard` }])
    expect(referencia()).toMatchObject({ total: 3000, itens: [{ coletados: 3, considerados: 3 }] })
    expect(consultas).toEqual([PROCESSO, PROCESSO])
  })

  it("com o processo encerrado, a recusa chega à tela com a frase do servidor e o total fica como estava", async () => {
    servidor.use(
      http.put(`${urlDaApi}/procurement-processes/:id/price-quotes/:coletaId/disregard`, () =>
        HttpResponse.json(
          {
            title: "Regra de negócio inválida",
            status: 400,
            detail: RECUSA_DO_ENCERRADO,
            code: "BUSINESS_RULE_VIOLATION",
          },
          { status: 400 },
        ),
      ),
    )
    precoDeReferenciaEmSequencia(referenciaApi())
    const { wrapper } = ambiente()
    const { result } = renderHook(
      () => ({ referencia: usePrecoDeReferencia(PROCESSO), gravacao: useDesconsiderarColeta(PROCESSO) }),
      { wrapper },
    )
    await waitFor(() => expect(result.current.referencia.data?.total).toBe(3000))

    act(() => result.current.gravacao.mutate({ coletaId: COLETA, motivo: "Preço de outro produto." }))

    await waitFor(() => expect(result.current.gravacao.isError).toBe(true))
    expect(result.current.gravacao.error?.message).toBe(RECUSA_DO_ENCERRADO)
    expect(result.current.referencia.data?.total).toBe(3000)
  })
})

describe("o preço de referência é lido de novo quando a forma de cálculo muda", () => {
  it("declarar a forma de cálculo: o preço de referência passa a existir", async () => {
    const gravadas = comEstimativaQueGrava()

    const { consultas, referencia } = await gravarComOPrecoAberto(
      () => useDeclararEstimativa(),
      { processoId: PROCESSO, metodo: "mediana" },
      { antes: referenciaSemMetodoApi(), depois: referenciaApi({ method: "MEDIAN" }) },
    )

    expect(gravadas).toEqual([{ method: "MEDIAN", source: null }])
    expect(referencia()).toMatchObject({
      metodo: "mediana",
      total: 3000,
      completo: true,
      itens: [{ precoUnitario: 30, subtotal: 3000, pendencia: null }],
    })
    expect(consultas).toEqual([PROCESSO, PROCESSO])
  })

  it("tirar a forma de cálculo: o preço de referência deixa de existir, e nenhuma média fica no lugar", async () => {
    const gravadas = comEstimativaQueGrava({ priceEstimationMethod: "MEAN", priceResearchSource: null })

    const { consultas, referencia } = await gravarComOPrecoAberto(
      () => useDeclararEstimativa(),
      { processoId: PROCESSO, metodo: null },
      { antes: referenciaApi(), depois: referenciaSemMetodoApi() },
    )

    expect(gravadas).toEqual([{ method: null, source: null }])
    expect(referencia()).toMatchObject({
      metodo: null,
      total: 0,
      completo: false,
      itens: [{ precoUnitario: null, subtotal: null, pendencia: "sem-metodo" }],
    })
    expect(consultas).toEqual([PROCESSO, PROCESSO])
  })
})

describe("a forma de cálculo que a tela não sabe nomear", () => {
  it("gravar só a fonte reenvia a forma do servidor, e tirar a forma a tira", async () => {
    const gravadas = comEstimativaQueGrava({ priceEstimationMethod: "TRIMMED_MEAN", priceResearchSource: null })
    const { wrapper } = ambiente()
    const { result } = renderHook(
      () => ({ processo: useProcesso(PROCESSO), gravacao: useDeclararEstimativa() }),
      { wrapper },
    )
    await waitFor(() => expect(result.current.processo.data?.estimativa?.formaDesconhecida).toBe(true))

    act(() => result.current.gravacao.mutate({ processoId: PROCESSO, fonte: "Painel de Preços" }))
    await waitFor(() => expect(gravadas).toHaveLength(1))
    await waitFor(() => expect(result.current.processo.data?.estimativa?.fonte).toBe("Painel de Preços"))

    act(() => result.current.gravacao.mutate({ processoId: PROCESSO, metodo: null }))
    await waitFor(() => expect(gravadas).toHaveLength(2))

    expect(gravadas).toEqual([
      { method: "TRIMMED_MEAN", source: "Painel de Preços" },
      { method: null, source: "Painel de Preços" },
    ])
  })
})

describe("o preço de referência é lido de novo quando a demanda muda", () => {
  it("trocar os itens de um DFD: a tela passa a mostrar o total com a quantidade nova", async () => {
    const pedidos = rotaDeGravacao("put", "/dfds/:dfdId/items", { id: DFD })
    // As mesmas três coletas, agora para 150 resmas.
    const comMaisResmas = referenciaApi({
      items: [itemDaReferenciaApi({ quantity: 150, subtotal: 4500 })],
      total: 4500,
    })

    const { consultas, referencia } = await gravarComOPrecoAberto(
      () => useAtualizarItensDoDfd(PROCESSO),
      {
        dfdId: DFD,
        itens: [{ descricao: "Papel A4", unidade: "RESMA", quantidade: "150,00" }],
        dataPrevista: "2027-03-31",
      },
      { antes: referenciaApi(), depois: comMaisResmas },
    )

    expect(pedidos).toMatchObject([
      { caminho: `/dfds/${DFD}/items`, corpo: { items: [{ description: "Papel A4", quantity: 150 }] } },
    ])
    expect(referencia()).toMatchObject({ total: 4500, itens: [{ quantidade: 150, subtotal: 4500 }] })
    expect(consultas).toEqual([PROCESSO, PROCESSO])
  })

  it("tirar o DFD: o item sai da demanda, e a tela mostra o preço coletado sem total", async () => {
    const pedidos = rotaDeGravacao("delete", "/dfds/:dfdId", null)
    const foraDaDemanda = referenciaApi({
      items: [itemDaReferenciaApi({ quantity: null, unitPrice: null, subtotal: null, pending: "NOT_IN_DEMAND" })],
      total: 0,
      complete: false,
    })

    const { consultas, referencia } = await gravarComOPrecoAberto(() => useRemoverDfd(PROCESSO), DFD, {
      antes: referenciaApi(),
      depois: foraDaDemanda,
    })

    expect(pedidos).toEqual([{ caminho: `/dfds/${DFD}` }])
    expect(referencia()).toMatchObject({
      total: 0,
      completo: false,
      itens: [{ coletados: 3, quantidade: null, subtotal: null, pendencia: "fora-da-demanda" }],
    })
    expect(consultas).toEqual([PROCESSO, PROCESSO])
  })

  /*
    O DFD é registrado sem itens, e a conta não muda com ele. Mas quem sabe o que mudou na demanda
    é o servidor: a tela pergunta de novo em vez de supor.
  */
  it("registrar um DFD: o servidor é consultado de novo", async () => {
    const pedidos = rotaDeGravacao("post", "/dfds", { id: DFD })

    const { consultas, referencia } = await gravarComOPrecoAberto(
      () => useRegistrarDfd(PROCESSO),
      { secretariaId: DEPARTAMENTO_ID, identificacao: "DFD nº 12/2026 da Secretaria de Educação" },
      { antes: referenciaApi(), depois: referenciaApi() },
    )

    expect(pedidos).toEqual([{ caminho: "/dfds" }])
    expect(referencia()?.total).toBe(3000)
    expect(consultas).toEqual([PROCESSO, PROCESSO])
  })
})

/*
  O servidor grava um evento na trilha a cada alteração de preço. A trilha mora na capa do
  processo, e os preços mudam na Cotação: sem recarregar, quem voltava à capa em menos de 30
  segundos via a trilha de antes, sem o preço que acabou de desconsiderar e sem o motivo.
*/
describe("a trilha do processo é lida de novo quando os preços coletados mudam", () => {
  it("registrar um preço: a trilha passa a mostrar o registro", async () => {
    rotaDeGravacao("post", "/price-quotes", coletaApi)

    const { ultimoEvento } = await gravarComATrilhaAberta(
      () => useRegistrarColeta(PROCESSO),
      dadosDaColeta,
      eventoNaTrilha("PRICE_QUOTE_RECORDED", RESUMO_DO_PRECO),
    )

    await waitFor(() =>
      expect(ultimoEvento()).toMatchObject({
        evento: "cotacao_registrada",
        autor: "Maria Costa Andrade",
        comentario: RESUMO_DO_PRECO,
      }),
    )
  })

  it("corrigir um preço: a trilha passa a mostrar a alteração", async () => {
    rotaDeGravacao("put", "/price-quotes/:coletaId", { ...coletaApi, unitPrice: 34 })
    const corrigido = RESUMO_DO_PRECO.replace("40.00", "34.00")

    const { ultimoEvento } = await gravarComATrilhaAberta(
      () => useAtualizarColeta(PROCESSO),
      { coletaId: COLETA, dados: { ...dadosDaColeta, valorUnitario: "34,00" } },
      eventoNaTrilha("PRICE_QUOTE_UPDATED", corrigido),
    )

    await waitFor(() => expect(ultimoEvento()).toMatchObject({ evento: "cotacao_alterada", comentario: corrigido }))
  })

  it("anexar o comprovante: a trilha passa a nomear o documento", async () => {
    const pedidos = rotaDeGravacao("put", "/price-quotes/:coletaId/file", coletaApi)
    const nota = "proposta-papelaria-central.pdf · documento de suporte anexado"

    const { ultimoEvento } = await gravarComATrilhaAberta(
      () => useAnexarDocumentoDaColeta(PROCESSO),
      {
        coletaId: COLETA,
        arquivo: new File(["%PDF-1.7"], "proposta-papelaria-central.pdf", { type: "application/pdf" }),
      },
      eventoNaTrilha("PRICE_QUOTE_UPDATED", nota),
    )

    expect(pedidos).toEqual([{ caminho: `/price-quotes/${COLETA}/file` }])
    await waitFor(() => expect(ultimoEvento()).toMatchObject({ evento: "cotacao_alterada", comentario: nota }))
  })

  it("retirar um preço: a trilha passa a mostrar a retirada", async () => {
    const pedidos = rotaDeGravacao("post", "/price-quotes/:coletaId/removal", null)
    const nota = `${RESUMO_DO_PRECO} · retirado da pesquisa`

    const { ultimoEvento } = await gravarComATrilhaAberta(
      () => useRemoverColeta(PROCESSO),
      { coletaId: COLETA, motivo: "Preço repetido." },
      eventoNaTrilha("PRICE_QUOTE_REMOVED", nota),
    )

    expect(pedidos).toEqual([
      { caminho: `/price-quotes/${COLETA}/removal`, corpo: { reason: "Preço repetido." } },
    ])
    await waitFor(() => expect(ultimoEvento()).toMatchObject({ evento: "cotacao_retirada", comentario: nota }))
  })

  it("desconsiderar um preço: a trilha passa a mostrar o motivo", async () => {
    const motivo = "É o preço da caixa com 10 resmas, e não o da resma."
    rotaDeGravacao("put", "/price-quotes/:coletaId/disregard", {
      ...coletaApi,
      disregardedAt: "2026-09-02T13:45:00Z",
      disregardedReason: motivo,
    })
    const nota = `${RESUMO_DO_PRECO} · desconsiderado no cálculo: ${motivo}`

    const { ultimoEvento } = await gravarComATrilhaAberta(
      () => useDesconsiderarColeta(PROCESSO),
      { coletaId: COLETA, motivo },
      eventoNaTrilha("PRICE_QUOTE_UPDATED", nota),
    )

    await waitFor(() => expect(ultimoEvento()).toMatchObject({ evento: "cotacao_alterada", comentario: nota }))
  })

  it("reconsiderar um preço: a trilha passa a dizer que ele voltou ao cálculo", async () => {
    rotaDeGravacao("delete", "/price-quotes/:coletaId/disregard", coletaApi)
    const nota = `${RESUMO_DO_PRECO} · voltou ao cálculo (estava desconsiderado: Preço de outro produto.)`

    const { ultimoEvento } = await gravarComATrilhaAberta(
      () => useReconsiderarColeta(PROCESSO),
      COLETA,
      eventoNaTrilha("PRICE_QUOTE_UPDATED", nota),
    )

    await waitFor(() => expect(ultimoEvento()).toMatchObject({ evento: "cotacao_alterada", comentario: nota }))
  })

  /*
    O caminho do defeito: a capa lê a trilha, a pessoa vai à Cotação (ninguém mais lê a trilha),
    desconsidera um preço e volta à capa antes de a resposta guardada perder a validade.
  */
  it("quem volta da Cotação à capa em menos de 30 segundos encontra o preço desconsiderado na trilha", async () => {
    const motivo = "É o preço da caixa com 10 resmas, e não o da resma."
    const nota = `${RESUMO_DO_PRECO} · desconsiderado no cálculo: ${motivo}`
    const consultas = trilhaEmSequencia(
      [aberturaNaTrilha],
      [eventoNaTrilha("PRICE_QUOTE_UPDATED", nota), aberturaNaTrilha],
    )
    rotaDeGravacao("put", "/price-quotes/:coletaId/disregard", { ...coletaApi, disregardedReason: motivo })
    const { wrapper } = ambiente({ staleTime: 30_000 })
    const capa = renderHook(() => useTrilhaDoProcesso(PROCESSO), { wrapper })
    await waitFor(() => expect(capa.result.current.data).toHaveLength(1))
    capa.unmount()

    const cotacao = renderHook(() => useDesconsiderarColeta(PROCESSO), { wrapper })
    act(() => cotacao.result.current.mutate({ coletaId: COLETA, motivo }))
    await waitFor(() => expect(cotacao.result.current.isSuccess).toBe(true))
    // Sem tela lendo a trilha, nada é consultado na hora: ela só fica marcada para reler.
    expect(consultas).toEqual([PROCESSO])
    cotacao.unmount()

    const deVolta = renderHook(() => useTrilhaDoProcesso(PROCESSO), { wrapper })

    await waitFor(() =>
      expect(deVolta.result.current.data?.[0]).toMatchObject({ evento: "cotacao_alterada", comentario: nota }),
    )
    expect(consultas).toEqual([PROCESSO, PROCESSO])
  })

  it("a gravação que o servidor recusa não grava evento, e a trilha não é consultada de novo", async () => {
    servidor.use(
      http.put(`${urlDaApi}/procurement-processes/:id/price-quotes/:coletaId/disregard`, () =>
        HttpResponse.json(
          {
            title: "Regra de negócio inválida",
            status: 400,
            detail: RECUSA_DO_ENCERRADO,
            code: "BUSINESS_RULE_VIOLATION",
          },
          { status: 400 },
        ),
      ),
    )
    const consultas = trilhaEmSequencia([aberturaNaTrilha])
    const { wrapper } = ambiente({ staleTime: 30_000 })
    const { result } = renderHook(
      () => ({ trilha: useTrilhaDoProcesso(PROCESSO), gravacao: useDesconsiderarColeta(PROCESSO) }),
      { wrapper },
    )
    await waitFor(() => expect(result.current.trilha.data).toHaveLength(1))

    act(() => result.current.gravacao.mutate({ coletaId: COLETA, motivo: "Preço de outro produto." }))

    await waitFor(() => expect(result.current.gravacao.isError).toBe(true))
    expect(result.current.gravacao.error?.message).toBe(RECUSA_DO_ENCERRADO)
    expect(consultas).toEqual([PROCESSO])
  })
})

/*
  O painel da Cotação lê o encerramento do processo (`encerradoEm`) para tirar ou devolver os
  botões da pesquisa. Reabrir só invalidava: até a nova consulta voltar, o processo seguia
  encerrado na tela, e a Cotação aberta em seguida mostrava "Reabra-o" no processo já reaberto.
*/
describe("reabrir o processo: quem o lê passa a vê-lo aberto", () => {
  const encerradoApi = { ...processoApi, status: "CLOSED" as const, closedAt: "2026-12-18T16:20:00-03:00" }

  it("o processo aparece aberto com a resposta da reabertura, sem esperar a nova consulta", async () => {
    let liberar: () => void = () => undefined
    const consultas: string[] = []
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id`, async ({ params }) => {
        consultas.push(String(params.id))
        if (consultas.length === 1) return HttpResponse.json(encerradoApi)
        // A consulta de depois da reabertura fica presa: a tela não pode depender dela.
        await new Promise<void>((resolver) => (liberar = resolver))
        return HttpResponse.json(processoApi)
      }),
    )
    const pedidos = rotaDeGravacao("post", "/reopening", processoApi)
    const { wrapper } = ambiente({ staleTime: 30_000 })
    const { result } = renderHook(
      () => ({ processo: useProcesso(PROCESSO), reabertura: useReabrirProcesso() }),
      { wrapper },
    )
    await waitFor(() => expect(result.current.processo.data?.encerradoEm).toBe("2026-12-18T16:20:00-03:00"))
    expect(result.current.processo.data?.status).toBe("concluido")

    act(() =>
      result.current.reabertura.mutate({ processoId: PROCESSO, motivo: "Corrigir a pesquisa de preços do Papel A4." }),
    )

    await waitFor(() => expect(result.current.processo.data?.status).toBe("rascunho"))
    expect(result.current.processo.data?.encerradoEm).toBeUndefined()
    expect(pedidos).toEqual([
      { caminho: "/reopening", corpo: { reason: "Corrigir a pesquisa de preços do Papel A4." } },
    ])
    // O servidor é consultado de novo, e enquanto a resposta não chega o processo segue aberto na tela.
    await waitFor(() => expect(consultas).toEqual([PROCESSO, PROCESSO]))
    expect(result.current.processo.isFetching).toBe(true)
    expect(result.current.processo.data?.encerradoEm).toBeUndefined()

    liberar()
    await waitFor(() => expect(result.current.processo.isFetching).toBe(false))
    expect(result.current.processo.data?.status).toBe("rascunho")
  })

  it("a reabertura entra na trilha: quem a lê vê o motivo sem recarregar a página", async () => {
    const motivo = "Corrigir a pesquisa de preços do Papel A4."
    rotaDeGravacao("post", "/reopening", processoApi)

    const { ultimoEvento } = await gravarComATrilhaAberta(
      () => useReabrirProcesso(),
      { processoId: PROCESSO, motivo },
      eventoNaTrilha("PROCUREMENT_PROCESS_REOPENED", motivo),
    )

    await waitFor(() => expect(ultimoEvento()).toMatchObject({ evento: "reabertura", comentario: motivo }))
  })

  it("a recusa do servidor manda reler o processo e a trilha: outra pessoa já o reabriu", async () => {
    const motivo = "Corrigir a pesquisa de preços do Papel A4."
    const reaberturaDaOutraPessoa = eventoNaTrilha("PROCUREMENT_PROCESS_REOPENED", "Retificar o Termo de Referência.")
    const processos = consultaEmSequencia("", [encerradoApi, processoApi])
    const trilhas = trilhaEmSequencia([aberturaNaTrilha], [reaberturaDaOutraPessoa, aberturaNaTrilha])
    recusaDaGravacao("/reopening", "Só é possível reabrir um processo encerrado.")
    // A validade é a do cliente da aplicação: sem a recusa mandar reler, a tela ficaria 30 segundos com o de antes.
    const { wrapper } = ambiente({ staleTime: 30_000 })
    const { result } = renderHook(
      () => ({
        processo: useProcesso(PROCESSO),
        trilha: useTrilhaDoProcesso(PROCESSO),
        reabertura: useReabrirProcesso(),
      }),
      { wrapper },
    )
    await waitFor(() => expect(result.current.processo.data?.status).toBe("concluido"))
    await waitFor(() => expect(result.current.trilha.data).toHaveLength(1))

    act(() => result.current.reabertura.mutate({ processoId: PROCESSO, motivo }))

    await waitFor(() => expect(result.current.reabertura.isError).toBe(true))
    expect(result.current.reabertura.error?.message).toBe("Só é possível reabrir um processo encerrado.")
    // O processo aberto e a reabertura da outra pessoa chegam sem recarregar a página.
    await waitFor(() => expect(result.current.processo.data?.status).toBe("rascunho"))
    expect(result.current.processo.data?.encerradoEm).toBeUndefined()
    await waitFor(() => expect(result.current.trilha.data?.[0]).toMatchObject({ evento: "reabertura" }))
    expect(processos).toEqual([PROCESSO, PROCESSO])
    expect(trilhas).toEqual([PROCESSO, PROCESSO])
  })
})

/*
  A capa lê o status do processo para oferecer "Encerrar Processo". Encerrar só invalidava: entre a
  resposta do servidor e a nova consulta, o processo já encerrado seguia aberto na tela, com o botão
  habilitado.
*/
describe("encerrar o processo: quem o lê passa a vê-lo encerrado", () => {
  const encerradoApi = { ...processoApi, status: "CLOSED" as const, closedAt: "2026-12-22T10:00:00-03:00" }

  it("o processo aparece encerrado com a resposta do encerramento, sem esperar a nova consulta", async () => {
    let liberar: () => void = () => undefined
    const consultas: string[] = []
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id`, async ({ params }) => {
        consultas.push(String(params.id))
        if (consultas.length === 1) return HttpResponse.json(processoApi)
        // A consulta de depois do encerramento fica presa: a tela não pode depender dela.
        await new Promise<void>((resolver) => (liberar = resolver))
        return HttpResponse.json(encerradoApi)
      }),
    )
    const pedidos = rotaDeGravacao("post", "/closure", encerradoApi)
    const { wrapper } = ambiente({ staleTime: 30_000 })
    const { result } = renderHook(
      () => ({ processo: useProcesso(PROCESSO), encerramento: useEncerrarProcesso() }),
      { wrapper },
    )
    await waitFor(() => expect(result.current.processo.data?.status).toBe("rascunho"))
    expect(result.current.processo.data?.encerradoEm).toBeUndefined()

    act(() => result.current.encerramento.mutate({ processoId: PROCESSO, justificativa: "Contratação cancelada." }))

    await waitFor(() => expect(result.current.processo.data?.status).toBe("concluido"))
    expect(result.current.processo.data?.encerradoEm).toBe("2026-12-22T10:00:00-03:00")
    expect(pedidos).toEqual([{ caminho: "/closure", corpo: { justification: "Contratação cancelada." } }])
    // O servidor é consultado de novo, e enquanto a resposta não chega o processo segue encerrado na tela.
    await waitFor(() => expect(consultas).toEqual([PROCESSO, PROCESSO]))
    expect(result.current.processo.isFetching).toBe(true)
    expect(result.current.processo.data?.status).toBe("concluido")

    liberar()
    await waitFor(() => expect(result.current.processo.isFetching).toBe(false))
    expect(result.current.processo.data?.status).toBe("concluido")
  })

  it("a recusa do servidor manda reler o processo e a trilha: outra pessoa já o encerrou", async () => {
    const encerramentoDaOutraPessoa = eventoNaTrilha("PROCUREMENT_PROCESS_CLOSED", "Contratação cancelada.")
    const processos = consultaEmSequencia("", [processoApi, encerradoApi])
    const trilhas = trilhaEmSequencia([aberturaNaTrilha], [encerramentoDaOutraPessoa, aberturaNaTrilha])
    recusaDaGravacao("/closure", "Só é possível encerrar um processo em elaboração.")
    const { wrapper } = ambiente({ staleTime: 30_000 })
    const { result } = renderHook(
      () => ({
        processo: useProcesso(PROCESSO),
        trilha: useTrilhaDoProcesso(PROCESSO),
        encerramento: useEncerrarProcesso(),
      }),
      { wrapper },
    )
    await waitFor(() => expect(result.current.processo.data?.status).toBe("rascunho"))
    await waitFor(() => expect(result.current.trilha.data).toHaveLength(1))

    act(() => result.current.encerramento.mutate({ processoId: PROCESSO }))

    await waitFor(() => expect(result.current.encerramento.isError).toBe(true))
    expect(result.current.encerramento.error?.message).toBe("Só é possível encerrar um processo em elaboração.")
    // O processo encerrado e o encerramento da outra pessoa chegam sem recarregar a página.
    await waitFor(() => expect(result.current.processo.data?.status).toBe("concluido"))
    expect(result.current.processo.data?.encerradoEm).toBe("2026-12-22T10:00:00-03:00")
    await waitFor(() => expect(result.current.trilha.data?.[0]).toMatchObject({ evento: "encerramento" }))
    expect(processos).toEqual([PROCESSO, PROCESSO])
    expect(trilhas).toEqual([PROCESSO, PROCESSO])
  })
})

/** A norma do órgão como o servidor a devolve depois de revogada. */
const NORMA_REVOGADA = {
  id: "norma-1",
  kind: "DECREE",
  kindLabel: "Decreto",
  number: "10.210",
  publishedOn: "2025-03-05",
  title: "Regulamenta a pesquisa de preços",
  notes: null,
  status: "REVOKED",
  revokedAt: "2026-12-22T15:00:00Z",
  revocationNote: null,
  currentFile: {
    version: 1,
    fileName: "decreto.pdf",
    mediaType: "application/pdf",
    byteSize: 1024,
    sha256: "a".repeat(64),
    textAvailable: true,
    textCharacters: 100,
    uploadedAt: "2026-10-13T12:00:00Z",
    current: true,
  },
  createdAt: "2026-10-13T12:00:00Z",
  updatedAt: "2026-12-22T15:00:00Z",
  version: 2,
}

describe("a conferência da pesquisa de preços nos hooks (§172)", () => {
  /** A rota da conferência, uma resposta por consulta. */
  const conferenciaEmSequencia = (...respostas: object[]) =>
    consultaEmSequencia("/price-research/compliance", respostas)
  const COM_ACHADO = conferenciaComAchadosApi([achadoApi()])

  it("consulta a conferência do processo e a entrega com os nomes da tela", async () => {
    const consultas = conferenciaEmSequencia(COM_ACHADO)
    const { wrapper } = ambiente()

    const { result } = renderHook(() => useConferenciaDaPesquisa(PROCESSO), { wrapper })

    await waitFor(() => expect(result.current.data?.podeConcluir).toBe(false))
    expect(result.current.data?.achados[0]?.regra).toBe("BELOW_MINIMUM")
    expect(consultas).toEqual([PROCESSO])
  })

  it("sem processo, ou desligada, não pergunta nada", () => {
    const consultas = conferenciaEmSequencia(COM_ACHADO)
    const { wrapper } = ambiente()

    const semProcesso = renderHook(() => useConferenciaDaPesquisa(""), { wrapper })
    const desligada = renderHook(() => useConferenciaDaPesquisa(PROCESSO, false), { wrapper })

    expect(semProcesso.result.current.fetchStatus).toBe("idle")
    expect(desligada.result.current.fetchStatus).toBe("idle")
    expect(consultas).toEqual([])
  })

  it("registrar um preço: a conferência é lida de novo junto com o preço de referência", async () => {
    rotaDeGravacao("post", "/price-quotes", coletaApi)
    precoDeReferenciaEmSequencia(referenciaApi())
    const consultas = conferenciaEmSequencia(COM_ACHADO, conferenciaApi())
    const { wrapper } = ambiente({ staleTime: 30_000 })
    const { result } = renderHook(
      () => ({ conferencia: useConferenciaDaPesquisa(PROCESSO), gravacao: useRegistrarColeta(PROCESSO) }),
      { wrapper },
    )
    await waitFor(() => expect(result.current.conferencia.data?.podeConcluir).toBe(false))

    act(() => result.current.gravacao.mutate(dadosDaColeta))

    await waitFor(() => expect(result.current.conferencia.data?.podeConcluir).toBe(true))
    expect(consultas).toEqual([PROCESSO, PROCESSO])
  })

  it("declarar a forma de cálculo: a conferência é lida de novo", async () => {
    comEstimativaQueGrava({ priceEstimationMethod: "MEAN" })
    const consultas = conferenciaEmSequencia(COM_ACHADO, conferenciaApi())
    const { wrapper } = ambiente({ staleTime: 30_000 })
    const { result } = renderHook(
      () => ({ conferencia: useConferenciaDaPesquisa(PROCESSO), gravacao: useDeclararEstimativa() }),
      { wrapper },
    )
    await waitFor(() => expect(result.current.conferencia.data?.podeConcluir).toBe(false))

    act(() => result.current.gravacao.mutate({ processoId: PROCESSO, metodo: "media" }))

    await waitFor(() => expect(result.current.conferencia.data?.podeConcluir).toBe(true))
    expect(consultas).toEqual([PROCESSO, PROCESSO])
  })

  it("justificar: a tela passa a mostrar a resposta da gravação, e a trilha é lida de novo", async () => {
    const pedidos = rotaDeGravacao("put", "/price-research/justifications", conferenciaApi())
    const conferencias = conferenciaEmSequencia(COM_ACHADO)
    const trilhas = trilhaEmSequencia([aberturaNaTrilha], [eventoNaTrilha("PRICE_QUOTE_UPDATED", "Justificativa"), aberturaNaTrilha])
    const { wrapper } = ambiente({ staleTime: 30_000 })
    const { result } = renderHook(
      () => ({
        conferencia: useConferenciaDaPesquisa(PROCESSO),
        trilha: useTrilhaDoProcesso(PROCESSO),
        gravacao: useJustificarRegraDaPesquisa(PROCESSO),
      }),
      { wrapper },
    )
    await waitFor(() => expect(result.current.trilha.data).toHaveLength(1))
    await waitFor(() => expect(result.current.conferencia.data?.podeConcluir).toBe(false))

    act(() => result.current.gravacao.mutate({ regra: "BELOW_MINIMUM", itemId: "item-papel-a4", texto: "Motivo." }))

    await waitFor(() => expect(result.current.conferencia.data?.podeConcluir).toBe(true))
    await waitFor(() => expect(result.current.trilha.data).toHaveLength(2))
    expect(pedidos).toEqual([
      {
        caminho: "/price-research/justifications",
        corpo: { rule: "BELOW_MINIMUM", itemId: "item-papel-a4", text: "Motivo." },
      },
    ])
    // A resposta da gravação já é a conferência nova: a rota de leitura não é consultada outra vez.
    expect(conferencias).toEqual([PROCESSO])
    expect(trilhas).toEqual([PROCESSO, PROCESSO])
  })

  it("a leitura que saiu antes da gravação e volta depois não cobre a justificativa recém-gravada", async () => {
    // Regressão da homologação: a tela relê a conferência quando a janela ganha foco. A leitura em voo no
    // clique de salvar voltava depois da gravação, com a conferência de antes, e o texto da seção saía sem a
    // justificativa.
    rotaDeGravacao("put", "/price-research/justifications", conferenciaApi())
    let leituras = 0
    let soltar: () => void = () => {}
    const presa = new Promise<void>((fim) => (soltar = fim))
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/price-research/compliance`, async () => {
        leituras += 1
        if (leituras === 2) await presa
        return HttpResponse.json(COM_ACHADO)
      }),
    )
    const { wrapper } = ambiente({ staleTime: 30_000 })
    const { result } = renderHook(
      () => ({ conferencia: useConferenciaDaPesquisa(PROCESSO), gravacao: useJustificarRegraDaPesquisa(PROCESSO) }),
      { wrapper },
    )
    await waitFor(() => expect(result.current.conferencia.data?.podeConcluir).toBe(false))

    act(() => void result.current.conferencia.refetch())
    await waitFor(() => expect(leituras).toBe(2))
    act(() => result.current.gravacao.mutate({ regra: "BELOW_MINIMUM", itemId: "item-papel-a4", texto: "Motivo." }))
    await waitFor(() => expect(result.current.conferencia.data?.podeConcluir).toBe(true))
    soltar()
    await new Promise((fim) => setTimeout(fim, 50))

    expect(result.current.conferencia.data?.podeConcluir).toBe(true)
    expect(result.current.conferencia.isFetching).toBe(false)
  })

  it("responder o recurso da União: a norma que vale muda na tela, e a trilha é lida de novo", async () => {
    const pedidos = rotaDeGravacao(
      "put",
      "/price-research/union-transfer",
      conferenciaApi({ unionVoluntaryTransfer: true, norm: normaQueValeApi({ reason: "UNION_TRANSFER" }) }),
    )
    conferenciaEmSequencia(conferenciaApi())
    const trilhas = trilhaEmSequencia([aberturaNaTrilha])
    const { wrapper } = ambiente({ staleTime: 30_000 })
    const { result } = renderHook(
      () => ({
        conferencia: useConferenciaDaPesquisa(PROCESSO),
        trilha: useTrilhaDoProcesso(PROCESSO),
        gravacao: useResponderRecursoDaUniao(PROCESSO),
      }),
      { wrapper },
    )
    await waitFor(() => expect(result.current.trilha.data).toHaveLength(1))
    await waitFor(() => expect(result.current.conferencia.data?.recursoDaUniao).toBeNull())

    act(() => result.current.gravacao.mutate(true))

    await waitFor(() => expect(result.current.conferencia.data?.recursoDaUniao).toBe(true))
    expect(result.current.conferencia.data?.norma.motivo).toBe("UNION_TRANSFER")
    expect(pedidos).toEqual([{ caminho: "/price-research/union-transfer", corpo: { unionVoluntaryTransfer: true } }])
    await waitFor(() => expect(trilhas).toEqual([PROCESSO, PROCESSO]))
  })

  it("trocar a norma da entidade: a norma lida muda, e a conferência aberta é lida de novo", async () => {
    const corpos: unknown[] = []
    servidor.use(
      http.put(`${urlDaApi}/price-search/research-norm`, async ({ request }) => {
        corpos.push(await request.json())
        return HttpResponse.json(
          normaDaPesquisaApi({ effective: normaQueValeApi({ label: "Só a Lei nº 14.133/2021", reason: "CONFIGURED" }) }),
        )
      }),
    )
    const consultas = conferenciaEmSequencia(COM_ACHADO, conferenciaApi())
    const { wrapper } = ambiente({ staleTime: 30_000 })
    const { result } = renderHook(
      () => ({
        norma: useNormaDaPesquisa(),
        conferencia: useConferenciaDaPesquisa(PROCESSO),
        gravacao: useTrocarNormaDaPesquisa(),
      }),
      { wrapper },
    )
    await waitFor(() => expect(result.current.norma.data?.vigente.rotulo).toBe("IN SEGES/ME nº 65/2021"))
    await waitFor(() => expect(result.current.conferencia.data?.podeConcluir).toBe(false))

    act(() => result.current.gravacao.mutate({ tipo: "LAW_ONLY" }))

    await waitFor(() => expect(result.current.norma.data?.vigente.rotulo).toBe("Só a Lei nº 14.133/2021"))
    await waitFor(() => expect(result.current.conferencia.data?.podeConcluir).toBe(true))
    expect(corpos).toEqual([{ kind: "LAW_ONLY" }])
    expect(consultas).toEqual([PROCESSO, PROCESSO])
  })

  it("revogar uma norma do órgão manda reler a norma da pesquisa: a escolhida pode ter saído de vigor", async () => {
    let leituras = 0
    servidor.use(
      http.get(`${urlDaApi}/regulations`, () => HttpResponse.json([])),
      http.post(`${urlDaApi}/regulations/:id/revocation`, () => HttpResponse.json(NORMA_REVOGADA)),
      http.get(`${urlDaApi}/price-search/research-norm`, () => {
        leituras += 1
        return HttpResponse.json(
          leituras === 1
            ? normaDaPesquisaApi()
            : normaDaPesquisaApi({ effective: normaQueValeApi({ reason: "REGULATION_NOT_IN_FORCE" }) }),
        )
      }),
    )
    const { wrapper } = ambiente({ staleTime: 30_000 })
    const { result } = renderHook(() => ({ norma: useNormaDaPesquisa(), normas: useNormas() }), { wrapper })
    await waitFor(() => expect(result.current.norma.data?.vigente.motivo).toBe("DEFAULT"))

    act(() => result.current.normas.revogar.mutate({ id: "norma-1", observacao: "" }))

    await waitFor(() => expect(result.current.norma.data?.vigente.motivo).toBe("REGULATION_NOT_IN_FORCE"))
    expect(leituras).toBe(2)
  })
})

/**
 * O índice de atualização dos preços importados (§173; ADR-158 do back-end). A troca refaz o valor de cada
 * preço de base pública, o preço de referência e a conferência: nada disso pode ficar com o número de antes.
 */
describe("o anexo dos comprovantes da Cotação acompanha a pesquisa (§173)", () => {
  it("registrar um preço manda reler a Cotação aberta: o anexo e o aviso de que ela mudou são do servidor", async () => {
    rotaDeGravacao("post", "/price-quotes", coletaApi)
    const leituras: string[] = []
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/documents/:tipo`, ({ params }) => {
        leituras.push(String(params.tipo))
        return HttpResponse.json({ ...documentoApi, changedSinceVersion: leituras.length > 1 })
      }),
    )
    const { wrapper } = ambiente({ staleTime: 30_000 })
    const { result } = renderHook(
      () => ({
        cotacao: useDocumentoEmElaboracao(PROCESSO, "Cotação"),
        etp: useDocumentoEmElaboracao(PROCESSO, "ETP"),
        gravacao: useRegistrarColeta(PROCESSO),
      }),
      { wrapper },
    )
    await waitFor(() => expect(result.current.cotacao.data?.alteradoDesdeAVersao).toBe(false))
    await waitFor(() => expect(result.current.etp.isSuccess).toBe(true))
    const antes = leituras.length

    act(() => result.current.gravacao.mutate(dadosDaColeta))

    await waitFor(() => expect(result.current.cotacao.data?.alteradoDesdeAVersao).toBe(true))
    // Só a Cotação é relida: o ETP não leva o anexo.
    expect(leituras.slice(antes)).toEqual([leituras[0]])
  })
})

describe("useDeclararIndiceDeAtualizacao: a troca do índice do processo", () => {
  const comIndice = (indice: string, total: number) =>
    referenciaApi({
      total,
      updateIndex: indice,
      updateIndexLabel: indice === "IPCA_E" ? "IPCA-E" : indice,
      updateEligible: 2,
      updateUnavailable: 0,
    })

  it("o cálculo da resposta vale na hora, e as coletas, a conferência e a trilha são lidas de novo", async () => {
    const pedidos = rotaDeGravacao("put", "/price-estimation/update-index", comIndice("INPC", 3100))
    const referencias = precoDeReferenciaEmSequencia(comIndice("IPCA_E", 3000))
    const coletas = consultaEmSequencia("/price-quotes", [[]])
    const conferencias = consultaEmSequencia("/price-research/compliance", [conferenciaApi()])
    const trilhas = trilhaEmSequencia([aberturaNaTrilha])
    const { wrapper } = ambiente({ staleTime: 30_000 })
    const { result } = renderHook(
      () => ({
        referencia: usePrecoDeReferencia(PROCESSO),
        coletas: useColetasDoProcesso(PROCESSO),
        conferencia: useConferenciaDaPesquisa(PROCESSO),
        trilha: useTrilhaDoProcesso(PROCESSO),
        gravacao: useDeclararIndiceDeAtualizacao(PROCESSO),
      }),
      { wrapper },
    )
    await waitFor(() => expect(result.current.referencia.data?.atualizacao?.indice).toBe("IPCA_E"))
    await waitFor(() => expect(result.current.coletas.isSuccess).toBe(true))
    await waitFor(() => expect(result.current.conferencia.isSuccess).toBe(true))
    await waitFor(() => expect(result.current.trilha.data).toHaveLength(1))

    act(() => result.current.gravacao.mutate("INPC"))

    await waitFor(() => expect(result.current.referencia.data?.atualizacao?.indice).toBe("INPC"))
    expect(result.current.referencia.data?.total).toBe(3100)
    expect(pedidos).toEqual([{ caminho: "/price-estimation/update-index", corpo: { index: "INPC" } }])
    // O cálculo veio na resposta: o preço de referência não é consultado outra vez.
    expect(referencias).toEqual([PROCESSO])
    await waitFor(() => expect(coletas).toEqual([PROCESSO, PROCESSO]))
    await waitFor(() => expect(conferencias).toEqual([PROCESSO, PROCESSO]))
    await waitFor(() => expect(trilhas).toEqual([PROCESSO, PROCESSO]))
  })

  it("a leitura que saiu antes da gravação não volta por cima do cálculo novo", async () => {
    rotaDeGravacao("put", "/price-estimation/update-index", comIndice("NONE", 2900))
    let leituras = 0
    let soltar: () => void = () => {}
    const presa = new Promise<void>((fim) => (soltar = fim))
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/price-reference`, async () => {
        leituras += 1
        if (leituras === 2) await presa
        return HttpResponse.json(comIndice("IPCA_E", 3000))
      }),
    )
    const { wrapper } = ambiente({ staleTime: 30_000 })
    const { result } = renderHook(
      () => ({ referencia: usePrecoDeReferencia(PROCESSO), gravacao: useDeclararIndiceDeAtualizacao(PROCESSO) }),
      { wrapper },
    )
    await waitFor(() => expect(result.current.referencia.data?.total).toBe(3000))

    act(() => void result.current.referencia.refetch())
    await waitFor(() => expect(leituras).toBe(2))
    act(() => result.current.gravacao.mutate(null))
    await waitFor(() => expect(result.current.referencia.data?.total).toBe(2900))
    soltar()
    await new Promise((fim) => setTimeout(fim, 50))

    expect(result.current.referencia.data?.atualizacao?.indice).toBe("NONE")
    expect(result.current.referencia.isFetching).toBe(false)
  })

  it("a recusa do servidor deixa o cálculo como estava", async () => {
    servidor.use(
      http.put(`${urlDaApi}/procurement-processes/:id/price-estimation/update-index`, () =>
        HttpResponse.json(problema(400, "O processo está encerrado.", "BUSINESS_RULE_VIOLATION"), { status: 400 }),
      ),
    )
    precoDeReferenciaEmSequencia(comIndice("IPCA_E", 3000))
    const { wrapper } = ambiente({ staleTime: 30_000 })
    const { result } = renderHook(
      () => ({ referencia: usePrecoDeReferencia(PROCESSO), gravacao: useDeclararIndiceDeAtualizacao(PROCESSO) }),
      { wrapper },
    )
    await waitFor(() => expect(result.current.referencia.data?.total).toBe(3000))

    act(() => result.current.gravacao.mutate("IPCA"))

    await waitFor(() => expect(result.current.gravacao.isError).toBe(true))
    expect(result.current.gravacao.error?.message).toContain("O processo está encerrado.")
    expect(result.current.referencia.data?.atualizacao?.indice).toBe("IPCA_E")
  })
})

/** O que cada gravação relê (§199): nenhum dado do item, do preço ou do valor fica como era antes dela. */
describe("as releituras da pesquisa depois de cada gravação (§199)", () => {
  const VAZIA = { method: null, items: [], total: 0, complete: false, preliminary: false }

  /** Conta as consultas de cada leitura da pesquisa. */
  function contando() {
    const vezes: Record<string, number> = {}
    const rotas: Array<[string, object]> = [
      ["/price-quotes", []],
      ["/price-reference", VAZIA],
      ["/contract-value", { amount: 0, source: "NONE", declared: 0, declaredDiffers: false, preliminary: false }],
      ["/price-research/compliance", conferenciaApi()],
      ["/price-research/searches", { searches: [] }],
      ["/price-research/supplier-requests", []],
      ["/price-research/supplier-suggestions", { indexEmpty: false, suppliers: [] }],
      ["/pca", { plan: null, exerciseYear: 2026, foreseen: false, citable: false, citation: null, findings: [] }],
    ]
    servidor.use(
      ...rotas.map(([caminho, resposta]) =>
        http.get(`${urlDaApi}/procurement-processes/:id${caminho}`, () => {
          vezes[caminho] = (vezes[caminho] ?? 0) + 1
          return HttpResponse.json(resposta)
        }),
      ),
    )
    return vezes
  }

  function telas<T>(gravacao: () => T) {
    const { wrapper } = ambiente({ staleTime: 30_000 })
    return renderHook(
      () => {
        const leituras = [
          useColetasDoProcesso(PROCESSO),
          usePrecoDeReferencia(PROCESSO),
          useValorDaContratacao(PROCESSO),
          useConferenciaDaPesquisa(PROCESSO),
          useBuscasRealizadas(PROCESSO),
          usePedidosDeCotacao(PROCESSO),
          useFornecedoresSugeridos(PROCESSO, "item-papel-a4", true),
          usePrevisaoNoPca(PROCESSO).verificacao,
        ]
        return { prontas: leituras.every((leitura) => leitura.isSuccess), gravacao: gravacao() }
      },
      { wrapper },
    )
  }

  it("a gravação do DFD relê os preços, a conferência, os pedidos, as buscas, a sugestão e o PCA", async () => {
    const vezes = contando()
    rotaDeGravacao("put", "/dfds/:dfdId/items", { id: DFD })
    const { result } = telas(() => useAtualizarItensDoDfd(PROCESSO))
    await waitFor(() => expect(result.current.prontas).toBe(true))

    act(() => result.current.gravacao.mutate({ dfdId: DFD, itens: [], dataPrevista: null }))

    await waitFor(() => expect(Object.values(vezes)).toEqual([2, 2, 2, 2, 2, 2, 2, 2]))
  })

  it("registrar um preço relê o valor da contratação e quem já deu preço", async () => {
    const vezes = contando()
    rotaDeGravacao("post", "/price-quotes", coletaApi)
    const { result } = telas(() => useRegistrarColeta(PROCESSO))
    await waitFor(() => expect(result.current.prontas).toBe(true))

    act(() => result.current.gravacao.mutate(dadosDaColeta))

    await waitFor(() =>
      expect(vezes).toMatchObject({
        "/price-quotes": 2,
        "/price-reference": 2,
        "/contract-value": 2,
        "/pca": 2,
        "/price-research/compliance": 2,
        "/price-research/supplier-suggestions": 2,
      }),
    )
  })

  it("concluir a Cotação relê o preço de referência e o valor: eles deixam de ser preliminares", async () => {
    const vezes = contando()
    const { result } = telas(() => useGerarDocumento())
    await waitFor(() => expect(result.current.prontas).toBe(true))

    act(() => result.current.gravacao.mutate({ processoId: PROCESSO, tipo: "Cotação" }))

    await waitFor(() => expect(vezes).toMatchObject({ "/price-reference": 2, "/contract-value": 2 }))
  })
})

describe("useBuscasRealizadas", () => {
  it("lê as buscas do processo; sem processo, não pergunta nada", async () => {
    comBuscasRealizadas([buscaRealizadaApi()])
    const { wrapper } = ambiente()

    const vazio = renderHook(() => useBuscasRealizadas(""), { wrapper })
    expect(vazio.result.current.fetchStatus).toBe("idle")

    const { result } = renderHook(() => useBuscasRealizadas(PROCESSO), { wrapper })
    await waitFor(() => expect(result.current.data?.[0]?.procurado).toBe("461819"))
  })
})
