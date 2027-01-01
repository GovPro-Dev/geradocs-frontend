import { describe, expect, it } from "vitest"

import { proximoPasso, type PontoDoDocumento } from "@/lib/dominio/proximo-passo"

const pontos = (...lista: [PontoDoDocumento["tipo"], PontoDoDocumento["situacao"]][]) =>
  lista.map(([tipo, situacao]) => ({ tipo, situacao }))
const passo = (documentos: PontoDoDocumento[], temItens = true, apontamentosAbertos = 0) =>
  proximoPasso({ documentos, temItens, apontamentosAbertos })

describe("o próximo passo do processo", () => {
  it("é o primeiro documento por fazer, na ordem dos cartões", () => {
    expect(passo(pontos(["Cotação", "gerado"], ["ETP", "em-andamento"], ["TR", "por-comecar"]))).toEqual({
      acao: "documento",
      tipo: "ETP",
      situacao: "em-andamento",
    })
    expect(passo(pontos(["ETP", "gerado"], ["TR", "falta-adicionar"]))).toMatchObject({ tipo: "TR" })
  })

  it("sem item na demanda, o processo que não começou pede os itens antes da Cotação", () => {
    const novos = pontos(["Cotação", "por-comecar"], ["ETP", "por-comecar"], ["TR", "falta-adicionar"])
    expect(passo(novos, false)).toEqual({ acao: "itens" })
    expect(passo(novos)).toMatchObject({ tipo: "Cotação" })
    // Quem não tem a Cotação começa pelo documento.
    expect(passo(novos.slice(1), false)).toMatchObject({ tipo: "ETP" })
  })

  it("sem item e já em andamento, a Cotação espera, e volta quando só falta ela", () => {
    expect(passo(pontos(["Cotação", "por-comecar"], ["ETP", "em-andamento"]), false)).toMatchObject({ tipo: "ETP" })
    expect(passo(pontos(["Cotação", "por-comecar"], ["ETP", "gerado"]), false)).toMatchObject({ tipo: "Cotação" })
  })

  it("com tudo gerado, responde os apontamentos ou encerra", () => {
    expect(passo(pontos(["ETP", "gerado"]), true, 2)).toEqual({ acao: "apontamentos" })
    expect(passo(pontos(["ETP", "gerado"]))).toEqual({ acao: "encerrar" })
    expect(passo([])).toBeNull()
  })
})
