/**
 * Máquina de estados do processo de contratação.
 *
 * Três estados, e não seis: o fluxo de aprovação entre setores acontece no
 * sistema de processo administrativo da entidade (ADR §24 do front-end). Aqui
 * o processo nasce em rascunho, entra em elaboração quando ganha documentos e se
 * encerra quando todos os que ele contém foram gerados.
 *
 * Esta tabela é a **fonte única** das transições. As guardas de negócio — quais
 * documentos existem, quais foram gerados — ficam fora dela, porque dependem de
 * dados do processo, não do grafo.
 */

import type { EventoProcesso, PerfilAcesso, StatusProcesso } from "@/lib/types"

export interface Transicao {
  evento: EventoProcesso
  de: StatusProcesso
  para: StatusProcesso
  /** Perfil que executa a transição. */
  papel: PerfilAcesso
}

/**
 * Rascunho → Em Elaboração → Pronto para Encerrar → Concluído, com reabertura
 * para retificar. Desde a ADR-050 do back-end a etapa é calculada pelo
 * servidor a partir dos obrigatórios concluídos; esta tabela descreve o grafo.
 *
 * A reabertura existe porque documento gerado pode precisar de correção — e
 * corrigir não pode exigir criar outro processo, que quebraria o histórico.
 */
export const TRANSICOES: Transicao[] = [
  { evento: "geracao_documento", de: "rascunho", para: "em_elaboracao", papel: "servidor" },
  { evento: "geracao_documento", de: "em_elaboracao", para: "pronto_para_encerrar", papel: "servidor" },
  { evento: "encerramento", de: "pronto_para_encerrar", para: "concluido", papel: "servidor" },
  { evento: "encerramento", de: "em_elaboracao", para: "concluido", papel: "servidor" },
  { evento: "reabertura", de: "concluido", para: "em_elaboracao", papel: "servidor" },
]

/**
 * Rótulos dos eventos na trilha.
 *
 * Nem todo evento muda o status: trocar a modalidade ou retificar um documento
 * são registros da trilha sem transição correspondente.
 */
export const EVENTO_LABEL: Record<EventoProcesso, string> = {
  criacao: "Criação do Processo",
  troca_modalidade: "Troca de Modalidade",
  geracao_documento: "Geração de Documento",
  edicao: "Edição de Dados",
  retificacao: "Retificação",
  encerramento: "Encerramento",
  reabertura: "Reabertura",
  secao_escrita: "Seção Redigida",
  secao_dispensada: "Seção Dispensada",
  documento_concluido: "Documento Concluído",
  documento_baixado: "Documento Baixado",
  juntada_exportada: "Juntada Exportada",
  dfd_anexado: "DFD Anexado",
  contextos_confirmados: "Contextos da Contratação",
  aviso_de_norma_mantido: "Seção Mantida Diante de Norma Alterada",
  incorporacao: "Incorporação do Processo",
  documento_externo: "Documento de Fora Anexado",
  manifestacao_anexada: "Manifestação Anexada",
  manifestacao_corrigida: "Manifestação Corrigida",
  manifestacao_excluida: "Manifestação Excluída",
  apontamento_registrado: "Apontamento Registrado",
  apontamento_corrigido: "Apontamento Corrigido",
  apontamento_resolvido: "Atendimento Registrado",
  apontamento_reaberto: "Apontamento Reaberto",
  apontamento_excluido: "Apontamento Excluído",
  apontamentos_conferidos: "Apontamentos Conferidos com IA",
  aviso_ciente: "Ciência de Aviso do Texto",
  coerencia_ciente: "Ciência de Aviso de Coerência",
  peca_anexada: "Peça dos Autos Anexada",
  peca_corrigida: "Peça dos Autos Corrigida",
  peca_retirada: "Peça dos Autos Retirada",
  divergencia_justificada: "Divergência entre Documentos Justificada",
  base_documental_consultada: "Documentos Incorporados Consultados pela IA",
  ciencia_envio_ia: "Ciência do Envio à IA",
  modelo_trocado: "Modelo do Documento Trocado",
  minuta_justificada: "Justificativa de Não Seguir a Minuta",
  divisao_conferida: "Divisão do Documento Conferida",
  numero_da_peca_alterado: "Número da Peça Alterado",
  retificacao_externa_anexada: "Retificação de Fora Anexada",
  retificacao_externa_aplicada: "Retificação Aplicada como Nova Versão",
  dfd_atualizado: "DFD Atualizado",
  dfd_removido: "DFD Removido",
  cotacao_registrada: "Cotação de Preço Registrada",
  cotacao_alterada: "Cotação de Preço Alterada",
  cotacao_retirada: "Cotação de Preço Retirada",
  alternativa_de_mercado: "Alternativa de Mercado Registrada",
  alternativa_de_mercado_alterada: "Alternativa de Mercado Alterada",
  alternativa_de_mercado_retirada: "Alternativa de Mercado Retirada",
  dotacao_declarada: "Dotação Orçamentária Declarada",
  dotacao_alterada: "Dotação Orçamentária Alterada",
  dotacao_retirada: "Dotação Orçamentária Retirada",
  publicacao_do_edital: "Publicação do Edital",
  caminho_sugerido: "Caminho Sugerido pela IA",
  caminho_escolhido: "Caminho Escolhido",
  despacho_de_resposta: "Despacho de Resposta Gerado",
  arquivamento_sugerido: "Arquivamento Sugerido",
  decisao_da_autoridade: "Decisão da Autoridade Registrada",
  saneamento_determinado: "Saneamento Determinado",
  decisao_desfeita: "Decisão da Autoridade Desfeita",
  recomeco_do_processo: "Recomeço do Processo",
  orientacao_ia_enviada: "Orientação Enviada à IA",
  orientacao_ia_recusada: "Orientação à IA Recusada",
  proposta_ia_aceita: "Proposta da IA Aceita",
  proposta_ia_rejeitada: "Proposta da IA Rejeitada",
}

/** A transição que sai de `de` sob `evento`, se existir. */
export function transicaoDe(de: StatusProcesso, evento: EventoProcesso): Transicao | undefined {
  return TRANSICOES.find((t) => t.de === de && t.evento === evento)
}

/** Há uma transição válida saindo de `de` sob `evento`? (só o grafo — sem guardas de negócio) */
export function podeEmitir(de: StatusProcesso, evento: EventoProcesso): boolean {
  return transicaoDe(de, evento) !== undefined
}

/** Status resultante de aplicar `evento` a `de`, ou `undefined` se a transição não existe. */
export function proximoStatus(de: StatusProcesso, evento: EventoProcesso): StatusProcesso | undefined {
  return transicaoDe(de, evento)?.para
}
