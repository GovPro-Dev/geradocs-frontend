import { HttpResponse, http } from "msw"
import { describe, expect, it } from "vitest"

import { TetoDeIa } from "@/components/admin/teto-de-ia"
import { urlDaApi } from "@/lib/teste/handlers"
import { renderizar, screen } from "@/lib/teste/renderizar"
import { servidor } from "@/lib/teste/servidor-msw"

/**
 * O teto mensal de IA na tela das entidades (ADR-064).
 *
 * <p>Entidade sem teto não consegue gerar com IA, e só o
 * Editar da entidade resolve isso; então o estado "sem teto" diz o que acontece, e não é um
 * traço.
 */
const ENTIDADE = "615aa89a-215e-4591-add9-0264c0b4639e"

function comTeto(corpo: Record<string, unknown>) {
  servidor.use(http.get(`${urlDaApi}/organizations/${ENTIDADE}/ai-budget`, () => HttpResponse.json(corpo)))
}

describe("teto de IA da entidade", () => {
  it("sem teto, diz que a IA fica indisponível até definir", async () => {
    comTeto({ spentAmount: 0, defined: false, available: false })
    renderizar(<TetoDeIa entidadeId={ENTIDADE} />)

    expect(await screen.findByText("Sem teto")).toBeInTheDocument()
    expect(screen.getByText(/indisponível até definir/)).toBeInTheDocument()
  })

  it("com teto, mostra o valor por mês e o gasto, em reais", async () => {
    comTeto({ period: "2026-11", limitAmount: 25.5, spentAmount: 3, remainingAmount: 22.5, defined: true, available: true })
    renderizar(<TetoDeIa entidadeId={ENTIDADE} />)

    expect(await screen.findByText("R$ 25,50")).toBeInTheDocument()
    expect(screen.getByText("gasto R$ 3,00 neste mês")).toBeInTheDocument()
    expect(screen.queryByText("Esgotado")).not.toBeInTheDocument()
  })

  it("teto consumido aparece como esgotado", async () => {
    comTeto({ period: "2026-11", limitAmount: 10, spentAmount: 10, remainingAmount: 0, defined: true, available: false })
    renderizar(<TetoDeIa entidadeId={ENTIDADE} />)

    expect(await screen.findByText("Esgotado")).toBeInTheDocument()
  })

  it("teto zero aparece como desligada, e não como esgotada", async () => {
    comTeto({ period: "2026-11", limitAmount: 0, spentAmount: 0, remainingAmount: 0, defined: true, available: false })
    renderizar(<TetoDeIa entidadeId={ENTIDADE} />)

    expect(await screen.findByText("Desligada")).toBeInTheDocument()
    expect(screen.queryByText("Esgotado")).not.toBeInTheDocument()
  })

  it("sem a leitura do teto, diz que está indisponível", async () => {
    servidor.use(
      http.get(`${urlDaApi}/organizations/${ENTIDADE}/ai-budget`, () => HttpResponse.json({ detail: "Falhou." }, { status: 500 })),
    )
    renderizar(<TetoDeIa entidadeId={ENTIDADE} />)

    expect(await screen.findByText("Indisponível")).toBeInTheDocument()
  })
})
