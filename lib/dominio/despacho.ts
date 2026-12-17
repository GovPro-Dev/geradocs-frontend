import type { DesfechoDaDecisao } from "@/lib/types"

/**
 * O despacho de resposta (ADR-118 do back-end): o texto que a pessoa confirma
 * e o quadro de atendimento congelado em cada versão.
 */

/** O teto do servidor para o texto, contado sobre o texto aparado. */
export const TEXTO_DO_DESPACHO_MAXIMO = 20_000

/** O texto cabe no servidor? */
export function problemaNoTextoDoDespacho(texto: string): string | null {
  const aparado = texto.trim()
  if (aparado === "") return "Escreva o texto do despacho antes de confirmar."
  return aparado.length > TEXTO_DO_DESPACHO_MAXIMO ? "O texto do despacho passa de 20.000 caracteres." : null
}

/**
 * O quadro guardado em texto, em cabeçalho e linhas. O servidor separa as
 * células por " | " e troca a barra vertical de dentro delas pela comum, então
 * a divisão nunca parte uma célula.
 */
export function celulasDoQuadro(quadro: string): { cabecalho: string[]; linhas: string[][] } {
  const [cabecalho = "", ...linhas] = quadro.split("\n")
  return {
    cabecalho: cabecalho.split(" | "),
    linhas: linhas.filter((linha) => linha.trim() !== "").map((linha) => linha.split(" | ")),
  }
}

/** A situação dos itens numa frase: "2 de 3 itens em aberto" ou "Os 3 itens estão resolvidos". */
export function situacaoDosItens(abertos: number, total: number): string {
  if (abertos === 0) return total === 1 ? "O item está resolvido" : `Os ${total} itens estão resolvidos`
  return `${abertos} de ${total} ${total === 1 ? "item" : "itens"} em aberto`
}

/**
 * Os trechos que o despacho de sugestão de arquivamento deixa para o servidor
 * escrever (ADR-123 do back-end). Enquanto um deles estiver no texto, o
 * despacho não vai à autoridade; outro colchete qualquer passa.
 */
export const MARCADORES_DA_SUGESTAO = [
  "[Diga por que a retificação não basta.]",
  "[Liste as orientações para o processo novo.]",
] as const

/** O que impede a confirmação do despacho de sugestão, ou null. As mesmas regras do servidor. */
export function problemaNaSugestaoDeArquivamento(texto: string): string | null {
  const problema = problemaNoTextoDoDespacho(texto)
  if (problema) return problema
  const marcador = MARCADORES_DA_SUGESTAO.find((m) => texto.includes(m))
  return marcador ? `Preencha o trecho ${marcador} antes de confirmar: o despacho vai à autoridade.` : null
}

/** O nome de cada desfecho da decisão da autoridade, como o servidor (ADR-125 do back-end). */
export const ROTULO_DO_DESFECHO: Record<DesfechoDaDecisao, string> = {
  ARCHIVED: "Arquivado",
  REVOKED: "Revogado",
  ANNULLED: "Anulado",
  SANITATION: "Retorno para saneamento",
}

/** Arquivado, revogado e anulado encerram o processo; o saneamento o devolve. */
export function encerraOProcesso(desfecho: DesfechoDaDecisao): boolean {
  return desfecho !== "SANITATION"
}

/** O limite da observação e do motivo de desfazer, como o servidor. */
export const TEXTO_DA_DECISAO_MAXIMO = 1000

/** O que impede o registro da decisão, ou null. As mesmas regras do servidor. */
export function problemaNaDecisao(manifestacaoId: string, desfecho: DesfechoDaDecisao | null, observacao: string) {
  if (manifestacaoId === "") return "Escolha a manifestação com a decisão da autoridade."
  if (desfecho === null) return "Escolha o desfecho da decisão da autoridade."
  if (observacao.trim().length > TEXTO_DA_DECISAO_MAXIMO) return "A observação passa de 1.000 caracteres."
  return null
}

/** O que impede desfazer o registro, ou null. */
export function problemaNoMotivoDeDesfazer(motivo: string): string | null {
  const limpo = motivo.trim()
  return limpo === "" || limpo.length > TEXTO_DA_DECISAO_MAXIMO
    ? "Informe por que o registro da decisão é desfeito, com até 1.000 caracteres."
    : null
}

/**
 * O aviso do processo encerrado: pela decisão da autoridade que encerra, não
 * reabre, e o caminho é desfazer o registro; fora dela, reabrir. Com o
 * processo novo aberto a partir dele (ADR-126 do back-end), o registro não se
 * desfaz mais, e o aviso aponta o processo novo.
 *
 * @param processoNovo o número do processo novo aberto a partir deste
 */
export function avisoDoEncerrado(
  decisao: { desfecho: DesfechoDaDecisao } | undefined,
  oQue: string,
  processoNovo?: string,
): string {
  if (decisao && encerraOProcesso(decisao.desfecho)) {
    const encerrado = `O processo foi ${ROTULO_DO_DESFECHO[decisao.desfecho].toLowerCase()} por decisão da autoridade e não é reaberto.`
    return processoNovo
      ? `${encerrado} O processo novo ${processoNovo} segue a partir dele.`
      : `${encerrado} Se o registro foi engano, desfaça-o em Decisão da Autoridade.`
  }
  return `O processo está encerrado. Reabra-o para ${oQue}.`
}
