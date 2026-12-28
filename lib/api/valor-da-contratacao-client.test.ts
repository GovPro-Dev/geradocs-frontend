import { describe, expect, it } from "vitest"

import {
  consultarExemplosDeMercado,
  consultarOrcamentoSigiloso,
  consultarValorDaContratacao,
  decidirOrcamentoSigiloso,
} from "@/lib/api/valor-da-contratacao-client"
import { comExemplosDeMercado, comOrcamentoSigiloso, comValorDaContratacao } from "@/lib/teste/valor-da-contratacao"

describe("o valor da contratação", () => {
  it("diz o valor que vale e de onde ele vem", async () => {
    comValorDaContratacao(3000, "PRICE_RESEARCH")
    expect(await consultarValorDaContratacao("proc/1")).toEqual({ valor: 3000, origem: "PRICE_RESEARCH" })
  })

  it("diz quando o valor ainda é preliminar (§199)", async () => {
    comValorDaContratacao(3000, "PRICE_RESEARCH", { preliminary: true })
    expect(await consultarValorDaContratacao("p")).toEqual({ valor: 3000, origem: "PRICE_RESEARCH", preliminar: true })

    // O declarado não é da pesquisa: não há o que concluir na Cotação para ele valer.
    comValorDaContratacao(3000, "DECLARED", { preliminary: true })
    expect(await consultarValorDaContratacao("p")).toEqual({ valor: 3000, origem: "DECLARED" })
  })

  it("lê, declara e retira o sigilo do orçamento", async () => {
    const gravacoes = comOrcamentoSigiloso(null)
    const publico = { sigiloso: false, justificativa: null, autor: null, decididoEm: null }
    expect(await consultarOrcamentoSigiloso("p")).toEqual(publico)
    expect(await decidirOrcamentoSigiloso("p", "Mercado concentrado.")).toEqual({
      sigiloso: true,
      justificativa: "Mercado concentrado.",
      autor: "Servidora de Compras",
      decididoEm: "2026-12-23T12:00:00Z",
    })
    expect(await decidirOrcamentoSigiloso("p", null)).toEqual(publico)
    expect(gravacoes).toEqual(["Mercado concentrado.", null])
  })

  it("traz as contratações de outros órgãos prontas para a seção", async () => {
    comExemplosDeMercado(2, "Contratações semelhantes")
    expect(await consultarExemplosDeMercado("p")).toEqual({ quantidade: 2, texto: "Contratações semelhantes" })
  })
})
