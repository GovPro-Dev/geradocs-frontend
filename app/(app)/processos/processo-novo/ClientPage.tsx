"use client"

import Link from "next/link"
import { useSearchParams } from "next/navigation"

import { IconArrowRight } from "@/components/ui/icons"
import { ErrorState, LoadingState } from "@/components/shared/estados"
import { AssistenteDeAbertura } from "@/components/processos/assistente-de-abertura"
import { usePropostaDoProcessoNovo } from "@/lib/api/hooks"
import { rotaDoProcesso } from "@/lib/documentos/rotas"

/**
 * Abrir o processo novo a partir do antigo (ADR-126 do back-end): o mesmo
 * assistente da abertura, preenchido com os dados do antigo para revisar, e
 * os pontos de atenção que o processo novo herda.
 */
export default function ProcessoNovoAPartirDoAntigo() {
  const searchParams = useSearchParams()
  const processoId = searchParams.get("id") ?? ""
  return <ProcessoNovo key={processoId} processoId={processoId} />
}

function ProcessoNovo({ processoId }: { processoId: string }) {
  const proposta = usePropostaDoProcessoNovo(processoId)

  const voltar = (
    <div className="px-4 pt-4 sm:px-5 sm:pt-5 lg:px-7 lg:pt-7">
      <Link
        href={rotaDoProcesso(processoId)}
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-text-3 no-underline"
      >
        <span className="rotate-180">
          <IconArrowRight size={13} strokeWidth={2.5} />
        </span>
        Voltar ao Processo Antigo
      </Link>
    </div>
  )

  if (processoId === "")
    return <ErrorState message="Abra o processo novo a partir da capa do processo antigo." />
  if (proposta.isPending)
    return (
      <>
        {voltar}
        <LoadingState />
      </>
    )
  // A recusa do servidor diz por quê: sem a decisão que encerra, ou o processo novo já aberto.
  if (proposta.isError)
    return (
      <>
        {voltar}
        <ErrorState message={proposta.error.message} onRetry={() => void proposta.refetch()} />
      </>
    )
  return (
    <>
      {voltar}
      <AssistenteDeAbertura modo="recomecar" partida={proposta.data} />
    </>
  )
}
