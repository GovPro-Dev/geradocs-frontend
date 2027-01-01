"use client"

import { AvisosDasEscolhas, AvisosDeCoerencia, AvisosDoTexto } from "@/components/documentos/avisos-do-texto"
import { MudancasNasOrigens } from "@/components/documentos/origens-da-secao"
import { ConferenciaDoProcesso } from "@/components/processos/conferencia-do-processo"
import { useSomenteLeitura } from "@/components/shared/somente-leitura"
import { useAvisosDoDocumento, useConferenciaDoProcesso, useOrigensMudadas } from "@/lib/api/hooks"
import { coerenciaSemRepeticao } from "@/lib/documentos/lista-para-conferir"
import type { SecaoDocumento, TipoDocumento } from "@/lib/types"

/**
 * O que conferir no documento antes de concluir, numa lista só (decisão 216).
 *
 * <p>Eram cinco blocos, cada um com título e explicação: avisos do texto, escolhas do processo, coerência, Conferência
 * do Processo e origens que mudaram. O mesmo dado aparecia em dois deles. Cada linha diz o que houve, leva à seção e
 * mantém as respostas que tinha. Nada trava.
 */
export function ListaParaConferir({
  processoId,
  tipo,
  secoes,
  onIrParaSecao,
}: {
  processoId: string
  tipo: TipoDocumento
  secoes: SecaoDocumento[]
  onIrParaSecao?: (codigo: string) => void
}) {
  const somenteLeitura = useSomenteLeitura()
  const doDocumento = useAvisosDoDocumento(processoId, tipo)
  const conferencia = useConferenciaDoProcesso(processoId)
  const origens = useOrigensMudadas(processoId, tipo).data ?? []
  const divergencias = (conferencia.data ?? []).filter((divergencia) =>
    divergencia.lados.some((lado) => lado.documento === tipo),
  )
  const avisos = doDocumento.data?.avisos ?? []
  const escolhas = doDocumento.data?.escolhas ?? []
  const coerencia = coerenciaSemRepeticao(tipo, doDocumento.data?.coerencia ?? [], divergencias, origens)
  const abertos =
    avisos.length +
    escolhas.length +
    coerencia.length +
    origens.length +
    divergencias.filter((divergencia) => !divergencia.justificativa).length
  const nada = abertos === 0 && divergencias.length === 0 && !conferencia.isError
  if (nada) return null

  return (
    <section aria-label="O que conferir no documento" className="flex flex-col gap-2">
      <div>
        <h3 className="m-0 font-display text-base font-bold text-text-1">
          O Que Conferir no Documento{abertos > 0 ? ` (${abertos})` : ""}
        </h3>
        {!somenteLeitura && (
          <p className="m-0 text-sm text-text-3">Corrija na seção ou registre que está certo. Nada aqui impede de concluir.</p>
        )}
      </div>
      <ConferenciaDoProcesso processoId={processoId} tipo={tipo} semTitulo onIrParaSecao={onIrParaSecao} />
      <AvisosDasEscolhas avisos={escolhas} semTitulo onIrParaSecao={onIrParaSecao} />
      <AvisosDeCoerencia
        processoId={processoId}
        tipo={tipo}
        avisos={coerencia}
        comSecao
        semTitulo
        onIrParaSecao={onIrParaSecao}
      />
      <MudancasNasOrigens
        processoId={processoId}
        tipo={tipo}
        origens={origens}
        secoes={secoes}
        semTitulo
        onIrParaSecao={onIrParaSecao}
      />
      <AvisosDoTexto processoId={processoId} tipo={tipo} avisos={avisos} semTitulo onIrParaSecao={onIrParaSecao} />
    </section>
  )
}
