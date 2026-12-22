import { describe, expect, it } from "vitest"

import { avisoDosApontamentos, avisosDaSituacao, desfechoQueEncerrou } from "@/lib/dominio/situacao"
import type { Processo } from "@/lib/types"

type Situacao = Parameters<typeof avisosDaSituacao>[0]
const situacao = (extra: Partial<Processo>): Situacao => ({ status: "em_elaboracao", ...extra })
const decisao = (desfecho: NonNullable<Processo["decisaoDaAutoridade"]>["desfecho"]) => ({
  decisaoDaAutoridade: { desfecho, registradaEm: "2026-12-05T12:00:00Z" },
})

describe("avisoDosApontamentos", () => {
  it("sem contagem ou sem apontamento aberto, não há aviso", () => {
    expect(avisoDosApontamentos(situacao({}))).toBeNull()
    expect(avisoDosApontamentos(situacao({ apontamentosAbertos: { total: 0, condicionantes: 0 } }))).toBeNull()
  })

  it("diz quantos faltam responder, e a dica diz de onde vêm e aonde o clique leva", () => {
    expect(avisoDosApontamentos(situacao({ apontamentosAbertos: { total: 1, condicionantes: 0 } }))).toEqual({
      texto: "1 apontamento a responder",
      tom: "apontamento",
      dica: "Pontos de pareceres, de despachos ou do processo anterior ainda não resolvidos. Clique para responder.",
    })
    expect(avisoDosApontamentos(situacao({ apontamentosAbertos: { total: 14, condicionantes: 0 } }))?.texto).toBe(
      "14 apontamentos a responder",
    )
  })

  it("quando algum é condição, diz quantos, num complemento que pode descer de linha, e a dica explica", () => {
    const um = avisoDosApontamentos(situacao({ apontamentosAbertos: { total: 2, condicionantes: 1 } }))
    expect(um).toMatchObject({
      texto: "2 apontamentos a responder,",
      complemento: "1 é condição para seguir",
      tom: "condiciona",
    })
    expect(um?.dica).toContain("o GeraDocs avisa, mas não trava")
    expect(
      avisoDosApontamentos(situacao({ apontamentosAbertos: { total: 7, condicionantes: 3 } }))?.complemento,
    ).toBe("3 são condição para seguir")
  })

  it("no processo concluído, não pede nada", () => {
    expect(
      avisoDosApontamentos(situacao({ status: "concluido", apontamentosAbertos: { total: 7, condicionantes: 2 } })),
    ).toBeNull()
  })
})

describe("desfechoQueEncerrou", () => {
  it("a decisão que encerrou dá o nome ao fim do processo, com a data na dica", () => {
    expect(desfechoQueEncerrou(situacao({ status: "concluido", ...decisao("REVOKED") }))).toEqual({
      rotulo: "Revogado",
      dica: "Encerrado sem contratação, por decisão da autoridade registrada em 05/12/2026",
    })
    expect(desfechoQueEncerrou(situacao({ status: "concluido", ...decisao("ANNULLED") }))?.rotulo).toBe("Anulado")
    expect(desfechoQueEncerrou(situacao({ status: "concluido", ...decisao("ARCHIVED") }))?.rotulo).toBe("Arquivado")
  })

  it("o que terminou normalmente, o que voltou para saneamento e o que segue em andamento não têm desfecho", () => {
    expect(desfechoQueEncerrou(situacao({ status: "concluido" }))).toBeNull()
    expect(desfechoQueEncerrou(situacao({ status: "concluido", ...decisao("SANITATION") }))).toBeNull()
    expect(desfechoQueEncerrou(situacao(decisao("REVOKED")))).toBeNull()
  })
})

describe("avisosDaSituacao", () => {
  it("sem apontamento nem decisão, nada acompanha o status", () => {
    expect(avisosDaSituacao(situacao({}))).toEqual([])
  })

  it("o arquivamento sugerido vem depois dos apontamentos, com a data na dica", () => {
    const avisos = avisosDaSituacao(
      situacao({
        apontamentosAbertos: { total: 3, condicionantes: 0 },
        arquivamentoSugeridoEm: "2026-12-10T12:00:00Z",
        ...decisao("SANITATION"),
      }),
    )
    expect(avisos.map((a) => a.texto)).toEqual(["3 apontamentos a responder", "Arquivamento sugerido"])
    expect(avisos[1]?.dica).toBe("Despacho de sugestão de arquivamento desde 10/12/2026")
  })

  it("a decisão que devolve para saneamento pede ação; a que encerra fica no selo do status", () => {
    expect(avisosDaSituacao(situacao(decisao("SANITATION")))).toEqual([
      {
        texto: "Retorno para saneamento",
        tom: "saneamento",
        dica: "Decisão da autoridade registrada em 05/12/2026",
      },
    ])
    expect(avisosDaSituacao(situacao({ status: "concluido", ...decisao("ANNULLED") }))).toEqual([])
  })
})
