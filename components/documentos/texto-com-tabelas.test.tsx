import { describe, expect, it } from "vitest"

import { PreviaDoDocumento } from "@/components/documentos/previa-do-documento"
import { TextoComTabelas } from "@/components/documentos/texto-com-tabelas"
import { renderizar, screen, within } from "@/lib/teste/renderizar"

/** A tabela do texto aparece como tabela na tela, no desenho do PDF (§100). */
describe("texto com tabelas", () => {
  it("a linha da minuta com barras vira tabela, com cabeçalho, número à direita e total em negrito", () => {
    renderizar(
      <TextoComTabelas
        texto={
          "As quantidades:\nItem | Secretaria | Quantidade\nPapel A4 | Educação | 120\nTotal |  | 120\n\nFim da memória."
        }
      />,
    )

    const tabela = screen.getByRole("table")
    expect(
      within(tabela)
        .getAllByRole("columnheader")
        .map((th) => th.textContent),
    ).toEqual(["Item", "Secretaria", "Quantidade"])
    expect(within(tabela).getByText("Educação")).toBeInTheDocument()
    expect(within(tabela).getAllByText("120")[0]).toHaveClass("text-right")
    expect(within(tabela).getByText("Total").closest("tr")).toHaveClass("font-semibold")
    // Nenhuma barra sobra no texto.
    expect(screen.queryByText(/\|/)).not.toBeInTheDocument()
    expect(screen.getByText("As quantidades:")).toBeInTheDocument()
    expect(screen.getByText("Fim da memória.")).toBeInTheDocument()
  })

  it("o traço aparece como tópico, e a alínea guarda a letra (§208)", () => {
    renderizar(<TextoComTabelas texto={"- cadeiras\na) mesas"} />)
    expect(screen.getByText("•")).toBeInTheDocument()
    expect(screen.getByText("cadeiras")).toBeInTheDocument()
    expect(screen.getByText("a)")).toBeInTheDocument()
    expect(screen.queryByText(/^- /)).not.toBeInTheDocument()
  })

  it("cada linha é um parágrafo, e a linha em branco não abre espaço (§102)", () => {
    const { container } = renderizar(<TextoComTabelas texto={"Primeira linha.\n\n  \nSegunda linha.\n"} />)

    expect(screen.queryByRole("table")).not.toBeInTheDocument()
    expect([...container.querySelectorAll("p")].map((p) => p.textContent)).toEqual([
      "Primeira linha.",
      "Segunda linha.",
    ])
  })

  it("o parágrafo quebra a palavra longa, como o código SHA-256 do anexo dos comprovantes (§173)", () => {
    const codigo = "c4ce29ff35f2b392f33adf3ad83fb828feecc009ecf51cf6dbfb7f71190539af"
    renderizar(<TextoComTabelas texto={`SHA-256: ${codigo}`} />)

    expect(screen.getByText(`SHA-256: ${codigo}`)).toHaveClass("break-words", "min-w-0")
  })

  it("a prévia do documento desenha a tabela da seção", () => {
    renderizar(
      <PreviaDoDocumento
        blocos={[
          {
            id: "1",
            titulo: "Estimativa das quantidades",
            texto: "Item | Unidade | Total\nPapel A4 | resma | 150",
            dispensada: false,
          },
        ]}
      />,
    )

    expect(screen.getByRole("table")).toBeInTheDocument()
    expect(screen.getByRole("columnheader", { name: "Unidade" })).toBeInTheDocument()
  })
})
