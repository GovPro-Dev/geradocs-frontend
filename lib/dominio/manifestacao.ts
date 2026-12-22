import { problemaNaDataDigitada } from "@/lib/calendario"
import { dataBrasiliaISO } from "@/lib/format"
import { LEI_14133_PUBLICADA } from "@/lib/dominio/processo"
import type {
  ApontamentoInput,
  AtendimentoInput,
  DadosDaManifestacao,
  FormaDeAtendimento,
  Manifestacao,
  SituacaoDoApontamento,
  TipoDeManifestacao,
} from "@/lib/types"

/**
 * A manifestação e os apontamentos dela (ADR-111 do back-end): as mesmas
 * regras do servidor, para a tela avisar antes de enviar. Quem decide continua
 * sendo o servidor, que confere o trecho no texto guardado.
 */

/** Na ordem em que a tela oferece: os mais comuns primeiro. */
export const TIPOS_DE_MANIFESTACAO: ReadonlyArray<{ codigo: TipoDeManifestacao; rotulo: string }> = [
  { codigo: "LEGAL_OPINION", rotulo: "Parecer jurídico" },
  { codigo: "TECHNICAL_OPINION", rotulo: "Parecer técnico" },
  { codigo: "ORDER", rotulo: "Despacho" },
  { codigo: "AUTHORITY_DECISION", rotulo: "Homologação ou decisão da autoridade" },
  { codigo: "INTERNAL_CONTROL_NOTE", rotulo: "Nota do controle interno" },
  { codigo: "CHALLENGE", rotulo: "Impugnação" },
  { codigo: "CLARIFICATION_REQUEST", rotulo: "Pedido de esclarecimento" },
  { codigo: "CHALLENGE_RESPONSE", rotulo: "Resposta a impugnação" },
  { codigo: "DEPARTMENT_LETTER", rotulo: "Ofício de secretaria" },
  { codigo: "OTHER", rotulo: "Outro" },
]

/** A forma decide a situação; duas pedem a nota (ADR-111 do back-end). */
export const FORMAS_DE_ATENDIMENTO: ReadonlyArray<{
  codigo: FormaDeAtendimento
  rotulo: string
  situacao: Exclude<SituacaoDoApontamento, "aberto">
  pedeNota: boolean
}> = [
  { codigo: "DOCUMENT_RECTIFICATION", rotulo: "Retificação do documento", situacao: "atendido", pedeNota: false },
  { codigo: "DOCUMENT_ATTACHMENT", rotulo: "Juntada de documento", situacao: "atendido", pedeNota: false },
  { codigo: "ACTION_BEFORE_SIGNATURE", rotulo: "Providência antes da assinatura", situacao: "atendido", pedeNota: false },
  { codigo: "PARTIAL_COMPLIANCE", rotulo: "Cumprimento parcial", situacao: "atendido", pedeNota: true },
  {
    codigo: "NOT_APPLICABLE_JUSTIFICATION",
    rotulo: "Justificativa de não aplicação",
    situacao: "nao_acolhido",
    pedeNota: true,
  },
]

export const EMISSOR_MAXIMO = 200
export const NUMERO_MAXIMO = 60
export const PECA_MAXIMA = 40
export const RESUMO_MAXIMO = 500
export const TRECHO_MINIMO = 12
export const TRECHO_MAXIMO = 2000
export const NOTA_MAXIMA = 4000
export const TRANSCRICAO_MAXIMA = 200_000
export const MOTIVO_DA_EXCLUSAO_MAXIMO = 1000

export const DADOS_DA_MANIFESTACAO_VAZIOS: DadosDaManifestacao = {
  tipo: "LEGAL_OPINION",
  emissor: "",
  numeroDoEmissor: "",
  protocolo: "",
  emitidaEm: "",
  peca: "",
}

/** O primeiro problema dos dados, ou `null` quando podem subir. */
export function problemaNosDadosDaManifestacao(
  dados: DadosDaManifestacao,
  hoje: string = dataBrasiliaISO(),
): string | null {
  const emissor = dados.emissor.trim()
  if (emissor === "") return "Informe o órgão ou a unidade que emitiu a manifestação."
  if (emissor.length > EMISSOR_MAXIMO) return `O emissor precisa ter no máximo ${EMISSOR_MAXIMO} caracteres.`
  if (dados.numeroDoEmissor.trim().length > NUMERO_MAXIMO) {
    return `O número do emissor precisa ter no máximo ${NUMERO_MAXIMO} caracteres.`
  }
  if (dados.protocolo.trim().length > NUMERO_MAXIMO) {
    return `O número do protocolo precisa ter no máximo ${NUMERO_MAXIMO} caracteres.`
  }
  if (dados.peca.trim().length > PECA_MAXIMA) return `A peça ou as folhas precisam ter no máximo ${PECA_MAXIMA} caracteres.`
  const formato = problemaNaDataDigitada(dados.emitidaEm)
  if (formato) return formato
  if (dados.emitidaEm !== "" && dados.emitidaEm < LEI_14133_PUBLICADA) {
    return "A data da manifestação não pode ser anterior a 01/04/2021, quando a Lei 14.133 entrou em vigor."
  }
  if (dados.emitidaEm > hoje) return "A data da manifestação não pode ser futura."
  return null
}

/**
 * O texto com cada sequência de espaços e quebras virando um espaço, aparado:
 * a mesma conferência do servidor, que não deixa a quebra de linha do PDF
 * recusar o trecho copiado. Letra e pontuação ficam como estão.
 */
export function normalizarTrecho(texto: string): string {
  return texto.replace(/\s+/g, " ").trim()
}

/** O trecho está no texto da manifestação, do jeito que o servidor confere? */
export function trechoEstaNoTexto(trecho: string, texto: string): boolean {
  const procurado = normalizarTrecho(trecho)
  return procurado !== "" && normalizarTrecho(texto).includes(procurado)
}

/**
 * O primeiro problema do apontamento, ou `null` quando pode subir.
 *
 * @param texto o texto da revisão vigente; sem ele, o trecho só é conferido no servidor
 */
export function problemaNoApontamento(apontamento: ApontamentoInput, texto?: string): string | null {
  const resumo = apontamento.resumo.trim()
  if (resumo === "") return "Informe o resumo do apontamento."
  if (resumo.length > RESUMO_MAXIMO) return `O resumo precisa ter no máximo ${RESUMO_MAXIMO} caracteres.`
  const trecho = apontamento.trecho.trim()
  if (normalizarTrecho(trecho).length < TRECHO_MINIMO || trecho.length > TRECHO_MAXIMO) {
    return `Copie o trecho da manifestação, com ${TRECHO_MINIMO} a ${TRECHO_MAXIMO} caracteres.`
  }
  if (texto !== undefined && !trechoEstaNoTexto(trecho, texto)) {
    return "O trecho não está no texto da manifestação. Copie o trecho exatamente como está nela."
  }
  if (apontamento.pagina !== null && (!Number.isInteger(apontamento.pagina) || apontamento.pagina < 1)) {
    return "A página começa em 1."
  }
  if (apontamento.secaoAlvo !== null && apontamento.documentoAlvo === null) return "Escolha o documento antes da seção."
  return null
}

/**
 * O primeiro problema do atendimento, ou `null` quando pode subir.
 *
 * @param temDocumentoAlvo o apontamento tem documento alvo: só então a versão que atendeu vale
 */
export function problemaNoAtendimento(atendimento: AtendimentoInput, temDocumentoAlvo: boolean): string | null {
  const nota = atendimento.nota.trim()
  if (nota === "" && atendimento.forma === "NOT_APPLICABLE_JUSTIFICATION") {
    return "Informe por que o apontamento não se aplica."
  }
  if (nota === "" && atendimento.forma === "PARTIAL_COMPLIANCE") return "Informe o que ficou de fora e por quê."
  if (nota.length > NOTA_MAXIMA) return `A nota precisa ter no máximo ${NOTA_MAXIMA} caracteres.`
  const versao = atendimento.versaoQueAtendeu
  if (versao === null) return null
  if (atendimento.forma !== "DOCUMENT_RECTIFICATION") {
    return "A versão que atendeu só vale para a retificação do documento."
  }
  if (!temDocumentoAlvo) return "Escolha o documento do apontamento antes da versão que atendeu."
  if (!Number.isInteger(versao) || versao < 1) return "A versão do documento começa em 1."
  return null
}

/** A transcrição cabe no servidor? */
export function problemaNaTranscricao(transcricao: string): string | null {
  const aparada = transcricao.trim()
  return aparada === "" || aparada.length > TRANSCRICAO_MAXIMA
    ? "Cole o texto da manifestação, com até 200.000 caracteres."
    : null
}

/** O motivo da exclusão cabe no servidor? */
export function problemaNoMotivoDaExclusao(motivo: string): string | null {
  const aparado = motivo.trim()
  return aparado === "" || aparado.length > MOTIVO_DA_EXCLUSAO_MAXIMO
    ? "Informe por que a manifestação sai do processo, com até 1.000 caracteres."
    : null
}

/** "1 apontamento a responder": diz o que falta fazer, e não só que está aberto (§163). */
export function apontamentosAbertosPorExtenso(quantos: number): string {
  return quantos === 1 ? "1 apontamento a responder" : `${quantos} apontamentos a responder`
}

/** Dos abertos, os que condicionam o seguimento: "1 é condição para seguir". */
export function condicionantesPorExtenso(quantos: number): string {
  return quantos === 1 ? "1 é condição para seguir" : `${quantos} são condição para seguir`
}

/** A manifestação a abrir para quem vem responder: a que tem condição para seguir ou, sem ela, a primeira com aberto. */
export function manifestacaoAResponder(
  manifestacoes: readonly Pick<Manifestacao, "id" | "excluida" | "apontamentosAbertos" | "abertosQueCondicionam">[],
): string | null {
  const comAberto = manifestacoes.filter((m) => !m.excluida && m.apontamentosAbertos > 0)
  return (comAberto.find((m) => m.abertosQueCondicionam > 0) ?? comAberto[0])?.id ?? null
}

/** Os apontamentos abertos do processo: a soma das manifestações que não foram excluídas. */
export function somaDosApontamentos(
  manifestacoes: readonly Pick<Manifestacao, "excluida" | "apontamentosAbertos" | "abertosQueCondicionam">[],
): { total: number; condicionantes: number } {
  const ativas = manifestacoes.filter((m) => !m.excluida)
  return {
    total: ativas.reduce((soma, m) => soma + m.apontamentosAbertos, 0),
    condicionantes: ativas.reduce((soma, m) => soma + m.abertosQueCondicionam, 0),
  }
}

/** Os pontos de atenção herdados do processo antigo que seguem abertos, por extenso (ADR-126 do back-end). */
export function pontosHerdadosAbertosPorExtenso(quantos: number): string {
  return quantos === 1
    ? "1 ponto de atenção herdado segue aberto"
    : `${quantos} pontos de atenção herdados seguem abertos`
}
