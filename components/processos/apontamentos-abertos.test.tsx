import { describe, expect, it } from "vitest"

import { ApontamentosAbertos } from "@/components/processos/apontamentos-abertos"
import { renderizar, screen } from "@/lib/teste/renderizar"

/** A contagem de apontamentos abertos no painel e na lista de processos (ADR-120). */
describe("apontamentos abertos do processo", () => {
  it("sem contagem ou sem aberto, nada aparece", () => {
    const { container } = renderizar(<ApontamentosAbertos processo={{}} />)
    expect(container).toBeEmptyDOMElement()

    renderizar(<ApontamentosAbertos processo={{ apontamentosAbertos: { total: 0, condicionantes: 0 } }} />)
    expect(screen.queryByText(/apontamento/)).not.toBeInTheDocument()
  })

  it("conta no singular e no plural", () => {
    renderizar(<ApontamentosAbertos processo={{ apontamentosAbertos: { total: 1, condicionantes: 0 } }} />)
    renderizar(<ApontamentosAbertos processo={{ apontamentosAbertos: { total: 3, condicionantes: 0 } }} />)

    expect(screen.getByText("1 apontamento aberto")).toBeInTheDocument()
    expect(screen.getByText("3 apontamentos abertos")).toBeInTheDocument()
  })

  it("em destaque, dizendo quantos condicionam o seguimento", () => {
    renderizar(<ApontamentosAbertos processo={{ apontamentosAbertos: { total: 2, condicionantes: 1 } }} />)
    renderizar(<ApontamentosAbertos processo={{ apontamentosAbertos: { total: 4, condicionantes: 2 } }} />)

    expect(screen.getByText("2 apontamentos abertos · 1 condiciona")).toHaveClass("text-tint-violet-fg")
    expect(screen.getByText("4 apontamentos abertos · 2 condicionam")).toBeInTheDocument()
  })
})
