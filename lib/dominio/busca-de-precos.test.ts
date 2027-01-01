import { describe, expect, it } from "vitest"

import type { MarcaDaIa } from "@/lib/api/busca-de-precos-client"
import type { ColetaDePreco } from "@/lib/api/procurement-client"
import {
  avisoDeAfrouxamento,
  casamentoParcial,
  codigoInicial,
  codigoValido,
  compativeisPrimeiro,
  etiquetaDaProximidade,
  MAXIMO_DO_TEXTO_DA_BUSCA,
  MODOS_DA_BUSCA,
  municipioProcuravel,
  nomeDoMunicipio,
  orgaoDoCandidato,
  procuravelNoCatalogo,
  textoInicial,
  ESFERAS_DA_BUSCA,
  etiquetaDaIa,
  impedimentoDaImportacao,
  impedimentosDoCandidato,
  janelaDoPeriodo,
  marcasDoCandidato,
  pedeEquivalencia,
  pendentesDeTriagem,
  PERIODOS_DA_BUSCA,
  resumoDaImportacao,
  selecionavel,
  TIPOS_DO_CATALOGO,
  UFS_DA_BUSCA,
  contagemDaBusca,
  ESPERA_DO_USO_MS,
  MAXIMO_DE_RELEITURAS,
  intervaloDaSugestao,
  unidadesADeclarar,
  usoDoCodigo,
} from "@/lib/dominio/busca-de-precos"

/** As regras da tela da busca assistida (§170): nenhuma calcula preço nem converte unidade. */
describe("filtros da busca", () => {
  it("oferece até um ano, as três esferas, o país todo e as 27 UFs, material e serviço", () => {
    expect(PERIODOS_DA_BUSCA.map((periodo) => periodo.value)).toEqual(["12", "6", "3"])
    expect(ESFERAS_DA_BUSCA.map((esfera) => esfera.value)).toEqual(["", "MUNICIPAL", "STATE", "FEDERAL"])
    expect(UFS_DA_BUSCA).toHaveLength(28)
    expect(UFS_DA_BUSCA[0]).toEqual({ value: "", label: "Todo o país" })
    expect(UFS_DA_BUSCA.map((uf) => uf.value)).toContain("ES")
    expect(TIPOS_DO_CATALOGO.map((tipo) => tipo.value)).toEqual(["MATERIAL", "SERVICE"])
  })

  it("doze meses vai sem datas: é o padrão do servidor", () => {
    expect(janelaDoPeriodo("12", "2026-12-22")).toEqual({})
    expect(janelaDoPeriodo("24", "2026-12-22")).toEqual({})
  })

  it("seis e três meses contam para trás a partir de hoje, virando o ano", () => {
    expect(janelaDoPeriodo("6", "2026-12-22")).toEqual({ de: "2026-06-22", ate: "2026-12-22" })
    expect(janelaDoPeriodo("3", "2026-12-22")).toEqual({ de: "2026-09-22", ate: "2026-12-22" })
    expect(janelaDoPeriodo("3", "2027-02-10")).toEqual({ de: "2026-11-10", ate: "2027-02-10" })
  })

  it("o dia que o mês de início não tem vira o último dele", () => {
    expect(janelaDoPeriodo("3", "2026-05-31")).toEqual({ de: "2026-02-28", ate: "2026-05-31" })
    expect(janelaDoPeriodo("6", "2026-08-31")).toEqual({ de: "2026-02-28", ate: "2026-08-31" })
    expect(janelaDoPeriodo("3", "2028-05-30")).toEqual({ de: "2028-02-29", ate: "2028-05-30" })
  })
})

describe("código do catálogo", () => {
  const coleta = (extras: Partial<ColetaDePreco>): ColetaDePreco => ({
    id: "c",
    itemId: "item-1",
    item: "Papel A4",
    unidade: "RESMA",
    fonte: "Painel",
    valorUnitario: "20,00",
    coletadoEm: "2026-12-01T12:00:00Z",
    documento: null,
    registradaEm: "2026-12-01T12:00:00Z",
    tipoDaFonte: "sistema-oficial",
    desconsiderada: null,
    ...extras,
  })
  const origem = (codigoCatalogo: string | null, tipoDoCatalogo: "MATERIAL" | "SERVICE" | null) => ({
    base: "COMPRAS_GOV_PRICE_SEARCH",
    registro: "1",
    compra: "2",
    orgao: null,
    uf: null,
    municipio: null,
    dataDaCompra: null,
    dataDoResultado: "2026-11-01",
    unidadeDaFonte: null,
    link: null,
    conferencia: "CONFIRMED" as const,
    conferida: true,
    precoConfere: true,
    codigoCatalogo,
    tipoDoCatalogo,
  })

  it("começa pelo código que a demanda informou", () => {
    expect(codigoInicial({ id: "item-1", codigoCatalogo: " 461819 " }, [])).toEqual({ codigo: "461819" })
  })

  it("sem código na demanda, usa o do preço importado mais recente do item", () => {
    const coletas = [
      coleta({ id: "digitada" }),
      coleta({ id: "antiga", registradaEm: "2026-12-01T12:00:00Z", origem: origem("111", "SERVICE") }),
      coleta({ id: "recente", registradaEm: "2026-12-20T12:00:00Z", origem: origem("461819", "MATERIAL") }),
      coleta({ id: "de-outro-item", itemId: "item-2", registradaEm: "2026-12-21T12:00:00Z", origem: origem("9", null) }),
      coleta({ id: "sem-codigo", registradaEm: "2026-12-22T12:00:00Z", origem: origem(null, null) }),
    ]

    expect(codigoInicial({ id: "item-1" }, coletas)).toEqual({ codigo: "461819", tipo: "MATERIAL" })
    expect(codigoInicial({ id: "item-2", codigoCatalogo: "  " }, coletas)).toEqual({ codigo: "9" })
  })

  it("o código do preço que veio do índice do PNCP não é proposto: pode ser de outro catálogo", () => {
    const doIndice = { ...origem("777", "MATERIAL"), base: "PNCP_INDEX", compra: null }
    const coletas = [
      coleta({ id: "da-base", registradaEm: "2026-12-01T12:00:00Z", origem: origem("461819", "MATERIAL") }),
      coleta({ id: "do-indice", registradaEm: "2026-12-22T12:00:00Z", origem: doIndice }),
    ]

    expect(codigoInicial({ id: "item-1" }, coletas)).toEqual({ codigo: "461819", tipo: "MATERIAL" })
    expect(codigoInicial({ id: "item-1" }, [coletas[1]!])).toBeNull()
  })

  it("o código do preço do Banco de Preços em Saúde é proposto: o CATMAT é o mesmo (§176)", () => {
    const daSaude = { ...origem("268861", "MATERIAL"), base: "HEALTH_PRICE_BANK", compra: null }
    expect(codigoInicial({ id: "item-1" }, [coleta({ origem: daSaude })])).toEqual({ codigo: "268861", tipo: "MATERIAL" })
  })

  it("sem código e sem preço importado, não propõe nada", () => {
    expect(codigoInicial({ id: "item-1" }, [])).toBeNull()
    expect(codigoInicial({ id: "item-1" }, [coleta({})])).toBeNull()
  })

  it("aceita de 1 a 9 dígitos", () => {
    expect(codigoValido("461819")).toBe(true)
    expect(codigoValido(" 7 ")).toBe(true)
    expect(codigoValido("")).toBe(false)
    expect(codigoValido("1234567890")).toBe(false)
    expect(codigoValido("46a819")).toBe(false)
  })

  it("conta os preços achados, e não afirma zero quando alguma base não respondeu", () => {
    expect(contagemDaBusca(0, ["ANSWERED"])).toBe("0 preços encontrados.")
    expect(contagemDaBusca(0, [])).toBe("0 preços encontrados.")
    expect(contagemDaBusca(1, ["ANSWERED"])).toBe("1 preço encontrado.")
    expect(contagemDaBusca(5310, ["ANSWERED"])).toBe("5.310 preços encontrados.")
    expect(contagemDaBusca(0, ["UNAVAILABLE"])).toBeNull()
    expect(contagemDaBusca(0, ["ANSWERED", "PARTIAL"])).toBeNull()
    // O que veio pela metade ainda é contado.
    expect(contagemDaBusca(12, ["PARTIAL"])).toBe("12 preços encontrados.")
  })

  it("relê a sugestão enquanto a base pública responde, até o teto de releituras", () => {
    expect(intervaloDaSugestao(true, 1)).toBe(ESPERA_DO_USO_MS)
    expect(intervaloDaSugestao(true, MAXIMO_DE_RELEITURAS)).toBe(ESPERA_DO_USO_MS)
    expect(intervaloDaSugestao(true, MAXIMO_DE_RELEITURAS + 1)).toBe(false)
    expect(intervaloDaSugestao(false, 1)).toBe(false)
    // Antes da primeira resposta não há o que reler.
    expect(intervaloDaSugestao(undefined, 0)).toBe(false)
    expect(ESPERA_DO_USO_MS * MAXIMO_DE_RELEITURAS).toBeGreaterThan(60_000)
  })

  it("diz quantos preços o código tem na base", () => {
    expect(usoDoCodigo(null)).toBe("Preços ainda não contados")
    expect(usoDoCodigo(0)).toBe("Nenhum preço em 12 meses")
    expect(usoDoCodigo(1)).toBe("1 preço em 12 meses")
    expect(usoDoCodigo(32730)).toBe("32.730 preços em 12 meses")
  })
})

describe("candidatos", () => {
  it("rotula as marcas que conhece e cala a que não conhece", () => {
    expect(
      marcasDoCandidato({
        marcas: [
          "HIGHEST_DISCOUNT",
          "NATURAL_PERSON_SUPPLIER",
          "NO_UNIT",
          "PRICE_FAR_FROM_ESTIMATE",
          "PRICE_FAR_FROM_OTHERS",
          "PRICE_ROUNDED_BY_SOURCE",
          "QUANTITY_ONE",
          "REPEATED_ITEM_IN_PURCHASE",
          "RESULT_BEFORE_PUBLICATION",
          "RESULT_DATE_OUTSIDE_WINDOW",
          "UNIT_DIFFERS_FROM_ITEM",
          "UNIT_WITHOUT_SIZE",
          "MARCA_DE_SERVIDOR_MAIS_NOVO",
        ],
      }),
    ).toEqual([
      "Maior desconto",
      "Fornecedor pessoa física",
      "Sem unidade na fonte",
      "Preço distante do estimado na compra",
      "Preço distante dos demais",
      "Preço arredondado pela fonte",
      "Quantidade 1",
      "Item repetido na compra",
      "Resultado anterior à publicação",
      "Resultado fora do período",
      "Unidade diferente da do item",
      "Unidade sem tamanho",
    ])
  })

  it("diz por que o candidato não entra", () => {
    const livre = { impedimentos: [], importavel: true, jaImportado: false }
    expect(impedimentosDoCandidato(livre)).toEqual([])
    expect(impedimentosDoCandidato({ ...livre, jaImportado: true })).toEqual(["Já está na pesquisa"])
    expect(
      impedimentosDoCandidato({
        impedimentos: ["INVALID_DISCOUNT", "PRICE_ABOVE_LIMIT", "PRICE_BELOW_ONE_CENT"],
        importavel: false,
        jaImportado: false,
      }),
    ).toEqual(["Desconto inválido na fonte", "Preço acima do que a pesquisa aceita", "Preço abaixo do que a pesquisa aceita"])
    // O impedimento que a tela não conhece ainda impede: ela diz que não dá, sem inventar o motivo.
    expect(impedimentosDoCandidato({ impedimentos: ["NOVO"], importavel: false, jaImportado: false })).toEqual([
      "Não pode ser importado",
    ])
  })

  it("só marca o que é importável e ainda não está na pesquisa; a marca da IA não impede", () => {
    expect(selecionavel({ importavel: true, jaImportado: false })).toBe(true)
    expect(selecionavel({ importavel: false, jaImportado: false })).toBe(false)
    expect(selecionavel({ importavel: true, jaImportado: true })).toBe(false)
  })

  it.each<[MarcaDaIa, string, string]>([
    [{ veredito: "COMPATIBLE", motivo: "SAME_OBJECT", nota: null }, "IA: compatível", "success"],
    // O compatível não leva motivo, mesmo que o servidor mande outro.
    [{ veredito: "COMPATIBLE", motivo: "KIT_OR_BUNDLE", nota: null }, "IA: compatível", "success"],
    [{ veredito: "DOUBTFUL", motivo: "DIFFERENT_SPECIFICATION", nota: null }, "IA: duvidoso, outra especificação", "warning"],
    [{ veredito: "DOUBTFUL", motivo: "INSUFFICIENT_DESCRIPTION", nota: null }, "IA: duvidoso, descrição insuficiente", "warning"],
    [{ veredito: "INCOMPATIBLE", motivo: "DIFFERENT_UNIT", nota: null }, "IA: incompatível, outra unidade", "danger"],
    [{ veredito: "INCOMPATIBLE", motivo: "KIT_OR_BUNDLE", nota: null }, "IA: incompatível, kit ou conjunto", "danger"],
    [{ veredito: "INCOMPATIBLE", motivo: "DIFFERENT_SCOPE", nota: null }, "IA: incompatível, outro escopo", "danger"],
    [{ veredito: "INCOMPATIBLE", motivo: "COMPATIBLE_PRODUCT", nota: null }, "IA: incompatível, similar, e não o original", "danger"],
    [{ veredito: "INCOMPATIBLE", motivo: "MOTIVO_NOVO", nota: null }, "IA: incompatível", "danger"],
    [{ veredito: "INCOMPATIBLE", motivo: "DIFFERENT_UNIT", nota: null, porRegra: true }, "Regra: incompatível, outra unidade", "danger"],
    // Falta dado: não é dúvida sobre o produto, e a etiqueta diz isso.
    [{ veredito: "DOUBTFUL", motivo: "INSUFFICIENT_DESCRIPTION", nota: null, indeterminado: true }, "IA: falta dado para decidir", "warning"],
  ])("a etiqueta da IA para %o é '%s'", (ia, texto, tom) => {
    expect(etiquetaDaIa(ia)).toEqual({ texto, tom })
  })
})

describe("importação", () => {
  const igual = { marcas: [], unidadeDaFonte: "RESMA" }
  const emCaixa = { marcas: ["UNIT_DIFFERS_FROM_ITEM"], unidadeDaFonte: "CAIXA" }
  const semUnidade = { marcas: ["NO_UNIT", "UNIT_DIFFERS_FROM_ITEM"], unidadeDaFonte: null }

  it("pede a declaração só para a unidade diferente da do item, uma vez por unidade", () => {
    expect(pedeEquivalencia(igual)).toBe(false)
    expect(pedeEquivalencia(emCaixa)).toBe(true)
    expect(unidadesADeclarar([igual])).toEqual([])
    expect(unidadesADeclarar([igual, emCaixa, emCaixa, semUnidade])).toEqual(["CAIXA", "sem unidade"])
  })

  it("o botão travado diz o que falta", () => {
    expect(impedimentoDaImportacao([], false)).toBe("Marque os preços que entram na pesquisa.")
    expect(impedimentoDaImportacao([igual], false)).toBeNull()
    expect(impedimentoDaImportacao([igual, emCaixa], false)).toBe("Declare a equivalência das unidades para importar.")
    expect(impedimentoDaImportacao([igual, emCaixa], true)).toBeNull()
  })

  it("conta o que entrou, o que foi recusado e diz se parou", () => {
    expect(resumoDaImportacao({ importados: 1, recusas: [], falha: null })).toBe("1 preço importado.")
    expect(resumoDaImportacao({ importados: 12, recusas: [], falha: null })).toBe("12 preços importados.")
    expect(
      resumoDaImportacao({ importados: 0, recusas: [{ registro: "1", mensagem: "Cancelado." }], falha: null }),
    ).toBe("0 preços importados. 1 recusado.")
    expect(
      resumoDaImportacao({
        importados: 10,
        recusas: [
          { registro: "1", mensagem: "Cancelado." },
          { registro: "2", mensagem: "Já está na pesquisa." },
        ],
        falha: "A busca venceu. Busque de novo para importar.",
      }),
    ).toBe("10 preços importados. 2 recusados. A importação parou: A busca venceu. Busque de novo para importar.")
  })
})

describe("triagem da IA", () => {
  const marca: MarcaDaIa = { veredito: "COMPATIBLE", motivo: "SAME_OBJECT", nota: null }

  it("só vai à IA o que está à vista, sem marca e ainda não pedido, até o lote", () => {
    const aVista = [
      { registro: "1", ia: marca },
      { registro: "2", ia: null },
      { registro: "3", ia: null },
      { registro: "4", ia: null },
      { registro: "5", ia: null },
      { registro: "6", ia: null },
    ]

    expect(pendentesDeTriagem(aVista, { "2": marca }, new Set(["3"]), 2)).toEqual(["4", "5"])
    expect(pendentesDeTriagem(aVista, {}, new Set(), 50)).toEqual(["2", "3", "4", "5", "6"])
    expect(pendentesDeTriagem(aVista, { "2": marca }, new Set(["3", "4", "5", "6"]), 50)).toEqual([])
    // O nome de registro que todo objeto herda não conta como marca já dada.
    expect(pendentesDeTriagem([{ registro: "constructor", ia: null }], {}, new Set(), 50)).toEqual(["constructor"])
  })
})

/** A busca por texto nas compras do PNCP (§171). */
describe("busca por texto", () => {
  it("oferece os três caminhos, com o do código primeiro", () => {
    expect(MODOS_DA_BUSCA).toEqual([
      { key: "CODIGO", label: "Pelo Código do Catálogo" },
      { key: "TEXTO", label: "Pelo Texto, no PNCP" },
      { key: "SAUDE", label: "Banco de Preços em Saúde" },
    ])
  })

  it("começa pela descrição do item, aparada e até o que o servidor lê", () => {
    expect(textoInicial("  Papel sulfite A4  ")).toBe("Papel sulfite A4")
    expect(textoInicial("x".repeat(400))).toHaveLength(MAXIMO_DO_TEXTO_DA_BUSCA)
    expect(MAXIMO_DO_TEXTO_DA_BUSCA).toBe(300)
  })

  it("escreve o município com a UF, e só procura com duas letras ou mais", () => {
    expect(nomeDoMunicipio({ nome: "Vitória", uf: "ES" })).toBe("Vitória (ES)")
    expect(municipioProcuravel("vi")).toBe(true)
    expect(municipioProcuravel(" v ")).toBe(false)
    expect(municipioProcuravel("")).toBe(false)
  })

  it("etiqueta a compra do mesmo município, da mesma UF e da mesma região; a do resto do país não", () => {
    expect(etiquetaDaProximidade("CITY")).toBe("Mesmo município")
    expect(etiquetaDaProximidade("STATE")).toBe("Mesma UF")
    expect(etiquetaDaProximidade("REGION")).toBe("Mesma região")
    expect(etiquetaDaProximidade("COUNTRY")).toBeNull()
    expect(etiquetaDaProximidade(null)).toBeNull()
  })

  it("avisa quando a busca aceitou parte das palavras, e só então", () => {
    expect(avisoDeAfrouxamento({ palavras: ["papel", "sulfit", "a4"], exigidas: 3 })).toBeNull()
    expect(avisoDeAfrouxamento({ palavras: [], exigidas: 0 })).toBeNull()
    expect(avisoDeAfrouxamento({ palavras: ["papel", "sulfit", "a4"], exigidas: 2 })).toBe(
      "Poucos preços têm as 3 palavras da busca. Vieram também os que têm 2 delas: confira a descrição de cada um.",
    )
  })

  it("diz quantas palavras o candidato tem só quando faltou alguma", () => {
    expect(casamentoParcial({ palavrasCasadas: 2 }, 3)).toBe("2 de 3 palavras")
    expect(casamentoParcial({ palavrasCasadas: 3 }, 3)).toBeNull()
    expect(casamentoParcial({ palavrasCasadas: null }, 3)).toBeNull()
  })

  it("escreve o órgão com a UF e, na busca por texto, com o município", () => {
    const candidato = { orgao: "MUNICIPIO DE TESTE", uf: "ES", municipio: "Vila Velha" }

    expect(orgaoDoCandidato(candidato, false)).toBe("MUNICIPIO DE TESTE (ES)")
    expect(orgaoDoCandidato(candidato, true)).toBe("MUNICIPIO DE TESTE (Vila Velha/ES)")
    expect(orgaoDoCandidato({ ...candidato, municipio: null }, true)).toBe("MUNICIPIO DE TESTE (ES)")
    expect(orgaoDoCandidato({ ...candidato, uf: null }, true)).toBe("MUNICIPIO DE TESTE (Vila Velha)")
    expect(orgaoDoCandidato({ orgao: "MUNICIPIO DE TESTE", uf: null, municipio: null }, true)).toBe(
      "MUNICIPIO DE TESTE",
    )
    expect(orgaoDoCandidato({ orgao: null, uf: "ES", municipio: "Vila Velha" }, true)).toBe("Órgão não informado")
  })
})

describe("procuravelNoCatalogo", () => {
  it("pede uma palavra com três letras ou um número, como o servidor", () => {
    for (const texto of ["", "  ", "a", "de", "para", "dos", "kg", "-- .", "É um"]) expect(procuravelNoCatalogo(texto)).toBe(false)
    for (const texto of ["pá 10", "Giz", "A4", "75g", "Óleo", "caneta azul"]) expect(procuravelNoCatalogo(texto)).toBe(true)
  })
})

describe("compatíveis primeiro (§218)", () => {
  const marca = (veredito: MarcaDaIa["veredito"], indeterminado?: boolean) =>
    ({ veredito, ...(indeterminado ? { indeterminado } : {}) }) as MarcaDaIa
  const candidatos = ["a", "b", "c", "d", "e"].map((registro) => ({ registro, ia: null as MarcaDaIa | null }))
  const ordem = (lista: { registro: string }[]) => lista.map(({ registro }) => registro).join("")

  it("compatível, sem marca, duvidoso e incompatível; a marca que veio com o candidato também vale", () => {
    const vereditos = { a: marca("INCOMPATIBLE"), b: marca("DOUBTFUL"), d: marca("COMPATIBLE", true) }
    const lista = candidatos.map((c) => (c.registro === "e" ? { ...c, ia: marca("COMPATIBLE") } : c))
    expect(ordem(compativeisPrimeiro(lista, vereditos))).toBe("ecbda")
  })

  it("com a ordem fixada, a marca que chega depois não mexe na lista, e o candidato novo entra no fim", () => {
    const vereditos = { a: marca("INCOMPATIBLE"), d: marca("INCOMPATIBLE"), e: marca("COMPATIBLE") }
    expect(ordem(compativeisPrimeiro(candidatos, vereditos, ["a", "b", "c"]))).toBe("abced")
  })
})
