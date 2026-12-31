"use client"

import type { Ref } from "react"

import { Textarea } from "@/components/ui"
import { ConferenciaNoTexto } from "@/components/documentos/conferencia-no-texto"
import { TabelasDaSecao } from "@/components/documentos/tabelas-da-secao"
import { TextoComTabelas } from "@/components/documentos/texto-com-tabelas"
import { useSomenteLeitura } from "@/components/shared/somente-leitura"

/**
 * O texto da seção: o campo com as tabelas embaixo, em todo painel do editor.
 *
 * <p>Com o processo encerrado o texto é só lido (§183), com as tabelas desenhadas como na prévia.
 */
export function CampoDaSecao({
  texto,
  onChange,
  rows,
  ariaLabel,
  placeholder,
  ref,
}: {
  texto: string
  onChange: (texto: string) => void
  rows: number
  /** Dispensado quando o campo está num `FormField`, que o nomeia. */
  ariaLabel?: string
  placeholder?: string
  /** O campo, para levar o cursor a ele. */
  ref?: Ref<HTMLTextAreaElement>
}) {
  if (useSomenteLeitura()) {
    return (
      <div role="region" aria-label={ariaLabel ?? "Texto da seção"} className="text-base text-text-2">
        {texto.trim() === "" ? (
          <p className="m-0 text-sm text-text-muted">Seção sem texto.</p>
        ) : (
          <TextoComTabelas texto={texto} />
        )}
      </div>
    )
  }
  return (
    <div className="flex flex-col gap-3">
      <ConferenciaNoTexto texto={texto}>
        <Textarea
          ref={ref}
          value={texto}
          onChange={(e) => onChange(e.target.value)}
          rows={rows}
          className="block"
          ariaLabel={ariaLabel}
          placeholder={placeholder}
        />
      </ConferenciaNoTexto>
      <TabelasDaSecao texto={texto} onChange={onChange} />
    </div>
  )
}
