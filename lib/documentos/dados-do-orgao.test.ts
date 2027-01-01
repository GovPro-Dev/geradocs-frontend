import { describe, expect, it } from "vitest"

import { dadosPendentes, motivoParaNaoUsar, orientacaoComRespostas, origemDoDado } from "@/lib/documentos/dados-do-orgao"

const dado = (nome: string) => ({ dado: nome, porQue: "", quemInforma: "", ondeAchar: "" })

describe("dados que só o órgão tem (decisão 202)", () => {
  it("com rascunho à espera, valem os dele; sem, os da seção; o resolvido sai", () => {
    const gravados = [dado("frota"), dado("vagas")]
    expect(dadosPendentes(gravados, [dado("viagens")], true, [])).toEqual([dado("viagens")])
    expect(dadosPendentes(gravados, undefined, false, ["frota"])).toEqual([dado("vagas")])
    expect(dadosPendentes(undefined, undefined, true, [])).toEqual([])
  })

  it("as respostas viram linhas da orientação, sem ponto dobrado", () => {
    expect(orientacaoComRespostas("", [{ dado: "Viagens por dia", resposta: " 12. " }])).toBe("Viagens por dia: 12.")
    expect(orientacaoComRespostas("Seja breve.", [{ dado: "Frota", resposta: "1 veículo" }])).toBe(
      "Seja breve.\nFrota: 1 veículo.",
    )
  })

  it("diz quem informa e onde achar só quando a IA disse", () => {
    expect(origemDoDado(dado("frota"))).toBe("")
    expect(origemDoDado({ ...dado("frota"), quemInforma: "transporte", ondeAchar: "inventário" })).toBe(
      "Quem informa: transporte. Onde achar: inventário.",
    )
  })

  it("sem IA, ou acima do limite da orientação, diz por que não gera", () => {
    expect(motivoParaNaoUsar("verificando", "")).toMatch(/Verificando/)
    expect(motivoParaNaoUsar("sem-modelo", "")).toMatch(/IA não configurada\./)
    expect(motivoParaNaoUsar("sem-teto", "")).toMatch(/não está liberada/)
    expect(motivoParaNaoUsar("disponivel", "Frota: 1.")).toBeNull()
    expect(motivoParaNaoUsar("disponivel", "a".repeat(1010))).toMatch(/passam 10 do limite de 1000/)
  })
})
