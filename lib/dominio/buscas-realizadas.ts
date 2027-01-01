import type { BuscaRealizada } from "@/lib/api/buscas-realizadas-client"
import { formatContagemBR } from "@/lib/format"

/**
 * As palavras das buscas realizadas (§199), as mesmas do anexo da Cotação: o que se vê na tela é o que sai no
 * documento.
 */

const NO_PNCP = "PNCP_INDEX"

const ESFERA = new Map([
  ["FEDERAL", "esfera federal"],
  ["STATE", "esfera estadual"],
  ["MUNICIPAL", "esfera municipal"],
])

const RECORTE = new Map([
  ["OWN", "só compras do próprio órgão"],
  ["REGISTRY", "só compras com Ata vigente"],
])

/** O que se procurou: o código do catálogo, ou as palavras entre aspas. */
export function criterioDaBusca({ base, catalogo, procurado }: BuscaRealizada): string {
  return base === NO_PNCP || catalogo === null
    ? `“${procurado}”`
    : `${catalogo === "MATERIAL" ? "código do material" : "código do serviço"} ${procurado}`
}

/** Os filtros da busca, sempre com a abrangência. O índice do PNCP guarda os estados carregados, e não o país. */
export function filtrosDaBusca({ base, catalogo, uf, esfera, recorte }: BuscaRealizada): string {
  return [
    uf !== null ? `UF ${uf}` : base === NO_PNCP ? "sem filtro de estado" : "todo o país",
    ESFERA.get(esfera ?? ""),
    base === NO_PNCP && catalogo !== null ? (catalogo === "MATERIAL" ? "só material" : "só serviço") : undefined,
    RECORTE.get(recorte ?? ""),
  ]
    .filter(Boolean)
    .join(", ")
}

/** O que voltou. */
export function resultadoDaBusca({ situacao, achados }: BuscaRealizada): string {
  if (situacao === "UNAVAILABLE") return "a fonte não respondeu"
  const precos = achados === 0 ? "nenhum preço" : achados === 1 ? "1 preço" : `${formatContagemBR(achados)} preços`
  return situacao === "PARTIAL" ? `resposta incompleta, com ${precos}` : precos
}
