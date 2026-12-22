"use client"

import Link from "next/link"

import { TituloDaPagina } from "@/components/layout/titulo-da-pagina"
import { ErrorState, LoadingState } from "@/components/shared/estados"
import { Lista } from "@/components/shared/lista"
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
  const itens = prontidao.data ? itensDoPainel(prontidao.data) : []
  return (
    <>
      <TituloDaPagina
        titulo="Prontidão do Órgão"
        descricao="O que a plataforma já tem do órgão. Nada aqui impede abrir processo."
      >
        {/* Relê o painel depois que o coordenador resolve um item em outra aba. */}
        {prontidao.data && (
          <Button variant="secondary" onClick={() => void prontidao.refetch()} disabled={prontidao.isFetching}>
            {prontidao.isFetching ? "Conferindo..." : "Conferir de Novo"}
          </Button>
        )}
      </TituloDaPagina>
      {prontidao.isPending ? (
        <LoadingState label="Conferindo a prontidão do órgão..." />
      ) : prontidao.isError ? (
        <div className="rounded-card border border-border bg-surface">
          <ErrorState message={prontidao.error?.message} onRetry={() => void prontidao.refetch()} />
        </div>
      ) : (
        <>
          <p className="m-0 mb-2 text-sm text-text-3">{resumoDoPainel(itens)}</p>
          {/* Um segmento por item: os opcionais em cinza, que aparecem mas não contam. */}
          <div className="mb-4">
            <ProgressoSegmentado
              segmentos={segmentosDoPainel(itens)}
              rotulo="Itens da implantação prontos"
              largura="w-full"
            />
          </div>
          <Lista rotulo="Itens da implantação">
            {itens.map((item) => (
              <Item key={item.chave} item={item} coordenador={perfil === "coordenador"} />
            ))}
          </Lista>
        </>
      )}
    </>
  )
}

function Item({ item, coordenador }: { item: ItemDoPainel; coordenador: boolean }) {
  const pendente = item.situacao === "atencao" || item.situacao === "falta"
  return (
    <li className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2" aria-label={item.titulo}>
      <div className="min-w-0 flex-1 basis-64">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="m-0 text-base font-semibold text-text-1">{item.titulo}</h2>
          <Tag tone={TOM[item.situacao]}>{ROTULO_DA_SITUACAO[item.situacao]}</Tag>
        </div>
        <p className="m-0 mt-0.5 text-sm text-text-2">{item.frase}</p>
        {item.detalhes.length > 0 && (
          <ul className="m-0 mt-1 list-disc pl-5 text-sm text-text-2">
            {item.detalhes.map((detalhe) => (
              <li key={detalhe}>{detalhe}</li>
            ))}
          </ul>
        )}
        {item.consequencia && <p className="m-0 mt-1 text-sm text-text-3">{item.consequencia}</p>}
        {item.atalho && !coordenador && pendente && (
          <p className="m-0 mt-1 text-sm text-text-3">O coordenador do órgão resolve em {item.atalho.tela}.</p>
        )}
      </div>
      {item.atalho && coordenador && (
        <Link
          href={item.atalho.href}
          className="inline-flex h-8 shrink-0 items-center rounded-md border border-border bg-surface px-3 text-sm font-semibold text-royal no-underline transition-colors hover:bg-ice"
        >
          Abrir {item.atalho.tela}
        </Link>
      )}
    </li>
  )
}
