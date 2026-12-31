import { afterEach, describe, expect, it, vi } from "vitest"

import { BlocoRecolhivel, PendenciaDoBloco } from "@/components/shared/bloco-recolhivel"
import { SomenteLeitura } from "@/components/shared/somente-leitura"
import { useAbrirComRascunho, useAbrirOQueTemRascunho } from "@/lib/navegador/rascunho-local"
import { act, renderizar, screen, userEvent } from "@/lib/teste/renderizar"

const botao = () => screen.getByRole("button", { name: "Demanda" })
const conteudo = () => screen.getByText("Conteúdo")

afterEach(() => {
  window.location.hash = ""
  sessionStorage.clear()
})

describe("o bloco recolhido (§215)", () => {
  it("nasce fechado com o resumo na linha, e o conteúdo continua montado", async () => {
    renderizar(
      <BlocoRecolhivel titulo="Demanda" resumo="1 DFD, 80 itens">
        <p>Conteúdo</p>
        <input aria-label="Nota" />
      </BlocoRecolhivel>,
    )
    expect(screen.getByText("1 DFD, 80 itens")).toBeVisible()
    expect(botao()).toHaveAttribute("aria-expanded", "false")
    expect(conteudo()).not.toBeVisible()

    await userEvent.click(botao())
    expect(conteudo()).toBeVisible()
    await userEvent.type(screen.getByLabelText("Nota"), "digitado")
    // Fechar e abrir de novo não perde o que foi digitado.
    await userEvent.click(botao())
    expect(conteudo()).not.toBeVisible()
    await userEvent.click(botao())
    expect(screen.getByLabelText("Nota")).toHaveValue("digitado")
  })

  it("a pendência abre sozinha, e resolver não fecha", () => {
    const tela = (pendente: boolean) => (
      <BlocoRecolhivel titulo="Demanda" resumo="resumo">
        <PendenciaDoBloco quando={pendente} />
        <p>Conteúdo</p>
      </BlocoRecolhivel>
    )
    const { rerender } = renderizar(tela(false))
    expect(conteudo()).not.toBeVisible()
    rerender(tela(true))
    expect(conteudo()).toBeVisible()
    rerender(tela(false))
    expect(conteudo()).toBeVisible()
  })

  it("no processo encerrado a pendência não abre: não há o que resolver", () => {
    renderizar(
      <SomenteLeitura value>
        <BlocoRecolhivel titulo="Demanda" resumo="resumo">
          <PendenciaDoBloco />
          <p>Conteúdo</p>
        </BlocoRecolhivel>
      </SomenteLeitura>,
    )
    expect(conteudo()).not.toBeVisible()
  })

  it("o link com a âncora chega com o bloco aberto, também com a tela já aberta", () => {
    Element.prototype.scrollIntoView = vi.fn()
    renderizar(
      <BlocoRecolhivel titulo="Demanda" resumo="resumo" ancora="demanda">
        <p>Conteúdo</p>
      </BlocoRecolhivel>,
    )
    expect(conteudo()).not.toBeVisible()
    act(() => {
      window.location.hash = "outra"
      window.dispatchEvent(new HashChangeEvent("hashchange"))
    })
    expect(conteudo()).not.toBeVisible()
    act(() => {
      window.location.hash = "demanda"
      window.dispatchEvent(new HashChangeEvent("hashchange"))
    })
    expect(conteudo()).toBeVisible()
  })

  it("a ação da linha abre o bloco, e a edição em curso não deixa esconder", async () => {
    const tela = (editando: boolean) => (
      <BlocoRecolhivel
        titulo="Demanda"
        resumo="resumo"
        abrir={editando}
        acao={(abrir) => <button onClick={abrir}>Anexar</button>}
      >
        <p>Conteúdo</p>
      </BlocoRecolhivel>
    )
    const { rerender } = renderizar(tela(true))
    await userEvent.click(botao())
    expect(conteudo()).toBeVisible()
    rerender(tela(false))
    // Terminada a edição, segue aberto até a pessoa fechar.
    expect(conteudo()).toBeVisible()
    await userEvent.click(botao())
    expect(conteudo()).not.toBeVisible()
    await userEvent.click(screen.getByRole("button", { name: "Anexar" }))
    expect(conteudo()).toBeVisible()
  })

  it("o rascunho recuperado da aba abre o bloco dele", () => {
    sessionStorage.setItem("geradocs:rascunho:nota", JSON.stringify({ base: "{}", valores: { texto: "a" } }))
    const abriu = vi.fn()
    function Formulario() {
      useAbrirComRascunho("nota", abriu)
      return <p>Conteúdo</p>
    }
    renderizar(
      <BlocoRecolhivel titulo="Demanda" resumo="resumo">
        <Formulario />
      </BlocoRecolhivel>,
    )
    expect(abriu).toHaveBeenCalled()
    expect(conteudo()).toBeVisible()
  })

  it("o rascunho de um item da lista também abre", () => {
    sessionStorage.setItem("geradocs:rascunho:item:2", JSON.stringify({ base: "{}", valores: { texto: "a" } }))
    const abriu = vi.fn()
    const itens = [1, 2]
    function Lista() {
      useAbrirOQueTemRascunho(itens, (n) => `item:${n}`, abriu)
      return <p>Conteúdo</p>
    }
    renderizar(
      <BlocoRecolhivel titulo="Demanda" resumo="resumo">
        <Lista />
      </BlocoRecolhivel>,
    )
    expect(abriu).toHaveBeenCalledWith(2)
    expect(conteudo()).toBeVisible()
  })
})
