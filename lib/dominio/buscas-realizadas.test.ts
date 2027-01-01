import { describe, expect, it } from "vitest"

import { listarBuscasRealizadas } from "@/lib/api/buscas-realizadas-client"
import { criterioDaBusca, filtrosDaBusca, resultadoDaBusca } from "@/lib/dominio/buscas-realizadas"
import { buscaRealizadaApi, comBuscasRealizadas } from "@/lib/teste/buscas-realizadas"

async function lida(extras: Record<string, unknown> = {}) {
  comBuscasRealizadas([buscaRealizadaApi(extras)])
  const [busca] = await listarBuscasRealizadas("p")
  return busca!
}

describe("as buscas realizadas", () => {
  it("lê a busca com os nomes da tela, e o que falta vira nulo", async () => {
    expect(await lida()).toEqual({
      itemId: "item-papel-a4",
      item: "Papel A4",
      base: "COMPRAS_GOV_PRICE_SEARCH",
      fonte: "Compras.gov.br",
      catalogo: "MATERIAL",
      procurado: "461819",
      uf: "ES",
      esfera: "MUNICIPAL",
      recorte: null,
      de: "2025-12-24",
      ate: "2026-12-24",
      situacao: "ANSWERED",
      achados: 0,
      quem: "Ana Souza",
      em: "2026-12-24T15:00:00Z",
    })
    expect(
      await lida({ catalogKind: undefined, uf: undefined, sphere: undefined, scope: undefined, searchedBy: undefined }),
    ).toMatchObject({ catalogo: null, uf: null, esfera: null, recorte: null, quem: null })
  })

  it("diz o que foi procurado: o código com a sigla do catálogo, ou as palavras entre aspas", async () => {
    expect(criterioDaBusca(await lida())).toBe("código do material 461819")
    expect(criterioDaBusca(await lida({ catalogKind: "SERVICE", query: "24376" }))).toBe("código do serviço 24376")
    expect(criterioDaBusca(await lida({ source: "PNCP_INDEX", query: "papel a4" }))).toBe("“papel a4”")
    expect(criterioDaBusca(await lida({ catalogKind: null, query: "dipirona" }))).toBe("“dipirona”")
  })

  it.each([
    [{}, "UF ES, esfera municipal"],
    [{ uf: null, sphere: null }, "todo o país"],
    [{ uf: null, sphere: "FEDERAL" }, "todo o país, esfera federal"],
    [{ uf: null, sphere: "STATE" }, "todo o país, esfera estadual"],
    [{ uf: null, sphere: "OUTRA" }, "todo o país"],
    [{ uf: null, sphere: null, source: "PNCP_INDEX" }, "sem filtro de estado, só material"],
    [
      { uf: null, sphere: null, source: "PNCP_INDEX", catalogKind: "SERVICE", scope: "OWN" },
      "sem filtro de estado, só serviço, só compras do próprio órgão",
    ],
    [
      { uf: null, sphere: null, source: "PNCP_INDEX", catalogKind: null, scope: "REGISTRY" },
      "sem filtro de estado, só compras com Ata vigente",
    ],
  ])("diz os filtros, sempre com a abrangência (%o)", async (extras, esperado) => {
    expect(filtrosDaBusca(await lida(extras))).toBe(esperado)
  })

  it.each([
    [{}, "nenhum preço"],
    [{ found: 1 }, "1 preço"],
    [{ found: 1234 }, "1.234 preços"],
    [{ state: "PARTIAL", found: 3 }, "resposta incompleta, com 3 preços"],
    [{ state: "UNAVAILABLE" }, "a fonte não respondeu"],
    [{ state: "NOVO_ESTADO", found: 2 }, "2 preços"],
  ])("diz o que voltou (%o)", async (extras, esperado) => {
    expect(resultadoDaBusca(await lida(extras))).toBe(esperado)
  })
})
