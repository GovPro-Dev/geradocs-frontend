import { describe, expect, it } from "vitest"

import { coerenciaSemRepeticao } from "@/lib/documentos/lista-para-conferir"
import type { AvisoDeCoerencia, DivergenciaDoProcesso, OrigemDaSecao } from "@/lib/types"

const aviso = (mais: Partial<AvisoDeCoerencia> = {}): AvisoDeCoerencia => ({
  id: "1",
  secao: { codigo: "5" },
  origem: { tipo: "versao", documento: "ETP", versao: 2 },
  dadoRotulo: "prazo",
  antes: "30 dias",
  frase: "Entrega em 30 dias.",
  criadoEm: "2026-12-31T10:00:00Z",
  ...mais,
})
const divergencia = (mais: Partial<DivergenciaDoProcesso> = {}): DivergenciaDoProcesso => ({
  chave: "d",
  assunto: "prazo de entrega",
  lados: [
    { documento: "ETP", secao: "7", valor: "15 dias", frase: "Em 15 dias." },
    { documento: "TR", secao: "5", valor: "30 dias", frase: "Entrega em 30 dias." },
  ],
  ...mais,
})
const origem = (mais: Partial<OrigemDaSecao> = {}): OrigemDaSecao => ({
  secao: "5",
  documento: "ETP",
  secaoDeOrigem: "7",
  titulo: "Requisitos",
  rotulo: "ETP, versão 2",
  textoTrazido: "O prazo é de 30 Dias.",
  lidaPelaIa: false,
  mudou: true,
  ...mais,
})
const sobra = (a: AvisoDeCoerencia, d: DivergenciaDoProcesso[] = [], o: OrigemDaSecao[] = []) =>
  coerenciaSemRepeticao("TR", [a], d, o).length === 1

describe("lista única sem repetição (decisão 216)", () => {
  it("tira o aviso que a divergência já mostra, pela frase ou pelo valor", () => {
    expect(sobra(aviso(), [divergencia()])).toBe(false)
    expect(sobra(aviso({ frase: "Outra frase." }), [divergencia()])).toBe(false)
    expect(sobra(aviso({ antes: "trinta dias" }), [divergencia()])).toBe(false)
  })

  it("tira o aviso que a origem mudada já mostra", () => {
    expect(sobra(aviso(), [], [origem()])).toBe(false)
  })

  it("na dúvida, o aviso fica: outro dado, outra seção, divergência justificada ou origem de outro lugar", () => {
    expect(sobra(aviso())).toBe(true)
    expect(sobra(aviso({ secao: undefined }), [divergencia()], [origem()])).toBe(true)
    expect(sobra(aviso({ secao: { codigo: "6" } }), [divergencia()], [origem()])).toBe(true)
    expect(sobra(aviso({ antes: "12 meses", frase: "Garantia." }), [divergencia()], [origem()])).toBe(true)
    expect(sobra(aviso(), [divergencia({ justificativa: { texto: "Certo.", em: "2026-12-31" } })])).toBe(true)
    expect(sobra(aviso({ origem: { tipo: "cadastro" } }), [], [origem()])).toBe(true)
    expect(sobra(aviso(), [], [origem({ documento: "Cotação" })])).toBe(true)
    expect(sobra(aviso(), [], [origem({ textoTrazido: undefined })])).toBe(true)
  })
})
