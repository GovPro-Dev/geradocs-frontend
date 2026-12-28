import { describe, expect, it } from "vitest"

import { apoioDaSugestao, motivoDaDesatualizada } from "@/lib/dominio/apoio-da-revisao"

const secao = (id: string, conteudo: string) => ({ id, titulo: `Seção ${id}`, conteudo })

describe("o apoio da sugestão da IA (§189)", () => {
  it("leva as outras escritas, na ordem, até o que o servidor da API manda à IA", () => {
    const longas = Array.from({ length: 10 }, (_, i) => secao(String(i + 1), `${i + 1}`.repeat(2_000).slice(0, 2_000)))
    // Cada corte leva " [...]", que também conta: são 1.506 por seção, e a oitava passa dos 12 mil. A revisada não conta.
    expect([...apoioDaSugestao(longas, "2", "TR").keys()]).toEqual(["1", "3", "4", "5", "6", "7", "8"])
    expect(apoioDaSugestao(longas, "2", "TR").get("1")).toBe(`${"1".repeat(1_500)} [...]`)
    // Sem corte não há o que somar: oito de 1.500 cabem.
    expect(apoioDaSugestao(longas.map((s) => ({ ...s, conteudo: s.conteudo.slice(0, 1_500) })), "2", "TR").size).toBe(8)
    expect([...apoioDaSugestao([secao("1", " "), secao("2", "b"), secao("3", "c")], "3", "TR").keys()]).toEqual(["2"])
  })

  it("no Mapa, a identificação dos riscos vai até 6 mil; as outras, até 1.500, no mesmo total", () => {
    const longas = Array.from({ length: 8 }, (_, i) => secao(String(i + 1), `${i + 1}`.repeat(7_000)))
    const apoio = apoioDaSugestao(longas, "2", "Mapa")
    // 6.006 da primeira e três de 1.506: a quinta passaria dos 12 mil.
    expect([...apoio.keys()]).toEqual(["1", "3", "4", "5"])
    expect(apoio.get("1")).toHaveLength(6_006)
    expect(apoio.get("3")).toHaveLength(1_506)

    const mudou = (id: string, corte: number) =>
      longas.map((s) => (s.id === id ? { ...s, conteudo: `${s.conteudo.slice(0, corte)} Novo.` } : s))
    const sugestao = { secaoId: "2", atual: longas[1]!.conteudo, apoio }
    expect(motivoDaDesatualizada(sugestao, mudou("1", 5_000), "Mapa")).toBe("A IA leu Seção 1 antes da mudança.")
    expect(motivoDaDesatualizada(sugestao, mudou("3", 5_000), "Mapa")).toBeNull()
  })

  it("a seção que ficou de fora da leitura não é acusada", () => {
    const longas = Array.from({ length: 12 }, (_, i) => secao(String(i + 1), "a".repeat(2_000)))
    const sugestao = { secaoId: "12", atual: longas[11]!.conteudo, apoio: apoioDaSugestao(longas, "12", "TR") }
    const com = (id: string) => longas.map((s) => (s.id === id ? { ...s, conteudo: "Outro texto." } : s))
    expect(motivoDaDesatualizada(sugestao, com("7"), "TR")).toBe("A IA leu Seção 7 antes da mudança.")
    expect(motivoDaDesatualizada(sugestao, com("8"), "TR")).toBeNull()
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
