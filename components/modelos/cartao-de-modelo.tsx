"use client"

import { useState } from "react"

import { Button, InfoBanner, Tag } from "@/components/ui"
import type { MinutaDaAgu, ModeloDoOrgao } from "@/lib/api/modelos-client"

/**
 * Um modelo do órgão na lista (§88): de que minuta parte, a versão, a
 * justificativa e, para o coordenador, a versão seguinte e a desativação.
 */
export function CartaoDeModelo({
  modelo,
  base,
  coordenador,
  desativando,
  onNovaVersao,
  onDesativar,
}: {
  modelo: ModeloDoOrgao
  /** A minuta de base, para o nome; ausente se saiu do catálogo. */
  base?: MinutaDaAgu
  coordenador: boolean
  desativando: boolean
  onNovaVersao: () => void
  onDesativar: () => void
}) {
  const [confirmando, setConfirmando] = useState(false)

  return (
    <article className="flex flex-col gap-2 px-5 py-3.5">
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="m-0 text-base font-semibold text-text-1">{modelo.titulo}</h3>
            <Tag tone={modelo.ativo ? "success" : "neutral"}>{modelo.ativo ? "Ativo" : "Desativado"}</Tag>
          </div>
          {modelo.descricao && <p className="m-0 mt-0.5 text-sm text-text-2">{modelo.descricao}</p>}
          <p className="m-0 mt-1 text-xs text-text-muted">
            {modelo.tipo} · sobre {base ? base.titulo : modelo.codigoDaBase} ({modelo.versaoDaBase}) · versão{" "}
            {modelo.versao} · {modelo.publicadoEm} · {modelo.publicadoPor}
          </p>
        </div>
        {coordenador && modelo.ativo && !confirmando && (
          <span className="flex shrink-0 items-center gap-1">
            <Button size="sm" variant="secondary" onClick={onNovaVersao}>
              Nova Versão
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setConfirmando(true)}>
              Desativar
            </Button>
          </span>
        )}
      </div>
      <details className="text-sm text-text-3">
        <summary className="cursor-pointer font-semibold text-text-2">Justificativa (Art. 19, § 2º, Lei 14.133/21)</summary>
        <p className="m-0 mt-2 whitespace-pre-line">{modelo.justificativa}</p>
      </details>
      {modelo.baseMaisNova && (
        <InfoBanner tone="warning">
          A AGU publicou a versão {modelo.baseMaisNova.publicadoEm} desta minuta. Este modelo segue a de{" "}
          {modelo.versaoDaBase}.
        </InfoBanner>
      )}
      {confirmando && (
        <InfoBanner tone="warning">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>Desativar? Os documentos que já o usam continuam nele.</span>
            <span className="flex gap-2">
              <Button size="sm" onClick={() => !desativando && onDesativar()}>
                {desativando ? "Desativando..." : "Desativar"}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setConfirmando(false)}>
                Manter
              </Button>
            </span>
          </div>
        </InfoBanner>
      )}
    </article>
  )
}
