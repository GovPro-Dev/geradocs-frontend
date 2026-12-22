import { describe, expect, it, vi } from "vitest"

import { Redirecionar } from "@/components/layout/redirecionar"
import { render } from "@/lib/teste/renderizar"

const replace = vi.fn()
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }))

describe("Redirecionar", () => {
  it("troca o endereço antigo pelo novo, sem deixar o antigo no histórico", () => {
    const { container } = render(<Redirecionar para="/configuracoes/orgao#normas" />)
    expect(replace).toHaveBeenCalledExactlyOnceWith("/configuracoes/orgao#normas")
    expect(container).toBeEmptyDOMElement()
  })
})
