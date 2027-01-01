import { describe, expect, it } from "vitest"

import {
  agruparPorProcesso,
  depoisDaConferencia,
  emPaginasPorDocumento,
  rotaDaConferenciaDaDivisao,
  rotaDoRetificadoFora,
  rotaDasManifestacoes,
  rotaDosApontamentos,
  rotaDoDocumentoGerado,
  rotaDaRetificacao,
  rotaDoEditor,
  rotaDoProcesso,
  rotaDoProcessoNovo,
  rotaDosDocumentosDoProcesso,
  tiposNoAcervo,
} from "@/lib/documentos/rotas"
import type { Apontamento, DocumentoGerado, TipoDocumento } from "@/lib/types"

function gerado(processoId: string, tipo: TipoDocumento, geradoEm: string, numero?: string): DocumentoGerado {
  return {
    id: `${processoId}:${tipo}`,
    entidadeId: "",
    processoId,
    ...(numero ? { processoNumero: numero, processoObjeto: `Objeto ${numero}` } : {}),
    titulo: tipo,
    tipo,
    geradoEm,
    status: "final",
    versao: 1,
    arquivos: [],
  }
}

/** O processo e a tela de Documentos se encontram por endereço (ADR-049 do back-end). */
describe("rotas entre o processo e os documentos", () => {
  it("a página do documento gerado, anunciando quando acabou de gerar", () => {
    expect(rotaDoDocumentoGerado("p-1", "TR")).toBe("/documentos/documento?processo=p-1&tipo=tr")
    expect(rotaDoDocumentoGerado("p-1", "Cotação", true)).toBe("/documentos/documento?processo=p-1&tipo=cotacao&gerado=1")
  })

  it("os documentos do processo em Documentos, com a juntada já aberta se pedida", () => {
    expect(rotaDosDocumentosDoProcesso("p-1")).toBe("/documentos?processo=p-1")
    expect(rotaDosDocumentosDoProcesso("p-1", true)).toBe("/documentos?processo=p-1&juntada=1")
  })

  it("a retificação abre o editor na seção do apontamento, ou na primeira", () => {
    const base = {
      id: "a-9",
      manifestacaoId: "m-1",
      ordem: 1,
      resumo: "r",
      trecho: "t",
      revisaoDeOrigem: 1,
      condicionaSeguimento: false,
      origem: "manual",
      situacao: "aberto",
      situacaoRotulo: "Aberto",
      versao: 0,
      registradoPor: "Ana",
      registradoEm: "2026-12-15T13:30:00Z",
    } satisfies Apontamento
    expect(rotaDaRetificacao("p-1", base)).toBeNull()
    expect(rotaDaRetificacao("p-1", { ...base, documentoAlvo: "ETP" })).toBe(
      "/processos/documento?id=p-1&tipo=etp&secao=1&apontamento=a-9",
    )
    expect(
      rotaDaRetificacao("p-1", { ...base, documentoAlvo: "TR", secaoAlvo: { codigo: "4", titulo: "Requisitos" } }),
    ).toBe("/processos/documento?id=p-1&tipo=tr&secao=4&apontamento=a-9")
  })

  it("o editor e o detalhe do processo", () => {
    expect(rotaDoEditor("p-1", "TR")).toBe("/processos/documento?id=p-1&tipo=tr")
    expect(rotaDoProcesso("p-1")).toBe("/processos/detalhe?id=p-1")
  })

  it("o assistente do processo novo parte do processo antigo (ADR-126)", () => {
    expect(rotaDoProcessoNovo("p-1")).toBe("/processos/processo-novo?id=p-1")
    expect(rotaDoProcessoNovo("a b&c")).toBe("/processos/processo-novo?id=a+b%26c")
  })

  it("as manifestações do processo, já abertas numa quando pedida", () => {
    expect(rotaDasManifestacoes("p-1")).toBe("/processos/manifestacoes?id=p-1")
    expect(rotaDasManifestacoes("p-1", "m-2")).toBe("/processos/manifestacoes?id=p-1&m=m-2")
    expect(rotaDosApontamentos("p-1")).toBe("/processos/manifestacoes?id=p-1#apontamentos")
    expect(rotaDosApontamentos("p-1", "m-2")).toBe("/processos/manifestacoes?id=p-1&m=m-2#apontamentos")
  })

  it("a conferência da divisão, com a fila do assistente quando vem dele", () => {
    expect(rotaDaConferenciaDaDivisao("p-1", "ETP")).toBe("/processos/conferir-divisao?id=p-1&tipo=etp")
    expect(rotaDoRetificadoFora("p-1", "ETP")).toBe("/processos/retificado-fora?id=p-1&tipo=etp")
    expect(rotaDaConferenciaDaDivisao("p-1", "ETP", ["TR", "Edital"])).toBe(
      "/processos/conferir-divisao?id=p-1&tipo=etp&fila=tr%2Cedital",
    )
    // A fila vazia diz que veio do assistente: o fim leva ao processo.
    expect(rotaDaConferenciaDaDivisao("p-1", "Edital", [])).toBe("/processos/conferir-divisao?id=p-1&tipo=edital&fila=")
  })

  it("depois da conferência: fora do assistente, o editor ou o processo; nele, o próximo da fila", () => {
    expect(depoisDaConferencia("p-1", "ETP", undefined, true)).toBe("/processos/documento?id=p-1&tipo=etp")
    expect(depoisDaConferencia("p-1", "ETP", undefined, false)).toBe("/processos/detalhe?id=p-1")
    expect(depoisDaConferencia("p-1", "ETP", ["TR", "Edital"], true)).toBe(
      "/processos/conferir-divisao?id=p-1&tipo=tr&fila=edital",
    )
    expect(depoisDaConferencia("p-1", "ETP", ["TR"], false)).toBe("/processos/conferir-divisao?id=p-1&tipo=tr&fila=")
    expect(depoisDaConferencia("p-1", "TR", [], true)).toBe("/processos/detalhe?id=p-1")
  })

  it("agrupa por processo, o mais recente primeiro, e os documentos na ordem do fluxo", () => {
    const grupos = agruparPorProcesso([
      gerado("p-1", "TR", "2026-10-10T10:00:00Z", "PROC-1"),
      gerado("p-2", "ETP", "2026-10-12T10:00:00Z", "PROC-2"),
      gerado("p-1", "ETP", "2026-10-13T10:00:00Z", "PROC-1"),
      gerado("p-3", "Edital", "2026-10-01T10:00:00Z"),
    ])

    expect(grupos.map((grupo) => grupo.numero)).toEqual(["PROC-1", "PROC-2", "p-3"])
    expect(grupos[0]?.documentos.map((documento) => documento.tipo)).toEqual(["ETP", "TR"])
    expect(grupos[0]?.objeto).toBe("Objeto PROC-1")
    expect(grupos[0]?.ultimaGeracao).toBe("2026-10-13T10:00:00Z")
    expect(grupos[2]?.objeto).toBe("")
  })

  it("o filtro de tipo oferece só os tipos do acervo, na ordem do fluxo, com a quantidade", () => {
    const acervo = [
      gerado("p-1", "TR", "2026-10-10T10:00:00Z"),
      gerado("p-2", "ETP", "2026-10-12T10:00:00Z"),
      gerado("p-1", "ETP", "2026-10-13T10:00:00Z"),
    ]

    expect(tiposNoAcervo(acervo)).toEqual([
      { tipo: "ETP", quantidade: 2 },
      { tipo: "TR", quantidade: 1 },
    ])
    expect(tiposNoAcervo([])).toEqual([])
  })

  it("as páginas somam até o limite de documentos sem dividir processo", () => {
    const grupos = agruparPorProcesso(
      [3, 2, 1, 7, 1].flatMap((quantos, processo) =>
        Array.from({ length: quantos }, (_, i) => gerado(`p-${processo}`, "ETP", `2026-10-${20 - processo}T10:00:0${i}Z`)),
      ),
    )
    const paginas = emPaginasPorDocumento(grupos, 5)
    expect(paginas.map((pagina) => pagina.map((grupo) => grupo.documentos.length))).toEqual([[3, 2], [1], [7], [1]])
    expect(emPaginasPorDocumento([], 5)).toEqual([])
  })
})
