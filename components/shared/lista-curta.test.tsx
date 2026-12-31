import { describe, expect, it } from "vitest"

import { BuscaNaLista, useListaCurta, VerTodos } from "@/components/shared/lista-curta"
import { renderizar, screen, userEvent } from "@/lib/teste/renderizar"

function Lista({ total }: { total: number }) {
  const itens = Array.from({ length: total }, (_, i) => (i === total - 1 ? "Açúcar cristal" : `Papel ${i + 1}`))
  const lista = useListaCurta(itens, (item) => item)
  return (
    <>
      <BuscaNaLista lista={lista} rotulo="Buscar item" />
      <ul>
        {lista.visiveis.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
      <VerTodos lista={lista} />
    </>
  )
}
const linhas = () => screen.queryAllByRole("listitem")

describe("a lista curta (§215)", () => {
  it("com até dez itens não muda em nada", () => {
    renderizar(<Lista total={10} />)
    expect(linhas()).toHaveLength(10)
    expect(screen.queryByPlaceholderText("Buscar item")).not.toBeInTheDocument()
    expect(screen.queryByRole("button")).not.toBeInTheDocument()
  })

  it("com mais, mostra dez, diz quantos são e abre todos", async () => {
    renderizar(<Lista total={80} />)
    expect(linhas()).toHaveLength(10)
    expect(screen.getByText(/Mostrando 10 de 80\./)).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Ver Todos" }))
    expect(linhas()).toHaveLength(80)
    await userEvent.click(screen.getByRole("button", { name: "Mostrar Só 10" }))
    expect(linhas()).toHaveLength(10)
  })

  it("a busca acha o que está além dos dez, sem acento, e diz quando não acha", async () => {
    renderizar(<Lista total={80} />)
    const busca = screen.getByPlaceholderText("Buscar item")
    await userEvent.type(busca, "acucar")
    expect(linhas().map((l) => l.textContent)).toEqual(["Açúcar cristal"])
    await userEvent.clear(busca)
    await userEvent.type(busca, "cimento")
    expect(linhas()).toHaveLength(0)
    expect(screen.getByText("Nenhum item com “cimento”.")).toBeInTheDocument()
  })
})
