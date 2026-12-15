import { render } from "@testing-library/react"
import { HttpResponse, http } from "msw"
import { afterEach, describe, expect, it, vi } from "vitest"

import { NormasGerais } from "@/components/normas/normas-gerais"
import { Providers } from "@/components/shared/providers"
import { normasGeraisApi } from "@/lib/teste/fixtures-api"
import { urlDaApi } from "@/lib/teste/handlers"
import { renderizar, screen, userEvent, waitFor, within } from "@/lib/teste/renderizar"
import { servidor } from "@/lib/teste/servidor-msw"

/**
 * Normas gerais (ADR-098 do back-end): a Lei 14.133 compilada e o decreto de
 * valores vêm com a plataforma. O órgão lê e baixa; não altera.
 */
function renderizarComAvisos() {
  render(
    <Providers>
      <NormasGerais />
    </Providers>,
  )
}

/** Captura o nome do arquivo que o navegador salvaria. */
function capturarDownload() {
  const nomes: string[] = []
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:norma-geral")
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {})
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    nomes.push(this.download)
  })
  return nomes
}

afterEach(() => vi.restoreAllMocks())

describe("normas gerais", () => {
  it("lista a lei e o decreto com o selo, a ementa e a data da compilação, sem ação de alterar", async () => {
    renderizar(<NormasGerais />)

    const lei = await screen.findByRole("article", { name: "Lei nº 14.133, de 1º de abril de 2021" })
    expect(within(lei).getByRole("heading", { name: "Lei nº 14.133, de 1º de abril de 2021" })).toBeInTheDocument()
    expect(within(lei).getByText("Norma geral")).toBeInTheDocument()
    expect(within(lei).getByText("Lei de Licitações e Contratos Administrativos.")).toBeInTheDocument()
    expect(within(lei).getByText("Texto compilado do Planalto em 12/12/2026, versão 1")).toBeInTheDocument()

    const decreto = screen.getByRole("article", { name: "Decreto nº 12.807, de 29 de dezembro de 2025" })
    expect(within(decreto).getByText(/Atualiza os valores/)).toBeInTheDocument()
    expect(screen.getByRole("heading", { name: "Normas gerais" })).toBeInTheDocument()
    expect(screen.getByText(/Não precisam ser cadastradas/)).toBeInTheDocument()
    for (const acao of ["Editar dados", "Trocar arquivo", "Revogar", "Excluir"]) {
      expect(screen.queryByRole("button", { name: acao })).not.toBeInTheDocument()
    }
  })

  it("redação nova mostra a versão e desde quando vale", async () => {
    servidor.use(
      http.get(`${urlDaApi}/general-regulations`, () =>
        HttpResponse.json([{ ...normasGeraisApi[0], version: 2, compiledOn: "2027-01-08", validFrom: "2027-01-10" }]),
      ),
    )
    renderizar(<NormasGerais />)

    expect(
      await screen.findByText("Texto compilado do Planalto em 08/01/2027, versão 2, vigente desde 10/01/2027"),
    ).toBeInTheDocument()
  })

  it("baixa o texto com o nome que o servidor dá", async () => {
    let pedido = ""
    servidor.use(
      http.get(`${urlDaApi}/general-regulations/:code/text`, ({ params }) => {
        pedido = String(params.code)
        return new HttpResponse("Art. 1º ...", {
          headers: {
            "Content-Type": "text/plain; charset=UTF-8",
            "Content-Disposition": 'attachment; filename="LEI-14133-2021-compilada-v1.txt"',
          },
        })
      }),
    )
    const nomes = capturarDownload()
    renderizar(<NormasGerais />)

    await userEvent.click(
      await screen.findByRole("button", { name: "Baixar o texto da Lei nº 14.133, de 1º de abril de 2021" }),
    )

    await waitFor(() => expect(nomes).toEqual(["LEI-14133-2021-compilada-v1.txt"]))
    expect(pedido).toBe("LEI-14133-2021")
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:norma-geral")
  })

  it("sem nome no cabeçalho, o arquivo leva o código e a versão", async () => {
    servidor.use(
      http.get(`${urlDaApi}/general-regulations/:code/text`, () => new HttpResponse("Art. 1º ...")),
    )
    const nomes = capturarDownload()
    renderizar(<NormasGerais />)

    await userEvent.click(
      await screen.findByRole("button", { name: "Baixar o texto da Decreto nº 12.807, de 29 de dezembro de 2025" }),
    )

    await waitFor(() => expect(nomes).toEqual(["DECRETO-12807-2025-compilada-v1.txt"]))
  })

  it("se o download falha, avisa e o botão volta", async () => {
    servidor.use(
      http.get(`${urlDaApi}/general-regulations/:code/text`, () =>
        HttpResponse.json({ detail: "Norma geral não encontrada." }, { status: 404 }),
      ),
    )
    renderizarComAvisos()

    const botao = await screen.findByRole("button", {
      name: "Baixar o texto da Lei nº 14.133, de 1º de abril de 2021",
    })
    await userEvent.click(botao)

    expect(await screen.findByText("Norma geral não encontrada.")).toBeInTheDocument()
    expect(botao).toBeEnabled()
    expect(botao).toHaveTextContent("Baixar texto")
  })

  it("se a lista falha, diz e deixa tentar de novo", async () => {
    let tentativas = 0
    servidor.use(
      http.get(`${urlDaApi}/general-regulations`, () => {
        tentativas++
        // A primeira falha tem uma nova tentativa automática; só a segunda vira erro na tela.
        return tentativas <= 2
          ? HttpResponse.json({ detail: "Serviço indisponível." }, { status: 503 })
          : HttpResponse.json(normasGeraisApi)
      }),
    )
    renderizar(<NormasGerais />)

    expect(await screen.findByText("Serviço indisponível.", {}, { timeout: 4000 })).toBeInTheDocument()
    expect(tentativas).toBe(2)
    await userEvent.click(screen.getByRole("button", { name: /tentar novamente/i }))

    expect(await screen.findByRole("article", { name: "Lei nº 14.133, de 1º de abril de 2021" })).toBeInTheDocument()
  })

  it("com o back-end ainda sem a base geral (404), a seção não aparece nem tenta de novo", async () => {
    let pedidos = 0
    servidor.use(
      http.get(`${urlDaApi}/general-regulations`, () => {
        pedidos++
        return HttpResponse.json({ detail: "Não encontrado." }, { status: 404 })
      }),
    )
    const { container } = renderizar(<NormasGerais />)

    await waitFor(() => expect(pedidos).toBe(1))
    await waitFor(() => expect(screen.queryByText("Carregando normas gerais...")).not.toBeInTheDocument())
    expect(container).toBeEmptyDOMElement()
    expect(screen.queryByRole("heading", { name: "Normas gerais" })).not.toBeInTheDocument()
  })
})
