import "client-only";
import { baixarProtegido, requisicaoProtegida } from "@/lib/api/auth-client";
import type { components } from "@/lib/api/gerado/v1";
import { anexarOutraPeca } from "@/lib/api/outras-pecas-client";
import { listarDfds, registrarDfd } from "@/lib/api/procurement-client";
import { ordenar } from "@/lib/documentos";
import type { ChaveDoEnvio } from "@/lib/dominio/versoes-de-fora";
import type { AnexoExternoInput, DadosDaOutraPeca, EspacoExterno, TipoDocumento, VersaoExterna } from "@/lib/types";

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
    ...(item.attachedAsPrevious ? { anexadaComoAnterior: true as const } : {}),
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
 * Anexa o documento feito fora como a revisão seguinte da versão 0, ou, com
 * `anterior`, como a versão esquecida, anterior à vigente (ADR-140 do back-end).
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
  if (autor || anexo.datadoEm || peca || anexo.anterior) {
    corpo.append(
      "dados",
      new Blob(
        [
          JSON.stringify({
            externalAuthor: autor || null,
            externalDatedOn: anexo.datadoEm || null,
            pieceNumber: peca || null,
            ...(anexo.anterior ? { previous: true } : {}),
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

export type { ChaveDoEnvio };

/** Os documentos escolhidos no assistente da incorporação, enviados depois que o processo existe. */
export interface DocumentosDoEnvio {
  /** Cada arquivo vira um DFD do processo, na secretaria dele (ADR-037 do back-end). */
  dfds: File[];
  secretariaId: string;
  /** As versões de cada tipo, da mais antiga à vigente. */
  versoes: Partial<Record<TipoDocumento, AnexoExternoInput[]>>;
  /** As outras peças dos autos (ADR-141 do back-end), cada uma com os dados dela. */
  outras?: Array<{ arquivo: File; dados: DadosDaOutraPeca }>;
}

/** Até onde o envio chegou em cada lista. */
export interface ResultadoDoEnvio {
  /** Quantos de cada lista já subiram, do começo dela. */
  enviados: Partial<Record<ChaveDoEnvio, number>>;
  /** A recusa de cada lista que parou; os arquivos seguintes dela esperam. */
  falhas: Partial<Record<ChaveDoEnvio, string>>;
}

/** O identificador do DFD é o nome do arquivo, até onde o servidor aceita. */
const IDENTIFICACAO_MAXIMA_DO_DFD = 255;

function mensagemDe(erro: unknown): string {
  return erro instanceof Error ? erro.message : "Não foi possível anexar o documento.";
}

/**
 * Envia os documentos da incorporação, um depois do outro: os DFDs, tipo a
 * tipo na ordem do fluxo as versões da mais antiga à vigente, e por fim as
 * outras peças dos autos.
 *
 * <p>Um a um, e não juntos: o teto do órgão é conferido sob trava, e enviar
 * tudo de uma vez só faria os envios esperarem uns pelos outros no servidor.
 * Quando um arquivo falha, os seguintes da mesma lista esperam, porque a
 * última versão enviada vira a vigente; as outras listas seguem. Nada se
 * desfaz: o processo já existe.
 *
 * <p>`jaEnviados` retoma de onde o envio anterior parou. A versão repetida o
 * servidor devolve sem gravar outra, e a outra peça também; o DFD não, e por isso, ao retomar uma
 * lista de DFDs, o que já está no processo com o mesmo nome e tamanho conta
 * como enviado: a resposta pode ter se perdido depois de gravar.
 */
export async function enviarDocumentosDoIncorporado(
  processoId: string,
  documentos: DocumentosDoEnvio,
  jaEnviados: Partial<Record<ChaveDoEnvio, number>> = {},
): Promise<ResultadoDoEnvio> {
  const resultado: ResultadoDoEnvio = { enviados: { ...jaEnviados }, falhas: {} };
  await enviarDfds(processoId, documentos, jaEnviados.DFD, resultado);
  for (const tipo of ordenar(Object.keys(documentos.versoes) as TipoDocumento[])) {
    const versoes = documentos.versoes[tipo] ?? [];
    let enviados = jaEnviados[tipo] ?? 0;
    for (const anexo of versoes.slice(enviados)) {
      try {
        await anexarVersaoExterna(processoId, tipo, anexo);
        enviados += 1;
      } catch (erro) {
        resultado.falhas[tipo] = mensagemDe(erro);
        break;
      }
    }
    resultado.enviados[tipo] = enviados;
  }
  await enviarOutras(processoId, documentos.outras ?? [], jaEnviados.Outras ?? 0, resultado);
  return resultado;
}

/**
 * As outras peças, na ordem da lista. Cada uma é independente: a que falha não
 * segura as seguintes por ordem, mas elas esperam com ela, para a retomada
 * seguir a mesma conta de "quantas já subiram".
 */
async function enviarOutras(
  processoId: string,
  outras: Array<{ arquivo: File; dados: DadosDaOutraPeca }>,
  inicio: number,
  resultado: ResultadoDoEnvio,
): Promise<void> {
  if (outras.length === 0) return;
  let enviadas = inicio;
  for (const outra of outras.slice(inicio)) {
    try {
      await anexarOutraPeca(processoId, outra.arquivo, outra.dados);
      enviadas += 1;
    } catch (erro) {
      resultado.falhas.Outras = mensagemDe(erro);
      break;
    }
  }
  resultado.enviados.Outras = enviadas;
}

async function enviarDfds(
  processoId: string,
  documentos: DocumentosDoEnvio,
  inicio: number | undefined,
  resultado: ResultadoDoEnvio,
): Promise<void> {
  let enviados = inicio ?? 0;
  if (enviados >= documentos.dfds.length) {
    if (documentos.dfds.length > 0) resultado.enviados.DFD = enviados;
    return;
  }
  try {
    // Só ao retomar: na primeira vez o processo acabou de nascer, sem DFD.
    const noProcesso = inicio === undefined ? [] : await listarDfds(processoId);
    for (const arquivo of documentos.dfds.slice(enviados)) {
      const identificacao = arquivo.name.slice(0, IDENTIFICACAO_MAXIMA_DO_DFD);
      const jaGravado = noProcesso.some(
        (dfd) => dfd.nomeDoArquivo === identificacao && dfd.arquivo?.bytes === arquivo.size,
      );
      if (!jaGravado) await registrarDfd(processoId, documentos.secretariaId, identificacao, arquivo);
      enviados += 1;
    }
  } catch (erro) {
    resultado.falhas.DFD = mensagemDe(erro);
  }
  resultado.enviados.DFD = enviados;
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
