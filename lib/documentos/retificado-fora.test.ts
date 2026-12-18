import { describe, expect, it } from "vitest"

import {
  DETALHE_MAXIMO_DA_RETIFICACAO,
  faltaNaConfirmacao,
  revisaoParaConferir,
  secoesQueMudam,
  situacaoDaRevisao,
  versaoVigenteDoRetificado,
} from "@/lib/documentos/retificado-fora"
import type { ComparacaoDaRetificacao, RetificacaoExterna } from "@/lib/types"

function revisao(parcial: Partial<RetificacaoExterna>): RetificacaoExterna {
  return {
    tipo: "ETP",
    revisao: 1,
    nomeDoArquivo: "ETP.pdf",
    formato: "PDF",
    tamanho: 10,
    sha256: "a".repeat(64),
    temTexto: true,
    sobreAVersao: 2,
    enviadoPor: "Ana",
    enviadoEm: "2026-12-17T10:00:00Z",
    ...parcial,
  }
}

const comparacao: ComparacaoDaRetificacao = {
  versaoVigente: 2,
  versaoNova: 3,
  arquivoMudaAlgo: true,
  secoes: [
    { codigo: "1", titulo: "Objeto", situacao: "igual", textoDaVersao: "A", textoNovo: "A" },
    { codigo: "2", titulo: "Prazo", situacao: "mudada-pelo-arquivo", textoDaVersao: "15", textoNovo: "5" },
  ],
  alteracoesDoRascunho: [],
}

describe("a situação de cada revisão diante da versão vigente", () => {
  it("a confirmada diz a versão que virou, antes de qualquer outra coisa", () => {
    expect(situacaoDaRevisao(revisao({ virouAVersao: 3, temTexto: false, sobreAVersao: 1 }), 3)).toEqual({
      tipo: "confirmada",
      rotulo: "Virou a v3",
    })
  })

  it("sem texto, não há o que dividir", () => {
    expect(situacaoDaRevisao(revisao({ temTexto: false }), 2).tipo).toBe("sem-texto")
  })

  it("a enviada sobre outra versão está desatualizada", () => {
    expect(situacaoDaRevisao(revisao({ sobreAVersao: 1 }), 2)).toEqual({
      tipo: "desatualizada",
      rotulo: "Enviada sobre a v1",
    })
  })

  it("com texto e sobre a vigente, está a conferir", () => {
    expect(situacaoDaRevisao(revisao({}), 2)).toEqual({ tipo: "a-conferir", rotulo: "A conferir" })
  })
})

describe("a revisão que a tela confere", () => {
  it("é a mais nova a conferir, em qualquer ordem da lista", () => {
    const lista = [
      revisao({ revisao: 2 }),
      revisao({ revisao: 4, sobreAVersao: 1 }),
      revisao({ revisao: 3 }),
      revisao({ revisao: 5, temTexto: false }),
      revisao({ revisao: 1, virouAVersao: 2 }),
    ]
    expect(revisaoParaConferir(lista, 2)?.revisao).toBe(3)
    // A lista do servidor vem da mais nova para a mais antiga.
    expect(revisaoParaConferir([revisao({ revisao: 3 }), revisao({ revisao: 2 })], 2)?.revisao).toBe(3)
  })

  it("sem revisão a conferir, não há nenhuma", () => {
    expect(revisaoParaConferir([revisao({ virouAVersao: 2 })], 2)).toBeUndefined()
    expect(revisaoParaConferir([], 2)).toBeUndefined()
  })
})

describe("a versão vigente que a tela considera", () => {
  it("é a do documento enquanto nenhuma revisão virou versão depois dela", () => {
    expect(versaoVigenteDoRetificado(2, [])).toBe(2)
    expect(versaoVigenteDoRetificado(3, [revisao({ revisao: 1, virouAVersao: 2 }), revisao({ revisao: 2 })])).toBe(3)
  })

  it("logo depois da confirmação, a lista nova vale mais que o documento ainda não lido de novo", () => {
    // O documento ainda diz v1, mas a revisão 2 já virou a v2: a revisão 1, sobre a v1, não volta a conferir.
    const anterior = revisao({ revisao: 1, sobreAVersao: 1 })
    const lista = [revisao({ revisao: 2, sobreAVersao: 1, virouAVersao: 2 }), anterior]
    const vigente = versaoVigenteDoRetificado(1, lista)
    expect(vigente).toBe(2)
    expect(revisaoParaConferir(lista, vigente)).toBeUndefined()
    expect(situacaoDaRevisao(anterior, vigente).rotulo).toBe("Enviada sobre a v1")
  })
})

describe("o que falta para confirmar", () => {
  const completa = { comparacao, natureza: "erro_material", detalhe: "Prazo corrigido", aceitouORascunho: false }

  it("o arquivo que não muda nada não se confirma", () => {
    expect(faltaNaConfirmacao({ ...completa, comparacao: { ...comparacao, arquivoMudaAlgo: false } })).toBe(
      "O arquivo tem o mesmo texto da v2 nas seções que recebe: não há o que retificar.",
    )
  })

  it("pede a natureza e o detalhe", () => {
    expect(faltaNaConfirmacao({ ...completa, natureza: null })).toBe(
      "Diga se a retificação é erro material ou alteração substancial.",
    )
    expect(faltaNaConfirmacao({ ...completa, detalhe: "   " })).toBe("Descreva o que está sendo retificado.")
  })

  it("o detalhe cabe em 1.500 caracteres, sem os espaços das pontas", () => {
    expect(faltaNaConfirmacao({ ...completa, detalhe: ` ${"x".repeat(DETALHE_MAXIMO_DA_RETIFICACAO)} ` })).toBeNull()
    expect(faltaNaConfirmacao({ ...completa, detalhe: "x".repeat(DETALHE_MAXIMO_DA_RETIFICACAO + 1) })).toBe(
      "O detalhe precisa ter no máximo 1.500 caracteres.",
    )
  })

  it("com alteração do rascunho, pede a marcação", () => {
    const comRascunho = {
      ...comparacao,
      alteracoesDoRascunho: [{ codigo: "3", titulo: "Foro", substituidaPeloArquivo: false }],
    }
    expect(faltaNaConfirmacao({ ...completa, comparacao: comRascunho })).toBe(
      "Marque que aceita como ficam as seções com alteração do rascunho.",
    )
    expect(faltaNaConfirmacao({ ...completa, comparacao: comRascunho, aceitouORascunho: true })).toBeNull()
  })

  it("com tudo dito, não falta nada", () => {
    expect(faltaNaConfirmacao(completa)).toBeNull()
  })
})

describe("as seções que mudam", () => {
  it("deixa de fora as iguais à vigente", () => {
    expect(secoesQueMudam(comparacao).map((secao) => secao.codigo)).toEqual(["2"])
  })
})
