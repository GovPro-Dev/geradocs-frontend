import { describe, expect, it } from "vitest"

import {
  TITULO_MAXIMO_DA_SECAO,
  ancoraPadrao,
  blocosDaProposta,
  destinoInicial,
  problemaNaDivisao,
  secoesSubstituidas,
  tituloComparavel,
  type BlocoDaDivisao,
} from "@/lib/dominio/divisao"
import type { DestinoDoBloco, PropostaDeDivisao, SecaoDeDestino, TrechoProposto } from "@/lib/types"

/** Monta a proposta a partir das partes, na ordem, com as posições calculadas. */
function proposta(partes: Array<Omit<TrechoProposto, "inicio" | "fim"> & { texto: string }>): PropostaDeDivisao {
  let posicao = 0
  const trechos: TrechoProposto[] = partes.map(({ texto, ...trecho }) => {
    const inicio = posicao
    posicao += texto.length
    return { ...trecho, inicio, fim: posicao }
  })
  return {
    tipo: "ETP",
    revisao: 1,
    estrutura: "ETP",
    texto: partes.map((p) => p.texto).join(""),
    trechos,
    secoes: [],
  }
}

const SECOES: SecaoDeDestino[] = [
  { codigo: "1", titulo: "Descrição da Necessidade", ancora: true, escrita: false },
  { codigo: "4", titulo: "Estimativa das Quantidades", ancora: true, escrita: true },
  { codigo: "AH-1", titulo: "Observações", ancora: false, escrita: true },
]

function bloco(numero: number, texto: string, extra: Partial<BlocoDaDivisao> = {}): BlocoDaDivisao {
  return { numero, texto, carimbos: 0, ...extra }
}

describe("título comparável", () => {
  it("ignora caixa, acento, pontuação e espaços nas pontas", () => {
    expect(tituloComparavel("  Descrição  da Necessidade! ")).toBe("descricao da necessidade")
    expect(tituloComparavel("ESTIMATIVA DAS QUANTIDADES")).toBe(tituloComparavel("Estimativa das quantidades"))
  })
})

describe("blocos da proposta", () => {
  it("junta os trechos de cada bloco, tira o carimbo e conta onde ele caiu", () => {
    const blocos = blocosDaProposta(
      proposta([
        { tipo: "sem-lugar", bloco: 0, motivo: "preambulo", texto: "PREFEITURA\n" },
        { tipo: "secao", bloco: 1, titulo: "1. NECESSIDADE", secao: "1", texto: "1. NECESSIDADE\nantes\n" },
        { tipo: "carimbo", bloco: 0, texto: "Assinado digitalmente\n" },
        { tipo: "secao", bloco: 1, titulo: "1. NECESSIDADE", secao: "1", texto: "\ndepois" },
        { tipo: "sem-lugar", bloco: 2, titulo: "5. DO FORO", motivo: "sem-secao", texto: "\n5. DO FORO\nforo" },
      ]),
    )

    expect(blocos).toEqual([
      { numero: 0, texto: "PREFEITURA\n", carimbos: 0 },
      // A quebra de linha em volta do carimbo não se repete.
      { numero: 1, titulo: "1. NECESSIDADE", texto: "1. NECESSIDADE\nantes\ndepois", secaoProposta: "1", carimbos: 1 },
      { numero: 2, titulo: "5. DO FORO", texto: "\n5. DO FORO\nforo", carimbos: 0 },
    ])
  })

  it("sem quebra dos dois lados, junta as partes como vieram", () => {
    const [unico] = blocosDaProposta(
      proposta([
        { tipo: "secao", bloco: 1, titulo: "1. A", secao: "1", texto: "1. A\nmeio" },
        { tipo: "carimbo", bloco: 0, texto: " Pág. 3 " },
        { tipo: "secao", bloco: 1, titulo: "1. A", secao: "1", texto: "fim\n" },
        { tipo: "carimbo", bloco: 0, texto: "Pág. 4" },
        { tipo: "secao", bloco: 1, titulo: "1. A", secao: "1", texto: "\núltimo" },
      ]),
    )
    expect(unico?.texto).toBe("1. A\nmeiofim\núltimo")
    expect(unico?.carimbos).toBe(2)
  })

  it("o carimbo antes de qualquer bloco conta no primeiro, e os blocos saem em ordem", () => {
    const blocos = blocosDaProposta(
      proposta([
        { tipo: "carimbo", bloco: 0, texto: "Assinado\n" },
        { tipo: "sem-lugar", bloco: 2, titulo: "2. B", motivo: "empate", texto: "2. B\n" },
        { tipo: "secao", bloco: 1, titulo: "1. A", secao: "1", texto: "1. A\n" },
      ]),
    )
    expect(blocos.map((b) => [b.numero, b.carimbos])).toEqual([
      [1, 0],
      [2, 1],
    ])
  })
})

describe("destino inicial", () => {
  it("o preâmbulo começa fora", () => {
    expect(destinoInicial(bloco(0, "PREFEITURA"), SECOES)).toEqual({ tipo: "fora" })
  })

  it("o bloco achado pela proposta começa na seção dela", () => {
    expect(destinoInicial(bloco(1, "x", { titulo: "Qualquer", secaoProposta: "4" }), SECOES)).toEqual({
      tipo: "secao",
      secao: "4",
    })
  })

  it("o bloco de título igual ao de uma seção começa nela, inclusive a seção avulsa", () => {
    expect(destinoInicial(bloco(2, "x", { titulo: "OBSERVAÇÕES" }), SECOES)).toEqual({ tipo: "secao", secao: "AH-1" })
  })

  it("o resto começa sem destino", () => {
    expect(destinoInicial(bloco(3, "x", { titulo: "Do Foro" }), SECOES)).toBeNull()
    expect(destinoInicial(bloco(3, "x"), SECOES)).toBeNull()
  })
})

describe("âncora padrão da seção nova", () => {
  const blocos = [bloco(0, "p"), bloco(1, "a"), bloco(2, "b"), bloco(3, "c"), bloco(4, "d")]

  it("segue a seção da estrutura do bloco anterior mais próximo", () => {
    const destinos = new Map<number, DestinoDoBloco>([
      [0, { tipo: "fora" }],
      [1, { tipo: "secao", secao: "1" }],
      // A seção avulsa não é âncora: a busca continua para trás.
      [2, { tipo: "secao", secao: "AH-1" }],
    ])
    expect(ancoraPadrao(blocos, destinos, 3, SECOES)).toBe("1")
  })

  it("depois de outra seção nova, entra no mesmo lugar dela", () => {
    const destinos = new Map<number, DestinoDoBloco>([
      [1, { tipo: "secao", secao: "1" }],
      [2, { tipo: "nova", ancora: "4" }],
    ])
    expect(ancoraPadrao(blocos, destinos, 4, SECOES)).toBe("4")
  })

  it("sem bloco anterior na estrutura, entra depois da última seção dela", () => {
    expect(ancoraPadrao(blocos, new Map([[0, { tipo: "fora" }]]), 1, SECOES)).toBe("4")
    expect(ancoraPadrao(blocos, new Map(), 1, [])).toBeUndefined()
  })
})

describe("problema na divisão", () => {
  const blocos = [bloco(0, "PREFEITURA"), bloco(1, "\n1. NECESSIDADE\ntexto", { titulo: "1. NECESSIDADE" })]

  it("o bloco sem destino trava, com a frase do servidor", () => {
    expect(problemaNaDivisao(blocos, new Map(), SECOES)).toBe(
      "Falta decidir o destino do texto antes do primeiro título.",
    )
    expect(problemaNaDivisao(blocos, new Map([[0, { tipo: "fora" }]]), SECOES)).toBe(
      'Falta decidir o destino do bloco "1. NECESSIDADE".',
    )
  })

  it("com todo bloco decidido, nada trava; o preâmbulo como seção nova fica para o servidor", () => {
    const destinos = new Map<number, DestinoDoBloco>([
      [0, { tipo: "nova", ancora: "1" }],
      [1, { tipo: "nova", ancora: "1" }],
    ])
    expect(problemaNaDivisao(blocos, destinos, SECOES)).toBeNull()
    expect(
      problemaNaDivisao(blocos, new Map<number, DestinoDoBloco>([[0, { tipo: "fora" }], [1, { tipo: "secao", secao: "1" }]]), SECOES),
    ).toBeNull()
  })

  it("o título longo demais não vira seção", () => {
    const titulo = "A".repeat(TITULO_MAXIMO_DA_SECAO + 1)
    const longo = [bloco(1, titulo, { titulo })]
    expect(problemaNaDivisao(longo, new Map([[1, { tipo: "nova", ancora: "1" }]]), SECOES)).toBe(
      `O título "${"A".repeat(40)}…" passa de 200 caracteres e não cabe como título de seção: junte o bloco a uma seção.`,
    )
    const noLimite = [bloco(1, "x", { titulo: "B".repeat(TITULO_MAXIMO_DA_SECAO) })]
    expect(problemaNaDivisao(noLimite, new Map([[1, { tipo: "nova", ancora: "1" }]]), SECOES)).toBeNull()
  })

  it("a seção nova com o título de uma que já existe manda juntar", () => {
    const repetido = [bloco(1, "x", { titulo: "observações" })]
    expect(problemaNaDivisao(repetido, new Map([[1, { tipo: "nova", ancora: "1" }]]), SECOES)).toBe(
      'O documento já tem a seção "Observações": junte o bloco a ela.',
    )
  })
})

describe("seções substituídas", () => {
  it("só as seções escritas que recebem texto", () => {
    const blocos = [
      bloco(0, "PREFEITURA"),
      // Dá nome à seção 4 pela proposta e só tem o título: não substitui.
      bloco(1, "\n4. ESTIMATIVA\n", { titulo: "4. ESTIMATIVA", secaoProposta: "4" }),
      // Juntado à avulsa de mesmo título, com texto: substitui.
      bloco(2, "OBSERVAÇÕES\nnota", { titulo: "Observações" }),
      // A seção 1 não está escrita: não entra no aviso.
      bloco(3, "texto solto", { titulo: "Outro" }),
      bloco(4, "nova", { titulo: "Nova" }),
    ]
    const destinos = new Map<number, DestinoDoBloco>([
      [0, { tipo: "fora" }],
      [1, { tipo: "secao", secao: "4" }],
      [2, { tipo: "secao", secao: "AH-1" }],
      [3, { tipo: "secao", secao: "1" }],
      [4, { tipo: "nova", ancora: "1" }],
    ])
    expect(secoesSubstituidas(blocos, destinos, SECOES).map((s) => s.codigo)).toEqual(["AH-1"])
  })

  it("o bloco juntado a outra seção leva o título junto e substitui", () => {
    const blocos = [bloco(1, "5. DO FORO\n", { titulo: "5. DO FORO" }), bloco(2, "sem título")]
    const destinos = new Map<number, DestinoDoBloco>([
      [1, { tipo: "secao", secao: "4" }],
      [2, { tipo: "secao", secao: "99" }],
    ])
    expect(secoesSubstituidas(blocos, destinos, SECOES).map((s) => s.codigo)).toEqual(["4"])
  })
})
