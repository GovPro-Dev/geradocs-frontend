import "client-only";
import { baixarProtegido, requisicaoProtegida } from "@/lib/api/auth-client";
import type { components } from "@/lib/api/gerado/v1";
import type { DadosDaOutraPeca, EspecieDaPeca, OutraPeca } from "@/lib/types";

/**
 * A outra peça dos autos (ADR-141 do back-end): parecer, despacho, certidão,
 * publicação ou qualquer documento relevante do processo. Sobe como veio e
 * desce com o mesmo SHA-256; cada peça é independente, sem versões.
 */

type OutraPecaApi = components["schemas"]["OtherPieceResponse"];

/** As espécies do contrato são em inglês; a interface usa o rótulo. */
const especies: Record<EspecieDaPeca, OutraPecaApi["kind"]> = {
  Parecer: "OPINION",
  Despacho: "ORDER",
  "Certidão": "CERTIFICATE",
  "Publicação": "PUBLICATION",
  Outra: "OTHER",
};

const especiesDaApi = Object.fromEntries(
  Object.entries(especies).map(([chave, valor]) => [valor, chave]),
) as Record<OutraPecaApi["kind"], EspecieDaPeca>;

const PDF = "application/pdf";

function mapear(item: OutraPecaApi): OutraPeca {
  return {
    id: item.id,
    especie: especiesDaApi[item.kind],
    nome: item.name,
    ...(item.datedOn ? { datadaEm: item.datedOn } : {}),
    ...(item.pieceNumber ? { peca: item.pieceNumber } : {}),
    nomeDoArquivo: item.fileName,
    // O servidor só aceita os dois; o tipo é o que o conteúdo provou ser.
    formato: item.mediaType === PDF ? "PDF" : "DOCX",
    tamanho: item.byteSize,
    sha256: item.sha256,
    temTexto: item.textAvailable,
    anexadaPor: item.attachedBy,
    anexadaEm: item.attachedAt,
    versao: item.version,
    ...(item.active
      ? {}
      : { retirada: { por: item.retiredBy ?? "", em: item.retiredAt ?? "", motivo: item.retirementReason ?? "" } }),
  };
}

function base(processoId: string): string {
  return `/procurement-processes/${encodeURIComponent(processoId)}/other-pieces`;
}

/** Os dados como o servidor os lê; os opcionais em branco vão nulos. */
function corpoDos(dados: DadosDaOutraPeca) {
  return {
    kind: especies[dados.especie],
    name: dados.nome.trim(),
    datedOn: dados.datadaEm || null,
    pieceNumber: dados.peca?.trim() || null,
  };
}

/** As peças do processo, as retiradas junto, das mais recentes para as mais antigas. */
export async function listarOutrasPecas(processoId: string): Promise<OutraPeca[]> {
  const itens = await requisicaoProtegida<OutraPecaApi[]>(base(processoId));
  return itens.map(mapear);
}

/**
 * Anexa a peça. Os dados vão na parte `dados`, como JSON com o tipo declarado:
 * sem o `Content-Type` da parte, o servidor recusa a requisição inteira. A
 * mesma peça de novo o servidor devolve sem gravar outra (ADR-133 do back-end).
 */
export async function anexarOutraPeca(processoId: string, arquivo: File, dados: DadosDaOutraPeca): Promise<OutraPeca> {
  const corpo = new FormData();
  corpo.append("file", arquivo);
  corpo.append("dados", new Blob([JSON.stringify(corpoDos(dados))], { type: "application/json" }));
  return mapear(await requisicaoProtegida<OutraPecaApi>(base(processoId), { method: "POST", body: corpo }));
}

/** Corrige a espécie, o nome, a data ou o número; a versão lida evita gravar por cima de outra mudança. */
export async function corrigirOutraPeca(
  processoId: string,
  pecaId: string,
  versao: number,
  dados: DadosDaOutraPeca,
): Promise<OutraPeca> {
  return mapear(
    await requisicaoProtegida<OutraPecaApi>(`${base(processoId)}/${encodeURIComponent(pecaId)}`, {
      method: "PUT",
      body: JSON.stringify({ version: versao, ...corpoDos(dados) }),
    }),
  );
}

/** Retira a peça com motivo: o arquivo sai, o espaço do órgão volta, e o registro fica. */
export async function retirarOutraPeca(
  processoId: string,
  pecaId: string,
  versao: number,
  motivo: string,
): Promise<OutraPeca> {
  return mapear(
    await requisicaoProtegida<OutraPecaApi>(`${base(processoId)}/${encodeURIComponent(pecaId)}/retirement`, {
      method: "POST",
      body: JSON.stringify({ version: versao, reason: motivo.trim() }),
    }),
  );
}

/** Os bytes da peça, autenticados: o arquivo como foi recebido. */
export function baixarOutraPeca(processoId: string, pecaId: string) {
  return baixarProtegido(`${base(processoId)}/${encodeURIComponent(pecaId)}/file`);
}
