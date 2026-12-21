import { describe, expect, it } from "vitest"

import { EVENTO_LABEL, TRANSICOES, podeEmitir, proximoStatus, transicaoDe } from "@/lib/processos/fluxo"
import { STATUS_PROCESSO_LABEL } from "@/lib/types"
import type { EventoProcesso, StatusProcesso } from "@/lib/types"

/**
 * A máquina de estados é a única fonte das transições. Guardas de negócio —
 * quais documentos o processo contém e quais foram gerados — ficam fora dela.
 */

describe("grafo de transições", () => {
  it("leva o processo do rascunho à conclusão", () => {
    expect(proximoStatus("rascunho", "geracao_documento")).toBe("em_elaboracao")
    expect(proximoStatus("em_elaboracao", "encerramento")).toBe("concluido")
  })

  it("permite reabrir o processo encerrado para retificar", () => {
    // Corrigir um documento não pode exigir criar outro processo: isso quebraria
    // o histórico do que já foi elaborado.
    expect(proximoStatus("concluido", "reabertura")).toBe("em_elaboracao")
  })

  it("recusa transição que o grafo não declara", () => {
    expect(proximoStatus("rascunho", "encerramento")).toBeUndefined()
    expect(proximoStatus("concluido", "encerramento")).toBeUndefined()
    expect(podeEmitir("rascunho", "reabertura")).toBe(false)
  })

  it("devolve a transição inteira, com o papel que a executa", () => {
    expect(transicaoDe("em_elaboracao", "encerramento")).toEqual({
      evento: "encerramento",
      de: "em_elaboracao",
      para: "concluido",
      papel: "servidor",
    })
  })

  it("não encontra transição inexistente", () => {
    expect(transicaoDe("rascunho", "retificacao")).toBeUndefined()
  })
})

describe("integridade da tabela", () => {
  it("o mesmo par estado+evento não aparece duas vezes", () => {
    // Duas linhas para o mesmo par tornariam o destino dependente da ordem.
    const chaves = TRANSICOES.map((t) => `${t.de}:${t.evento}`)
    expect(new Set(chaves).size).toBe(chaves.length)
  })

  it("só usa status do vocabulário normativo", () => {
    const vocabulario = Object.keys(STATUS_PROCESSO_LABEL) as StatusProcesso[]
    for (const transicao of TRANSICOES) {
      expect(vocabulario, `de: ${transicao.de}`).toContain(transicao.de)
      expect(vocabulario, `para: ${transicao.para}`).toContain(transicao.para)
    }
  })

  it("todo evento tem rótulo para a trilha de auditoria", () => {
    const eventos = Object.keys(EVENTO_LABEL) as EventoProcesso[]
    for (const transicao of TRANSICOES) {
      expect(eventos, transicao.evento).toContain(transicao.evento)
    }
  })

  it("registra eventos que não mudam o status", () => {
    // Trocar a modalidade e retificar um documento entram na trilha sem
    // transição: o processo continua onde estava, mas alguém precisa saber que
    // aconteceu.
    const comTransicao = new Set(TRANSICOES.map((t) => t.evento))
    expect(comTransicao.has("troca_modalidade")).toBe(false)
    expect(comTransicao.has("retificacao")).toBe(false)
    expect(EVENTO_LABEL.troca_modalidade).toBeTruthy()
    expect(EVENTO_LABEL.retificacao).toBeTruthy()
  })

  it("o documento de fora anexado tem rótulo próprio na trilha (ADR-105 do back-end)", () => {
    expect(EVENTO_LABEL.documento_externo).toBe("Documento de Fora Anexado")
    expect(new Set(TRANSICOES.map((t) => t.evento)).has("documento_externo")).toBe(false)
  })

  it("os atos das manifestações têm rótulo e não mudam o status (ADR-111 do back-end)", () => {
    expect(EVENTO_LABEL.manifestacao_anexada).toBe("Manifestação Anexada")
    expect(EVENTO_LABEL.manifestacao_corrigida).toBe("Manifestação Corrigida")
    expect(EVENTO_LABEL.manifestacao_excluida).toBe("Manifestação Excluída")
    expect(EVENTO_LABEL.apontamento_registrado).toBe("Apontamento Registrado")
    expect(EVENTO_LABEL.apontamento_corrigido).toBe("Apontamento Corrigido")
    // "Atendido" estaria errado para o não acolhido: o rótulo diz só que houve o registro.
    expect(EVENTO_LABEL.apontamento_resolvido).toBe("Atendimento Registrado")
    expect(EVENTO_LABEL.apontamento_reaberto).toBe("Apontamento Reaberto")
    expect(EVENTO_LABEL.peca_anexada).toBe("Peça dos Autos Anexada")
    expect(EVENTO_LABEL.peca_corrigida).toBe("Peça dos Autos Corrigida")
    expect(EVENTO_LABEL.peca_retirada).toBe("Peça dos Autos Retirada")
    expect(EVENTO_LABEL.base_documental_consultada).toBe("Documentos Incorporados Consultados pela IA")
    expect(EVENTO_LABEL.ciencia_envio_ia).toBe("Ciência do Envio à IA")
    expect(EVENTO_LABEL.apontamento_excluido).toBe("Apontamento Excluído")
    const comTransicao = new Set(TRANSICOES.map((t) => t.evento))
    expect(comTransicao.has("manifestacao_anexada")).toBe(false)
    expect(comTransicao.has("apontamento_resolvido")).toBe(false)
  })
})
