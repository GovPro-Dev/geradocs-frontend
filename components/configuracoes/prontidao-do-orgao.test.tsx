import { HttpResponse, http } from "msw"
import { describe, expect, it } from "vitest"

import { ProntidaoDoOrgao, ProntidaoNosPadroes } from "@/components/configuracoes/prontidao-do-orgao"
import { sessaoServidor } from "@/lib/teste/fixtures-api"
import { urlDaApi } from "@/lib/teste/handlers"
import { prontidaoCompletaApi, prontidaoRecemCriadaApi } from "@/lib/teste/prontidao"
import { renderizar, screen, userEvent, within } from "@/lib/teste/renderizar"
import { servidor } from "@/lib/teste/servidor-msw"

/**
 * O painel de prontidão do órgão (ADR-101 do back-end): o coordenador vê o que
 * falta com o atalho para a tela; o servidor vê o mesmo e quem resolve.
 */
function comPerfil(perfil: "SERVIDOR" | "COORDENADOR") {
  servidor.use(
    http.get(`${urlDaApi}/me`, () =>
      HttpResponse.json({ ...sessaoServidor, user: { ...sessaoServidor.user, profileAccess: perfil } }),
    ),
  )
}

function comProntidao(corpo: Record<string, unknown>) {
  let pedidos = 0
  servidor.use(
    http.get(`${urlDaApi}/organization-readiness`, () => {
      pedidos += 1
      return HttpResponse.json(corpo)
    }),
  )
  return () => pedidos
}

const cartao = (titulo: string) => screen.getByRole("listitem", { name: titulo })

describe("prontidão do órgão", () => {
  it("o coordenador vê o que falta, o que a falta tira e o atalho para cada tela", async () => {
    comPerfil("COORDENADOR")
    comProntidao(prontidaoRecemCriadaApi)
    renderizar(<ProntidaoDoOrgao />)

    expect(await screen.findByText("0 de 6 prontos.")).toBeInTheDocument()
    expect(screen.getByText(/os processos seguem normalmente/)).toBeInTheDocument()
    // Um segmento por item: os obrigatórios em azul e os opcionais, na barra deles, em cinza.
    const barra = screen.getByRole("progressbar", { name: "Itens obrigatórios prontos" })
    expect(barra).toHaveAttribute("aria-valuetext", "0 de 6 obrigatórios")
    expect(barra.querySelectorAll('[data-segmento="obrigatorio-falta"]')).toHaveLength(6)
    const dosOpcionais = screen.getByRole("progressbar", { name: "Itens opcionais prontos" })
    expect(dosOpcionais).toHaveAttribute("aria-valuetext", "0 de 2 opcionais")
    expect(dosOpcionais.querySelectorAll('[data-segmento="opcional-falta"]')).toHaveLength(2)
    const decreto = cartao("Decreto que Regulamenta a Lei 14.133")
    expect(within(decreto).getByText("Pendente")).toBeInTheDocument()
    expect(within(decreto).getByText("Nenhum decreto do acervo diz que regulamenta a Lei 14.133.")).toBeInTheDocument()
    expect(within(decreto).getByText(/a IA não cita a norma do município/)).toBeInTheDocument()
    expect(within(decreto).getByRole("link", { name: "Abrir Normas" })).toHaveAttribute("href", "#normas")

    const secretarias = cartao("Ficha das Secretarias")
    expect(
      within(secretarias).getByText(
        "Secretaria de Obras: falta e-mail institucional, endereço, UG, secretário e ato de nomeação",
      ),
    ).toBeInTheDocument()
    expect(within(secretarias).getByRole("link", { name: "Abrir Secretarias" })).toHaveAttribute(
      "href",
      "/configuracoes/equipe#secretarias",
    )
    // O grupo diz se é obrigatório ou opcional; o selo, se está pronto.
    const opcionais = within(screen.getByRole("region", { name: "Opcionais" }))
    const modelos = within(opcionais.getByRole("listitem", { name: "Modelos do Órgão" }))
    expect(modelos.getByText("Sem cadastro")).toBeInTheDocument()
    expect(opcionais.queryByText("Pendente")).not.toBeInTheDocument()
    expect(within(screen.getByRole("region", { name: "Obrigatórios" })).getAllByText("Pendente")).toHaveLength(6)
  })

  it("a lei e os valores de dispensa não são tarefa do órgão: só viram aviso quando não estão em dia", async () => {
    comPerfil("COORDENADOR")
    comProntidao(prontidaoRecemCriadaApi)
    const { unmount } = renderizar(<ProntidaoDoOrgao />)
    expect(await screen.findByText(/Os valores de dispensa de 2027 ainda não entraram\./)).toBeInTheDocument()
    expect(screen.getByText(/O órgão não precisa fazer nada\./)).toBeInTheDocument()
    expect(screen.queryByRole("listitem", { name: /Lei 14\.133 e|Valores de Dispensa/ })).not.toBeInTheDocument()
    unmount()

    comProntidao(prontidaoCompletaApi)
    renderizar(<ProntidaoDoOrgao />)
    expect(await screen.findAllByText("Tudo pronto.")).toHaveLength(2)
    expect(screen.queryByText(/valores de dispensa/i)).not.toBeInTheDocument()
  })

  it("o servidor vê o mesmo painel, sem atalho, e quem resolve o que falta", async () => {
    comPerfil("SERVIDOR")
    comProntidao(prontidaoRecemCriadaApi)
    renderizar(<ProntidaoDoOrgao />)

    const timbre = await screen.findByRole("listitem", { name: "Timbre" })
    expect(within(timbre).queryByRole("link")).not.toBeInTheDocument()
    expect(within(timbre).getByText("O coordenador do órgão resolve em Timbre.")).toBeInTheDocument()
    // Item opcional não é pendência: ninguém precisa resolver.
    expect(within(cartao("Modelos do Órgão")).queryByText(/O coordenador do órgão resolve/)).not.toBeInTheDocument()
    expect(screen.queryAllByRole("link")).toHaveLength(0)
  })

  it("conferir de novo relê o painel", async () => {
    comPerfil("SERVIDOR")
    const pedidos = comProntidao(prontidaoRecemCriadaApi)
    renderizar(<ProntidaoDoOrgao />)
    await screen.findByText("0 de 6 prontos.")
    const antes = pedidos()
    comProntidao(prontidaoCompletaApi)
    await userEvent.click(screen.getByRole("button", { name: "Conferir de Novo" }))
    expect(await screen.findAllByText("Tudo pronto.")).toHaveLength(2)
    expect(antes).toBe(1)
  })

  it("órgão pronto: todos os itens prontos", async () => {
    comPerfil("COORDENADOR")
    comProntidao(prontidaoCompletaApi)
    renderizar(<ProntidaoDoOrgao />)

    expect(await screen.findAllByText("Tudo pronto.")).toHaveLength(2)
    expect(screen.queryByText("Pendente")).not.toBeInTheDocument()
    // Os seis obrigatórios e os dois opcionais, que também ficam prontos.
    expect(screen.getAllByText("Pronto")).toHaveLength(8)
    const barra = screen.getByRole("progressbar", { name: "Itens obrigatórios prontos" })
    expect(barra).toHaveAttribute("aria-valuenow", "100")
    expect(barra.querySelectorAll('[data-segmento="obrigatorio-feito"]')).toHaveLength(6)
    const dosOpcionais = screen.getByRole("progressbar", { name: "Itens opcionais prontos" })
    expect(dosOpcionais.querySelectorAll('[data-segmento="opcional-feito"]')).toHaveLength(2)
  })

  it("erro ao carregar oferece tentar de novo", async () => {
    comPerfil("COORDENADOR")
    let falhar = true
    servidor.use(
      http.get(`${urlDaApi}/organization-readiness`, () =>
        falhar
          ? HttpResponse.json({ title: "Erro", status: 500, detail: "Falha ao conferir." }, { status: 500 })
          : HttpResponse.json(prontidaoCompletaApi),
      ),
    )
    renderizar(<ProntidaoDoOrgao />)
    const tentar = await screen.findByRole("button", { name: /Tentar/ })
    falhar = false
    await userEvent.click(tentar)
    expect(await screen.findAllByText("Tudo pronto.")).toHaveLength(2)
  })
})

describe("a prontidão no topo dos Padrões do Órgão (§220)", () => {
  it("mostra só o obrigatório que falta; o resto fica a um clique", async () => {
    comProntidao({ ...prontidaoCompletaApi, letterhead: prontidaoRecemCriadaApi.letterhead })
    renderizar(<ProntidaoNosPadroes />)
    expect(await screen.findByText("5 de 6 prontos.")).toBeInTheDocument()
    expect(screen.getAllByRole("listitem")).toHaveLength(1)
    await userEvent.click(within(cartao("Timbre")).getByRole("link", { name: "Abrir Timbre" }))
    expect(window.location.hash).toBe("#timbre")

    await userEvent.click(screen.getByRole("button", { name: "Ver Prontos e Opcionais (7)" }))
    expect(screen.getAllByRole("listitem")).toHaveLength(8)
    expect(screen.getByRole("progressbar", { name: "Itens opcionais prontos" })).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Ocultar Prontos e Opcionais" }))
    expect(screen.getAllByRole("listitem")).toHaveLength(1)
  })

  it("com tudo pronto não lista nada, e conferir de novo relê", async () => {
    comProntidao(prontidaoCompletaApi)
    renderizar(<ProntidaoNosPadroes />)
    expect(await screen.findByText("Tudo pronto.")).toBeInTheDocument()
    expect(screen.queryByRole("listitem")).not.toBeInTheDocument()
    comProntidao(prontidaoRecemCriadaApi)
    await userEvent.click(screen.getByRole("button", { name: "Conferir de Novo" }))
    expect(await screen.findByText("0 de 6 prontos.")).toBeInTheDocument()
    expect(screen.getByRole("list", { name: "Itens obrigatórios pendentes" }).children).toHaveLength(6)
    // Sem nenhum obrigatório pronto, o recolhido traz só os opcionais.
    await userEvent.click(screen.getByRole("button", { name: "Ver Prontos e Opcionais (2)" }))
    expect(screen.queryByRole("list", { name: "Itens obrigatórios prontos" })).not.toBeInTheDocument()
  })

  it("erro ao carregar oferece tentar de novo", async () => {
    servidor.use(http.get(`${urlDaApi}/organization-readiness`, () => HttpResponse.json({ status: 500 }, { status: 500 })))
    renderizar(<ProntidaoNosPadroes />)
    const tentar = await screen.findByRole("button", { name: /Tentar/ })
    comProntidao(prontidaoCompletaApi)
    await userEvent.click(tentar)
    expect(await screen.findByText("Tudo pronto.")).toBeInTheDocument()
  })
})
