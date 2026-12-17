"use client"

import { Button, InfoBanner } from "@/components/ui"
import type { Recuperacao } from "@/lib/navegador/rascunho-local"

/**
 * O aviso de que o texto voltou da aba (decisão 150), com o botão para
 * descartá-lo. Sem rascunho recuperado, não mostra nada.
 */
export function RascunhoRecuperado({
  recuperado,
  onDescartar,
  className = "",
}: {
  recuperado: Recuperacao | null
  onDescartar: () => void
  className?: string
}) {
  if (recuperado === null) return null
  return (
    <InfoBanner tone={recuperado === "mesma-base" ? "info" : "warning"} className={className}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span>
          Recuperamos o que você digitou aqui e não salvou.
          {recuperado === "outra-base" && " O texto salvo mudou depois disso: confira antes de salvar."}
        </span>
        <Button variant="ghost" size="sm" onClick={onDescartar}>
          Descartar o recuperado
        </Button>
      </div>
    </InfoBanner>
  )
}
