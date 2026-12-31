import { describe, expect, it } from "vitest"

import {
  ROTULO_DO_CAMPO,
  aplicarDaIa,
  camposQueFicaram,
  camposVazios,
  fontesDaIa,
  juntarSugestoes,
  opcoesDaIa,
  opcoesDasDivergencias,
  resumoDoCompletar,
  temTextoParaIa,
  type SugestaoDaIa,
} from "@/lib/dominio/completar-com-ia"
import {
  CAMPOS_LIDOS,
  type EstadoDaLeitura,
  type LeituraDoDocumento,
  type ValoresDosCampos,
} from "@/lib/dominio/leitura-dos-documentos"

/** O "Completar com IA" nos Dados do Processo da incorporação (§161): o que vai, o que volta e onde escreve. */

function leitura(texto: string, textoDisponivel = true): EstadoDaLeitura {
  const lida: LeituraDoDocumento = {
    textoDisponivel,
    texto,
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
  }
  return { estado: "lido", leitura: lida }
}

const VAZIOS: ValoresDosCampos = {
  secretaria: "",
  objeto: "",
  objetoDemanda: "",
  numeroNoOrgao: "",
  naturezaDoObjeto: "",
  valorRef: "",
  fundamento: "",
}

const arquivo = (name: string) => ({ name, size: 10 })

function sugestao(campo: SugestaoDaIa["campo"], valor: string, exibicao = valor): SugestaoDaIa {
  return { campo, valor, exibicao, origem: "TR, revisão 2 (vigente)", trecho: "trecho conferido" }
}

describe("fontesDaIa", () => {
  it("leva só os arquivos lidos, com a revisão e a vigente de cada tipo, o DFD e a peça pelo nome", () => {
    const versao = (id: string) => ({ id, arquivo: arquivo(`${id}.pdf`), autor: "", datadoEm: "", peca: "" })
    const fontes = fontesDaIa(
      { TR: [versao("tr1"), versao("tr2")], ETP: [versao("etp1")] },
      [{ id: "dfd1", arquivo: arquivo("dfd.pdf") }, { id: "dfd2", arquivo: arquivo("dfd2.pdf") }],
      [
        { id: "p1", arquivo: arquivo("parecer.pdf"), especie: "Parecer", nome: "  " },
        { id: "p2", arquivo: arquivo("ata.pdf"), especie: "Outra", nome: "Ata da sessão" },
        { id: "p3", arquivo: arquivo("despacho.pdf"), especie: "Despacho", nome: "" },
      ],
      {
        tr1: leitura("TR antigo"),
        tr2: leitura("TR vigente"),
        etp1: { estado: "lendo" },
        dfd1: leitura("ignorado", false),
        dfd2: { estado: "falhou", mensagem: "x" },
        p1: leitura("PARECER"),
        p2: leitura("ATA"),
      },
    )

    expect(fontes).toEqual([
      { lista: "Tipo", tipo: "TR", revisao: 1, vigente: false, nome: "tr1.pdf", texto: "TR antigo" },
      { lista: "Tipo", tipo: "TR", revisao: 2, vigente: true, nome: "tr2.pdf", texto: "TR vigente" },
      { lista: "DFD", nome: "dfd.pdf", texto: "" },
      { lista: "Outras", especie: "Parecer", nome: "parecer.pdf", texto: "PARECER" },
      { lista: "Outras", especie: "Outra", nome: "Ata da sessão", texto: "ATA" },
    ])
  })

  it("há texto para a IA só com um vigente, um DFD ou uma peça com texto", () => {
    expect(temTextoParaIa([])).toBe(false)
    expect(temTextoParaIa([{ lista: "Tipo", tipo: "TR", revisao: 1, vigente: false, nome: "a", texto: "TR" }])).toBe(false)
    expect(temTextoParaIa([{ lista: "DFD", nome: "d", texto: "  " }])).toBe(false)
    expect(temTextoParaIa([{ lista: "DFD", nome: "d", texto: "DFD" }])).toBe(true)
    expect(temTextoParaIa([{ lista: "Tipo", tipo: "TR", revisao: 2, vigente: true, nome: "a", texto: "TR" }])).toBe(true)
  })
})

describe("camposVazios", () => {
  it("são os campos em branco, na ordem da tela", () => {
    expect(camposVazios(VAZIOS)).toEqual(CAMPOS_LIDOS)
    expect(camposVazios({ ...VAZIOS, objeto: "Papel", valorRef: " " })).toEqual(
      CAMPOS_LIDOS.filter((campo) => campo !== "objeto"),
    )
    expect(Object.keys(ROTULO_DO_CAMPO).sort()).toEqual([...CAMPOS_LIDOS].sort())
  })
})

describe("opcoesDaIa", () => {
  it("cada sugestão vira o valor do campo, com a origem da IA e o trecho", () => {
    const opcoes = opcoesDaIa([
      sugestao("secretaria", "s-1", "Secretaria Municipal de Saúde"),
      sugestao("objeto", " Aquisição de papel A4 "),
      sugestao("objetoDemanda", "Reposição do estoque anual"),
      sugestao("numeroNoOrgao", "4521/2025"),
      sugestao("naturezaDoObjeto", "GOODS"),
      sugestao("valorRef", "15456.5"),
      sugestao("fundamento", "Art. 75, II, Lei 14.133/21"),
      sugestao("objeto", "Outra descrição repetida"),
    ])

    expect(opcoes.secretaria).toEqual([
      {
        valor: "s-1",
        exibicao: "Secretaria Municipal de Saúde",
        origem: "Sugerido pela IA · TR, revisão 2 (vigente)",
        trecho: "trecho conferido",
        ia: true,
      },
    ])
    expect(opcoes.objeto?.map((opcao) => opcao.valor)).toEqual(["Aquisição de papel A4"])
    expect(opcoes.objetoDemanda?.[0]?.valor).toBe("Reposição do estoque anual")
    expect(opcoes.numeroNoOrgao?.[0]?.valor).toBe("4521/2025")
    expect(opcoes.naturezaDoObjeto?.[0]).toMatchObject({ valor: "GOODS", exibicao: "Bens" })
    expect(opcoes.valorRef?.[0]).toMatchObject({ valor: "15.456,50", exibicao: "R$ 15.456,50" })
    expect(opcoes.fundamento?.[0]?.valor).toBe("Art. 75, II, Lei 14.133/21")
  })

  it("o que o campo recusaria não é sugerido", () => {
    const opcoes = opcoesDaIa([
      sugestao("secretaria", " "),
      sugestao("objeto", "ab"),
      sugestao("objetoDemanda", ""),
      sugestao("objetoDemanda", "x".repeat(5_000)),
      sugestao("numeroNoOrgao", ""),
      sugestao("numeroNoOrgao", "1".repeat(61)),
      sugestao("naturezaDoObjeto", "BENS"),
      sugestao("valorRef", "0"),
      sugestao("valorRef", "15.456,00"),
      sugestao("fundamento", "  "),
    ])

    expect(opcoes).toEqual({})
  })
})

describe("opcoesDasDivergencias", () => {
  it("traz todos os valores do campo, com o nome da secretaria; o que o campo recusaria não entra", () => {
    const opcoes = opcoesDasDivergencias(
      [
        {
          campo: "secretaria",
          opcoes: [
            { valor: "s-1", origem: "TR", trecho: "Saúde" },
            { valor: "s-9", origem: "ETP", trecho: "Outra" },
          ],
        },
        {
          campo: "valorRef",
          opcoes: [
            { valor: "10.00", origem: "TR", trecho: "R$ 10,00" },
            { valor: "12.50", origem: "ETP", trecho: "R$ 12,50" },
          ],
        },
        { campo: "naturezaDoObjeto", opcoes: [{ valor: "BENS", origem: "TR", trecho: "bens" }] },
      ],
      [{ id: "s-1", nome: "Secretaria de Saúde" }],
    )
    expect(opcoes.secretaria?.map((opcao) => opcao.exibicao)).toEqual(["Secretaria de Saúde"])
    expect(opcoes.valorRef?.map((opcao) => opcao.valor)).toEqual(["10,00", "12,50"])
    expect(opcoes.naturezaDoObjeto).toBeUndefined()
  })
})

describe("juntarSugestoes e aplicarDaIa", () => {
  const daIa = opcoesDaIa([sugestao("objeto", "Aquisição de papel"), sugestao("fundamento", "Art. 75")])

  it("a lida vem primeiro, e a da IA igual a ela não repete", () => {
    const lida = { valor: "Aquisição de papel.", exibicao: "Aquisição de papel.", origem: "Lido do TR", trecho: "t" }
    const juntas = juntarSugestoes({ objeto: [lida] }, daIa)

    expect(juntas.objeto).toEqual([lida])
    expect(juntas.fundamento?.[0]?.ia).toBe(true)
    expect(juntarSugestoes({}, {})).toEqual({})
  })

  it("a IA só escreve no campo vazio", () => {
    expect(aplicarDaIa({ ...VAZIOS, objeto: "Do servidor" }, daIa)).toEqual({ fundamento: "Art. 75" })
    expect(aplicarDaIa(VAZIOS, daIa)).toEqual({ objeto: "Aquisição de papel", fundamento: "Art. 75" })
    expect(aplicarDaIa(VAZIOS, {})).toEqual({})
  })

  it("ficaram com a IA os campos ainda com o valor que ela escreveu", () => {
    const atuais = { ...VAZIOS, objeto: " aquisição de  papel. ", fundamento: "Art. 74", valorRef: "10,00" }

    expect(camposQueFicaram(atuais, { objeto: "Aquisição de papel", fundamento: "Art. 75" })).toEqual(["objeto"])
    expect(camposQueFicaram(atuais, {})).toEqual([])
  })
})

describe("resumoDoCompletar", () => {
  it("diz quantos campos a IA sugeriu", () => {
    expect(resumoDoCompletar(0, 3)).toBe("A IA não achou nos documentos nada que confira para os campos vazios.")
    expect(resumoDoCompletar(1, 1)).toBe("A IA sugeriu o campo vazio. Confira com a origem e o trecho.")
    expect(resumoDoCompletar(2, 5)).toBe(
      "A IA sugeriu 2 de 5 campos vazios. Confira cada um com a origem e o trecho.",
    )
  })
})
