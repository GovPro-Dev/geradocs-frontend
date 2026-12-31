import "client-only";
import { requisicaoProtegida } from "@/lib/api/auth-client";
import type { components } from "@/lib/api/gerado/v1";
import type { QuadroDoCaminho } from "@/lib/types";

/**
 * O quadro do caminho (ADR-121 do back-end): montado pelo servidor a cada
 * consulta, sem IA. Só a publicação do edital é declarada pelo servidor.
 */

type QuadroApi = components["schemas"]["PathBoardResponse"];

function doProcesso(processoId: string): string {
  return `/procurement-processes/${encodeURIComponent(processoId)}`;
}

export function paraQuadro(quadro: QuadroApi): QuadroDoCaminho {
  return {
    fase: {
      editalPublicadoEm: quadro.phase.noticePublishedOn ?? null,
      sinais: quadro.phase.signs,
      haLicitantes: quadro.phase.bidders,
    },
    tempo: {
      abertoEm: quadro.timing.openedOn,
      idadeEmDias: quadro.timing.ageInDays,
      atravessouOExercicio: quadro.timing.crossedFiscalYear,
    },
    rodadas: {
      manifestacoes: quadro.rounds.manifestations.map((rodada) => ({
        manifestacaoId: rodada.manifestationId,
        rotulo: rodada.label,
        emitidaEm: rodada.issuedOn ?? null,
        total: rodada.total,
        abertos: rodada.open,
      })),
      voltaram: quadro.rounds.returned.map((ponto) => ({
        apontamentoId: ponto.findingId,
        rotulo: ponto.label,
        rotuloAnterior: ponto.earlierLabel,
        naoAcolhido: ponto.earlierStatus === "NOT_ACCEPTED",
        documento: ponto.documentLabel,
        secao: ponto.sectionTitle,
      })),
      modalidade: quadro.rounds.modalityQuestioned.map((item) => ({
        apontamentoId: item.findingId,
        rotulo: item.label,
        resumo: item.summary,
        aberto: item.status === "OPEN",
      })),
    },
    alcance: {
      abertos: quadro.reach.open,
      condicionam: quadro.reach.conditioning,
      pontos: quadro.reach.targets.map((ponto) => ({
        documento: ponto.documentLabel ?? null,
        secao: ponto.sectionTitle ?? null,
        abertos: ponto.open,
        condicionam: ponto.conditioning,
        assuntos: ponto.topics,
      })),
      assuntos: quadro.reach.economicTopics,
    },
    valores: {
      cadastro: quadro.values.registered,
      citados: quadro.values.cited.map((valor) => ({
        documento: valor.documentLabel,
        secao: valor.sectionTitle,
        valor: valor.amount,
      })),
      divergem: quadro.values.diverge,
    },
  };
}

export async function quadroDoCaminho(processoId: string): Promise<QuadroDoCaminho> {
  return paraQuadro(await requisicaoProtegida<QuadroApi>(`${doProcesso(processoId)}/path-board`));
}

/** Declara, troca ou desfaz (nulo) a data de publicação do edital; devolve o quadro. */
export async function declararPublicacaoDoEdital(
  processoId: string,
  publicadoEm: string | null,
): Promise<QuadroDoCaminho> {
  return paraQuadro(
    await requisicaoProtegida<QuadroApi>(`${doProcesso(processoId)}/notice-publication`, {
      method: "PUT",
      body: JSON.stringify({ publishedOn: publicadoEm }),
    }),
  );
}
