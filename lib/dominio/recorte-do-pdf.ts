/**
 * O recorte do PDF no navegador (ADR-128 do back-end): a íntegra maior que 20 MB
 * não sobe; só as páginas da manifestação, recortadas aqui, chegam ao servidor.
 */
import { problemaNoArquivoExterno, TAMANHO_MAXIMO_EXTERNO } from "@/lib/dominio/documento-externo"
import { formatarBytes } from "@/lib/format"

/** O maior PDF que o navegador abre para recortar: acima disso, a peça vem do GPI. */
export const TAMANHO_MAXIMO_PARA_RECORTE = 500 * 1024 * 1024

/** O nome que o servidor guarda tem até 200 caracteres (`SafeFileName` do back-end). */
const NOME_MAXIMO = 200

const PDF = /\.pdf$/i

/** Só o PDF se recorta; o DOCX sobe inteiro, até 20 MB. */
export function ehPdf(arquivo: { name: string }): boolean {
  return PDF.test(arquivo.name)
}

/** O recorte é oferecido ao PDF com conteúdo; o vazio só tem o aviso de vazio. */
export function recortavel(arquivo: { name: string; size: number }): boolean {
  return ehPdf(arquivo) && arquivo.size > 0
}

/** O PDF acima de 20 MB só sobe recortado. */
export function precisaDeRecorte(arquivo: { name: string; size: number }): boolean {
  return ehPdf(arquivo) && arquivo.size > TAMANHO_MAXIMO_EXTERNO
}

/**
 * O que impede enviar o arquivo escolhido, já com o recorte: a íntegra acima de
 * 20 MB só vai recortada, a acima de 500 MB nem abre e dá lugar à peça do GPI,
 * e o recorte vai como qualquer arquivo.
 */
export function problemaNoEnvioDoArquivo(
  arquivo: { name: string; size: number },
  recorte: { name: string; size: number } | null,
): string | null {
  if (recorte) return problemaNoArquivoExterno(recorte)
  if (!precisaDeRecorte(arquivo)) return problemaNoArquivoExterno(arquivo)
  return problemaParaAbrirORecorte(arquivo)
    ? "Anexe a peça baixada do GPI: o arquivo passa de 500 MB."
    : "Recorte as páginas da manifestação: o arquivo passa de 20 MB."
}

/** O que impede abrir o PDF para recortar, ou `null`. */
export function problemaParaAbrirORecorte(arquivo: { size: number }): string | null {
  return arquivo.size > TAMANHO_MAXIMO_PARA_RECORTE
    ? "O arquivo passa de 500 MB e não abre no navegador. Baixe a peça no GPI e anexe-a."
    : null
}

/** O intervalo digitado, ou o problema dele; os dois campos são obrigatórios. */
export function problemaNoIntervaloDoRecorte(inicial: string, final: string, paginas: number): string | null {
  if (inicial === "" || final === "") return "Informe a primeira e a última página da manifestação."
  const de = Number(inicial)
  const ate = Number(final)
  return de < 1 || ate < de || ate > paginas
    ? `Informe um intervalo de páginas entre 1 e ${paginas}, da menor para a maior.`
    : null
}

/** O recorte passa do limite do arquivo, ou `null`. */
export function problemaNoTamanhoDoRecorte(bytes: number): string | null {
  return bytes > TAMANHO_MAXIMO_EXTERNO
    ? `O recorte tem ${formatarBytes(bytes)}, acima de 20 MB. Escolha menos páginas.`
    : null
}

/**
 * "integra (páginas 300 a 304).pdf": o nome do original com o intervalo. A
 * base é encurtada antes do sufixo, para o servidor não cortar o intervalo.
 */
export function nomeDoRecorte(nome: string, de: number, ate: number): string {
  const sufixo = de === ate ? ` (página ${de}).pdf` : ` (páginas ${de} a ${ate}).pdf`
  const base = nome.replace(PDF, "").trim() || "documento"
  return `${base.slice(0, NOME_MAXIMO - sufixo.length).trimEnd()}${sufixo}`
}
