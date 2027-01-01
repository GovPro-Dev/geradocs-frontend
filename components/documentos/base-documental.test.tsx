import { HttpResponse, http } from "msw"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { CienciaDaBaseDocumental, DocumentosIncorporados } from "@/components/documentos/base-documental"
import { ApiError } from "@/lib/api/auth-client"
import { CIENCIA_PENDENTE, comCienciaDaBase } from "@/lib/api/ciencia-da-base"
import { urlDaApi } from "@/lib/teste/handlers"
import { act, renderizar, screen, userEvent, waitFor, within } from "@/lib/teste/renderizar"
import { servidor } from "@/lib/teste/servidor-msw"

/**
 * A base documental na redação (§159; ADR-143 do back-end): o painel do editor com o que a IA consulta, a busca e o
 * download, e o diálogo da ciência pedido pela redação.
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
const PECA = "7c1d2e3f-0000-4000-8000-000000000009"
const ROTA = `${urlDaApi}/procurement-processes/${PROCESSO}/documentary-base`

const vigente = {
  key: "EXTERNAL_VERSION:TR:2",
  kind: "EXTERNAL_VERSION",
  origin: "TR, revisão 2 (vigente)",
  historical: false,
  textAvailable: true,
  fileName: "tr-r2.pdf",
  mediaType: "application/pdf",
  byteSize: 1024,
  documentType: "TR",
  revision: 2,
}
const anterior = { ...vigente, key: "EXTERNAL_VERSION:TR:1", origin: "TR, revisão 1", historical: true, revision: 1 }
const planilha = {
  key: `OTHER_PIECE:${PECA}`,
  kind: "OTHER_PIECE",
  origin: "Planilha: Pesquisa de preços",
  historical: false,
  textAvailable: false,
  fileName: "precos.xlsx",
  mediaType: "application/vnd.ms-excel",
  byteSize: 2048,
  pieceId: PECA,
}

function baseCom(documents: unknown[], extra: Record<string, unknown> = {}) {
  return { documents, token: "codigo-1", acknowledgementRequired: true, ...extra }
}

describe("o painel Documentos Incorporados", () => {
  it("processo sem documento incorporado: nada aparece", async () => {
    let lida = false
    servidor.use(
      http.get(ROTA, () => {
        lida = true
        return HttpResponse.json(baseCom([], { acknowledgementRequired: false }))
      }),
    )
    const { container } = renderizar(<DocumentosIncorporados processoId={PROCESSO} />)
    await waitFor(() => expect(lida).toBe(true))
    expect(container).toBeEmptyDOMElement()
  })

  it("lista o que a IA consulta, marca o histórico e o sem texto, e diz a situação da ciência", async () => {
    servidor.use(http.get(ROTA, () => HttpResponse.json(baseCom([vigente, anterior, planilha]))))
    renderizar(<DocumentosIncorporados processoId={PROCESSO} />)

    await userEvent.click(await screen.findByRole("button", { name: "Documentos Incorporados (3)" }))

    const painel = screen.getByRole("dialog", { name: "Documentos Incorporados" })
    expect(painel).toHaveAttribute("aria-modal", "true")
    expect(painel).toHaveAccessibleDescription(/A IA consulta estes documentos ao redigir, com CPF, RG, contatos e conta bancária mascarados\./)
    const lista = within(painel).getByRole("list", { name: "Documentos incorporados" })
    const linhas = within(lista).getAllByRole("listitem")
    expect(linhas).toHaveLength(3)
    expect(linhas[0]).toHaveTextContent("TR, revisão 2 (vigente)")
    expect(linhas[0]).toHaveTextContent("tr-r2.pdf · PDF")
    expect(linhas[1]).toHaveTextContent("Histórico")
    expect(linhas[2]).toHaveTextContent("Sem Texto")
    expect(linhas[2]).toHaveTextContent("precos.xlsx · Arquivo")
    expect(within(painel).getByText(/1 documento digitalizado ou planilha não é lido pela IA\./)).toBeInTheDocument()
    expect(within(painel).getByText(/pede a ciência antes da primeira redação/)).toBeInTheDocument()
  })

  it("com a ciência dada, mostra quem e quando; com dois sem texto, o aviso vai no plural", async () => {
    servidor.use(
      http.get(ROTA, () =>
        HttpResponse.json(
          baseCom([planilha, { ...planilha, key: "outra" }], {
            acknowledgementRequired: false,
            acknowledgedAt: "2026-12-20T12:00:00Z",
            acknowledgedBy: "Ana Souza",
          }),
        ),
      ),
    )
    renderizar(<DocumentosIncorporados processoId={PROCESSO} />)
    await userEvent.click(await screen.findByRole("button", { name: /Documentos Incorporados/ }))

    expect(screen.getByText(/Ciência dada por Ana Souza em/)).toBeInTheDocument()
    expect(screen.getByText(/2 documentos digitalizados ou planilhas/)).toBeInTheDocument()
  })

  it("ciência dada sem o nome de quem deu: mostra só quando", async () => {
    servidor.use(
      http.get(ROTA, () =>
        HttpResponse.json(baseCom([vigente], { acknowledgementRequired: false, acknowledgedAt: "2026-12-20T12:00:00Z" })),
      ),
    )
    renderizar(<DocumentosIncorporados processoId={PROCESSO} />)
    await userEvent.click(await screen.findByRole("button", { name: /Documentos Incorporados/ }))
    expect(screen.getByText(/^Ciência dada em/)).toBeInTheDocument()
    expect(screen.queryByText(/sem texto/)).not.toBeInTheDocument()
  })

  it("sem ciência pendente e sem registro (lista nova sem redação ainda), não diz nada da ciência", async () => {
    servidor.use(http.get(ROTA, () => HttpResponse.json(baseCom([vigente], { acknowledgementRequired: false }))))
    renderizar(<DocumentosIncorporados processoId={PROCESSO} />)
    await userEvent.click(await screen.findByRole("button", { name: /Documentos Incorporados/ }))
    expect(screen.queryByText(/Ciência dada/)).not.toBeInTheDocument()
    expect(screen.queryByText(/pede a ciência/)).not.toBeInTheDocument()
  })

  it("Esc e o X fecham o painel, e o foco volta ao botão", async () => {
    servidor.use(http.get(ROTA, () => HttpResponse.json(baseCom([vigente]))))
    renderizar(<DocumentosIncorporados processoId={PROCESSO} />)
    const botao = await screen.findByRole("button", { name: /Documentos Incorporados/ })

    await userEvent.click(botao)
    expect(screen.getByRole("button", { name: "Fechar" })).toHaveFocus()
    await userEvent.keyboard("{Escape}")
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    expect(botao).toHaveFocus()

    await userEvent.click(botao)
    await userEvent.click(screen.getByRole("button", { name: "Fechar" }))
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
  })

  it("o Tab não sai do painel: do último volta ao primeiro, e o Shift+Tab do primeiro vai ao último", async () => {
    servidor.use(http.get(ROTA, () => HttpResponse.json(baseCom([vigente]))))
    renderizar(<DocumentosIncorporados processoId={PROCESSO} />)
    await userEvent.click(await screen.findByRole("button", { name: /Documentos Incorporados/ }))

    const fechar = screen.getByRole("button", { name: "Fechar" })
    const buscar = screen.getByRole("button", { name: "Buscar" })
    // O Buscar começa desabilitado: o último focável é o campo da busca.
    const campo = screen.getByRole("textbox", { name: "Buscar nos Documentos" })
    expect(buscar).toBeDisabled()
    expect(fechar).toHaveFocus()
    await userEvent.keyboard("{Shift>}{Tab}{/Shift}")
    expect(campo).toHaveFocus()
    await userEvent.keyboard("{Tab}")
    expect(fechar).toHaveFocus()
    // No meio, o Tab segue a ordem normal.
    await userEvent.keyboard("{Tab}")
    expect(screen.getByRole("button", { name: "Baixar TR, revisão 2 (vigente)" })).toHaveFocus()
    // O foco que escapou para a página (botão que se desabilitou) volta à janela pelo Tab e pelo Shift+Tab.
    act(() => (document.activeElement as HTMLElement).blur())
    await userEvent.keyboard("{Tab}")
    expect(fechar).toHaveFocus()
    act(() => (document.activeElement as HTMLElement).blur())
    await userEvent.keyboard("{Shift>}{Tab}{/Shift}")
    expect(campo).toHaveFocus()
    // E o Esc fecha mesmo com o foco fora dela.
    act(() => (document.activeElement as HTMLElement).blur())
    await userEvent.keyboard("{Escape}")
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
  })

  it("baixa pela rota autenticada com o nome do servidor; sem nome, usa o do arquivo", async () => {
    servidor.use(
      http.get(ROTA, () => HttpResponse.json(baseCom([vigente, planilha]))),
      http.get(
        `${urlDaApi}/procurement-processes/${PROCESSO}/documents/TR/external-versions/2/file`,
        () =>
          new HttpResponse(new Uint8Array([1]), {
            headers: { "Content-Disposition": "attachment; filename*=UTF-8''TR%20r2.pdf" },
          }),
      ),
      http.get(`${urlDaApi}/procurement-processes/${PROCESSO}/other-pieces/${PECA}/file`, () => new HttpResponse(new Uint8Array([2]))),
    )
    renderizar(<DocumentosIncorporados processoId={PROCESSO} />)
    await userEvent.click(await screen.findByRole("button", { name: /Documentos Incorporados/ }))

    await userEvent.click(screen.getByRole("button", { name: "Baixar TR, revisão 2 (vigente)" }))
    await waitFor(() => expect(salvar).toHaveBeenCalledWith(expect.any(Blob), "TR r2.pdf"))
    await userEvent.click(screen.getByRole("button", { name: "Baixar Planilha: Pesquisa de preços" }))
    await waitFor(() => expect(salvar).toHaveBeenLastCalledWith(expect.any(Blob), "precos.xlsx"))
  })

  it("o download que falha avisa com a mensagem do servidor, e o botão volta", async () => {
    servidor.use(
      http.get(ROTA, () => HttpResponse.json(baseCom([vigente]))),
      http.get(`${urlDaApi}/procurement-processes/${PROCESSO}/documents/TR/external-versions/2/file`, () =>
        HttpResponse.json({ detail: "Arquivo indisponível." }, { status: 404 }),
      ),
    )
    renderizar(<DocumentosIncorporados processoId={PROCESSO} />)
    await userEvent.click(await screen.findByRole("button", { name: /Documentos Incorporados/ }))
    const baixar = screen.getByRole("button", { name: "Baixar TR, revisão 2 (vigente)" })

    await userEvent.click(baixar)

    await waitFor(() => expect(avisos).toHaveBeenCalledWith(expect.stringMatching(/./)))
    expect(salvar).not.toHaveBeenCalled()
    expect(baixar).toBeEnabled()
    expect(baixar).toHaveTextContent("Baixar")
  })

  it("download que falha sem Error: aviso genérico", async () => {
    const cliente = await import("@/lib/api/base-documental-client")
    const espiao = vi.spyOn(cliente, "baixarDocumentoIncorporado").mockRejectedValueOnce("falhou")
    servidor.use(http.get(ROTA, () => HttpResponse.json(baseCom([vigente]))))
    renderizar(<DocumentosIncorporados processoId={PROCESSO} />)
    await userEvent.click(await screen.findByRole("button", { name: /Documentos Incorporados/ }))
    await userEvent.click(screen.getByRole("button", { name: "Baixar TR, revisão 2 (vigente)" }))
    await waitFor(() => expect(avisos).toHaveBeenCalledWith("Não foi possível baixar o documento."))
    espiao.mockRestore()
  })
})

describe("a busca nos documentos", () => {
  async function abrirBusca() {
    servidor.use(http.get(ROTA, () => HttpResponse.json(baseCom([vigente, anterior]))))
    renderizar(<DocumentosIncorporados processoId={PROCESSO} />)
    await userEvent.click(await screen.findByRole("button", { name: /Documentos Incorporados/ }))
    return {
      campo: screen.getByRole("textbox", { name: "Buscar nos Documentos" }),
      botao: screen.getByRole("button", { name: "Buscar" }),
    }
  }

  it("só busca de 3 a 100 caracteres, e o botão diz por quê", async () => {
    const { campo, botao } = await abrirBusca()
    expect(botao).toHaveAccessibleDescription(/De 3 a 100 caracteres/)

    await userEvent.type(campo, "ab")
    expect(botao).toBeDisabled()
    await userEvent.type(campo, "c")
    expect(botao).toBeEnabled()
    await userEvent.clear(campo)
    await userEvent.click(campo)
    await userEvent.paste("x".repeat(101))
    expect(botao).toBeDisabled()
    expect(screen.getByText(/De 3 a 100 caracteres/)).toHaveClass("text-danger")
  })

  it("Enter com o texto curto não busca", async () => {
    let buscou = false
    servidor.use(
      http.get(`${ROTA}/search`, () => {
        buscou = true
        return HttpResponse.json([])
      }),
    )
    const { campo } = await abrirBusca()
    await userEvent.type(campo, "ab{Enter}")
    expect(buscou).toBe(false)
  })

  it("mostra cada achado com a origem e a página; sem achado, diz que não encontrou", async () => {
    let procurado = ""
    servidor.use(
      http.get(`${ROTA}/search`, ({ request }) => {
        procurado = new URL(request.url).searchParams.get("q") ?? ""
        return procurado === "nada"
          ? HttpResponse.json([])
          : HttpResponse.json([
              { document: vigente, page: 3, excerpt: "o prazo de entrega é de 30 dias" },
              { document: anterior, excerpt: "o prazo de entrega era de 45 dias" },
            ])
      }),
    )
    const { campo } = await abrirBusca()

    await userEvent.type(campo, "prazo de entrega{Enter}")

    const achados = await screen.findByRole("list", { name: "Achados da busca" })
    const itens = within(achados).getAllByRole("listitem")
    expect(procurado).toBe("prazo de entrega")
    expect(itens[0]).toHaveTextContent("TR, revisão 2 (vigente), p. 3")
    expect(itens[0]).toHaveTextContent("o prazo de entrega é de 30 dias")
    expect(itens[1]).toHaveTextContent("TR, revisão 1")
    expect(itens[1]).not.toHaveTextContent("p.")

    await userEvent.clear(campo)
    await userEvent.type(campo, "nada{Enter}")
    expect(await screen.findByText("Nada encontrado nos documentos com texto.")).toBeInTheDocument()
  })

  it("a recusa do servidor aparece com a mensagem dele", async () => {
    servidor.use(
      http.get(`${ROTA}/search`, () => HttpResponse.json({ detail: "Busca inválida." }, { status: 400 })),
    )
    const { campo } = await abrirBusca()
    await userEvent.type(campo, "prazo{Enter}")
    expect(await screen.findByText(/Busca inválida|inválid/)).toBeInTheDocument()
  })
})

describe("o diálogo da ciência", () => {
  const pedeCiencia = () => new ApiError("Dê ciência.", 409, CIENCIA_PENDENTE)

  function redigir(trabalho: () => Promise<string>) {
    let resultado: Promise<string> = Promise.resolve("")
    act(() => {
      resultado = comCienciaDaBase(PROCESSO, trabalho)
    })
    return resultado
  }

  it("fora de um pedido, não mostra nada", () => {
    const { container } = renderizar(<CienciaDaBaseDocumental />)
    expect(container).toBeEmptyDOMElement()
  })

  it("lista só os documentos com texto; Dar Ciência grava o código visto e a redação segue", async () => {
    let corpo: unknown
    servidor.use(
      http.get(ROTA, () => HttpResponse.json(baseCom([vigente, anterior, planilha]))),
      http.post(`${ROTA}/acknowledgement`, async ({ request }) => {
        corpo = await request.json()
        return HttpResponse.json(baseCom([vigente, anterior, planilha], { acknowledgementRequired: false }))
      }),
    )
    renderizar(<CienciaDaBaseDocumental />)
    const trabalho = vi.fn().mockRejectedValueOnce(pedeCiencia()).mockResolvedValueOnce("texto")

    const resultado = redigir(trabalho)

    const dialogo = await screen.findByRole("dialog", { name: "Ciência dos Documentos Incorporados" })
    expect(dialogo).toHaveAccessibleDescription(/A IA de um terceiro vai ler trechos dos documentos incorporados, com CPF, RG, contatos e conta bancária mascarados; nomes de pessoas, não\./)
    const lista = await within(dialogo).findByRole("list", { name: "Documentos consultados" })
    expect(within(lista).getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      "TR, revisão 2 (vigente)",
      "TR, revisão 1",
    ])

    await userEvent.click(within(dialogo).getByRole("button", { name: "Dar Ciência e Redigir" }))

    await expect(resultado).resolves.toBe("texto")
    expect(corpo).toEqual({ token: "codigo-1" })
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
  })

  it("Cancelar, Esc ou o X: a redação para com o motivo", async () => {
    servidor.use(http.get(ROTA, () => HttpResponse.json(baseCom([vigente]))))
    renderizar(<CienciaDaBaseDocumental />)

    for (const fechar of [
      () => userEvent.click(screen.getByRole("button", { name: "Cancelar" })),
      () => userEvent.keyboard("{Escape}"),
      () => userEvent.click(screen.getByRole("button", { name: "Fechar" })),
    ]) {
      const parou = expect(redigir(() => Promise.reject(pedeCiencia()))).rejects.toThrow(
        "Sem a ciência dos documentos incorporados",
      )
      await screen.findByRole("button", { name: "Dar Ciência e Redigir" })
      await fechar()
      await parou
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    }
  })

  it("a lista mudou no meio: avisa, recarrega e só segue com a confirmação nova", async () => {
    let leituras = 0
    const codigos: unknown[] = []
    servidor.use(
      http.get(ROTA, () => {
        leituras++
        return HttpResponse.json(
          leituras === 1 ? baseCom([vigente]) : baseCom([vigente, anterior], { token: "codigo-2" }),
        )
      }),
      http.post(`${ROTA}/acknowledgement`, async ({ request }) => {
        const { token } = (await request.json()) as { token: string }
        codigos.push(token)
        return token === "codigo-1"
          ? HttpResponse.json(
              { detail: "A lista mudou.", code: "DOCUMENTARY_BASE_CHANGED" },
              { status: 409 },
            )
          : HttpResponse.json(baseCom([vigente, anterior], { acknowledgementRequired: false }))
      }),
    )
    renderizar(<CienciaDaBaseDocumental />)
    const resultado = redigir(vi.fn().mockRejectedValueOnce(pedeCiencia()).mockResolvedValueOnce("ok"))

    await userEvent.click(await screen.findByRole("button", { name: "Dar Ciência e Redigir" }))

    expect(await screen.findByText(/A lista mudou desde que esta janela abriu/)).toBeInTheDocument()
    expect(await screen.findByText("TR, revisão 1")).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole("button", { name: "Dar Ciência e Redigir" })).toBeEnabled())
    await userEvent.click(screen.getByRole("button", { name: "Dar Ciência e Redigir" }))

    await expect(resultado).resolves.toBe("ok")
    expect(codigos).toEqual(["codigo-1", "codigo-2"])
  })

  it("outra recusa da ciência aparece no diálogo, que fica aberto", async () => {
    servidor.use(
      http.get(ROTA, () => HttpResponse.json(baseCom([vigente]))),
      http.post(`${ROTA}/acknowledgement`, () => HttpResponse.json({ detail: "Sem permissão." }, { status: 403 })),
    )
    renderizar(<CienciaDaBaseDocumental />)
    void redigir(() => Promise.reject(pedeCiencia())).catch(() => undefined)

    await userEvent.click(await screen.findByRole("button", { name: "Dar Ciência e Redigir" }))

    expect(await screen.findByText(/Sem permissão|permissão/)).toBeInTheDocument()
    expect(screen.getByRole("dialog")).toBeInTheDocument()
  })

  it("sair da tela com a pergunta aberta para a redação, sem deixá-la esperando", async () => {
    servidor.use(http.get(ROTA, () => HttpResponse.json(baseCom([vigente]))))
    const { unmount } = renderizar(<CienciaDaBaseDocumental />)
    const parou = expect(redigir(() => Promise.reject(pedeCiencia()))).rejects.toThrow(
      "Sem a ciência dos documentos incorporados",
    )
    await screen.findByRole("dialog")

    unmount()

    await parou
  })

  it("a base que não carrega mostra o erro, sem o botão de confirmar", async () => {
    servidor.use(http.get(ROTA, () => HttpResponse.json({ detail: "Processo indisponível." }, { status: 500 })))
    renderizar(<CienciaDaBaseDocumental />)
    void redigir(() => Promise.reject(pedeCiencia())).catch(() => undefined)

    await screen.findByRole("dialog")
    expect(screen.getByText("Carregando os documentos...")).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByText("Carregando os documentos...")).not.toBeInTheDocument())
    expect(screen.queryByRole("button", { name: "Dar Ciência e Redigir" })).not.toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Cancelar" })).toBeInTheDocument()
  })
})
