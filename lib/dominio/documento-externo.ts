import { dataBrasiliaISO } from "@/lib/format"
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
    problemaNaDataDoDocumento(rascunho.datadoEm, hoje)
  )
}
