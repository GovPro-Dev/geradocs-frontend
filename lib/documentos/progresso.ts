import type { Processo, TipoDocumento } from "@/lib/types"

import { CATALOGO, documentosDaModalidade, ehObrigatorio, ordenar, regraDe } from "./catalogo"

/** Um segmento da barra do quadro: o documento, se a lei o exige e se já foi concluído. */
export interface SegmentoDoDocumento {
  rotulo: string
  obrigatorio: boolean
  feito: boolean
}

type ProcessoDaBarra = Pick<Processo, "modalidade" | "formaDaDispensa" | "documentos" | "obrigatorios" | "opcionais">

/**
 * Os documentos do processo que cabem na modalidade vigente (ADR-139 do
 * back-end), na ordem do fluxo: são os que o quadro pergunta se foram
 * concluídos. O que veio de outra modalidade fica no quadro, fora da barra.
 */
export function documentosDaBarra(processo: ProcessoDaBarra): TipoDocumento[] {
  const cabem = documentosDaModalidade(processo.modalidade, processo.formaDaDispensa)
  return ordenar(processo.documentos.filter((tipo) => cabem.includes(tipo)))
}

/**
 * A barra do quadro, um segmento por documento com o nome dele.
 *
 * Entram os documentos da barra e os obrigatórios da modalidade que o processo
 * ainda não tem: o servidor conta a regra da modalidade, e não a lista do
 * processo (ADR-047).
 *
 * A barra com nomes só sai quando bate com as contagens do servidor, que são
 * as da lista e do painel. Se divergir, ou se o servidor ainda não manda os
 * opcionais, a tela usa as contagens: duas telas dizendo números diferentes
 * do mesmo processo é pior que uma barra sem nomes.
 *
 * @param concluidos os tipos com status concluído no servidor; `undefined`
 *                   enquanto não se sabe
 * @returns os segmentos, ou `undefined` para a tela usar as contagens
 */
export function segmentosDoQuadro(
  processo: ProcessoDaBarra,
  concluidos: TipoDocumento[] | undefined,
): SegmentoDoDocumento[] | undefined {
  if (concluidos === undefined) return undefined
  const { obrigatorios } = regraDe(processo.modalidade, processo.formaDaDispensa)
  const tipos = ordenar([...new Set([...obrigatorios, ...documentosDaBarra(processo)])])
  const segmentos = tipos.map((tipo) => ({
    rotulo: CATALOGO[tipo].titulo,
    obrigatorio: ehObrigatorio(processo.modalidade, tipo, processo.formaDaDispensa),
    feito: concluidos.includes(tipo),
  }))
  const bate = (obrigatorio: boolean, contagem: { total: number; concluidos: number } | undefined) => {
    const grupo = segmentos.filter((s) => s.obrigatorio === obrigatorio)
    return contagem !== undefined
      && contagem.total === grupo.length
      && contagem.concluidos === grupo.filter((s) => s.feito).length
  }
  return bate(true, processo.obrigatorios) && bate(false, processo.opcionais) ? segmentos : undefined
}
