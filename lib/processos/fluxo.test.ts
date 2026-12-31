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

  it("cada evento tem um rótulo só dele: dois atos diferentes nunca se confundem na trilha", () => {
    const rotulos = Object.values(EVENTO_LABEL)
    expect(new Set(rotulos).size).toBe(rotulos.length)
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
    expect(EVENTO_LABEL.divergencia_justificada).toBe("Divergência entre Documentos Justificada")
    expect(EVENTO_LABEL.base_documental_consultada).toBe("Documentos Incorporados Consultados pela IA")
    expect(EVENTO_LABEL.ciencia_envio_ia).toBe("Ciência do Envio à IA")
    expect(EVENTO_LABEL.modelo_trocado).toBe("Modelo do Documento Trocado")
    expect(EVENTO_LABEL.minuta_justificada).toBe("Justificativa de Não Seguir a Minuta")
    expect(EVENTO_LABEL.divisao_conferida).toBe("Divisão do Documento Conferida")
    expect(EVENTO_LABEL.numero_da_peca_alterado).toBe("Número da Peça Alterado")
    expect(EVENTO_LABEL.retificacao_externa_anexada).toBe("Retificação de Fora Anexada")
    expect(EVENTO_LABEL.retificacao_externa_aplicada).toBe("Retificação Aplicada como Nova Versão")
    expect(EVENTO_LABEL.dfd_atualizado).toBe("DFD Atualizado")
    expect(EVENTO_LABEL.dfd_removido).toBe("DFD Removido")
    expect(EVENTO_LABEL.cotacao_registrada).toBe("Cotação de Preço Registrada")
    expect(EVENTO_LABEL.cotacao_alterada).toBe("Cotação de Preço Alterada")
    expect(EVENTO_LABEL.cotacao_retirada).toBe("Cotação de Preço Retirada")
    expect(EVENTO_LABEL.alternativa_de_mercado).toBe("Alternativa de Mercado Registrada")
    expect(EVENTO_LABEL.alternativa_de_mercado_alterada).toBe("Alternativa de Mercado Alterada")
    expect(EVENTO_LABEL.alternativa_de_mercado_retirada).toBe("Alternativa de Mercado Retirada")
    expect(EVENTO_LABEL.dotacao_declarada).toBe("Dotação Orçamentária Declarada")
    expect(EVENTO_LABEL.dotacao_alterada).toBe("Dotação Orçamentária Alterada")
    expect(EVENTO_LABEL.dotacao_retirada).toBe("Dotação Orçamentária Retirada")
    expect(EVENTO_LABEL.publicacao_do_edital).toBe("Publicação do Edital")
    expect(EVENTO_LABEL.caminho_sugerido).toBe("Caminho Sugerido pela IA")
    expect(EVENTO_LABEL.caminho_escolhido).toBe("Caminho Escolhido")
    expect(EVENTO_LABEL.despacho_de_resposta).toBe("Despacho de Resposta Gerado")
    expect(EVENTO_LABEL.arquivamento_sugerido).toBe("Arquivamento Sugerido")
    expect(EVENTO_LABEL.decisao_da_autoridade).toBe("Decisão da Autoridade Registrada")
    expect(EVENTO_LABEL.saneamento_determinado).toBe("Saneamento Determinado")
    expect(EVENTO_LABEL.decisao_desfeita).toBe("Decisão da Autoridade Desfeita")
    expect(EVENTO_LABEL.recomeco_do_processo).toBe("Recomeço do Processo")
    expect(EVENTO_LABEL.orientacao_ia_enviada).toBe("Orientação Enviada à IA")
    expect(EVENTO_LABEL.orientacao_ia_recusada).toBe("Orientação à IA Recusada")
    expect(EVENTO_LABEL.proposta_ia_aceita).toBe("Proposta da IA Aceita")
    expect(EVENTO_LABEL.proposta_ia_rejeitada).toBe("Proposta da IA Rejeitada")
    expect(EVENTO_LABEL.apontamento_excluido).toBe("Apontamento Excluído")
    const comTransicao = new Set(TRANSICOES.map((t) => t.evento))
    expect(comTransicao.has("manifestacao_anexada")).toBe(false)
    expect(comTransicao.has("apontamento_resolvido")).toBe(false)
  })
})
