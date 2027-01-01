import { describe, expect, it } from "vitest"

import {
  aplicarSugestoes,
  arquivoLegivel,
  avisosDoArquivo,
  comDataLida,
  comPecaLida,
  estadoDoCampo,
  fontesLidas,
  arquivosAnexados,
  comLeitura,
  destinosPossiveis,
  moverArquivo,
  receberArquivos,
  type ArquivosDoAssistente,
  origemDoAchado,
  sugestoesDosDados,
  type EstadoDaLeitura,
  type LeituraDoDocumento,
  type ValoresDosCampos,
} from "@/lib/dominio/leitura-dos-documentos"
import { pecaDoArquivo } from "@/lib/dominio/outras-pecas"

/** A junção das leituras dos documentos de fora nos Dados do Processo (§158). */

const SAUDE = { id: "s-1", nome: "Secretaria Municipal de Saúde" }
const EDUCACAO = { id: "s-2", nome: "Secretaria Municipal de Educação" }

function leitura(parcial: Partial<LeituraDoDocumento> = {}): LeituraDoDocumento {
  return {
    textoDisponivel: true,
    texto: "",
    tipo: null,
    especie: null,
    data: null,
    numero: null,
    descricao: null,
    objetoDaDemanda: null,
    secretaria: null,
    natureza: null,
    valor: null,
    fundamento: null,
    modalidade: null,
    ...parcial,
  }
}

const achado = <T,>(valor: T, pagina: number | null = 1, trecho = "trecho") => ({ valor, pagina, trecho })
const arquivo = (name: string, size = 100) => ({ name, size })
const versao = (id: string, nome: string, datadoEm = "") => ({ id, arquivo: arquivo(nome), autor: "", datadoEm, peca: "" })
const lido = (l: LeituraDoDocumento): EstadoDaLeitura => ({ estado: "lido", leitura: l })

const vazios: ValoresDosCampos = {
  secretaria: "",
  objeto: "",
  objetoDemanda: "",
  numeroNoOrgao: "",
  naturezaDoObjeto: "",
  valorRef: "",
  fundamento: "",
}

describe("arquivoLegivel", () => {
  it("só o PDF e o DOCX de até 20 MB são lidos", () => {
    expect(arquivoLegivel(arquivo("tr.pdf"))).toBe(true)
    expect(arquivoLegivel(arquivo("tr.docx"))).toBe(true)
    expect(arquivoLegivel(arquivo("dfd.doc"))).toBe(false)
    expect(arquivoLegivel(arquivo("tr.pdf", 21 * 1024 * 1024))).toBe(false)
  })
})

describe("fontesLidas", () => {
  it("ordena o TR, o ETP, os DFDs, os outros tipos e as outras peças", () => {
    const versoes = {
      Edital: [versao("ed", "edital.pdf")],
      ETP: [versao("etp", "etp.pdf")],
      TR: [versao("tr1", "tr-v1.pdf"), versao("tr2", "tr-v2.pdf")],
      "Cotação": [versao("cot", "cotacao.pdf")],
    }
    const dfds = [{ id: "dfd", arquivo: arquivo("dfd.pdf") }]
    const outras = [{ id: "par", arquivo: arquivo("parecer.pdf") }]
    const leituras: Record<string, EstadoDaLeitura> = {
      ed: lido(leitura()),
      etp: lido(leitura()),
      tr1: lido(leitura()),
      tr2: lido(leitura()),
      cot: lido(leitura()),
      dfd: lido(leitura()),
      par: lido(leitura()),
    }
    expect(fontesLidas(versoes, dfds, outras, leituras).map((fonte) => fonte.id)).toEqual([
      "tr2",
      "etp",
      "dfd",
      "cot",
      "ed",
      "par",
    ])
  })

  it("o arquivo ainda lendo, que falhou ou fora das regras não é fonte; a lista sem tipo também não", () => {
    const versoes = { TR: [versao("a", "a.pdf"), versao("b", "b.pdf"), versao("c", "c.pdf")], ETP: undefined }
    const leituras: Record<string, EstadoDaLeitura> = {
      a: { estado: "lendo" },
      b: { estado: "falhou", mensagem: "x" },
      c: { estado: "fora" },
    }
    expect(fontesLidas(versoes, [{ id: "d", arquivo: arquivo("d.pdf") }], [{ id: "p", arquivo: arquivo("p.pdf") }], leituras)).toEqual([])
  })

  it("de duas versões, só a vigente preenche: a antiga não completa o campo que falta nem entra enquanto ela é lida", () => {
    const versoes = { TR: [versao("v1", "tr-v1.pdf"), versao("v2", "tr-v2.pdf")] }
    const antiga = lido(leitura({ numero: achado("2025/001") }))
    const comAsDuas = fontesLidas(versoes, [], [], { v1: antiga, v2: lido(leitura()) })

    expect(comAsDuas.map((fonte) => fonte.lugar)).toEqual([{ lista: "Tipo", tipo: "TR", versao: 2, de: 2 }])
    expect(sugestoesDosDados(comAsDuas).numeroNoOrgao).toBeUndefined()
    expect(sugestoesDosDados(fontesLidas(versoes, [], [], { v2: antiga })).numeroNoOrgao).toHaveLength(1)
    expect(fontesLidas(versoes, [], [], { v1: antiga, v2: { estado: "lendo" } })).toEqual([])
  })

  it("guarda o lugar de cada fonte: a versão e quantas há, o DFD entre vários, a peça", () => {
    const fontes = fontesLidas(
      { TR: [versao("tr1", "tr.pdf")] },
      [
        { id: "d1", arquivo: arquivo("dfd-1.pdf") },
        { id: "d2", arquivo: arquivo("dfd-2.pdf") },
      ],
      [{ id: "p", arquivo: arquivo("parecer.pdf") }],
      { tr1: lido(leitura()), d1: lido(leitura()), p: lido(leitura()) },
    )
    expect(fontes.map((fonte) => fonte.lugar)).toEqual([
      { lista: "Tipo", tipo: "TR", versao: 1, de: 1 },
      { lista: "DFD", nome: "dfd-1.pdf", deVarios: true },
      { lista: "Outras", nome: "parecer.pdf" },
    ])
  })
})

describe("origemDoAchado", () => {
  it("diz de qual documento, de qual versão e de qual página veio", () => {
    expect(origemDoAchado({ lista: "Tipo", tipo: "TR", versao: 1, de: 1 }, 2)).toBe("Lido do TR, p. 2")
    expect(origemDoAchado({ lista: "Tipo", tipo: "TR", versao: 3, de: 3 }, 1)).toBe("Lido do TR vigente, p. 1")
    expect(origemDoAchado({ lista: "Tipo", tipo: "Cotação", versao: 1, de: 2 }, null)).toBe(
      "Lido da Cotação, versão 1 de 2",
    )
    expect(origemDoAchado({ lista: "DFD", nome: "dfd.pdf", deVarios: false }, 1)).toBe("Lido do DFD, p. 1")
    expect(origemDoAchado({ lista: "DFD", nome: "dfd-2.pdf", deVarios: true }, null)).toBe("Lido do DFD dfd-2.pdf")
    expect(origemDoAchado({ lista: "Outras", nome: "parecer.pdf" }, 4)).toBe("Lido de parecer.pdf, p. 4")
  })
})

describe("sugestoesDosDados", () => {
  it("vale a fonte de maior peso; os outros valores ficam embaixo, sem repetir, com a origem", () => {
    const fontes = fontesLidas(
      { TR: [versao("tr", "tr.pdf")], ETP: [versao("etp", "etp.pdf")] },
      [{ id: "dfd", arquivo: arquivo("dfd.pdf") }],
      [],
      {
        tr: lido(
          leitura({
            secretaria: achado(SAUDE, 1, "Requerente: SEMUS"),
            valor: achado(119803.78, 2, "R$ 119.803,78"),
            descricao: achado("Buffet para eventos."),
          }),
        ),
        etp: lido(
          leitura({
            secretaria: achado(EDUCACAO, 3),
            valor: achado(119803.78, 5),
            descricao: achado("buffet  para eventos"),
            natureza: achado("SERVICES" as const, 4),
          }),
        ),
        dfd: lido(leitura({ secretaria: achado(SAUDE, 1), numero: achado("6178/2025", 1, "Processo nº 6178/2025") })),
      },
    )
    const sugestoes = sugestoesDosDados(fontes)
    expect(sugestoes.secretaria).toEqual([
      { valor: "s-1", exibicao: SAUDE.nome, origem: "Lido do TR, p. 1", trecho: "Requerente: SEMUS" },
      { valor: "s-2", exibicao: EDUCACAO.nome, origem: "Lido do ETP, p. 3", trecho: "trecho" },
    ])
    expect(sugestoes.valorRef).toEqual([
      { valor: "119.803,78", exibicao: "R$ 119.803,78", origem: "Lido do TR, p. 2", trecho: "R$ 119.803,78" },
    ])
    expect(sugestoes.objeto?.map((opcao) => opcao.valor)).toEqual(["Buffet para eventos."])
    expect(sugestoes.naturezaDoObjeto?.[0]).toMatchObject({
      valor: "SERVICES",
      exibicao: "Serviços sem dedicação exclusiva de mão de obra",
      origem: "Lido do ETP, p. 4",
    })
    expect(sugestoes.numeroNoOrgao?.[0]).toMatchObject({ valor: "6178/2025", origem: "Lido do DFD, p. 1" })
    expect(sugestoes.objetoDemanda).toBeUndefined()
    expect(sugestoes.fundamento).toBeUndefined()
  })

  it("o valor que o campo recusaria não é sugerido: texto curto ou longo demais, número inválido, valor zero", () => {
    const fontes = fontesLidas({ TR: [versao("tr", "tr.pdf")] }, [], [], {
      tr: lido(
        leitura({
          descricao: achado("ab"),
          objetoDaDemanda: achado("x".repeat(2001)),
          numero: achado("x".repeat(200)),
          valor: achado(0),
        }),
      ),
    })
    expect(sugestoesDosDados(fontes)).toEqual({})
  })

  it("traz o objeto da demanda e o fundamento, sem os espaços das pontas", () => {
    const fontes = fontesLidas({}, [], [{ id: "p", arquivo: arquivo("p.pdf") }], {
      p: lido(leitura({ objetoDaDemanda: achado("  Contratação de buffet. "), fundamento: achado(" Art. 74, I, Lei 14.133/21 ") })),
    })
    const sugestoes = sugestoesDosDados(fontes)
    expect(sugestoes.objetoDemanda?.[0]?.valor).toBe("Contratação de buffet.")
    expect(sugestoes.fundamento?.[0]?.valor).toBe("Art. 74, I, Lei 14.133/21")
  })
})

describe("aplicarSugestoes", () => {
  const sugestoes = {
    objeto: [{ valor: "Buffet", exibicao: "Buffet", origem: "Lido do TR", trecho: "" }],
    valorRef: [{ valor: "10,00", exibicao: "R$ 10,00", origem: "Lido do TR", trecho: "" }],
  }

  it("preenche o campo vazio e lembra que foi a leitura", () => {
    expect(aplicarSugestoes(vazios, {}, sugestoes)).toEqual({
      mudancas: { objeto: "Buffet", valorRef: "10,00" },
      automaticos: { objeto: "Buffet", valorRef: "10,00" },
    })
  })

  it("nunca escreve por cima do que a pessoa digitou", () => {
    const atuais = { ...vazios, objeto: "Outro objeto", valorRef: "10,00" }
    expect(aplicarSugestoes(atuais, {}, sugestoes)).toEqual({ mudancas: {}, automaticos: {} })
  })

  it("troca o que a própria leitura escreveu quando a fonte de maior peso muda", () => {
    const atuais = { ...vazios, objeto: "Antigo", valorRef: "10,00" }
    expect(aplicarSugestoes(atuais, { objeto: "Antigo", valorRef: "10,00" }, sugestoes)).toEqual({
      mudancas: { objeto: "Buffet" },
      automaticos: { objeto: "Buffet", valorRef: "10,00" },
    })
  })

  it("o que a leitura escreveu e a pessoa mudou depois é da pessoa", () => {
    const atuais = { ...vazios, objeto: "Buffet ajustado" }
    expect(aplicarSugestoes(atuais, { objeto: "Buffet" }, sugestoes).mudancas.objeto).toBeUndefined()
  })

  it("o campo da leitura volta vazio quando a fonte sai; o vazio continua vazio", () => {
    const atuais = { ...vazios, objeto: "Buffet" }
    expect(aplicarSugestoes(atuais, { objeto: "Buffet", fundamento: "" }, {})).toEqual({
      mudancas: { objeto: "" },
      automaticos: {},
    })
  })
})

describe("estadoDoCampo", () => {
  const opcoes = [
    { valor: "Buffet", exibicao: "Buffet", origem: "Lido do TR", trecho: "" },
    { valor: "Coffee break", exibicao: "Coffee break", origem: "Lido do ETP", trecho: "" },
  ]

  it("o valor do campo que é um dos lidos mostra a origem, e os outros ficam para usar", () => {
    expect(estadoDoCampo("coffee break.", opcoes)).toEqual({ usado: opcoes[1], outras: [opcoes[0]] })
  })

  it("o campo digitado ou vazio mostra todos os lidos para usar; sem leitura, nada", () => {
    expect(estadoDoCampo("Lanche", opcoes)).toEqual({ usado: null, outras: opcoes })
    expect(estadoDoCampo("  ", opcoes)).toEqual({ usado: null, outras: opcoes })
    expect(estadoDoCampo("Lanche")).toEqual({ usado: null, outras: [] })
  })
})

describe("avisosDoArquivo", () => {
  it("o título de outro tipo pede para mover; o do mesmo lugar, não", () => {
    expect(avisosDoArquivo(leitura({ tipo: "TR" }), "ETP", undefined).pareceOutro).toEqual({
      rotulo: "Parece um TR.",
      destino: "TR",
      botao: "Mover para TR",
    })
    expect(avisosDoArquivo(leitura({ tipo: "Cotação" }), "Outras", undefined).pareceOutro?.rotulo).toBe(
      "Parece uma Cotação.",
    )
    expect(avisosDoArquivo(leitura({ tipo: "DFD" }), "TR", undefined).pareceOutro?.botao).toBe("Mover para DFD")
    expect(avisosDoArquivo(leitura({ tipo: "TR" }), "TR", undefined).pareceOutro).toBeNull()
  })

  it("a peça dos autos numa lista de documento pede para ir às outras peças; já nelas, não", () => {
    expect(avisosDoArquivo(leitura({ especie: "Despacho" }), "TR", undefined).pareceOutro).toEqual({
      rotulo: "Parece um despacho.",
      destino: "Outras",
      botao: "Mover para Outras Peças",
    })
    expect(avisosDoArquivo(leitura({ especie: "Certidão" }), "DFD", undefined).pareceOutro?.rotulo).toBe(
      "Parece uma certidão.",
    )
    expect(avisosDoArquivo(leitura({ especie: "Outra" }), "ETP", undefined).pareceOutro?.rotulo).toBe(
      "Parece uma peça dos autos, e não um documento da plataforma.",
    )
    expect(avisosDoArquivo(leitura({ especie: "Parecer" }), "Outras", undefined).pareceOutro).toBeNull()
    expect(avisosDoArquivo(leitura(), "TR", undefined).pareceOutro).toBeNull()
  })

  it("avisa a modalidade citada que não é a vigente, sem travar, e o PDF sem texto", () => {
    const citaPregao = leitura({ modalidade: achado("Pregão Eletrônico" as const) })
    expect(avisosDoArquivo(citaPregao, "TR", "Dispensa Art. 75").modalidadeCitada).toBe("Pregão Eletrônico")
    expect(avisosDoArquivo(citaPregao, "TR", "Pregão Eletrônico").modalidadeCitada).toBeNull()
    expect(avisosDoArquivo(citaPregao, "TR", undefined).modalidadeCitada).toBeNull()
    expect(avisosDoArquivo(leitura(), "TR", "Concorrência").modalidadeCitada).toBeNull()
    expect(avisosDoArquivo(leitura({ textoDisponivel: false }), "TR", undefined).semTexto).toBe(true)
  })
})

describe("moverArquivo", () => {
  const tr = arquivo("tr.pdf")
  const base = () => ({
    versoes: { ETP: [{ id: "x", arquivo: tr, autor: "Ana", datadoEm: "2025-03-01", peca: "12" }], TR: [versao("t", "tr-velho.pdf")] },
    dfds: [{ id: "d", arquivo: arquivo("dfd.pdf") }],
    outras: [{ ...pecaDoArquivo("p", arquivo("despacho.pdf")), datadaEm: "2025-04-01", peca: "7" }],
    semTipo: [{ id: "s", arquivo: arquivo("digitalizado.pdf") }],
  })

  it("da lista de um tipo para outro, por último, com o autor, a data e o número da peça", () => {
    const movido = moverArquivo(base(), "x", "TR")
    expect(movido.versoes.ETP).toEqual([])
    expect(movido.versoes.TR?.map((v) => v.id)).toEqual(["t", "x"])
    expect(movido.versoes.TR?.[1]).toEqual({ id: "x", arquivo: tr, autor: "Ana", datadoEm: "2025-03-01", peca: "12" })
  })

  it("para um tipo ainda sem lista, para os DFDs e para as outras peças com a espécie lida", () => {
    expect(moverArquivo(base(), "x", "Edital").versoes.Edital?.map((v) => v.id)).toEqual(["x"])
    expect(moverArquivo(base(), "x", "DFD").dfds.map((d) => d.id)).toEqual(["d", "x"])
    const comoPeca = moverArquivo(base(), "x", "Outras", leitura({ especie: "Despacho" })).outras[1]
    expect(comoPeca).toMatchObject({ id: "x", especie: "Despacho", nome: "tr", datadaEm: "2025-03-01", peca: "12" })
    expect(moverArquivo(base(), "x", "Outras").outras[1]?.especie).toBe("Outra")
  })

  it("do DFD e da peça para a lista de um tipo", () => {
    expect(moverArquivo(base(), "d", "TR").versoes.TR?.[1]).toMatchObject({ id: "d", datadoEm: "", peca: "" })
    const daPeca = moverArquivo(base(), "p", "ETP")
    expect(daPeca.outras).toEqual([])
    expect(daPeca.versoes.ETP?.[1]).toMatchObject({ id: "p", datadoEm: "2025-04-01", peca: "7" })
  })

  it("não move o que não existe, o que já está no destino nem o arquivo igual que o destino já tem", () => {
    const arquivos = base()
    expect(moverArquivo(arquivos, "nenhum", "TR")).toBe(arquivos)
    expect(moverArquivo(arquivos, "d", "DFD")).toBe(arquivos)
    const comCopia = { ...arquivos, dfds: [...arquivos.dfds, { id: "y", arquivo: tr }] }
    expect(moverArquivo(comCopia, "x", "DFD")).toBe(comCopia)
  })
})

describe("a área única de arquivos (§219)", () => {
  const vazio = (): ArquivosDoAssistente<{ name: string; size: number }> => ({ versoes: {}, dfds: [], outras: [], semTipo: [] })
  const novo = (id: string, nome: string) => ({ id, arquivo: arquivo(nome) })

  it("o nome diz a lista; o que ele não diz espera", () => {
    const { arquivos, repetidos } = receberArquivos(vazio(), [
      novo("1", "dfd.pdf"),
      novo("2", "tr-v1.pdf"),
      novo("3", "tr-v2.pdf"),
      novo("4", "parecer.pdf"),
      novo("5", "scan0001.pdf"),
    ])
    expect(arquivosAnexados(arquivos).map((item) => [item.id, item.onde])).toEqual([
      ["5", null],
      ["1", "DFD"],
      ["2", "TR"],
      ["3", "TR"],
      ["4", "Outras"],
    ])
    expect(repetidos).toEqual([])
  })

  it("o que já está anexado não entra de novo, em qualquer lista", () => {
    const antes = receberArquivos(vazio(), [novo("1", "tr.pdf"), novo("2", "scan.pdf")]).arquivos
    const depois = receberArquivos(antes, [novo("3", "scan.pdf"), novo("4", "tr.pdf"), novo("5", "etp.pdf"), novo("6", "etp.pdf")])
    expect(depois.repetidos.map((item) => item.name)).toEqual(["scan.pdf", "tr.pdf", "etp.pdf"])
    expect(arquivosAnexados(depois.arquivos)).toHaveLength(3)
  })

  it("a cópia do mesmo arquivo não pode ir para a lista que já o tem", () => {
    const antes = receberArquivos(vazio(), [novo("1", "tr.pdf")]).arquivos
    const comCopia = { ...antes, semTipo: [novo("2", "tr.pdf")] }
    expect(destinosPossiveis(comCopia, "2", ["DFD", "TR", "ETP"])).toEqual(["DFD", "ETP"])
    expect(destinosPossiveis(comCopia, "nenhum", ["DFD", "TR"])).toEqual(["DFD", "TR"])
    expect(comLeitura(comCopia, "2", leitura({ tipo: "TR" }))).toBe(comCopia)
  })

  it("o título lido dá o tipo a quem não tem, com a data dele", () => {
    const antes = receberArquivos(vazio(), [novo("1", "scan.pdf")]).arquivos
    const comoEtp = comLeitura(antes, "1", leitura({ tipo: "ETP", data: achado("2025-06-30") }))
    expect(comoEtp.semTipo).toEqual([])
    expect(comoEtp.versoes.ETP?.[0]).toMatchObject({ id: "1", datadoEm: "2025-06-30" })
    expect(comLeitura(antes, "1", leitura({ especie: "Parecer" })).outras[0]?.especie).toBe("Parecer")
    expect(comLeitura(antes, "1", leitura())).toBe(antes)
  })

  it("o que o nome já disse não muda de lugar sozinho: só ganha a data e a espécie", () => {
    const antes = receberArquivos(vazio(), [novo("1", "tr.pdf"), novo("2", "certidao.pdf")]).arquivos
    const lido = comLeitura(antes, "1", leitura({ tipo: "ETP", data: achado("2025-06-30") }))
    expect(lido.versoes.TR?.[0]?.datadoEm).toBe("2025-06-30")
    expect(lido.versoes.ETP).toBeUndefined()
    expect(comLeitura(antes, "2", leitura({ especie: "Parecer" })).outras[0]?.especie).toBe("Parecer")
  })
})

describe("comDataLida", () => {
  const versoes = { TR: [versao("a", "a.pdf"), versao("b", "b.pdf", "2025-01-01")] }

  it("leva a data lida à versão sem data", () => {
    const lidas = comDataLida(versoes, "a", leitura({ data: achado("2025-06-30") }))
    expect(lidas.TR?.map((v) => v.datadoEm)).toEqual(["2025-06-30", "2025-01-01"])
  })

  it("não troca a data informada, e sem data lida nada muda", () => {
    expect(comDataLida(versoes, "b", leitura({ data: achado("2025-06-30") }))).toBe(versoes)
    expect(comDataLida(versoes, "a", leitura())).toBe(versoes)
  })
})

describe("comPecaLida", () => {
  const pecas = [pecaDoArquivo("p", arquivo("documento.pdf")), pecaDoArquivo("q", arquivo("outro.pdf"))]

  it("a espécie do texto vale sobre a do nome, e a data entra na peça sem data", () => {
    const lidas = comPecaLida(pecas, "p", leitura({ especie: "Parecer", data: achado("2025-02-03") }))
    expect(lidas[0]).toMatchObject({ especie: "Parecer", datadaEm: "2025-02-03" })
    expect(lidas[1]).toBe(pecas[1])
  })

  it("a espécie escolhida pela pessoa e a data informada ficam", () => {
    const daPessoa = [{ ...pecas[0]!, especie: "Certidão" as const, especieDaPessoa: true, datadaEm: "2025-01-01" }]
    expect(comPecaLida(daPessoa, "p", leitura({ especie: "Parecer", data: achado("2025-02-03") }))).toBe(daPessoa)
    expect(comPecaLida(pecas, "p", leitura())).toBe(pecas)
  })
})
