import { describe, expect, it } from "vitest"

import type { AchadoDaPesquisa, ConferenciaDaPesquisa } from "@/lib/api/conferencia-da-pesquisa-client"
import { itensDaLista, pendentesPrimeiro, resumoDoItem, situacaoDoItem } from "@/lib/dominio/itens-da-pesquisa"
import type { ItemPesquisado } from "@/lib/dominio/pesquisa-de-precos"
import type { ColetaDePreco } from "@/lib/api/procurement-client"

/** A linha de cada item da pesquisa (§218): a situação vem do que o servidor apontou, sem conta na tela. */
const coleta = (id: string) => ({ id }) as ColetaDePreco

const pesquisado = (extras: Partial<ItemPesquisado> = {}): ItemPesquisado => ({
  itemId: "papel",
  item: "Papel A4",
  coletas: [coleta("a"), coleta("b"), coleta("c")],
  desconsideradas: [],
  serie: null,
  paraExame: [],
  serieCurta: false,
  ...extras,
})

const doItem = (extras: Partial<ItemPesquisado> = {}) => ({ itemId: "papel", item: "Papel A4", pesquisado: pesquisado(extras) })

const conferencia = (achados: Partial<AchadoDaPesquisa>[]) =>
  ({ norma: { parametros: { minimoDePrecos: 3 } }, achados }) as unknown as ConferenciaDaPesquisa

const REGRAS = ["NO_SUPPORT_DOCUMENT"]

describe("os itens da lista", () => {
  it("traz os que têm preço e, depois, os que se cotam e ainda não têm, sem repetir", () => {
    const lista = itensDaLista([pesquisado()], [{ id: "papel", descricao: "Papel A4" }, { id: "caneta", descricao: "Caneta" }])
    expect(lista.map(({ item, pesquisado: p }) => [item, p === null])).toEqual([["Papel A4", false], ["Caneta", true]])
  })

  it("os pendentes vêm primeiro, e cada grupo guarda a ordem que tinha", () => {
    const itens = ["a", "b", "c", "d"].map((itemId) => ({ itemId }))
    expect(pendentesPrimeiro([...itens, { itemId: null }], new Set(["b", "d"])).map(({ itemId }) => itemId)).toEqual(
      ["b", "d", "a", "c", null],
    )
  })
})

describe("a situação do item", () => {
  it.each([
    ["sem preço", { ...doItem(), pesquisado: null }, undefined, "Sem preço"],
    ["todos fora do cálculo", doItem({ desconsideradas: [1, 2, 3] as never }), undefined, "Nenhum preço no cálculo"],
    ["série curta", doItem({ serieCurta: true }), undefined, "Menos de três preços: justifique"],
    ["um destoante", doItem({ paraExame: [coleta("a")] }), undefined, "1 preço a examinar"],
    ["dois destoantes", doItem({ paraExame: [coleta("a"), coleta("b")] }), undefined, "2 preços a examinar"],
    ["achado do item", doItem(), conferencia([{ regra: "NO_SUPPORT_DOCUMENT", itemId: "papel", justificativa: null }]), "Conferir"],
  ])("%s", (_caso, item, daPesquisa, rotulo) => {
    expect(situacaoDoItem(item, REGRAS, daPesquisa)).toEqual({ rotulo, pendente: true })
  })

  it("sem nada a resolver, ou com o achado justificado ou de outro item, está pronto", () => {
    const pronto = { rotulo: "Pronto", pendente: false }
    expect(situacaoDoItem(doItem(), REGRAS)).toEqual(pronto)
    const resolvidos = conferencia([
      { regra: "NO_SUPPORT_DOCUMENT", itemId: "papel", justificativa: { texto: "Ok.", autor: null, em: "" } },
      { regra: "NO_SUPPORT_DOCUMENT", itemId: "caneta", justificativa: null },
      { regra: "OUTRA", itemId: "papel", justificativa: null },
    ])
    expect(situacaoDoItem(doItem(), REGRAS, resolvidos)).toEqual(pronto)
  })
})

describe("o resumo do item", () => {
  it("diz quantos preços há e a mediana do servidor; sem preço, nada", () => {
    expect(resumoDoItem({ ...doItem(), pesquisado: null })).toBeUndefined()
    expect(resumoDoItem(doItem({ coletas: [coleta("a")] }))).toBe("1 preço")
    expect(resumoDoItem(doItem({ serie: { mediana: 24.5 } as never }))).toBe("3 preços · mediana R$ 24,50")
  })
})
