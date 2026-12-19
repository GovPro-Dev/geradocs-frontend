import { problemaNaDataDigitada } from "@/lib/calendario"
import { dataBrasiliaISO } from "@/lib/format"
import type { EspacoExterno } from "@/lib/types"
import { LEI_14133_PUBLICADA } from "@/lib/dominio/processo"

/**
 * O documento feito fora da plataforma, a versão 0 (ADR-105 do back-end): as
 * mesmas regras do servidor, para a tela avisar antes de enviar. Quem decide
 * continua sendo o servidor, que confere o conteúdo e não só a extensão.
 */

/** Decidido em 11/12: 20 MB por arquivo; o digitalizado maior chega como peça. */
export const TAMANHO_MAXIMO_EXTERNO = 20 * 1024 * 1024

/** O nome de quem elaborou, como o servidor aceita. */
export const AUTOR_MAXIMO_EXTERNO = 200

const EXTENSAO_ACEITA = /\.(pdf|docx)$/i

/** O que impede enviar o arquivo, ou `null` quando ele pode subir. */
export function problemaNoArquivoExterno(arquivo: { name: string; size: number }): string | null {
  if (!EXTENSAO_ACEITA.test(arquivo.name)) return "O documento precisa ser PDF ou DOCX."
  if (arquivo.size === 0) return "O documento está vazio."
  if (arquivo.size > TAMANHO_MAXIMO_EXTERNO) return "O documento precisa ter no máximo 20 MB."
  return null
}

/** O número da peça no processo físico ou no outro sistema, como o servidor aceita (ADR-109 do back-end). */
export const PECA_MAXIMA_EXTERNA = 40

/** O número da peça é opcional; o problema é só o tamanho, sem os espaços das pontas. */
export function problemaNoNumeroDaPeca(valor: string): string | null {
  return valor.trim().length > PECA_MAXIMA_EXTERNA
    ? `O número da peça precisa ter no máximo ${PECA_MAXIMA_EXTERNA} caracteres.`
    : null
}

/** Quem elaborou é opcional; o problema é só o tamanho. */
export function problemaNoAutorExterno(valor: string): string | null {
  return valor.trim().length > AUTOR_MAXIMO_EXTERNO
    ? `Quem elaborou o documento precisa ter no máximo ${AUTOR_MAXIMO_EXTERNO} caracteres.`
    : null
}

/**
 * A data do documento é opcional; quando informada, nem futura pelo dia de
 * Brasília nem anterior à publicação da Lei 14.133. O texto ISO se compara
 * como texto: ano, mês e dia têm largura fixa.
 */
export function problemaNaDataDoDocumento(valor: string, hoje: string = dataBrasiliaISO()): string | null {
  if (valor === "") return null
  const formato = problemaNaDataDigitada(valor)
  if (formato) return formato
  if (valor > hoje) return "A data do documento não pode ser futura."
  if (valor < LEI_14133_PUBLICADA) {
    return "A data do documento não pode ser anterior a 01/04/2021, quando a Lei 14.133 foi publicada."
  }
  return null
}

/** O documento de fora como o assistente o guarda antes de enviar. */
export interface RascunhoExterno {
  arquivo: { name: string; size: number } | null
  autor: string
  datadoEm: string
  /** O número da peça; ausente nos rascunhos que não o pedem. */
  peca?: string
}

/**
 * O que impede enviar o rascunho, ou `null`. Sem arquivo não há o que conferir:
 * o documento fica para ser elaborado na plataforma.
 */
export function problemaNoRascunhoExterno(rascunho: RascunhoExterno, hoje: string = dataBrasiliaISO()): string | null {
  if (rascunho.arquivo === null) return null
  return (
    problemaNoArquivoExterno(rascunho.arquivo) ??
    problemaNoAutorExterno(rascunho.autor) ??
    problemaNaDataDoDocumento(rascunho.datadoEm, hoje) ??
    problemaNoNumeroDaPeca(rascunho.peca ?? "")
  )
}

const MEGABYTE = 1024 * 1024

/** Metade dos 8 GB do banco: o maior teto que o administrador define (ADR-106 do back-end). */
export const TETO_EXTERNO_MAXIMO_MB = 4096

/** O número com separador de milhar e vírgula na casa decimal, se houver. */
function agrupado(numero: number): string {
  const [inteiro = "", decimal] = String(numero).split(".")
  return `${inteiro.replace(/\B(?=(\d{3})+(?!\d))/g, ".")}${decimal ? `,${decimal}` : ""}`
}

/** O teto em megabytes inteiros, com separador de milhar: "4.096 MB". */
export function formatarMegabytes(bytes: number): string {
  return `${agrupado(Math.floor(bytes / MEGABYTE))} MB`
}

/**
 * O tamanho como o servidor escreve nas recusas: "1,5 MB", "4.096 MB", "12 KB",
 * uma casa no máximo, a metade arredondada para cima e nunca menos de 1 KB.
 * Igual ao servidor para a tela e a recusa dizerem o mesmo.
 */
export function tamanhoNoAviso(bytes: number): string {
  if (bytes >= MEGABYTE) return `${agrupado(Math.round((bytes / MEGABYTE) * 10) / 10)} MB`
  return `${agrupado(Math.max(1, Math.round(bytes / 1024)))} KB`
}

/** O teto que o administrador digita: megabytes inteiros, de 0 a 4.096. */
export function problemaNoTetoExterno(valor: string): string | null {
  const texto = valor.trim()
  return /^\d+$/.test(texto) && Number(texto) <= TETO_EXTERNO_MAXIMO_MB
    ? null
    : "O teto vai de 0 a 4.096 MB, em megabytes inteiros."
}

/**
 * O que impede os arquivos de caberem no espaço do órgão, ou `null`. As mesmas
 * recusas do servidor, para avisar antes do envio; sem o espaço lido (carregando
 * ou indisponível), não barra nada, e o servidor decide.
 */
export function problemaDeEspaco(tamanhos: number[], espaco: EspacoExterno | undefined): string | null {
  const total = tamanhos.reduce((soma, tamanho) => soma + tamanho, 0)
  if (espaco === undefined || total === 0 || total <= espaco.restante) return null
  if (espaco.teto === 0) {
    return "O envio de documentos feitos fora está desligado para o órgão. Fale com o administrador da plataforma para liberar."
  }
  if (espaco.restante === 0) {
    return `Os documentos feitos fora do órgão chegaram ao limite de ${formatarMegabytes(espaco.teto)}. Fale com o administrador da plataforma para enviar outro arquivo.`
  }
  const quanto = `restam ${tamanhoNoAviso(espaco.restante)} de ${formatarMegabytes(espaco.teto)}`
  return tamanhos.filter((tamanho) => tamanho > 0).length > 1
    ? `Os documentos de fora somam ${tamanhoNoAviso(total)}, e ${quanto} no espaço do órgão. Fale com o administrador da plataforma para ampliar o limite.`
    : `O arquivo não cabe no espaço dos documentos feitos fora do órgão: ${quanto}. Fale com o administrador da plataforma para ampliar o limite.`
}

/** O espaço em uma linha, para quem vai anexar. */
export function resumoDoEspaco(espaco: EspacoExterno): string {
  if (espaco.teto === 0) return "Envio de documentos de fora desligado para o órgão."
  if (espaco.restante === 0) {
    return `Espaço do órgão para documentos de fora esgotado: o limite é de ${formatarMegabytes(espaco.teto)}.`
  }
  return `Espaço do órgão para documentos de fora: ${tamanhoNoAviso(espaco.restante)} livres de ${formatarMegabytes(espaco.teto)}.`
}
