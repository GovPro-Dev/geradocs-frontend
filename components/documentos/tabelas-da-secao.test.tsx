import { useState } from "react"
import { describe, expect, it, vi } from "vitest"

import { OrientacaoDaIaContexto } from "@/components/documentos/orientacao-da-ia"
import { TabelasDaSecao } from "@/components/documentos/tabelas-da-secao"
import { cleanup, renderizar, screen, userEvent } from "@/lib/teste/renderizar"

/** Campo de texto de verdade, para conferir o que o editor devolve ao texto da seção. */
function ComTexto({ inicial, aoMudar = vi.fn() }: { inicial: string; aoMudar?: (texto: string) => void }) {
  const [texto, setTexto] = useState(inicial)
  return (
    <>
      <textarea aria-label="Texto da seção" value={texto} readOnly />
      <TabelasDaSecao
        texto={texto}
        onChange={(novo) => {
          setTexto(novo)
          aoMudar(novo)
        }}
      />
    </>
  )
}

const campo = () => screen.getByLabelText("Texto da seção") as HTMLTextAreaElement

/** O editor de tabela da seção (§101): grade que devolve ao texto no formato de sempre. */
describe("editor de tabela da seção", () => {
  it("insere uma tabela nova no fim do texto, sem linha em branco (§102)", async () => {
    renderizar(<ComTexto inicial="Texto da seção." />)

    await userEvent.click(screen.getByRole("button", { name: "Inserir tabela" }))
    const cabecalho1 = screen.getByLabelText("Cabeçalho da coluna 1")
    await userEvent.clear(cabecalho1)
    await userEvent.type(cabecalho1, "Item")
    await userEvent.type(screen.getByLabelText("Linha 1, coluna 1"), "Papel A4")
    await userEvent.click(screen.getByRole("button", { name: "Inserir no texto" }))

    expect(campo().value).toBe("Texto da seção.\nItem | Coluna 2 | Coluna 3\nPapel A4 |  | ")
    // De volta à linha compacta, agora com a tabela para editar.
    expect(screen.getByRole("button", { name: "Editar tabela 1" })).toBeInTheDocument()
  })

  it("edita a tabela que já está no texto: acrescenta linha e coluna e tira o que sobra", async () => {
    const aoMudar = vi.fn()
    renderizar(<ComTexto inicial={"Antes.\n\nA | B\n1 | 2\n\nDepois."} aoMudar={aoMudar} />)

    await userEvent.click(screen.getByRole("button", { name: "Editar tabela 1" }))
    expect((screen.getByLabelText("Linha 1, coluna 2") as HTMLInputElement).value).toBe("2")
    await userEvent.click(screen.getByRole("button", { name: "Linha" }))
    await userEvent.type(screen.getByLabelText("Linha 2, coluna 1"), "3")
    await userEvent.click(screen.getByRole("button", { name: "Coluna" }))
    expect((screen.getByLabelText("Cabeçalho da coluna 3") as HTMLInputElement).value).toBe("Coluna 3")
    await userEvent.click(screen.getByRole("button", { name: "Tirar a coluna 3" }))
    await userEvent.click(screen.getByRole("button", { name: "Salvar tabela" }))

    expect(campo().value).toBe("Antes.\n\nA | B\n1 | 2\n3 | \n\nDepois.")
    expect(aoMudar).toHaveBeenCalledTimes(1)

    // Tirar linha só vale enquanto sobra ao menos uma além do cabeçalho.
    await userEvent.click(screen.getByRole("button", { name: "Editar tabela 1" }))
    await userEvent.click(screen.getByRole("button", { name: "Tirar a linha 2" }))
    expect(screen.queryByRole("button", { name: /Tirar a linha/ })).not.toBeInTheDocument()
    // Com duas colunas, não há coluna a tirar: uma coluna só não é tabela.
    expect(screen.queryByRole("button", { name: /Tirar a coluna/ })).not.toBeInTheDocument()
  })

  it("cabeçalho em branco trava a gravação e diz por quê", async () => {
    renderizar(<ComTexto inicial="" />)

    await userEvent.click(screen.getByRole("button", { name: "Inserir tabela" }))
    for (const c of [1, 2, 3]) await userEvent.clear(screen.getByLabelText(`Cabeçalho da coluna ${c}`))

    const inserir = screen.getByRole("button", { name: "Inserir no texto" })
    expect(inserir).toBeDisabled()
    expect(inserir).toHaveAccessibleDescription("Dê nome às colunas no cabeçalho.")
    await userEvent.click(screen.getByRole("button", { name: "Cancelar" }))
    expect(campo().value).toBe("")
  })

  it("excluir pede confirmação, e confirmar tira a tabela do texto", async () => {
    renderizar(<ComTexto inicial={"Antes.\n\nA | B\n1 | 2"} />)

    await userEvent.click(screen.getByRole("button", { name: "Editar tabela 1" }))
    await userEvent.click(screen.getByRole("button", { name: "Excluir tabela" }))
    await userEvent.click(screen.getByRole("button", { name: "Manter" }))
    await userEvent.click(screen.getByRole("button", { name: "Excluir tabela" }))
    await userEvent.click(screen.getByRole("button", { name: "Confirmar" }))

    expect(campo().value).toBe("Antes.")
    expect(screen.queryByRole("button", { name: /Editar tabela/ })).not.toBeInTheDocument()
  })

  it("a tabela nova não oferece excluir, porque ainda não está no texto", async () => {
    renderizar(<ComTexto inicial="" />)

    await userEvent.click(screen.getByRole("button", { name: "Inserir tabela" }))
    expect(screen.queryByRole("button", { name: "Excluir tabela" })).not.toBeInTheDocument()
  })

  describe("notas da minuta (§114)", () => {
    const notas = ["Nota explicativa: adapte ao órgão.", "Indique o fundamento da dispensa."]

    it("ficam recolhidas na mesma linha das ferramentas, à direita, e abrem numa lista compacta", async () => {
      renderizar(
        <OrientacaoDaIaContexto.Provider value={{ texto: "", onTexto: vi.fn(), avisos: [], notasDaMinuta: notas }}>
          <TabelasDaSecao texto="" onChange={vi.fn()} />
        </OrientacaoDaIaContexto.Provider>,
      )

      const botao = screen.getByRole("button", { name: "Notas da AGU (2)" })
      // Mesma linha de "Inserir tabela": não ocupam uma faixa própria.
      expect(botao.closest("div")).toContainElement(screen.getByRole("button", { name: "Inserir tabela" }))
      expect(botao).toHaveAttribute("aria-expanded", "false")
      expect(screen.queryByRole("list", { name: "Notas da AGU" })).not.toBeInTheDocument()

      await userEvent.click(botao)
      expect(botao).toHaveAttribute("aria-expanded", "true")
      const lista = screen.getByRole("list", { name: "Notas da AGU" })
      expect(botao).toHaveAttribute("aria-controls", lista.id)
      expect(screen.getByText("Indique o fundamento da dispensa.")).toBeInTheDocument()

      await userEvent.click(botao)
      expect(screen.queryByRole("list", { name: "Notas da AGU" })).not.toBeInTheDocument()
    })

    it("sem notas, ou fora do editor, não aparecem", () => {
      renderizar(<TabelasDaSecao texto="" onChange={vi.fn()} />)
      expect(screen.queryByRole("button", { name: /Notas da AGU/ })).not.toBeInTheDocument()
    })
  })
})

/** A grade aberta e ainda fora do texto volta depois de atualizar (decisão 150). */
describe("a grade aberta na aba", () => {
  const CHAVE = "tabela:p-1:ETP:3"
  function NoEditor({ chave = CHAVE, inicial }: { chave?: string; inicial: string }) {
    return (
      <OrientacaoDaIaContexto.Provider value={{ texto: "", onTexto: vi.fn(), avisos: [], chaveDasTabelas: chave }}>
        <ComTexto inicial={inicial} />
      </OrientacaoDaIaContexto.Provider>
    )
  }

  it("a tabela em edição volta aberta com o digitado; salvar a leva ao texto e a tira da aba", async () => {
    renderizar(<NoEditor inicial={"Antes.\n\nA | B\n1 | 2"} />)
    await userEvent.click(screen.getByRole("button", { name: "Editar tabela 1" }))
    await userEvent.type(screen.getByLabelText("Linha 1, coluna 2"), "5")
    cleanup()

    renderizar(<NoEditor inicial={"Antes.\n\nA | B\n1 | 2"} />)
    expect(await screen.findByLabelText("Linha 1, coluna 2")).toHaveValue("25")
    expect(screen.getByText("Recuperamos o que você digitou aqui e não salvou.")).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Salvar tabela" }))
    expect(campo().value).toBe("Antes.\n\nA | B\n1 | 25")
    expect(window.sessionStorage.getItem(`geradocs:rascunho:${CHAVE}`)).toBeNull()
  })

  it("descartar fecha a grade; a tabela que saiu do texto volta como nova", async () => {
    renderizar(<NoEditor inicial={"A | B\n1 | 2"} />)
    await userEvent.click(screen.getByRole("button", { name: "Editar tabela 1" }))
    await userEvent.type(screen.getByLabelText("Linha 1, coluna 1"), "0")
    cleanup()

    renderizar(<NoEditor inicial="Sem tabela." />)
    expect(await screen.findByText("Nova tabela")).toBeInTheDocument()
    expect(screen.getByLabelText("Linha 1, coluna 1")).toHaveValue("10")
    await userEvent.click(screen.getByRole("button", { name: "Descartar o recuperado" }))
    expect(screen.queryByText("Nova tabela")).not.toBeInTheDocument()
    expect(window.sessionStorage.getItem(`geradocs:rascunho:${CHAVE}`)).toBeNull()
  })

  it("a grade de uma seção não passa para a outra", async () => {
    const { rerender } = renderizar(<NoEditor inicial={"A | B\n1 | 2"} />)
    await userEvent.click(screen.getByRole("button", { name: "Inserir tabela" }))
    await userEvent.type(screen.getByLabelText("Linha 1, coluna 1"), "x")
    rerender(<NoEditor chave="tabela:p-1:ETP:4" inicial={"A | B\n1 | 2"} />)
    expect(screen.queryByText("Nova tabela")).not.toBeInTheDocument()
    expect(window.sessionStorage.getItem(`geradocs:rascunho:${CHAVE}`)).not.toBeNull()
    expect(window.sessionStorage.getItem("geradocs:rascunho:tabela:p-1:ETP:4")).toBeNull()
  })
})
