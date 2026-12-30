import type { components } from "@/lib/api/gerado/v1"
import { requisicaoProtegida } from "@/lib/api/auth-client"

/**
 * A leitura da ATA anexada na adesão (ADR 119; ADR-080 do back-end).
 *
 * É apoio à conferência, e não parecer: o servidor lê o PDF ou o DOCX, a IA aponta o que a ATA diz com o trecho que
 * sustenta cada ponto, e a vigência é conferida pela data no servidor. A leitura não grava; a pessoa pode guardar o
 * que conferiu numa alternativa do ETP (ADR-190 do back-end).
 */
export type SituacaoDaVigencia = "vigente" | "vencida" | "desconhecida"
export type CompatibilidadeDaAta = "compativel" | "parcial" | "incompativel" | "indeterminada"
export type AssuntoDoAchado = "vigencia" | "objeto" | "itens" | "precos" | "outro"

/** O item do processo diante da ATA; a comparação é da plataforma. */
export type SituacaoDoItemNaAta = "coberto" | "falta_quantidade" | "conferir_quantidade" | "nao_localizado" | "nao_lido"

export interface ItemNaAta {
  descricao: string
  situacao: SituacaoDoItemNaAta
  trecho: string | null
  quantidade: number | null
  unidade: string | null
  precoUnitario: number | null
}

/** A mesma ATA no PNCP, quando uma alternativa do processo saiu dela. */
export interface AtaNoPncp {
  alternativaId: string
  numero: string
  orgao: string
  vigenteAte: string
  /** O que conferir, como a divergência de vigência e o cancelamento. */
  avisos: string[]
}

export interface ItemDaLeituraGuardada {
  descricao: string
  registrado: boolean
  quantidade: number | null
  unidade: string | null
  precoUnitario: number | null
}

/** A leitura que a pessoa conferiu, para guardar na alternativa. */
export interface LeituraParaGuardar {
  alternativaId: string
  numero: string | null
  orgaoGerenciador: string
  vigenteAte: string | null
  objetoDaAta: string | null
  itens: ItemDaLeituraGuardada[]
}

export interface AchadoDaAta {
  assunto: AssuntoDoAchado
  texto: string
  /** O trecho da própria ATA que sustenta o ponto. */
  trecho: string
}

export interface LeituraDaAta {
  orgaoGerenciador: string | null
  /** A vigência como a ATA a escreve. */
  vigenciaNaAta: string | null
  situacaoDaVigencia: SituacaoDaVigencia
  /** A data lida da vigência, "AAAA-MM-DD". */
  dataDaVigencia: string | null
  objetoDaAta: string | null
  compatibilidade: CompatibilidadeDaAta
  motivoDaCompatibilidade: string
  achados: AchadoDaAta[]
  /** A ATA passou do limite e só o começo foi lido. */
  textoCortado: boolean
  itens: ItemNaAta[]
  noPncp: AtaNoPncp | null
}

type RespostaApi = components["schemas"]["AtaReviewResponse"]

// O mapeamento do contrato para o vocabulário da interface é à mão de propósito (camada anticorrupção).
const situacoes: Record<RespostaApi["validityStatus"], SituacaoDaVigencia> = {
  VALID: "vigente",
  EXPIRED: "vencida",
  UNKNOWN: "desconhecida",
}

const compatibilidades: Record<RespostaApi["compatibility"], CompatibilidadeDaAta> = {
  COMPATIBLE: "compativel",
  PARTIAL: "parcial",
  INCOMPATIBLE: "incompativel",
  UNDETERMINED: "indeterminada",
}

const assuntos: Record<RespostaApi["findings"][number]["kind"], AssuntoDoAchado> = {
  VALIDITY: "vigencia",
  OBJECT: "objeto",
  ITEMS: "itens",
  PRICES: "precos",
  OTHER: "outro",
}

const situacoesDoItem: Record<RespostaApi["items"][number]["status"], SituacaoDoItemNaAta> = {
  COVERED: "coberto",
  SHORT: "falta_quantidade",
  QUANTITY_TO_CHECK: "conferir_quantidade",
  NOT_FOUND: "nao_localizado",
  NOT_READ: "nao_lido",
}

type LeituraGuardadaApi = components["schemas"]["AtaReadingResponse"]

function rotaDaLeitura(processoId: string, alternativaId: string): string {
  const alternativa = `market-alternatives/${encodeURIComponent(alternativaId)}/ata-reading`
  return `/procurement-processes/${encodeURIComponent(processoId)}/${alternativa}`
}

const leituraGuardada = (leitura: LeituraGuardadaApi): LeituraParaGuardar => ({
  alternativaId: leitura.alternativeId,
  numero: leitura.label ?? null,
  orgaoGerenciador: leitura.managingBody,
  vigenteAte: leitura.validUntil ?? null,
  objetoDaAta: leitura.ataObject ?? null,
  itens: leitura.items.map((item) => ({
    descricao: item.description,
    registrado: item.covered,
    quantidade: item.registeredQuantity ?? null,
    unidade: item.unit ?? null,
    precoUnitario: item.unitPrice ?? null,
  })),
})

/** As leituras guardadas nas alternativas do processo. */
export async function listarLeiturasDaAta(processoId: string): Promise<LeituraParaGuardar[]> {
  const leituras = await requisicaoProtegida<LeituraGuardadaApi[]>(
    `/procurement-processes/${encodeURIComponent(processoId)}/ata-readings`,
  )
  return leituras.map(leituraGuardada)
}

/** Guarda a leitura conferida, no lugar da anterior da mesma alternativa. */
export async function guardarLeituraDaAta(processoId: string, leitura: LeituraParaGuardar): Promise<void> {
  const corpo: components["schemas"]["AtaReadingRequest"] = {
    managingBody: leitura.orgaoGerenciador,
    ...(leitura.numero ? { label: leitura.numero } : {}),
    ...(leitura.vigenteAte ? { validUntil: leitura.vigenteAte } : {}),
    ...(leitura.objetoDaAta ? { ataObject: leitura.objetoDaAta } : {}),
    items: leitura.itens.map((item) => ({
      description: item.descricao,
      covered: item.registrado,
      ...(item.quantidade === null ? {} : { registeredQuantity: item.quantidade }),
      ...(item.unidade === null ? {} : { unit: item.unidade }),
      ...(item.precoUnitario === null ? {} : { unitPrice: item.precoUnitario }),
    })),
  }
  await requisicaoProtegida<unknown>(rotaDaLeitura(processoId, leitura.alternativaId), {
    method: "PUT",
    body: JSON.stringify(corpo),
  })
}

export async function tirarLeituraDaAta(processoId: string, alternativaId: string): Promise<void> {
  await requisicaoProtegida<unknown>(rotaDaLeitura(processoId, alternativaId), { method: "DELETE" })
}

/** Manda a ATA para o servidor ler. Não grava nada. */
export async function revisarAta(processoId: string, arquivo: File): Promise<LeituraDaAta> {
  const corpo = new FormData()
  corpo.append("file", arquivo)
  const resposta = await requisicaoProtegida<RespostaApi>(
    `/procurement-processes/${encodeURIComponent(processoId)}/ata-review`,
    { method: "POST", body: corpo },
  )
  return {
    orgaoGerenciador: resposta.managingBody ?? null,
    vigenciaNaAta: resposta.validityText ?? null,
    situacaoDaVigencia: situacoes[resposta.validityStatus],
    dataDaVigencia: resposta.validityDate ?? null,
    objetoDaAta: resposta.ataObject ?? null,
    compatibilidade: compatibilidades[resposta.compatibility],
    motivoDaCompatibilidade: resposta.compatibilityReason,
    achados: resposta.findings.map((achado) => ({
      assunto: assuntos[achado.kind],
      texto: achado.text,
      trecho: achado.quote,
    })),
    textoCortado: resposta.textTruncated,
    itens: resposta.items.map((item) => ({
      descricao: item.description,
      situacao: situacoesDoItem[item.status],
      trecho: item.quote ?? null,
      quantidade: item.registeredQuantity ?? null,
      unidade: item.unit ?? null,
      precoUnitario: item.unitPrice ?? null,
    })),
    noPncp: resposta.registry
      ? {
          alternativaId: resposta.registry.alternativeId,
          numero: resposta.registry.label,
          orgao: resposta.registry.buyerName,
          vigenteAte: resposta.registry.validUntil,
          avisos: resposta.registry.notices,
        }
      : null,
  }
}
