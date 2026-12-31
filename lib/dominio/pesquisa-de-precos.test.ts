import type { PedidoDeCotacao } from "@/lib/api/pesquisa-direta-client"
import { describe, expect, it } from "vitest"

import {
  ajusteDaUnidade,
  avisoDoAjusteDaUnidade,
  chaveDoItem,
  ehPrioritaria,
  fontesConsultadas,
  fornecedoresIdentificados,
  fraseDaAtualizacao,
  fraseDoErro,
  mesPorExtenso,
  metodoDeclarado,
  PENDENCIA_DO_ITEM,
  porItem,
  SEM_ITENS_NOS_DFDS,
  textoDaAnaliseCritica,
  textoDasFontes,
  textoDaSerie,
  textoDoPrecoDeReferencia,
  usouFontePrioritaria,
  valorNaSerie,
} from "@/lib/dominio/pesquisa-de-precos"
import type { ColetaDePreco, ItemDaReferencia, OrigemDaColeta, PrecoDeReferencia, SerieDePrecos } from "@/lib/api/procurement-client"
import { partesDoTexto } from "@/lib/dominio/tabela"
import { formatDataHora } from "@/lib/format"
import { conferenciaDaApi } from "@/lib/api/conferencia-da-pesquisa-client"
import { achadoApi, conferenciaApi, conferenciaComAchadosApi } from "@/lib/teste/conferencia-da-pesquisa"

/** A primeira tabela do texto, como a prévia e os impressores a leem. */
function tabelaDe(texto: string): string[][] | undefined {
  const parte = partesDoTexto(texto).find((p) => p.tipo === "tabela")
  return parte?.tipo === "tabela" ? parte.linhas : undefined
}

/**
 * A pesquisa de preços (IN SEGES/ME nº 65/2021).
 *
 * <p>O que se cobra aqui é o tratamento que o Art. 6º admite — média, mediana e
 * menor valor sobre conjunto de três ou mais preços — e a fronteira que a
 * plataforma não atravessa: ela aponta o que merece exame, mas não descarta
 * nada sozinha, porque o § 3º exige critério "fundamentado e descrito no
 * processo".
 */
const coleta = (
  item: string,
  fonte: string,
  valorUnitario: string,
  extras: Partial<ColetaDePreco> = {},
): ColetaDePreco => ({
  id: `${item}-${fonte}-${valorUnitario}`,
  itemId: chaveDoItem(item),
  item,
  unidade: "UN",
  fonte,
  valorUnitario,
  coletadoEm: "2026-08-20T14:30:00Z",
  documento: null,
  registradaEm: "2026-08-28T12:00:00Z",
  tipoDaFonte: "outra",
  desconsiderada: null,
  ...extras,
})

/** Um item do preço de referência como o servidor da API o devolve. */
const itemDaReferencia = (extras: Partial<ItemDaReferencia> = {}): ItemDaReferencia => ({
  itemId: "papel-a4",
  descricao: "Papel A4",
  unidade: "RESMA",
  quantidade: 100,
  coletados: 3,
  considerados: 3,
  serie: {
    precos: 3,
    menor: 20,
    maior: 40,
    media: 30,
    mediana: 30,
    variacaoPercentual: 100,
    curta: false,
    destoantes: [],
  },
  precoUnitario: 30,
  subtotal: 3000,
  pendencia: null,
  ...extras,
})

const referencia = (extras: Partial<PrecoDeReferencia> = {}): PrecoDeReferencia => ({
  metodo: "mediana",
  itens: [itemDaReferencia()],
  total: 3000,
  completo: true,
  ...extras,
})

/** A série de um item como o servidor da API a calculou: os números do teste são os que ele mandaria. */
const serieDoServidor = (extras: Partial<SerieDePrecos> = {}): SerieDePrecos => ({
  precos: 3,
  menor: 20,
  maior: 40,
  media: 30,
  mediana: 30,
  variacaoPercentual: 100,
  curta: false,
  destoantes: [],
  ...extras,
})

/**
 * O preço de referência com a série de cada item pesquisado, pela descrição. `null` é o item sem
 * nenhum preço considerado: o servidor o manda sem série.
 */
const comSeries = (series: Record<string, SerieDePrecos | null>): PrecoDeReferencia =>
  referencia({
    itens: Object.entries(series).map(([descricao, serie]) =>
      itemDaReferencia({ itemId: chaveDoItem(descricao), descricao, serie, considerados: serie?.precos ?? 0 }),
    ),
  })

describe("a série agrupada por item", () => {
  it("compara preços do mesmo item, e não a lista inteira", () => {
    const itens = porItem([
      coleta("Papel A4", "Painel de Preços", "24,00"),
      coleta("Caneta", "Painel de Preços", "1,80"),
      coleta("papel  a4", "Notas fiscais", "26,00"),
    ])

    // "Papel A4" e "papel  a4" são o mesmo item — a mesma chave da consolidação.
    expect(itens.map((i) => i.item)).toEqual(["Caneta", "Papel A4"])
    expect(itens[1]?.coletas).toHaveLength(2)
  })

  it("mantém separados itens canônicos distintos com a mesma descrição", () => {
    const itens = porItem([
      coleta("Papel A4", "Painel", "24,00", { itemId: "item-orgao-a" }),
      coleta("Papel A4", "Nota fiscal", "26,00", { itemId: "item-orgao-b" }),
    ])

    expect(itens.map((item) => item.itemId)).toEqual(["item-orgao-a", "item-orgao-b"])
    expect(itens.map((item) => item.coletas.map((c) => c.valorUnitario))).toEqual([["24,00"], ["26,00"]])
  })

  it("a série de cada item é a que o servidor calculou: a tela não refaz média nem mediana", () => {
    // Regressão: (10 + 10,01) / 2 em ponto flutuante dá 10,004999..., e a tela mostrava R$ 10,00 onde
    // o servidor, em decimal e arredondando o meio centavo para cima, apura R$ 10,01.
    const doServidor = serieDoServidor({
      precos: 2,
      menor: 10,
      maior: 10.01,
      media: 10.01,
      mediana: 10.01,
      variacaoPercentual: 0.1,
      curta: true,
    })
    const [papel] = porItem(
      [coleta("Papel A4", "Painel", "10,00"), coleta("Papel A4", "Notas fiscais", "10,01")],
      comSeries({ "Papel A4": doServidor }),
    )

    expect(papel?.serie).toEqual(doServidor)
    expect(papel?.serieCurta).toBe(true)
  })

  it("marca para exame o preço que o servidor apontou, e não o descarta", () => {
    const caro = coleta("Papel A4", "Fornecedor", "90,00")
    const [papel] = porItem(
      [coleta("Papel A4", "Painel", "24,00"), coleta("Papel A4", "Notas fiscais", "25,00"), caro],
      comSeries({ "Papel A4": serieDoServidor({ destoantes: [caro.id] }) }),
    )

    // O Art. 6º, § 3º exige critério "fundamentado e descrito no processo":
    // sumir com o preço sozinha seria a plataforma decidindo no lugar de quem
    // responde pelos autos.
    expect(papel?.paraExame).toEqual([caro])
    expect(papel?.coletas).toHaveLength(3)
  })

  it("exatamente 25% da mediana: o servidor não aponta, e a tela não aponta por conta própria", () => {
    // Regressão: (1,5 - 1,2) / 1,2 em ponto flutuante dá 0,25000000000000006, maior que 0,25, e a tela
    // marcava o R$ 1,50 que o servidor, em decimal, não marca.
    const [caneta] = porItem(
      [coleta("Caneta", "A", "1,20"), coleta("Caneta", "B", "1,20"), coleta("Caneta", "C", "1,50")],
      comSeries({ Caneta: serieDoServidor({ menor: 1.2, maior: 1.5, media: 1.3, mediana: 1.2, variacaoPercentual: 25 }) }),
    )

    expect(caneta?.paraExame).toEqual([])
  })

  it("a série curta é a que o servidor contou", () => {
    const duas = [coleta("Papel A4", "Painel", "24,00"), coleta("Papel A4", "Notas fiscais", "25,00")]

    expect(porItem(duas, comSeries({ "Papel A4": serieDoServidor({ precos: 2, curta: true }) }))[0]?.serieCurta).toBe(true)
    expect(porItem(duas, comSeries({ "Papel A4": serieDoServidor() }))[0]?.serieCurta).toBe(false)
  })

  it("sem o cálculo do servidor, a tela agrupa e não afirma série, destoante nem série curta", () => {
    // Enquanto o preço de referência carrega, ou com a consulta dele em erro.
    const [papel] = porItem([coleta("Papel A4", "Painel", "24,00"), coleta("Papel A4", "Fornecedor", "90,00")])

    expect(papel?.coletas).toHaveLength(2)
    expect(papel?.serie).toBeNull()
    expect(papel?.paraExame).toEqual([])
    expect(papel?.serieCurta).toBe(false)
  })

  it("o item que o cálculo do servidor não traz fica sem série, e os demais seguem com a deles", () => {
    const itens = porItem(
      [coleta("Papel A4", "Painel", "24,00"), coleta("Caneta", "Painel", "1,80")],
      comSeries({ "Papel A4": serieDoServidor({ precos: 1, curta: true }) }),
    )

    expect(itens.map((item) => [item.item, item.serie?.precos ?? null, item.serieCurta])).toEqual([
      ["Caneta", null, false],
      ["Papel A4", 1, true],
    ])
  })
})

describe("as fontes consultadas", () => {
  const coletas = [
    coleta("Papel A4", "Painel de Preços", "24,00", {
      fornecedor: "Papelaria Central",
      documentoDoFornecedor: "12.345.678/0001-90",
    }),
    coleta("Papel A4", "Painel de Preços", "25,00"),
    coleta("Caneta", "Notas fiscais", "1,80", { fornecedor: "Distribuidora Norte" }),
  ]

  it("lista cada fonte uma vez e identifica quem deu o preço", () => {
    expect(fontesConsultadas(coletas)).toEqual(["Painel de Preços", "Notas fiscais"])
    expect(fornecedoresIdentificados(coletas)).toEqual([
      "Papelaria Central (12.345.678/0001-90)",
      "Distribuidora Norte",
    ])
  })

  it("o CPF do fornecedor pessoa física e o do motivo saem cobertos em todo texto do documento", () => {
    const pessoa = [
      coleta("Papel A4", "Proposta de 529.982.247-25", "24,00", {
        fornecedor: "Oficina", documentoDoFornecedor: "529.982.247-25",
        desconsiderada: { motivo: "Proposta de 52998224725 vencida", em: "2026-12-01T12:00:00Z" },
      }),
    ]
    for (const texto of [textoDasFontes(pessoa, false), textoDaSerie(porItem(pessoa))]) {
      expect(texto).toContain("***.982.247-**")
      expect(texto).not.toMatch(/529\.?982/)
    }
  })

  it("sem parâmetro prioritário, o parágrafo cobra a justificativa pelo regulamento do órgão", () => {
    const texto = textoDasFontes(coletas, false)

    expect(texto).toContain("Art. 23, § 1º")
    expect(texto).toContain("Papelaria Central (12.345.678/0001-90)")
    // A preferência pelos incisos I e II é da IN SEGES 65/2021, que é federal: o
    // colchete remete ao regulamento do órgão, que pode tê-la adotado (§146).
    expect(texto).toContain("[Se o regulamento de pesquisa de preços do órgão der preferência")
    expect(texto).not.toContain("IN SEGES")
  })

  it("com parâmetro prioritário, não há o que justificar", () => {
    const texto = textoDasFontes(coletas, true)

    expect(texto).not.toContain("[")
  })

  it("a tabela das fontes traz o inciso que o servidor deu e quantos preços vieram de cada uma (§199)", () => {
    const I = "Art. 23, § 1º, I, Lei 14.133/21"
    const texto = textoDasFontes(
      [
        coleta("Papel A4", "Painel de Preços", "24,00", { baseLegal: I }),
        coleta("Caneta", "Painel de Preços ", "2,00", { baseLegal: I }),
        coleta("Caneta", "Orçamento por telefone", "3,00"),
        coleta("Caneta", "  ", "3,00"),
      ],
      true,
    )

    expect(tabelaDe(texto)).toEqual([
      ["Fonte", "Fundamento legal", "Preços coletados"],
      ["Painel de Preços", I, "2"],
      ["Orçamento por telefone", "", "1"],
    ])
  })

  it("sem o inciso do servidor, a tabela das fontes não abre a coluna dele", () => {
    expect(tabelaDe(textoDasFontes(coletas, true))).toEqual([
      ["Fonte", "Preços coletados"],
      ["Painel de Preços", "2"],
      ["Notas fiscais", "1"],
    ])
  })

  it("sem fornecedor identificado, o parágrafo não inventa a lista", () => {
    const texto = textoDasFontes([coleta("Papel A4", "Painel de Preços", "24,00")], true)

    expect(texto).not.toContain("fornecedores consultados")
  })
})

describe("o parágrafo da série de preços", () => {
  it("traz fonte, data, quem deu o preço e a validade da proposta", () => {
    const texto = textoDaSerie(
      porItem([
        coleta("Papel A4", "Pesquisa direta", "24,00", {
          fornecedor: "Papelaria Central",
          documentoDoFornecedor: "12.345.678/0001-90",
          validaAte: "2026-10-20",
        }),
        coleta("Papel A4", "Painel de Preços", "25,00"),
      ]),
    )

    expect(texto).toContain("na forma do Art. 23 da Lei nº 14.133/2021")
    // O mapa de preços em tabela (§100), uma linha por preço coletado.
    expect(tabelaDe(texto)).toEqual([
      ["Item", "Fonte", "Fornecedor", "Data da coleta", "Válida até", "Valor unitário"],
      ["Papel A4", "Pesquisa direta", "Papelaria Central (12.345.678/0001-90)", "20/08/2026", "20/10/2026", "R$ 24,00"],
      ["Papel A4", "Painel de Preços", "", "20/08/2026", "", "R$ 25,00"],
    ])
  })

  it("sem proposta com validade, a série não abre coluna de validade em branco", () => {
    const texto = textoDaSerie(porItem([coleta("Papel A4", "Painel de Preços", "25,00", { fornecedor: "Loja" })]))

    expect(tabelaDe(texto)?.[0]).toEqual(["Item", "Fonte", "Fornecedor", "Data da coleta", "Valor unitário"])
    expect(tabelaDe(texto)?.[1]?.[2]).toBe("Loja")
  })
})

describe("quem comprou, na série de preços (§199)", () => {
  const origem = (extras: Partial<OrigemDaColeta> = {}): OrigemDaColeta => ({
    base: "COMPRAS_GOV_PRICE_SEARCH",
    registro: "1",
    compra: null,
    orgao: "Prefeitura de Vitória",
    uf: "ES",
    municipio: "Vitória",
    dataDaCompra: null,
    dataDoResultado: "2026-05-10",
    unidadeDaFonte: null,
    link: null,
    conferencia: "CONFIRMED",
    conferida: true,
    precoConfere: true,
    codigoCatalogo: null,
    tipoDoCatalogo: null,
    ...extras,
  })
  const segundaTabela = (texto: string) => {
    const [, tabela] = partesDoTexto(texto).filter((p) => p.tipo === "tabela")
    return tabela?.tipo === "tabela" ? tabela.linhas : undefined
  }

  it("cada preço importado sai com o comprador, o lugar, o número de controle e as duas datas", () => {
    const texto = textoDaSerie(
      porItem([
        coleta("Papel A4", "Compras.gov.br", "24,00", {
          origem: origem({ numeroDeControle: "27142058000126-1-000123/2026", consultadaEm: "2026-08-20T14:30:00Z" }),
        }),
        coleta("Papel A4", "PNCP", "25,00", { origem: origem({ orgao: null, municipio: null }) }),
        coleta("Papel A4", "Loja", "26,00"),
      ]),
    )

    expect(tabelaDe(texto)).toHaveLength(4)
    expect(texto).toContain("Os preços importados das bases públicas são destas contratações:")
    expect(segundaTabela(texto)).toEqual([
      ["Item", "Valor unitário", "Comprador", "Município/UF", "Número de controle", "Data do resultado", "Data da consulta"],
      ["Papel A4", "R$ 24,00", "Prefeitura de Vitória", "Vitória/ES", "27142058000126-1-000123/2026", "10/05/2026", formatDataHora("2026-08-20T14:30:00Z")],
      ["Papel A4", "R$ 25,00", "", "ES", "", "10/05/2026", ""],
    ])
  })

  it("com preço do Banco de Preços em Saúde, a coluna diz que a data pode ser a da compra", () => {
    const daSaude = coleta("Losartana", "Banco de Preços em Saúde", "0,0749", {
      origem: origem({ base: "HEALTH_PRICE_BANK" }),
    })
    const tabela = segundaTabela(textoDaSerie(porItem([daSaude])))
    expect(tabela?.[0]?.[5]).toBe("Data do resultado ou da compra")
    expect(tabela?.[1]?.[5]).toBe("10/05/2026")
  })

  it("sem preço importado, a tabela das contratações não aparece", () => {
    const texto = textoDaSerie(porItem([coleta("Papel A4", "Loja", "26,00")]))
    expect(segundaTabela(texto)).toBeUndefined()
    expect(texto).not.toContain("importados")
  })
})

describe("a chave do item", () => {
  /*
    A chave do servidor da API é DemandItem.key do back-end:
    description.trim().toLowerCase(Locale.ROOT).replaceAll("\\s+", " ").
    Cada chave esperada abaixo é a saída dessa expressão no Java 21 para a mesma descrição.
  */
  it("é a mesma da consolidação da demanda", () => {
    expect(chaveDoItem("  Papel   A4 ")).toBe("papel a4")
  })

  it("espaços duplos: o servidor junta os espaços do meio em um só e tira os das pontas", () => {
    expect(chaveDoItem("Papel  A4   75 g/m²")).toBe("papel a4 75 g/m²")
    expect(chaveDoItem(" Papel A4 75 g/m² ")).toBe(chaveDoItem("Papel  A4   75 g/m²"))
  })

  it("tabulação e quebra de linha: para o servidor são espaço, no meio e nas pontas", () => {
    // O \s do Java: espaço, \t, \n, tabulação vertical, avanço de página e \r.
    expect(chaveDoItem("Papel\tA4\nresma\u000B\f\rbranca")).toBe("papel a4 resma branca")
    expect(chaveDoItem("\t\n Papel A4 \r\n")).toBe("papel a4")
  })

  it("caixa diferente: o servidor põe tudo em minúscula, e é o mesmo item", () => {
    expect(chaveDoItem("PAPEL A4")).toBe("papel a4")
    expect(chaveDoItem("AÇÚCAR CRISTAL")).toBe(chaveDoItem("Açúcar Cristal"))
  })

  it("caixa fora do português: a minúscula do servidor não depende do idioma, e a da tela também não", () => {
    // toLowerCase(Locale.ROOT) no servidor: o İ turco vira i com ponto sobreposto, e o sigma final é ς.
    expect(chaveDoItem("\u0130stanbul")).toBe("i\u0307stanbul")
    expect(chaveDoItem("\u039F\u0394\u039F\u03A3")).toBe("\u03BF\u03B4\u03BF\u03C2")
  })

  it("acento: o servidor só troca a caixa, e a letra acentuada continua acentuada", () => {
    expect(chaveDoItem("CAFÉ TORRADO E MOÍDO")).toBe("café torrado e moído")
    // Com e sem acento são itens diferentes no servidor.
    expect(chaveDoItem("Café torrado")).not.toBe(chaveDoItem("Cafe torrado"))
  })

  it("acento em duas formas: o servidor não normaliza, e o é de uma letra não é o e com acento solto", () => {
    // "é" em um caractere (U+00E9) e "e" seguido do acento (U+0301) são iguais na tela e diferentes no servidor.
    expect(chaveDoItem("Caf\u00E9 torrado")).toBe("caf\u00E9 torrado")
    expect(chaveDoItem("Cafe\u0301 torrado")).toBe("cafe\u0301 torrado")
    expect(chaveDoItem("Caf\u00E9 torrado")).not.toBe(chaveDoItem("Cafe\u0301 torrado"))
  })

  it("NBSP no meio: o servidor não o trata como espaço, e são dois itens", () => {
    // Regressão: o \s do JavaScript casa o espaço rígido (U+00A0), e a tela juntava o que o servidor separa.
    expect(chaveDoItem("Papel\u00A0A4")).toBe("papel\u00A0a4")
    expect(chaveDoItem("Papel\u00A0A4")).not.toBe(chaveDoItem("Papel A4"))
    // Entre espaços comuns ele fica, e os espaços dos dois lados também: não há sequência a juntar.
    expect(chaveDoItem("Papel \u00A0 A4")).toBe("papel \u00A0 a4")
  })

  it("NBSP nas pontas: o trim do servidor não o tira", () => {
    // Regressão: o trim() do JavaScript tira o espaço rígido; o do Java só tira o que vai até U+0020.
    expect(chaveDoItem("\u00A0Papel A4\u00A0")).toBe("\u00A0papel a4\u00A0")
    expect(chaveDoItem("\u00A0Papel A4\u00A0")).not.toBe(chaveDoItem("Papel A4"))
  })

  it.each([
    ["espaço largo (U+2003) no meio", "Papel\u2003A4", "papel\u2003a4"],
    ["espaço ideográfico (U+3000) no meio", "Papel\u3000A4", "papel\u3000a4"],
    ["separadores de linha (U+2028 e U+2029) nas pontas", "\u2028Papel A4\u2029", "\u2028papel a4\u2029"],
    ["marca de ordem de bytes (U+FEFF) no começo", "\uFEFFPapel A4", "\uFEFFpapel a4"],
  ])("outro espaço Unicode, %s: o servidor o deixa como está", (_caso, descricao, chaveNoServidor) => {
    expect(chaveDoItem(descricao)).toBe(chaveNoServidor)
    expect(chaveDoItem(descricao)).not.toBe("papel a4")
  })

  it("caractere de controle: o trim do servidor o tira das pontas, e no meio ele fica", () => {
    // O trim() do Java tira todo caractere até U+0020; o do JavaScript não tira U+0000, U+0001 nem U+001F.
    expect(chaveDoItem("\u0001\u001FPapel A4\u0000")).toBe("papel a4")
    expect(chaveDoItem("Papel\u001FA4")).toBe("papel\u001Fa4")
  })

  it("só espaços: a chave do servidor é vazia", () => {
    expect(chaveDoItem(" \t ")).toBe("")
    expect(chaveDoItem("")).toBe("")
  })
})

describe("a análise crítica", () => {
  it("retrata a variação e cobra o critério do descarte — sem descartar", () => {
    const caro = coleta("Papel A4", "Fornecedor", "90,00")
    const texto = textoDaAnaliseCritica(
      porItem(
        [coleta("Papel A4", "Painel", "24,00"), coleta("Papel A4", "Notas fiscais", "25,00"), caro],
        comSeries({
          "Papel A4": serieDoServidor({
            menor: 24,
            maior: 90,
            media: 46.33,
            mediana: 25,
            variacaoPercentual: 275,
            destoantes: [caro.id],
          }),
        }),
      ),
    )

    // A IN SEGES 65/2021 é federal e o município pode não a ter adotado (§146): o texto cita a Lei.
    expect(texto).toContain("Procedeu-se à análise crítica dos preços obtidos, na forma do Art. 23 da Lei nº 14.133/2021:")
    expect(texto).not.toContain("IN SEGES")
    expect(tabelaDe(texto)).toEqual([
      ["Item", "Preços", "Menor", "Maior", "Média", "Mediana", "Variação"],
      ["Papel A4", "3", "R$ 24,00", "R$ 90,00", "R$ 46,33", "R$ 25,00", "275,0%"],
    ])
    // O § 3º exige critério "fundamentado e descrito no processo": a plataforma
    // aponta, quem decide escreve.
    expect(texto).toContain("[Descrever, de forma fundamentada, o critério adotado")
    expect(texto).toContain("R$ 90,00 (Fornecedor)")
  })

  it.each([
    // Os pares em que a conta da tela, em ponto flutuante, saía um centavo abaixo da do servidor.
    ["10,00", "10,01", 10.01, "R$ 10,01"],
    ["24,99", "25,50", 25.25, "R$ 25,25"],
    ["35,90", "36,05", 35.98, "R$ 35,98"],
    ["8,20", "8,35", 8.28, "R$ 8,28"],
  ])("com %s e %s, escreve a média e a mediana do servidor (%d), e não a conta da tela", (um, outro, doServidor, escrito) => {
    const texto = textoDaAnaliseCritica(
      porItem(
        [coleta("Papel A4", "A", um), coleta("Papel A4", "B", outro)],
        comSeries({ "Papel A4": serieDoServidor({ precos: 2, media: doServidor, mediana: doServidor, curta: true }) }),
      ),
    )

    expect(tabelaDe(texto)?.[1]?.slice(4, 6)).toEqual([escrito, escrito])
  })

  it("a variação é a do servidor, com uma casa", () => {
    // Regressão: (20,15 - 20,00) / 20,00 em ponto flutuante dá 0,7499..., e a tela escrevia 0,7%.
    const texto = textoDaAnaliseCritica(
      porItem(
        [coleta("Papel A4", "A", "20,00"), coleta("Papel A4", "B", "20,15"), coleta("Papel A4", "C", "20,10")],
        comSeries({
          "Papel A4": serieDoServidor({ menor: 20, maior: 20.15, media: 20.08, mediana: 20.1, variacaoPercentual: 0.8 }),
        }),
      ),
    )

    expect(tabelaDe(texto)?.[1]).toEqual(["Papel A4", "3", "R$ 20,00", "R$ 20,15", "R$ 20,08", "R$ 20,10", "0,8%"])
  })

  it("série curta pede a justificativa, na forma do regulamento do órgão", () => {
    const texto = textoDaAnaliseCritica(
      porItem(
        [coleta("Papel A4", "Painel", "24,00")],
        comSeries({
          "Papel A4": serieDoServidor({
            precos: 1,
            menor: 24,
            maior: 24,
            media: 24,
            mediana: 24,
            variacaoPercentual: 0,
            curta: true,
          }),
        }),
      ),
    )

    expect(tabelaDe(texto)?.[1]).toEqual(["Papel A4", "1", "R$ 24,00", "R$ 24,00", "R$ 24,00", "R$ 24,00", ""])
    expect(texto).toContain("[Justificar a apuração sobre conjunto de menos de três preços")
    expect(texto).toContain("regulamento de pesquisa de preços do órgão")
  })

  it("sem preço destoante e com série suficiente, não há colchete a preencher", () => {
    const texto = textoDaAnaliseCritica(
      porItem(
        [coleta("Papel A4", "A", "24,00"), coleta("Papel A4", "B", "25,00"), coleta("Papel A4", "C", "26,00")],
        comSeries({ "Papel A4": serieDoServidor({ menor: 24, maior: 26, media: 25, mediana: 25, variacaoPercentual: 8.3 }) }),
      ),
    )

    expect(texto).not.toContain("[")
  })

  it("exatamente 25% da mediana: sem o apontamento do servidor, o texto não pede o critério do descarte", () => {
    const texto = textoDaAnaliseCritica(
      porItem(
        [coleta("Caneta", "A", "1,20"), coleta("Caneta", "B", "1,20"), coleta("Caneta", "C", "1,50")],
        comSeries({
          Caneta: serieDoServidor({ menor: 1.2, maior: 1.5, media: 1.3, mediana: 1.2, variacaoPercentual: 25 }),
        }),
      ),
    )

    expect(tabelaDe(texto)?.[1]).toEqual(["Caneta", "3", "R$ 1,20", "R$ 1,50", "R$ 1,30", "R$ 1,20", "25,0%"])
    expect(texto).not.toContain("destoam da mediana")
    expect(texto).not.toContain("[Descrever")
  })
})

describe("a memória de cálculo do preço de referência", () => {
  it("escreve o preço, a quantidade e o total que o servidor calculou, sem refazer a conta (§166)", () => {
    const texto = textoDoPrecoDeReferencia(referencia())

    expect(texto).toContain("mediana dos preços obtidos")
    const tabela = tabelaDe(texto)
    expect(tabela?.[0]).toEqual(["Item", "Preços", "Preço unitário", "Quantidade", "Valor total"])
    expect(tabela?.[1]).toEqual(["Papel A4", "3", "R$ 30,00", "100", "R$ 3.000,00"])
    expect(tabela?.at(-1)).toEqual(["Total", "", "", "", "R$ 3.000,00"])
    expect(texto).toContain("Preço de referência total da contratação: R$ 3.000,00")
    // A frase do método fica fora da tabela: é dela que o método volta.
    expect(metodoDeclarado(texto)).toBe("mediana")
  })

  it("o total escrito é o do servidor, mesmo que a tela pudesse somar diferente", () => {
    // O subtotal vem arredondado ao centavo pelo servidor; a tela não multiplica de novo.
    const texto = textoDoPrecoDeReferencia(
      referencia({
        metodo: "media",
        itens: [itemDaReferencia({ descricao: "Caneta azul", quantidade: 2000, precoUnitario: 48.97, subtotal: 97940 })],
        total: 97940,
      }),
    )

    const tabela = tabelaDe(texto)
    expect(tabela?.[1]?.slice(2)).toEqual(["R$ 48,97", "2.000", "R$ 97.940,00"])
    expect(tabela?.at(-1)).toEqual(["Total", "", "", "", "R$ 97.940,00"])
  })

  it("conta só os preços considerados na coluna de preços", () => {
    const texto = textoDoPrecoDeReferencia(
      referencia({ itens: [itemDaReferencia({ coletados: 4, considerados: 3 })] }),
    )

    expect(tabelaDe(texto)?.[1]?.[1]).toBe("3")
  })

  it("forma declarada que esta versão da tela não conhece: escreve os números do servidor, sem nomear a forma", () => {
    // Servidor da API mais novo: a forma está declarada, o cliente não sabe o nome dela e marca formaDesconhecida.
    const texto = textoDoPrecoDeReferencia(referencia({ metodo: null, formaDesconhecida: true }))

    expect(texto.split("\n")[0]).toBe(
      "Os preços de referência foram apurados pela forma de cálculo declarada no processo, na forma do"
        + " Art. 23 da Lei nº 14.133/2021:",
    )
    const tabela = tabelaDe(texto)
    expect(tabela?.[0]).toEqual(["Item", "Preços", "Preço unitário", "Quantidade", "Valor total"])
    expect(tabela?.[1]).toEqual(["Papel A4", "3", "R$ 30,00", "100", "R$ 3.000,00"])
    expect(texto).toContain("Preço de referência total da contratação: R$ 3.000,00.")
    // A forma já está declarada: o texto não pede a declaração nem inventa um nome para ela.
    expect(texto).not.toContain("ainda não foi declarada")
    expect(texto).not.toContain("[Declarar a forma de cálculo")
    expect(texto).not.toContain("Adotou-se")
    expect(metodoDeclarado(texto)).toBeNull()
  })

  it("sem forma de cálculo declarada, não declara a média: mostra as três e deixa a lacuna (§138)", () => {
    // Homologação, 26/11/2026: o "Preencher" escrevia "Adotou-se como método de apuração a média", e o
    // ETP relia essa frase como a forma de cálculo do processo, que ninguém tinha escolhido.
    const texto = textoDoPrecoDeReferencia(
      referencia({
        metodo: null,
        itens: [itemDaReferencia({ precoUnitario: null, subtotal: null, pendencia: "sem-metodo" })],
        total: 0,
        completo: false,
      }),
    )

    expect(metodoDeclarado(texto)).toBeNull()
    expect(texto).not.toContain("Adotou-se")
    expect(texto).toContain("ainda não foi declarada")
    const tabela = tabelaDe(texto)
    expect(tabela?.[0]).toEqual(["Item", "Preços", "Média", "Mediana", "Menor preço"])
    expect(tabela?.[1]).toEqual(["Papel A4", "3", "R$ 30,00", "R$ 30,00", "R$ 20,00"])
    expect(texto).toContain("[Declarar a forma de cálculo da estimativa")
  })

  it("sem forma declarada, o item sem preço considerado fica com as três formas em branco, e não com zero", () => {
    // O único preço do toner foi desconsiderado: o servidor da API manda o item sem série.
    const texto = textoDoPrecoDeReferencia(
      referencia({
        metodo: null,
        itens: [
          itemDaReferencia({ precoUnitario: null, subtotal: null, pendencia: "sem-metodo" }),
          itemDaReferencia({
            itemId: "toner",
            descricao: "Toner",
            unidade: "UN",
            quantidade: 12,
            coletados: 1,
            considerados: 0,
            serie: null,
            precoUnitario: null,
            subtotal: null,
            pendencia: "sem-precos",
          }),
        ],
        total: 0,
        completo: false,
      }),
    )

    const tabela = tabelaDe(texto)
    expect(tabela?.[1]).toEqual(["Papel A4", "3", "R$ 30,00", "R$ 30,00", "R$ 20,00"])
    expect(tabela?.[2]).toEqual(["Toner", "0", "", "", ""])
    expect(texto).not.toContain("R$ 0,00")
  })

  it("item sem valor total diz o que falta, em vez de somar zero", () => {
    const texto = textoDoPrecoDeReferencia(
      referencia({
        metodo: "menor",
        itens: [
          itemDaReferencia({ quantidade: null, subtotal: null, precoUnitario: null, pendencia: "nao-somavel" }),
          itemDaReferencia({
            itemId: "caneta",
            descricao: "Caneta",
            coletados: 0,
            considerados: 0,
            serie: null,
            precoUnitario: null,
            subtotal: null,
            pendencia: "sem-precos",
          }),
          itemDaReferencia({
            itemId: "toner",
            descricao: "Toner",
            precoUnitario: null,
            subtotal: null,
            pendencia: "unidade-diferente",
          }),
        ],
        total: 0,
        completo: false,
      }),
    )

    // Somar zero faria a estimativa mentir; a lacuna diz o que falta.
    // A pendência é as secretarias pedirem o item em unidades diferentes: a quantidade existe, só não soma.
    expect(texto).toContain("Papel A4: [Igualar a unidade deste item entre os DFDs das secretarias.]")
    expect(texto).not.toContain("Informar a quantidade deste item")
    expect(texto).toContain("Caneta: [Registrar ao menos um preço considerado para este item.]")
    expect(texto).toContain("Toner: [Corrigir cada preço sem unidade ou em outra unidade")
    expect(texto).toContain("Preço de referência total da contratação: R$ 0,00")
  })

  it("preço sem unidade ou em outra unidade: o texto diz onde corrigir e o que a correção faz", () => {
    // O servidor da API dá a mesma pendência ao preço considerado sem unidade registrada (coleta antiga)
    // e ao que está em unidade diferente da do item.
    const texto = textoDoPrecoDeReferencia(
      referencia({
        itens: [
          itemDaReferencia({
            itemId: "toner",
            descricao: "Toner",
            unidade: "UN",
            precoUnitario: null,
            subtotal: null,
            pendencia: "unidade-diferente",
          }),
        ],
        total: 0,
        completo: false,
      }),
    )

    // O caminho que existe: "Corrigir" em Preços Coletados grava o preço na unidade do item.
    expect(texto).toContain(
      "Toner: [Corrigir cada preço sem unidade ou em outra unidade em Preços Coletados: ao salvar, ele passa"
        + " a valer pela unidade do item.]",
    )
    expect(texto).not.toContain("Corrigir a unidade dos preços coletados")
    expect(PENDENCIA_DO_ITEM["unidade-diferente"]).toBe("preço sem unidade ou em unidade diferente da do item")
  })

  it("item com preço que não se cota mais: o texto pede para conferir, e não manda incluir na demanda (decisão 181)", () => {
    // Regressão: o item fora da demanda saía com a frase do item de quantidade não somável, e ele nem está nela.
    const texto = textoDoPrecoDeReferencia(
      referencia({
        itens: [
          itemDaReferencia(),
          itemDaReferencia({
            itemId: "grampeador",
            descricao: "Grampeador de mesa",
            unidade: "UN",
            quantidade: null,
            precoUnitario: null,
            subtotal: null,
            pendencia: "fora-da-demanda",
          }),
        ],
      }),
    )

    expect(texto).toContain("Grampeador de mesa: [Conferir se este item ainda se compra: ele não está entre os itens que se cotam.]")
    expect(texto).not.toContain("Demanda Consolidada")
    expect(texto).not.toContain("Igualar a unidade deste item")
    // O item da demanda segue no total, que é o do servidor.
    expect(texto).toContain("Preço de referência total da contratação: R$ 3.000,00.")
  })

  it("item substituído na solução escolhida sai da memória: da tabela, das pendências e da atualização (decisão 181)", () => {
    const toner = itemDaReferencia({ itemId: "toner", descricao: "Toner preto", quantidade: null, precoUnitario: null,
      subtotal: null, pendencia: "fora-da-demanda" })
    const atualizacao = { indice: "IPCA-E", mesBase: "2026-03", mesFinal: "2026-11", indiceBase: 100, indiceFinal: 110,
      fator: 1.1, valorAtualizado: 330 }
    const pesquisa = {
      coletas: [coleta("Toner preto", "PNCP", "300,00", { itemId: "toner", atualizacao })],
      substituidos: new Set(["toner"]),
    }
    const texto = textoDoPrecoDeReferencia(referencia({ itens: [itemDaReferencia(), toner] }), pesquisa)
    expect(texto).toBe(textoDoPrecoDeReferencia(referencia()))

    const semMetodo = textoDoPrecoDeReferencia(referencia({ metodo: null, itens: [itemDaReferencia(), toner] }), pesquisa)
    expect(semMetodo).toContain("Papel A4")
    expect(semMetodo).not.toContain("Toner preto")
  })

  it("pendência que esta versão da tela não conhece: rótulo e orientação genéricos, sem lacuna em branco", () => {
    // Servidor da API mais novo: a pendência chega como "outra". O tipo do contrato pode ainda não a ter.
    const outra = "outra" as string as ItemDaReferencia["pendencia"]
    const texto = textoDoPrecoDeReferencia(
      referencia({
        itens: [itemDaReferencia({ precoUnitario: null, subtotal: null, pendencia: outra })],
        total: 0,
        completo: false,
      }),
    )

    expect(texto).toContain("Papel A4: [Conferir os preços deste item em Preços Coletados.]")
    expect(texto).not.toContain("[undefined]")
    expect(PENDENCIA_DO_ITEM.outra).toBe("Pendência na pesquisa de preços")
  })
})

describe("o preço desconsiderado no cálculo (§166)", () => {
  const fora = coleta("Papel A4", "Fornecedor", "90,00", {
    desconsiderada: { motivo: "Preço excessivamente elevado", em: "2026-12-21T12:00:00Z" },
  })
  /** O servidor calcula sem o preço desconsiderado: três preços, de 24 a 26. */
  const semOCaro = serieDoServidor({ menor: 24, maior: 26, media: 25, mediana: 25, variacaoPercentual: 8.3 })
  const serie = porItem(
    [coleta("Papel A4", "A", "24,00"), coleta("Papel A4", "B", "25,00"), coleta("Papel A4", "C", "26,00"), fora],
    comSeries({ "Papel A4": semOCaro }),
  )

  it("sai da série e do exame, e continua na lista", () => {
    const [item] = serie

    expect(item?.coletas).toHaveLength(4)
    expect(item?.desconsideradas).toEqual([fora])
    expect(item?.serie).toEqual(semOCaro)
    expect(item?.paraExame).toEqual([])
    expect(item?.serieCurta).toBe(false)
  })

  it("a série de três com um desconsiderado fica curta, pela conta do servidor", () => {
    const [item] = porItem(
      [coleta("Papel A4", "A", "24,00"), coleta("Papel A4", "B", "25,00"), fora],
      comSeries({ "Papel A4": serieDoServidor({ precos: 2, curta: true }) }),
    )

    expect(item?.serieCurta).toBe(true)
  })

  it("todos desconsiderados: o servidor manda o item sem série, e nada vira zero, NaN ou infinito", () => {
    const itens = porItem([fora], comSeries({ "Papel A4": null }))

    expect(itens[0]?.serie).toBeNull()
    expect(itens[0]?.paraExame).toEqual([])
    // Sem preço considerado o item também não chega a três.
    expect(itens[0]?.serieCurta).toBe(true)
    const texto = textoDaAnaliseCritica(itens)
    expect(tabelaDe(texto)?.[1]).toEqual(["Papel A4", "0", "", "", "", "", ""])
    expect(texto).not.toContain("R$ 0,00")
  })

  it("a série do documento lista o preço, com a situação e o motivo", () => {
    const texto = textoDaSerie(serie)

    const tabela = tabelaDe(texto)
    expect(tabela?.[0]?.at(-1)).toBe("Situação")
    expect(tabela?.filter((linha) => linha.at(-1) === "Desconsiderado")).toHaveLength(1)
    expect(tabela?.filter((linha) => linha.at(-1) === "Considerado")).toHaveLength(3)
    expect(texto).toContain(
      "Preço do item Papel A4 desconsiderado no cálculo: R$ 90,00 (Fornecedor). Motivo: Preço excessivamente elevado.",
    )
  })

  it("sem preço desconsiderado, a série não ganha a coluna da situação", () => {
    const texto = textoDaSerie(porItem([coleta("Papel A4", "A", "24,00")]))

    expect(tabelaDe(texto)?.[0]).not.toContain("Situação")
    expect(texto).not.toContain("desconsiderado")
  })

  it("a análise crítica escreve a série sem ele e registra o motivo", () => {
    const texto = textoDaAnaliseCritica(serie)

    expect(tabelaDe(texto)?.[1]).toEqual([
      "Papel A4", "3", "R$ 24,00", "R$ 26,00", "R$ 25,00", "R$ 25,00", "8,3%",
    ])
    expect(texto).toContain("desconsiderado no cálculo: R$ 90,00 (Fornecedor). Motivo: Preço excessivamente elevado.")
    // O destoante já foi tratado: não sobra colchete pedindo o critério.
    expect(texto).not.toContain("[Descrever")
  })

  it("o motivo que já termina em ponto não ganha outro", () => {
    const texto = textoDaSerie(
      porItem([
        coleta("Papel A4", "X", "90,00", {
          desconsiderada: { motivo: "Inexequível.", em: "2026-12-21T12:00:00Z" },
        }),
      ]),
    )

    expect(texto).toContain("Motivo: Inexequível.")
    expect(texto).not.toContain("Inexequível..")
  })
})

describe("os parâmetros prioritários (§166)", () => {
  it("só os incisos I e II são prioritários", () => {
    expect(ehPrioritaria("sistema-oficial")).toBe(true)
    expect(ehPrioritaria("contratacao-similar")).toBe(true)
    // Antes, procurar "§ 1º, I" no fundamento casava também com III, IV e V.
    expect(ehPrioritaria("referencia-publicada")).toBe(false)
    expect(ehPrioritaria("fornecedor")).toBe(false)
    expect(ehPrioritaria("notas-fiscais")).toBe(false)
    expect(ehPrioritaria("outra")).toBe(false)
  })

  it("a pesquisa só com fornecedores e mídia não usou fonte prioritária", () => {
    expect(
      usouFontePrioritaria([
        coleta("Papel A4", "Pesquisa direta", "24,00", { tipoDaFonte: "fornecedor" }),
        coleta("Papel A4", "Mídia", "25,00", { tipoDaFonte: "referencia-publicada" }),
      ]),
    ).toBe(false)
    expect(
      usouFontePrioritaria([
        coleta("Papel A4", "Pesquisa direta", "24,00", { tipoDaFonte: "fornecedor" }),
        coleta("Papel A4", "Painel de Preços / Compras.gov.br - CATMAT 641052", "25,00", {
          tipoDaFonte: "sistema-oficial",
        }),
      ]),
    ).toBe(true)
  })
})

describe("o método escolhido", () => {
  it("volta do texto já gravado na seção: não vive na memória da aba", () => {
    expect(metodoDeclarado(textoDoPrecoDeReferencia(referencia({ metodo: "menor" })))).toBe("menor")
    expect(metodoDeclarado(textoDoPrecoDeReferencia(referencia({ metodo: "media" })))).toBe("media")
    expect(metodoDeclarado(textoDoPrecoDeReferencia(referencia({ metodo: "mediana" })))).toBe("mediana")
  })

  it("sem a linha do método, não há escolha a restaurar", () => {
    expect(metodoDeclarado("Texto escrito à mão pelo servidor.")).toBeNull()
    // A linha existe mas não nomeia nenhum dos três métodos da IN.
    expect(
      metodoDeclarado("Adotou-se como método de apuração a moda dos preços obtidos."),
    ).toBeNull()
  })
})

describe("a unidade do preço na correção", () => {
  /** O item na demanda consolidada: a unidade e se a quantidade soma entre as secretarias. */
  const item = (unidade: string, somavel = true) => ({ unidade, somavel })

  it("preço em outra unidade: a correção passa o preço para a unidade do item", () => {
    expect(ajusteDaUnidade("CX", item("RESMA"))).toEqual({ de: "CX", para: "RESMA" })
    expect(avisoDoAjusteDaUnidade({ de: "CX", para: "RESMA" })).toBe(
      "Este preço foi registrado por CX. O item está em RESMA. Ao salvar, o preço passa a valer por RESMA:"
        + " confira o valor.",
    )
  })

  it("preço sem unidade registrada, caso da coleta antiga: a correção grava a unidade do item", () => {
    expect(ajusteDaUnidade("", item("RESMA"))).toEqual({ de: null, para: "RESMA" })
    expect(avisoDoAjusteDaUnidade({ de: null, para: "RESMA" })).toBe(
      "Este preço não tem unidade registrada. Ao salvar, passa a valer por RESMA: confira o valor.",
    )
  })

  it("compara como o servidor da API: sem diferença de caixa nem de espaço", () => {
    // PriceReference.sameUnit do back-end: maiúsculas, sem os espaços.
    expect(ajusteDaUnidade("resma", item("RESMA"))).toBeNull()
    expect(ajusteDaUnidade(" M LIN ", item("mlin"))).toBeNull()
    expect(ajusteDaUnidade("m\tlin", item("M LIN"))).toBeNull()
    // Acento não é normalizado lá, nem aqui.
    expect(ajusteDaUnidade("MES", item("MÊS"))).toEqual({ de: "MES", para: "MÊS" })
    // O espaço rígido não é espaço para o servidor: a unidade com ele é outra.
    expect(ajusteDaUnidade("M\u00a0LIN", item("M LIN"))).toEqual({ de: "M\u00a0LIN", para: "M LIN" })
  })

  it("mostra as unidades sem os espaços das pontas", () => {
    expect(ajusteDaUnidade(" CX ", item(" RESMA "))).toEqual({ de: "CX", para: "RESMA" })
  })

  it("item fora da demanda não tem unidade a adotar: a correção reenvia a unidade do preço", () => {
    expect(ajusteDaUnidade("CX", undefined)).toBeNull()
    expect(ajusteDaUnidade("", undefined)).toBeNull()
  })

  it("item da demanda sem unidade não tem o que emprestar ao preço", () => {
    expect(ajusteDaUnidade("CX", item(""))).toBeNull()
    expect(ajusteDaUnidade("", item("  "))).toBeNull()
  })

  it("item pedido em unidades diferentes pelas secretarias (não somável): não há troca a fazer", () => {
    // Regressão: a consolidação mostra a unidade da primeira secretaria (CX), mas o item do processo fica
    // sem unidade. A correção ia em branco, e o servidor apagava a unidade que o preço tinha.
    expect(ajusteDaUnidade("UN", item("CX", false))).toBeNull()
    expect(ajusteDaUnidade("", item("CX", false))).toBeNull()
    // Somável, a troca segue como antes.
    expect(ajusteDaUnidade("UN", item("CX", true))).toEqual({ de: "UN", para: "CX" })
  })
})

describe("a frase da consulta em erro", () => {
  it("com a mensagem do erro, ela vem depois da frase", () => {
    expect(fraseDoErro("Não foi possível calcular o preço de referência.", new Error("Erro interno."))).toBe(
      "Não foi possível calcular o preço de referência. Erro interno.",
    )
  })

  it("sem mensagem, ou só com espaços, fica a frase", () => {
    expect(fraseDoErro("Não foi possível carregar os itens dos DFDs.", new Error(""))).toBe(
      "Não foi possível carregar os itens dos DFDs.",
    )
    expect(fraseDoErro("Não foi possível carregar os itens dos DFDs.", new Error("  "))).toBe(
      "Não foi possível carregar os itens dos DFDs.",
    )
  })
})

describe("a frase da demanda sem itens", () => {
  it("é uma só, para os painéis de quantidades, de valor e da Cotação", () => {
    expect(SEM_ITENS_NOS_DFDS).toBe("Nenhum item nos DFDs. Cadastre na Demanda Consolidada.")
  })
})

describe("os textos com a conferência do servidor (§172)", () => {
  const conferencia = (resposta: object) => conferenciaDaApi(resposta as never)
  const justificado = (texto: string) => ({ open: false, justification: { text: texto, at: "2026-12-22T15:00:00Z" } })
  const PRIORITARIA = { rule: "PRIORITY_SOURCES", legalBasis: "IN 65/2021, art. 5º, § 1º", itemId: chaveDoItem("Papel A4") }
  const coletas = [coleta("Papel A4", "Pesquisa direta com fornecedores", "24,00", { fornecedor: "Papelaria Central" })]

  it("fontes: sem achado da norma, o texto não pede justificativa, mesmo sem fonte prioritária", () => {
    const texto = textoDasFontes(coletas, false, conferencia(conferenciaApi()))

    // A lista das fontes virou tabela, com o inciso e a conta de preços (§199).
    expect(tabelaDe(texto)?.[1]).toEqual(["Pesquisa direta com fornecedores", "1"])
    expect(texto).toContain("Foram identificados os seguintes fornecedores consultados:\n- Papelaria Central")
    expect(texto).not.toContain("[")
  })

  it("fontes: o item sem fonte prioritária sai com a justificativa gravada, ou com a lacuna do item", () => {
    const texto = textoDasFontes(
      [coleta("Papel A4", "Mídia especializada", "24,00")],
      false,
      conferencia(
        conferenciaComAchadosApi([
          achadoApi({ ...PRIORITARIA, ...justificado("Não há contratação similar na região") }),
          achadoApi({ ...PRIORITARIA, itemId: "item-caneta", item: "Caneta" }),
        ]),
      ),
    )

    expect(texto).toContain(
      "Papel A4: os parâmetros dos incisos I e II do Art. 23, § 1º, não foram utilizados."
        + " Justificativa: Não há contratação similar na região.",
    )
    expect(texto).toContain(
      "Caneta: [Justificar por que os parâmetros dos incisos I e II do Art. 23, § 1º (sistemas oficiais de preços"
        + " e contratações similares da Administração), não foram utilizados.]",
    )
    // Sem fornecedor identificado, o parágrafo deles não existe.
    expect(texto).not.toContain("Foram identificados")
  })

  it("cita os pedidos de cotação enviados e a justificativa de menos de três fornecedores (§174)", () => {
    const pedido = {
      numero: 2,
      fornecedor: "Alfa Papéis Ltda",
      escolha: "Atende o município.",
      situacao: "WAITING",
      prazoDeResposta: "2026-12-30",
      envio: { em: "2026-12-21", canal: "protocolo do órgão", observacao: null },
      desfecho: null,
    } as unknown as PedidoDeCotacao
    const poucos = { rule: "DIRECT_FEWER_THAN_THREE", element: "VIII", itemId: null, item: null }
    const comJustificativa = { open: false, justification: { text: "Só dois atuam na região", at: "2026-12-22T15:00:00Z" } }

    const texto = textoDasFontes(
      coletas, true, conferencia(conferenciaApi({ findings: [achadoApi({ ...poucos, ...comJustificativa })] })), [pedido],
    )
    expect(texto).toContain("- Pedido nº 2, Alfa Papéis Ltda. Enviado em 21/12/2026 por protocolo do órgão")
    expect(texto).toContain("Consultados que não enviaram proposta: Alfa Papéis Ltda.")
    expect(texto).toContain("Consulta a menos de três fornecedores na pesquisa direta: Só dois atuam na região.")
    expect(textoDasFontes(coletas, true, conferencia(conferenciaComAchadosApi([achadoApi(poucos)])))).toContain(
      "[Justificar a consulta a menos de três fornecedores na pesquisa direta.]",
    )
  })

  it("fontes: a escolha dos fornecedores da pesquisa direta sai justificada, ou com a lacuna", () => {
    const escolha = { rule: "SUPPLIER_CHOICE", element: "VIII", itemId: null, item: null }

    expect(
      textoDasFontes(coletas, true, conferencia(conferenciaApi({ findings: [achadoApi({ ...escolha, ...justificado("São os três do cadastro municipal!") })] }))),
    ).toContain("Escolha dos fornecedores consultados na pesquisa direta: São os três do cadastro municipal!")
    expect(textoDasFontes(coletas, true, conferencia(conferenciaComAchadosApi([achadoApi(escolha)])))).toContain(
      "[Justificar a escolha dos fornecedores consultados na pesquisa direta.]",
    )
  })

  it("análise: o mínimo é o da norma do processo, e não os três preços de antes", () => {
    const itens = porItem(
      [coleta("Papel A4", "Painel", "24,00")],
      comSeries({ "Papel A4": serieDoServidor({ precos: 1, menor: 24, maior: 24, media: 24, mediana: 24, variacaoPercentual: 0, curta: true }) }),
    )

    // Só a lei: um preço basta, e o servidor não manda o achado.
    expect(textoDaAnaliseCritica(itens, conferencia(conferenciaApi()))).not.toContain("[Justificar")
    expect(textoDaAnaliseCritica(itens, conferencia(conferenciaComAchadosApi([achadoApi({ itemId: chaveDoItem("Papel A4") })])))).toContain(
      "Papel A4: [Justificar a apuração sobre conjunto de menos de três preços",
    )
    // A norma do órgão pede cinco: o texto diz cinco.
    const norma = conferenciaApi().norm
    const deCinco = { norm: { ...norma, parameters: { ...norma.parameters, minimumPrices: 5 } } }
    expect(
      textoDaAnaliseCritica(
        itens,
        conferencia(conferenciaComAchadosApi([achadoApi({ itemId: chaveDoItem("Papel A4") })], deCinco)),
      ),
    ).toContain("Papel A4: [Justificar a apuração sobre conjunto de menos de cinco preços")
  })

  it("análise: as justificativas gravadas entram no texto, com o aviso de dispersão e a linha De acordo", () => {
    const caro = coleta("Papel A4", "Fornecedor", "90,00")
    const itemId = chaveDoItem("Papel A4")
    const itens = porItem(
      [coleta("Papel A4", "Painel", "24,00"), caro, coleta("Caneta", "Painel", "2,00")],
      comSeries({
        "Papel A4": serieDoServidor({
          precos: 2,
          menor: 24,
          maior: 90,
          media: 57,
          mediana: 57,
          variacaoPercentual: 275,
          curta: true,
          destoantes: [caro.id],
          coeficienteDeVariacao: 81.9,
        }),
        Caneta: null,
      }),
    )
    const texto = textoDaAnaliseCritica(
      itens,
      conferencia(
        conferenciaApi({
          approvalLine: true,
          findings: [
            achadoApi({ itemId, ...justificado("Só dois fornecedores atendem a região") }),
            achadoApi({ rule: "DEVIATING_KEPT", itemId, ...justificado("Marca de referência do órgão.") }),
            achadoApi({ rule: "HIGH_VARIATION", level: "WARN", itemId, open: false, message: "Coeficiente de variação de 81,9%, acima de 25%." }),
            achadoApi({ rule: "HIGH_VARIATION", level: "WARN", itemId: "outro", open: false, message: "De outro item." }),
          ],
        }),
      ),
    )

    const tabela = tabelaDe(texto)
    expect(tabela?.[0]).toEqual(["Item", "Preços", "Menor", "Maior", "Média", "Mediana", "Variação", "Coef. de Variação"])
    // A Caneta não tem preço considerado: a linha fica sem estatística também na coluna nova.
    expect(tabela?.[1]).toEqual(["Caneta", "0", "", "", "", "", "", ""])
    expect(tabela?.[2]).toEqual(["Papel A4", "2", "R$ 24,00", "R$ 90,00", "R$ 57,00", "R$ 57,00", "275,0%", "81,9%"])
    expect(texto).toContain(
      "Papel A4: apuração sobre menos preços que o mínimo da norma. Justificativa: Só dois fornecedores atendem a região.",
    )
    expect(texto).toContain("R$ 90,00 (Fornecedor). Mantidos na série. Justificativa: Marca de referência do órgão.")
    expect(texto).toContain("Papel A4: Coeficiente de variação de 81,9%, acima de 25%.")
    expect(texto).not.toContain("De outro item.")
    expect(texto.endsWith("Autoridade competente: ______________________________")).toBe(true)
  })

  it("análise: o preço que deixou de valer na origem sai com a justificativa, nas palavras que o servidor reconhece (§199)", () => {
    const itens = porItem([coleta("Papel A4", "Painel", "24,00")], comSeries({ "Papel A4": serieDoServidor() }))
    const achado = { rule: "ORIGIN_NOT_VALID", itemId: chaveDoItem("Papel A4") }

    expect(
      textoDaAnaliseCritica(itens, conferencia(conferenciaApi({ findings: [achadoApi({ ...achado, ...justificado("A compra foi refeita") })] }))),
    ).toContain(
      "Papel A4: preços que deixaram de valer na origem e seguem na série. Justificativa: A compra foi refeita.",
    )
    expect(textoDaAnaliseCritica(itens, conferencia(conferenciaComAchadosApi([achadoApi(achado)])))).toContain(
      "Papel A4: [Justificar os preços que deixaram de valer na origem e seguem na série, ou desconsiderá-los.]",
    )
  })

  it("análise: o destoante sem justificativa segue com a lacuna, e a série sem coeficiente fica com a célula vazia", () => {
    const caro = coleta("Papel A4", "Fornecedor", "90,00")
    const itens = porItem(
      [coleta("Papel A4", "Painel", "24,00"), coleta("Papel A4", "Notas", "25,00"), caro, coleta("Caneta", "Painel", "2,00")],
      comSeries({
        "Papel A4": serieDoServidor({ destoantes: [caro.id], coeficienteDeVariacao: 81.9 }),
        Caneta: serieDoServidor({ precos: 1 }),
      }),
    )
    const texto = textoDaAnaliseCritica(itens, conferencia(conferenciaApi()))

    expect(texto).toContain("[Descrever, de forma fundamentada, o critério adotado para mantê-los ou desconsiderá-los.]")
    expect(tabelaDe(texto)?.[1]?.at(-1)).toBe("")
    expect(texto).not.toContain("Autoridade competente")
  })
})

describe("a atualização do preço pelo índice (§173)", () => {
  const conferencia = (resposta: object) => conferenciaDaApi(resposta as never)
  const ATUALIZACAO = {
    indice: "IPCA-E",
    mesBase: "2026-03",
    mesFinal: "2026-11",
    indiceBase: 7400.12,
    indiceFinal: 7583.73,
    fator: 1.024812,
    valorAtualizado: 24.6,
  }
  const atualizada = coleta("Papel A4", "PNCP", "24,00", { atualizacao: ATUALIZACAO })
  const digitada = coleta("Papel A4", "Fornecedor", "26,00")
  const DISPENSA = {
    rule: "PRICE_UPDATE_OFF",
    legalBasis: "Lei 14.133/2021, art. 23, § 1º, I e II; IN 65/2021, art. 5º, I e II",
    itemId: null,
    item: null,
    message: "2 preços de base pública de mês anterior ao da pesquisa, sem atualização pelo índice.",
  }

  it("o mês sai como o documento o escreve, e o que não é mês sai como veio", () => {
    expect(mesPorExtenso("2026-03")).toBe("03/2026")
    expect(mesPorExtenso("março")).toBe("março")
  })

  it("o valor que entra na série é o atualizado, e sem atualização é o coletado", () => {
    expect(valorNaSerie(atualizada)).toBe(24.6)
    expect(valorNaSerie(digitada)).toBe(26)
  })

  it("a frase da tela diz o índice, os dois meses, o valor e o fator com seis casas", () => {
    expect(fraseDaAtualizacao(ATUALIZACAO)).toBe(
      "Atualizado pelo IPCA-E de 03/2026 a 11/2026: R$ 24,60 (fator 1,024812)",
    )
  })

  it("a série ganha a coluna do valor atualizado e a frase que a explica, só quando algum preço foi atualizado", () => {
    const texto = textoDaSerie(porItem([atualizada, digitada]))

    const tabela = tabelaDe(texto)
    expect(tabela?.[0]).toEqual(["Item", "Fonte", "Fornecedor", "Data da coleta", "Valor unitário", "Valor atualizado"])
    expect(tabela?.[1]?.slice(-2)).toEqual(["R$ 24,00", "R$ 24,60"])
    // O preço digitado não tem data do preço na fonte: a célula fica vazia.
    expect(tabela?.[2]?.slice(-2)).toEqual(["R$ 26,00", ""])
    expect(texto).toContain("foi atualizado pelo IPCA-E até o mês da pesquisa")
    expect(texto).toContain("é o valor atualizado que entra no cálculo")

    const semAtualizacao = textoDaSerie(porItem([digitada]))
    expect(tabelaDe(semAtualizacao)?.[0]).not.toContain("Valor atualizado")
    expect(semAtualizacao).not.toContain("atualizado pelo")
  })

  it("a análise crítica diz o destoante pelo valor que entrou na série", () => {
    const itens = porItem(
      [atualizada, digitada, coleta("Papel A4", "Notas", "25,00")],
      comSeries({ "Papel A4": serieDoServidor({ destoantes: [atualizada.id] }) }),
    )

    expect(textoDaAnaliseCritica(itens)).toContain("merecem exame: R$ 24,60 (PNCP)")
  })

  it("a memória traz a atualização de cada preço considerado: valor, meses com o índice, fator e valor atualizado", () => {
    const fora = coleta("Papel A4", "Compras.gov.br", "30,00", {
      atualizacao: { ...ATUALIZACAO, valorAtualizado: 30.74 },
      desconsiderada: { em: "2026-12-01T12:00:00Z", motivo: "Preço da caixa." },
    })
    const texto = textoDoPrecoDeReferencia(referencia(), { coletas: [atualizada, digitada, fora] })

    expect(texto).toContain("foram atualizados pelo IPCA-E (IBGE), pela razão entre o número-índice do mês final e o do")
    const tabelas = partesDoTexto(texto).flatMap((parte) => (parte.tipo === "tabela" ? [parte.linhas] : []))
    expect(tabelas).toHaveLength(2)
    expect(tabelas[1]).toEqual([
      ["Item", "Fonte", "Valor coletado", "Mês do preço (índice)", "Mês final (índice)", "Fator", "Valor atualizado"],
      ["Papel A4", "PNCP", "R$ 24,00", "03/2026 (7.400,12)", "11/2026 (7.583,73)", "1,024812", "R$ 24,60"],
    ])
    // O total continua antes da memória da atualização: é a linha que a estimativa relê.
    expect(texto.indexOf("Preço de referência total da contratação")).toBeLessThan(texto.indexOf("foram atualizados"))
  })

  it("sem coletas, ou sem preço atualizado, a memória é a de antes", () => {
    const antes = textoDoPrecoDeReferencia(referencia())

    expect(textoDoPrecoDeReferencia(referencia(), {})).toBe(antes)
    expect(textoDoPrecoDeReferencia(referencia(), { coletas: [digitada], conferencia: conferencia(conferenciaApi()) })).toBe(
      antes,
    )
    expect(antes.endsWith("Preço de referência total da contratação: R$ 3.000,00.")).toBe(true)
  })

  it("a atualização dispensada sai com a justificativa gravada, ou com a lacuna", () => {
    const justificada = textoDoPrecoDeReferencia(referencia(), {
      coletas: [digitada],
      conferencia: conferencia(
        conferenciaApi({
          findings: [
            achadoApi({
              ...DISPENSA,
              open: false,
              justification: { text: "Preços de ata vigente, sem reajuste previsto", at: "2026-12-22T15:00:00Z" },
            }),
          ],
        }),
      ),
    })
    expect(
      justificada.endsWith(
        "Os preços de base pública entraram sem atualização pelo índice. Justificativa: Preços de ata vigente, sem"
          + " reajuste previsto.",
      ),
    ).toBe(true)

    const aberta = textoDoPrecoDeReferencia(referencia(), {
      coletas: [digitada],
      conferencia: conferencia(conferenciaComAchadosApi([achadoApi(DISPENSA)])),
    })
    expect(aberta).toContain("[Justificar por que os preços de base pública de mês anterior ao da pesquisa entraram sem")
    expect(aberta).toContain("ou escolher o índice de atualização.]")
  })

  it("o preço que ficou sem o número do índice aparece com a frase do servidor", () => {
    const AVISO = "1 preço segue sem atualização: o IPCA-E do mês do preço ainda não está disponível. O valor entra como veio da fonte."
    const texto = textoDoPrecoDeReferencia(referencia(), {
      coletas: [atualizada],
      conferencia: conferencia(
        conferenciaApi({
          findings: [
            achadoApi({ ...DISPENSA, rule: "PRICE_UPDATE_UNAVAILABLE", level: "WARN", open: false, message: AVISO }),
          ],
        }),
      ),
    })

    expect(texto.endsWith(AVISO)).toBe(true)
    expect(texto).not.toContain("[Justificar")
  })
})

/** As fontes complementares nos textos da Cotação (§176; ADR-161 do back-end). */
describe("preço por fração de centavo, sítio e teto da CMED", () => {
  it("a série traz as quatro casas e, no sítio e na mídia, a hora do acesso", () => {
    const texto = textoDaSerie(
      porItem([
        coleta("Losartana", "Banco de Preços em Saúde", "0,0749"),
        coleta("Losartana", "Sítio eletrônico: loja.com.br", "0,09", {
          referencia: { tipo: "WEBSITE", endereco: "https://loja.com.br/p" },
        }),
      ]),
    )
    expect(tabelaDe(texto)?.slice(1)).toEqual([
      ["Losartana", "Banco de Preços em Saúde", "", "20/08/2026", "R$ 0,0749"],
      ["Losartana", "Sítio eletrônico: loja.com.br", "", "20/08/2026 às 11:30", "R$ 0,09"],
    ])
  })

  it("a memória traz o preço unitário com as quatro casas, o total em centavos e o teto do item", () => {
    const texto = textoDoPrecoDeReferencia(
      referencia({ itens: [itemDaReferencia({ quantidade: 100000, precoUnitario: 0.0749, subtotal: 7490 })], total: 7490 }),
      {
        coletas: [],
        conferencia: conferenciaDaApi(
          conferenciaApi({
            ceilings: [
              { itemId: "papel-a4", presentation: "Losartana 50 mg", packagePrice: 2.5, unitsPerPackage: 30, unitCeiling: 0.0833, listDate: "2026-12-10" },
            ],
          }) as never,
        ),
      },
    )
    expect(tabelaDe(texto)?.[1]).toEqual(["Papel A4", "3", "R$ 0,0749", "100.000", "R$ 7.490,00"])
    expect(texto).toContain("teto de preço da CMED para compra pública (PMVG) de R$ 0,0833 por unidade")
    expect(texto.endsWith("O preço apurado não passa do teto.")).toBe(true)
  })
})
