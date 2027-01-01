import { HttpResponse, http } from "msw"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import PaginaDoProcesso from "@/app/(app)/processos/detalhe/page"
import { problema, processoApi, sessaoServidor } from "@/lib/teste/fixtures-api"
import { urlDaApi } from "@/lib/teste/handlers"
import { renderizar, screen, userEvent, waitFor, within } from "@/lib/teste/renderizar"
import { servidor } from "@/lib/teste/servidor-msw"
import { comValorDaContratacao } from "@/lib/teste/valor-da-contratacao"

/**
 * A capa do processo e a reabertura.
 *
 * A Cotação e as manifestações mandam reabrir o processo encerrado, e a capa só dizia "Processo
 * encerrado.": a rota de reabrir não tinha tela. O que estes testes cobram é quando a capa
 * oferece reabrir (encerrado, e sem a decisão da autoridade que arquiva, revoga ou anula) e o que
 * ela mostra depois: o processo aberto de novo, com o cartão de encerrar e a reabertura na trilha.
 */
const push = vi.fn()
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
  useSearchParams: () => new URLSearchParams({ id: processoApi.id }),
}))
const toast = vi.fn()
vi.mock("@/components/shared/providers", async (original) => ({
  ...(await original<typeof import("@/components/shared/providers")>()),
  useToast: () => toast,
}))

beforeEach(() => {
  push.mockClear()
  toast.mockClear()
})

const PROCESSO = processoApi.id
const BASE = `${urlDaApi}/procurement-processes/${PROCESSO}`
const MOTIVO = "Corrigir a pesquisa de preços do Papel A4 antes de retificar o Termo de Referência."

/** O processo encerrado pelo servidor da prefeitura, com os documentos por gerar e a justificativa. */
const encerradoApi = {
  ...processoApi,
  status: "CLOSED" as const,
  closedAt: "2026-12-18T16:20:00-03:00",
  closureNote: "Os documentos serão feitos no sistema da entidade.",
  version: 3,
}

const encerramentoNaTrilha = {
  event: "PROCUREMENT_PROCESS_CLOSED",
  occurredAt: "2026-12-18T16:20:00-03:00",
  actorName: "Maria Costa Andrade",
  reason: "Os documentos serão feitos no sistema da entidade.",
}

/** A reabertura que outra pessoa fez enquanto esta capa seguia aberta com o processo encerrado. */
const reaberturaDaOutraPessoa = {
  event: "PROCUREMENT_PROCESS_REOPENED",
  occurredAt: "2026-12-22T09:10:00-03:00",
  actorName: "João Pereira Lima",
  reason: "Retificar o Termo de Referência.",
}

/**
 * O servidor da API com o processo dado: a capa lê o processo e a trilha, e reabrir muda os dois.
 * O resto que a capa consulta vem vazio, como no processo que só tem os documentos por elaborar.
 *
 * @param recusa a frase com que o servidor recusa reabrir; sem ela, reabre
 * @param jaReaberto a recusa vem porque outra pessoa reabriu o processo: daí em diante o servidor o
 *     devolve aberto, com a reabertura dela na trilha
 * @returns o corpo de cada pedido de reabertura que chegou
 */
function comOProcesso(inicial: Record<string, unknown>, recusa?: string, jaReaberto = false) {
  let processo = inicial
  let trilha: Array<Record<string, unknown>> = inicial.status === "CLOSED" ? [encerramentoNaTrilha] : []
  const reaberturas: unknown[] = []
  servidor.use(
    http.get(BASE, () => HttpResponse.json(processo)),
    http.get(`${BASE}/trail`, () => HttpResponse.json(trilha)),
    http.post(`${BASE}/reopening`, async ({ request }) => {
      const corpo = (await request.json()) as { reason: string }
      reaberturas.push(corpo)
      if (recusa) {
        if (jaReaberto) {
          processo = { ...processoApi, version: 4 }
          trilha = [reaberturaDaOutraPessoa, ...trilha]
        }
        return HttpResponse.json(problema(400, recusa, "BUSINESS_RULE_VIOLATION"), { status: 400 })
      }
      processo = { ...processoApi, version: 4 }
      trilha = [
        {
          event: "PROCUREMENT_PROCESS_REOPENED",
          occurredAt: "2026-12-22T09:15:00-03:00",
          actorName: "Maria Costa Andrade",
          reason: corpo.reason,
        },
        ...trilha,
      ]
      return HttpResponse.json(processo)
    }),
    http.get(`${urlDaApi}/organizations/:id`, () => HttpResponse.json({ ...sessaoServidor.organization, version: 1 })),
    http.get(`${urlDaApi}/organizations/:id/departments`, () => HttpResponse.json([])),
    http.get(`${BASE}/contracting-contexts`, () => HttpResponse.json({ catalogVersion: "2026-11", contexts: [] })),
    http.get(`${BASE}/demand-consolidation`, () => HttpResponse.json({ items: [], incongruences: [] })),
    http.get(`${BASE}/dfds`, () => HttpResponse.json([])),
    http.get(`${BASE}/dispensation-check`, () =>
      HttpResponse.json({
        dispensation: false,
        applicable: false,
        doubledLimit: false,
        estimatedValue: 485000,
        yearTotal: 0,
        yearTotalExceeds: false,
        fiscalYear: 2026,
        exceeds: false,
        pendingGround: false,
        pendingLimit: false,
      }),
    ),
    http.get(`${BASE}/budget-appropriations`, () => HttpResponse.json([])),
    http.get(`${BASE}/external-documents`, () => HttpResponse.json([])),
    http.get(`${BASE}/manifestations`, () => HttpResponse.json([])),
    http.get(`${BASE}/other-pieces`, () => HttpResponse.json([])),
  )
  return reaberturas
}

const botaoDeReabrir = () => screen.queryByRole("button", { name: "Reabrir Processo" })
const botaoDeEncerrar = () => screen.queryByRole("button", { name: "Encerrar Processo" })

describe("a capa do processo: quando oferece reabrir", () => {
  it("encerrado pelo servidor, oferece reabrir e diz o que acontece; encerrar não aparece", async () => {
    comOProcesso(encerradoApi)
    renderizar(<PaginaDoProcesso />)

    expect(await screen.findByRole("button", { name: "Reabrir Processo" })).toBeEnabled()
    expect(
      screen.getByText("O processo volta a ser editado, e a reabertura fica na trilha com o motivo."),
    ).toBeInTheDocument()
    expect(screen.getByText("Processo encerrado.")).toBeInTheDocument()
    expect(botaoDeEncerrar()).not.toBeInTheDocument()
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
  })

  it("encerrado, a capa é só leitura: um aviso no topo leva a reabrir, e nada do que grava é oferecido (decisão 183)", async () => {
    comOProcesso(encerradoApi)
    // A edição da capa que ficou na aba não abre: a API recusaria salvar.
    window.sessionStorage.setItem(
      `geradocs:rascunho:capa:${encerradoApi.id}`,
      JSON.stringify({ base: "{}", valores: {} }),
    )
    renderizar(<PaginaDoProcesso />)

    expect(await screen.findByRole("link", { name: "Reabrir Processo" })).toHaveAttribute("href", "#reabrir-processo")
    expect((await screen.findAllByRole("button", { name: "Ver Seções" })).length).toBeGreaterThan(0)
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument()
    const rotulos = screen.getAllByRole("button").map((botao) => botao.getAttribute("aria-label") ?? botao.textContent)
    expect(rotulos.filter((rotulo) => /Editar|Adicionar|Anexar|Elaborar|Continuar|Revisar|Gerar|Retirar|Remover|Registrar|Declarar|Salvar|Justificar|Retificar|Encerrar/.test(rotulo ?? ""))).toEqual([])
  })

  it("encerrado, o documento com arquivo retificado fora leva a ele; o que não tem, não (decisão 183)", async () => {
    comOProcesso(encerradoApi)
    const gerado = (documentType: string) => ({
      processId: PROCESSO, processNumber: processoApi.processNumber, processObject: processoApi.objectDescription,
      documentType, documentVersion: 1, generatedAt: "2026-12-10T10:00:00Z", files: [],
    })
    servidor.use(
      http.get(`${urlDaApi}/generated-documents`, () => HttpResponse.json(["ETP", "TR"].map(gerado))),
      http.get(`${BASE}/documents/:tipo/external-rectifications`, ({ params }) =>
        HttpResponse.json(
          params.tipo === "ETP"
            ? [{ documentType: "ETP", revision: 1, fileName: "ETP r1.pdf", mediaType: "application/pdf", byteSize: 1,
                sha256: "0".repeat(64), textAvailable: true, basedOnVersion: 1, attachedBy: "Ana",
                attachedAt: "2026-12-17T10:00:00Z", appliedVersion: null, appliedBy: null, appliedAt: null }]
            : [],
        ),
      ),
    )
    renderizar(<PaginaDoProcesso />)
    await userEvent.click(await screen.findByRole("button", { name: "Retificado Fora" }))
    expect(push).toHaveBeenCalledExactlyOnceWith(`/processos/retificado-fora?id=${PROCESSO}&tipo=etp`)
  })

  it("no documento pronto, as ações menos usadas e o fundamento ficam em Mais Opções (§222)", async () => {
    comOProcesso({ ...processoApi, documentTypes: ["ETP", "TR"] })
    servidor.use(
      http.get(`${urlDaApi}/generated-documents`, () =>
        HttpResponse.json([{ processId: PROCESSO, processNumber: "P", processObject: "Objeto", documentType: "ETP",
          documentVersion: 1, generatedAt: "2026-12-10T10:00:00Z", files: [] }]),
      ),
    )
    renderizar(<PaginaDoProcesso />)
    const mais = await screen.findByRole("button", { name: /^Mais Opções ?: Estudo Técnico Preliminar/ })
    expect(screen.getByRole("button", { name: "Visualizar Documento" })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Retificar" })).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Retificado Fora" })).not.toBeInTheDocument()
    expect(screen.queryByText(/^Art. 18, § 1º/)).not.toBeInTheDocument()

    await userEvent.click(mais)
    expect(screen.getByRole("button", { name: "Retificado Fora" })).toBeInTheDocument()
    expect(screen.getByText(/^Art. 18, § 1º/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Revisar Seções" }))
    expect(push).toHaveBeenCalledWith(`/processos/documento?id=${PROCESSO}&tipo=etp`)

    await userEvent.click(screen.getByRole("button", { name: /^Menos Opções ?: Estudo Técnico Preliminar/ }))
    expect(screen.queryByRole("button", { name: "Retificado Fora" })).not.toBeInTheDocument()
  })

  it("aberto, oferece encerrar, e reabrir não aparece", async () => {
    comOProcesso(processoApi)
    renderizar(<PaginaDoProcesso />)

    expect(await screen.findByRole("button", { name: "Encerrar Processo" })).toBeInTheDocument()
    expect(botaoDeReabrir()).not.toBeInTheDocument()
    expect(screen.queryByText("Processo encerrado.")).not.toBeInTheDocument()
  })

  it.each([
    ["ARCHIVED", "Processo arquivado por decisão da autoridade."],
    ["REVOKED", "Processo revogado por decisão da autoridade."],
    ["ANNULLED", "Processo anulado por decisão da autoridade."],
  ])(
    "encerrado pela decisão da autoridade (%s), não oferece reabrir: o caminho é o processo novo",
    async (desfecho, aviso) => {
      comOProcesso({
        ...encerradoApi,
        closureNote: null,
        authorityDecision: { outcome: desfecho, recordedAt: "2026-12-18T16:20:00-03:00" },
      })
      renderizar(<PaginaDoProcesso />)

      expect(await screen.findByText(aviso)).toBeInTheDocument()
      expect(screen.getByRole("link", { name: "Abrir Processo Novo" })).toBeInTheDocument()
      expect(botaoDeReabrir()).not.toBeInTheDocument()
      expect(botaoDeEncerrar()).not.toBeInTheDocument()
    },
  )

  it("o saneamento não encerra: o processo encerrado depois dele reabre", async () => {
    comOProcesso({
      ...encerradoApi,
      authorityDecision: { outcome: "SANITATION", recordedAt: "2026-12-10T10:00:00-03:00" },
    })
    renderizar(<PaginaDoProcesso />)

    expect(await screen.findByRole("button", { name: "Reabrir Processo" })).toBeInTheDocument()
    expect(screen.getByText("Processo encerrado.")).toBeInTheDocument()
    expect(screen.queryByRole("link", { name: "Abrir Processo Novo" })).not.toBeInTheDocument()
  })
})

describe("a capa do processo: reabrir", () => {
  async function pedirOMotivo() {
    renderizar(<PaginaDoProcesso />)
    await userEvent.click(await screen.findByRole("button", { name: "Reabrir Processo" }))
    return within(screen.getByRole("dialog", { name: "Reabrir Processo" }))
  }

  it("sem motivo, o botão fica travado, a tela diz o que falta e nada é enviado", async () => {
    const reaberturas = comOProcesso(encerradoApi)
    const janela = await pedirOMotivo()

    const confirmar = janela.getByRole("button", { name: "Confirmar Reabertura" })
    expect(confirmar).toBeDisabled()
    expect(confirmar).toHaveAccessibleDescription("Informe o motivo da reabertura, com até 500 caracteres.")
    expect(reaberturas).toEqual([])
  })

  it("com motivo, manda a reabertura sem os espaços das pontas, avisa e volta a mostrar o processo aberto", async () => {
    const reaberturas = comOProcesso(encerradoApi)
    const janela = await pedirOMotivo()

    await userEvent.type(janela.getByRole("textbox", { name: "Motivo da Reabertura" }), `  ${MOTIVO}  `)
    await userEvent.click(janela.getByRole("button", { name: "Confirmar Reabertura" }))

    await waitFor(() => expect(toast).toHaveBeenCalledWith("Processo reaberto."))
    expect(reaberturas).toEqual([{ reason: MOTIVO }])
    // O processo aberto de novo: o cartão de encerrar volta, e o de reabrir e o aviso saem.
    expect(await screen.findByRole("button", { name: "Encerrar Processo" })).toBeEnabled()
    expect(botaoDeReabrir()).not.toBeInTheDocument()
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    expect(screen.queryByText("Processo encerrado.")).not.toBeInTheDocument()
    // A reabertura está na trilha, com o motivo: a capa a leu de novo.
    expect(await screen.findByText("Reabertura")).toBeInTheDocument()
    expect(screen.getByText(MOTIVO)).toBeInTheDocument()
  })

  it("a recusa do servidor aparece, o motivo digitado fica e o processo segue encerrado", async () => {
    const recusa = "Só é possível reabrir um processo encerrado."
    const reaberturas = comOProcesso(encerradoApi, recusa)
    const janela = await pedirOMotivo()

    await userEvent.type(janela.getByRole("textbox", { name: "Motivo da Reabertura" }), MOTIVO)
    await userEvent.click(janela.getByRole("button", { name: "Confirmar Reabertura" }))

    expect(await janela.findByText(recusa)).toBeInTheDocument()
    expect(reaberturas).toEqual([{ reason: MOTIVO }])
    expect(janela.getByRole("textbox", { name: "Motivo da Reabertura" })).toHaveValue(MOTIVO)
    expect(toast).not.toHaveBeenCalledWith("Processo reaberto.")
    expect(screen.getByText("Processo encerrado.")).toBeInTheDocument()
    expect(botaoDeEncerrar()).not.toBeInTheDocument()
  })

  it("recusada porque outra pessoa já reabriu, a capa passa a mostrar o processo aberto", async () => {
    // Duas pessoas com a mesma capa aberta: a primeira reabre, e a segunda recebe a recusa.
    const recusa = "Só é possível reabrir um processo encerrado."
    const reaberturas = comOProcesso(encerradoApi, recusa, true)
    const janela = await pedirOMotivo()

    await userEvent.type(janela.getByRole("textbox", { name: "Motivo da Reabertura" }), MOTIVO)
    await userEvent.click(janela.getByRole("button", { name: "Confirmar Reabertura" }))

    // A capa relê o processo: sem isto ela seguia com "Processo encerrado." contra a frase do servidor.
    expect(await screen.findByRole("button", { name: "Encerrar Processo" })).toBeEnabled()
    expect(reaberturas).toEqual([{ reason: MOTIVO }])
    expect(botaoDeReabrir()).not.toBeInTheDocument()
    expect(screen.queryByText("Processo encerrado.")).not.toBeInTheDocument()
    expect(toast).not.toHaveBeenCalledWith("Processo reaberto.")
    // A trilha diz quem reabriu, e com que motivo.
    expect(await screen.findByText("Reabertura")).toBeInTheDocument()
    expect(screen.getByText("Retificar o Termo de Referência.")).toBeInTheDocument()
  })

  it("Cancelar não grava: o processo segue encerrado, com o cartão de reabrir", async () => {
    const reaberturas = comOProcesso(encerradoApi)
    const janela = await pedirOMotivo()

    await userEvent.type(janela.getByRole("textbox", { name: "Motivo da Reabertura" }), MOTIVO)
    await userEvent.click(janela.getByRole("button", { name: "Cancelar" }))

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    expect(reaberturas).toEqual([])
    expect(toast).not.toHaveBeenCalled()
    expect(botaoDeReabrir()).toBeInTheDocument()
    expect(screen.getByText("Processo encerrado.")).toBeInTheDocument()
  })
})

describe("a capa do processo: a âncora do cartão de reabrir", () => {
  /** O jsdom não rola: a função é simulada, e o teste confere em que elemento ela foi chamada e como. */
  const rolar = vi.fn()
  const rolagemOriginal = Element.prototype.scrollIntoView
  const preferenciaOriginal = window.matchMedia

  beforeEach(() => {
    rolar.mockClear()
    Element.prototype.scrollIntoView = rolar
  })

  afterEach(() => {
    Element.prototype.scrollIntoView = rolagemOriginal
    window.matchMedia = preferenciaOriginal
    window.history.replaceState(null, "", window.location.pathname)
  })

  it("com a âncora na URL, rola até o cartão de reabrir depois de o processo carregar", async () => {
    // É o endereço do link "Abrir o Processo" do aviso da Cotação: o cartão fica perto do fim da capa.
    window.history.replaceState(null, "", `?id=${PROCESSO}#reabrir-processo`)
    comOProcesso(encerradoApi)
    renderizar(<PaginaDoProcesso />)

    const botao = await screen.findByRole("button", { name: "Reabrir Processo" })
    await waitFor(() => expect(rolar).toHaveBeenCalledTimes(1))
    const cartao = document.getElementById("reabrir-processo")
    expect(cartao).toContainElement(botao)
    expect(rolar.mock.contexts[0]).toBe(cartao)
    expect(rolar).toHaveBeenCalledWith({ behavior: "smooth", block: "center" })
  })

  it("com movimento reduzido no sistema, vai ao cartão sem animar", async () => {
    window.matchMedia = vi.fn((consulta: string) => ({
      matches: consulta === "(prefers-reduced-motion: reduce)",
    })) as unknown as typeof window.matchMedia
    window.history.replaceState(null, "", `?id=${PROCESSO}#reabrir-processo`)
    comOProcesso(encerradoApi)
    renderizar(<PaginaDoProcesso />)

    await waitFor(() => expect(rolar).toHaveBeenCalledWith({ behavior: "auto", block: "center" }))
  })

  /*
    O cartão aparece antes do que fica acima dele: os valores, a demanda, as manifestações e as outras
    peças têm consulta própria, e empurram o cartão para baixo quando chegam. O jsdom não tem layout
    nem `ResizeObserver`: o observador é simulado, e o teste diz onde o cartão está.
  */
  describe("quando o resto da capa chega depois do cartão", () => {
    class Observador {
      static criados: Observador[] = []
      observados: Element[] = []
      desligado = false
      constructor(private readonly aoMudar: () => void) {
        Observador.criados.push(this)
      }
      observe(elemento: Element) {
        this.observados.push(elemento)
      }
      unobserve() {}
      disconnect() {
        this.desligado = true
      }
      /** O navegador avisa que a capa mudou de altura. Desligado, o observador não avisa mais. */
      mudar() {
        if (!this.desligado) this.aoMudar()
      }
    }

    beforeEach(() => {
      Observador.criados = []
      vi.stubGlobal("ResizeObserver", Observador)
    })

    afterEach(() => {
      vi.unstubAllGlobals()
    })

    /** A capa aberta pela âncora, já rolada uma vez até o cartão. */
    async function abrirPelaAncora() {
      window.history.replaceState(null, "", `?id=${PROCESSO}#reabrir-processo`)
      comOProcesso(encerradoApi)
      const { unmount } = renderizar(<PaginaDoProcesso />)
      await screen.findByRole("button", { name: "Reabrir Processo" })
      await waitFor(() => expect(rolar).toHaveBeenCalledTimes(1))
      const cartao = document.getElementById("reabrir-processo")
      const observador = Observador.criados[0]
      if (!cartao || !observador) throw new Error("Sem o cartão de reabrir ou sem o observador da capa")
      /** O que chegou acima do cartão o deixa a esta distância do topo da capa. */
      const empurrarPara = (topo: number) => {
        cartao.getBoundingClientRect = () => ({ top: topo }) as DOMRect
      }
      return { cartao, observador, empurrarPara, unmount }
    }

    it("rola de novo até o cartão cada vez que ele muda de lugar na capa", async () => {
      const { cartao, observador, empurrarPara } = await abrirPelaAncora()
      // A capa inteira é observada: tudo o que chega acima do cartão muda a altura dela.
      expect(Observador.criados).toHaveLength(1)
      expect(observador.observados).toEqual([cartao.parentElement])

      // A capa cresceu abaixo do cartão (a trilha): ele não saiu do lugar, e nada rola.
      observador.mudar()
      expect(rolar).toHaveBeenCalledTimes(1)

      empurrarPara(640)
      observador.mudar()
      expect(rolar).toHaveBeenCalledTimes(2)
      empurrarPara(1180)
      observador.mudar()
      expect(rolar).toHaveBeenCalledTimes(3)
      expect(rolar.mock.contexts).toEqual([cartao, cartao, cartao])
      expect(rolar).toHaveBeenLastCalledWith({ behavior: "smooth", block: "center" })

      // No mesmo lugar, não rola outra vez.
      observador.mudar()
      expect(rolar).toHaveBeenCalledTimes(3)
    })

    it.each(["wheel", "touchstart", "pointerdown", "keydown"])(
      "depois de a pessoa agir na página (%s), a capa não rola mais sozinha",
      async (gesto) => {
        const { observador, empurrarPara } = await abrirPelaAncora()

        window.dispatchEvent(new Event(gesto))

        expect(observador.desligado).toBe(true)
        empurrarPara(640)
        observador.mudar()
        expect(rolar).toHaveBeenCalledTimes(1)
      },
    )

    it("acompanha o cartão por 4 segundos, e não para sempre", async () => {
      const temporizador = vi.spyOn(window, "setTimeout")
      const { observador, empurrarPara } = await abrirPelaAncora()
      const prazo = temporizador.mock.calls.find(([, espera]) => espera === 4_000)?.[0]
      if (typeof prazo !== "function") throw new Error("A capa não marcou o prazo de acompanhar o cartão")
      expect(observador.desligado).toBe(false)

      prazo()

      expect(observador.desligado).toBe(true)
      empurrarPara(640)
      observador.mudar()
      expect(rolar).toHaveBeenCalledTimes(1)
    })

    it("com movimento reduzido no sistema, volta ao cartão sem animar", async () => {
      window.matchMedia = vi.fn((consulta: string) => ({
        matches: consulta === "(prefers-reduced-motion: reduce)",
      })) as unknown as typeof window.matchMedia
      const { observador, empurrarPara } = await abrirPelaAncora()

      empurrarPara(640)
      observador.mudar()

      expect(rolar).toHaveBeenCalledTimes(2)
      expect(rolar).toHaveBeenLastCalledWith({ behavior: "auto", block: "center" })
    })

    it("ao sair da capa, para de observar", async () => {
      const { observador, unmount } = await abrirPelaAncora()

      unmount()

      expect(observador.desligado).toBe(true)
    })

    it("sem a âncora, não observa a capa", async () => {
      comOProcesso(encerradoApi)
      renderizar(<PaginaDoProcesso />)

      expect(await screen.findByRole("button", { name: "Reabrir Processo" })).toBeInTheDocument()
      expect(Observador.criados).toEqual([])
      expect(rolar).not.toHaveBeenCalled()
    })
  })

  it("sem a âncora, a capa abre no topo, como antes", async () => {
    comOProcesso(encerradoApi)
    renderizar(<PaginaDoProcesso />)

    expect(await screen.findByRole("button", { name: "Reabrir Processo" })).toBeInTheDocument()
    expect(rolar).not.toHaveBeenCalled()
  })

  it("com a âncora e o processo em andamento, não há cartão de reabrir e nada rola", async () => {
    window.history.replaceState(null, "", `?id=${PROCESSO}#reabrir-processo`)
    comOProcesso(processoApi)
    renderizar(<PaginaDoProcesso />)

    expect(await screen.findByRole("button", { name: "Encerrar Processo" })).toBeInTheDocument()
    expect(rolar).not.toHaveBeenCalled()
  })
})

describe("a capa do processo: o valor estimado (§177)", () => {
  const campo = () => screen.getByText("Valor Estimado").parentElement!

  it("com a pesquisa completa, mostra o valor dela e diz de onde veio", async () => {
    comOProcesso(processoApi)
    comValorDaContratacao(300000, "PRICE_RESEARCH")
    renderizar(<PaginaDoProcesso />)

    expect(await screen.findByText("Da pesquisa de preços")).toBeInTheDocument()
    expect(campo()).toHaveTextContent("R$ 300.000,00")
    expect(screen.queryByText(/Valor preliminar/)).not.toBeInTheDocument()
  })

  it("com a Cotação por concluir, diz que o valor da pesquisa é preliminar (§199)", async () => {
    comOProcesso(processoApi)
    comValorDaContratacao(300000, "PRICE_RESEARCH", { preliminary: true })
    renderizar(<PaginaDoProcesso />)

    expect(await screen.findByText("Valor preliminar: falta concluir a Cotação com estes preços.")).toBeInTheDocument()
    expect(campo()).toHaveTextContent("Valor preliminar: falta concluir a Cotação com estes preços.")
  })

  it("sem pesquisa completa, segue o declarado, sem outra frase", async () => {
    comOProcesso(processoApi)
    comValorDaContratacao(processoApi.estimatedValue, "DECLARED")
    renderizar(<PaginaDoProcesso />)

    await screen.findByText("Valor Estimado")
    expect(campo()).toHaveTextContent("R$ 485.000,00")
    expect(screen.queryByText("Da pesquisa de preços")).not.toBeInTheDocument()
  })
})

describe("o documento obrigatório que falta no processo", () => {
  const dispensaSemTR = {
    ...processoApi,
    modality: "DIRECT_AWARD_ARTICLE_75" as const,
    dispensationForm: "DIRECT" as const,
    documents: ["ETP"],
  }
  const cartao = () => screen.findByRole("group", { name: "Termo de Referência, falta adicionar" })

  it("aparece como cartão, e Adicionar o põe no processo", async () => {
    comOProcesso(dispensaSemTR)
    const gravados: Array<{ documents?: string[] }> = []
    servidor.use(
      http.patch(BASE, async ({ request }) => {
        gravados.push((await request.json()) as { documents?: string[] })
        return HttpResponse.json({ ...dispensaSemTR, documents: ["ETP", "TR"] })
      }),
    )
    renderizar(<PaginaDoProcesso />)

    await userEvent.click(within(await cartao()).getByRole("button", { name: "Adicionar" }))
    await waitFor(() => expect(gravados).toHaveLength(1))
    expect(gravados[0]?.documents).toEqual(expect.arrayContaining(["ETP", "TR"]))
  })

  it("não se repete entre os documentos que se pode acrescentar", async () => {
    comOProcesso(dispensaSemTR)
    renderizar(<PaginaDoProcesso />)
    await cartao()
    expect(screen.queryByRole("button", { name: "Termo de Referência" })).not.toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Mapa de Riscos" })).toBeInTheDocument()
  })

  it("quando o servidor recusa, o motivo aparece e o cartão continua", async () => {
    comOProcesso(dispensaSemTR)
    servidor.use(http.patch(BASE, () => HttpResponse.json(problema(409, "O processo mudou. Recarregue a página."), { status: 409 })))
    renderizar(<PaginaDoProcesso />)
    await userEvent.click(within(await cartao()).getByRole("button", { name: "Adicionar" }))
    await waitFor(() => expect(toast).toHaveBeenCalledWith("O processo mudou. Recarregue a página."))
    expect(await cartao()).toBeInTheDocument()
  })

  it("no processo encerrado aparece sem o botão", async () => {
    comOProcesso({ ...encerradoApi, ...dispensaSemTR, status: "CLOSED" as const })
    renderizar(<PaginaDoProcesso />)
    expect(within(await cartao()).queryByRole("button")).not.toBeInTheDocument()
  })

  it("com os obrigatórios no processo, não há cartão de falta", async () => {
    comOProcesso({ ...dispensaSemTR, documents: ["ETP", "TR"] })
    renderizar(<PaginaDoProcesso />)
    expect(await screen.findByRole("heading", { name: "Documentos do Processo" })).toBeInTheDocument()
    expect(screen.queryByRole("group", { name: /falta adicionar/ })).not.toBeInTheDocument()
  })
})

describe("a capa enxuta (§215)", () => {
  const comItem = () =>
    servidor.use(
      http.get(`${BASE}/dfds`, () =>
        HttpResponse.json([
          {
            id: "d-1",
            fileName: "DFD 003/2026",
            departmentId: "02753761-6201-45f7-a9d9-2a1abf6d4f3c",
            departmentName: "Secretaria de Educação",
            submittedAt: "2026-03-10T12:00:00Z",
            items: [{ description: "Papel A4", unit: "RESMA", quantity: 100, specification: null, unitPrice: 25 }],
            file: null,
          },
        ]),
      ),
    )
  const bloco = (nome: string) => screen.getByRole("button", { name: nome })

  it("os documentos vêm antes dos dados, que nascem recolhidos com o resumo na linha", async () => {
    // 100 resmas a R$ 25,00: o declarado bate com a demanda, e nada pede atenção.
    comOProcesso({ ...processoApi, documents: ["ETP"], estimatedValue: 2500 })
    comItem()
    renderizar(<PaginaDoProcesso />)

    expect(await screen.findByText("1 DFD, 1 item, sem dotação")).toBeInTheDocument()
    expect(bloco("Dados da Contratação")).toHaveAttribute("aria-expanded", "false")
    expect(bloco("Demanda Consolidada")).toHaveAttribute("aria-expanded", "false")
    const titulos = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)
    expect(titulos.indexOf("Documentos do Processo")).toBeLessThan(titulos.indexOf("Dados da Contratação"))
    expect(titulos.indexOf("Dados da Contratação")).toBeLessThan(titulos.indexOf("Demanda Consolidada"))
  })

  it("Editar Dados abre o bloco já em edição", async () => {
    comOProcesso({ ...processoApi, documents: ["ETP"] })
    renderizar(<PaginaDoProcesso />)
    await userEvent.click(await screen.findByRole("button", { name: "Editar Dados" }))
    expect(bloco("Dados da Contratação")).toHaveAttribute("aria-expanded", "true")
    expect(screen.getByRole("textbox", { name: "Descrição do Processo" })).toBeVisible()
  })

  it("sem item na demanda, o próximo passo leva a ela, e o bloco abre", async () => {
    Element.prototype.scrollIntoView = vi.fn()
    comOProcesso({ ...processoApi, documents: ["COTACAO", "ETP"] })
    renderizar(<PaginaDoProcesso />)
    await userEvent.click(await screen.findByRole("button", { name: "Ir para a Demanda" }))
    await waitFor(() => expect(bloco("Demanda Consolidada")).toHaveAttribute("aria-expanded", "true"))
    window.location.hash = ""
  })

  it("com a consulta da demanda em erro, não afirma o próximo passo", async () => {
    comOProcesso({ ...processoApi, documents: ["COTACAO", "ETP"] })
    servidor.use(http.get(`${BASE}/dfds`, () => HttpResponse.json(problema(500, "Falhou."), { status: 500 })))
    renderizar(<PaginaDoProcesso />)
    expect(await screen.findByText("Não foi possível carregar tudo. Abra para ver.")).toBeInTheDocument()
    expect(screen.queryByText("Próximo passo:")).not.toBeInTheDocument()
  })

  it("encerrado, não há próximo passo", async () => {
    comOProcesso(encerradoApi)
    renderizar(<PaginaDoProcesso />)
    expect(await screen.findByText("Processo encerrado.")).toBeInTheDocument()
    expect(screen.queryByText("Próximo passo:")).not.toBeInTheDocument()
  })
})
