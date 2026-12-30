import { HttpResponse, http } from "msw"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { SugestaoDeArquivamento } from "@/components/manifestacoes/sugestao-de-arquivamento"
import { caminhosVaziosApi, urlDaApi } from "@/lib/teste/handlers"
import { renderizar, screen, userEvent, waitFor, within } from "@/lib/teste/renderizar"
import { servidor } from "@/lib/teste/servidor-msw"

/**
 * O despacho de sugestão de arquivamento (ADR-123 do back-end): aparece com
 * Recomeçar escolhido, propõe o texto com os vícios, trava a confirmação
 * enquanto houver trecho entre colchetes por preencher e guarda as versões.
 */
const avisos = vi.hoisted(() => vi.fn())
vi.mock("@/components/shared/providers", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/shared/providers")>()),
  useToast: () => avisos,
}))
const salvar = vi.hoisted(() => vi.fn())
vi.mock("@/lib/navegador/salvar-arquivo", () => ({ salvarArquivo: salvar }))

beforeEach(() => {
  avisos.mockClear()
  salvar.mockClear()
})

const PROCESSO = "3f2b1a00-1111-4222-8333-444455556666"
const ROTA = `${urlDaApi}/procurement-processes/${PROCESSO}`
const MOTIVOS = "[Diga por que a retificação não basta.]"
const ORIENTACOES = "[Liste as orientações para o processo novo.]"
const PROPOSTO = `DO: Secretaria de Educação\n\n3. Por que a retificação não basta\n${MOTIVOS}\n\n6. Orientações\n${ORIENTACOES}`

function escolha(path: "RECTIFY" | "RESPOND" | "RESTART") {
  return {
    path,
    label: { RECTIFY: "Retificar", RESPOND: "Responder", RESTART: "Recomeçar" }[path],
    assessmentId: null,
    note: null,
    followedSuggestion: null,
    chosenBy: "Coordenadora de Compras",
    chosenAt: "2026-12-17T10:00:00Z",
  }
}

function comCaminho(path: "RECTIFY" | "RESPOND" | "RESTART" | null, abertos = 2) {
  servidor.use(
    http.get(`${ROTA}/path-assessment`, () =>
      HttpResponse.json({ ...caminhosVaziosApi, openFindings: abertos, choice: path ? escolha(path) : null }),
    ),
  )
}

function sugestao(versao: number, vicios = 2) {
  return {
    id: `00000000-0000-4000-8000-00000000000${versao}`,
    version: versao,
    body: `Texto da versão ${versao}.`,
    openFindings: vicios,
    createdBy: "Maria Costa",
    createdAt: "2026-12-17T13:45:00Z",
    files: [
      {
        format: "DOCX",
        fileName: `P-SUGESTAO-ARQUIVAMENTO-v${versao}.docx`,
        byteSize: 4096,
        sha256: "b".repeat(64),
        verificationCode: `COD-${versao}`,
      },
      {
        format: "PDF",
        fileName: `P-SUGESTAO-ARQUIVAMENTO-v${versao}.pdf`,
        byteSize: 2048,
        sha256: "a".repeat(64),
        verificationCode: `COD-${versao}`,
      },
    ],
  }
}

function comVersoes(...versoes: ReturnType<typeof sugestao>[]) {
  servidor.use(http.get(`${ROTA}/archive-suggestions`, () => HttpResponse.json(versoes)))
}

function comProposta(texto = PROPOSTO, versao = 0, vicios = 2) {
  servidor.use(
    http.get(`${ROTA}/archive-suggestion/proposal`, () =>
      HttpResponse.json({ text: texto, openFindings: vicios, version: versao }),
    ),
  )
}

function montar(somenteLeitura = false) {
  return renderizar(<SugestaoDeArquivamento processoId={PROCESSO} somenteLeitura={somenteLeitura} />)
}

const titulo = () => screen.findByRole("heading", { name: "Despacho de Sugestão de Arquivamento" })

describe("quando aparece", () => {
  it("sem caminho escolhido, ou com outro, e sem versão, nada aparece", async () => {
    comCaminho(null)
    const { container, unmount } = montar()
    await waitFor(() => expect(container).toBeEmptyDOMElement())
    unmount()

    // Espera as duas leituras chegarem: assim o vazio não é só a espera.
    comCaminho("RECTIFY")
    const lidas: string[] = []
    servidor.events.on("response:mocked", ({ request }) => void lidas.push(new URL(request.url).pathname))
    const outro = montar()
    await waitFor(() =>
      expect(lidas.some((rota) => rota.endsWith("/path-assessment")) && lidas.some((rota) => rota.endsWith("/archive-suggestions"))).toBe(true),
    )
    await waitFor(() => expect(outro.container).toBeEmptyDOMElement())
    servidor.events.removeAllListeners()
  })

  it("com Recomeçar, mostra a seção e o botão; sem versão, diz que nenhuma foi confirmada", async () => {
    comCaminho("RESTART")
    montar()
    expect(await titulo()).toBeInTheDocument()
    expect(await screen.findByText("Nenhuma versão confirmada.")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Redigir Despacho" })).toBeInTheDocument()
  })

  it("com Recomeçar e sem vício aberto, explica e não deixa redigir", async () => {
    comCaminho("RESTART", 0)
    montar()
    expect(
      await screen.findByText("Não há apontamento aberto de manifestação: sem vício, não há o que sugerir à autoridade."),
    ).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: /Redigir/ })).not.toBeInTheDocument()
    expect(screen.queryByText("Nenhuma versão confirmada.")).not.toBeInTheDocument()
  })

  it("trocado o caminho depois, as versões continuam, sem redigir outra", async () => {
    comCaminho("RESPOND")
    comVersoes(sugestao(1))
    montar()
    expect(await screen.findByText("Versão 1")).toBeInTheDocument()
    expect(screen.getByText(/O caminho vigente não é Recomeçar/)).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: /Redigir/ })).not.toBeInTheDocument()
  })

  it("processo encerrado só mostra as versões", async () => {
    comCaminho("RESTART", 0)
    comVersoes(sugestao(2), sugestao(1, 1))
    montar(true)
    const lista = await screen.findByRole("list", { name: "Versões do despacho de sugestão" })
    expect(within(lista).getAllByRole("listitem")).toHaveLength(2)
    expect(screen.queryByRole("button", { name: /Redigir/ })).not.toBeInTheDocument()
    expect(screen.queryByText(/sem vício/)).not.toBeInTheDocument()
  })

  it("a lista com erro deixa tentar de novo", async () => {
    let falhar = true
    comCaminho("RESTART")
    servidor.use(
      http.get(`${ROTA}/archive-suggestions`, () =>
        falhar ? HttpResponse.json({ detail: "Falhou a lista." }, { status: 500 }) : HttpResponse.json([]),
      ),
    )
    montar()
    expect(await screen.findByText("Falhou a lista.")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: /Redigir/ })).not.toBeInTheDocument()
    falhar = false
    await userEvent.click(screen.getByRole("button", { name: /Tentar/ }))
    expect(await screen.findByText("Nenhuma versão confirmada.")).toBeInTheDocument()
  })
})

describe("a redação", () => {
  it("trava com o marcador por preencher; preenchido, confirma com a versão lida e avisa", async () => {
    comCaminho("RESTART")
    comProposta()
    const enviados: unknown[] = []
    servidor.use(
      http.post(`${ROTA}/archive-suggestions`, async ({ request }) => {
        enviados.push(await request.json())
        comVersoes(sugestao(1))
        return HttpResponse.json(sugestao(1), { status: 201 })
      }),
    )
    montar()
    await userEvent.click(await screen.findByRole("button", { name: "Redigir Despacho" }))
    const caixa = await screen.findByLabelText("Texto do despacho")
    expect(caixa).toHaveValue(PROPOSTO)
    expect(screen.getByText(/Proposto com o quadro do caminho e 2 vícios/)).toBeInTheDocument()
    const confirmar = screen.getByRole("button", { name: "Confirmar e Gerar" })
    expect(confirmar).toBeDisabled()
    expect(confirmar).toHaveAccessibleDescription(
      `Preencha o trecho ${MOTIVOS} antes de confirmar: o despacho vai à autoridade.`,
    )

    const semMotivo = PROPOSTO.replace(MOTIVOS, "A estimativa mexe na base das propostas.")
    await userEvent.clear(caixa)
    await userEvent.type(caixa, semMotivo.replace(/\[/g, "[["))
    expect(confirmar).toHaveAccessibleDescription(
      `Preencha o trecho ${ORIENTACOES} antes de confirmar: o despacho vai à autoridade.`,
    )

    const pronto = semMotivo.replace(ORIENTACOES, "- Refazer a pesquisa de preços. [ver anexo]")
    await userEvent.clear(caixa)
    await userEvent.type(caixa, pronto.replace(/\[/g, "[["))
    expect(confirmar).toBeEnabled()
    await userEvent.click(confirmar)

    await waitFor(() => expect(avisos).toHaveBeenCalledWith("Despacho de sugestão versão 1 gerado."))
    expect(enviados).toEqual([{ text: pronto, expectedVersion: 0, confidentialAcknowledged: false }])
    expect(await screen.findByText("Versão 1")).toBeInTheDocument()
    expect(screen.queryByLabelText("Texto do despacho")).not.toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Redigir Nova Versão" })).toBeInTheDocument()
  })

  it("texto vazio também trava; voltar ao proposto e cancelar", async () => {
    comCaminho("RESTART", 1)
    comProposta("Texto pronto.", 0, 1)
    montar()
    await userEvent.click(await screen.findByRole("button", { name: "Redigir Despacho" }))
    const caixa = await screen.findByLabelText("Texto do despacho")
    expect(screen.getByText(/Proposto com o quadro do caminho e 1 vício,/)).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Confirmar e Gerar" })).toBeEnabled()
    await userEvent.clear(caixa)
    expect(screen.getByRole("button", { name: "Confirmar e Gerar" })).toHaveAccessibleDescription(
      "Escreva o texto do despacho antes de confirmar.",
    )
    await userEvent.click(screen.getByRole("button", { name: "Voltar ao texto proposto" }))
    expect(caixa).toHaveValue("Texto pronto.")
    expect(screen.queryByRole("button", { name: "Voltar ao texto proposto" })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Cancelar" }))
    expect(screen.queryByLabelText("Texto do despacho")).not.toBeInTheDocument()
  })

  it("a recusa do servidor avisa, relê a proposta e mantém o que foi digitado", async () => {
    comCaminho("RESTART")
    let leituras = 0
    servidor.use(
      http.get(`${ROTA}/archive-suggestion/proposal`, () => {
        leituras += 1
        return HttpResponse.json({ text: "Texto.", openFindings: 2, version: leituras === 1 ? 0 : 1 })
      }),
      http.post(`${ROTA}/archive-suggestions`, () =>
        HttpResponse.json({ detail: "Outra pessoa gerou uma versão do despacho. Leia de novo." }, { status: 412 }),
      ),
    )
    montar()
    await userEvent.click(await screen.findByRole("button", { name: "Redigir Despacho" }))
    const caixa = await screen.findByLabelText("Texto do despacho")
    await userEvent.type(caixa, " Meu acréscimo.")
    await userEvent.click(screen.getByRole("button", { name: "Confirmar e Gerar" }))
    await waitFor(() =>
      expect(avisos).toHaveBeenCalledWith("Outra pessoa gerou uma versão do despacho. Leia de novo."),
    )
    await waitFor(() => expect(leituras).toBe(2))
    expect(screen.getByLabelText("Texto do despacho")).toHaveValue("Texto. Meu acréscimo.")
  })

  it("com o orçamento sigiloso, o texto com valor pede a ciência antes de gerar", async () => {
    comCaminho("RESTART")
    const recusa =
      "O orçamento é sigiloso e o despacho é público, mas o texto cita valor em dinheiro. Tire o valor ou confirme mesmo assim, se ele não revelar o orçamento."
    const cientes: unknown[] = []
    servidor.use(
      http.get(`${ROTA}/archive-suggestion/proposal`, () =>
        HttpResponse.json({
          text: "Texto de R$ 5,00.",
          openFindings: 2,
          version: 0,
          warning: "Um valor do texto foi coberto pelo sigilo.",
        }),
      ),
      http.post(`${ROTA}/archive-suggestions`, async ({ request }) => {
        const ciente = ((await request.json()) as { confidentialAcknowledged: boolean }).confidentialAcknowledged
        cientes.push(ciente)
        return ciente
          ? HttpResponse.json(sugestao(1), { status: 201 })
          : HttpResponse.json({ detail: recusa }, { status: 400 })
      }),
    )
    montar()
    await userEvent.click(await screen.findByRole("button", { name: "Redigir Despacho" }))
    expect(await screen.findByText("Um valor do texto foi coberto pelo sigilo.")).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Confirmar e Gerar" }))
    expect(await screen.findByText(recusa)).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Confirmar Mesmo Assim" }))
    await waitFor(() => expect(avisos).toHaveBeenCalledWith("Despacho de sugestão versão 1 gerado."))
    expect(cientes).toEqual([false, true])
  })

  it("a proposta com erro deixa tentar de novo", async () => {
    comCaminho("RESTART")
    let falhar = true
    servidor.use(
      http.get(`${ROTA}/archive-suggestion/proposal`, () =>
        falhar
          ? HttpResponse.json(
              { detail: "Escolha o caminho Recomeçar em Avaliar caminho antes do despacho de sugestão de arquivamento." },
              { status: 400 },
            )
          : HttpResponse.json({ text: "Texto.", openFindings: 2, version: 0 }),
      ),
    )
    montar()
    await userEvent.click(await screen.findByRole("button", { name: "Redigir Despacho" }))
    expect(await screen.findByText(/Escolha o caminho Recomeçar/)).toBeInTheDocument()
    falhar = false
    await userEvent.click(screen.getByRole("button", { name: /Tentar/ }))
    expect(await screen.findByLabelText("Texto do despacho")).toHaveValue("Texto.")
  })
})

describe("as versões", () => {
  it("mostram quem, quando e os vícios; o texto abre e fecha", async () => {
    comCaminho("RESTART")
    comVersoes(sugestao(2), sugestao(1, 1))
    montar()
    const itens = within(await screen.findByRole("list", { name: "Versões do despacho de sugestão" })).getAllByRole(
      "listitem",
    )
    expect(itens).toHaveLength(2)
    const [segunda, primeira] = itens as [HTMLElement, HTMLElement]
    expect(segunda).toHaveTextContent("Versão 2")
    expect(segunda).toHaveTextContent("Mais recente")
    expect(segunda).toHaveTextContent("2 vícios")
    expect(within(segunda).getByText("Gerada por Maria Costa em 17/12/2026 às 10:45")).toBeInTheDocument()
    expect(primeira).toHaveTextContent("1 vício")
    expect(primeira).not.toHaveTextContent("Mais recente")
    // O PDF primeiro, como circula nos autos.
    const botoes = within(segunda).getAllByRole("button", { name: /Baixar/ })
    expect(botoes.map((b) => b.textContent)).toEqual(["PDF", "DOCX"])

    await userEvent.click(within(segunda).getByRole("button", { name: "Ver texto" }))
    expect(within(segunda).getByText("Texto da versão 2.")).toBeInTheDocument()
    await userEvent.click(within(segunda).getByRole("button", { name: "Ocultar texto" }))
    expect(within(segunda).queryByText("Texto da versão 2.")).not.toBeInTheDocument()
  })

  it("o código de verificação que a API manda não aparece, nem com o texto aberto (ADR-146 do back-end)", async () => {
    comCaminho("RESTART")
    comVersoes(sugestao(2), sugestao(1, 1))
    montar()
    const lista = await screen.findByRole("list", { name: "Versões do despacho de sugestão" })
    for (const versao of within(lista).getAllByRole("listitem")) {
      await userEvent.click(within(versao).getByRole("button", { name: "Ver texto" }))
    }
    expect(lista).not.toHaveTextContent(/COD-[12]/)
    expect(lista).not.toHaveTextContent(/código/i)
    expect(document.body).not.toHaveTextContent(/COD-[12]/)
  })

  it("baixar pede o formato da versão e salva com o nome do servidor; sem nome, usa o da lista; a falha avisa", async () => {
    let comNome = true
    comCaminho("RESTART")
    comVersoes(sugestao(2))
    servidor.use(
      http.get(`${ROTA}/archive-suggestions/2/file`, ({ request }) => {
        const formato = new URL(request.url).searchParams.get("format")
        if (formato === "DOCX") return HttpResponse.json({ detail: "Arquivo não encontrado." }, { status: 404 })
        return new HttpResponse(new Uint8Array([37, 80]), {
          headers: comNome ? { "Content-Disposition": "attachment; filename*=UTF-8''servidor.pdf" } : {},
        })
      }),
    )
    montar()
    await userEvent.click(await screen.findByRole("button", { name: "Baixar o PDF da sugestão versão 2" }))
    await waitFor(() => expect(salvar).toHaveBeenCalledWith(expect.any(Blob), "servidor.pdf"))

    comNome = false
    await userEvent.click(screen.getByRole("button", { name: "Baixar o PDF da sugestão versão 2" }))
    await waitFor(() => expect(salvar).toHaveBeenLastCalledWith(expect.any(Blob), "P-SUGESTAO-ARQUIVAMENTO-v2.pdf"))

    await userEvent.click(screen.getByRole("button", { name: "Baixar o DOCX da sugestão versão 2" }))
    await waitFor(() => expect(avisos).toHaveBeenCalledWith("Arquivo não encontrado."))
    expect(screen.getByRole("button", { name: "Baixar o DOCX da sugestão versão 2" })).toBeEnabled()
  })
})

describe("a redação pela IA (ADR-124 do back-end)", () => {
  const POR_QUE = "A estimativa voltou ao mesmo ponto, conforme o art. 23 da Lei 14.133/2021."
  const REDIGIDO = `DO: Secretaria de Educação\n\n3. Por que a retificação não basta\n${POR_QUE}\n\n6. Orientações\n${ORIENTACOES}`

  function comIa() {
    servidor.use(http.get(`${urlDaApi}/ai/status`, () => HttpResponse.json({ available: true })))
  }

  function redacao(extra: Record<string, unknown> = {}) {
    return {
      text: REDIGIDO,
      openFindings: 3,
      version: 1,
      sections: [
        {
          item: 3,
          lines: [],
          drafted: true,
          reason: null,
          citations: [
            { text: "art. 23", origin: "o vício A1 (Parecer nº 2/2026, item 1)" },
            { text: "14.133/2021", origin: "o vício A1 (Parecer nº 2/2026, item 1)" },
          ],
        },
        {
          item: 6,
          lines: [],
          drafted: false,
          reason: 'A IA citou "art. 999", que não está nas fontes enviadas, mesmo na segunda tentativa: ficou o texto proposto.',
          citations: [],
        },
      ],
      sentFindings: 2,
      calls: 2,
      ...extra,
    }
  }

  async function abrirRedacao() {
    comCaminho("RESTART", 3)
    montar()
    await userEvent.click(await screen.findByRole("button", { name: "Redigir Despacho" }))
    return screen.findByLabelText("Texto do despacho")
  }

  it("sem modelo de IA, o botão fica desligado e diz por quê", async () => {
    comProposta()
    await abrirRedacao()
    const botao = screen.getByRole("button", { name: "Redigir com IA" })
    await waitFor(() =>
      expect(botao).toHaveAccessibleDescription(
        "Nenhum modelo de IA configurado nesta instalação. O texto proposto continua disponível.",
      ),
    )
    expect(botao).toBeDisabled()
  })

  it("sem teto para a entidade, o botão fica desligado e manda falar com o administrador", async () => {
    comIa()
    comProposta()
    servidor.use(
      http.get(`${urlDaApi}/organizations/:id/ai-budget`, () =>
        HttpResponse.json({ spentAmount: 0, defined: false, available: false }),
      ),
    )
    await abrirRedacao()
    const botao = screen.getByRole("button", { name: "Redigir com IA" })
    await waitFor(() =>
      expect(botao).toHaveAccessibleDescription(
        "A IA não está liberada para esta entidade. Fale com o administrador da plataforma.",
      ),
    )
    expect(botao).toBeDisabled()
  })

  it("enquanto verifica a IA, diz que está verificando", async () => {
    comProposta()
    servidor.use(http.get(`${urlDaApi}/ai/status`, () => new Promise(() => {})))
    await abrirRedacao()
    const botao = screen.getByRole("button", { name: "Redigir com IA" })
    expect(botao).toHaveAccessibleDescription("Verificando a IA...")
    expect(botao).toBeDisabled()
  })

  it("com a ciência, os itens da IA vão para a caixa, com as origens e o motivo do item proposto; confirma o redigido", async () => {
    comIa()
    comProposta(PROPOSTO, 1, 3)
    const pedidos: unknown[] = []
    let confirmado: unknown
    servidor.use(
      http.post(`${ROTA}/archive-suggestion/draft`, async ({ request }) => {
        pedidos.push(await request.json())
        return HttpResponse.json(redacao())
      }),
      http.post(`${ROTA}/archive-suggestions`, async ({ request }) => {
        confirmado = await request.json()
        return HttpResponse.json(sugestao(2), { status: 201 })
      }),
    )
    const texto = await abrirRedacao()
    const botao = screen.getByRole("button", { name: "Redigir com IA" })
    await waitFor(() => expect(botao).toBeEnabled())
    expect(botao).toHaveAccessibleDescription(
      "A IA redige os itens 3 e 6 citando só o que está nos vícios, na sua nota e nas normas do acervo.",
    )
    await userEvent.click(botao)

    expect(screen.getByText(/Vão à IA 3 vícios, o quadro do caminho/)).toBeInTheDocument()
    const enviar = screen.getByRole("button", { name: "Enviar à IA" })
    expect(enviar).toBeDisabled()
    await userEvent.click(screen.getByRole("checkbox", { name: /Estou ciente/ }))
    await userEvent.click(enviar)

    await waitFor(() => expect(texto).toHaveValue(REDIGIDO))
    expect(pedidos).toEqual([{ acknowledged: true }])
    expect(avisos).toHaveBeenCalledWith(
      "Item 3 redigido pela IA, o item 6 ficou com o texto proposto: revise antes de confirmar.",
    )
    expect(screen.queryByRole("button", { name: "Enviar à IA" })).not.toBeInTheDocument()
    const resultado = screen.getByRole("region", { name: "Redação pela IA" })
    expect(
      within(resultado).getByText(/1 item redigido pela IA de 2 em 2 chamadas\..*1 vício ficou de fora da chamada/),
    ).toBeInTheDocument()
    expect(within(resultado).getByText("Item 3 · Por que a retificação não basta")).toBeInTheDocument()
    expect(within(resultado).getByText("Redigido pela IA")).toBeInTheDocument()
    expect(within(resultado).getByText("Texto proposto")).toBeInTheDocument()
    const citacoes = within(resultado).getByRole("list", { name: "Citações do item 3" })
    expect(within(citacoes).getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      "art. 23 · o vício A1 (Parecer nº 2/2026, item 1)",
      "14.133/2021 · o vício A1 (Parecer nº 2/2026, item 1)",
    ])
    expect(within(resultado).getByText(/A IA citou "art\. 999"/)).toBeInTheDocument()
    expect(within(resultado).queryByText("Sem dispositivo citado.")).not.toBeInTheDocument()

    // O item 6 ficou com o marcador: preenchido, confirma.
    const final = REDIGIDO.replace(ORIENTACOES, "Refazer a pesquisa de preços.")
    await userEvent.clear(texto)
    await userEvent.type(texto, final.replaceAll("[", "[["))
    await userEvent.click(screen.getByRole("button", { name: "Confirmar e Gerar" }))
    await waitFor(() => expect(confirmado).toEqual({ text: final, expectedVersion: 1, confidentialAcknowledged: false }))
  })

  it("os dois itens numa chamada, sem citação; voltar ao proposto tira o resultado", async () => {
    comIa()
    comProposta()
    servidor.use(
      http.post(`${ROTA}/archive-suggestion/draft`, () =>
        HttpResponse.json(
          redacao({
            openFindings: 1,
            sentFindings: 1,
            calls: 1,
            sections: [
              { item: 3, lines: [], drafted: true, reason: null, citations: [] },
              { item: 6, lines: [], drafted: true, reason: null, citations: [] },
            ],
          }),
        ),
      ),
    )
    const texto = await abrirRedacao()
    await userEvent.click(await screen.findByRole("button", { name: "Redigir com IA" }))
    expect(screen.getByText(/Vão à IA 2 vícios,/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole("checkbox", { name: /Estou ciente/ }))
    await userEvent.click(screen.getByRole("button", { name: "Enviar à IA" }))

    const resultado = await screen.findByRole("region", { name: "Redação pela IA" })
    expect(within(resultado).getByText(/2 itens redigidos pela IA de 2 em 1 chamada\./)).toBeInTheDocument()
    expect(avisos).toHaveBeenCalledWith("Itens 3 e 6 redigidos pela IA: revise antes de confirmar.")
    expect(within(resultado).queryByText(/de fora/)).not.toBeInTheDocument()
    expect(within(resultado).getAllByText("Sem dispositivo citado.")).toHaveLength(2)
    expect(within(resultado).getByText("Item 6 · Orientações para o processo novo")).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Voltar ao texto proposto" }))
    expect(texto).toHaveValue(PROPOSTO)
    expect(screen.queryByRole("region", { name: "Redação pela IA" })).not.toBeInTheDocument()
  })

  it("cada orientação traz a origem, e o que ficou de fora é dito", async () => {
    comCaminho("RESTART")
    comIa()
    comProposta()
    servidor.use(
      http.post(`${ROTA}/archive-suggestion/draft`, () =>
        HttpResponse.json(
          redacao({
            warning: "Um valor do texto foi coberto pelo sigilo.",
            sections: [
              {
                item: 6,
                drafted: true,
                reason: null,
                notice: "1 orientação ficou de fora: não estava nas fontes.",
                lines: [{ text: "Refazer a pesquisa de preços.", sources: ["Parecer nº 2/2026, item 1", "a sua nota"] }],
                citations: [],
              },
            ],
          }),
        ),
      ),
    )
    await abrirRedacao()
    await userEvent.click(await screen.findByRole("button", { name: "Redigir com IA" }))
    await userEvent.click(screen.getByRole("checkbox", { name: /Estou ciente/ }))
    await userEvent.click(screen.getByRole("button", { name: "Enviar à IA" }))
    const resultado = await screen.findByRole("region", { name: "Redação pela IA" })
    expect(within(resultado).getByText("1 orientação ficou de fora: não estava nas fontes.")).toBeInTheDocument()
    const origem = within(resultado).getByRole("list", { name: "Origem das orientações" })
    expect(origem).toHaveTextContent("Refazer a pesquisa de preços. · Parecer nº 2/2026, item 1; a sua nota")
    expect(screen.getByText("Um valor do texto foi coberto pelo sigilo.")).toBeInTheDocument()
  })

  it("nenhum item da IA passou: o texto proposto fica e o aviso diz isso", async () => {
    comIa()
    comProposta()
    const caiu = (item: number) => ({ item, lines: [], drafted: false, reason: "A IA não redigiu este item: ficou o texto proposto.", citations: [] })
    servidor.use(
      http.post(`${ROTA}/archive-suggestion/draft`, () =>
        HttpResponse.json(redacao({ text: PROPOSTO, sections: [caiu(3), caiu(6)] })),
      ),
    )
    const texto = await abrirRedacao()
    await userEvent.click(await screen.findByRole("button", { name: "Redigir com IA" }))
    await userEvent.click(screen.getByRole("checkbox", { name: /Estou ciente/ }))
    await userEvent.click(screen.getByRole("button", { name: "Enviar à IA" }))
    const resultado = await screen.findByRole("region", { name: "Redação pela IA" })
    expect(within(resultado).getByText(/0 itens redigidos pela IA de 2 em 2 chamadas\./)).toBeInTheDocument()
    expect(within(resultado).getAllByText("Texto proposto", { exact: true })).toHaveLength(2)
    expect(avisos).toHaveBeenCalledWith("A IA não redigiu os itens 3 e 6: ficou o texto proposto.")
    expect(texto).toHaveValue(PROPOSTO)
  })

  it("o erro aparece e o texto fica; o limite do plano fica com o aviso próprio; cancelar volta ao botão", async () => {
    comIa()
    comProposta()
    let chamadas = 0
    servidor.use(
      http.post(`${ROTA}/archive-suggestion/draft`, () => {
        chamadas += 1
        return chamadas === 1
          ? HttpResponse.json({ detail: "O rascunho gerado não pôde ser aceito com segurança." }, { status: 502 })
          : HttpResponse.json({ code: "AI_BUDGET_EXHAUSTED", detail: "O limite acabou." }, { status: 402 })
      }),
    )
    const texto = await abrirRedacao()
    await userEvent.click(await screen.findByRole("button", { name: "Redigir com IA" }))
    await userEvent.click(screen.getByRole("checkbox", { name: /Estou ciente/ }))
    await userEvent.click(screen.getByRole("button", { name: "Enviar à IA" }))
    expect(await screen.findByText("O rascunho gerado não pôde ser aceito com segurança.")).toBeInTheDocument()
    expect(texto).toHaveValue(PROPOSTO)

    await userEvent.click(screen.getByRole("button", { name: "Enviar à IA" }))
    await waitFor(() => expect(chamadas).toBe(2))
    await waitFor(() =>
      expect(screen.queryByText("O rascunho gerado não pôde ser aceito com segurança.")).not.toBeInTheDocument(),
    )
    expect(screen.queryByText("O limite acabou.", { selector: ".text-danger" })).not.toBeInTheDocument()

    const painel = screen.getByRole("region", { name: "Redigir com IA" })
    await userEvent.click(within(painel).getByRole("button", { name: "Cancelar" }))
    expect(screen.getByRole("button", { name: "Redigir com IA" })).toBeInTheDocument()
    expect(screen.queryByRole("checkbox", { name: /Estou ciente/ })).not.toBeInTheDocument()
  })
})

describe("o digitado e não confirmado sobrevive à atualização da página (decisão 150)", () => {
  it("a redação volta aberta com o texto, e cancelar a apaga", async () => {
    comCaminho("RESTART")
    comProposta()
    const antes = montar()
    await userEvent.click(await screen.findByRole("button", { name: "Redigir Despacho" }))
    await userEvent.type(await screen.findByLabelText("Texto do despacho"), " Fim.")
    antes.unmount()

    montar()
    await waitFor(() => expect(screen.getByLabelText("Texto do despacho")).toHaveValue(`${PROPOSTO} Fim.`))
    expect(screen.getByText("Recuperamos o que você digitou aqui e não salvou.")).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Cancelar" }))
    expect(window.sessionStorage.getItem(`geradocs:rascunho:arquivamento:${PROCESSO}`)).toBeNull()
  })
})
