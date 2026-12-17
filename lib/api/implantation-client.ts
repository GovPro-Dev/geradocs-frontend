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

/**
 * O painel de prontidão do órgão (ADR-101 do back-end): a situação de cada item,
 * só com dado que o sistema já tem. Orienta, não trava.
 */
export type SituacaoDeProntidao = "pronto" | "atencao" | "falta" | "opcional"

export interface NormaApontada {
  id: string
  citacao: string
}

export type MotivoDoDecreto = "encontrado" | "sem_texto" | "revogado" | "nao_encontrado"

export type CampoDaFicha = "email" | "endereco" | "ug" | "secretario" | "ato_de_nomeacao"

export interface Prontidao {
  decreto: { situacao: SituacaoDeProntidao; motivo: MotivoDoDecreto; norma: NormaApontada | null }
  normasSemTexto: { situacao: SituacaoDeProntidao; normas: NormaApontada[] }
  normasGerais: {
    situacao: SituacaoDeProntidao
    normas: { codigo: string; citacao: string; redacao: number; compiladaEm: string }[]
  }
  valoresDeDispensa: {
    situacao: SituacaoDeProntidao
    exercicio: number
    exercicioDosValores: number | null
    fonte: string | null
  }
  timbre: { situacao: SituacaoDeProntidao; configurado: boolean; comBrasao: boolean }
  secretarias: {
    situacao: SituacaoDeProntidao
    total: number
    incompletas: { id: string; nome: string; faltam: CampoDaFicha[] }[]
  }
  pca: { situacao: SituacaoDeProntidao; exercicio: number }
  pessoas: {
    situacao: SituacaoDeProntidao
    coordenadoresAtivos: number
    coordenadoresPendentes: number
    demaisServidores: number
    vagasOcupadas: number
    limiteDeUsuarios: number
  }
  dimensionamento: { situacao: SituacaoDeProntidao }
  modelos: { situacao: SituacaoDeProntidao; quantidade: number }
  jurisprudencia: { situacao: SituacaoDeProntidao; quantidade: number }
}

type StatusApi = "READY" | "ATTENTION" | "MISSING" | "INFO"
type CampoApi = "INSTITUTIONAL_EMAIL" | "ADDRESS" | "MANAGEMENT_UNIT" | "SECRETARY_NAME" | "SECRETARY_APPOINTMENT"
type MotivoApi = "FOUND" | "WITHOUT_TEXT" | "REVOKED" | "NOT_FOUND"

interface ProntidaoApi {
  regulatingDecree: { status: StatusApi; reason: MotivoApi; decree?: { id: string; citation: string } | null }
  regulationsWithoutText: { status: StatusApi; regulations: { id: string; citation: string }[] }
  generalRegulations: {
    status: StatusApi
    regulations: { code: string; citation: string; version: number; compiledOn: string }[]
  }
  dispensationLimits: { status: StatusApi; currentYear: number; fiscalYear?: number | null; legalSource?: string | null }
  letterhead: { status: StatusApi; configured: boolean; hasLogo: boolean }
  departments: { status: StatusApi; total: number; incomplete: { id: string; name: string; missing: CampoApi[] }[] }
  pca: { status: StatusApi; year: number }
  staff: {
    status: StatusApi
    activeCoordinators: number
    pendingCoordinators: number
    otherStaff: number
    occupiedSeats: number
    maxUsers: number
  }
  sizing: { status: StatusApi }
  organizationModels: { status: StatusApi; count: number }
  jurisprudence: { status: StatusApi; count: number }
}

const SITUACOES: Record<StatusApi, SituacaoDeProntidao> = {
  READY: "pronto",
  ATTENTION: "atencao",
  MISSING: "falta",
  INFO: "opcional",
}

const MOTIVOS: Record<MotivoApi, MotivoDoDecreto> = {
  FOUND: "encontrado",
  WITHOUT_TEXT: "sem_texto",
  REVOKED: "revogado",
  NOT_FOUND: "nao_encontrado",
}

const CAMPOS: Record<CampoApi, CampoDaFicha> = {
  INSTITUTIONAL_EMAIL: "email",
  ADDRESS: "endereco",
  MANAGEMENT_UNIT: "ug",
  SECRETARY_NAME: "secretario",
  SECRETARY_APPOINTMENT: "ato_de_nomeacao",
}

const norma = (n: { id: string; citation: string }): NormaApontada => ({ id: n.id, citacao: n.citation })

export function mapearProntidao(api: ProntidaoApi): Prontidao {
  return {
    decreto: {
      situacao: SITUACOES[api.regulatingDecree.status],
      motivo: MOTIVOS[api.regulatingDecree.reason],
      norma: api.regulatingDecree.decree ? norma(api.regulatingDecree.decree) : null,
    },
    normasSemTexto: {
      situacao: SITUACOES[api.regulationsWithoutText.status],
      normas: api.regulationsWithoutText.regulations.map(norma),
    },
    normasGerais: {
      situacao: SITUACOES[api.generalRegulations.status],
      normas: api.generalRegulations.regulations.map((g) => ({
        codigo: g.code,
        citacao: g.citation,
        redacao: g.version,
        compiladaEm: g.compiledOn,
      })),
    },
    valoresDeDispensa: {
      situacao: SITUACOES[api.dispensationLimits.status],
      exercicio: api.dispensationLimits.currentYear,
      exercicioDosValores: api.dispensationLimits.fiscalYear ?? null,
      fonte: api.dispensationLimits.legalSource ?? null,
    },
    timbre: {
      situacao: SITUACOES[api.letterhead.status],
      configurado: api.letterhead.configured,
      comBrasao: api.letterhead.hasLogo,
    },
    secretarias: {
      situacao: SITUACOES[api.departments.status],
      total: api.departments.total,
      incompletas: api.departments.incomplete.map((d) => ({
        id: d.id,
        nome: d.name,
        faltam: d.missing.map((campo) => CAMPOS[campo]),
      })),
    },
    pca: { situacao: SITUACOES[api.pca.status], exercicio: api.pca.year },
    pessoas: {
      situacao: SITUACOES[api.staff.status],
      coordenadoresAtivos: api.staff.activeCoordinators,
      coordenadoresPendentes: api.staff.pendingCoordinators,
      demaisServidores: api.staff.otherStaff,
      vagasOcupadas: api.staff.occupiedSeats,
      limiteDeUsuarios: api.staff.maxUsers,
    },
    dimensionamento: { situacao: SITUACOES[api.sizing.status] },
    modelos: { situacao: SITUACOES[api.organizationModels.status], quantidade: api.organizationModels.count },
    jurisprudencia: { situacao: SITUACOES[api.jurisprudence.status], quantidade: api.jurisprudence.count },
  }
}

export async function obterProntidao(): Promise<Prontidao> {
  return mapearProntidao(await requisicaoProtegida<ProntidaoApi>("/organization-readiness"))
}
