"use client"

import { Button } from "@/components/ui"
import { LinhaDeAtencao } from "@/components/shared/linha-de-atencao"
import { useToast } from "@/components/shared/providers"
import { useSomenteLeitura } from "@/components/shared/somente-leitura"
import { dataBrasiliaISO } from "@/lib/format"
import { useManterDianteDoAviso } from "@/lib/api/hooks"
import { fraseDoAviso, podeComparar } from "@/lib/normas/aviso-de-norma"
import { normasQueAlteraram } from "@/lib/normas/norma-geral"
import type { AvisoDeNorma, SecaoDocumento, TipoDocumento } from "@/lib/types"

/**
 * As duas redações lado a lado; o que não existia ou saiu diz isso. Do
 * dispositivo revogado o Planalto deixa só a anotação, que não é redação.
 */
function ComparacaoDasRedacoes({ aviso }: { aviso: AvisoDeNorma }) {
  const antes = aviso.antes ?? "Não existia."
  const depois =
    aviso.mudanca === "REVOKED" || !aviso.depois
      ? `Revogado${aviso.alteradaPor ? ` pela ${normasQueAlteraram(aviso.alteradaPor)}` : ""}.`
      : aviso.depois
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <div className="flex flex-col gap-1">
        <span className="text-xs font-semibold text-text-2">Redação Anterior</span>
        <span className="whitespace-pre-line text-xs text-text-3">{antes}</span>
      </div>
      <div className="flex flex-col gap-1">
        <span className="text-xs font-semibold text-text-2">Redação Vigente</span>
        <span className="whitespace-pre-line text-xs text-text-3">{depois}</span>
      </div>
    </div>
  )
}

/**
 * Os avisos de norma alterada da seção (ADR-100 do back-end): cada servidor
 * decide se retifica o texto ou mantém como está. Nada trava a conclusão nem a
 * geração. Retificar é editar e salvar a seção; o aviso sai sozinho.
 */
export function AvisosDeNorma({
  processoId,
  tipo,
  secao,
  onRetificar,
}: {
  processoId: string
  tipo: TipoDocumento
  secao: SecaoDocumento
  onRetificar: () => void
}) {
  const somenteLeitura = useSomenteLeitura()
  const manter = useManterDianteDoAviso(processoId, tipo)
  const showToast = useToast()
  const avisos = secao.avisosDeNorma ?? []
  if (avisos.length === 0) return null
  const hoje = dataBrasiliaISO()

  return (
    <div className="flex flex-col gap-2">
      {avisos.map((aviso) => (
        <LinhaDeAtencao
          key={aviso.id}
          fraseLonga
          detalhe={
            podeComparar(aviso)
              ? { rotulo: "Comparar Redações", conteudo: <ComparacaoDasRedacoes aviso={aviso} /> }
              : undefined
          }
          acoes={
            !somenteLeitura && (
              <>
                <Button size="sm" variant="ghost" onClick={onRetificar}>
                  Retificar a Seção
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    !manter.isPending &&
                    manter.mutate(
                      { secaoId: secao.id, avisoId: aviso.id },
                      {
                        onSuccess: () => showToast("Seção mantida como está. A decisão ficou na trilha do processo."),
                        onError: (erro) =>
                          showToast(erro instanceof Error ? erro.message : "Não foi possível registrar a decisão."),
                      },
                    )
                  }
                >
                  {manter.isPending && manter.variables?.avisoId === aviso.id ? "Registrando..." : "Manter Como Está"}
                </Button>
              </>
            )
          }
        >
          {fraseDoAviso(aviso, hoje)}
        </LinhaDeAtencao>
      ))}
    </div>
  )
}
