import "client-only";

import { requisicaoProtegida } from "@/lib/api/auth-client";
import type { components } from "@/lib/api/gerado/v1";

type RespostaDaMelhoria = components["schemas"]["ImprovedTextResponse"];
type RespostaDaMinuta = components["schemas"]["DemandDraftResponse"];

/** O que só o órgão sabe responder, e onde achar. */
export interface PerguntaDaDemanda {
  pergunta: string;
  /** Vazio quando a IA não soube dizer. */
  ondeAchar: string;
}

export interface TextoMelhorado {
  texto: string;
  /** O que o texto diz diferente do processo, como a quantidade de um item. */
  avisos: string[];
}

export interface MinutaDaDemanda {
  texto: string;
  perguntas: PerguntaDaDemanda[];
}

/**
 * Pede à IA a redação melhorada da situação-problema do DFD (ADR-072 do back-end).
 *
 * É só uma sugestão: o servidor não grava nada, e o texto só muda no DFD quando
 * quem escreveu o salva. A IA não acrescenta nem retira fato; se não conseguir
 * garantir isso, o servidor recusa (`502`) e o texto da pessoa fica como está.
 */
export async function melhorarSituacaoProblema(processoId: string, texto: string): Promise<TextoMelhorado> {
  const resposta = await requisicaoProtegida<RespostaDaMelhoria>(
    `/procurement-processes/${encodeURIComponent(processoId)}/dfds/improve-problem-description`,
    { method: "POST", body: JSON.stringify({ text: texto }) },
  );
  // O servidor de antes não mandava os avisos.
  return { texto: resposta.text, avisos: (resposta.warnings as string[] | undefined) ?? [] };
}

/**
 * Pede à IA a situação-problema a partir de uma frase (ADR-198 do back-end).
 *
 * Também é só sugestão. O que a frase não diz vem como pergunta, e não dentro do texto.
 */
export async function escreverDemanda(processoId: string, frase: string, unidade?: string): Promise<MinutaDaDemanda> {
  const resposta = await requisicaoProtegida<RespostaDaMinuta>(
    `/procurement-processes/${encodeURIComponent(processoId)}/dfds/draft-problem-description`,
    { method: "POST", body: JSON.stringify({ sentence: frase, departmentName: unidade }) },
  );
  return {
    texto: resposta.text,
    perguntas: resposta.pending.map((item) => ({ pergunta: item.question, ondeAchar: item.whereToFind })),
  };
}
