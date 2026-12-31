import { useState } from "react"
import { describe, expect, it, vi } from "vitest"

import { CampoDaSecao } from "@/components/documentos/campo-da-secao"
import { SugestoesDaSecao } from "@/components/documentos/conferencia-no-texto"
import { sugestoesPendentes } from "@/lib/documentos/sugestoes-da-ia"
import { renderizar, screen, userEvent, within } from "@/lib/teste/renderizar"

const TEXTO = "São 150 mesas. O prazo é de 30 dias. São 300 cadeiras."

function mostrar(propostas: string[], conferir = vi.fn()) {
  function Editor() {
    const [texto, setTexto] = useState(TEXTO)
    const [conferidas, setConferidas] = useState<string[]>([])
    return (
      <SugestoesDaSecao.Provider
        value={{
          sugestoes: sugestoesPendentes(propostas, texto, conferidas),
          onConferir: (sugestao) => {
            conferir(sugestao)
            setConferidas((antes) => [...antes, sugestao])
          },
        }}
      >
        <CampoDaSecao texto={texto} onChange={setTexto} rows={6} ariaLabel="Seção" />
      </SugestoesDaSecao.Provider>
    )
  }
  renderizar(<Editor />)
  return { conferir, campo: screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Seção" }) }
}

const barra = () => screen.getByRole("group", { name: "Conferência dos trechos da IA" })
const marcados = () => Array.from(screen.getByTestId("marcas-no-texto").querySelectorAll("mark")).map((m) => m.textContent)

describe("conferência no próprio texto (decisão 216)", () => {
  it("marca os trechos, diz quantos faltam e leva de um ao outro", async () => {
    mostrar(["São 300 cadeiras.", "São 150 mesas."])
    expect(barra()).toHaveTextContent("2 trechos propostos pela IA para conferir, marcados no texto.")
    expect(marcados()).toEqual(["São 150 mesas.", "São 300 cadeiras."])

    await userEvent.click(within(barra()).getByRole("button", { name: "Conferir" }))
    expect(barra()).toHaveTextContent("Trecho 1 de 2")
    await userEvent.click(within(barra()).getByRole("button", { name: "Próximo" }))
    expect(barra()).toHaveTextContent("Trecho 2 de 2")
    await userEvent.click(within(barra()).getByRole("button", { name: "Próximo" }))
    expect(barra()).toHaveTextContent("Trecho 1 de 2")
  })

  it("Está Certo confere só o trecho da vez e segue para o próximo; no último, volta ao texto", async () => {
    const { conferir, campo } = mostrar(["São 150 mesas.", "São 300 cadeiras."])
    await userEvent.click(screen.getByRole("button", { name: "Conferir" }))
    await userEvent.click(screen.getByRole("button", { name: "Está Certo" }))
    expect(conferir.mock.calls).toEqual([["São 150 mesas."]])
    expect(barra()).toHaveTextContent("Trecho 1 de 1")
    expect(marcados()).toEqual(["São 300 cadeiras."])
    expect(screen.queryByRole("button", { name: "Próximo" })).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole("button", { name: "Está Certo" }))
    expect(screen.queryByRole("group", { name: "Conferência dos trechos da IA" })).not.toBeInTheDocument()
    expect(campo).toHaveFocus()
    expect(campo).toHaveValue(TEXTO)
  })

  it("Corrigir seleciona o trecho no campo, e o que se escreve ali conta como conferido", async () => {
    const { conferir, campo } = mostrar(["São 300 cadeiras."])
    await userEvent.click(screen.getByRole("button", { name: "Conferir" }))
    await userEvent.click(screen.getByRole("button", { name: "Corrigir" }))
    expect(campo).toHaveFocus()
    expect(TEXTO.slice(campo.selectionStart, campo.selectionEnd)).toBe("São 300 cadeiras.")
    await userEvent.keyboard("São 320 cadeiras.")
    expect(campo).toHaveValue("São 150 mesas. O prazo é de 30 dias. São 320 cadeiras.")
    expect(screen.queryByRole("group", { name: "Conferência dos trechos da IA" })).not.toBeInTheDocument()
    expect(conferir).not.toHaveBeenCalled()
  })

  it("clicar num trecho marcado o torna o da vez", async () => {
    const { campo } = mostrar(["São 150 mesas.", "São 300 cadeiras."])
    const onde = TEXTO.indexOf("300 cadeiras")
    await userEvent.pointer({ target: campo, offset: onde, keys: "[MouseLeft]" })
    expect(barra()).toHaveTextContent("Trecho 2 de 2")
  })

  it("sem sugestão, ou fora do editor, é só o campo", () => {
    mostrar([])
    expect(screen.queryByTestId("marcas-no-texto")).not.toBeInTheDocument()
    renderizar(<CampoDaSecao texto="Livre." onChange={vi.fn()} rows={6} ariaLabel="Fora" />)
    expect(screen.getByRole("textbox", { name: "Fora" })).toHaveValue("Livre.")
  })
})
