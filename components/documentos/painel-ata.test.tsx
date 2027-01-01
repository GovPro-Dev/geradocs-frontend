import { HttpResponse, http } from "msw"
import { beforeEach, describe, expect, it } from "vitest"

import { LeiturasDaAtaGuardadas } from "@/components/documentos/leitura-da-ata-na-alternativa"
import { PainelATA } from "@/components/documentos/paineis"
import { Providers } from "@/components/shared/providers"
import { documentoApi } from "@/lib/teste/fixtures-api"
import { urlDaApi } from "@/lib/teste/handlers"
import { renderizar, screen, userEvent, waitFor } from "@/lib/teste/renderizar"
import { servidor } from "@/lib/teste/servidor-msw"

const PROCESSO = documentoApi.processId

const RAIZ = `${urlDaApi}/procurement-processes/${PROCESSO}`

const ADESAO = { id: "alt-1", name: "Adesão à Ata", description: "Aderir", selected: false, items: [] }
const COMPRA = { ...ADESAO, id: "alt-2", name: "Compra" }

let guardadas: object[] = []
let alternativas: object[] = []
let gravada: unknown = null
let recusa: string | null = null
let recusaCriar: string | null = null
let criadas: object[] = []

beforeEach(() => {
  guardadas = []
  alternativas = [COMPRA, ADESAO]
  gravada = null
  recusa = null
  recusaCriar = null
  criadas = []
})

/** A resposta do servidor, com o que a IA leu na ATA; cada teste muda só o que importa para ele. */
function leitura(parte: Record<string, unknown> = {}) {
  return {
    managingBody: "Prefeitura Municipal de Cidade Exemplo",
    validityText: "30/11/2027",
    validityStatus: "VALID",
    validityDate: "2027-11-30",
    ataObject: "registro de preços para aquisição de material de expediente",
    compatibility: "PARTIAL",
    compatibilityReason: "Parte do objeto coincide com o do processo.",
    findings: [
      { kind: "ITEMS", text: "A ATA registra pasta suspensa marmorizada.", quote: "Item 3 - Pasta suspensa marmorizada" },
    ],
    textTruncated: false,
    items: [],
    ...parte,
  }
}

function comServidor(resposta: () => Response | Promise<Response>, ia = true) {
  const pedidos: { arquivo: string | null; tipo: string | null }[] = []
  servidor.use(
    http.get(`${RAIZ}/ata-readings`, () => HttpResponse.json(guardadas)),
    http.get(`${RAIZ}/market-alternatives`, () => HttpResponse.json(alternativas)),
    http.post(`${RAIZ}/market-alternatives`, async ({ request }) => {
      if (recusaCriar) return HttpResponse.json({ title: "Falha", detail: recusaCriar }, { status: 400 })
      const nova = { id: `nova-${criadas.length + 1}`, items: [], ...((await request.json()) as object) }
      criadas.push(nova)
      alternativas = [...alternativas, nova]
      return HttpResponse.json(nova, { status: 201 })
    }),
    http.put(`${RAIZ}/market-alternatives/:a/ata-reading`, async ({ request, params }) => {
      gravada = await request.json()
      if (recusa) return HttpResponse.json({ title: "Falha", detail: recusa }, { status: 400 })
      guardadas = [{ alternativeId: params.a, ...(gravada as object) }]
      return HttpResponse.json(guardadas)
    }),
    http.delete(`${RAIZ}/market-alternatives/:a/ata-reading`, () => {
      if (recusa) return HttpResponse.json({ title: "Falha", detail: recusa }, { status: 400 })
      guardadas = []
      return new HttpResponse(null, { status: 204 })
    }),
    http.get(`${urlDaApi}/ai/status`, () => HttpResponse.json({ available: ia })),
    http.post(`${urlDaApi}/procurement-processes/:id/ata-review`, async ({ request }) => {
      const arquivo = (await request.formData()).get("file") as File | null
      pedidos.push({ arquivo: arquivo?.name ?? null, tipo: request.headers.get("content-type") })
      return resposta()
    }),
  )
  return pedidos
}

async function anexarAta(nome = "ata.pdf") {
  renderizar(<Providers><PainelATA processoId={PROCESSO} onFechar={() => {}} /><LeiturasDaAtaGuardadas processoId={PROCESSO} /></Providers>)
  const arquivo = new File(["%PDF-1.4"], nome, { type: "application/pdf" })
  await userEvent.upload(document.querySelector("input[type=file]") as HTMLInputElement, arquivo)
}

/**
 * Adesão a ATA: a IA lê a ATA anexada (ADR 119), e a tela mostra o que ela leu com o trecho que sustenta cada ponto.
 *
 * Antes a tela esperava 2,2 s e mostrava um parecer fixo ("ATA Válida", com órgão e vigência inventados). A leitura
 * agora vem do servidor, é apoio à conferência e nunca diz que a ATA é válida.
 */
describe("painel de adesão a ATA", () => {
  it("sem arquivo anexado não há botão de revisão", async () => {
    comServidor(() => HttpResponse.json(leitura()))
    renderizar(<Providers><PainelATA processoId={PROCESSO} onFechar={() => {}} /><LeiturasDaAtaGuardadas processoId={PROCESSO} /></Providers>)

    expect(screen.queryByRole("button", { name: /Revisar a ATA com IA/ })).not.toBeInTheDocument()
  })

  it("manda o arquivo ao servidor e mostra a leitura: compatibilidade, vigência pela data, órgão, objeto e trechos", async () => {
    const pedidos = comServidor(() => HttpResponse.json(leitura()))
    await anexarAta()

    await userEvent.click(await screen.findByRole("button", { name: "Revisar a ATA com IA" }))

    expect(await screen.findByText("Objeto Parcialmente Compatível")).toBeInTheDocument()
    expect(screen.getByText("Parte do objeto coincide com o do processo.")).toBeInTheDocument()
    expect(screen.getByText(/A vigência declarada vai até 30\/11\/2027: ainda não terminou\./)).toBeInTheDocument()
    expect(screen.getByText(/Como a ATA escreve: 30\/11\/2027/)).toBeInTheDocument()
    expect(screen.getByText("Prefeitura Municipal de Cidade Exemplo")).toBeInTheDocument()
    expect(screen.getAllByText("registro de preços para aquisição de material de expediente")).not.toHaveLength(0)
    expect(screen.getByText("Itens")).toBeInTheDocument()
    expect(screen.getByText("Item 3 - Pasta suspensa marmorizada")).toBeInTheDocument()
    // É apoio, e não parecer: a tela nunca diz que a ATA é válida.
    expect(screen.getByText(/Não é parecer jurídico/)).toBeInTheDocument()
    expect(screen.queryByText(/ATA Válida/)).not.toBeInTheDocument()
    expect(pedidos).toHaveLength(1)
    expect(pedidos[0]?.arquivo).toBe("ata.pdf")
    expect(pedidos[0]?.tipo).toContain("multipart/form-data")
    expect(screen.getByRole("button", { name: "Revisar de Novo com IA" })).toBeInTheDocument()
  })

  it("ATA vencida pela data aparece como vencida, e vigência sem data legível manda conferir o documento", async () => {
    comServidor(() =>
      HttpResponse.json(leitura({ validityStatus: "EXPIRED", validityDate: "2025-02-28", validityText: "até 28/02/2025" })),
    )
    await anexarAta()
    await userEvent.click(await screen.findByRole("button", { name: "Revisar a ATA com IA" }))
    expect(await screen.findByText(/A vigência declarada terminou em 28\/02\/2025: a ATA está vencida\./)).toBeInTheDocument()

    comServidor(() =>
      HttpResponse.json(leitura({ validityStatus: "UNKNOWN", validityDate: undefined, validityText: undefined })),
    )
    await userEvent.click(screen.getByRole("button", { name: "Revisar de Novo com IA" }))
    expect(await screen.findByText(/Não há data de vigência legível/)).toBeInTheDocument()
    expect(screen.queryByText(/Como a ATA escreve/)).not.toBeInTheDocument()
  })

  it.each([
    ["COMPATIBLE", "Objeto Compatível"],
    ["INCOMPATIBLE", "Objeto Incompatível"],
    ["UNDETERMINED", "Compatibilidade Indeterminada"],
  ])("a conclusão %s aparece como %s", async (conclusao, rotulo) => {
    comServidor(() => HttpResponse.json(leitura({ compatibility: conclusao })))
    await anexarAta()
    await userEvent.click(await screen.findByRole("button", { name: "Revisar a ATA com IA" }))

    expect(await screen.findByText(rotulo)).toBeInTheDocument()
  })

  it("mostra todos os assuntos dos achados, sem órgão nem objeto quando a IA não os apontou, e avisa se a ATA foi cortada", async () => {
    comServidor(() =>
      HttpResponse.json(
        leitura({
          managingBody: undefined,
          ataObject: undefined,
          textTruncated: true,
          findings: [
            { kind: "VALIDITY", text: "a", quote: "trecho de vigência" },
            { kind: "OBJECT", text: "b", quote: "trecho de objeto" },
            { kind: "PRICES", text: "c", quote: "trecho de preços" },
            { kind: "OTHER", text: "d", quote: "trecho de outro" },
          ],
        }),
      ),
    )
    await anexarAta()
    await userEvent.click(await screen.findByRole("button", { name: "Revisar a ATA com IA" }))

    expect(await screen.findByText("Vigência")).toBeInTheDocument()
    expect(screen.getByText("Objeto")).toBeInTheDocument()
    expect(screen.getByText("Preços")).toBeInTheDocument()
    expect(screen.getByText("Outro Ponto")).toBeInTheDocument()
    expect(screen.queryByText(/Órgão gerenciador:/)).not.toBeInTheDocument()
    expect(screen.queryByText(/Objeto da ATA:/)).not.toBeInTheDocument()
    expect(screen.getByText(/leu só as partes principais/)).toBeInTheDocument()
  })

  it("ATA sem achados mostra só a conclusão e a vigência", async () => {
    comServidor(() => HttpResponse.json(leitura({ findings: [] })))
    await anexarAta()
    await userEvent.click(await screen.findByRole("button", { name: "Revisar a ATA com IA" }))

    expect(await screen.findByText("Objeto Parcialmente Compatível")).toBeInTheDocument()
    expect(screen.queryByRole("list")).not.toBeInTheDocument()
  })

  it("remover o arquivo descarta a leitura, que valia para ele", async () => {
    comServidor(() => HttpResponse.json(leitura()))
    await anexarAta()
    await userEvent.click(await screen.findByRole("button", { name: "Revisar a ATA com IA" }))
    expect(await screen.findByText("Objeto Parcialmente Compatível")).toBeInTheDocument()

    await userEvent.click(screen.getByRole("button", { name: "Remover arquivo" }))

    expect(screen.queryByText("Objeto Parcialmente Compatível")).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: /Revisar/ })).not.toBeInTheDocument()
  })

  it("quando o servidor recusa a ATA, a mensagem dele aparece e nenhuma leitura é mostrada", async () => {
    comServidor(() =>
      HttpResponse.json(
        { title: "Regra de negócio inválida", detail: "A ATA não tem texto que a plataforma consiga ler.", code: "BUSINESS_RULE_VIOLATION" },
        { status: 400 },
      ),
    )
    await anexarAta()
    await userEvent.click(await screen.findByRole("button", { name: "Revisar a ATA com IA" }))

    expect(await screen.findByText(/A ATA não tem texto que a plataforma consiga ler\./)).toBeInTheDocument()
    expect(screen.queryByText(/Objeto Compatível|Parcialmente|Incompatível|Indeterminada/)).not.toBeInTheDocument()
  })

  it("com o limite do plano esgotado, a linha de erro não repete o aviso, que abre sozinho (§109)", async () => {
    comServidor(() =>
      HttpResponse.json(
        { title: "Limite", detail: "O orçamento de IA da organização já foi consumido neste período.", code: "AI_BUDGET_EXHAUSTED" },
        { status: 402 },
      ),
    )
    await anexarAta()
    await userEvent.click(await screen.findByRole("button", { name: "Revisar a ATA com IA" }))

    await waitFor(() => expect(screen.getByRole("button", { name: "Revisar a ATA com IA" })).toBeEnabled())
    expect(screen.queryByText(/orçamento de IA da organização já foi consumido/)).not.toBeInTheDocument()
  })

  it("sem IA disponível o botão fica desligado e diz por quê", async () => {
    comServidor(() => HttpResponse.json(leitura()), false)
    await anexarAta()

    const botao = await screen.findByRole("button", { name: "Revisar a ATA com IA" })
    await waitFor(() => expect(botao).toBeDisabled())
    expect(botao).toHaveAccessibleDescription("Nenhum modelo de IA configurado nesta instalação.")
  })

  const ITENS = [
    { description: "Papel A4", status: "COVERED", quote: "Item 1 papel A4", registeredQuantity: 500, unit: "Resma", unitPrice: 25.5 },
    { description: "Caneta", status: "SHORT", registeredQuantity: 10 },
    { description: "Grampo", status: "QUANTITY_TO_CHECK" },
    { description: "Clipe", status: "NOT_FOUND" },
    { description: "Pasta", status: "NOT_READ" },
  ]
  const REGISTRO = {
    alternativeId: "alt-1",
    label: "12/2026",
    buyerName: "Município Gerenciador",
    validUntil: "2027-11-30",
    notices: ["A vigência do PNCP difere da do arquivo."],
  }

  async function lerAta(parte: Record<string, unknown>) {
    comServidor(() => HttpResponse.json(leitura(parte)))
    await anexarAta()
    await userEvent.click(await screen.findByRole("button", { name: "Revisar a ATA com IA" }))
  }

  it("mostra cada item diante da ATA, e guarda na alternativa só o que a pessoa conferiu", async () => {
    await lerAta({ items: ITENS, registry: REGISTRO })

    expect(await screen.findByText("Na ATA")).toBeInTheDocument()
    expect(screen.getByText("Quantidade Menor que a do Processo")).toBeInTheDocument()
    expect(screen.getByText("Confira a Quantidade")).toBeInTheDocument()
    expect(screen.getByText("Não Localizado na ATA")).toBeInTheDocument()
    expect(screen.getByText("Não Comparado")).toBeInTheDocument()
    expect(screen.getByText(/No PNCP: ATA 12\/2026, Município Gerenciador, vigente até 30\/11\/2027/)).toBeInTheDocument()
    expect(screen.getByText("A vigência do PNCP difere da do arquivo.")).toBeInTheDocument()

    // A alternativa que saiu desta ATA já vem escolhida.
    expect(await screen.findByRole("button", { name: /Alternativa de Mercado/ })).toHaveTextContent("Adesão à Ata")
    // A pessoa viu no arquivo que o grampo não está lá, e que o clipe está.
    await userEvent.click(screen.getByRole("checkbox", { name: /Grampo/ }))
    await userEvent.click(screen.getByRole("checkbox", { name: /Clipe/ }))
    await userEvent.click(screen.getByRole("button", { name: "Guardar na Alternativa" }))

    const secao = await screen.findByRole("region", { name: "Leituras de ATA guardadas" })
    expect(gravada).toEqual({
      label: "12/2026",
      managingBody: "Prefeitura Municipal de Cidade Exemplo",
      validUntil: "2027-11-30",
      ataObject: "registro de preços para aquisição de material de expediente",
      items: [
        { description: "Papel A4", covered: true, registeredQuantity: 500, unit: "Resma", unitPrice: 25.5 },
        { description: "Caneta", covered: true, registeredQuantity: 10 },
        { description: "Grampo", covered: false },
        { description: "Clipe", covered: true },
        // A pasta não foi comparada nem marcada: não é dita como ausente.
      ],
    })
    expect(secao).toHaveTextContent("Adesão à Ata")
    expect(secao).toHaveTextContent(/ATA 12\/2026, Prefeitura Municipal de Cidade Exemplo, vigente até 30\/11\/2027/)
    expect(screen.getByText("Esta leitura substitui a que está guardada na alternativa.")).toBeInTheDocument()

    await userEvent.click(screen.getByRole("button", { name: "Tirar Leitura" }))
    await waitFor(() => expect(screen.queryByRole("region", { name: "Leituras de ATA guardadas" })).not.toBeInTheDocument())
  })

  it("sem a ATA no PNCP a pessoa escolhe a alternativa e completa o que a IA não leu", async () => {
    await lerAta({ managingBody: undefined, ataObject: undefined, validityDate: undefined, validityStatus: "UNKNOWN" })
    await userEvent.click(await screen.findByRole("button", { name: /Alternativa de Mercado/ }))
    await userEvent.click(screen.getByRole("option", { name: "Adesão à Ata" }))
    const guardar = screen.getByRole("button", { name: "Guardar na Alternativa" })
    expect(guardar).toBeDisabled()
    expect(guardar).toHaveAccessibleDescription("Informe o órgão gerenciador.")
    await userEvent.type(screen.getByRole("textbox", { name: /Órgão Gerenciador/ }), "Município Vizinho")
    await userEvent.type(screen.getByRole("textbox", { name: /Objeto da ATA/ }), "Papel")
    recusa = "O processo está encerrado."
    await userEvent.click(guardar)
    expect(await screen.findByText("O processo está encerrado.")).toBeInTheDocument()

    recusa = null
    await userEvent.type(screen.getByRole("textbox", { name: /Número da ATA/ }), "7/2026")
    await userEvent.click(guardar)
    expect(await screen.findByText(/ATA 7\/2026, Município Vizinho, sem vigência informada/)).toBeInTheDocument()
    expect(gravada).toEqual({ label: "7/2026", managingBody: "Município Vizinho", ataObject: "Papel", items: [] })

    recusa = "Não foi possível tirar agora."
    await userEvent.click(screen.getByRole("button", { name: "Tirar Leitura" }))
    expect(await screen.findByText("Não foi possível tirar agora.")).toBeInTheDocument()
  })

  it("sem alternativa registrada, guardar cria a da adesão, sem escolhê-la (decisão 217)", async () => {
    alternativas = []
    await lerAta({})
    await userEvent.type(await screen.findByRole("textbox", { name: /Número da ATA/ }), "12/2026")
    const botao = screen.getByRole("button", { name: "Guardar e Criar Alternativa" })
    await waitFor(() => expect(botao).toBeEnabled())
    await userEvent.click(botao)

    await waitFor(() => expect(gravada).toMatchObject({ label: "12/2026" }))
    expect(criadas).toEqual([
      expect.objectContaining({
        name: "Adesão à Ata de Registro de Preços 12/2026: Prefeitura Municipal de Cidade Exemplo",
        selected: false,
      }),
    ])
    expect(guardadas).toEqual([expect.objectContaining({ alternativeId: "nova-1" })])
    // Guardar outra vez corrige a mesma alternativa.
    await userEvent.click(await screen.findByRole("button", { name: "Guardar na Alternativa" }))
    await waitFor(() => expect(screen.getByRole("button", { name: "Guardar na Alternativa" })).toBeEnabled())
    expect(criadas).toHaveLength(1)
  })

  it("se guardar falhar depois de criar, a nova tentativa não cria outra; e a recusa de criar é dita", async () => {
    alternativas = []
    recusaCriar = "O processo está encerrado."
    await lerAta({})
    const criar = await screen.findByRole("button", { name: "Guardar e Criar Alternativa" })
    await waitFor(() => expect(criar).toBeEnabled())
    await userEvent.click(criar)
    expect(await screen.findByText("O processo está encerrado.")).toBeInTheDocument()
    expect(gravada).toBeNull()

    recusaCriar = null
    recusa = "Não foi possível guardar agora."
    await userEvent.click(criar)
    expect(await screen.findByText("Não foi possível guardar agora.")).toBeInTheDocument()
    recusa = null
    await userEvent.click(await screen.findByRole("button", { name: "Guardar na Alternativa" }))
    await waitFor(() => expect(guardadas).toHaveLength(1))
    expect(criadas).toHaveLength(1)
  })

  it("a ata já guardada volta para a alternativa dela", async () => {
    guardadas = [
      { alternativeId: "alt-1", label: "12/2026", managingBody: "Prefeitura Municipal de Cidade Exemplo", items: [] },
    ]
    await lerAta({})
    await userEvent.type(await screen.findByRole("textbox", { name: /Número da ATA/ }), "12/2026")
    expect(screen.getByRole("button", { name: /Alternativa de Mercado/ })).toHaveTextContent("Adesão à Ata")
    expect(screen.getByText("Esta leitura substitui a que está guardada na alternativa.")).toBeInTheDocument()
  })

  it("as leituras guardadas aparecem sem anexar nada, e a falha ao carregá-las é dita", async () => {
    guardadas = [
      {
        alternativeId: "alt-9",
        managingBody: "Município Gerenciador",
        items: [
          { description: "Papel A4", covered: true, registeredQuantity: 500, unit: "Resma", unitPrice: 25.5 },
          { description: "Clipe", covered: false },
        ],
      },
    ]
    comServidor(() => HttpResponse.json(leitura()))
    renderizar(<Providers><PainelATA processoId={PROCESSO} onFechar={() => {}} /><LeiturasDaAtaGuardadas processoId={PROCESSO} /></Providers>)
    const secao = await screen.findByRole("region", { name: "Leituras de ATA guardadas" })
    expect(secao).toHaveTextContent("Alternativa de mercado")
    expect(secao).toHaveTextContent(/Papel A4: 500 Resma · R\$\s25,50 por unidade/)
    expect(secao).not.toHaveTextContent("Clipe")
  })

  it("a falha ao carregar as leituras guardadas é dita", async () => {
    comServidor(() => HttpResponse.json(leitura()))
    servidor.use(http.get(`${RAIZ}/ata-readings`, () => HttpResponse.json({}, { status: 500 })))
    renderizar(<Providers><PainelATA processoId={PROCESSO} onFechar={() => {}} /><LeiturasDaAtaGuardadas processoId={PROCESSO} /></Providers>)
    expect(await screen.findByText(/Não foi possível carregar as leituras de ATA guardadas/, {}, { timeout: 4000 })).toBeInTheDocument()
  })
})
