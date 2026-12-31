import { requisicaoProtegida } from "@/lib/api/auth-client"
import type { components } from "@/lib/api/gerado/v1"

/**
 * O que o servidor decidiu para o edital, o aviso e a ata, e que nenhum outro campo do processo guarda (ADR-190 do
 * back-end). Tudo é opcional: nulo é "ainda não decidido", e não "não".
 */
export interface EscolhasDoEdital {
  hipotese: HipoteseDoCredenciamento | null
  modoDeDisputa: ModoDeDisputa | null
  intervaloEntreLances: string | null
  plataforma: string | null
  orcamentoPublico: boolean | null
  registroDePrecos: boolean | null
  vigenciaDaAta: number | null
  renovaQuantitativo: boolean | null
  aceitaAdesao: boolean | null
  quantidadeMinima: string | null
}

export type HipoteseDoCredenciamento = "paralela" | "terceiros" | "mercados_fluidos"
export type ModoDeDisputa = "aberto" | "fechado" | "aberto_e_fechado" | "fechado_e_aberto"

type EscolhasApi = components["schemas"]["InstrumentDecisionsBody"]

// O mapeamento do contrato é à mão de propósito (camada anticorrupção).
const hipoteses: Record<HipoteseDoCredenciamento, NonNullable<EscolhasApi["accreditationHypothesis"]>> = {
  paralela: "PARALLEL_NON_EXCLUSIVE",
  terceiros: "THIRD_PARTY_SELECTION",
  mercados_fluidos: "DYNAMIC_MARKET",
}

const modos: Record<ModoDeDisputa, NonNullable<EscolhasApi["disputeMode"]>> = {
  aberto: "OPEN",
  fechado: "CLOSED",
  aberto_e_fechado: "OPEN_CLOSED",
  fechado_e_aberto: "CLOSED_OPEN",
}

function daApi<T extends string>(mapa: Record<T, string>, valor: string | undefined): T | null {
  return (Object.keys(mapa) as T[]).find((chave) => mapa[chave] === valor) ?? null
}

const rota = (processoId: string) => `/procurement-processes/${encodeURIComponent(processoId)}/instrument-decisions`

const escolhasDaApi = (resposta: EscolhasApi): EscolhasDoEdital => ({
  hipotese: daApi(hipoteses, resposta.accreditationHypothesis),
  modoDeDisputa: daApi(modos, resposta.disputeMode),
  intervaloEntreLances: resposta.bidInterval ?? null,
  plataforma: resposta.platform ?? null,
  orcamentoPublico: resposta.publicBudget ?? null,
  registroDePrecos: resposta.priceRegistration ?? null,
  vigenciaDaAta: resposta.ataTermMonths ?? null,
  renovaQuantitativo: resposta.ataRenewal ?? null,
  aceitaAdesao: resposta.ataAdhesion ?? null,
  quantidadeMinima: resposta.ataMinimumQuantity ?? null,
})

export async function consultarEscolhasDoEdital(processoId: string): Promise<EscolhasDoEdital> {
  return escolhasDaApi(await requisicaoProtegida<EscolhasApi>(rota(processoId)))
}

/** Grava o conjunto inteiro: o nulo volta a "ainda não decidido". */
export async function gravarEscolhasDoEdital(processoId: string, escolhas: EscolhasDoEdital): Promise<EscolhasDoEdital> {
  const corpo = {
    accreditationHypothesis: escolhas.hipotese && hipoteses[escolhas.hipotese],
    disputeMode: escolhas.modoDeDisputa && modos[escolhas.modoDeDisputa],
    bidInterval: escolhas.intervaloEntreLances,
    platform: escolhas.plataforma,
    publicBudget: escolhas.orcamentoPublico,
    priceRegistration: escolhas.registroDePrecos,
    ataTermMonths: escolhas.vigenciaDaAta,
    ataRenewal: escolhas.renovaQuantitativo,
    ataAdhesion: escolhas.aceitaAdesao,
    ataMinimumQuantity: escolhas.quantidadeMinima,
  }
  return escolhasDaApi(
    await requisicaoProtegida<EscolhasApi>(rota(processoId), { method: "PUT", body: JSON.stringify(corpo) }),
  )
}
