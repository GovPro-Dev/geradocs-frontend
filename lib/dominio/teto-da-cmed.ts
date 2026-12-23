import type { ConferenciaDaPesquisa, DadosDoTeto, TetoDaCmed } from "@/lib/api/conferencia-da-pesquisa-client"
import { unidadesNaEmbalagem } from "@/lib/dominio/apresentacao-do-medicamento"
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
  if (preco <= 0) return "Informe o PMVG da embalagem."
  if (preco > MAIOR_PRECO) return "O PMVG passa de R$ 999.999.999,99. Confira as casas decimais."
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

/**
 * Por que o teto não se compara com o preço apurado (§183), ou nulo quando se compara. O servidor da API divide a
 * embalagem pelas unidades informadas sem olhar a unidade do item: a caixa pedida por caixa seria comparada com
 * o teto de um comprimido. Na dúvida a tela não acusa.
 */
export function motivoSemComparacao(
  teto: Pick<TetoDaCmed, "apresentacao" | "unidadesPorEmbalagem">,
  unidadeDoItem = "",
): string | null {
  const informadas = teto.unidadesPorEmbalagem
  const naEmbalagem = unidadesNaEmbalagem(teto.apresentacao, unidadeDoItem, informadas)
  if (naEmbalagem === null) return null
  const pedido = `o item é pedido por ${unidadeDoItem.trim()}`
  if (naEmbalagem.tipo === "outra-embalagem") {
    return `${pedido}, e a apresentação traz ${formatContagemBR(naEmbalagem.naLista)} unidades na embalagem.`
  }
  if (naEmbalagem.quantas === informadas) return null
  return naEmbalagem.porRecipiente && naEmbalagem.quantas < informadas
    ? `${pedido}, e o teto está dividido pelas ${formatContagemBR(informadas)} unidades da embalagem.`
    : `a quantidade na apresentação não bate com a de unidades na embalagem, que é ${formatContagemBR(informadas)}.`
}

/**
 * A conferência com o achado do teto dito com verdade: onde a comparação não vale, a mensagem deixa de afirmar
 * que o preço passa. O achado fica, com o campo da justificativa: quem sabe que está certo justifica e segue.
 */
export function mensagensDoTeto(
  conferencia: ConferenciaDaPesquisa,
  itens: readonly { itemId: string; unidade: string }[],
): ConferenciaDaPesquisa {
  return {
    ...conferencia,
    achados: conferencia.achados.map((achado) => {
      if (achado.regra !== "ABOVE_CMED_CEILING") return achado
      const teto = conferencia.tetos.find((candidato) => candidato.itemId === achado.itemId)
      const motivo =
        teto && motivoSemComparacao(teto, itens.find((candidato) => candidato.itemId === achado.itemId)?.unidade)
      return motivo
        ? {
            ...achado,
            mensagem:
              `Não foi possível comparar o preço apurado com o teto da CMED: ${motivo} Corrija o teto ou justifique.`,
          }
        : achado
    }),
  }
}

const comPonto = (texto: string) => (/[.!?]$/.test(texto.trim()) ? texto.trim() : `${texto.trim()}.`)

/**
 * As linhas do teto na memória de cálculo: o teto de cada item e a comparação que o servidor da API fez. Onde a
 * unidade não deixa comparar, a linha diz isso no lugar da comparação. Com o achado do teto, vai a justificativa
 * gravada, ou o pedido dela entre colchetes: a versão final a exige nos dois casos.
 */
export function linhasDoTeto(
  itens: readonly { itemId: string; descricao: string; unidade: string; precoUnitario: number | null }[],
  conferencia: ConferenciaDaPesquisa | undefined,
): string[] {
  if (!conferencia) return []
  return conferencia.tetos.flatMap((teto) => {
    const item = itens.find((candidato) => candidato.itemId === teto.itemId)
    if (!item) return []
    const acima = temAchado(conferencia, "ABOVE_CMED_CEILING", teto.itemId)
    const justificativa = justificativaDaRegra(conferencia, "ABOVE_CMED_CEILING", teto.itemId)
    const semComparar = motivoSemComparacao(teto, item.unidade)
    const comparar = () => {
      if (item.precoUnitario === null && !acima) return ""
      const comparacao =
        semComparar !== null
          ? ` Não foi possível comparar com o preço apurado: ${semComparar}`
          : acima
            ? " O preço apurado passa do teto."
            : " O preço apurado não passa do teto."
      if (!acima) return comparacao
      if (justificativa !== null) return `${comparacao} Justificativa: ${comPonto(justificativa)}`
      return semComparar !== null
        ? `${comparacao} [Corrigir o teto da CMED, ou justificar o preço.]`
        : " [Justificar o preço apurado acima do teto da CMED, ou rever os preços.]"
    }
    return [
      `${item.descricao}: teto de preço da CMED para compra pública (PMVG) de ${fraseDoTeto(teto)}`
        + ` (${teto.apresentacao}).${comparar()}`,
    ]
  })
}
