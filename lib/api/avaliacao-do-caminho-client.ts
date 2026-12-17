import "client-only";
import { requisicaoProtegida } from "@/lib/api/auth-client";
import type { components } from "@/lib/api/gerado/v1";
import type { AvaliacaoDoCaminho, CaminhoDoProcesso, EscolhaDoCaminho } from "@/lib/types";

/**
 * "Avaliar caminho" (ADR-122 do back-end): os três caminhos e o que exigem
 * saem do servidor, sempre; a IA sugere um, com motivos ligados aos
 * apontamentos, só quando pedida; a escolha é do servidor.
 */

type AvaliacaoApi = components["schemas"]["PathAssessmentResponse"];
type CaminhoApi = components["schemas"]["PathChoiceRequest"]["path"];

const caminhos: Record<CaminhoApi, CaminhoDoProcesso> = {
  RECTIFY: "retificar",
  RESPOND: "responder",
  RESTART: "recomecar",
};

const daApi: Record<CaminhoDoProcesso, CaminhoApi> = {
  retificar: "RECTIFY",
  responder: "RESPOND",
  recomecar: "RESTART",
};

function daAvaliacao(processoId: string, final: string): string {
  return `/procurement-processes/${encodeURIComponent(processoId)}/${final}`;
}

function ligados(apontamentos: components["schemas"]["FindingLink"][]) {
  return apontamentos.map((item) => ({ apontamentoId: item.findingId, rotulo: item.label }));
}

export function paraAvaliacao(api: AvaliacaoApi): AvaliacaoDoCaminho {
  const avaliacao = api.assessment;
  const escolha = api.choice;
  return {
    opcoes: api.options.map((opcao) => ({ caminho: caminhos[opcao.path], rotulo: opcao.label, exige: opcao.requires })),
    abertos: api.openFindings,
    avaliacao: avaliacao
      ? {
          id: avaliacao.id,
          sugerido: caminhos[avaliacao.suggested],
          rotuloSugerido: avaliacao.suggestedLabel,
          motivos: avaliacao.reasons.map((motivo) => ({ texto: motivo.text, apontamentos: ligados(motivo.findings) })),
          observacoes: avaliacao.notes.map((nota) => ({
            caminho: caminhos[nota.path],
            texto: nota.text,
            apontamentos: ligados(nota.findings),
          })),
          abertos: avaliacao.openFindings,
          enviados: avaliacao.sentFindings,
          anteriorAosAutos: avaliacao.stale,
          avaliadaPor: avaliacao.assessedBy,
          avaliadaEm: avaliacao.assessedAt,
        }
      : null,
    escolha: escolha
      ? {
          caminho: caminhos[escolha.path],
          rotulo: escolha.label,
          avaliacaoId: escolha.assessmentId ?? null,
          nota: escolha.note ?? null,
          seguiuASugestao: escolha.followedSuggestion ?? null,
          escolhidaPor: escolha.chosenBy,
          escolhidaEm: escolha.chosenAt,
        }
      : null,
  };
}

export async function avaliacaoDoCaminho(processoId: string): Promise<AvaliacaoDoCaminho> {
  return paraAvaliacao(await requisicaoProtegida<AvaliacaoApi>(daAvaliacao(processoId, "path-assessment")));
}

/** Pede a sugestão da IA, com a ciência; a avaliação fica guardada. */
export async function avaliarCaminhoComIa(processoId: string): Promise<AvaliacaoDoCaminho> {
  return paraAvaliacao(
    await requisicaoProtegida<AvaliacaoApi>(daAvaliacao(processoId, "path-assessment"), {
      method: "POST",
      body: JSON.stringify({ acknowledged: true }),
    }),
  );
}

/** Registra a escolha do servidor; trocar a sugestão pede a nota. */
export async function escolherCaminho(processoId: string, escolha: EscolhaDoCaminho): Promise<AvaliacaoDoCaminho> {
  return paraAvaliacao(
    await requisicaoProtegida<AvaliacaoApi>(daAvaliacao(processoId, "path-choice"), {
      method: "PUT",
      body: JSON.stringify({ path: daApi[escolha.caminho], assessmentId: escolha.avaliacaoId, note: escolha.nota }),
    }),
  );
}
