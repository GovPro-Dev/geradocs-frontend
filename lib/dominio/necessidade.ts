import type { TipoDaDemanda } from "@/lib/api/enquadramento-client"
import { DESCRICAO_MAX } from "@/lib/dominio/processo"
import { formatNumeroBR } from "@/lib/format"
import type { NaturezaDoObjeto } from "@/lib/types"

/** O que a necessidade escrita já preenche na Identificação (decisão 214). Na dúvida, o campo fica vazio. */

/** Serviço que costuma ter empregados à disposição do órgão: a natureza muda a minuta, e quem diz é o servidor. */
const PODE_TER_MAO_DE_OBRA_DEDICADA =
  /limpeza|faxin|conserva[çc][ãa]o|vigil[âa]n|vigia|seguran[çc]a|porteir|portaria|recep[çc]|copeir|motorista|zelador|jardin|m[ãa]o\s+de\s+obra|terceiriza/i

/** A natureza do objeto que o tipo da demanda já diz; vazia quando depende de uma escolha. */
export function naturezaDaNecessidade(tipo: TipoDaDemanda | undefined, texto: string): NaturezaDoObjeto | "" {
  switch (tipo) {
    case "PURCHASE":
      return "GOODS"
    case "WORKS":
    case "ENGINEERING_SERVICE":
      return "WORKS_AND_ENGINEERING"
    case "SERVICE":
      return PODE_TER_MAO_DE_OBRA_DEDICADA.test(texto) ? "" : "SERVICES"
    default:
      return ""
  }
}

/** A descrição do processo: a necessidade numa linha só, cortada no fim de uma palavra quando passa do limite. */
export function descricaoDaNecessidade(texto: string): string {
  const linha = texto.trim().replace(/\s+/g, " ")
  if (linha.length <= DESCRICAO_MAX) return linha
  return linha.slice(0, DESCRICAO_MAX + 1).replace(/\s+\S*$/, "").slice(0, DESCRICAO_MAX)
}

const VALOR = /R\$\s*(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?(?!\d)(?:\s*(mil|milh[ãa]o|milh[õo]es)(?!\p{L}))?/giu
const NAO_E_O_TOTAL = /\bcada\b|unit[áa]ri|unidade|mensa(?:l|is)|por\s+(?:m[êe]s|ano|dia|hora|pessoa|litro|quilo|metro)|ao\s+m[êe]s/i

/** O valor estimado, quando o texto diz um só e ele é o total; vazio nos outros casos. */
export function valorDaNecessidade(texto: string): string {
  const achados = [...texto.matchAll(VALOR)]
  const achado = achados[0]
  if (!achado || achados.length > 1 || NAO_E_O_TOTAL.test(texto)) return ""
  const [, inteiro = "", centavos = "", escala = ""] = achado
  const numero = Number(`${inteiro.replaceAll(".", "")}.${centavos || "0"}`)
  const vezes = escala === "" ? 1 : escala.toLowerCase() === "mil" ? 1_000 : 1_000_000
  return numero === 0 ? "" : formatNumeroBR(numero * vezes)
}
