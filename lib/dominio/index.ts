/**
 * Domínio do GeraDocs — funções puras, sem React, sem fetch, sem estado.
 *
 * Quando o back-end assumir cada módulo, estas regras passam a ser
 * **autoritativas no servidor**. A cópia daqui permanece apenas como
 * *affordance* de interface — habilitar botão, mostrar pendência, calcular
 * progresso — e nunca como fonte de verdade. Ver ADR §27.
 */

export * from "@/lib/dominio/completar-com-ia"
export * from "@/lib/dominio/conferencia"
export * from "@/lib/dominio/despacho"
export * from "@/lib/dominio/divisao"
export * from "@/lib/dominio/documento-externo"
export * from "@/lib/dominio/versoes-de-fora"
export * from "@/lib/dominio/outras-pecas"
export * from "@/lib/dominio/entidade"
export * from "@/lib/dominio/identidade"
export * from "@/lib/dominio/indicadores"
export * from "@/lib/dominio/leitura-da-imagem"
export * from "@/lib/dominio/leitura-da-manifestacao"
export * from "@/lib/dominio/manifestacao"
export * from "@/lib/dominio/necessidade"
export * from "@/lib/dominio/numeracao"
export * from "@/lib/dominio/paginacao"
export * from "@/lib/dominio/processo"
export * from "@/lib/dominio/processo-novo"
export * from "@/lib/dominio/proximo-passo"
export * from "@/lib/dominio/recorte-do-pdf"
export * from "@/lib/dominio/secoes"
export * from "@/lib/dominio/situacao"
export * from "@/lib/dominio/verificacao"
export * from "@/lib/dominio/versionamento"
export {
  MOTIVO_RETIFICACAO_EXPLICACAO,
  MOTIVO_RETIFICACAO_LABEL,
  foiRetificado,
  tituloComRotuloDeVersao,
} from "./versionamento"
export type { MotivoRetificacao, Retificacao } from "./versionamento"
export { corpoDoDocumento, numeroImpresso } from "./corpo"
export type { BlocoDoDocumento } from "./corpo"
export {
  dispensadasSemJustificativa,
  foiDispensada,
  paragrafoDeDispensa,
  statusAposDispensar,
} from "./secoes"
export { descreveAquisicao, houveTroca, impactoTrocaModalidade, motivoDaTrocaDeModalidade, rotuloDaModalidade } from "./modalidade"
export type { FormasDaTroca, ImpactoTrocaModalidade } from "./modalidade"
export * from "@/lib/dominio/leitura-dos-documentos"
