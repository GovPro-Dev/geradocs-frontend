import { describe, expect, it } from "vitest"

import { ProgressoSegmentado } from "@/components/ui"
import { renderizar, screen } from "@/lib/teste/renderizar"

const segmentosDe = (barra: HTMLElement) =>
  Array.from(barra.querySelectorAll("[data-segmento]")).map((s) => s.getAttribute("data-segmento"))

describe("ProgressoSegmentado", () => {
  it("um segmento por item: obrigatórios primeiro, o percentual só deles", () => {
    renderizar(
      <ProgressoSegmentado
        rotulo="Documentos"
        segmentos={[
          { rotulo: "Cotação", obrigatorio: false, feito: true },
          { rotulo: "ETP", obrigatorio: true, feito: true },
          { rotulo: "Mapa", obrigatorio: false, feito: false },
          { rotulo: "TR", obrigatorio: true, feito: false },
        ]}
      />,
    )
    const barra = screen.getByRole("progressbar", { name: "Documentos" })
    expect(barra).toHaveAttribute("aria-valuenow", "50")
    expect(barra).toHaveAttribute("aria-valuetext", "1 de 2 obrigatórios; 1 de 2 opcionais, que não contam")
    expect(segmentosDe(barra)).toEqual(["obrigatorio-feito", "obrigatorio-falta", "opcional-feito", "opcional-falta"])
    const [etp, tr, cotacao, mapa] = Array.from(barra.querySelectorAll("[data-segmento]"))
    expect(etp).toHaveAttribute("title", "ETP: pronto")
    expect(etp).toHaveClass("bg-royal")
    expect(tr).toHaveClass("bg-royal/25")
    expect(cotacao).toHaveAttribute("title", "Cotação: pronto (opcional)")
    expect(cotacao).toHaveClass("bg-slate", "ml-1")
    expect(mapa).toHaveAttribute("title", "Mapa: falta (opcional)")
    expect(mapa).toHaveClass("bg-border")
    expect(mapa).not.toHaveClass("ml-1")
  })

  it("no singular, sem opcionais e sem nome nos segmentos", () => {
    renderizar(<ProgressoSegmentado rotulo="Um" segmentos={[{ obrigatorio: true, feito: false }]} largura="w-full" />)
    const barra = screen.getByRole("progressbar", { name: "Um" })
    expect(barra).toHaveAttribute("aria-valuetext", "0 de 1 obrigatório")
    expect(barra).toHaveAttribute("aria-valuenow", "0")
    expect(barra).toHaveClass("w-full")
    expect(barra.querySelector("[data-segmento]")).not.toHaveAttribute("title")
  })

  it("só opcionais: a barra conta os próprios, em cinza, e o primeiro não ganha respiro", () => {
    renderizar(
      <ProgressoSegmentado
        rotulo="Opcionais"
        segmentos={[
          { rotulo: "Mapa", obrigatorio: false, feito: true },
          { rotulo: "Cotação", obrigatorio: false, feito: false },
        ]}
      />,
    )
    const barra = screen.getByRole("progressbar", { name: "Opcionais" })
    expect(barra).toHaveAttribute("aria-valuenow", "50")
    expect(barra).toHaveAttribute("aria-valuetext", "1 de 2 opcionais")
    expect(segmentosDe(barra)).toEqual(["opcional-feito", "opcional-falta"])
    expect(barra.querySelector("[data-segmento]")).not.toHaveClass("ml-1")
  })

  it("sem item nenhum, não há o que fazer: cheia", () => {
    renderizar(<ProgressoSegmentado rotulo="Vazia" segmentos={[]} />)
    expect(screen.getByRole("progressbar", { name: "Vazia" })).toHaveAttribute("aria-valuenow", "100")
  })
})
