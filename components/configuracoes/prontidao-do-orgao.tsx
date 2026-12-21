"use client"

import Link from "next/link"

import { ErrorState, LoadingState } from "@/components/shared/estados"
import { Button, ProgressoSegmentado, Tag } from "@/components/ui"
import { usePerfil, useProntidao } from "@/lib/api/hooks"
import type { SituacaoDeProntidao } from "@/lib/api/implantation-client"
import {
  itensDoPainel,
  resumoDoPainel,
  ROTULO_DA_SITUACAO,
  segmentosDoPainel,
  type ItemDoPainel,
} from "@/lib/implantacao/prontidao"

const TOM: Record<SituacaoDeProntidao, "success" | "warning" | "danger" | "neutral"> = {
  pronto: "success",
  atencao: "warning",
  falta: "danger",
  opcional: "neutral",
}

/**
 * O painel de prontidão do órgão (ADR-101 do back-end): item a item, o que a
 * plataforma já tem do órgão e o que falta, com a tela onde se resolve.
 *
 * <p>Orienta, não trava. O coordenador recebe o atalho; o servidor, que não
 * abre as telas de cadastro, vê quem resolve e onde.
 */
export function ProntidaoDoOrgao() {
  const prontidao = useProntidao()
  const perfil = usePerfil()
  if (prontidao.isPending) return <LoadingState label="Conferindo a prontidão do órgão..." />
  if (prontidao.isError) {
    return <ErrorState message={prontidao.error?.message} onRetry={() => void prontidao.refetch()} />
  }
  const itens = itensDoPainel(prontidao.data)
  return (
    <section className="rounded-card border border-border bg-surface p-5" aria-labelledby="titulo-prontidao">
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
        <h3 id="titulo-prontidao" className="m-0 font-display text-md font-bold text-text-1">
          Itens da Implantação
        </h3>
        {/* Relê o painel depois que o coordenador resolve um item em outra aba. */}
        <Button variant="secondary" size="sm" onClick={() => void prontidao.refetch()} disabled={prontidao.isFetching}>
          {prontidao.isFetching ? "Conferindo..." : "Conferir de Novo"}
        </Button>
      </div>
      <p className="m-0 mb-2.5 text-sm text-text-3">
        O que a plataforma já tem do órgão. Nada aqui impede abrir processo. {resumoDoPainel(itens)}
      </p>
      {/* Um segmento por item: os opcionais em cinza, que aparecem mas não contam. */}
      <div className="mb-4">
        <ProgressoSegmentado segmentos={segmentosDoPainel(itens)} rotulo="Itens da implantação prontos" largura="w-full" />
      </div>
      <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
        {itens.map((item) => (
          <Item key={item.chave} item={item} coordenador={perfil === "coordenador"} />
        ))}
      </ul>
    </section>
  )
}

function Item({ item, coordenador }: { item: ItemDoPainel; coordenador: boolean }) {
  const pendente = item.situacao === "atencao" || item.situacao === "falta"
  return (
    <li className="rounded-lg border border-border px-3.5 py-3" aria-label={item.titulo}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="min-w-0 flex-1 basis-64 text-sm font-bold text-text-1">{item.titulo}</span>
        <Tag tone={TOM[item.situacao]}>{ROTULO_DA_SITUACAO[item.situacao]}</Tag>
      </div>
      <p className="m-0 mt-1 text-sm text-text-2">{item.frase}</p>
      {item.detalhes.length > 0 && (
        <ul className="m-0 mt-1 list-disc pl-5 text-sm text-text-2">
          {item.detalhes.map((detalhe) => (
            <li key={detalhe}>{detalhe}</li>
          ))}
        </ul>
      )}
      {item.consequencia && <p className="m-0 mt-1 text-sm text-text-3">{item.consequencia}</p>}
      {item.atalho &&
        (coordenador ? (
          <Link href={item.atalho.href} className="mt-1.5 inline-block text-sm font-semibold text-royal hover:underline">
            Abrir {item.atalho.tela}
          </Link>
        ) : (
          pendente && (
            <p className="m-0 mt-1.5 text-sm text-text-3">
              O coordenador do órgão resolve em {item.atalho.tela}.
            </p>
          )
        ))}
    </li>
  )
}
