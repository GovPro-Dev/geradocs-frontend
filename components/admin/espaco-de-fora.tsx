"use client"

import { useState } from "react"

import { Button, Input, Tag, ValidationMsg } from "@/components/ui"
import { IconPencil } from "@/components/ui/icons"
import { useToast } from "@/components/shared/providers"
import { useDefinirEspacoExterno, useEspacoExterno } from "@/lib/api/hooks"
import { formatarMegabytes, problemaNoTetoExterno } from "@/lib/dominio"
import { formatarBytes } from "@/lib/format"
import { useAbrirComRascunho, useRascunhoLocal } from "@/lib/navegador/rascunho-local"

/**
 * O teto dos documentos feitos fora de uma entidade (ADR-106 do back-end).
 *
 * <p>Sem teto definido vale o padrão de 100 MB, e a tela diz isso em vez de
 * mostrar um traço. Zero desliga o envio; baixar o teto abaixo do que já está
 * guardado é permitido e só barra o próximo arquivo, sem apagar nada.
 */
export function EspacoDeFora({ entidadeId, nome }: { entidadeId: string; nome: string }) {
  const showToast = useToast()
  const espaco = useEspacoExterno(entidadeId)
  const definir = useDefinirEspacoExterno()
  // Texto, e não número: é o que a pessoa digita, conferido antes de enviar.
  const [valor, setValor] = useState<string | null>(null)
  // O teto digitado e não salvo volta com o campo aberto depois de atualizar (§150).
  const chave = `espaco-de-fora:${entidadeId}`
  const inicial = espaco.data ? String(Math.floor(espaco.data.teto / (1024 * 1024))) : ""
  const local = useRascunhoLocal(valor !== null && espaco.data ? chave : null, { valor: valor ?? "" }, { valor: inicial }, (v) =>
    setValor(v.valor),
  )
  useAbrirComRascunho(espaco.data ? chave : null, () => setValor(inicial))
  const fechar = () => {
    local.concluir()
    setValor(null)
  }

  if (espaco.isPending) return <span className="text-sm text-text-3">Carregando...</span>
  if (espaco.isError) return <span className="text-sm text-text-3">Indisponível</span>

  const atual = espaco.data
  const problema = valor === null || valor.trim() === "" ? null : problemaNoTetoExterno(valor)
  const valido = valor !== null && valor.trim() !== "" && problema === null

  const salvar = () => {
    if (valor === null || !valido) return
    definir.mutate(
      { entidadeId, megabytes: Number(valor.trim()) },
      {
        onSuccess: () => {
          showToast(`Teto dos documentos de fora de ${nome} atualizado.`)
          fechar()
        },
        onError: (e) => showToast(e instanceof Error ? e.message : "Não foi possível definir o teto."),
      },
    )
  }

  if (valor !== null) {
    return (
      <div className="flex items-start gap-2">
        <div
          className="w-36"
          onFocusCapture={(e) => {
            if (e.target instanceof HTMLInputElement) e.target.select()
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") salvar()
            if (e.key === "Escape") fechar()
          }}
        >
          <Input
            value={valor}
            onChange={(e) => setValor(e.target.value)}
            inputMode="numeric"
            ariaLabel={`Teto dos documentos de fora de ${nome}, em MB`}
          />
          {problema ? (
            <ValidationMsg type="error" msg={problema} />
          ) : (
            <p id={`motivo-espaco-${entidadeId}`} className="m-0 mt-1 text-xs text-text-3">
              {local.recuperado ? "Recuperado, ainda não salvo." : "Em MB, de 0 a 4.096. Zero desliga o envio."}
            </p>
          )}
        </div>
        <Button
          size="sm"
          disabled={definir.isPending || !valido}
          ariaDescribedBy={`motivo-espaco-${entidadeId}`}
          onClick={salvar}
        >
          {definir.isPending ? "Salvando..." : "Salvar"}
        </Button>
        <Button size="sm" variant="secondary" onClick={fechar}>
          Cancelar
        </Button>
      </div>
    )
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="font-mono text-sm text-text-1">{formatarMegabytes(atual.teto)}</span>
      <span className="text-xs text-text-3">ocupado {formatarBytes(atual.ocupado)}</span>
      {!atual.definido && <Tag tone="neutral">Padrão</Tag>}
      {atual.teto === 0 ? (
        <Tag tone="neutral">Desligado</Tag>
      ) : (
        atual.restante === 0 && <Tag tone="neutral">Cheio</Tag>
      )}
      <button
        type="button"
        aria-label={`Definir o teto dos documentos de fora de ${nome}`}
        title="Definir o teto dos documentos de fora"
        onClick={() => setValor(inicial)}
        className="flex size-7 cursor-pointer items-center justify-center rounded-sm border border-border bg-surface text-text-3 transition-colors hover:bg-ice hover:text-text-1"
      >
        <IconPencil size={13} />
      </button>
    </div>
  )
}
