import { requisicaoProtegida } from "@/lib/api/auth-client"
import type { components } from "@/lib/api/gerado/v1"
import { modalidadeDaApi } from "@/lib/api/procurement-client"
import type { Modalidade } from "@/lib/types"

/** Os caminhos que cabem para a necessidade (decisão 206; ADR-197 do back-end). São regras, sem IA, e nada é gravado. */

type RespostaApi = components["schemas"]["ProcurementPathsResponse"]
export type TipoDaDemanda = components["schemas"]["ProcurementPathKind"]["code"]
export type PerguntaDoEnquadramento = components["schemas"]["ProcurementPathQuestion"]["code"]
export type EstadoDoCaminho = components["schemas"]["ProcurementPath"]["status"]

/** O que o servidor escreveu e respondeu; ausente é pergunta sem resposta. */
export interface Necessidade {
  texto: string
  tipo?: TipoDaDemanda
  /** Se o mercado especifica o objeto de forma usual (Art. 6º, XIII). */
  padraoUsual?: boolean
  fornecedorUnico?: boolean
  valorEstimado?: number
  /** O gasto da unidade gestora no exercício com o mesmo ramo (Art. 75, § 1º). */
  gastoNoExercicio?: number
}

export interface CaminhoAnalisado {
  modalidade: Modalidade
  estado: EstadoDoCaminho
  motivo: string
  fundamento: string
  /** O que provar ou confirmar. */
  condicoes: string[]
}

export interface AnaliseDosCaminhos {
  /** O texto analisado: a tela só mostra o caminho do pedido que está escrito. */
  texto: string
  /** Ausente quando o texto não permite sugerir: falta o servidor dizer. */
  tipo?: TipoDaDemanda
  /** O tipo veio do texto, e o servidor ainda não o confirmou. */
  tipoSugerido: boolean
  fornecedorUnico?: boolean
  tipos: { valor: TipoDaDemanda; rotulo: string }[]
  perguntas: { codigo: PerguntaDoEnquadramento; texto: string }[]
  caminhos: CaminhoAnalisado[]
  /** O que conferir seja qual for o caminho. */
  conferencias: string[]
  recomendado?: Modalidade
}

export async function analisarCaminhos(necessidade: Necessidade): Promise<AnaliseDosCaminhos> {
  const resposta = await requisicaoProtegida<RespostaApi>("/procurement-paths", {
    method: "POST",
    body: JSON.stringify({
      description: necessidade.texto,
      kind: necessidade.tipo,
      usualStandard: necessidade.padraoUsual,
      soleSupplier: necessidade.fornecedorUnico,
      estimatedValue: necessidade.valorEstimado,
      yearSpend: necessidade.gastoNoExercicio,
    }),
  })
  return {
    texto: necessidade.texto,
    tipo: resposta.kind ?? undefined,
    tipoSugerido: resposta.kindSuggested,
    fornecedorUnico: resposta.soleSupplier ?? undefined,
    tipos: resposta.kinds.map((tipo) => ({ valor: tipo.code, rotulo: tipo.label })),
    perguntas: resposta.questions.map((pergunta) => ({ codigo: pergunta.code, texto: pergunta.text })),
    caminhos: resposta.paths.map((caminho) => ({
      modalidade: modalidadeDaApi(caminho.modality),
      estado: caminho.status,
      motivo: caminho.reason,
      fundamento: caminho.legalBasis,
      condicoes: caminho.conditions,
    })),
    conferencias: resposta.checks,
    recomendado: resposta.recommended ? modalidadeDaApi(resposta.recommended) : undefined,
  }
}

export interface TipoProposto {
  /** Ausente quando nem as regras nem a IA reconhecem: o servidor escolhe na lista. */
  tipo?: TipoDaDemanda
  /** A IA propõe, e o servidor confirma; as regras só respondem o pedido claro. */
  origem: components["schemas"]["DemandKindSuggestionResponse"]["source"]
}

/** O tipo da demanda pelo texto (decisão 214; ADR-227 do back-end): regras primeiro, IA de reserva. */
export async function proporTipoDaDemanda(texto: string): Promise<TipoProposto> {
  const resposta = await requisicaoProtegida<components["schemas"]["DemandKindSuggestionResponse"]>(
    "/procurement-paths/kind-suggestion",
    { method: "POST", body: JSON.stringify({ description: texto }) },
  )
  return { tipo: resposta.kind ?? undefined, origem: resposta.source }
}
