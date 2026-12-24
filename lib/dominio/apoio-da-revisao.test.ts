import { describe, expect, it } from "vitest"

import { apoioDaSugestao, motivoDaDesatualizada } from "@/lib/dominio/apoio-da-revisao"

const secao = (id: string, conteudo: string) => ({ id, titulo: `Seção ${id}`, conteudo })

describe("o apoio da sugestão da IA (§188)", () => {
  it("leva as outras escritas, na ordem, até o que o servidor da API manda à IA", () => {
    const longas = Array.from({ length: 10 }, (_, i) => secao(String(i + 1), `${i + 1}`.repeat(2_000).slice(0, 2_000)))
    // Oito de 1.500 caracteres cabem em 12 mil; a revisada não conta, e a nona para a leitura.
    expect([...apoioDaSugestao(longas, "2", "TR").keys()]).toEqual(["1", "3", "4", "5", "6", "7", "8", "9"])
    expect([...apoioDaSugestao([secao("1", " "), secao("2", "b"), secao("3", "c")], "3", "TR").keys()]).toEqual(["2"])
    expect(apoioDaSugestao(longas, "2", "Mapa").size).toBe(9)
  })

  it("diz qual seção mudou; o que a IA não leu e o espaço em branco não contam", () => {
    const antes = [secao("1", `${"a".repeat(1_500)} fim`), secao("2", "Dois."), secao("3", "Três."), secao("4", "Quatro."), secao("5", "Cinco.")]
    const sugestao = { secaoId: "5", atual: "Cinco.", apoio: apoioDaSugestao(antes, "5", "TR") }
    const com = (mudancas: Record<string, string>) => antes.map((s) => ({ ...s, conteudo: mudancas[s.id] ?? s.conteudo }))
    expect(motivoDaDesatualizada(sugestao, antes, "TR")).toBeNull()
    expect(motivoDaDesatualizada(sugestao, com({ "1": `${"a".repeat(1_500)} outro fim`, "2": " Dois.\n" }), "TR")).toBeNull()
    expect(motivoDaDesatualizada(sugestao, com({ "2": "Novo." }), "TR")).toBe("A IA leu Seção 2 antes da mudança.")
    expect(motivoDaDesatualizada(sugestao, com({ "2": "Novo.", "3": "" }), "TR")).toBe("A IA leu Seção 2 e Seção 3 antes da mudança.")
    expect(motivoDaDesatualizada(sugestao, com({ "2": "N", "3": "N", "4": "N" }), "TR")).toBe(
      "A IA leu Seção 2, Seção 3 e mais 1 antes da mudança.",
    )
    expect(motivoDaDesatualizada(sugestao, com({ "5": "Outra." }), "TR")).toBe("O texto desta seção mudou depois do pedido.")
  })
})
