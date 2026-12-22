import Link from "next/link"

import { rotaDosApontamentos } from "@/lib/documentos/rotas"
import type { AvisoDaSituacao as Aviso, TomDoAviso } from "@/lib/dominio"

/** As cores dos selos de mesmo nome, no texto. */
const COR_DO_AVISO: Record<TomDoAviso, string> = {
  apontamento: "text-tint-warning-fg",
  condiciona: "text-tint-violet-fg",
  sugerido: "text-tint-danger-fg",
  saneamento: "text-tint-warning-fg",
}

/**
 * O que pede atenção no processo, em texto pequeno e sem selo, ao lado do
 * status. O dos apontamentos leva até eles, já na manifestação que tem o que responder.
 */
export function AvisoDaSituacao({ aviso, processoId }: { aviso: Aviso; processoId: string }) {
  const classe = `text-xs font-semibold ${COR_DO_AVISO[aviso.tom]}`
  const conteudo = (
    <>
      <span className="whitespace-nowrap">{aviso.texto}</span>
      {aviso.complemento && <> <span className="whitespace-nowrap">{aviso.complemento}</span></>}
    </>
  )
  if (aviso.tom !== "apontamento" && aviso.tom !== "condiciona") {
    return (
      <span title={aviso.dica} className={classe}>
        {conteudo}
      </span>
    )
  }
  return (
    <Link
      href={rotaDosApontamentos(processoId)}
      title={aviso.dica}
      // Na lista, a linha inteira abre o processo: este clique é só do aviso.
      onClick={(evento) => evento.stopPropagation()}
      className={`${classe} underline decoration-border underline-offset-2 hover:decoration-current`}
    >
      {conteudo}
    </Link>
  )
}
