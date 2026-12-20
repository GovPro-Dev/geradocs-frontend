import { useMemo, useSyncExternalStore } from "react"

import type { PendenciaDoEnvio, PendenciasDoEnvio } from "@/lib/dominio/versoes-de-fora"
import type { TipoDocumento } from "@/lib/types"

/**
 * O que a incorporação não conseguiu enviar, guardado na aba (§154): o
 * processo já existe, e o cartão de cada documento lista o que faltou até a
 * pessoa anexar ou dispensar. Só os nomes e a recusa: o arquivo não fica.
 *
 * O prefixo é o dos rascunhos: sair da conta, ou outra pessoa entrar na aba,
 * apaga também estas listas, que têm nomes de arquivo do órgão.
 */

const PREFIXO = "geradocs:rascunho:pendencias-da-incorporacao:"

const ouvintes = new Set<() => void>()

function avisar() {
  ouvintes.forEach((ouvinte) => ouvinte())
}

/** O armazenamento da aba, ou nada quando o navegador o bloqueia. */
function aba(): Storage | null {
  try {
    return window.sessionStorage
  } catch {
    return null
  }
}

function ehPendencia(valor: unknown): valor is PendenciaDoEnvio {
  if (typeof valor !== "object" || valor === null) return false
  const { nomes, motivo } = valor as { nomes?: unknown; motivo?: unknown }
  return (
    Array.isArray(nomes) &&
    nomes.length > 0 &&
    nomes.every((nome) => typeof nome === "string") &&
    (motivo === undefined || typeof motivo === "string")
  )
}

/** O texto guardado como pendências; o que não tem a forma certa é ignorado. */
function interpretar(texto: string): PendenciasDoEnvio {
  if (texto === "") return {}
  try {
    const lido = JSON.parse(texto) as unknown
    if (typeof lido !== "object" || lido === null) return {}
    return Object.fromEntries(Object.entries(lido).filter(([, valor]) => ehPendencia(valor))) as PendenciasDoEnvio
  } catch {
    return {}
  }
}

function texto(processoId: string): string {
  return aba()?.getItem(PREFIXO + processoId) ?? ""
}

/** As pendências do processo, como estão na aba. */
export function lerPendencias(processoId: string): PendenciasDoEnvio {
  return interpretar(texto(processoId))
}

/** Guarda as pendências do processo; sem nenhuma, apaga. */
export function guardarPendencias(processoId: string, pendencias: PendenciasDoEnvio): void {
  const armazenamento = aba()
  if (!armazenamento) return
  if (Object.keys(pendencias).length === 0) {
    armazenamento.removeItem(PREFIXO + processoId)
  } else {
    try {
      armazenamento.setItem(PREFIXO + processoId, JSON.stringify(pendencias))
    } catch {
      // Cota cheia: o processo segue, só sem a lista do que faltou.
    }
  }
  avisar()
}

/** Tira da lista o que a pessoa dispensou: anexou de outro jeito, ou desistiu do arquivo. */
export function dispensarPendencia(processoId: string, chave: TipoDocumento | "DFD"): void {
  const restantes = { ...lerPendencias(processoId) }
  delete restantes[chave]
  guardarPendencias(processoId, restantes)
}

/** O servidor guarda o nome do arquivo com até 255 caracteres. */
const NOME_MAXIMO = 255

/**
 * Os nomes que ainda faltam: os que não aparecem entre os arquivos do
 * processo, inteiros ou cortados como o servidor os guarda. Anexar pelo
 * cartão resolve sem a pessoa precisar dispensar.
 */
export function nomesQueFaltam(pendencia: PendenciaDoEnvio | undefined, noProcesso: string[]): string[] {
  return (pendencia?.nomes ?? []).filter(
    (nome) => !noProcesso.includes(nome) && !noProcesso.includes(nome.slice(0, NOME_MAXIMO)),
  )
}

/** As pendências do processo, que mudam quando a tela as guarda ou dispensa. */
export function usePendenciasDaIncorporacao(processoId: string): PendenciasDoEnvio {
  const guardado = useSyncExternalStore(
    (ouvir) => {
      ouvintes.add(ouvir)
      return () => {
        ouvintes.delete(ouvir)
      }
    },
    () => texto(processoId),
    () => "",
  )
  return useMemo(() => interpretar(guardado), [guardado])
}
