"use client"

import { useContext, useEffect } from "react"

import { Button, InfoBanner } from "@/components/ui"
import { AbrirOBloco, type Recuperacao } from "@/lib/navegador/rascunho-local"

/**
 * O aviso de que o texto voltou da aba (decisão 150), com o botão para
 * descartá-lo. Sem rascunho recuperado, não mostra nada. Dentro de um bloco
 * recolhido, abre o bloco: o texto recuperado não pode ficar escondido.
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
  const abrirOBloco = useContext(AbrirOBloco)
  const voltou = recuperado !== null
  useEffect(() => {
    if (voltou) abrirOBloco?.()
  }, [voltou, abrirOBloco])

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
