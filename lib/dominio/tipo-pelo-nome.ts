/**
 * O tipo de um arquivo do processo incorporado, pelo nome dele e por regras, sem IA (§219). O que o nome não diz, ou
 * diz de dois jeitos, fica para o título do documento, que a leitura acha, e por fim para a pessoa.
 */
import type { DestinoDoArquivo } from "@/lib/dominio/leitura-dos-documentos"
import type { TipoDocumento } from "@/lib/types"

/** O nome em palavras: sem acento, sem extensão, e com "TR_v2" e "TRv2" virando "tr v2". */
function palavras(nomeDoArquivo: string): string {
  const semExtensao = nomeDoArquivo.replace(/\.[^.]+$/, "")
  return ` ${semExtensao
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\b(dfd|etp|tr)(v?\d)/g, "$1 $2")
    .trim()} `
}

/** A peça que fala de um documento ("parecer sobre o edital") é a peça, e não o documento. */
const PECA =
  / (parecer(es)?|despachos?|certid(ao|oes)|publicac(ao|oes)|extratos?|diario oficial|dou|doe|comprovantes?|notas? de empenho|impugnac(ao|oes)) /

/** Também é peça, mas a palavra aparece em nome de documento ("TR Recursos Humanos"): só vale sozinha. */
const PECA_SEM_DOCUMENTO = / (portarias?|oficios?|memorandos?|atas?|recursos?|propostas?|checklist) /

const DOCUMENTOS: readonly (readonly [Exclude<DestinoDoArquivo, "Outras">, RegExp])[] = [
  ["DFD", / (dfds?|formalizacao d[ae] demandas?) /],
  ["ETP", / (etps?|estudos? tecnicos?( preliminar(es)?)?) /],
  ["TR", / (tr|termos? de referencia|projeto basico) /],
  ["Cotação", / (cotac(ao|oes)|pesquisas? de (preco|precos|mercado)|mapa (comparativo|de precos)) /],
  ["Mapa", / ((mapa|matriz|analise|gerenciamento) de riscos?) /],
  ["Aviso", / (avisos? d[ae] (dispensa|contratacao|licitacao)|aviso) /],
  ["Edital", / (edital|editais) /],
  ["Contrato", / (minuta (do |de )?contrato|contratos?) /],
] satisfies readonly (readonly [TipoDocumento | "DFD", RegExp])[]

/** O "contrato social" é da empresa, e não da contratação. */
const DA_EMPRESA = / contrato social /

/** Para onde o nome manda o arquivo; nulo quando não dá para dizer. */
export function tipoPeloNome(nomeDoArquivo: string): DestinoDoArquivo | null {
  const nome = palavras(nomeDoArquivo)
  if (PECA.test(nome) || DA_EMPRESA.test(nome)) return "Outras"
  const achados = DOCUMENTOS.filter(([, regra]) => regra.test(nome)).map(([tipo]) => tipo)
  if (achados.length === 0 && PECA_SEM_DOCUMENTO.test(nome)) return "Outras"
  const [unico = null, ...outros] = achados
  return outros.length === 0 ? unico : null
}
