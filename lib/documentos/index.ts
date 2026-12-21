export {
  CATALOGO,
  ORDEM_FLUXO,
  REGRA_DA_DISPENSA,
  REGRA_MODALIDADE,
  agruparAnexos,
  anexosSob,
  anexosDoArquivo,
  documentosDaModalidade,
  ehDispensaPorValor,
  ehObrigatorio,
  orientacaoDosDocumentos,
  ordenar,
  pendencias,
  porSlug,
  artigoDo,
  doTipo,
  regraDe,
  totalSecoes,
} from "./catalogo"
export type { AnexoDoArquivo, GrupoDeDocumentos, MetaDocumento, RegraDocumental } from "./catalogo"
export { painelDaSecao, painelDoAssunto, secoesPorTipoBase } from "./secoes"
export { documentosDaBarra, segmentosDoQuadro } from "./progresso"
export type { SegmentoDoDocumento } from "./progresso"
