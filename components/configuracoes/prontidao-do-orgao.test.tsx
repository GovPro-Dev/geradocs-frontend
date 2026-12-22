import { HttpResponse, http } from "msw"
import { describe, expect, it } from "vitest"

import { ProntidaoDoOrgao } from "@/components/configuracoes/prontidao-do-orgao"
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

    expect(await screen.findByText(/1 de 9 itens prontos\./)).toBeInTheDocument()
    expect(screen.getByText(/Nada aqui impede abrir processo/)).toBeInTheDocument()
    // Um segmento por item: 9 que contam e 2 opcionais em cinza, ainda sem nada.
    const barra = screen.getByRole("progressbar", { name: "Itens da implantação prontos" })
    expect(barra).toHaveAttribute("aria-valuenow", "11")
    expect(barra).toHaveAttribute("aria-valuetext", "1 de 9 obrigatórios; 0 de 2 opcionais, que não contam")
    expect(barra.querySelectorAll('[data-segmento="opcional-falta"]')).toHaveLength(2)
    const decreto = cartao("Decreto que Regulamenta a Lei 14.133")
    expect(within(decreto).getByText("Falta")).toBeInTheDocument()
    expect(within(decreto).getByText("Nenhum decreto do acervo diz que regulamenta a Lei 14.133.")).toBeInTheDocument()
    expect(within(decreto).getByText(/a IA não cita a norma do município/)).toBeInTheDocument()
    expect(within(decreto).getByRole("link", { name: "Abrir Normas" })).toHaveAttribute(
      "href",
      "/configuracoes/orgao#normas",
    )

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
    expect(within(cartao("Normas com Texto")).getByText("Atenção")).toBeInTheDocument()
    expect(within(cartao("Modelos do Órgão")).getByText("Opcional")).toBeInTheDocument()
    // O que a própria plataforma mantém não tem atalho.
    expect(within(cartao("Lei 14.133 e Decreto de Valores")).queryByRole("link")).not.toBeInTheDocument()
    expect(within(cartao("Lei 14.133 e Decreto de Valores")).getByText("Pronto")).toBeInTheDocument()
  })

  it("o servidor vê o mesmo painel, sem atalho, e quem resolve o que falta", async () => {
    comPerfil("SERVIDOR")
    comProntidao(prontidaoRecemCriadaApi)
    renderizar(<ProntidaoDoOrgao />)

    const timbre = await screen.findByRole("listitem", { name: "Timbre com Brasão" })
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
    await screen.findByText(/1 de 9 itens prontos\./)
    const antes = pedidos()
    comProntidao(prontidaoCompletaApi)
    await userEvent.click(screen.getByRole("button", { name: "Conferir de Novo" }))
    expect(await screen.findByText(/Todos os itens prontos\./)).toBeInTheDocument()
    expect(antes).toBe(1)
  })

  it("órgão pronto: todos os itens prontos", async () => {
    comPerfil("COORDENADOR")
    comProntidao(prontidaoCompletaApi)
    renderizar(<ProntidaoDoOrgao />)

    expect(await screen.findByText(/Todos os itens prontos\./)).toBeInTheDocument()
    expect(screen.queryByText("Falta")).not.toBeInTheDocument()
    expect(screen.queryByText("Atenção")).not.toBeInTheDocument()
    expect(screen.getAllByText("Pronto")).toHaveLength(9)
    // Modelos e jurisprudência cadastrados: os opcionais ficam em cinza escuro, sem mudar os 100%.
    const barra = screen.getByRole("progressbar", { name: "Itens da implantação prontos" })
    expect(barra).toHaveAttribute("aria-valuenow", "100")
    expect(barra.querySelectorAll('[data-segmento="obrigatorio-feito"]')).toHaveLength(9)
    expect(barra.querySelectorAll('[data-segmento="opcional-feito"]')).toHaveLength(2)
    expect(screen.getAllByText("Opcional")).toHaveLength(2)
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
    expect(await screen.findByText(/Todos os itens prontos\./)).toBeInTheDocument()
  })
})
