import { requisicaoProtegida } from "@/lib/api/auth-client"
import type { components } from "@/lib/api/gerado/v1"

/** O cálculo da quantidade do ETP 4 (decisão 203; ADR-193 do back-end). Nenhuma destas rotas chama a IA. */

type RespostaApi = components["schemas"]["QuantityEstimateResponse"]
export type CodigoDoMetodo = RespostaApi["suggested"]

export interface VariavelDoMetodo {
  codigo: string
  nome: string
  unidade: string
  ondeAchar: string
}

export interface MetodoDeQuantidade {
  codigo: CodigoDoMetodo
  nome: string
  formula: string
  motivo: string
  unidade: string
  variaveis: VariavelDoMetodo[]
}

/** O que o servidor informa: os números, pelo código da variável, e a fonte de cada um. */
export interface DadosDaQuantidade {
  metodo: CodigoDoMetodo
  unidade?: string
  fontes: Record<string, string>
  locais: { nome: string; valores: Record<string, number> }[]
  margem?: number
  motivoDaMargem?: string
}

export interface CalculoDaQuantidade {
  metodos: MetodoDeQuantidade[]
  /** O método que o objeto do processo sugere. */
  sugerido: CodigoDoMetodo
  dados?: DadosDaQuantidade
  /** O que falta para a conta fechar. */
  falta: string[]
  passos: { nome: string; passos: string[] }[]
  fechamento: string[]
  /** "3 veículos", só com a conta fechada. */
  total?: string
  /** A memória de cálculo pronta para o texto da seção. */
  memoria?: string
}

function daApi(resposta: RespostaApi): CalculoDaQuantidade {
  const calculo = resposta.estimate ?? undefined
  return {
    metodos: resposta.methods.map((metodo) => ({
      codigo: metodo.code,
      nome: metodo.label,
      formula: metodo.formula,
      motivo: metodo.rationale,
      unidade: metodo.unit,
      variaveis: metodo.variables.map((variavel) => ({
        codigo: variavel.code,
        nome: variavel.label,
        unidade: variavel.unit,
        ondeAchar: variavel.whereFound,
      })),
    })),
    sugerido: resposta.suggested,
    dados: calculo && {
      metodo: calculo.method,
      unidade: calculo.unit ?? undefined,
      fontes: calculo.sources,
      locais: calculo.places.map((local) => ({ nome: local.name, valores: local.values })),
      margem: calculo.margin ?? undefined,
      motivoDaMargem: calculo.marginReason ?? undefined,
    },
    falta: calculo?.missing ?? [],
    passos: (calculo?.results ?? []).map((local) => ({ nome: local.name, passos: local.steps })),
    fechamento: calculo?.closing ?? [],
    total: calculo?.total ?? undefined,
    memoria: calculo?.memory ?? undefined,
  }
}

const rota = (processoId: string) => `/procurement-processes/${encodeURIComponent(processoId)}/quantity-estimate`

export async function buscarCalculoDaQuantidade(processoId: string) {
  return daApi(await requisicaoProtegida<RespostaApi>(rota(processoId)))
}

export async function gravarCalculoDaQuantidade(processoId: string, dados: DadosDaQuantidade) {
  const corpo: components["schemas"]["QuantityEstimateRequest"] = {
    method: dados.metodo,
    unit: dados.unidade,
    sources: dados.fontes,
    places: dados.locais.map((local) => ({ name: local.nome, values: local.valores })),
    margin: dados.margem,
    marginReason: dados.motivoDaMargem,
  }
  return daApi(await requisicaoProtegida<RespostaApi>(rota(processoId), { method: "PUT", body: JSON.stringify(corpo) }))
}

export async function retirarCalculoDaQuantidade(processoId: string) {
  return daApi(await requisicaoProtegida<RespostaApi>(rota(processoId), { method: "DELETE" }))
}
