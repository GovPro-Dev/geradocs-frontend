import { describe, expect, it } from "vitest"

import { ArquivamentoSugerido } from "@/components/processos/arquivamento-sugerido"
import { renderizar, screen } from "@/lib/teste/renderizar"

/** A situação "arquivamento sugerido" no painel, na lista e na capa do processo (ADR-123). */
describe("arquivamento sugerido", () => {
  it("sem despacho de sugestão, nada aparece", () => {
    const { container } = renderizar(<ArquivamentoSugerido processo={{}} />)
    expect(container).toBeEmptyDOMElement()
  })

  it("na lista, curto, com a data no título; na capa, com a data", () => {
    renderizar(<ArquivamentoSugerido processo={{ arquivamentoSugeridoEm: "2026-12-17T13:45:00Z" }} />)
    renderizar(<ArquivamentoSugerido processo={{ arquivamentoSugeridoEm: "2026-12-17T13:45:00Z" }} comData />)

    const curta = screen.getByText("Arquivamento sugerido")
    expect(curta).toHaveClass("text-tint-danger-fg")
    expect(curta.parentElement).toHaveAttribute("title", "Despacho de sugestão de arquivamento desde 17/12/2026")
    expect(screen.getByText("Arquivamento sugerido em 17/12/2026")).toBeInTheDocument()
  })
})
