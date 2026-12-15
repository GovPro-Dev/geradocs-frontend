import "client-only"

import { ApiError, baixarProtegido, requisicaoProtegida } from "@/lib/api/auth-client"

/**
 * As normas gerais que a plataforma mantém (ADR-098 do back-end).
 *
 * <p>A Lei 14.133/21 compilada e o decreto que atualiza os valores dela. Vêm
 * com a plataforma, iguais para todo órgão, e ninguém do órgão as altera: só
 * consulta e baixa o texto, um dispositivo por linha.
 */
export interface NormaGeral {
  codigo: string
  especie: string
  numero: string
  publicadaEm: string
  ementa: string
  citacao: string
  fonte: string
  /** O dia em que o texto foi lido no Planalto. */
  compiladaEm: string
  /** Nulo na primeira redação, que vale desde a publicação. */
  vigenteDesde: string | null
  versao: number
  caracteres: number
}

interface NormaGeralApi {
  code: string
  kindLabel: string
  number: string
  publishedOn: string
  title: string
  citation: string
  sourceUrl: string
  compiledOn: string
  validFrom?: string | null
  version: number
  characters: number
}

const ROTA = "/general-regulations"

function mapear(api: NormaGeralApi): NormaGeral {
  return {
    codigo: api.code,
    especie: api.kindLabel,
    numero: api.number,
    publicadaEm: api.publishedOn,
    ementa: api.title,
    citacao: api.citation,
    fonte: api.sourceUrl,
    compiladaEm: api.compiledOn,
    vigenteDesde: api.validFrom ?? null,
    versao: api.version,
    caracteres: api.characters,
  }
}

export async function listarNormasGerais(): Promise<NormaGeral[]> {
  return (await requisicaoProtegida<NormaGeralApi[]>(ROTA)).map(mapear)
}

export async function baixarTextoDaNormaGeral(
  codigo: string,
): Promise<{ conteudo: Blob; nomeSugerido: string | null }> {
  return baixarProtegido(`${ROTA}/${encodeURIComponent(codigo)}/text`)
}

/**
 * O back-end ainda sem a base geral responde 404 na rota. O front pode chegar
 * ao ar antes do back (o deploy da API é à parte), e aí a seção some, em vez
 * de mostrar erro na tela de Normas.
 */
export function semBaseGeral(erro: unknown): boolean {
  return erro instanceof ApiError && erro.status === 404
}
