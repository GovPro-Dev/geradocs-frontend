import "client-only"

import { requisicaoProtegida } from "@/lib/api/auth-client"

/**
 * O que o órgão declara sobre o próprio tamanho (ADR-097 do back-end).
 *
 * <p>É informação do órgão: não muda limite de usuários nem teto. Ao lado da
 * média declarada vem o uso real, os processos abertos no mês corrente.
 */
export interface Dimensionamento {
  /** Nulo enquanto o órgão não declarou. */
  servidores: number | null
  processosPorMes: number | null
  processosAbertosNoMes: number
  atualizadoEm: string | null
  /** A versão lida; a correção a devolve. Nula antes da primeira declaração. */
  versao: number | null
}

interface DimensionamentoApi {
  staffCount?: number | null
  monthlyProcesses?: number | null
  processesOpenedThisMonth: number
  updatedAt?: string | null
  version?: number | null
}

function mapear(api: DimensionamentoApi): Dimensionamento {
  return {
    servidores: api.staffCount ?? null,
    processosPorMes: api.monthlyProcesses ?? null,
    processosAbertosNoMes: api.processesOpenedThisMonth,
    atualizadoEm: api.updatedAt ?? null,
    versao: api.version ?? null,
  }
}

export async function obterDimensionamento(): Promise<Dimensionamento> {
  return mapear(await requisicaoProtegida<DimensionamentoApi>("/organization-sizing"))
}

export async function declararDimensionamento(entrada: {
  servidores: number
  processosPorMes: number
  versao: number | null
}): Promise<Dimensionamento> {
  return mapear(
    await requisicaoProtegida<DimensionamentoApi>("/organization-sizing", {
      method: "PUT",
      body: JSON.stringify({
        staffCount: entrada.servidores,
        monthlyProcesses: entrada.processosPorMes,
        ...(entrada.versao === null ? {} : { version: entrada.versao }),
      }),
    }),
  )
}
