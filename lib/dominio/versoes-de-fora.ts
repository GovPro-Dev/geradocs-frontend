import { ordenar } from "@/lib/documentos"
import { dataBrasiliaISO } from "@/lib/format"
import type { TipoDocumento } from "@/lib/types"
import { problemaNoArquivoExterno, problemaNoRascunhoExterno } from "@/lib/dominio/documento-externo"

/**
 * Os documentos do processo incorporado, como o assistente os junta antes de
 * enviar (§154). Cada tipo aceita vários arquivos: cada um é uma revisão da
 * versão 0, na ordem que a pessoa define, e a última é a vigente. O DFD é à
 * parte: cada arquivo vira um DFD do processo (ADR-037 do back-end).
 */

/** O arquivo como a regra o lê: o nome e o tamanho bastam. */
export interface ArquivoEscolhido {
  name: string
  size: number
}

/** Um arquivo de fora na lista de um tipo, com os dados opcionais dele. */
export interface VersaoNoAssistente<A extends ArquivoEscolhido = ArquivoEscolhido> {
  /** Só da tela: identifica a linha enquanto ela sobe e desce na lista. */
  id: string
  arquivo: A
  autor: string
  /** `AAAA-MM-DD` quando completa; o texto mascarado enquanto se digita. */
  datadoEm: string
  peca: string
}

/** As versões de cada tipo, da mais antiga à vigente. */
export type VersoesPorTipo<A extends ArquivoEscolhido = ArquivoEscolhido> = Partial<
  Record<TipoDocumento, Array<VersaoNoAssistente<A>>>
>

const DATA_COMPLETA = /^\d{4}-\d{2}-\d{2}$/

function datada(versao: { datadoEm: string }): boolean {
  return DATA_COMPLETA.test(versao.datadoEm)
}

/**
 * As datas informadas contradizem a ordem? Só as completas contam: a linha sem
 * data não diz nada sobre a ordem, e não trava. É aviso, e não regra: a pessoa
 * pode saber que o documento de data mais antiga entrou depois nos autos.
 */
export function datasContradizemAOrdem(versoes: Array<{ datadoEm: string }>): boolean {
  const datas = versoes.filter(datada).map((versao) => versao.datadoEm)
  return datas.some((data, i) => i > 0 && data < (datas[i - 1] as string))
}

/**
 * Põe as versões datadas em ordem de data, nos lugares que elas já ocupam; as
 * sem data ficam onde estão. Datas iguais mantêm a ordem que tinham.
 */
export function ordenarPelaData<T extends { datadoEm: string }>(versoes: T[]): T[] {
  const lugares = versoes.flatMap((versao, i) => (datada(versao) ? [i] : []))
  const emOrdem = lugares
    .map((i) => versoes[i] as T)
    .sort((a, b) => (a.datadoEm < b.datadoEm ? -1 : a.datadoEm > b.datadoEm ? 1 : 0))
  const resultado = [...versoes]
  lugares.forEach((lugar, k) => {
    resultado[lugar] = emOrdem[k] as T
  })
  return resultado
}

/** Troca a versão de lugar com a vizinha; fora da lista, nada muda. */
export function moverVersao<T>(versoes: T[], indice: number, deslocamento: -1 | 1): T[] {
  const destino = indice + deslocamento
  if (indice < 0 || indice >= versoes.length || destino < 0 || destino >= versoes.length) return versoes
  const resultado = [...versoes]
  resultado[indice] = versoes[destino] as T
  resultado[destino] = versoes[indice] as T
  return resultado
}

/** O mesmo arquivo pelo nome e pelo tamanho: é o que a tela sabe antes de enviar. */
function mesmoArquivo(a: ArquivoEscolhido, b: ArquivoEscolhido): boolean {
  return a.name === b.name && a.size === b.size
}

/** O arquivo já está na lista deste tipo? Duas vezes no mesmo tipo seriam duas revisões iguais. */
export function arquivoJaNaLista(versoes: Array<{ arquivo: ArquivoEscolhido }>, arquivo: ArquivoEscolhido): boolean {
  return versoes.some((versao) => mesmoArquivo(versao.arquivo, arquivo))
}

/**
 * O outro tipo que já tem o mesmo arquivo, para avisar. Não barra: o mesmo PDF
 * pode ser, de fato, o ETP e o TR de um processo que juntou os dois.
 */
export function tipoComOMesmoArquivo(
  porTipo: VersoesPorTipo,
  tipoAtual: TipoDocumento,
  arquivo: ArquivoEscolhido,
): TipoDocumento | null {
  const outro = ordenar(Object.keys(porTipo) as TipoDocumento[]).find(
    (tipo) => tipo !== tipoAtual && arquivoJaNaLista(porTipo[tipo] ?? [], arquivo),
  )
  return outro ?? null
}

/** O primeiro problema entre as versões de um tipo, ou `null`; cada uma segue a regra da versão 0. */
export function problemaNasVersoes(
  versoes: Array<VersaoNoAssistente>,
  hoje: string = dataBrasiliaISO(),
): string | null {
  for (const versao of versoes) {
    const problema = problemaNoRascunhoExterno(versao, hoje)
    if (problema) return problema
  }
  return null
}

/** Os tipos com ao menos um arquivo, na ordem do fluxo. */
export function tiposComArquivo(porTipo: VersoesPorTipo): TipoDocumento[] {
  return ordenar((Object.keys(porTipo) as TipoDocumento[]).filter((tipo) => (porTipo[tipo]?.length ?? 0) > 0))
}

/**
 * Os tamanhos que contam no teto do órgão: todas as versões de todos os tipos.
 * O arquivo que não passa nas outras regras fica fora, porque já tem o aviso
 * dele; o DFD não entra, porque não é documento de fora (ADR-106 do back-end).
 */
export function tamanhosDasVersoes(porTipo: VersoesPorTipo): number[] {
  return tiposComArquivo(porTipo).flatMap((tipo) =>
    (porTipo[tipo] as VersaoNoAssistente[]).flatMap((versao) =>
      problemaNoArquivoExterno(versao.arquivo) === null ? [versao.arquivo.size] : [],
    ),
  )
}

/**
 * Os documentos do processo: os obrigatórios da modalidade vigente, os
 * opcionais marcados dela e todo tipo com arquivo, de qualquer modalidade.
 * O tipo de fora da vigente só entra com arquivo.
 */
export function documentosDoIncorporado({
  obrigatorios,
  opcionaisMarcados,
  cabiveis,
  porTipo,
}: {
  obrigatorios: TipoDocumento[]
  opcionaisMarcados: TipoDocumento[]
  cabiveis: TipoDocumento[]
  porTipo: VersoesPorTipo
}): TipoDocumento[] {
  const tipos = new Set<TipoDocumento>([
    ...obrigatorios,
    ...opcionaisMarcados.filter((tipo) => cabiveis.includes(tipo)),
    ...tiposComArquivo(porTipo),
  ])
  return ordenar([...tipos])
}

/** O DFD aceita PDF, DOCX e DOC, até 10 MB, como o servidor (ADR-042 do back-end). */
export const TAMANHO_MAXIMO_DO_DFD = 10 * 1024 * 1024

const EXTENSAO_DO_DFD = /\.(pdf|docx|doc)$/i

/** O que impede o arquivo de virar um DFD do processo, ou `null`. */
export function problemaNoArquivoDoDfd(arquivo: ArquivoEscolhido): string | null {
  if (!EXTENSAO_DO_DFD.test(arquivo.name)) return "O DFD precisa ser PDF, DOCX ou DOC."
  if (arquivo.size === 0) return "O DFD está vazio."
  if (arquivo.size > TAMANHO_MAXIMO_DO_DFD) return "O DFD precisa ter no máximo 10 MB."
  return null
}

/** O que falta enviar de um tipo, na ordem: o primeiro é o que falhou, quando há motivo. */
export interface PendenciaDoEnvio {
  nomes: string[]
  /** A recusa do servidor para o primeiro nome; sem motivo, o envio nem chegou a ele. */
  motivo?: string
}

/** Uma lista do envio da incorporação: os DFDs, as versões de um tipo, ou as outras peças dos autos. */
export type ChaveDoEnvio = TipoDocumento | "DFD" | "Outras"

/** As pendências por tipo, e o DFD e as outras peças à parte. */
export type PendenciasDoEnvio = Partial<Record<ChaveDoEnvio, PendenciaDoEnvio>>

/**
 * O que ainda falta enviar, a partir de quantos de cada lista já subiram.
 *
 * @param enviados quantos de cada lista já subiram, do começo dela
 * @param falhas   a recusa de cada lista que parou
 */
export function pendenciasDoEnvio(
  listas: Partial<Record<ChaveDoEnvio, Array<{ name: string }>>>,
  enviados: Partial<Record<ChaveDoEnvio, number>>,
  falhas: Partial<Record<ChaveDoEnvio, string>> = {},
): PendenciasDoEnvio {
  const pendencias: PendenciasDoEnvio = {}
  for (const chave of Object.keys(listas) as ChaveDoEnvio[]) {
    const nomes = (listas[chave] ?? []).slice(enviados[chave] ?? 0).map((arquivo) => arquivo.name)
    if (nomes.length === 0) continue
    const motivo = falhas[chave]
    pendencias[chave] = motivo ? { nomes, motivo } : { nomes }
  }
  return pendencias
}
