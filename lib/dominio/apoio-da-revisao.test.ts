import { describe, expect, it } from "vitest"

import { apoioDaSugestao, motivoDaDesatualizada, nomesDasLidas } from "@/lib/dominio/apoio-da-revisao"
import type { TipoDocumento } from "@/lib/types"

const secao = (id: string, conteudo: string) => ({ id, titulo: `Seção ${id}`, conteudo })
const lida = (secaoId: string, tipo: TipoDocumento = "TR", parcial = false) => ({
  tipo,
  secaoId,
  titulo: `Seção ${secaoId}`,
  parcial,
})

describe("o apoio da sugestão da IA (§199)", () => {
  it("guarda o texto das seções deste documento que o servidor diz que a IA leu", () => {
    const secoes = [secao("1", "Um.\n"), secao("2", "Dois."), secao("3", "Três.")]
    expect([...apoioDaSugestao(secoes, "TR", [lida("1"), lida("2", "ETP"), lida("9")])]).toEqual([["1", "Um."]])
    // A troca literal não passa pela IA: não leu nada.
    expect(apoioDaSugestao(secoes, "TR").size).toBe(0)
  })

  it("nomeia as lidas pelo documento, e diz a que foi em parte", () => {
    expect(nomesDasLidas([lida("1"), lida("4", "ETP", true)])).toEqual(["TR: Seção 1", "ETP: Seção 4 (em parte)"])
    expect(nomesDasLidas()).toEqual([])
  })

  it("diz qual seção mudou; o que a IA não leu e o espaço em branco não contam", () => {
    const antes = ["1", "2", "3", "4", "5"].map((id) => secao(id, `Texto ${id}.`))
    const apoio = apoioDaSugestao(antes, "TR", [lida("2"), lida("3"), lida("4")])
    const sugestao = { secaoId: "5", atual: "Texto 5.", apoio }
    const com = (mudancas: Record<string, string>) => antes.map((s) => ({ ...s, conteudo: mudancas[s.id] ?? s.conteudo }))
    expect(motivoDaDesatualizada(sugestao, antes)).toBeNull()
    expect(motivoDaDesatualizada(sugestao, com({ "1": "Outro.", "2": " Texto 2.\n" }))).toBeNull()
    expect(motivoDaDesatualizada(sugestao, com({ "2": "Novo." }))).toBe("A IA leu Seção 2 antes da mudança.")
    expect(motivoDaDesatualizada(sugestao, com({ "2": "Novo.", "3": "" }))).toBe("A IA leu Seção 2 e Seção 3 antes da mudança.")
    expect(motivoDaDesatualizada(sugestao, com({ "2": "N", "3": "N", "4": "N" }))).toBe(
      "A IA leu Seção 2, Seção 3 e mais 1 antes da mudança.",
    )
    expect(motivoDaDesatualizada(sugestao, com({ "5": "Outra." }))).toBe("O texto desta seção mudou depois do pedido.")
  })
})
