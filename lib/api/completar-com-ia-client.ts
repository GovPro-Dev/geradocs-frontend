import "client-only";
import { requisicaoProtegida } from "@/lib/api/auth-client";
import type { components } from "@/lib/api/gerado/v1";
import type {
  CampoLido,
  EnvioDoArquivo,
  FonteDaIa,
  PreviaDoCompletar,
  ResultadoDoCompletar,
} from "@/lib/dominio";
import { modalidadeNaApi } from "@/lib/api/procurement-client";
import type { EspecieDaPeca, Modalidade, TipoDocumento } from "@/lib/types";

/**
 * "Completar com IA" nos Dados do Processo da incorporação (ADR-144 do
 * back-end, §161): a prévia sem IA, o envio com a ciência e, criado o
 * processo, o registro dos campos que ficaram com o valor da IA.
 */

type PedidoApi = components["schemas"]["IncorporationAiCompletionRequest"];
type RespostaApi = components["schemas"]["IncorporationAiCompletionResponse"];
type CampoApi = PedidoApi["fields"][number];
type FonteApi = PedidoApi["documents"][number];

const CAMPOS: Record<CampoLido, CampoApi> = {
  secretaria: "DEPARTMENT",
  objeto: "DESCRIPTION",
  numeroNoOrgao: "PROCESS_NUMBER",
  objetoDemanda: "DEMAND_OBJECT",
  naturezaDoObjeto: "NATURE",
  valorRef: "ESTIMATED_VALUE",
  fundamento: "LEGAL_BASIS",
};

const CAMPOS_DA_API = Object.fromEntries(Object.entries(CAMPOS).map(([tela, api]) => [api, tela])) as Record<
  CampoApi,
  CampoLido
>;

const TIPOS: Record<TipoDocumento, NonNullable<FonteApi["type"]>> = {
  "Cotação": "COTACAO",
  ETP: "ETP",
  Mapa: "MAPA",
  TR: "TR",
  Edital: "EDITAL",
  Aviso: "AVISO",
  Contrato: "CONTRATO",
};

const ESPECIES: Record<EspecieDaPeca, NonNullable<FonteApi["pieceKind"]>> = {
  Parecer: "OPINION",
  Despacho: "ORDER",
  "Certidão": "CERTIFICATE",
  "Publicação": "PUBLICATION",
  Outra: "OTHER",
};

const ENVIOS: Record<RespostaApi["documents"][number]["sending"], EnvioDoArquivo> = {
  FULL: "inteiro",
  CUT: "cortado",
  LEFT_OUT: "fora",
  PREVIOUS: "anterior",
  NO_TEXT: "sem-texto",
};

function fonteApi(fonte: FonteDaIa): FonteApi {
  switch (fonte.lista) {
    case "Tipo":
      return {
        kind: "DOCUMENT",
        type: TIPOS[fonte.tipo],
        revision: fonte.revisao,
        current: fonte.vigente,
        name: fonte.nome,
        text: fonte.texto,
      };
    case "DFD":
      return { kind: "DFD", current: true, name: fonte.nome, text: fonte.texto };
    case "Outras":
      return { kind: "OTHER_PIECE", pieceKind: ESPECIES[fonte.especie], current: true, name: fonte.nome, text: fonte.texto };
  }
}

export interface PedidoDoCompletar {
  fontes: FonteDaIa[];
  campos: CampoLido[];
  /** A modalidade escolhida na abertura: com ela a IA não toma o artigo de outra. */
  modalidade?: Modalidade;
}

function corpo(pedido: PedidoDoCompletar, extra: Pick<PedidoApi, "acknowledged" | "readingId">): string {
  const dados: PedidoApi = {
    ...extra,
    documents: pedido.fontes.map(fonteApi),
    fields: pedido.campos.map((campo) => CAMPOS[campo]),
    ...(pedido.modalidade ? { modality: modalidadeNaApi(pedido.modalidade) as NonNullable<PedidoApi["modality"]> } : {}),
  };
  return JSON.stringify(dados);
}

function previaDa(resposta: RespostaApi): PreviaDoCompletar {
  return {
    arquivos: resposta.documents.map((item) => ({
      origem: item.origin,
      envio: ENVIOS[item.sending],
      caracteres: item.characters,
    })),
    caracteres: resposta.characters,
    mascarados: resposta.masked.map((item) => ({ marcador: item.marker, quantidade: item.count })),
    sigilosos: resposta.warnings.map((aviso) => ({ origem: aviso.origin, trecho: aviso.excerpt })),
  };
}

/** O que iria à IA, sem chamar a IA e sem gravar nada. */
export async function previaDoCompletar(pedido: PedidoDoCompletar): Promise<PreviaDoCompletar> {
  const resposta = await requisicaoProtegida<RespostaApi>("/external-readings/ai-completion/preview", {
    method: "POST",
    body: corpo(pedido, { acknowledged: false }),
  });
  return previaDa(resposta);
}

/** Manda à IA, com a ciência; volta só o que o servidor conferiu. */
export async function completarComIa(
  pedido: PedidoDoCompletar & { leitura: string; ciencia: boolean },
): Promise<ResultadoDoCompletar> {
  const resposta = await requisicaoProtegida<RespostaApi>("/external-readings/ai-completion", {
    method: "POST",
    body: corpo(pedido, { acknowledged: pedido.ciencia, readingId: pedido.leitura }),
  });
  return {
    ...previaDa(resposta),
    leitura: resposta.readingId ?? pedido.leitura,
    sugestoes: resposta.suggestions.map((item) => ({
      campo: CAMPOS_DA_API[item.field],
      valor: item.value,
      exibicao: item.display,
      origem: item.origin,
      trecho: item.excerpt,
    })),
    faltaram: resposta.missing.map((campo) => CAMPOS_DA_API[campo]),
    divergencias: resposta.conflicts.map((conflito) => ({
      campo: CAMPOS_DA_API[conflito.field],
      opcoes: conflito.options.map((opcao) => ({ valor: opcao.value, origem: opcao.origin, trecho: opcao.excerpt })),
    })),
  };
}

/** Registra no processo criado os campos que ficaram com o valor da IA; repetir não grava de novo. */
export async function registrarCompletarComIa(processoId: string, leitura: string, campos: CampoLido[]): Promise<void> {
  await requisicaoProtegida<void>(`/procurement-processes/${processoId}/ai-completion`, {
    method: "POST",
    body: JSON.stringify({ readingId: leitura, fields: campos.map((campo) => CAMPOS[campo]) }),
  });
}
