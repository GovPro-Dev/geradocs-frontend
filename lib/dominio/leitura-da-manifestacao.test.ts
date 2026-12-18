import { describe, expect, it } from "vitest"

import {
  MAX_APONTAMENTOS_DA_LEITURA,
  chamadasDaLeitura,
  problemaNaConfirmacaoDaLeitura,
} from "@/lib/dominio/leitura-da-manifestacao"
import type { ApontamentoInput, DadosDaManifestacao } from "@/lib/types"

const p = (indice: number, tamanho: number) => ({ indice, texto: "x".repeat(tamanho) })

describe("chamadasDaLeitura", () => {
  it("sem parágrafo, nenhuma chamada", () => {
    expect(chamadasDaLeitura([], 100, 3)).toEqual({ chamadas: 0, foraDoEnvio: [] })
  })

  it("parágrafos seguidos somam a quebra; o que passa abre a chamada seguinte", () => {
    // 48 + 2 + 50 = 100 cabe; o terceiro abre outra.
    expect(chamadasDaLeitura([p(0, 48), p(1, 50), p(2, 10)], 100, 3)).toEqual({ chamadas: 2, foraDoEnvio: [] })
    // 49 + 2 + 50 = 101 não cabe.
    expect(chamadasDaLeitura([p(0, 49), p(1, 50)], 100, 3)).toEqual({ chamadas: 2, foraDoEnvio: [] })
  })

  it("com parágrafo tirado no meio, a junção é o marcador do salto", () => {
    // 40 + 7 ("\n\n[…]\n\n") + 53 = 100 cabe; com 54 não.
    expect(chamadasDaLeitura([p(0, 40), p(2, 53)], 100, 3)).toEqual({ chamadas: 1, foraDoEnvio: [] })
    expect(chamadasDaLeitura([p(0, 40), p(2, 54)], 100, 3)).toEqual({ chamadas: 2, foraDoEnvio: [] })
  })

  it("o parágrafo maior que a chamada vai sozinho nela", () => {
    expect(chamadasDaLeitura([p(0, 150), p(1, 10)], 100, 3)).toEqual({ chamadas: 2, foraDoEnvio: [] })
  })

  it("passado o limite de chamadas, o resto fica fora do envio", () => {
    expect(chamadasDaLeitura([p(0, 90), p(1, 90), p(3, 90), p(4, 90), p(5, 5)], 100, 3)).toEqual({
      chamadas: 3,
      foraDoEnvio: [4, 5],
    })
  })
})

const item = (trecho: string, resumo = "Juntar a certidão"): ApontamentoInput => ({
  resumo,
  trecho,
  pagina: null,
  documentoAlvo: null,
  secaoAlvo: null,
  condicionaSeguimento: false,
})

const dados = (emissor: string): DadosDaManifestacao => ({
  tipo: "AUTHORITY_DECISION",
  emissor,
  numeroDoEmissor: "",
  protocolo: "",
  emitidaEm: "",
  peca: "",
})

const TEXTO = "Recomenda-se juntar a certidão negativa de débitos trabalhistas.\nHOMOLOGO o parecer."

describe("problemaNaConfirmacaoDaLeitura", () => {
  it("sem item e sem homologação, nada a registrar", () => {
    expect(problemaNaConfirmacaoDaLeitura([], null, TEXTO)).toBe("Marque ao menos um apontamento para registrar.")
  })

  it("só a homologação basta", () => {
    expect(problemaNaConfirmacaoDaLeitura([], dados("Prefeito"), TEXTO)).toBeNull()
  })

  it("acima do limite, recusa", () => {
    const itens = Array.from({ length: MAX_APONTAMENTOS_DA_LEITURA + 1 }, (_, n) => ({
      numero: n + 1,
      apontamento: item("juntar a certidão negativa"),
    }))
    expect(problemaNaConfirmacaoDaLeitura(itens, null, TEXTO)).toBe("A leitura registra até 15 apontamentos de cada vez.")
  })

  it("diz qual proposta tem problema", () => {
    expect(
      problemaNaConfirmacaoDaLeitura(
        [
          { numero: 1, apontamento: item("juntar a certidão negativa") },
          { numero: 2, apontamento: item("um trecho que não está no texto") },
        ],
        null,
        TEXTO,
      ),
    ).toBe("Proposta 2: O trecho não está no texto da manifestação. Copie o trecho exatamente como está nela.")
  })

  it("confere os dados da homologação", () => {
    expect(
      problemaNaConfirmacaoDaLeitura([{ numero: 1, apontamento: item("HOMOLOGO o parecer") }], dados("  "), TEXTO),
    ).toBe("Homologação: Informe o órgão ou a unidade que emitiu a manifestação.")
    expect(
      problemaNaConfirmacaoDaLeitura([{ numero: 1, apontamento: item("HOMOLOGO o parecer") }], dados("Prefeito"), TEXTO),
    ).toBeNull()
  })
})
