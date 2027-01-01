import type { ConferenciaDaPesquisa, DadosDoTeto, TetoDaCmed } from "@/lib/api/conferencia-da-pesquisa-client"
import { justificativaDaRegra, temAchado } from "@/lib/dominio/conferencia-da-pesquisa"
import {
  formatBRL,
  formatContagemBR,
  formatData,
  formatNumeroBR,
  formatPrecoUnitario,
  parseValorBR,
} from "@/lib/format"

/**
 * O teto da CMED (§176; ADR-161 do back-end): o preço máximo de venda ao governo de um medicamento.
 *
 * <p>A lista oficial é uma planilha mensal, por embalagem. O servidor do órgão copia o preço da embalagem e diz
 * quantas unidades há nela; a divisão e a comparação com o preço apurado são do servidor da API.
 */

/** A página oficial da lista de preços da CMED, na Anvisa. */
export const LISTA_DA_CMED = "https://www.gov.br/anvisa/pt-br/assuntos/medicamentos/cmed/precos"

export const MAXIMO_DA_APRESENTACAO = 300
const MAIOR_EMBALAGEM = 100_000
const MAIOR_PRECO = 999_999_999.99

export interface FormularioDoTeto {
  itemId: string
  apresentacao: string
  registro: string
  precoDaEmbalagem: string
  unidadesPorEmbalagem: string
  dataDaLista: string
}

export const TETO_EM_BRANCO: FormularioDoTeto = {
  itemId: "",
  apresentacao: "",
  registro: "",
  precoDaEmbalagem: "",
  unidadesPorEmbalagem: "",
  dataDaLista: "",
}

/** O formulário a partir do teto gravado. */
export function formularioDoTeto(teto: TetoDaCmed): FormularioDoTeto {
  return {
    itemId: teto.itemId,
    apresentacao: teto.apresentacao,
    registro: teto.registro ?? "",
    precoDaEmbalagem: formatNumeroBR(teto.precoDaEmbalagem),
    unidadesPorEmbalagem: String(teto.unidadesPorEmbalagem),
    dataDaLista: teto.dataDaLista,
  }
}

/**
 * O que falta no teto, dito pelo botão travado. Nulo quando nada falta. A data pela metade é o campo quem acusa.
 *
 * @param hoje data AAAA-MM-DD de Brasília
 */
export function problemaDoTeto(formulario: FormularioDoTeto, hoje: string): string | null {
  if (formulario.itemId === "") return "Escolha o medicamento."
  if (formulario.apresentacao.trim() === "") return "Copie da lista o produto e a apresentação."
  const registro = formulario.registro.replace(/[.\-/\s]/g, "")
  if (registro !== "" && !/^\d{9,13}$/.test(registro)) return "O registro na Anvisa tem de 9 a 13 dígitos."
  const preco = parseValorBR(formulario.precoDaEmbalagem)
  if (preco <= 0) return "Informe o preço máximo da embalagem."
  if (preco > MAIOR_PRECO) return "O preço máximo passa de R$ 999.999.999,99. Confira as casas decimais."
  const unidades = Number(formulario.unidadesPorEmbalagem)
  if (!Number.isInteger(unidades) || unidades < 1 || unidades > MAIOR_EMBALAGEM) {
    return "Informe quantas unidades há na embalagem, de 1 a 100.000."
  }
  if (formulario.dataDaLista.trim() === "") return "Informe a data da lista."
  return formulario.dataDaLista > hoje ? "A data da lista está no futuro." : null
}

/** O teto como vai ao servidor. Só chame com o formulário sem problema. */
export function dadosDoTeto(formulario: FormularioDoTeto): DadosDoTeto {
  return {
    registro: formulario.registro.trim() || null,
    apresentacao: formulario.apresentacao.trim(),
    precoDaEmbalagem: parseValorBR(formulario.precoDaEmbalagem),
    unidadesPorEmbalagem: Number(formulario.unidadesPorEmbalagem),
    dataDaLista: formulario.dataDaLista,
  }
}

/** O teto dito numa linha: o valor por unidade e a conta de onde ele saiu. */
export function fraseDoTeto(teto: TetoDaCmed): string {
  return (
    `${formatPrecoUnitario(teto.tetoPorUnidade)} por unidade: ${formatBRL(teto.precoDaEmbalagem)} a embalagem com`
    + ` ${formatContagemBR(teto.unidadesPorEmbalagem)}, lista de ${formatData(teto.dataDaLista)}`
  )
}

const comPonto = (texto: string) => (/[.!?]$/.test(texto.trim()) ? texto.trim() : `${texto.trim()}.`)

/**
 * As linhas do teto na memória de cálculo: o teto de cada item e a comparação que o servidor da API fez. Acima
 * do teto vai a justificativa gravada, ou o pedido dela entre colchetes. O que não se compara fica dito (§183).
 */
export function linhasDoTeto(
  itens: readonly { itemId: string; descricao: string; precoUnitario: number | null }[],
  conferencia: ConferenciaDaPesquisa | undefined,
): string[] {
  if (!conferencia) return []
  return conferencia.tetos.flatMap((teto) => {
    const item = itens.find((candidato) => candidato.itemId === teto.itemId)
    if (!item) return []
    const acima = temAchado(conferencia, "ABOVE_CMED_CEILING", teto.itemId)
    const justificativa = justificativaDaRegra(conferencia, "ABOVE_CMED_CEILING", teto.itemId)
    const comparacao = acima
      ? justificativa !== null
        ? ` O preço apurado passa do teto. Justificativa: ${comPonto(justificativa)}`
        : " [Justificar o preço apurado acima do teto da CMED, ou rever os preços.]"
      : item.precoUnitario === null
        ? ""
        : teto.comparado
          ? " O preço apurado não passa do teto."
          : " O preço apurado não foi comparado com o teto: a unidade do item ou a quantidade não confere com a da embalagem."
    return [
      `${item.descricao}: teto de preço da CMED para compra pública (PMVG) de ${fraseDoTeto(teto)}`
        + ` (${teto.apresentacao}).${comparacao}`,
    ]
  })
}
