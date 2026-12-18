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
  /** As normas que alteraram a lei nesta versão, separadas por "; ". Nula na primeira e na de só anotações. */
  alteradaPor: string | null
  /** Os dispositivos cujo texto legal mudou nesta versão ("art. 75, II"). */
  dispositivosAlterados: string[]
  /** Nesta versão, só as anotações do Planalto mudaram. */
  soAnotacoes: boolean
  /** A versão já publicada que entra em vigor depois; nula se não houver. */
  proxima: ProximaVersao | null
}

/** A versão publicada que ainda vai entrar em vigor (ADR-099 do back-end). */
export interface ProximaVersao {
  versao: number
  vigenteDesde: string
  alteradaPor: string | null
  dispositivosAlterados: string[]
}

interface ProximaVersaoApi {
  version: number
  validFrom: string
  amendedBy?: string | null
  changedProvisions?: string[]
}

/** Os campos da ADR-099 são opcionais aqui: o front pode chegar ao ar antes do back. */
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
  amendedBy?: string | null
  changedProvisions?: string[]
  annotationsOnly?: boolean
  upcoming?: ProximaVersaoApi | null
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
    alteradaPor: api.amendedBy ?? null,
    dispositivosAlterados: api.changedProvisions ?? [],
    soAnotacoes: api.annotationsOnly ?? false,
    proxima: api.upcoming
      ? {
          versao: api.upcoming.version,
          vigenteDesde: api.upcoming.validFrom,
          alteradaPor: api.upcoming.amendedBy ?? null,
          dispositivosAlterados: api.upcoming.changedProvisions ?? [],
        }
      : null,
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
