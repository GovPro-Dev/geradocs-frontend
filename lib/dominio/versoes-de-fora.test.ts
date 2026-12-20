import { describe, expect, it } from "vitest"

import {
  arquivoJaNaLista,
  datasContradizemAOrdem,
  documentosDoIncorporado,
  moverVersao,
  ordenarPelaData,
  pendenciasDoEnvio,
  problemaNasVersoes,
  problemaNoArquivoDoDfd,
  TAMANHO_MAXIMO_DO_DFD,
  tamanhosDasVersoes,
  tipoComOMesmoArquivo,
  tiposComArquivo,
  type VersaoNoAssistente,
} from "@/lib/dominio/versoes-de-fora"

const HOJE = "2026-12-20"

function versao(id: string, datadoEm = "", tamanho = 100, extras: Partial<VersaoNoAssistente> = {}): VersaoNoAssistente {
  return { id, arquivo: { name: `${id}.pdf`, size: tamanho }, autor: "", datadoEm, peca: "", ...extras }
}

const ids = (lista: Array<{ id: string }>) => lista.map((item) => item.id)

describe("datasContradizemAOrdem", () => {
  it("lista vazia, uma versão ou datas em ordem não contradizem", () => {
    expect(datasContradizemAOrdem([])).toBe(false)
    expect(datasContradizemAOrdem([versao("a", "2025-01-01")])).toBe(false)
    expect(datasContradizemAOrdem([versao("a", "2025-01-01"), versao("b", "2025-03-01")])).toBe(false)
  })

  it("datas iguais não contradizem: a ordem entre elas é da pessoa", () => {
    expect(datasContradizemAOrdem([versao("a", "2025-01-01"), versao("b", "2025-01-01")])).toBe(false)
  })

  it("a data mais antiga depois da mais nova contradiz", () => {
    expect(datasContradizemAOrdem([versao("a", "2025-03-01"), versao("b", "2025-01-01")])).toBe(true)
  })

  it("as sem data e as incompletas não contam, nem para contradizer nem para separar", () => {
    expect(datasContradizemAOrdem([versao("a", "2025-03-01"), versao("b"), versao("c", "2025-01-01")])).toBe(true)
    expect(datasContradizemAOrdem([versao("a", "2025-01-01"), versao("b", "03/2025"), versao("c", "2025-02-01")])).toBe(
      false,
    )
    expect(datasContradizemAOrdem([versao("a"), versao("b")])).toBe(false)
  })
})

describe("ordenarPelaData", () => {
  it("ordena as datadas nos lugares delas e deixa as sem data onde estão", () => {
    const lista = [versao("c", "2025-05-01"), versao("x"), versao("a", "2025-01-01"), versao("b", "2025-03-01")]
    expect(ids(ordenarPelaData(lista))).toEqual(["a", "x", "b", "c"])
  })

  it("datas iguais mantêm a ordem que tinham", () => {
    const lista = [versao("b", "2025-02-01"), versao("a", "2025-01-01"), versao("c", "2025-02-01")]
    expect(ids(ordenarPelaData(lista))).toEqual(["a", "b", "c"])
  })

  it("não muda a lista recebida e devolve igual a que já está em ordem", () => {
    const lista = [versao("b", "2025-02-01"), versao("a", "2025-01-01")]
    const copia = [...lista]
    ordenarPelaData(lista)
    expect(lista).toEqual(copia)
    expect(ids(ordenarPelaData([versao("a", "2025-01-01"), versao("b", "2025-02-01")]))).toEqual(["a", "b"])
  })

  it("depois de ordenar, as datas não contradizem mais a ordem", () => {
    const lista = [versao("c", "2025-05-01"), versao("a", "2025-01-01"), versao("x"), versao("b", "2025-03-01")]
    expect(datasContradizemAOrdem(ordenarPelaData(lista))).toBe(false)
  })
})

describe("moverVersao", () => {
  const lista = ["a", "b", "c"]

  it("sobe e desce trocando com a vizinha", () => {
    expect(moverVersao(lista, 1, -1)).toEqual(["b", "a", "c"])
    expect(moverVersao(lista, 1, 1)).toEqual(["a", "c", "b"])
    expect(lista).toEqual(["a", "b", "c"])
  })

  it("na ponta, ou fora da lista, nada muda", () => {
    expect(moverVersao(lista, 0, -1)).toBe(lista)
    expect(moverVersao(lista, 2, 1)).toBe(lista)
    expect(moverVersao(lista, -1, 1)).toBe(lista)
    expect(moverVersao(lista, 3, -1)).toBe(lista)
  })
})

describe("arquivoJaNaLista e tipoComOMesmoArquivo", () => {
  it("o mesmo nome com o mesmo tamanho é o mesmo arquivo", () => {
    const lista = [versao("tr", "", 300)]
    expect(arquivoJaNaLista(lista, { name: "tr.pdf", size: 300 })).toBe(true)
    expect(arquivoJaNaLista(lista, { name: "tr.pdf", size: 301 })).toBe(false)
    expect(arquivoJaNaLista(lista, { name: "TR.pdf", size: 300 })).toBe(false)
    expect(arquivoJaNaLista([], { name: "tr.pdf", size: 300 })).toBe(false)
  })

  it("acha o outro tipo com o mesmo arquivo, na ordem do fluxo, e ignora o próprio", () => {
    const arquivo = { name: "unico.pdf", size: 50 }
    const igual = versao("unico", "", 50)
    expect(tipoComOMesmoArquivo({ TR: [igual], ETP: [igual] }, "Edital", arquivo)).toBe("ETP")
    expect(tipoComOMesmoArquivo({ TR: [igual] }, "TR", arquivo)).toBeNull()
    expect(tipoComOMesmoArquivo({ TR: [versao("outro")], ETP: undefined }, "Edital", arquivo)).toBeNull()
  })
})

describe("problemaNasVersoes", () => {
  it("sem problema em nenhuma, ou lista vazia, é nulo", () => {
    expect(problemaNasVersoes([], HOJE)).toBeNull()
    expect(problemaNasVersoes([versao("a", "2025-01-01"), versao("b")], HOJE)).toBeNull()
  })

  it("devolve o primeiro problema, na ordem da lista", () => {
    const lista = [versao("a"), versao("b", "2027-01-01"), versao("c", "", 0)]
    expect(problemaNasVersoes(lista, HOJE)).toBe("A data do documento não pode ser futura.")
    expect(problemaNasVersoes([versao("c", "", 0), versao("b", "2027-01-01")], HOJE)).toBe("O documento está vazio.")
  })

  it("confere a peça e quem elaborou de cada versão", () => {
    expect(problemaNasVersoes([versao("a", "", 100, { peca: "x".repeat(41) })], HOJE)).toMatch(/número da peça/)
    expect(problemaNasVersoes([versao("a", "", 100, { autor: "x".repeat(201) })], HOJE)).toMatch(/Quem elaborou/)
  })

  it("usa o dia de Brasília quando o dia não vem", () => {
    expect(problemaNasVersoes([versao("a", "2099-01-01")])).toBe("A data do documento não pode ser futura.")
  })
})

describe("tiposComArquivo e tamanhosDasVersoes", () => {
  it("só os tipos com arquivo, na ordem do fluxo", () => {
    expect(tiposComArquivo({ TR: [versao("t")], ETP: [versao("e")], Mapa: [], Edital: undefined })).toEqual(["ETP", "TR"])
    expect(tiposComArquivo({})).toEqual([])
  })

  it("soma todas as versões de todos os tipos, sem as que já têm aviso de arquivo", () => {
    const porTipo = {
      ETP: [versao("e1", "", 10), versao("e2", "", 20)],
      TR: [versao("t1", "", 30), { ...versao("t2", "", 40), arquivo: { name: "t2.txt", size: 40 } }],
      Edital: [versao("ed", "", 0)],
    }
    expect(tamanhosDasVersoes(porTipo)).toEqual([10, 20, 30])
    expect(tamanhosDasVersoes({})).toEqual([])
  })
})

describe("documentosDoIncorporado", () => {
  it("junta os obrigatórios, os opcionais marcados da vigente e todo tipo com arquivo, na ordem do fluxo", () => {
    expect(
      documentosDoIncorporado({
        obrigatorios: ["TR", "ETP"],
        opcionaisMarcados: ["Mapa"],
        cabiveis: ["ETP", "TR", "Mapa", "Cotação"],
        porTipo: { Edital: [versao("ed")], "Cotação": [versao("c")], TR: [versao("t")] },
      }),
    ).toEqual(["Cotação", "ETP", "Mapa", "TR", "Edital"])
  })

  it("o opcional marcado que não cabe na vigente fica fora; o tipo sem arquivo de fora também", () => {
    expect(
      documentosDoIncorporado({
        obrigatorios: ["TR"],
        opcionaisMarcados: ["Edital"],
        cabiveis: ["TR", "Mapa"],
        porTipo: { Aviso: [] },
      }),
    ).toEqual(["TR"])
  })
})

describe("problemaNoArquivoDoDfd", () => {
  it("aceita PDF, DOCX e DOC até 10 MB, como o servidor", () => {
    expect(problemaNoArquivoDoDfd({ name: "dfd.pdf", size: 1 })).toBeNull()
    expect(problemaNoArquivoDoDfd({ name: "dfd.DOCX", size: 1 })).toBeNull()
    expect(problemaNoArquivoDoDfd({ name: "dfd.doc", size: TAMANHO_MAXIMO_DO_DFD })).toBeNull()
  })

  it("recusa outro formato, o vazio e o maior que 10 MB", () => {
    expect(problemaNoArquivoDoDfd({ name: "dfd.txt", size: 1 })).toBe("O DFD precisa ser PDF, DOCX ou DOC.")
    expect(problemaNoArquivoDoDfd({ name: "dfd.pdf", size: 0 })).toBe("O DFD está vazio.")
    expect(problemaNoArquivoDoDfd({ name: "dfd.pdf", size: TAMANHO_MAXIMO_DO_DFD + 1 })).toBe(
      "O DFD precisa ter no máximo 10 MB.",
    )
  })
})

describe("pendenciasDoEnvio", () => {
  const listas = {
    DFD: [{ name: "dfd-1.pdf" }, { name: "dfd-2.pdf" }],
    TR: [{ name: "tr-v1.pdf" }, { name: "tr-v2.pdf" }, { name: "tr-v3.pdf" }],
    ETP: [{ name: "etp.pdf" }],
  }

  it("lista o que falta de cada lista, do primeiro não enviado em diante, com a recusa quando há", () => {
    expect(pendenciasDoEnvio(listas, { DFD: 2, TR: 1, ETP: 0 }, { TR: "Arquivo corrompido." })).toEqual({
      TR: { nomes: ["tr-v2.pdf", "tr-v3.pdf"], motivo: "Arquivo corrompido." },
      ETP: { nomes: ["etp.pdf"] },
    })
  })

  it("tudo enviado não deixa pendência; lista ausente conta como vazia", () => {
    expect(pendenciasDoEnvio(listas, { DFD: 2, TR: 3, ETP: 1 })).toEqual({})
    expect(pendenciasDoEnvio({ Mapa: undefined }, {})).toEqual({})
  })
})
