import type { CampoLido, EstadoDaLeitura, OpcaoLida, SugestoesDosDados, ValoresDosCampos } from "@/lib/dominio/leitura-dos-documentos"
import { CAMPOS_LIDOS } from "@/lib/dominio/leitura-dos-documentos"
import type { PecaNoAssistente } from "@/lib/dominio/outras-pecas"
import { problemaNaDescricao, problemaNoNumeroNoOrgao, problemaNoObjetoDaDemanda } from "@/lib/dominio/processo"
import type { VersoesPorTipo } from "@/lib/dominio/versoes-de-fora"
import { formatBRL, formatNumeroBR } from "@/lib/format"
import { NATUREZA_DO_OBJETO, type EspecieDaPeca, type NaturezaDoObjeto, type TipoDocumento } from "@/lib/types"

/**
 * "Completar com IA" nos Dados do Processo da incorporação (ADR-144 do
 * back-end, §161): o texto que a leitura por regras devolveu vai à IA, que
 * sugere só os campos ainda vazios. A IA nunca escreve por cima do que a
 * pessoa digitou nem do que a leitura achou; cada sugestão vem com a origem e
 * o trecho, e o servidor já conferiu que o trecho está no documento.
 */

/** Como a tela diz cada campo, na lista do envio e no resultado. */
export const ROTULO_DO_CAMPO: Record<CampoLido, string> = {
  secretaria: "Secretaria Requisitante",
  objeto: "Descrição do Processo",
  numeroNoOrgao: "Número do Processo no Órgão",
  objetoDemanda: "Objeto da Demanda",
  naturezaDoObjeto: "Natureza do Objeto",
  valorRef: "Valor de Referência Estimado",
  fundamento: "Fundamento Legal",
}

/** Um arquivo lido, como vai ao servidor: ele ordena, mascara e corta. */
export type FonteDaIa =
  | { lista: "Tipo"; tipo: TipoDocumento; revisao: number; vigente: boolean; nome: string; texto: string }
  | { lista: "DFD"; nome: string; texto: string }
  | { lista: "Outras"; especie: EspecieDaPeca; nome: string; texto: string }

/**
 * Os arquivos já lidos, nas três listas. O PDF sem texto vai com o texto
 * vazio, e a prévia diz que ele não vai; o que ainda está lendo, falhou ou
 * não é legível fica fora.
 */
export function fontesDaIa(
  versoes: VersoesPorTipo,
  dfds: Array<{ id: string; arquivo: { name: string } }>,
  outras: Array<Pick<PecaNoAssistente, "id" | "arquivo" | "especie" | "nome">>,
  leituras: Record<string, EstadoDaLeitura | undefined>,
): FonteDaIa[] {
  const texto = (id: string): string | null => {
    const estado = leituras[id]
    if (estado?.estado !== "lido") return null
    return estado.leitura.textoDisponivel ? estado.leitura.texto : ""
  }
  const fontes: FonteDaIa[] = []
  for (const [tipo, lista] of Object.entries(versoes) as Array<[TipoDocumento, NonNullable<VersoesPorTipo[TipoDocumento]>]>) {
    lista.forEach((versao, i) => {
      const lido = texto(versao.id)
      if (lido === null) return
      fontes.push({ lista: "Tipo", tipo, revisao: i + 1, vigente: i === lista.length - 1, nome: versao.arquivo.name, texto: lido })
    })
  }
  for (const dfd of dfds) {
    const lido = texto(dfd.id)
    if (lido !== null) fontes.push({ lista: "DFD", nome: dfd.arquivo.name, texto: lido })
  }
  for (const peca of outras) {
    const lido = texto(peca.id)
    if (lido !== null) fontes.push({ lista: "Outras", especie: peca.especie, nome: peca.nome.trim() || peca.arquivo.name, texto: lido })
  }
  return fontes
}

/** Se há texto que a IA possa ler: só a versão vigente de cada tipo vai. */
export function temTextoParaIa(fontes: FonteDaIa[]): boolean {
  return fontes.some((fonte) => (fonte.lista !== "Tipo" || fonte.vigente) && fonte.texto.trim() !== "")
}

/** Os campos vazios, na ordem da tela: só eles vão à IA. */
export function camposVazios(valores: ValoresDosCampos): CampoLido[] {
  return CAMPOS_LIDOS.filter((campo) => valores[campo].trim() === "")
}

/** O que vai em cada arquivo, como a prévia do servidor diz. */
export type EnvioDoArquivo = "inteiro" | "cortado" | "fora" | "anterior" | "sem-texto"

export interface PreviaDoCompletar {
  arquivos: Array<{ origem: string; envio: EnvioDoArquivo; caracteres: number }>
  caracteres: number
  mascarados: Array<{ marcador: string; quantidade: number }>
  /** Os documentos que dizem que o orçamento é sigiloso, com o trecho. */
  sigilosos: Array<{ origem: string; trecho: string }>
}

/** Uma sugestão como o servidor a devolve, já com o campo da tela. */
export interface SugestaoDaIa {
  campo: CampoLido
  /** A secretaria pelo id, a natureza pelo código, o valor com ponto decimal. */
  valor: string
  exibicao: string
  origem: string
  trecho: string
}

export interface ResultadoDoCompletar extends PreviaDoCompletar {
  leitura: string
  sugestoes: SugestaoDaIa[]
  faltaram: CampoLido[]
  /** Os campos em que os documentos divergem: a IA não escolhe, e a pessoa decide entre os valores. */
  divergencias: DivergenciaDaIa[]
}

export interface DivergenciaDaIa {
  campo: CampoLido
  opcoes: Array<{ valor: string; origem: string; trecho: string }>
}

const NATUREZAS = Object.keys(NATUREZA_DO_OBJETO) as NaturezaDoObjeto[]

/** A sugestão como o campo a guarda; o que o campo recusaria não é sugerido. */
function opcaoDaIa(sugestao: SugestaoDaIa): OpcaoLida | null {
  const origem = `Sugerido pela IA · ${sugestao.origem}`
  const base = { origem, trecho: sugestao.trecho, ia: true }
  const texto = sugestao.valor.trim()
  switch (sugestao.campo) {
    case "secretaria":
      return texto ? { ...base, valor: texto, exibicao: sugestao.exibicao } : null
    case "objeto":
      return problemaNaDescricao(texto) === null ? { ...base, valor: texto, exibicao: texto } : null
    case "objetoDemanda":
      return texto && problemaNoObjetoDaDemanda(texto) === null ? { ...base, valor: texto, exibicao: texto } : null
    case "numeroNoOrgao":
      return texto && problemaNoNumeroNoOrgao(texto) === null ? { ...base, valor: texto, exibicao: texto } : null
    case "naturezaDoObjeto":
      return NATUREZAS.includes(texto as NaturezaDoObjeto)
        ? { ...base, valor: texto, exibicao: NATUREZA_DO_OBJETO[texto as NaturezaDoObjeto] }
        : null
    case "valorRef": {
      const numero = /^\d+(\.\d{1,2})?$/.test(texto) ? Number(texto) : 0
      return numero > 0 ? { ...base, valor: formatNumeroBR(numero), exibicao: formatBRL(numero) } : null
    }
    case "fundamento":
      return texto ? { ...base, valor: texto, exibicao: texto } : null
  }
}

/** As sugestões da IA por campo, uma por campo. */
export function opcoesDaIa(sugestoes: SugestaoDaIa[]): SugestoesDosDados {
  const opcoes: SugestoesDosDados = {}
  for (const sugestao of sugestoes) {
    if (opcoes[sugestao.campo]) continue
    const opcao = opcaoDaIa(sugestao)
    if (opcao) opcoes[sugestao.campo] = [opcao]
  }
  return opcoes
}

/** Os valores de cada campo em que os documentos divergem: entram na lista, e nenhum preenche o campo sozinho. */
export function opcoesDasDivergencias(
  divergencias: DivergenciaDaIa[],
  secretarias: ReadonlyArray<{ id: string; nome: string }>,
): SugestoesDosDados {
  const opcoes: SugestoesDosDados = {}
  for (const { campo, opcoes: valores } of divergencias) {
    const validas = valores.flatMap((opcao) => {
      const exibicao = campo === "secretaria" ? secretarias.find((s) => s.id === opcao.valor)?.nome : opcao.valor
      const lida = exibicao === undefined ? null : opcaoDaIa({ campo, exibicao, ...opcao })
      return lida ? [lida] : []
    })
    if (validas.length > 0) opcoes[campo] = validas
  }
  return opcoes
}

const chave = (valor: string) => valor.trim().replace(/\s+/g, " ").replace(/\.$/, "").toLowerCase()

/** As lidas primeiro; a da IA vem embaixo, se diz outra coisa. */
export function juntarSugestoes(lidas: SugestoesDosDados, daIa: SugestoesDosDados): SugestoesDosDados {
  const juntas: SugestoesDosDados = { ...lidas }
  for (const campo of CAMPOS_LIDOS) {
    const novas = (daIa[campo] ?? []).filter(
      (opcao) => !(lidas[campo] ?? []).some((lida) => chave(lida.valor) === chave(opcao.valor)),
    )
    if (novas.length > 0) juntas[campo] = [...(lidas[campo] ?? []), ...novas]
  }
  return juntas
}

/**
 * Leva as sugestões da IA só aos campos ainda vazios.
 *
 * @return os campos que mudam, que são os que a IA escreveu
 */
export function aplicarDaIa(atuais: ValoresDosCampos, daIa: SugestoesDosDados): Partial<ValoresDosCampos> {
  const escritos: Partial<ValoresDosCampos> = {}
  for (const campo of CAMPOS_LIDOS) {
    const opcao = daIa[campo]?.[0]
    if (opcao && atuais[campo].trim() === "") escritos[campo] = opcao.valor
  }
  return escritos
}

/** Os campos que ainda estão com o valor que a IA escreveu: é o que o processo registra. */
export function camposQueFicaram(atuais: ValoresDosCampos, escritosPelaIa: Partial<ValoresDosCampos>): CampoLido[] {
  return CAMPOS_LIDOS.filter((campo) => {
    const escrito = escritosPelaIa[campo]
    return escrito !== undefined && chave(atuais[campo]) === chave(escrito)
  })
}

/** "A IA sugeriu 3 de 5 campos." */
export function resumoDoCompletar(sugeridos: number, pedidos: number): string {
  if (sugeridos === 0) return "A IA não achou nos documentos nada que confira para os campos vazios."
  return pedidos === 1
    ? "A IA sugeriu o campo vazio. Confira com a origem e o trecho."
    : `A IA sugeriu ${sugeridos} de ${pedidos} campos vazios. Confira cada um com a origem e o trecho.`
}
