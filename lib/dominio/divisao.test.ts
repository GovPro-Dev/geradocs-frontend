import { describe, expect, it } from "vitest"

import {
  TITULO_MAXIMO_DA_SECAO,
  ancoraPadrao,
  blocosDaProposta,
  chaveDa,
  comSugestoes,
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
    avisos: [],
  }
}

const SECOES: SecaoDeDestino[] = [
  { codigo: "1", titulo: "Descrição da Necessidade", ancora: true, escrita: false },
  { codigo: "4", titulo: "Estimativa das Quantidades", ancora: true, escrita: true },
  { codigo: "AH-1", titulo: "Observações", ancora: false, escrita: true },
]

function bloco(numero: number, texto: string, extra: Partial<BlocoDaDivisao> = {}): BlocoDaDivisao {
  return { chave: String(numero), numero, texto, carimbos: 0, ...extra }
}

/** Os destinos pelo número do bloco, como a tela os guarda: pela chave. */
function mapa(entradas: Array<[number, DestinoDoBloco]>): Map<string, DestinoDoBloco> {
  return new Map(entradas.map(([numero, destino]) => [String(numero), destino]))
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
      { chave: "0", numero: 0, texto: "PREFEITURA\n", carimbos: 0 },
      // A quebra de linha em volta do carimbo não se repete.
      { chave: "1", numero: 1, titulo: "1. NECESSIDADE", texto: "1. NECESSIDADE\nantes\ndepois", secaoProposta: "1", carimbos: 1 },
      { chave: "2", numero: 2, titulo: "5. DO FORO", texto: "\n5. DO FORO\nforo", carimbos: 0 },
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
    const destinos = mapa([
      [0, { tipo: "fora" }],
      [1, { tipo: "secao", secao: "1" }],
      // A seção avulsa não é âncora: a busca continua para trás.
      [2, { tipo: "secao", secao: "AH-1" }],
    ])
    expect(ancoraPadrao(blocos, destinos, "3", SECOES)).toBe("1")
  })

  it("depois de outra seção nova, entra no mesmo lugar dela", () => {
    const destinos = mapa([
      [1, { tipo: "secao", secao: "1" }],
      [2, { tipo: "nova", ancora: "4" }],
    ])
    expect(ancoraPadrao(blocos, destinos, "4", SECOES)).toBe("4")
  })

  it("sem bloco anterior na estrutura, entra depois da última seção dela", () => {
    expect(ancoraPadrao(blocos, mapa([[0, { tipo: "fora" }]]), "1", SECOES)).toBe("4")
    expect(ancoraPadrao(blocos, mapa([]), "1", [])).toBeUndefined()
  })
})

describe("problema na divisão", () => {
  const blocos = [bloco(0, "PREFEITURA"), bloco(1, "\n1. NECESSIDADE\ntexto", { titulo: "1. NECESSIDADE" })]

  it("o bloco sem destino trava, com a frase do servidor", () => {
    expect(problemaNaDivisao(blocos, mapa([]), SECOES)).toBe(
      "Falta decidir o destino do texto antes do primeiro título.",
    )
    expect(problemaNaDivisao(blocos, mapa([[0, { tipo: "fora" }]]), SECOES)).toBe(
      'Falta decidir o destino do bloco "1. NECESSIDADE".',
    )
  })

  it("com todo bloco decidido, nada trava; o preâmbulo como seção nova fica para o servidor", () => {
    const destinos = mapa([
      [0, { tipo: "nova", ancora: "1" }],
      [1, { tipo: "nova", ancora: "1" }],
    ])
    expect(problemaNaDivisao(blocos, destinos, SECOES)).toBeNull()
    expect(
      problemaNaDivisao(blocos, mapa([[0, { tipo: "fora" }], [1, { tipo: "secao", secao: "1" }]]), SECOES),
    ).toBeNull()
  })

  it("o título longo demais não vira seção", () => {
    const titulo = "A".repeat(TITULO_MAXIMO_DA_SECAO + 1)
    const longo = [bloco(1, titulo, { titulo })]
    expect(problemaNaDivisao(longo, mapa([[1, { tipo: "nova", ancora: "1" }]]), SECOES)).toBe(
      `O título "${"A".repeat(40)}…" passa de 200 caracteres e não cabe como título de seção: junte o bloco a uma seção.`,
    )
    const noLimite = [bloco(1, "x", { titulo: "B".repeat(TITULO_MAXIMO_DA_SECAO) })]
    expect(problemaNaDivisao(noLimite, mapa([[1, { tipo: "nova", ancora: "1" }]]), SECOES)).toBeNull()
  })

  it("a seção nova com o título de uma que já existe manda juntar", () => {
    const repetido = [bloco(1, "x", { titulo: "observações" })]
    expect(problemaNaDivisao(repetido, mapa([[1, { tipo: "nova", ancora: "1" }]]), SECOES)).toBe(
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
    const destinos = mapa([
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
    const destinos = mapa([
      [1, { tipo: "secao", secao: "4" }],
      [2, { tipo: "secao", secao: "99" }],
    ])
    expect(secoesSubstituidas(blocos, destinos, SECOES).map((s) => s.codigo)).toEqual(["4"])
  })
})

describe("partes do texto antes do primeiro título (ADR-110 do back-end)", () => {
  // "PREFEITURA\n" 0-11 · carimbo 11-20 · "Ofício 12\nAo Senhor\n" 20-40 · bloco 1 a partir de 40.
  const cortada = proposta([
    { tipo: "sem-lugar", bloco: 0, motivo: "preambulo", texto: "PREFEITURA\n" },
    { tipo: "carimbo", bloco: 0, texto: "Assinado\n" },
    { tipo: "sem-lugar", bloco: 0, motivo: "preambulo", texto: "Ofício 12\nAo Senhor\n" },
    { tipo: "secao", bloco: 1, titulo: "1. A", secao: "1", texto: "1. A\ntexto" },
  ])

  it("a chave do bloco inteiro é o número; a da parte leva o começo", () => {
    expect(chaveDa(3)).toBe("3")
    expect(chaveDa(0, 30)).toBe("0@30")
  })

  it("sem corte, o bloco 0 sai inteiro, com o carimbo contado nele", () => {
    expect(blocosDaProposta(cortada).map((b) => [b.chave, b.texto, b.carimbos])).toEqual([
      ["0", "PREFEITURA\nOfício 12\nAo Senhor\n", 1],
      ["1", "1. A\ntexto", 0],
    ])
  })

  it("os cortes partem o bloco 0, dentro e entre trechos, e o carimbo conta na parte em que caiu", () => {
    const blocos = blocosDaProposta(cortada, [30, 20, 30])
    expect(blocos.map((b) => [b.chave, b.numero, b.inicio, b.texto, b.carimbos])).toEqual([
      ["0", 0, undefined, "PREFEITURA\n", 1],
      ["0@20", 0, 20, "Ofício 12\n", 0],
      ["0@30", 0, 30, "Ao Senhor\n", 0],
      ["1", 1, undefined, "1. A\ntexto", 0],
    ])
  })

  it("o carimbo no começo de uma parte que ainda não apareceu conta nela", () => {
    const blocos = blocosDaProposta(cortada, [11])
    expect(blocos.map((b) => [b.chave, b.texto, b.carimbos])).toEqual([
      ["0", "PREFEITURA\n", 0],
      ["0@11", "Ofício 12\nAo Senhor\n", 1],
      ["1", "1. A\ntexto", 0],
    ])
  })

  it("o corte fora do texto antes do primeiro título, ou no começo dele, não parte nada", () => {
    expect(blocosDaProposta(cortada, [0, 40, 45]).map((b) => b.chave)).toEqual(["0", "1"])
    const semPreambulo = proposta([{ tipo: "secao", bloco: 1, titulo: "1. A", secao: "1", texto: "1. A\ntexto" }])
    expect(blocosDaProposta(semPreambulo, [3]).map((b) => b.chave)).toEqual(["1"])
  })

  it("a âncora da seção nova olha as partes anteriores pela ordem", () => {
    const blocos = blocosDaProposta(cortada, [20])
    const destinos = new Map<string, DestinoDoBloco>([
      ["0", { tipo: "secao", secao: "4" }],
      ["0@20", { tipo: "fora" }],
    ])
    expect(ancoraPadrao(blocos, destinos, "1", SECOES)).toBe("4")
    // A chave que não está na tela não tem anteriores.
    expect(ancoraPadrao(blocos, destinos, "9", SECOES)).toBe("4")
  })

  it("o problema e as seções substituídas olham cada parte", () => {
    const blocos = blocosDaProposta(cortada, [20])
    expect(problemaNaDivisao(blocos, new Map([["0", { tipo: "fora" }]]), SECOES)).toBe(
      "Falta decidir o destino do texto antes do primeiro título.",
    )
    const destinos = new Map<string, DestinoDoBloco>([
      ["0", { tipo: "fora" }],
      ["0@20", { tipo: "secao", secao: "4" }],
      ["1", { tipo: "secao", secao: "1" }],
    ])
    expect(problemaNaDivisao(blocos, destinos, SECOES)).toBeNull()
    expect(secoesSubstituidas(blocos, destinos, SECOES).map((s) => s.codigo)).toEqual(["4"])
  })
})

describe("sugestões da IA", () => {
  const antes = new Map<string, DestinoDoBloco>([
    ["0", { tipo: "fora" }],
    ["0@20", { tipo: "secao", secao: "1" }],
    ["2", { tipo: "nova", ancora: "1" }],
    ["3", { tipo: "secao", secao: "4" }],
  ])

  it("sem sugestão para o bloco 0, os cortes e as partes ficam como estavam", () => {
    const { destinos, cortes, motivos } = comSugestoes(antes, [20], [
      { bloco: 2, destino: { tipo: "secao", secao: "4" }, motivo: "Fala das quantidades." },
    ])
    expect(cortes).toEqual([20])
    expect([...destinos]).toEqual([
      ["0", { tipo: "fora" }],
      ["0@20", { tipo: "secao", secao: "1" }],
      ["2", { tipo: "secao", secao: "4" }],
      ["3", { tipo: "secao", secao: "4" }],
    ])
    expect([...motivos]).toEqual([["2", "Fala das quantidades."]])
    // O original não muda: desfazer volta para ele.
    expect(antes.get("2")).toEqual({ tipo: "nova", ancora: "1" })
  })

  it("a sugestão para o bloco 0 troca os cortes e as partes; a parte do começo sem sugestão fica com o destino dela", () => {
    const { destinos, cortes, motivos } = comSugestoes(antes, [20], [
      { bloco: 0, inicio: 35, destino: { tipo: "secao", secao: "1" }, motivo: "Fala da necessidade." },
      { bloco: 0, inicio: 12, destino: { tipo: "fora" }, motivo: "Cabeçalho." },
      { bloco: 0, inicio: 12, destino: { tipo: "fora" }, motivo: "Repetida." },
    ])
    expect(cortes).toEqual([12, 35])
    expect([...destinos].sort()).toEqual(
      [
        ["0", { tipo: "fora" }],
        ["0@12", { tipo: "fora" }],
        ["0@35", { tipo: "secao", secao: "1" }],
        ["2", { tipo: "nova", ancora: "1" }],
        ["3", { tipo: "secao", secao: "4" }],
      ].sort(),
    )
    expect(motivos.get("0@35")).toBe("Fala da necessidade.")
    expect(motivos.has("0")).toBe(false)
  })

  it("a sugestão para o começo do bloco 0 troca o destino dele; sem destino antes, a parte do começo fica sem", () => {
    const sugerido = comSugestoes(new Map([["0@20", { tipo: "fora" }]]), [20], [
      { bloco: 0, destino: { tipo: "secao", secao: "1" }, motivo: "Abre o estudo." },
    ])
    expect(sugerido.cortes).toEqual([])
    expect([...sugerido.destinos]).toEqual([["0", { tipo: "secao", secao: "1" }]])
    const semComeco = comSugestoes(new Map(), [], [{ bloco: 0, inicio: 20, destino: { tipo: "fora" }, motivo: "m" }])
    expect([...semComeco.destinos]).toEqual([["0@20", { tipo: "fora" }]])
    expect(semComeco.cortes).toEqual([20])
  })

  it("o trecho para colocar é cortado do vizinho e fica sem destino, com a causa", () => {
    const { destinos, cortes, causas } = comSugestoes(
      antes,
      [20],
      [{ bloco: 0, inicio: 12, destino: { tipo: "secao", secao: "1" }, motivo: "Necessidade." }],
      [
        { bloco: 0, causa: "tem_conteudo" },
        { bloco: 0, inicio: 35, causa: "nao_lido" },
        { bloco: 3, causa: "secao_inexistente" },
      ],
    )
    expect(cortes).toEqual([12, 35])
    expect([...destinos.keys()].sort()).toEqual(["0@12", "2"])
    expect([...causas]).toEqual([
      ["0", "tem_conteudo"],
      ["0@35", "nao_lido"],
      ["3", "secao_inexistente"],
    ])
  })
})
