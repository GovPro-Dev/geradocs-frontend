import { globSync, readFileSync } from "node:fs"

import { describe, expect, it } from "vitest"

import { Lista } from "@/components/shared/lista"
import { renderizar, screen } from "@/lib/teste/renderizar"

describe("Lista", () => {
  it("reúne os itens num cartão só, com o nome para o leitor de tela", () => {
    renderizar(
      <Lista rotulo="Peças">
        <li>Parecer</li>
        <li>Despacho</li>
      </Lista>,
    )
    const lista = screen.getByRole("list", { name: "Peças" })
    expect(lista).toHaveClass("rounded-card", "divide-y")
    expect(screen.getAllByRole("listitem")).toHaveLength(2)
  })

  it("dentro de outro cartão, a moldura é menor; em ordem, é uma lista numerada", () => {
    renderizar(
      <Lista como="ol" dentro className="mt-3">
        <li>Primeira</li>
      </Lista>,
    )
    const lista = screen.getByRole("list")
    expect(lista.tagName).toBe("OL")
    expect(lista).toHaveClass("rounded-lg", "mt-3")
    expect(lista).not.toHaveClass("rounded-card")
  })

  it("nenhuma tela do sistema volta a pôr cada item de lista no seu próprio cartão (§163)", () => {
    const telas = globSync(["app/(app)/**/*.tsx", "components/**/*.tsx"]).filter(
      (caminho) => !/\.test\.tsx$|components\/(landing|onboarding)\//.test(caminho),
    )
    expect(telas.length).toBeGreaterThan(100)
    const comMoldura = telas.filter((caminho) =>
      /<li\b[^>]*className="[^"]*\brounded-(md|lg|xl|card)\b[^"]*\bborder border-/.test(readFileSync(caminho, "utf8")),
    )
    expect(comMoldura).toEqual([])
  })
})
