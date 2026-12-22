import { describe, expect, it } from "vitest"

import { avisosDaSituacao } from "@/lib/dominio/situacao"
import type { Processo } from "@/lib/types"

type Situacao = Parameters<typeof avisosDaSituacao>[0]
const situacao = (extra: Partial<Processo>): Situacao => ({ status: "em_elaboracao", ...extra })

describe("avisosDaSituacao", () => {
  it("sem apontamento nem decisão, nada acompanha o status", () => {
    expect(avisosDaSituacao(situacao({}))).toEqual([])
    expect(avisosDaSituacao(situacao({ apontamentosAbertos: { total: 0, condicionantes: 0 } }))).toEqual([])
  })

  it("os apontamentos abertos, por extenso", () => {
    expect(avisosDaSituacao(situacao({ apontamentosAbertos: { total: 1, condicionantes: 0 } }))).toEqual([
      { texto: "1 apontamento aberto", tom: "apontamento" },
    ])
    expect(avisosDaSituacao(situacao({ apontamentosAbertos: { total: 14, condicionantes: 0 } }))).toEqual([
      { texto: "14 apontamentos abertos", tom: "apontamento" },
    ])
  })

  it("quando algum condiciona o seguimento, diz quantos, num complemento que pode descer de linha", () => {
    expect(avisosDaSituacao(situacao({ apontamentosAbertos: { total: 2, condicionantes: 1 } }))).toEqual([
      { texto: "2 apontamentos abertos,", complemento: "1 condiciona", tom: "condiciona" },
    ])
    expect(avisosDaSituacao(situacao({ apontamentosAbertos: { total: 7, condicionantes: 3 } }))).toEqual([
      { texto: "7 apontamentos abertos,", complemento: "3 condicionam", tom: "condiciona" },
    ])
  })

  it("o arquivamento sugerido vem depois dos apontamentos, com a data na dica", () => {
    expect(
      avisosDaSituacao(
        situacao({
          apontamentosAbertos: { total: 3, condicionantes: 0 },
          arquivamentoSugeridoEm: "2026-12-10T12:00:00Z",
          decisaoDaAutoridade: { desfecho: "REVOKED", registradaEm: "2026-12-01T12:00:00Z" },
        }),
      ),
    ).toEqual([
      { texto: "3 apontamentos abertos", tom: "apontamento" },
      {
        texto: "Arquivamento sugerido",
        tom: "sugerido",
        dica: "Despacho de sugestão de arquivamento desde 10/12/2026",
      },
    ])
  })

  it("a decisão que devolve para saneamento pede ação; a que encerra só conta como terminou", () => {
    expect(
      avisosDaSituacao(
        situacao({ decisaoDaAutoridade: { desfecho: "SANITATION", registradaEm: "2026-12-05T12:00:00Z" } }),
      ),
    ).toEqual([
      {
        texto: "Retorno para saneamento",
        tom: "saneamento",
        dica: "Decisão da autoridade registrada em 05/12/2026",
      },
    ])
    expect(
      avisosDaSituacao(
        situacao({
          status: "concluido",
          decisaoDaAutoridade: { desfecho: "ANNULLED", registradaEm: "2026-12-05T12:00:00Z" },
        }),
      ),
    ).toEqual([{ texto: "Anulado", tom: "encerrado", dica: "Decisão da autoridade registrada em 05/12/2026" }])
  })

  it("no processo concluído, os apontamentos ficam de fora e a decisão fica", () => {
    expect(
      avisosDaSituacao(
        situacao({
          status: "concluido",
          apontamentosAbertos: { total: 7, condicionantes: 2 },
          decisaoDaAutoridade: { desfecho: "REVOKED", registradaEm: "2026-12-17T23:11:17Z" },
        }),
      ),
    ).toEqual([{ texto: "Revogado", tom: "encerrado", dica: "Decisão da autoridade registrada em 17/12/2026" }])
    expect(
      avisosDaSituacao(situacao({ status: "concluido", apontamentosAbertos: { total: 1, condicionantes: 0 } })),
    ).toEqual([])
  })
})
