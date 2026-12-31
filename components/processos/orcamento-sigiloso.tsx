"use client"

import { useId, useState } from "react"

import { Button, FormField, Textarea } from "@/components/ui"
import { useToast } from "@/components/shared/providers"
import { RascunhoRecuperado } from "@/components/shared/rascunho-recuperado"
import { useDecidirOrcamentoSigiloso, useOrcamentoSigiloso } from "@/lib/api/hooks"
import { LIMITE_DA_JUSTIFICATIVA_DO_SIGILO } from "@/lib/dominio/orcamento-sigiloso"
import { formatContagemBR, formatDataHora } from "@/lib/format"
import { useAbrirComRascunho, useRascunhoLocal } from "@/lib/navegador/rascunho-local"

/**
 * O orçamento sigiloso do processo (Art. 24, Lei 14.133/21; §175).
 *
 * <p>É uma decisão do processo, e não de cada documento: com ela, o TR, o edital e o aviso saem sem o valor e
 * citam o artigo. Quem decide é quem conduz o processo, com a justificativa dele; ninguém precisa aprovar.
 */
export function OrcamentoSigilosoDoProcesso({
  processoId,
  somenteLeitura,
}: {
  processoId: string
  somenteLeitura: boolean
}) {
  const showToast = useToast()
  const sigilo = useOrcamentoSigiloso(processoId)
  const decidir = useDecidirOrcamentoSigiloso(processoId)
  const [aberto, setAberto] = useState(false)
  const [texto, setTexto] = useState("")
  const campoId = useId()
  const motivoId = useId()
  const gravada = sigilo.data?.justificativa ?? ""
  const chave = `orcamento-sigiloso:${processoId}`
  const local = useRascunhoLocal(aberto ? chave : null, { texto }, { texto: gravada }, (v) => setTexto(v.texto))
  useAbrirComRascunho(sigilo.data && !somenteLeitura ? chave : null, () => setAberto(true))

  if (sigilo.isPending) return null
  if (sigilo.isError) {
    return (
      <p className="m-0 mt-4 text-sm text-danger">Não foi possível ler se o orçamento do processo é sigiloso.</p>
    )
  }

  const { sigiloso, autor, decididoEm } = sigilo.data
  const vazio = texto.trim() === ""
  const longo = texto.trim().length > LIMITE_DA_JUSTIFICATIVA_DO_SIGILO
  const abrir = () => {
    setTexto(gravada)
    setAberto(true)
  }
  const fechar = () => {
    local.concluir()
    setAberto(false)
  }
  const gravar = (justificativa: string | null, aviso: string) =>
    decidir.mutate(justificativa, {
      onSuccess: () => {
        fechar()
        showToast(aviso)
      },
      onError: (erro) => showToast(erro instanceof Error ? erro.message : "Não foi possível gravar o sigilo."),
    })

  return (
    <section
      aria-label="Orçamento Sigiloso"
      className="mt-3 flex flex-col gap-2.5 rounded-xl border border-border bg-ice px-4 py-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="m-0 min-w-0 flex-[1_1_260px] text-sm text-text-2">
          {sigiloso ? (
            <>
              <strong>Orçamento sigiloso</strong> (Art. 24, Lei 14.133/21): o TR, o edital e o aviso saem sem o valor.
            </>
          ) : (
            <>
              <strong>Orçamento público.</strong> O sigilo é opcional e pede justificativa (Art. 24, Lei 14.133/21).
            </>
          )}
        </p>
        {!somenteLeitura && !aberto && (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" onClick={abrir}>
              {sigiloso ? "Corrigir Justificativa" : "Tornar Sigiloso"}
            </Button>
            {sigiloso && (
              <Button
                size="sm"
                variant="ghost"
                disabled={decidir.isPending}
                onClick={() => gravar(null, "O orçamento do processo é público.")}
              >
                {decidir.isPending ? "Gravando..." : "Tornar Público"}
              </Button>
            )}
          </div>
        )}
      </div>

      {sigiloso && !aberto && (
        <p className="m-0 text-sm whitespace-pre-wrap text-text-3">
          {gravada}
          <span className="block text-xs text-text-muted">
            {[autor, decididoEm && formatDataHora(decididoEm)].filter(Boolean).join(" · ")}
          </span>
        </p>
      )}

      {aberto && !somenteLeitura && (
        <div className="flex flex-col gap-2.5">
          {local.recuperado && <RascunhoRecuperado recuperado={local.recuperado} onDescartar={local.descartar} />}
          <FormField label="Justificativa do Sigilo" htmlFor={campoId} required>
            <Textarea
              id={campoId}
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              rows={3}
              placeholder="Ex.: mercado com poucos fornecedores; divulgar o valor antes da disputa reduziria os descontos."
            />
          </FormField>
          <p id={motivoId} className="m-0 text-xs text-text-muted">
            {vazio
              ? "Escreva a justificativa para gravar. "
              : longo
                ? `A justificativa vai até ${formatContagemBR(LIMITE_DA_JUSTIFICATIVA_DO_SIGILO)} caracteres. `
                : "A justificativa fica nos autos e não sai no documento. "}
            No julgamento por maior desconto o valor precisa constar do edital (Art. 24, parágrafo único).
          </p>
          <div className="flex flex-wrap gap-2.5">
            <Button
              size="sm"
              disabled={vazio || longo || decidir.isPending}
              ariaDescribedBy={motivoId}
              onClick={() => gravar(texto.trim(), "Orçamento sigiloso gravado.")}
            >
              {decidir.isPending ? "Gravando..." : "Gravar Sigilo"}
            </Button>
            <Button size="sm" variant="ghost" disabled={decidir.isPending} onClick={fechar}>
              Cancelar
            </Button>
          </div>
        </div>
      )}
    </section>
  )
}
