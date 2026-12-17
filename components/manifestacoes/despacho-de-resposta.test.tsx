import { HttpResponse, http } from "msw"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { DespachoDeResposta } from "@/components/manifestacoes/despacho-de-resposta"
import { urlDaApi } from "@/lib/teste/handlers"
import { renderizar, screen, userEvent, waitFor, within } from "@/lib/teste/renderizar"
import { servidor } from "@/lib/teste/servidor-msw"
import type { Manifestacao } from "@/lib/types"

/**
 * O despacho de resposta (ADR-118 do back-end): a proposta editável, a prévia
 * do quadro, a confirmação com a versão lida e as versões com os arquivos.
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
const MANIFESTACAO = "7a1c2b00-2222-4333-8444-555566667777"
const ROTA = `${urlDaApi}/procurement-processes/${PROCESSO}/manifestations/${MANIFESTACAO}`
const SHA = "a".repeat(64)

const manifestacao: Manifestacao = {
  id: MANIFESTACAO,
  tipo: "LEGAL_OPINION",
  tipoRotulo: "Parecer jurídico",
  emissor: "Procuradoria Municipal",
  rotulo: "Parecer jurídico nº 9/2026 · Procuradoria Municipal",
  versao: 5,
  arquivoVigente: {
    revisao: 1,
    vigente: true,
    nomeDoArquivo: "parecer.pdf",
    formato: "PDF",
    tamanho: 2048,
    sha256: SHA,
    temTexto: true,
    transcrito: false,
    anexadoPor: "Ana Souza",
    anexadoEm: "2026-12-16T10:00:00Z",
  },
  apontamentosAbertos: 1,
  abertosQueCondicionam: 0,
  totalDeApontamentos: 2,
  criadaPor: "Ana Souza",
  criadaEm: "2026-12-15T13:00:00Z",
  excluida: false,
  interna: false,
}

const TEXTO_PROPOSTO = "DO: Secretaria de Saúde\nAO: Procuradoria Municipal\n\n1. Juntar a CND: pendente de atendimento."

function proposta(extra: Record<string, unknown> = {}) {
  return {
    text: TEXTO_PROPOSTO,
    board: [
      {
        position: 1,
        summary: "Juntar a CND",
        excerpt: '"juntar a certidão" (p. 2)',
        attendance: "Aberto",
        measure: "Sem providência registrada",
        open: true,
      },
      {
        position: 2,
        summary: "Corrigir o prazo",
        excerpt: '"prazo de 30 dias"',
        attendance: "Retificação do documento · Atendido",
        measure: "Termo de Referência, seção 5, versão 2",
        open: false,
      },
    ],
    findingsTotal: 2,
    findingsOpen: 1,
    version: 1,
    ...extra,
  }
}

function despacho(versao: number, extra: Record<string, unknown> = {}) {
  return {
    id: `d-${versao}`,
    version: versao,
    text: `Texto da versão ${versao}.`,
    board:
      "ITEM | APONTAMENTO | TRECHO DA MANIFESTAÇÃO | ATENDIMENTO | PROVIDÊNCIA\n" +
      '1 | Juntar a CND | "juntar a certidão" (p. 2) | Aberto | Sem providência registrada',
    findingsTotal: 2,
    findingsOpen: 1,
    createdBy: "Ana Souza",
    createdAt: "2026-12-17T13:00:00Z",
    files: [
      { format: "PDF", fileName: `P-DESPACHO-v${versao}.pdf`, byteSize: 800, sha256: SHA, verificationCode: "ABCD-1234-EF00" },
      { format: "DOCX", fileName: `P-DESPACHO-v${versao}.docx`, byteSize: 900, sha256: SHA, verificationCode: "ABCD-1234-EF00" },
    ],
    ...extra,
  }
}

function renderizarDespacho(m: Manifestacao = manifestacao, somenteLeitura = false) {
  return renderizar(<DespachoDeResposta processoId={PROCESSO} manifestacao={m} somenteLeitura={somenteLeitura} />)
}

describe("o despacho de resposta", () => {
  it("sem versão, oferece redigir; a proposta vem editável, com a prévia do quadro e o aviso dos abertos", async () => {
    servidor.use(http.get(`${ROTA}/response/proposal`, () => HttpResponse.json(proposta())))
    renderizarDespacho()

    expect(await screen.findByText("Nenhuma versão confirmada.")).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Redigir Despacho" }))

    const texto = await screen.findByLabelText("Texto do despacho")
    expect(texto).toHaveValue(TEXTO_PROPOSTO)
    const quadro = screen.getByRole("table")
    expect(within(quadro).getByText('"juntar a certidão" (p. 2)')).toBeInTheDocument()
    expect(within(quadro).getByText("Aberto")).toBeInTheDocument()
    expect(within(quadro).getByText("Retificação do documento · Atendido")).toBeInTheDocument()
    expect(within(quadro).getByText("Termo de Referência, seção 5, versão 2")).toBeInTheDocument()
    expect(screen.getByText(/1 de 2 itens em aberto\. O despacho pode ser confirmado assim/)).toBeInTheDocument()
    expect(screen.queryByText("Nenhuma versão confirmada.")).not.toBeInTheDocument()
  })

  it("confirmar manda o texto editado e a versão lida, avisa e fecha; a lista relida mostra a versão", async () => {
    let recebido: unknown
    let confirmado = false
    servidor.use(
      http.get(`${ROTA}/response/proposal`, () => HttpResponse.json(proposta({ version: 0 }))),
      http.get(`${ROTA}/responses`, () => HttpResponse.json(confirmado ? [despacho(1)] : [])),
      http.post(`${ROTA}/responses`, async ({ request }) => {
        recebido = await request.json()
        confirmado = true
        return HttpResponse.json(despacho(1), { status: 201 })
      }),
    )
    renderizarDespacho()
    await userEvent.click(await screen.findByRole("button", { name: "Redigir Despacho" }))
    const texto = await screen.findByLabelText("Texto do despacho")
    await userEvent.type(texto, " Ajustado.")
    await userEvent.click(screen.getByRole("button", { name: "Confirmar e Gerar" }))

    await waitFor(() => expect(avisos).toHaveBeenCalledWith("Despacho versão 1 gerado."))
    expect(recebido).toEqual({ text: `${TEXTO_PROPOSTO} Ajustado.`, expectedVersion: 0 })
    expect(screen.queryByLabelText("Texto do despacho")).not.toBeInTheDocument()
    expect(await screen.findByText("Versão 1")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Redigir Nova Versão" })).toBeInTheDocument()
  })

  it("o texto em branco não confirma e diz por quê; voltar ao proposto desfaz a edição", async () => {
    servidor.use(http.get(`${ROTA}/response/proposal`, () => HttpResponse.json(proposta())))
    renderizarDespacho()
    await userEvent.click(await screen.findByRole("button", { name: "Redigir Despacho" }))
    const texto = await screen.findByLabelText("Texto do despacho")
    await userEvent.clear(texto)

    const confirmar = screen.getByRole("button", { name: "Confirmar e Gerar" })
    expect(confirmar).toBeDisabled()
    expect(confirmar).toHaveAccessibleDescription("Escreva o texto do despacho antes de confirmar.")

    await userEvent.click(screen.getByRole("button", { name: "Voltar ao texto proposto" }))
    expect(texto).toHaveValue(TEXTO_PROPOSTO)
    expect(screen.getByRole("button", { name: "Confirmar e Gerar" })).toBeEnabled()
    expect(screen.queryByRole("button", { name: "Voltar ao texto proposto" })).not.toBeInTheDocument()
  })

  it("a recusa por versão velha avisa, relê a proposta e guarda o texto digitado; a nova tentativa leva a versão nova", async () => {
    const versoes: unknown[] = []
    let propostas = 0
    servidor.use(
      http.get(`${ROTA}/response/proposal`, () => {
        propostas += 1
        return HttpResponse.json(proposta({ version: propostas === 1 ? 1 : 2 }))
      }),
      http.post(`${ROTA}/responses`, async ({ request }) => {
        versoes.push(((await request.json()) as { expectedVersion: number }).expectedVersion)
        return versoes.length === 1
          ? HttpResponse.json({ detail: "Outra pessoa gerou uma versão do despacho. Leia de novo." }, { status: 412 })
          : HttpResponse.json(despacho(3), { status: 201 })
      }),
    )
    renderizarDespacho()
    await userEvent.click(await screen.findByRole("button", { name: "Redigir Despacho" }))
    const texto = await screen.findByLabelText("Texto do despacho")
    await userEvent.type(texto, " Meu.")
    await userEvent.click(screen.getByRole("button", { name: "Confirmar e Gerar" }))

    await waitFor(() =>
      expect(avisos).toHaveBeenCalledWith("Outra pessoa gerou uma versão do despacho. Leia de novo."),
    )
    await waitFor(() => expect(propostas).toBe(2))
    expect(screen.getByLabelText("Texto do despacho")).toHaveValue(`${TEXTO_PROPOSTO} Meu.`)

    await userEvent.click(screen.getByRole("button", { name: "Confirmar e Gerar" }))
    await waitFor(() => expect(avisos).toHaveBeenCalledWith("Despacho versão 3 gerado."))
    expect(versoes).toEqual([1, 2])
  })

  it("cancelar fecha sem gravar; a falha da proposta mostra o erro com nova tentativa", async () => {
    let falhar = true
    servidor.use(
      http.get(`${ROTA}/response/proposal`, () =>
        falhar
          ? HttpResponse.json({ detail: "Registre os apontamentos da manifestação antes do despacho." }, { status: 400 })
          : HttpResponse.json(proposta({ findingsOpen: 0, board: [] })),
      ),
    )
    renderizarDespacho()
    await userEvent.click(await screen.findByRole("button", { name: "Redigir Despacho" }))
    expect(await screen.findByText("Registre os apontamentos da manifestação antes do despacho.")).toBeInTheDocument()

    falhar = false
    await userEvent.click(screen.getByRole("button", { name: /tentar/i }))
    expect(await screen.findByLabelText("Texto do despacho")).toBeInTheDocument()
    expect(screen.queryByText(/em aberto\. O despacho pode/)).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole("button", { name: "Cancelar" }))
    expect(screen.queryByLabelText("Texto do despacho")).not.toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Redigir Despacho" })).toBeInTheDocument()
  })

  it("as versões vêm da mais nova, com a situação, o código e o texto e o quadro guardados", async () => {
    servidor.use(
      http.get(`${ROTA}/responses`, () =>
        HttpResponse.json([despacho(2, { findingsOpen: 0 }), despacho(1, { files: [] })]),
      ),
    )
    renderizarDespacho()
    const lista = await screen.findByRole("list", { name: "Versões do despacho" })
    const [v2, v1] = within(lista).getAllByRole("listitem") as [HTMLElement, HTMLElement]
    expect(within(v2).getByText("Versão 2")).toBeInTheDocument()
    expect(within(v2).getByText("Mais recente")).toBeInTheDocument()
    expect(within(v2).getByText("Os 2 itens estão resolvidos")).toBeInTheDocument()
    expect(within(v2).getByText("ABCD-1234-EF00")).toBeInTheDocument()
    expect(within(v1).queryByText("Mais recente")).not.toBeInTheDocument()
    expect(within(v1).getByText("1 de 2 itens em aberto")).toBeInTheDocument()
    expect(within(v1).queryByText(/código/)).not.toBeInTheDocument()

    await userEvent.click(within(v1).getByRole("button", { name: "Ver texto e quadro" }))
    expect(within(v1).getByText("Texto da versão 1.")).toBeInTheDocument()
    const quadro = within(v1).getByRole("table")
    expect(within(quadro).getByRole("columnheader", { name: "TRECHO DA MANIFESTAÇÃO" })).toBeInTheDocument()
    expect(within(quadro).getByRole("cell", { name: "Sem providência registrada" })).toBeInTheDocument()
    await userEvent.click(within(v1).getByRole("button", { name: "Ocultar texto e quadro" }))
    expect(within(v1).queryByRole("table")).not.toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Redigir Nova Versão" })).toBeInTheDocument()
  })

  it("baixar pede o formato da versão e salva com o nome do servidor; sem nome, usa o da lista; a falha avisa", async () => {
    let comNome = true
    servidor.use(
      http.get(`${ROTA}/responses`, () => HttpResponse.json([despacho(2)])),
      http.get(`${ROTA}/responses/2/file`, ({ request }) => {
        const formato = new URL(request.url).searchParams.get("format")
        if (formato === "DOCX") return HttpResponse.json({ detail: "Despacho de resposta não encontrado." }, { status: 404 })
        return new HttpResponse(new Uint8Array([37, 80]), {
          headers: comNome ? { "Content-Disposition": "attachment; filename*=UTF-8''servidor.pdf" } : {},
        })
      }),
    )
    renderizarDespacho()
    await userEvent.click(await screen.findByRole("button", { name: "Baixar o PDF da versão 2" }))
    await waitFor(() => expect(salvar).toHaveBeenCalledWith(expect.any(Blob), "servidor.pdf"))

    comNome = false
    await userEvent.click(screen.getByRole("button", { name: "Baixar o PDF da versão 2" }))
    await waitFor(() => expect(salvar).toHaveBeenLastCalledWith(expect.any(Blob), "P-DESPACHO-v2.pdf"))

    await userEvent.click(screen.getByRole("button", { name: "Baixar o DOCX da versão 2" }))
    await waitFor(() => expect(avisos).toHaveBeenCalledWith("Despacho de resposta não encontrado."))
    expect(screen.getByRole("button", { name: "Baixar o DOCX da versão 2" })).toBeEnabled()
  })

  it("processo encerrado e manifestação excluída só mostram as versões; sem apontamento, pede o registro", async () => {
    servidor.use(http.get(`${ROTA}/responses`, () => HttpResponse.json([despacho(1)])))
    const encerrado = renderizarDespacho(manifestacao, true)
    expect(await screen.findByText("Versão 1")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: /Redigir/ })).not.toBeInTheDocument()
    encerrado.unmount()

    const excluida = renderizarDespacho({ ...manifestacao, excluida: true })
    expect(await screen.findByText("Versão 1")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: /Redigir/ })).not.toBeInTheDocument()
    expect(screen.queryByText(/Registre os apontamentos/)).not.toBeInTheDocument()
    excluida.unmount()

    servidor.use(http.get(`${ROTA}/responses`, () => HttpResponse.json([])))
    renderizarDespacho({ ...manifestacao, totalDeApontamentos: 0, apontamentosAbertos: 0 })
    expect(
      await screen.findByText("Registre os apontamentos da manifestação antes do despacho: ele responde item a item."),
    ).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: /Redigir/ })).not.toBeInTheDocument()
    expect(screen.queryByText("Nenhuma versão confirmada.")).not.toBeInTheDocument()
  })

  it("a falha da lista mostra o erro e tenta de novo", async () => {
    let falhar = true
    servidor.use(
      http.get(`${ROTA}/responses`, () =>
        falhar ? HttpResponse.json({ detail: "Falhou a lista." }, { status: 500 }) : HttpResponse.json([]),
      ),
    )
    renderizarDespacho()
    expect(await screen.findByText("Falhou a lista.")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: /Redigir/ })).not.toBeInTheDocument()
    falhar = false
    await userEvent.click(screen.getByRole("button", { name: /tentar/i }))
    expect(await screen.findByText("Nenhuma versão confirmada.")).toBeInTheDocument()
  })
})
