import { describe, expect, it } from "vitest"

import {
  LIMITE_DE_APONTAMENTOS,
  abertos,
  apontamentosDaSecao,
  detalhePreenchido,
  entradaDoApontamento,
  marcadosDeInicio,
  motivoParaNaoAtender,
  rotuloDoItem,
} from "@/lib/dominio/atender-apontamentos"
import type { Apontamento, ApontamentoDoDocumento } from "@/lib/types"

/** Atender apontamentos no editor (ADR-114 do back-end): o que a seção mostra e o que vai à IA. */
function apontamento(parcial: Partial<Apontamento> = {}): Apontamento {
  return {
    id: "a-1",
    manifestacaoId: "m-1",
    ordem: 1,
    resumo: "Incluir a memória de cálculo",
    trecho: "justificativa do quantitativo",
    revisaoDeOrigem: 1,
    documentoAlvo: "ETP",
    condicionaSeguimento: false,
    origem: "manual",
    situacao: "aberto",
    situacaoRotulo: "Aberto",
    versao: 0,
    registradoPor: "Ana Souza",
    registradoEm: "2026-12-15T13:30:00Z",
    ...parcial,
  }
}

function item(parcial: Partial<Apontamento> = {}, extra: Partial<ApontamentoDoDocumento> = {}): ApontamentoDoDocumento {
  return {
    apontamento: apontamento(parcial),
    manifestacao: "Parecer jurídico nº 1/2025 · Procuradoria",
    trocas: [],
    ...extra,
  }
}

describe("os apontamentos da seção", () => {
  it("mostra os da seção e os do documento sem seção, e não os de outra seção", () => {
    const daSecao = item({ id: "s4", secaoAlvo: { codigo: "4", titulo: "Requisitos" } })
    const doDocumento = item({ id: "doc" })
    const deOutra = item({ id: "s5", secaoAlvo: { codigo: "5", titulo: "Mercado" } })
    expect(apontamentosDaSecao([daSecao, doDocumento, deOutra], "4")).toEqual([daSecao, doDocumento])
    expect(apontamentosDaSecao([], "4")).toEqual([])
  })

  it("separa os abertos", () => {
    const aberto = item({ id: "1" })
    const atendido = item({ id: "2", situacao: "atendido" })
    expect(abertos([aberto, atendido])).toEqual([aberto])
  })

  it("marca de início só os abertos sem motivo, até o limite", () => {
    const retido = item({ id: "r" }, { motivoDesmarcado: "A conferência diz que o documento pedido já está nos autos." })
    const resolvido = item({ id: "x", situacao: "atendido" })
    const muitos = Array.from({ length: LIMITE_DE_APONTAMENTOS + 2 }, (_, i) => item({ id: `n${i}` }))
    expect(marcadosDeInicio([retido, resolvido, item({ id: "ok" })])).toEqual(["ok"])
    expect(marcadosDeInicio(muitos)).toHaveLength(LIMITE_DE_APONTAMENTOS)
    expect(LIMITE_DE_APONTAMENTOS).toBe(15)
  })

  it("dá o rótulo pela manifestação e pela ordem", () => {
    expect(rotuloDoItem(item({ ordem: 3 }))).toBe("Parecer jurídico nº 1/2025 · Procuradoria, item 3")
  })
})

describe("vincular à seção", () => {
  it("leva o apontamento como está, agora preso à seção", () => {
    expect(entradaDoApontamento(apontamento({ pagina: 4, condicionaSeguimento: true }), "4")).toEqual({
      resumo: "Incluir a memória de cálculo",
      trecho: "justificativa do quantitativo",
      pagina: 4,
      documentoAlvo: "ETP",
      secaoAlvo: "4",
      condicionaSeguimento: true,
    })
    expect(entradaDoApontamento(apontamento({ documentoAlvo: undefined }), "2")).toMatchObject({
      pagina: null,
      documentoAlvo: null,
      secaoAlvo: "2",
    })
  })
})

describe("por que o Atender com IA não segue", () => {
  it("diz o motivo de cada trava, na ordem em que a pessoa resolve", () => {
    expect(motivoParaNaoAtender("verificando", "texto", 1)).toBe("Verificando a IA...")
    expect(motivoParaNaoAtender("sem-modelo", "texto", 1)).toMatch(/IA não configurada\./)
    expect(motivoParaNaoAtender("sem-teto", "texto", 1)).toMatch(/não está liberada/)
    expect(motivoParaNaoAtender("disponivel", "  \n ", 1)).toMatch(/Escreva o texto da seção/)
    expect(motivoParaNaoAtender("disponivel", "texto", 0)).toBe("Marque ao menos um apontamento.")
    expect(motivoParaNaoAtender("disponivel", "texto", 16)).toMatch(/até 15 apontamentos/)
    expect(motivoParaNaoAtender("disponivel", "texto", 15)).toBeNull()
  })
})

describe("o detalhe da retificação", () => {
  it("vem pronto só com o campo vazio e uma sugestão", () => {
    const sugestao = "Atendimento ao Parecer jurídico nº 1/2025, itens 1 e 2"
    expect(detalhePreenchido("", sugestao)).toBe(sugestao)
    expect(detalhePreenchido("   ", sugestao)).toBe(sugestao)
    expect(detalhePreenchido("Escrito pelo servidor", sugestao)).toBeNull()
    expect(detalhePreenchido("", undefined)).toBeNull()
    expect(detalhePreenchido("", "")).toBeNull()
  })
})
