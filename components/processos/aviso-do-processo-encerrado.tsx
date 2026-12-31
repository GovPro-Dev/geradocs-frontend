"use client"

import Link from "next/link"

import { InfoBanner } from "@/components/ui"
import { ANCORA_DA_REABERTURA } from "@/components/processos/reabertura-do-processo"
import { rotaDoProcesso } from "@/lib/documentos/rotas"
import { avisoDoEncerrado, encerraOProcesso } from "@/lib/dominio"
import type { Processo } from "@/lib/types"

/**
 * O aviso do processo encerrado, no editor e nas telas de documento do processo.
 *
 * <p>Encerrado por decisão da autoridade (arquivado, revogado ou anulado), o processo não reabre, e
 * mandar reabrir seria falso: o aviso diz o que resta, como na tela das manifestações. Fora disso ele
 * reabre, e o link leva ao cartão "Reabrir Processo" da página do processo: ele fica perto do fim, e a
 * âncora faz a capa rolar até ele.
 *
 * @param oQue o que a reabertura permite fazer, dito depois de "Reabra-o para"
 */
export function AvisoDoProcessoEncerrado({
  processo,
  oQue,
  className,
}: {
  processo: Processo
  oQue: string
  className?: string
}) {
  const decisao = processo.decisaoDaAutoridade
  const reabre = !(decisao && encerraOProcesso(decisao.desfecho))
  return (
    <InfoBanner tone="info" className={className}>
      {avisoDoEncerrado(decisao, oQue, processo.processoNovo?.numero)}
      {reabre && (
        <>
          {" "}
          <Link
            className="font-semibold underline"
            // A âncora vai depois da consulta (?id=): é o cartão "Reabrir Processo" da capa.
            href={`${rotaDoProcesso(processo.id)}#${ANCORA_DA_REABERTURA}`}
          >
            Abrir o Processo
          </Link>
        </>
      )}
    </InfoBanner>
  )
}
