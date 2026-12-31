import { describe, expect, it } from "vitest"

import {
  alcanceDasAtas,
  ataPeloNumero,
  comoRestringir,
  comprasPesquisadas,
  etiquetasDasAtas,
  faltaNoCnpj,
  fraseDosCnpjs,
  linhasDosAvisos,
  nomeDoItem,
  linhaDoComprador,
  opcoesDeAta,
  OUTRA_ATA,
  podeVirarAlternativa,
  rotuloDaAlternativa,
  situacaoDaAlternativa,
  situacaoDaAta,
  semRespostaDoPncp,
  vazioDaBusca,
} from "@/lib/dominio/atas"
import type { AtasDaCompra } from "@/lib/api/busca-de-precos-client"
import type { OrigemDaAlternativa } from "@/lib/api/atas-client"

/** O que a tela diz das Atas e das compras do órgão (§182). */
const ATA = { controle: "11320964000133-1-000050/2026-000001", rotulo: "12/2026", ate: "2027-01-10", link: null }

const atas = (extras: Partial<AtasDaCompra> = {}): AtasDaCompra => ({
  total: 1,
  primeiroFim: "2027-01-10",
  adesao: "ACCEPTED",
  lista: [ATA],
  ...extras,
})

const origem = (extras: Partial<OrigemDaAlternativa> = {}): OrigemDaAlternativa => ({
  alternativaId: "alt",
  tipo: "ADHESION",
  orgao: "MUNICIPIO DE TESTE",
  lugar: "Teste/PE",
  link: null,
  itens: [
    { itemId: "gas", registro: "r1", descricao: "Gás", unidade: "KG", preco: 15, quantidade: 180, limite: 90, ata: null },
  ],
  avisos: [],
  ...extras,
})

describe("compras pesquisadas", () => {
  it("na Cotação começa por todas; no ETP só Atas e compras do órgão", () => {
    expect(comprasPesquisadas(false).map((opcao) => opcao.label)).toEqual(["Todas", "Com Ata Vigente", "Do Meu Órgão"])
    expect(comprasPesquisadas(true).map((opcao) => opcao.value)).toEqual(["REGISTRY", "OWN"])
  })

  it("o vazio e o jeito de restringir mudam com o recorte", () => {
    expect(vazioDaBusca(undefined)).toBe(
      "Nenhum preço com estas palavras e estes filtros. Troque as palavras, o período ou a UF.",
    )
    expect(vazioDaBusca("REGISTRY")).toBe("Nenhuma Ata vigente com estas palavras. Troque as palavras ou a UF.")
    expect(vazioDaBusca("OWN", 1)).toBe(
      "Nenhuma compra do órgão com estas palavras neste período. Troque as palavras ou o período. Tem o contrato? Registre o preço e anexe.",
    )
    expect(comoRestringir(undefined)).toBe("restrinja por UF, esfera ou período")
    expect(comoRestringir("REGISTRY")).toBe("restrinja por UF ou esfera")
    expect(comoRestringir("OWN")).toBe("use mais palavras ou um período menor")
  })

  it("o PNCP que não respondeu agora não vira falta de preço (§210)", () => {
    expect(semRespostaDoPncp(0)).toMatch(/^Os preços não vieram agora\./)
    expect(semRespostaDoPncp(3)).toMatch(/^Pode haver mais preços no PNCP\./)
  })

  it("sem CNPJ informado, ou sem saber se há, não afirma que o órgão não comprou", () => {
    expect(vazioDaBusca("OWN", 0)).toBe("Informe os CNPJs do órgão para ver as compras dele.")
    expect(vazioDaBusca("OWN", undefined)).toBe(
      "Não deu para confirmar os CNPJs do órgão. Recarregue a página e busque de novo.",
    )
  })

  it("o alcance diz de quando até quando as Atas foram lidas, ou que a leitura não terminou", () => {
    expect(alcanceDasAtas({ de: "2026-10-01", ate: "2026-12-22" })).toBe("Atas lidas do PNCP de 01/10/2026 a 22/12/2026.")
    expect(alcanceDasAtas(undefined)).toBe("As Atas do PNCP ainda estão sendo lidas. Pode faltar alguma.")
  })
})

describe("etiquetas das Atas", () => {
  it("diz até quando valem e se aceitam adesão", () => {
    expect(etiquetasDasAtas({ atas: atas() })).toEqual(["Ata vigente até 10/01/2027", "Aceita adesão"])
    expect(etiquetasDasAtas({ atas: atas({ total: 3, adesao: "REFUSED" }) })).toEqual([
      "3 Atas vigentes, até 10/01/2027",
      "Não aceita adesão",
    ])
    expect(etiquetasDasAtas({ atas: atas({ adesao: "NOT_INFORMED" }) })[1]).toBe("Adesão não informada")
    expect(etiquetasDasAtas({ atas: atas({ adesao: "MIXED" }) })[1]).toBe("Adesão varia por Ata")
  })

  it("a adesão desconhecida não é afirmada, e na Ata do próprio órgão não há adesão", () => {
    expect(etiquetasDasAtas({ atas: atas({ adesao: null }) })).toEqual(["Ata vigente até 10/01/2027"])
    expect(etiquetasDasAtas({ doOrgao: true, atas: atas() })).toEqual(["Do seu órgão", "Ata vigente até 10/01/2027"])
    expect(etiquetasDasAtas({ doOrgao: true })).toEqual(["Do seu órgão"])
    expect(etiquetasDasAtas({})).toEqual([])
  })
})

describe("a compra como alternativa", () => {
  it("vira alternativa a que tem Ata vigente ou é do órgão", () => {
    expect(podeVirarAlternativa({ atas: atas() })).toBe(true)
    expect(podeVirarAlternativa({ doOrgao: true })).toBe(true)
    expect(podeVirarAlternativa({})).toBe(false)
  })

  it("só o mesmo preço no mesmo item já é alternativa; sem a Ata definida, ainda pergunta qual", () => {
    const daGas = { registro: "r1", atas: atas() }
    expect(situacaoDaAlternativa([], daGas, "gas")).toEqual({ jaE: false, faltaAAta: false })
    expect(situacaoDaAlternativa([origem()], daGas, "agua")).toEqual({ jaE: false, faltaAAta: false })
    expect(situacaoDaAlternativa([origem()], { ...daGas, registro: "r2" }, "gas").jaE).toBe(false)
    expect(situacaoDaAlternativa([origem()], daGas, "gas")).toEqual({ jaE: true, faltaAAta: true })
    // Sem Ata na busca não há o que perguntar, e a contratação anterior não usa Ata.
    expect(situacaoDaAlternativa([origem()], { registro: "r1" }, "gas").faltaAAta).toBe(false)
    expect(situacaoDaAlternativa([origem({ tipo: "PREVIOUS_PURCHASE" })], daGas, "gas").faltaAAta).toBe(false)
    const definida = origem()
    definida.itens[0]!.ata = { ...ATA, situacao: "IN_FORCE" }
    expect(situacaoDaAlternativa([definida], daGas, "gas")).toEqual({ jaE: true, faltaAAta: false })
  })

  it("a pergunta da Ata aceita 'Ainda não sei'", () => {
    const daLista = [
      { value: "", label: "Ainda não sei" },
      { value: ATA.controle, label: "Ata 12/2026, até 10/01/2027" },
    ]
    expect(opcoesDeAta(atas())).toEqual(daLista)
    // Só parte das Atas veio na lista: as outras são informadas pelo número.
    expect(opcoesDeAta(atas({ total: 40 }))).toEqual([...daLista, { value: OUTRA_ATA, label: "Outra, pelo número" }])
  })

  it("a Ata fora da lista sai do número dela na compra, com a página para conferir", () => {
    const compra = "11320964000133-1-000050/2026"
    const esperada = {
      controle: "11320964000133-1-000050/2026-000025",
      rotulo: "000025",
      link: "https://pncp.gov.br/app/atas/11320964000133/2026/50/25",
    }
    expect(ataPeloNumero(compra, "25")).toEqual(esperada)
    expect(ataPeloNumero(compra, "000025")).toEqual(esperada)
    for (const numero of ["", "0", "000000", "1234567", "2a"]) expect(ataPeloNumero(compra, numero)).toBeNull()
    expect(ataPeloNumero("158127-5-90005-2024", "25")).toBeNull()
    expect(ataPeloNumero(null, "25")).toBeNull()
  })

  it("o tipo e a situação que a tela não conhece não são afirmados", () => {
    expect(rotuloDaAlternativa("ADHESION")).toBe("Adesão a Ata")
    expect(rotuloDaAlternativa("OWN_REGISTRY")).toBe("Ata do Próprio Órgão")
    expect(rotuloDaAlternativa("PREVIOUS_PURCHASE")).toBe("Contratação Anterior")
    expect(rotuloDaAlternativa("OUTRO")).toBe("Compra no PNCP")
    expect(situacaoDaAta({ situacao: "IN_FORCE", ate: "2027-01-10" })).toBe("vigente até 10/01/2027")
    expect(situacaoDaAta({ situacao: "EXPIRED", ate: "2026-01-10" })).toBe("vencida em 10/01/2026")
    expect(situacaoDaAta({ situacao: "CANCELLED", ate: "2027-01-10" })).toBe("cancelada")
    expect(situacaoDaAta({ situacao: "NOT_LISTED", ate: "2027-01-10" })).toBe("não aparece mais no PNCP")
    expect(situacaoDaAta({ situacao: "SUSPECT_PERIOD", ate: "2027-01-10" })).toBe("vigência a conferir")
  })

  it("o aviso de um item diz qual, quando a compra atende mais de um", () => {
    const aviso = { codigo: "LIMIT_UNKNOWN", texto: "Seu órgão pode pedir até 90 KG.", itemId: "gas", lembrete: false }
    const linhas = (deQuem: OrigemDaAlternativa, ...avisos: OrigemDaAlternativa["avisos"]) =>
      linhasDosAvisos({ ...deQuem, avisos })
    expect(linhas(origem(), aviso)).toEqual(["Seu órgão pode pedir até 90 KG."])
    const deDois = origem()
    deDois.itens.push({ ...deDois.itens[0]!, itemId: "agua", descricao: "Água" })
    expect(linhas(deDois, aviso)).toEqual(["Gás: Seu órgão pode pedir até 90 KG."])
    expect(linhas(deDois, { ...aviso, itemId: null })).toEqual(["Seu órgão pode pedir até 90 KG."])
    expect(linhas(deDois, { ...aviso, itemId: "sumiu" })).toEqual(["Seu órgão pode pedir até 90 KG."])
    expect(linhas(deDois, { ...aviso, lembrete: true })).toEqual([])
  })

  it("com dois lotes para o mesmo item, o aviso não ganha o nome do lote errado nem se repete", () => {
    const [cota] = origem().itens
    const lotes = origem({
      itens: [
        { ...cota!, registro: "r1", descricao: "PAPEL COTA PRINCIPAL", limite: 90 },
        { ...cota!, registro: "r2", descricao: "PAPEL COTA RESERVADA", limite: 10 },
      ],
    })
    const aviso = (texto: string, codigo = "LIMIT_UNKNOWN") => ({ codigo, texto, itemId: "gas", lembrete: false })
    // O limite já está na linha de cada lote.
    expect(linhasDosAvisos({ ...lotes, avisos: [aviso("Até 90 KG.", "LIMIT"), aviso("Até 10 KG.", "LIMIT")] })).toEqual([])
    expect(linhasDosAvisos({ ...lotes, avisos: [aviso("Confira o limite."), aviso("Confira o limite.")] })).toEqual([
      "Confira o limite.",
    ])
  })
})

describe("nome do item da compra", () => {
  it("sai sem o ponto final, e a especificação longa é cortada na palavra", () => {
    expect(nomeDoItem("Recarga de gás de cozinha P-13. ")).toBe("Recarga de gás de cozinha P-13")
    const longo = nomeDoItem(`Veículo automotor de passeio tipo hatch, novo, zero quilômetro, ano/modelo vigente ${"ou superior; ".repeat(20)}`)
    expect(longo).toBe("Veículo automotor de passeio tipo hatch, novo, zero quilômetro, ano/modelo...")
    expect(nomeDoItem("A".repeat(200))).toBe(`${"A".repeat(80)}...`)
  })
})

describe("CNPJs do órgão", () => {
  it("diz quantos são, ou para que servem", () => {
    expect(fraseDosCnpjs(0)).toBe("Informe os CNPJs do órgão para ver as compras dele.")
    expect(fraseDosCnpjs(1)).toBe("A busca é nas compras de 1 CNPJ do órgão.")
    expect(fraseDosCnpjs(2)).toBe("A busca é nas compras de 2 CNPJs do órgão.")
  })

  it("o CNPJ digitado tem os 14 números com os dígitos certos, sem repetir", () => {
    expect(faltaNoCnpj("", [])).toBe("Informe os 14 números do CNPJ.")
    expect(faltaNoCnpj("11.320.964/0001", [])).toBe("Informe os 14 números do CNPJ.")
    expect(faltaNoCnpj("11.320.964/0001-34", [])).toBe("CNPJ inválido: confira os 14 números.")
    expect(faltaNoCnpj("11.320.964/0001-33", ["11320964000133"])).toBe("Este CNPJ já está na lista.")
    expect(faltaNoCnpj("11.320.964/0001-33", [])).toBeNull()
  })

  it("a linha do CNPJ traz o nome e as compras que o índice conhece", () => {
    expect(linhaDoComprador({ cnpj: "11320964000133", nome: "MUNICIPIO DE TESTE", compras: 12 })).toBe(
      "MUNICIPIO DE TESTE · 12 compras",
    )
    expect(linhaDoComprador({ cnpj: "11320964000133", nome: "FUNDO DE TESTE", compras: 1 })).toBe("FUNDO DE TESTE · 1 compra")
    expect(linhaDoComprador({ cnpj: "11320964000133", nome: null, compras: 0 })).toBe("Sem compra lida no PNCP")
  })
})
