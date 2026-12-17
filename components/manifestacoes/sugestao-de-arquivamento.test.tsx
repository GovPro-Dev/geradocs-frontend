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
    expect(enviados).toEqual([{ text: pronto, expectedVersion: 0 }])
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
  it("mostram quem, quando, o código e os vícios; o texto abre e fecha", async () => {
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
    expect(segunda).toHaveTextContent("Gerada por Maria Costa em 17/12/2026 às 10:45 · código COD-2")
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
