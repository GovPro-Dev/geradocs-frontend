import { describe, expect, it } from "vitest"

import { documentosDaBarra, segmentosDoQuadro } from "@/lib/documentos/progresso"
import type { FormaDaDispensa, Modalidade, TipoDocumento } from "@/lib/types"

/**
 * A barra do quadro do processo (ADR-139 do back-end): um segmento por
 * documento, com o nome, e só quando bate com as contagens do servidor.
 */
interface ProcessoDeTeste {
  modalidade: Modalidade
  formaDaDispensa?: FormaDaDispensa
  documentos: TipoDocumento[]
  obrigatorios?: { total: number; concluidos: number }
  opcionais?: { total: number; concluidos: number }
}

/** Um pregão com todos os documentos, o ETP e o Mapa concluídos, como o servidor conta. */
const pregao = (mudancas: Partial<ProcessoDeTeste> = {}): ProcessoDeTeste => ({
  modalidade: "Pregão Eletrônico",
  documentos: ["Contrato", "TR", "Mapa", "ETP", "Edital", "Cotação"],
  obrigatorios: { total: 3, concluidos: 1 },
  opcionais: { total: 3, concluidos: 1 },
  ...mudancas,
})

describe("os documentos da barra", () => {
  it("são os do processo que cabem na modalidade, na ordem do fluxo", () => {
    expect(documentosDaBarra(pregao())).toEqual(["Cotação", "ETP", "Mapa", "TR", "Edital", "Contrato"])
  })

  it("o que veio de outra modalidade fica de fora: o Aviso da dispensa num pregão", () => {
    expect(documentosDaBarra(pregao({ documentos: ["TR", "Aviso"] }))).toEqual(["TR"])
  })
})

describe("a barra do quadro", () => {
  it("sem saber o que foi concluído, a tela usa as contagens", () => {
    expect(segmentosDoQuadro(pregao(), undefined)).toBeUndefined()
  })

  it("dá nome a cada documento, obrigatórios e opcionais, com o que foi concluído", () => {
    expect(segmentosDoQuadro(pregao(), ["ETP", "Mapa"])).toEqual([
      { rotulo: "Cotação de Mercado", obrigatorio: false, feito: false },
      { rotulo: "Estudo Técnico Preliminar", obrigatorio: true, feito: true },
      { rotulo: "Mapa de Riscos", obrigatorio: false, feito: true },
      { rotulo: "Termo de Referência", obrigatorio: true, feito: false },
      { rotulo: "Edital de Licitação", obrigatorio: true, feito: false },
      { rotulo: "Minuta de Contrato", obrigatorio: false, feito: false },
    ])
  })

  it("o obrigatório que o processo ainda não tem entra como falta, como o servidor conta", () => {
    const veioDaDispensa = pregao({
      documentos: ["TR", "Aviso"],
      obrigatorios: { total: 3, concluidos: 1 },
      opcionais: { total: 0, concluidos: 0 },
    })
    expect(segmentosDoQuadro(veioDaDispensa, ["TR", "Aviso"])).toEqual([
      { rotulo: "Estudo Técnico Preliminar", obrigatorio: true, feito: false },
      { rotulo: "Termo de Referência", obrigatorio: true, feito: true },
      { rotulo: "Edital de Licitação", obrigatorio: true, feito: false },
    ])
  })

  it("na dispensa com disputa, o Aviso é obrigatório e o Edital não cabe", () => {
    const dispensa: ProcessoDeTeste = {
      modalidade: "Dispensa Art. 75",
      formaDaDispensa: "DISPUTE",
      documentos: ["TR", "Aviso", "Cotação"],
      obrigatorios: { total: 2, concluidos: 0 },
      opcionais: { total: 1, concluidos: 0 },
    }
    expect(segmentosDoQuadro(dispensa, [])?.map((s) => [s.rotulo, s.obrigatorio])).toEqual([
      ["Cotação de Mercado", false],
      ["Termo de Referência", true],
      ["Aviso de Contratação Direta", true],
    ])
  })

  it.each([
    ["concluídos dos obrigatórios", { obrigatorios: { total: 3, concluidos: 2 } }],
    ["total dos obrigatórios", { obrigatorios: { total: 2, concluidos: 1 } }],
    ["concluídos dos opcionais", { opcionais: { total: 3, concluidos: 0 } }],
    ["total dos opcionais", { opcionais: { total: 4, concluidos: 1 } }],
  ])("se diverge do servidor no %s, a tela usa as contagens", (_, mudanca) => {
    expect(segmentosDoQuadro(pregao(mudanca), ["ETP", "Mapa"])).toBeUndefined()
  })

  it("servidor que ainda não conta os opcionais: a tela usa as contagens", () => {
    expect(segmentosDoQuadro(pregao({ opcionais: undefined }), ["ETP", "Mapa"])).toBeUndefined()
  })

  it("servidor sem as contagens dos obrigatórios: a tela usa as contagens", () => {
    expect(segmentosDoQuadro(pregao({ obrigatorios: undefined }), ["ETP", "Mapa"])).toBeUndefined()
  })
})
