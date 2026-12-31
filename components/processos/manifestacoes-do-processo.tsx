"use client"

import Link from "next/link"

import { Tag } from "@/components/ui"
import { IconArrowRight } from "@/components/ui/icons"
import { useManifestacoes } from "@/lib/api/hooks"
import { apontamentosAbertosPorExtenso, condicionantesPorExtenso, somaDosApontamentos } from "@/lib/dominio"
import { rotaDasManifestacoes } from "@/lib/documentos/rotas"

/**
 * O cartão Manifestações no detalhe do processo, com os apontamentos abertos
 * (ADR-111 do back-end). Leva à página delas, onde tudo é feito.
 */
export function ManifestacoesDoProcesso({ processoId }: { processoId: string }) {
  const manifestacoes = useManifestacoes(processoId)
  const ativas = (manifestacoes.data ?? []).filter((m) => !m.excluida)
  const { total: abertos, condicionantes } = somaDosApontamentos(ativas)

  return (
    <div className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-card border border-border bg-surface p-5">
      <div className="min-w-0 flex-[1_1_220px]">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="m-0 font-display text-md font-bold text-text-1">Manifestações</h2>
          {abertos > 0 && <Tag tone="warning">{apontamentosAbertosPorExtenso(abertos)}</Tag>}
          {condicionantes > 0 && <Tag tone="violet">{condicionantesPorExtenso(condicionantes)}</Tag>}
        </div>
        <p className="m-0 mt-1 text-sm text-text-3">
          {manifestacoes.isPending
            ? "Carregando..."
            : manifestacoes.isError
              ? "Não foi possível carregar as manifestações."
              : ativas.length === 0
                ? "Pareceres e despachos que o processo recebeu, com o que cada um pede."
                : `${ativas.length === 1 ? "1 manifestação" : `${ativas.length} manifestações`}${
                    abertos === 0 ? ", sem apontamento a responder." : "."
                  }`}
        </p>
      </div>
      <Link
        href={rotaDasManifestacoes(processoId)}
        className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-3 py-1.75 text-sm font-semibold text-royal no-underline hover:bg-ice"
      >
        Abrir Manifestações
        <IconArrowRight size={13} strokeWidth={2.5} />
      </Link>
    </div>
  )
}
