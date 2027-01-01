/**
 * Os endereços que ligam o processo e a tela de Documentos (ADR-049 do
 * back-end): um documento gerado tem página própria, e os documentos de um
 * processo têm endereço próprio dentro de Documentos.
 */

import { CATALOGO, ordenar } from "@/lib/documentos/catalogo"
import type { Apontamento, DocumentoGerado, TipoDocumento } from "@/lib/types"

/**
 * A página do documento gerado.
 *
 * @param gerado acabou de ser gerado: a página o anuncia
 */
export function rotaDoDocumentoGerado(processoId: string, tipo: TipoDocumento, gerado = false): string {
  const consulta = new URLSearchParams({ processo: processoId, tipo: CATALOGO[tipo].slug })
  if (gerado) consulta.set("gerado", "1")
  return `/documentos/documento?${consulta.toString()}`
}

/** Os documentos de um processo, na tela de Documentos; com a juntada, já com o painel aberto. */
export function rotaDosDocumentosDoProcesso(processoId: string, juntada = false): string {
  const consulta = new URLSearchParams({ processo: processoId })
  if (juntada) consulta.set("juntada", "1")
  return `/documentos?${consulta.toString()}`
}

/** O editor do documento do processo. */
export function rotaDoEditor(processoId: string, tipo: TipoDocumento): string {
  return `/processos/documento?${new URLSearchParams({ id: processoId, tipo: CATALOGO[tipo].slug }).toString()}`
}

/** O editor do documento aberto na seção; sem ela, na primeira. */
export function rotaDaSecao(processoId: string, tipo: TipoDocumento, secao?: string): string {
  return secao ? `${rotaDoEditor(processoId, tipo)}&${new URLSearchParams({ secao }).toString()}` : rotaDoEditor(processoId, tipo)
}

/**
 * O editor aberto para retificar o apontamento (ADR-114 do back-end): na seção dele, ou na primeira quando ele só
 * aponta o documento. Apontamento do Processo não tem onde retificar.
 */
export function rotaDaRetificacao(processoId: string, apontamento: Apontamento): string | null {
  if (!apontamento.documentoAlvo) return null
  return `/processos/documento?${new URLSearchParams({
    id: processoId,
    tipo: CATALOGO[apontamento.documentoAlvo].slug,
    secao: apontamento.secaoAlvo?.codigo ?? "1",
    apontamento: apontamento.id,
  }).toString()}`
}

/** O detalhe do processo. */
export function rotaDoProcesso(processoId: string): string {
  return `/processos/detalhe?${new URLSearchParams({ id: processoId }).toString()}`
}

/** A âncora de cada bloco recolhido da capa: o link chega com ele aberto (decisão 215). */
export const ANCORA_DOS_DADOS = "dados-da-contratacao"
export const ANCORA_DA_DEMANDA = "demanda"

/** A capa do processo já no bloco que a pessoa foi procurar. */
export function rotaDoBlocoDoProcesso(processoId: string, ancora: string): string {
  return `${rotaDoProcesso(processoId)}#${ancora}`
}

/** O assistente do processo novo a partir do antigo (ADR-126 do back-end). */
export function rotaDoProcessoNovo(processoAntigoId: string): string {
  return `/processos/processo-novo?${new URLSearchParams({ id: processoAntigoId }).toString()}`
}

/** As manifestações do processo; com `manifestacaoId`, já aberta nela. */
export function rotaDasManifestacoes(processoId: string, manifestacaoId?: string): string {
  const consulta = new URLSearchParams({ id: processoId })
  if (manifestacaoId) consulta.set("m", manifestacaoId)
  return `/processos/manifestacoes?${consulta.toString()}`
}

/** A âncora da lista de manifestações na página delas, abaixo do quadro e dos caminhos. */
export const ANCORA_DOS_APONTAMENTOS = "apontamentos"

/** Direto aos apontamentos: a página abre a manifestação que tem o que responder e rola até ela (§163). */
export function rotaDosApontamentos(processoId: string, manifestacaoId?: string): string {
  return `${rotaDasManifestacoes(processoId, manifestacaoId)}#${ANCORA_DOS_APONTAMENTOS}`
}

/**
 * A conferência da divisão do documento feito fora (ADR-129 do back-end).
 *
 * @param fila os documentos a conferir depois deste, quando a conferência vem
 *             do assistente de incorporação; com ela, o fim leva ao processo
 */
export function rotaDaConferenciaDaDivisao(processoId: string, tipo: TipoDocumento, fila?: TipoDocumento[]): string {
  const consulta = new URLSearchParams({ id: processoId, tipo: CATALOGO[tipo].slug })
  if (fila) consulta.set("fila", fila.map((t) => CATALOGO[t].slug).join(","))
  return `/processos/conferir-divisao?${consulta.toString()}`
}

/** Para onde a conferência segue, confirmada ou deixada para depois. */
export function depoisDaConferencia(
  processoId: string,
  tipo: TipoDocumento,
  fila: TipoDocumento[] | undefined,
  confirmada: boolean,
): string {
  if (fila === undefined) return confirmada ? rotaDoEditor(processoId, tipo) : rotaDoProcesso(processoId)
  const [proximo, ...resto] = fila
  return proximo ? rotaDaConferenciaDaDivisao(processoId, proximo, resto) : rotaDoProcesso(processoId)
}

/** Os documentos gerados de um processo, agrupados. */
export interface DocumentosDoProcesso {
  processoId: string
  numero: string
  objeto: string
  /** Na ordem do fluxo. */
  documentos: DocumentoGerado[]
  /** A geração mais recente entre eles — é por ela que os processos se ordenam. */
  ultimaGeracao: string
}

/** Agrupa o acervo por processo; o processo com geração mais recente vem primeiro. */
export function agruparPorProcesso(documentos: DocumentoGerado[]): DocumentosDoProcesso[] {
  const grupos = new Map<string, DocumentosDoProcesso>()
  for (const documento of documentos) {
    const grupo = grupos.get(documento.processoId) ?? {
      processoId: documento.processoId,
      numero: documento.processoNumero ?? documento.processoId,
      objeto: documento.processoObjeto ?? "",
      documentos: [],
      ultimaGeracao: documento.geradoEm,
    }
    grupo.documentos.push(documento)
    if (documento.geradoEm > grupo.ultimaGeracao) grupo.ultimaGeracao = documento.geradoEm
    grupos.set(documento.processoId, grupo)
  }
  return [...grupos.values()]
    .map((grupo) => ({
      ...grupo,
      documentos: [...grupo.documentos].sort((a, b) => CATALOGO[a.tipo].ordem - CATALOGO[b.tipo].ordem),
    }))
    .sort((a, b) => b.ultimaGeracao.localeCompare(a.ultimaGeracao))
}

/**
 * Os processos do acervo em páginas de até `porPagina` documentos (decisão 220). O processo nunca se divide: o que tem
 * mais documentos do que cabe ocupa uma página só dele.
 */
export function emPaginasPorDocumento(grupos: DocumentosDoProcesso[], porPagina: number): DocumentosDoProcesso[][] {
  const paginas: DocumentosDoProcesso[][] = []
  let cabem = 0
  for (const grupo of grupos) {
    const quantos = grupo.documentos.length
    const atual = paginas.at(-1)
    if (atual && quantos <= cabem) {
      atual.push(grupo)
      cabem -= quantos
    } else {
      paginas.push([grupo])
      cabem = porPagina - quantos
    }
  }
  return paginas
}

/** Os tipos que existem no acervo, na ordem do fluxo, com quantos documentos de cada. */
export function tiposNoAcervo(documentos: DocumentoGerado[]): { tipo: TipoDocumento; quantidade: number }[] {
  const tipos = ordenar([...new Set(documentos.map((documento) => documento.tipo))])
  return tipos.map((tipo) => ({ tipo, quantidade: documentos.filter((documento) => documento.tipo === tipo).length }))
}

/** O documento retificado fora da plataforma, depois da v1 (ADR-117 do back-end). */
export function rotaDoRetificadoFora(processoId: string, tipo: TipoDocumento): string {
  return `/processos/retificado-fora?${new URLSearchParams({ id: processoId, tipo: CATALOGO[tipo].slug }).toString()}`
}
