import { describe, expect, it } from "vitest"

import { ProgressoDosObrigatorios, segmentosDasContagens } from "@/components/processos/progresso-dos-obrigatorios"
import { renderizar, screen } from "@/lib/teste/renderizar"
import type { Processo } from "@/lib/types"

const processo = (extra: Partial<Processo>) => ({ id: "p1", ...extra }) as Processo

describe("ProgressoDosObrigatorios", () => {
  it("lista e painel: a barra sai das contagens, com os opcionais em cinza", () => {
    renderizar(
      <ProgressoDosObrigatorios
        processo={processo({ obrigatorios: { total: 3, concluidos: 1 }, opcionais: { total: 2, concluidos: 1 } })}
        barra
      />,
    )
    expect(screen.getByText(/1 de 3 obrigatórios/)).toBeInTheDocument()
    expect(screen.getByText(/1 de 2 opcionais/)).toBeInTheDocument()
    const barra = screen.getByRole("progressbar", { name: "Documentos do processo concluídos" })
    expect(barra).toHaveAttribute("aria-valuenow", "33")
    expect(Array.from(barra.querySelectorAll("[data-segmento]")).map((s) => s.getAttribute("data-segmento"))).toEqual([
      "obrigatorio-feito",
      "obrigatorio-falta",
      "obrigatorio-falta",
      "opcional-feito",
      "opcional-falta",
    ])
  })

  it("a barra acompanha o texto; na tabela, os dois ocupam a célula", () => {
    const comContagens = processo({ obrigatorios: { total: 3, concluidos: 3 }, opcionais: { total: 3, concluidos: 1 } })
    const { rerender } = renderizar(<ProgressoDosObrigatorios processo={comContagens} barra />)
    const barra = () => screen.getByRole("progressbar", { name: "Documentos do processo concluídos" })
    expect(barra()).toHaveClass("w-full")
    expect(barra().parentElement).toHaveClass("inline-flex")
    expect(barra().parentElement).not.toHaveClass("w-full")
    rerender(<ProgressoDosObrigatorios processo={comContagens} barra larguraToda />)
    expect(barra()).toHaveClass("w-full")
    expect(barra().parentElement).toHaveClass("flex", "w-full")
    expect(barra().parentElement).not.toHaveClass("inline-flex")
  })

  it("quadro do processo: os segmentos com o nome de cada documento", () => {
    renderizar(
      <ProgressoDosObrigatorios
        processo={processo({ obrigatorios: { total: 1, concluidos: 0 } })}
        barra
        documentos={[
          { rotulo: "Termo de Referência", obrigatorio: true, feito: true },
          { rotulo: "Contrato", obrigatorio: false, feito: false },
        ]}
      />,
    )
    // O quadro sabe mais que a contagem da API, e vale o que ele sabe.
    expect(screen.getByText(/1 de 1 obrigatório/)).toBeInTheDocument()
    expect(screen.getByText(/0 de 1 opcional/)).toBeInTheDocument()
    expect(screen.getByTitle("Contrato: falta (opcional)")).toBeInTheDocument()
  })

  it("sem a barra, só os obrigatórios; sem obrigatórios, nada", () => {
    const { container, rerender } = renderizar(
      <ProgressoDosObrigatorios processo={processo({ obrigatorios: { total: 2, concluidos: 2 }, opcionais: { total: 1, concluidos: 0 } })} />,
    )
    expect(screen.getByText("2 de 2 obrigatórios")).toBeInTheDocument()
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument()
    rerender(<ProgressoDosObrigatorios processo={processo({})} barra />)
    expect(container).toBeEmptyDOMElement()
  })

  it("das contagens: os feitos primeiro em cada grupo", () => {
    expect(segmentosDasContagens(processo({ obrigatorios: { total: 2, concluidos: 1 } }))).toEqual([
      { obrigatorio: true, feito: true },
      { obrigatorio: true, feito: false },
    ])
    expect(segmentosDasContagens(processo({}))).toEqual([])
  })
})
