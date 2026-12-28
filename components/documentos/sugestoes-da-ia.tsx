"use client"

import { useId } from "react"

import { Button } from "@/components/ui"
import { IconCheck, IconSparkles } from "@/components/ui/icons"

/**
 * As sugestões da IA a conferir na seção aberta (ADR 188; ADR-174 do back-end).
 *
 * O campo de texto é simples e não colore um trecho: o painel, acima dele, lista cada sugestão. "Localizar"
 * seleciona o trecho no campo; "Conferi" o tira da lista. Editar o trecho também conta como conferido. Nada trava:
 * a etapa final só avisa do que ficou sem conferir.
 */
export function SugestoesDaIa({
  sugestoes,
  onLocalizar,
  onConferir,
  somenteLeitura = false,
}: {
  sugestoes: string[]
  onLocalizar: (sugestao: string) => void
  onConferir: (sugestao: string) => void
  somenteLeitura?: boolean
}) {
  const titulo = useId()
  if (sugestoes.length === 0) return null
  return (
    <section
      aria-labelledby={titulo}
      className="mb-3 flex flex-col gap-2 rounded-card border border-tint-warning-border bg-tint-warning-bg px-4 py-3"
    >
      <h3 id={titulo} className="m-0 flex items-center gap-1.5 text-sm font-semibold text-text-1">
        <IconSparkles size={13} />
        {sugestoes.length === 1 ? "1 Sugestão da IA para Conferir" : `${sugestoes.length} Sugestões da IA para Conferir`}
      </h3>
      <p className="m-0 text-xs text-text-3">
        A IA propôs estes trechos sem base no processo. Confira cada um: editar o trecho também conta como conferido.
      </p>
      <ul className="m-0 flex list-none flex-col divide-y divide-border rounded-md border border-border bg-surface p-0">
        {sugestoes.map((sugestao, indice) => (
          <li
            key={sugestao}
            className="flex flex-wrap items-center gap-2 px-3 py-2"
          >
            <span id={`${titulo}-${indice}`} className="min-w-0 flex-1 text-sm text-text-2 [overflow-wrap:anywhere]">
              {sugestao}
            </span>
            <span className="flex gap-2 max-xs:w-full">
              <Button
                size="sm"
                variant="secondary"
                className="max-xs:flex-1"
                ariaDescribedBy={`${titulo}-${indice}`}
                onClick={() => onLocalizar(sugestao)}
              >
                Localizar
              </Button>
              {!somenteLeitura && (
                <Button
                  size="sm"
                  variant="secondary"
                  icon={<IconCheck size={13} />}
                  className="max-xs:flex-1"
                  ariaDescribedBy={`${titulo}-${indice}`}
                  onClick={() => onConferir(sugestao)}
                >
                  Conferi
                </Button>
              )}
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}
