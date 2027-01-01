"use client"

import { useEffect, useRef } from "react"

import { Button, InfoBanner } from "@/components/ui"
import { usePrecoDeReferencia } from "@/lib/api/hooks"

/** O texto recusado diz o dado contrariado e leva até ele (§213). */
export function TextoRecusado({ mensagem, onVerDados }: { mensagem: string; onVerDados: () => void }) {
  return (
    <InfoBanner tone="danger">
      <p className="m-0">{mensagem}</p>
      <div className="mt-2">
        <Button size="sm" variant="secondary" onClick={onVerDados}>
          Ver Dados do Processo
        </Button>
      </div>
    </InfoBanner>
  )
}

/**
 * A IA não escreveu a seção que trata de valor (decisão 212). Sem preço no processo, o que falta é a pesquisa, e a tela
 * leva até ela; com preço, ou sem conseguir lê-los, vale o motivo que o servidor deu.
 */
export function FalhaDaSecaoDeValor({
  processoId,
  mensagem,
  comCotacao,
  onIrParaPrecos,
  onIrParaProcesso,
  onVerDados,
}: {
  processoId: string
  mensagem: string
  /** O processo tem a Cotação, onde os preços são coletados. */
  comCotacao: boolean
  onIrParaPrecos: () => void
  onIrParaProcesso: () => void
  onVerDados: () => void
}) {
  const referencia = usePrecoDeReferencia(processoId)
  const lida = !referencia.isPending
  const aviso = useRef<HTMLDivElement>(null)
  // No celular o aviso nasce abaixo da dobra: a pessoa acabou de tocar em Gerar e precisa vê-lo.
  useEffect(() => {
    if (lida) aviso.current?.scrollIntoView({ block: "nearest" })
  }, [lida])
  if (!lida) return null
  const semPrecos = referencia.data?.itens.every((item) => item.coletados === 0) ?? false
  if (!semPrecos) {
    return (
      <div ref={aviso}>
        <TextoRecusado mensagem={mensagem} onVerDados={onVerDados} />
      </div>
    )
  }
  return (
    <div ref={aviso}>
      <InfoBanner tone="warning">
        <p className="m-0">A IA não escreveu esta seção porque o processo ainda não tem preços.</p>
        <div className="mt-2">
          {comCotacao ? (
            <Button size="sm" variant="secondary" onClick={onIrParaPrecos}>
              Ir para Preços Coletados
            </Button>
          ) : (
            <Button size="sm" variant="secondary" onClick={onIrParaProcesso}>
              Adicionar a Cotação no Processo
            </Button>
          )}
        </div>
      </InfoBanner>
    </div>
  )
}
