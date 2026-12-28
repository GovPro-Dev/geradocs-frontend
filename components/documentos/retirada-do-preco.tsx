"use client"

import { useEffect, useRef, useState } from "react"

import { MotivoOpcional } from "@/components/shared/motivo-opcional"
import { useToast } from "@/components/shared/providers"
import { Button } from "@/components/ui"
import { useRemoverColeta } from "@/lib/api/hooks"

/** Os motivos mais comuns de retirar um preço, de um toque. */
const MOTIVOS = ["Registrado por engano.", "Preço repetido.", "É de outro item.", "É de outra unidade."] as const

/**
 * A confirmação de retirar um preço da pesquisa, com o motivo (§189). O motivo é opcional e vai à trilha: sem ele, o
 * preço sai do mesmo jeito.
 */
export function RetiradaDoPreco({
  processoId,
  coletaId,
  onFechar,
}: {
  processoId: string
  coletaId: string
  onFechar: () => void
}) {
  const [motivo, setMotivo] = useState("")
  const remover = useRemoverColeta(processoId)
  const showToast = useToast()
  // Abrir tira o botão clicado da tela: o foco vem ao quadro, e não ao campo, que abriria o teclado do celular.
  const quadro = useRef<HTMLDivElement>(null)
  useEffect(() => quadro.current?.focus(), [])
  return (
    <div
      ref={quadro}
      tabIndex={-1}
      role="group"
      aria-label="Retirar o Preço da Pesquisa"
      className="flex flex-col gap-2 rounded-lg border border-border bg-ice p-3"
    >
      <p className="m-0 text-sm text-text-1">Retirar da pesquisa?</p>
      <MotivoOpcional prontos={MOTIVOS} valor={motivo} onChange={setMotivo} />
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant="danger-soft"
          disabled={remover.isPending}
          onClick={() =>
            remover.mutate(
              { coletaId, motivo },
              {
                onSuccess: () => showToast("Preço retirado da pesquisa."),
                onError: (erro) =>
                  showToast(erro instanceof Error ? erro.message : "Não foi possível retirar o preço."),
              },
            )
          }
        >
          {remover.isPending ? "Retirando..." : "Confirmar"}
        </Button>
        <Button size="sm" variant="secondary" onClick={onFechar}>
          Cancelar
        </Button>
      </div>
    </div>
  )
}
