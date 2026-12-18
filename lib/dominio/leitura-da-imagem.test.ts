import { describe, expect, it } from "vitest"

import {
  inicioDaHomologacao,
  juntarPaginas,
  ondeComeca,
  problemaNaConfirmacaoDaImagem,
  problemaNoIntervaloDaImagem,
} from "@/lib/dominio/leitura-da-imagem"
import type { ApontamentoInput, DadosDaManifestacao } from "@/lib/types"

/** A leitura da imagem pela IA (ADR-127 do back-end): as contas da tela, iguais às do servidor. */

const DESPACHO = "DESPACHO Nº 88/2026\nRecomenda-se juntar a certidão negativa de débitos trabalhistas."
const HOMOLOGACAO = "DESPACHO DE HOMOLOGAÇÃO\nHOMOLOGO e determino a republicação do aviso."

const DADOS: DadosDaManifestacao = {
  tipo: "AUTHORITY_DECISION",
  emissor: "Gabinete do Prefeito",
  numeroDoEmissor: "",
  protocolo: "",
  emitidaEm: "",
  peca: "",
}

function item(trecho: string, naHomologacao = false, numero = 1) {
  const apontamento: ApontamentoInput = {
    resumo: "Resumo",
    trecho,
    pagina: null,
    documentoAlvo: null,
    secaoAlvo: null,
    condicionaSeguimento: false,
  }
  return { numero, apontamento, naHomologacao }
}

describe("juntar as páginas", () => {
  it("apara cada página, pula as sem texto e separa por linha em branco, como o servidor grava", () => {
    expect(juntarPaginas([{ texto: "  um \n" }, { texto: " \n " }, { texto: "dois" }, { texto: "" }])).toBe("um\n\ndois")
    expect(juntarPaginas([{ texto: " " }])).toBe("")
  })
})

describe("onde o trecho começa", () => {
  it("acha com os espaços e as quebras contando como um só e devolve a posição no texto original", () => {
    expect(ondeComeca("  Recomenda-se\n\n  juntar a certidão", "Recomenda-se juntar")).toBe(2)
    expect(ondeComeca("abc  def", "c def")).toBe(2)
    expect(ondeComeca("abc", "xyz")).toBeNull()
    expect(ondeComeca("abc", "  \n")).toBeNull()
  })
})

describe("o começo da homologação", () => {
  const transcricao = `${DESPACHO}\n\n${HOMOLOGACAO}`

  it("é o começo da linha em que a abertura está, depois do texto da manifestação", () => {
    expect(inicioDaHomologacao(transcricao, "DESPACHO DE HOMOLOGAÇÃO")).toBe(DESPACHO.length + 2)
    expect(inicioDaHomologacao(`${DESPACHO}\n   ${HOMOLOGACAO}`, "DESPACHO DE HOMOLOGAÇÃO")).toBe(DESPACHO.length + 1)
  })

  it("não vale fora do começo da linha, na primeira linha nem quando a abertura não está", () => {
    expect(inicioDaHomologacao(`${DESPACHO} ${HOMOLOGACAO}`, "DESPACHO DE HOMOLOGAÇÃO")).toBeNull()
    expect(inicioDaHomologacao(HOMOLOGACAO, "DESPACHO DE HOMOLOGAÇÃO")).toBeNull()
    expect(inicioDaHomologacao(`\n\n${HOMOLOGACAO}`, "DESPACHO DE HOMOLOGAÇÃO")).toBeNull()
    expect(inicioDaHomologacao(transcricao, "DECISÃO DO PREFEITO")).toBeNull()
  })
})

describe("a confirmação", () => {
  const paginas = [{ texto: DESPACHO }, { texto: "" }, { texto: HOMOLOGACAO }]

  it("só a transcrição vale", () => {
    expect(problemaNaConfirmacaoDaImagem(paginas, [], null)).toBeNull()
  })

  it("a transcrição precisa de texto e cabe em 200 mil caracteres", () => {
    const problema = "A transcrição precisa ter texto, com até 200.000 caracteres."
    expect(problemaNaConfirmacaoDaImagem([{ texto: " " }, { texto: "" }], [], null)).toBe(problema)
    expect(problemaNaConfirmacaoDaImagem([{ texto: "a".repeat(200_001) }], [], null)).toBe(problema)
    expect(problemaNaConfirmacaoDaImagem([{ texto: "a".repeat(200_000) }], [], null)).toBeNull()
  })

  it("registra até 15 apontamentos de cada vez", () => {
    const itens = Array.from({ length: 16 }, (_, n) => item("juntar a certidão negativa", false, n + 1))
    expect(problemaNaConfirmacaoDaImagem(paginas, itens, null)).toBe(
      "A leitura registra até 15 apontamentos de cada vez.",
    )
  })

  it("cada trecho é conferido na transcrição, e o da homologação no texto dela", () => {
    expect(problemaNaConfirmacaoDaImagem(paginas, [item("juntar a certidão negativa")], null)).toBeNull()
    expect(problemaNaConfirmacaoDaImagem(paginas, [item("um trecho que não está na transcrição", false, 2)], null)).toBe(
      "Proposta 2: O trecho não está no texto da manifestação. Copie o trecho exatamente como está nela.",
    )
    const homologacao = { abertura: "DESPACHO DE HOMOLOGAÇÃO", dados: DADOS }
    expect(
      problemaNaConfirmacaoDaImagem(paginas, [item("determino a republicação do aviso", true)], homologacao),
    ).toBeNull()
    expect(problemaNaConfirmacaoDaImagem(paginas, [item("juntar a certidão negativa", true, 3)], homologacao)).toBe(
      "Proposta 3: o trecho não está no texto da homologação.",
    )
    // Com a homologação já registrada, o item dela vai sem a abertura: o servidor confere.
    expect(problemaNaConfirmacaoDaImagem(paginas, [item("juntar a certidão negativa", true)], null)).toBeNull()
  })

  it("a homologação começa no começo de uma linha e tem os dados", () => {
    expect(
      problemaNaConfirmacaoDaImagem(paginas, [], { abertura: "HOMOLOGAÇÃO HOMOLOGO", dados: DADOS }),
    ).toBe("O começo da homologação não está no começo de uma linha da transcrição. Confira o texto da página.")
    expect(
      problemaNaConfirmacaoDaImagem(paginas, [], { abertura: "DESPACHO DE HOMOLOGAÇÃO", dados: { ...DADOS, emissor: "" } }),
    ).toMatch(/^Homologação: /)
    expect(problemaNaConfirmacaoDaImagem(paginas, [], { abertura: "DESPACHO DE HOMOLOGAÇÃO", dados: DADOS })).toBeNull()
  })
})

describe("o intervalo digitado", () => {
  it("em branco vale; uma ponta em branco é a primeira ou a última página", () => {
    expect(problemaNoIntervaloDaImagem("", "", 30, 15)).toBeNull()
    expect(problemaNoIntervaloDaImagem("21", "", 30, 15)).toBeNull()
    expect(problemaNoIntervaloDaImagem("", "15", 30, 15)).toBeNull()
    expect(problemaNoIntervaloDaImagem("", "16", 30, 15)).toBe("Escolha até 15 páginas por leitura.")
    expect(problemaNoIntervaloDaImagem("10", "", 30, 15)).toBe("Escolha até 15 páginas por leitura.")
  })

  it("fica entre 1 e o total, da menor para a maior", () => {
    const fora = "Informe um intervalo de páginas entre 1 e 30, da menor para a maior."
    expect(problemaNoIntervaloDaImagem("0", "3", 30, 15)).toBe(fora)
    expect(problemaNoIntervaloDaImagem("9", "3", 30, 15)).toBe(fora)
    expect(problemaNoIntervaloDaImagem("29", "31", 30, 15)).toBe(fora)
    expect(problemaNoIntervaloDaImagem("21", "25", 30, 15)).toBeNull()
  })
})
