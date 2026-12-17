import "client-only";
import { requisicaoProtegida } from "@/lib/api/auth-client";
import type { components } from "@/lib/api/gerado/v1";
import type { DecisaoDaAutoridade, DesfechoDaDecisao } from "@/lib/types";

/**
 * A decisão da autoridade sobre o arquivamento sugerido (ADR-125 do back-end):
 * o servidor aponta a manifestação do tipo decisão e o desfecho. Arquivado,
 * revogado e anulado encerram o processo, que não reabre; o saneamento o
 * devolve. Desfazer pede o motivo e não apaga.
 */

type DecisaoApi = components["schemas"]["AuthorityDecisionResponse"];

function dasDecisoes(processoId: string, final = ""): string {
  return `/procurement-processes/${encodeURIComponent(processoId)}/authority-decisions${final}`;
}

export function paraDecisao(item: DecisaoApi): DecisaoDaAutoridade {
  return {
    id: item.id,
    manifestacaoId: item.manifestationId,
    manifestacaoRotulo: item.manifestationLabel,
    desfecho: item.outcome,
    desfechoRotulo: item.outcomeLabel,
    encerra: item.closesProcess,
    versaoDoDespacho: item.suggestionVersion,
    ...(item.note ? { observacao: item.note } : {}),
    registradaPor: item.recordedBy,
    registradaEm: item.recordedAt,
    vigente: item.active,
    // Desfeito tem os três juntos (a restrição do banco cobra).
    ...(item.undoneAt && item.undoneBy && item.undoReason
      ? { desfeita: { por: item.undoneBy, em: item.undoneAt, motivo: item.undoReason } }
      : {}),
  };
}

/** Os registros, do mais novo para o mais antigo, os desfeitos junto. */
export async function listarDecisoesDaAutoridade(processoId: string): Promise<DecisaoDaAutoridade[]> {
  const itens = await requisicaoProtegida<DecisaoApi[]>(dasDecisoes(processoId));
  return itens.map(paraDecisao);
}

/** Registra a decisão; a observação em branco não vai. */
export async function registrarDecisaoDaAutoridade(
  processoId: string,
  input: { manifestacaoId: string; desfecho: DesfechoDaDecisao; observacao: string },
): Promise<DecisaoDaAutoridade> {
  const observacao = input.observacao.trim();
  return paraDecisao(
    await requisicaoProtegida<DecisaoApi>(dasDecisoes(processoId), {
      method: "POST",
      body: JSON.stringify({
        manifestationId: input.manifestacaoId,
        outcome: input.desfecho,
        note: observacao === "" ? null : observacao,
      }),
    }),
  );
}

/** Desfaz o último registro vigente, com o motivo. */
export async function desfazerDecisaoDaAutoridade(
  processoId: string,
  decisaoId: string,
  motivo: string,
): Promise<DecisaoDaAutoridade> {
  return paraDecisao(
    await requisicaoProtegida<DecisaoApi>(dasDecisoes(processoId, `/${encodeURIComponent(decisaoId)}/undoing`), {
      method: "POST",
      body: JSON.stringify({ reason: motivo.trim() }),
    }),
  );
}
