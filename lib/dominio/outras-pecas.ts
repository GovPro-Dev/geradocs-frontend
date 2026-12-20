import { problemaNaDataDoDocumento, problemaNoArquivoExterno, problemaNoNumeroDaPeca } from "@/lib/dominio/documento-externo"
import { dataBrasiliaISO } from "@/lib/format"
import type { EspecieDaPeca } from "@/lib/types"

/**
 * A outra peça dos autos (ADR-141 do back-end): o que fundamenta o processo e
 * não é um dos documentos da plataforma. Só o nome e a espécie são
 * obrigatórios; a data e o número da peça podem vir depois.
 */

/** As espécies, na ordem da lista de escolha. */
export const ESPECIES_DA_PECA: EspecieDaPeca[] = ["Parecer", "Despacho", "Certidão", "Publicação", "Outra"]

/** O servidor guarda o nome com até 255 caracteres. */
export const NOME_MAXIMO_DA_PECA = 255

/** O motivo da retirada vai para a trilha, com até 1.000 caracteres. */
export const MOTIVO_MAXIMO_DA_RETIRADA = 1000

/** O nome como o servidor o guarda: sem os espaços das pontas e sem espaços repetidos. */
function normalizar(texto: string): string {
  return texto.trim().replace(/\s+/g, " ")
}

/** O nome que a peça recebe ao chegar: o do arquivo, sem a extensão. A pessoa corrige se quiser. */
export function nomeSugeridoDaPeca(nomeDoArquivo: string): string {
  const semExtensao = nomeDoArquivo.replace(/\.[^.]+$/, "")
  const nome = normalizar(semExtensao.replace(/[_]+/g, " "))
  return (nome || normalizar(nomeDoArquivo)).slice(0, NOME_MAXIMO_DA_PECA)
}

/** Sem acento e em minúsculas, para achar a espécie pelo nome. */
function simplificar(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
}

/**
 * A espécie que o nome do arquivo sugere; sem pista, "Outra". É só o ponto de
 * partida: a pessoa confere na lista.
 */
export function especieSugerida(nomeDoArquivo: string): EspecieDaPeca {
  const nome = simplificar(nomeDoArquivo)
  if (/parecer/.test(nome)) return "Parecer"
  if (/despacho/.test(nome)) return "Despacho"
  if (/certid/.test(nome)) return "Certidão"
  if (/publica|extrato|diario oficial|\bdou\b|\bdoe\b|\bdom\b/.test(nome)) return "Publicação"
  return "Outra"
}

/** O nome é obrigatório e cabe no servidor. */
export function problemaNoNomeDaPeca(nome: string): string | null {
  const normalizado = normalizar(nome)
  if (normalizado === "") return "Informe o nome da peça."
  if (normalizado.length > NOME_MAXIMO_DA_PECA) {
    return `O nome da peça precisa ter no máximo ${NOME_MAXIMO_DA_PECA} caracteres.`
  }
  return null
}

/** O motivo da retirada é obrigatório: é o que a trilha guarda no lugar do arquivo. */
export function problemaNoMotivoDaRetirada(motivo: string): string | null {
  const aparado = motivo.trim()
  if (aparado === "") return "Informe por que a peça sai do processo."
  if (aparado.length > MOTIVO_MAXIMO_DA_RETIRADA) {
    return `O motivo precisa ter no máximo ${MOTIVO_MAXIMO_DA_RETIRADA.toLocaleString("pt-BR")} caracteres.`
  }
  return null
}

/** Uma outra peça escolhida na tela, antes de subir. */
export interface PecaNoAssistente<A extends { name: string; size: number } = { name: string; size: number }> {
  /** Só da tela: identifica a linha. */
  id: string
  arquivo: A
  especie: EspecieDaPeca
  nome: string
  /** `AAAA-MM-DD` quando completa; o texto mascarado enquanto se digita. */
  datadaEm: string
  peca: string
  /** A espécie que a pessoa escolheu: a leitura do texto não a troca mais (§158). */
  especieDaPessoa?: boolean
}

/** A peça nova a partir do arquivo: nome e espécie sugeridos, o resto em branco. */
export function pecaDoArquivo<A extends { name: string; size: number }>(id: string, arquivo: A): PecaNoAssistente<A> {
  return {
    id,
    arquivo,
    especie: especieSugerida(arquivo.name),
    nome: nomeSugeridoDaPeca(arquivo.name),
    datadaEm: "",
    peca: "",
  }
}

/** O primeiro problema de uma peça antes de subir, ou `null`: o arquivo, o nome, a data e o número. */
export function problemaNaPeca(peca: PecaNoAssistente, hoje: string = dataBrasiliaISO()): string | null {
  return (
    problemaNoArquivoExterno(peca.arquivo) ??
    problemaNoNomeDaPeca(peca.nome) ??
    problemaNaDataDoDocumento(peca.datadaEm, hoje) ??
    problemaNoNumeroDaPeca(peca.peca)
  )
}

/** Os tamanhos que contam no espaço do órgão: o arquivo que não passou nas regras já tem o aviso dele. */
export function tamanhosDasPecas(pecas: PecaNoAssistente[]): number[] {
  return pecas.flatMap((peca) => (problemaNoArquivoExterno(peca.arquivo) === null ? [peca.arquivo.size] : []))
}
