import "client-only";
import { baixarProtegido, requisicaoProtegida } from "@/lib/api/auth-client";
import type { components } from "@/lib/api/gerado/v1";
import type { AnexoExternoInput, EspacoExterno, TipoDocumento, VersaoExterna } from "@/lib/types";

/**
 * O documento feito fora da plataforma: a versão 0, guardada como chegou
 * (ADR-105 do back-end). O arquivo sobe como veio e desce com o mesmo SHA-256.
 */

type VersaoExternaApi = components["schemas"]["ExternalVersionResponse"];

/** Os tipos do contrato são maiúsculos sem acento; a interface usa o rótulo. */
const tipos: Record<TipoDocumento, VersaoExternaApi["documentType"]> = {
  "Cotação": "COTACAO",
  ETP: "ETP",
  Mapa: "MAPA",
  TR: "TR",
  Edital: "EDITAL",
  Aviso: "AVISO",
  Contrato: "CONTRATO",
};

const tiposDaApi = Object.fromEntries(
  Object.entries(tipos).map(([chave, valor]) => [valor, chave]),
) as Record<VersaoExternaApi["documentType"], TipoDocumento>;

const PDF = "application/pdf";

function mapear(item: VersaoExternaApi): VersaoExterna {
  return {
    tipo: tiposDaApi[item.documentType],
    revisao: item.revision,
    vigente: item.current,
    nomeDoArquivo: item.fileName,
    // O servidor só aceita os dois; o tipo é o que o conteúdo provou ser.
    formato: item.mediaType === PDF ? "PDF" : "DOCX",
    tamanho: item.byteSize,
    sha256: item.sha256,
    temTexto: item.textAvailable,
    ...(item.externalAuthor ? { autor: item.externalAuthor } : {}),
    ...(item.externalDatedOn ? { datadoEm: item.externalDatedOn } : {}),
    ...(item.pieceNumber ? { peca: item.pieceNumber } : {}),
    anexadoPor: item.attachedBy,
    anexadoEm: item.attachedAt,
    ...(item.segmentationConfirmedBy ? { divisaoConferidaPor: item.segmentationConfirmedBy } : {}),
    ...(item.segmentationConfirmedAt ? { divisaoConferidaEm: item.segmentationConfirmedAt } : {}),
  };
}

function base(processoId: string): string {
  return `/procurement-processes/${encodeURIComponent(processoId)}`;
}

/** Todas as revisões dos documentos de fora do processo, da mais nova para a mais antiga. */
export async function listarVersoesExternas(processoId: string): Promise<VersaoExterna[]> {
  const itens = await requisicaoProtegida<VersaoExternaApi[]>(`${base(processoId)}/external-documents`);
  return itens.map(mapear);
}

/**
 * Anexa o documento feito fora como a revisão seguinte da versão 0.
 *
 * <p>Os dados opcionais vão na parte `dados`, como JSON com o tipo declarado:
 * sem o `Content-Type` da parte, o servidor recusa a requisição inteira.
 */
export async function anexarVersaoExterna(
  processoId: string,
  tipo: TipoDocumento,
  anexo: AnexoExternoInput,
): Promise<VersaoExterna> {
  const corpo = new FormData();
  corpo.append("file", anexo.arquivo);
  const autor = anexo.autor?.trim();
  const peca = anexo.peca?.trim();
  if (autor || anexo.datadoEm || peca) {
    corpo.append(
      "dados",
      new Blob(
        [
          JSON.stringify({
            externalAuthor: autor || null,
            externalDatedOn: anexo.datadoEm || null,
            pieceNumber: peca || null,
          }),
        ],
        { type: "application/json" },
      ),
    );
  }
  return mapear(
    await requisicaoProtegida<VersaoExternaApi>(
      `${base(processoId)}/documents/${tipos[tipo]}/external-versions`,
      { method: "POST", body: corpo },
    ),
  );
}

/**
 * Corrige o número da peça de uma revisão (ADR-109 do back-end). Em branco,
 * apaga. A correção vai para a trilha do processo.
 */
export async function definirNumeroDaPeca(
  processoId: string,
  tipo: TipoDocumento,
  revisao: number,
  peca: string,
): Promise<VersaoExterna> {
  return mapear(
    await requisicaoProtegida<VersaoExternaApi>(
      `${base(processoId)}/documents/${tipos[tipo]}/external-versions/${revisao}/piece-number`,
      { method: "PUT", body: JSON.stringify({ pieceNumber: peca.trim() || null }) },
    ),
  );
}

/** Os bytes de uma revisão, autenticados: o arquivo como foi recebido. */
export function baixarVersaoExterna(processoId: string, tipo: TipoDocumento, revisao: number) {
  return baixarProtegido(`${base(processoId)}/documents/${tipos[tipo]}/external-versions/${revisao}/file`);
}

/** O resultado de anexar vários documentos de fora, um a um. */
export interface ResultadoDosAnexos {
  anexados: TipoDocumento[];
  falhas: Array<{ tipo: TipoDocumento; mensagem: string }>;
}

/**
 * Anexa os documentos de fora um depois do outro, sem parar na primeira falha.
 *
 * <p>Um a um, e não juntos: o teto do órgão é conferido sob trava, e enviar
 * tudo de uma vez só faria os envios esperarem uns pelos outros no servidor.
 * A falha de um não desfaz os outros: o processo já existe, e o que faltou
 * se anexa depois pelo cartão do documento.
 */
export async function anexarVersoesExternas(
  processoId: string,
  anexos: Array<{ tipo: TipoDocumento } & AnexoExternoInput>,
): Promise<ResultadoDosAnexos> {
  const resultado: ResultadoDosAnexos = { anexados: [], falhas: [] };
  for (const anexo of anexos) {
    try {
      await anexarVersaoExterna(processoId, anexo.tipo, anexo);
      resultado.anexados.push(anexo.tipo);
    } catch (erro) {
      resultado.falhas.push({
        tipo: anexo.tipo,
        mensagem: erro instanceof Error ? erro.message : "Não foi possível anexar o documento.",
      });
    }
  }
  return resultado;
}

type EspacoApi = components["schemas"]["ExternalStorageResponse"];

function paraEspaco(r: EspacoApi): EspacoExterno {
  return { teto: r.limitBytes, ocupado: r.usedBytes, restante: r.remainingBytes, definido: r.defined };
}

function espacoDa(entidadeId: string): string {
  return `/organizations/${encodeURIComponent(entidadeId)}/external-storage`;
}

/** O espaço dos documentos de fora do órgão (ADR-106 do back-end); quem é do órgão lê. */
export async function lerEspacoExterno(entidadeId: string): Promise<EspacoExterno> {
  return paraEspaco(await requisicaoProtegida<EspacoApi>(espacoDa(entidadeId)));
}

/** Só o administrador da plataforma define, em megabytes inteiros; o servidor recusa os demais. */
export async function definirEspacoExterno(entidadeId: string, megabytes: number): Promise<EspacoExterno> {
  return paraEspaco(
    await requisicaoProtegida<EspacoApi>(espacoDa(entidadeId), {
      method: "PUT",
      body: JSON.stringify({ limitMegabytes: megabytes }),
    }),
  );
}
