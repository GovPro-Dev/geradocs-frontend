/**
 * Regras do ciclo de vida do processo de contratação.
 *
 * A plataforma entrega os documentos; o protocolo e a aprovação acontecem no
 * sistema de processo administrativo da entidade. Encerrar é, portanto, uma
 * decisão do servidor — e a regra de produto que vale acima das outras se aplica
 * aqui: **obrigatório pendente não impede o encerramento; exige justificativa**.
 */

import { documentosDaModalidade, ordenar, regraDe } from "@/lib/documentos"
import { problemaNaDataDigitada } from "@/lib/calendario"
import { dataBrasiliaISO, formatContagemBR } from "@/lib/format"
import type { DocumentoGerado, Processo, TipoDocumento } from "@/lib/types"

/** Tipos já gerados para um processo. */
export function tiposGerados(processoId: string, documentos: DocumentoGerado[]): TipoDocumento[] {
  return documentos.filter((documento) => documento.processoId === processoId).map((documento) => documento.tipo)
}

/**
 * Os obrigatórios da modalidade **atual** que ainda não foram gerados, na
 * ordem do fluxo — é o que o encerramento cobra (ADR-047 do back-end). Vazio
 * significa que o processo pode encerrar sem justificativa.
 *
 * Conta a modalidade de agora, esteja o documento na lista ou não: o Edital de
 * um processo que virou dispensa não é cobrado; o Aviso de uma dispensa que
 * passou a ter disputa é.
 */
export function documentosPendentes(
  processo: Pick<Processo, "modalidade" | "formaDaDispensa">,
  gerados: TipoDocumento[],
): TipoDocumento[] {
  return ordenar(
    regraDe(processo.modalidade, processo.formaDaDispensa).obrigatorios.filter((tipo) => !gerados.includes(tipo)),
  )
}

/**
 * Os da modalidade vigente que estão no processo, não foram gerados e não são
 * cobrados: encerrar sem eles é escolha prevista.
 *
 * O de fora da modalidade vigente (o da modalidade anterior, ou o incorporado
 * de outra) é histórico: não entra, para a frase não dizer que falta gerar o
 * que o processo não precisa (§155).
 */
export function documentosPorFazerSemCobranca(processo: Processo, gerados: TipoDocumento[]): TipoDocumento[] {
  const cobrados = documentosPendentes(processo, gerados)
  const cabiveis = documentosDaModalidade(processo.modalidade, processo.formaDaDispensa)
  return ordenar(
    processo.documentos.filter(
      (tipo) => cabiveis.includes(tipo) && !gerados.includes(tipo) && !cobrados.includes(tipo),
    ),
  )
}

/**
 * Texto do evento de encerramento na trilha.
 *
 * Registrar *por que* o processo foi encerrado com pendência é o que separa uma
 * decisão do servidor de um descuido.
 *
 * Não recebe mais a lista de pendências: desde 22/08/2026 é o servidor que cobra
 * a justificativa, e ele só aceita encerrar sem ela quando não falta documento.
 * Justificativa vazia, portanto, *significa* que não havia pendência — e manter
 * a regra também aqui daria duas fontes para a mesma decisão, que é o jeito de
 * elas divergirem.
 */
export function motivoDoEncerramento(justificativa: string): string {
  return justificativa.trim() === ""
    ? "Todos os documentos foram gerados."
    : `Encerrado com pendências. ${justificativa.trim()}`
}

/**
 * Reflexo da geração de um documento no processo.
 *
 * ETP e TR têm status próprio no processo porque são os dois que a listagem
 * exibe como coluna — o servidor precisa ver, sem abrir o processo, se os dois
 * documentos centrais já existem.
 */
export function statusDoDocumentoNoProcesso(tipo: TipoDocumento): Partial<Pick<Processo, "etpStatus" | "trStatus">> {
  if (tipo === "ETP") return { etpStatus: "Completo" }
  if (tipo === "TR") return { trStatus: "Completo" }
  return {}
}

/** O tamanho máximo do número do processo no órgão, como o back-end aceita (ADR-096). */
export const NUMERO_NO_ORGAO_MAX = 60

/**
 * O que impede salvar o número do processo no órgão, ou `null` quando ele
 * serve. Em branco é "não informado", e serve: o campo é opcional.
 */
export function problemaNoNumeroNoOrgao(valor: string): string | null {
  return valor.trim().length > NUMERO_NO_ORGAO_MAX
    ? `O número do processo no órgão tem até ${NUMERO_NO_ORGAO_MAX} caracteres.`
    : null
}

/**
 * O número no órgão do processo incorporado (ADR-103 do back-end): lá ele é
 * obrigatório, porque é por ele que o processo é achado no protocolo do órgão.
 */
export function problemaNoNumeroDoIncorporado(valor: string): string | null {
  return valor.trim() === ""
    ? "Informe o número do processo no órgão: o processo incorporado precisa dele."
    : problemaNoNumeroNoOrgao(valor)
}

/** Os limites do servidor para a descrição do processo (`objectDescription`). */
export const DESCRICAO_MIN = 3
export const DESCRICAO_MAX = 1000
/** Os limites do servidor para o Objeto da Demanda (`demandObject`). */
export const OBJETO_DA_DEMANDA_MIN = 3
export const OBJETO_DA_DEMANDA_MAX = 2000

/**
 * O que impede aceitar a descrição do processo, ou `null` quando ela serve.
 * Obrigatória, com os limites do servidor (§156): sem conferir aqui, o servidor
 * recusaria com uma mensagem de campo que a tela não explica.
 */
export function problemaNaDescricao(valor: string): string | null {
  const texto = valor.trim()
  if (texto === "") return "Informe a descrição do processo."
  if (texto.length < DESCRICAO_MIN) return `A descrição do processo precisa de ao menos ${DESCRICAO_MIN} caracteres.`
  if (texto.length > DESCRICAO_MAX) return `A descrição do processo tem até ${formatContagemBR(DESCRICAO_MAX)} caracteres.`
  return null
}

/**
 * O que impede aceitar o Objeto da Demanda, ou `null` quando ele serve. Em
 * branco serve: vai ausente, e o processo segue com o DFD ou a descrição (§156).
 * Se a abertura exige um entre DFD e objeto, quem cobra é ela.
 */
export function problemaNoObjetoDaDemanda(valor: string): string | null {
  const texto = valor.trim()
  if (texto === "") return null
  if (texto.length < OBJETO_DA_DEMANDA_MIN)
    return `O Objeto da Demanda precisa de ao menos ${OBJETO_DA_DEMANDA_MIN} caracteres.`
  if (texto.length > OBJETO_DA_DEMANDA_MAX)
    return `O Objeto da Demanda tem até ${formatContagemBR(OBJETO_DA_DEMANDA_MAX)} caracteres.`
  return null
}

/** A publicação da Lei 14.133 (01/04/2021): nenhum processo dela abriu antes. */
export const LEI_14133_PUBLICADA = "2021-04-01"

/**
 * O que impede aceitar a data de abertura do processo no órgão, ou `null`
 * quando ela serve. As mesmas regras do servidor (ADR-103 do back-end): não é
 * futura pelo dia de Brasília nem anterior à publicação da Lei 14.133.
 *
 * <p>O texto ISO se compara como texto: ano, mês e dia têm largura fixa, e a
 * ordem das letras é a ordem do calendário.
 */
export function problemaNaAberturaNoOrgao(valor: string, hoje: string = dataBrasiliaISO()): string | null {
  if (valor === "") return "Informe a data de abertura do processo no órgão."
  const formato = problemaNaDataDigitada(valor)
  if (formato) return formato
  if (valor > hoje) return "A data de abertura no órgão não pode ser futura."
  if (valor < LEI_14133_PUBLICADA) {
    return "A data de abertura no órgão não pode ser anterior a 01/04/2021, quando a Lei 14.133 foi publicada."
  }
  return null
}
