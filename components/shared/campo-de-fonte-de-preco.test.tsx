import { useState } from "react"
import { describe, expect, it } from "vitest"

import { CampoDeFonteDePreco } from "@/components/shared/campo-de-fonte-de-preco"
import { renderizar, screen, userEvent } from "@/lib/teste/renderizar"

const PAINEL = "Painel de Preços do Governo Federal (Compras.gov.br)"

/** O campo com o estado de quem o usa; `externa` troca a fonte como o servidor trocaria. */
function Campo({ inicial }: { inicial: string }) {
  const [fonte, setFonte] = useState(inicial)
  return (
    <>
      <CampoDeFonteDePreco value={fonte} onChange={setFonte} />
      <button type="button" onClick={() => setFonte(PAINEL)}>
        Fonte da lista gravada em outra aba
      </button>
      <output aria-label="Fonte atual">{fonte}</output>
    </>
  )
}

const livre = () => screen.queryByRole("textbox", { name: "Fonte de pesquisa de preços: informe qual" })

describe("fonte de preço digitada", () => {
  it("apagar o texto todo da fonte gravada não fecha o campo", async () => {
    renderizar(<Campo inicial="Consórcio intermunicipal" />)

    await userEvent.clear(livre()!)
    expect(livre()).toHaveValue("")
    expect(screen.getByRole("button", { name: /^Fonte de pesquisa de preços/ })).toHaveTextContent("Outra (informar)")

    await userEvent.type(livre()!, "Tabela estadual")
    expect(screen.getByRole("status", { name: "Fonte atual" })).toHaveTextContent("Tabela estadual")
  })

  it("apagar o que foi digitado depois de escolher Outra também não fecha", async () => {
    renderizar(<Campo inicial="" />)
    expect(livre()).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole("button", { name: /^Fonte de pesquisa de preços/ }))
    await userEvent.click(screen.getByRole("option", { name: "Outra (informar)" }))
    await userEvent.type(livre()!, "Consórcio")
    await userEvent.clear(livre()!)

    expect(livre()).toHaveValue("")
  })

  it("escolher uma fonte da lista fecha o campo", async () => {
    renderizar(<Campo inicial="Consórcio intermunicipal" />)

    await userEvent.click(screen.getByRole("button", { name: /^Fonte de pesquisa de preços/ }))
    await userEvent.click(screen.getByRole("option", { name: new RegExp(`^${PAINEL.replace(/[()]/g, "\\$&")}`) }))

    expect(livre()).not.toBeInTheDocument()
    expect(screen.getByRole("status", { name: "Fonte atual" })).toHaveTextContent(PAINEL)
  })

  it("a fonte da lista que chega de fora fecha o campo", async () => {
    renderizar(<Campo inicial="Consórcio intermunicipal" />)

    await userEvent.click(screen.getByRole("button", { name: "Fonte da lista gravada em outra aba" }))

    expect(livre()).not.toBeInTheDocument()
  })
})
