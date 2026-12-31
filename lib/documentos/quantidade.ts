/**
 * O formulário do cálculo da quantidade (decisão 203; ADR-193 do back-end). A conta é do servidor; aqui só vai e volta
 * o que a pessoa digitou.
 */

import type { CodigoDoMetodo, DadosDaQuantidade } from "@/lib/api/quantidade-client"
import { formatNumeroBR, parseValorBR } from "@/lib/format"

export interface FormDaQuantidade {
  metodo: CodigoDoMetodo
  unidade: string
  fontes: Record<string, string>
  /** `chave` só identifica a linha na tela. */
  locais: { chave: number; nome: string; valores: Record<string, string> }[]
  margem: string
  motivoDaMargem: string
}

export function formDosDados(dados: DadosDaQuantidade | undefined, sugerido: CodigoDoMetodo): FormDaQuantidade {
  return {
    metodo: dados?.metodo ?? sugerido,
    unidade: dados?.unidade ?? "",
    fontes: dados?.fontes ?? {},
    locais: (dados?.locais.length ? dados.locais : [{ nome: "", valores: {} }]).map((local, chave) => ({
      chave,
      nome: local.nome,
      valores: Object.fromEntries(
        Object.entries(local.valores).map(([codigo, valor]) => [codigo, formatNumeroBR(valor)]),
      ),
    })),
    margem: dados?.margem ? formatNumeroBR(dados.margem) : "",
    motivoDaMargem: dados?.motivoDaMargem ?? "",
  }
}

/** O campo em branco não vai: zero é um número informado, e vazio é o que falta. */
export function dadosDoForm(form: FormDaQuantidade): DadosDaQuantidade {
  return {
    metodo: form.metodo,
    unidade: form.unidade.trim() || undefined,
    fontes: Object.fromEntries(
      Object.entries(form.fontes).flatMap(([codigo, fonte]) => (fonte.trim() ? [[codigo, fonte.trim()]] : [])),
    ),
    locais: form.locais.map((local, indice) => ({
      nome: local.nome.trim() || `Local ${indice + 1}`,
      valores: Object.fromEntries(
        Object.entries(local.valores).flatMap(([codigo, valor]) =>
          valor.trim() ? [[codigo, parseValorBR(valor)]] : [],
        ),
      ),
    })),
    margem: form.margem.trim() ? parseValorBR(form.margem) : undefined,
    motivoDaMargem: form.motivoDaMargem.trim() || undefined,
  }
}

const MEMORIA_NO_TEXTO = /A quantidade foi calculada pela fórmula: [\s\S]*?\nQuantidade estimada: [^\n]*/

/** A memória no lugar da anterior, quando o texto já traz uma, ou no fim dele. */
export function textoComMemoria(texto: string, memoria: string): string {
  if (MEMORIA_NO_TEXTO.test(texto)) return texto.replace(MEMORIA_NO_TEXTO, () => memoria)
  return texto.trim() ? `${texto.trimEnd()}\n\n${memoria}` : memoria
}
