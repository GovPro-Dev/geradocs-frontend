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

const abrirDica = async () => userEvent.click(await screen.findByRole("button", { name: "Lei 14.133 já incluída" }))

describe("normas gerais", () => {
  it("fica atrás da dica: fechada não ocupa a tela; aberta lista a lei e o decreto, sem ação de alterar (§163)", async () => {
    renderizar(<NormasGerais />)
    const dica = await screen.findByRole("button", { name: "Lei 14.133 já incluída" })
    expect(dica).toHaveAttribute("aria-expanded", "false")
    expect(screen.queryByRole("article")).not.toBeInTheDocument()

    await userEvent.click(dica)
    const lei = await screen.findByRole("article", { name: "Lei nº 14.133, de 1º de abril de 2021" })
    expect(within(lei).getByText("Texto vigente, lido no Planalto em 12/12/2026.")).toBeInTheDocument()
    expect(screen.getByRole("article", { name: "Decreto nº 12.807, de 29 de dezembro de 2025" })).toBeInTheDocument()
    expect(screen.getByText(/Já vêm com o GeraDocs e se atualizam sozinhas\./)).toBeInTheDocument()
    for (const acao of ["Editar dados", "Trocar arquivo", "Revogar", "Excluir"]) {
      expect(screen.queryByRole("button", { name: acao })).not.toBeInTheDocument()
    }
  })

  it("sem mudança, a linha não fala de alteração; nunca fala de versão", async () => {
    renderizar(<NormasGerais />)
    await abrirDica()

    const lei = await screen.findByRole("article", { name: "Lei nº 14.133, de 1º de abril de 2021" })
    expect(within(lei).queryByText(/Mud(ou|a) em|versão/i)).not.toBeInTheDocument()
  })

  it("a norma já alterada diz desde quando, o quê e por qual lei", async () => {
    servidor.use(
      http.get(`${urlDaApi}/general-regulations`, () =>
        HttpResponse.json([
          {
            ...normasGeraisApi[0],
            version: 2,
            validFrom: "2027-01-09",
            amendedBy: "Lei nº 15.299, de 2026",
            changedProvisions: ["art. 75, II", "art. 90, § 8º"],
          },
          // Só as anotações mudaram: não muda nada para o órgão.
          { ...normasGeraisApi[1], version: 3, validFrom: "2027-02-01", annotationsOnly: true },
        ]),
      ),
    )
    renderizar(<NormasGerais />)
    await abrirDica()

    expect(
      await screen.findByText("Mudou em 09/01/2027: art. 75, II; art. 90, § 8º, pela Lei nº 15.299, de 2026."),
    ).toBeInTheDocument()
    expect(screen.getAllByText(/Mudou em/)).toHaveLength(1)
  })

  it("a mudança que ainda vai valer aparece com a data, sem parecer que o sistema está desatualizado", async () => {
    servidor.use(
      http.get(`${urlDaApi}/general-regulations`, () =>
        HttpResponse.json([
          {
            ...normasGeraisApi[0],
            upcoming: {
              version: 7,
              validFrom: "2027-01-09",
              amendedBy: "Lei nº 15.299, de 2026; Lei nº 15.300, de 2026",
              changedProvisions: ["art. 75, II"],
            },
          },
          { ...normasGeraisApi[1], upcoming: { version: 2, validFrom: "2027-03-01" } },
        ]),
      ),
    )
    renderizar(<NormasGerais />)
    await abrirDica()

    const lei = await screen.findByRole("article", { name: "Lei nº 14.133, de 1º de abril de 2021" })
    expect(within(lei).getByText("Texto vigente, lido no Planalto em 12/12/2026.")).toBeInTheDocument()
    expect(
      within(lei).getByText(
        "Muda em 09/01/2027: art. 75, II, pela Lei nº 15.299, de 2026 e Lei nº 15.300, de 2026." +
          " O GeraDocs troca o texto nessa data.",
      ),
    ).toBeInTheDocument()
    expect(within(lei).queryByText(/versão/i)).not.toBeInTheDocument()
    expect(screen.getAllByText(/Muda em/)).toHaveLength(1)
  })

  it("com o back-end anterior, sem os campos da atualização, o cartão segue como antes", async () => {
    servidor.use(
      http.get(`${urlDaApi}/general-regulations`, () =>
        HttpResponse.json(
          normasGeraisApi.map((norma) =>
            Object.fromEntries(
              Object.entries(norma).filter(
                ([campo]) => !["amendedBy", "changedProvisions", "annotationsOnly", "upcoming"].includes(campo),
              ),
            ),
          ),
        ),
      ),
    )
    renderizar(<NormasGerais />)
    await abrirDica()

    const lei = await screen.findByRole("article", { name: "Lei nº 14.133, de 1º de abril de 2021" })
    expect(within(lei).getByText("Texto vigente, lido no Planalto em 12/12/2026.")).toBeInTheDocument()
    expect(within(lei).queryByText(/Mud(ou|a) em/)).not.toBeInTheDocument()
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
    await abrirDica()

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
    await abrirDica()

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
    await abrirDica()

    const botao = await screen.findByRole("button", {
      name: "Baixar o texto da Lei nº 14.133, de 1º de abril de 2021",
    })
    await userEvent.click(botao)

    expect(await screen.findByText("Norma geral não encontrada.")).toBeInTheDocument()
    expect(botao).toBeEnabled()
    expect(botao).toHaveTextContent("Baixar")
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
    await abrirDica()

    expect(await screen.findByText("Serviço indisponível.", {}, { timeout: 4000 })).toBeInTheDocument()
    expect(tentativas).toBe(2)
    await userEvent.click(screen.getByRole("button", { name: /tentar novamente/i }))

    expect(await screen.findByRole("article", { name: "Lei nº 14.133, de 1º de abril de 2021" })).toBeInTheDocument()
  })

  it("com o back-end ainda sem a base geral (404), a dica não aparece nem tenta de novo", async () => {
    let pedidos = 0
    servidor.use(
      http.get(`${urlDaApi}/general-regulations`, () => {
        pedidos++
        return HttpResponse.json({ detail: "Não encontrado." }, { status: 404 })
      }),
    )
    const { container } = renderizar(<NormasGerais />)

    await waitFor(() => expect(pedidos).toBe(1))
    await waitFor(() => expect(container).toBeEmptyDOMElement())
  })
})
