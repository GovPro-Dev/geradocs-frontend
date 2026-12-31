"use client"

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react"

import { Button, Textarea, ValidationMsg } from "@/components/ui"
import { IconArrowRight } from "@/components/ui/icons"
import { useToast } from "@/components/shared/providers"
import { RascunhoRecuperado } from "@/components/shared/rascunho-recuperado"
import { useReabrirProcesso } from "@/lib/api/hooks"
import { formatContagemBR } from "@/lib/format"
import { esquecerRascunho, useAbrirComRascunho, useRascunhoLocal } from "@/lib/navegador/rascunho-local"

const FOCAVEIS = 'button:not([disabled]), textarea:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'

/** O teto do motivo no servidor da API (ReopenProcurementProcessRequest do back-end). */
export const MOTIVO_DA_REABERTURA_MAX = 500

/**
 * A âncora do cartão "Reabrir Processo" na capa. O aviso do processo encerrado, na Cotação, leva a
 * ela: o cartão fica perto do fim da página, e o link para o topo deixava a pessoa procurando.
 */
export const ANCORA_DA_REABERTURA = "reabrir-processo"

/** Onde o motivo digitado e não enviado fica guardado na aba (§150). */
function chaveDaReabertura(processoId: string) {
  return `reabertura:${processoId}`
}

/**
 * O que impede reabrir com este motivo, ou `null` quando ele serve. Obrigatório e com o teto do
 * servidor da API, contado sem os espaços das pontas, que não são enviados.
 */
export function problemaNoMotivoDaReabertura(motivo: string): string | null {
  const texto = motivo.trim()
  if (texto === "") return `Informe o motivo da reabertura, com até ${MOTIVO_DA_REABERTURA_MAX} caracteres.`
  if (texto.length > MOTIVO_DA_REABERTURA_MAX) {
    return `O motivo da reabertura tem até ${MOTIVO_DA_REABERTURA_MAX} caracteres, e este tem ${formatContagemBR(texto.length)}.`
  }
  return null
}

/**
 * Reabrir o processo encerrado: o cartão da capa e o pedido do motivo.
 *
 * <p>A rota de reabrir existia sem tela: a Cotação (§166) e as manifestações mandavam reabrir, e
 * a capa só dizia "Processo encerrado.". O motivo é obrigatório porque é ele que a trilha guarda.
 *
 * <p>Quem decide se o cartão aparece é a capa: o processo encerrado pela decisão da autoridade
 * que arquiva, revoga ou anula não reabre (ADR-125 do back-end).
 */
export function ReaberturaDoProcesso({ processoId }: { processoId: string }) {
  const [pedindoOMotivo, setPedindoOMotivo] = useState(false)
  const reabrir = useReabrirProcesso()
  const showToast = useToast()
  const chave = chaveDaReabertura(processoId)
  // O motivo digitado e não enviado reabre a janela (§150).
  useAbrirComRascunho(chave, () => setPedindoOMotivo(true))

  const confirmar = async (motivo: string) => {
    try {
      await reabrir.mutateAsync({ processoId, motivo })
    } catch {
      // A frase do servidor fica na janela, com o motivo digitado.
      return
    }
    esquecerRascunho(chave)
    setPedindoOMotivo(false)
    showToast("Processo reaberto.")
  }

  const cancelar = () => {
    reabrir.reset()
    setPedindoOMotivo(false)
  }

  return (
    <>
      <div
        id={ANCORA_DA_REABERTURA}
        className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-card border border-border bg-surface p-5"
      >
        <div className="min-w-0 flex-1">
          <div className="font-display text-md font-bold text-text-1">Reabrir Processo</div>
          <p className="m-0 mt-1 text-sm text-text-3">
            O processo volta a ser editado, e a reabertura fica na trilha com o motivo.
          </p>
        </div>
        <Button icon={<IconArrowRight size={14} strokeWidth={2.5} />} onClick={() => setPedindoOMotivo(true)}>
          Reabrir Processo
        </Button>
      </div>

      {pedindoOMotivo && (
        <MotivoDaReabertura
          chave={chave}
          pendente={reabrir.isPending}
          erro={reabrir.isError ? reabrir.error.message : null}
          onConfirmar={(motivo) => void confirmar(motivo)}
          onCancelar={cancelar}
        />
      )}
    </>
  )
}

/**
 * O pedido do motivo, no desenho do encerramento com pendências: modal de verdade, com o foco no
 * campo, o Tab preso na janela, Esc para cancelar e o foco de volta ao botão que a abriu.
 */
function MotivoDaReabertura({
  chave,
  pendente,
  erro,
  onConfirmar,
  onCancelar,
}: {
  chave: string
  /** A reabertura está a caminho do servidor. */
  pendente: boolean
  /** A frase do servidor quando ele recusa: fica na janela, com o motivo digitado. */
  erro: string | null
  /** Recebe o motivo já aparado; só é chamada com motivo que serve. */
  onConfirmar: (motivo: string) => void
  onCancelar: () => void
}) {
  const [motivo, setMotivo] = useState("")
  const janela = useRef<HTMLDivElement>(null)
  const campo = useRef<HTMLTextAreaElement>(null)
  const tituloId = useId()
  const descricaoId = useId()
  const campoId = useId()
  const oQueFaltaId = useId()
  const problema = problemaNoMotivoDaReabertura(motivo)
  const tamanho = motivo.trim().length
  const local = useRascunhoLocal(chave, { motivo }, { motivo: "" }, (valores) => setMotivo(valores.motivo))

  useEffect(() => {
    const quemAbriu = document.activeElement instanceof HTMLElement ? document.activeElement : null
    campo.current?.focus()
    return () => quemAbriu?.focus()
  }, [])

  const cancelar = () => {
    if (pendente) return
    local.concluir()
    onCancelar()
  }

  const teclado = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") {
      e.stopPropagation()
      cancelar()
      return
    }
    if (e.key !== "Tab" || !janela.current) return
    const focaveis = Array.from(janela.current.querySelectorAll<HTMLElement>(FOCAVEIS))
    const primeiro = focaveis[0]
    const ultimo = focaveis[focaveis.length - 1]
    if (e.shiftKey && document.activeElement === primeiro) {
      e.preventDefault()
      ultimo?.focus()
    } else if (!e.shiftKey && document.activeElement === ultimo) {
      e.preventDefault()
      primeiro?.focus()
    }
  }

  return (
    <div className="fixed inset-0 z-70 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-navy/50" aria-hidden onClick={cancelar} />
      <div
        ref={janela}
        role="dialog"
        aria-modal="true"
        aria-labelledby={tituloId}
        aria-describedby={descricaoId}
        onKeyDown={teclado}
        className="relative flex max-h-full w-full max-w-lg flex-col gap-4 overflow-y-auto rounded-card border border-border bg-surface p-5"
      >
        <h2 id={tituloId} className="m-0 font-display text-md font-bold text-text-1">
          Reabrir Processo
        </h2>
        <p id={descricaoId} className="m-0 text-sm text-text-3">
          O processo volta a ser editado. O motivo fica na trilha, com autor e data.
        </p>

        {local.recuperado && <RascunhoRecuperado recuperado={local.recuperado} onDescartar={local.descartar} />}

        <div className="flex flex-col gap-1.5">
          <label htmlFor={campoId} className="text-sm font-semibold text-text-2">
            Motivo da Reabertura
          </label>
          <Textarea
            ref={campo}
            id={campoId}
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
            placeholder="Ex: corrigir a pesquisa de preços antes de retificar o Termo de Referência."
            rows={4}
          />
          <p
            id={oQueFaltaId}
            className={`m-0 text-xs ${tamanho > MOTIVO_DA_REABERTURA_MAX ? "text-danger" : "text-text-muted"}`}
          >
            {problema ?? `${formatContagemBR(tamanho)} de ${MOTIVO_DA_REABERTURA_MAX} caracteres.`}
          </p>
        </div>

        {/* Anunciada ao chegar: quem usa leitor de tela não vê a recusa aparecer acima dos botões. */}
        {erro !== null && (
          <div role="alert">
            <ValidationMsg type="error" msg={erro} />
          </div>
        )}

        <div className="flex flex-wrap justify-end gap-2.5">
          <Button variant="ghost" disabled={pendente} onClick={cancelar}>
            Cancelar
          </Button>
          <Button
            disabled={pendente || problema !== null}
            // Quem chega pelo teclado ouve "botão desabilitado"; isto diz o que falta.
            ariaDescribedBy={problema !== null ? oQueFaltaId : undefined}
            onClick={() => onConfirmar(motivo.trim())}
          >
            {pendente ? "Reabrindo..." : "Confirmar Reabertura"}
          </Button>
        </div>
      </div>
    </div>
  )
}
