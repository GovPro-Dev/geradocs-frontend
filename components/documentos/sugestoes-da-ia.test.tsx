import { describe, expect, it, vi } from "vitest"

import { SugestoesDaIa } from "@/components/documentos/sugestoes-da-ia"
import { renderizar, screen, userEvent } from "@/lib/teste/renderizar"

describe("painel das sugestões da IA (ADR 188)", () => {
  it("lista cada sugestão com Localizar e Conferi, e cada botão diz de qual trecho é", async () => {
    const localizar = vi.fn()
    const conferir = vi.fn()
    renderizar(
      <SugestoesDaIa sugestoes={["150 mesas.", "300 cadeiras."]} onLocalizar={localizar} onConferir={conferir} />,
    )

    expect(screen.getByRole("heading", { name: "2 Sugestões da IA para Conferir" })).toBeVisible()
    const conferi = screen.getAllByRole("button", { name: "Conferi" })
    expect(conferi[1]).toHaveAccessibleDescription("300 cadeiras.")

    await userEvent.click(conferi[1]!)
    await userEvent.click(screen.getAllByRole("button", { name: "Localizar" })[0]!)

    expect(conferir).toHaveBeenCalledWith("300 cadeiras.")
    expect(localizar).toHaveBeenCalledWith("150 mesas.")
  })

  it("sem sugestão não mostra nada, e só leitura não confere", () => {
    const { container } = renderizar(<SugestoesDaIa sugestoes={[]} onLocalizar={vi.fn()} onConferir={vi.fn()} />)
    expect(container).toBeEmptyDOMElement()

    renderizar(<SugestoesDaIa sugestoes={["150 mesas."]} onLocalizar={vi.fn()} onConferir={vi.fn()} somenteLeitura />)
    expect(screen.getByRole("heading", { name: "1 Sugestão da IA para Conferir" })).toBeVisible()
    expect(screen.queryByRole("button", { name: "Conferi" })).not.toBeInTheDocument()
  })
})
