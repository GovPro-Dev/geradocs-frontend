import { MAX_APONTAMENTOS_DA_LEITURA } from "@/lib/dominio/leitura-da-manifestacao"
import {
  normalizarTrecho,
  problemaNoApontamento,
  problemaNosDadosDaManifestacao,
  TRANSCRICAO_MAXIMA,
  trechoEstaNoTexto,
} from "@/lib/dominio/manifestacao"
import type { ApontamentoInput, DadosDaManifestacao, PaginaTranscrita } from "@/lib/types"

/**
 * A leitura da imagem pela IA (ADR-127 do back-end): as mesmas contas do
 * servidor, para a tela dizer antes do envio o que ele vai recusar. Quem
 * decide continua sendo o servidor.
 */

/** Entre uma página e a seguinte, uma linha em branco. */
const QUEBRA_DE_PAGINA = "\n\n"

/** As páginas com texto, aparadas, separadas por linha em branco: como a transcrição fica gravada. */
export function juntarPaginas(paginas: ReadonlyArray<Pick<PaginaTranscrita, "texto">>): string {
  return paginas
    .map((p) => p.texto.trim())
    .filter((texto) => texto !== "")
    .join(QUEBRA_DE_PAGINA)
}

/**
 * Onde o trecho começa no texto, com os espaços e as quebras contando como um
 * espaço só, como o servidor procura; `null` quando não está.
 */
export function ondeComeca(texto: string, trecho: string): number | null {
  const procurado = normalizarTrecho(trecho)
  if (procurado === "") return null
  let normal = ""
  const origem: number[] = []
  let espaco = false
  // Por unidade de código, como o servidor: a posição achada serve direto para fatiar o texto.
  for (let posicao = 0; posicao < texto.length; posicao++) {
    const caractere = texto.charAt(posicao)
    if (/\s/u.test(caractere)) {
      espaco = normal !== ""
      continue
    }
    if (espaco) {
      origem.push(posicao)
      normal += " "
      espaco = false
    }
    origem.push(posicao)
    normal += caractere
  }
  const achado = normal.indexOf(procurado)
  return achado < 0 ? null : (origem[achado] as number)
}

/**
 * O começo da linha da transcrição em que a homologação começa, ou `null`
 * quando a abertura não está no começo de uma linha depois do texto da
 * manifestação.
 */
export function inicioDaHomologacao(transcricao: string, abertura: string): number | null {
  const achado = ondeComeca(transcricao, abertura)
  if (achado === null) return null
  const inicio = transcricao.lastIndexOf("\n", achado - 1) + 1
  if (transcricao.slice(inicio, achado).trim() !== "") return null
  // A homologação vem depois do texto da manifestação: na primeira linha, não haveria o que ler antes dela.
  if (transcricao.slice(0, inicio).trim() === "") return null
  return inicio
}

/**
 * O primeiro problema da confirmação, ou `null` quando pode subir. Confirmar
 * só a transcrição vale: o despacho que não pede nada também precisa do texto.
 */
export function problemaNaConfirmacaoDaImagem(
  paginas: ReadonlyArray<Pick<PaginaTranscrita, "texto"> & Partial<PaginaTranscrita>>,
  itens: ReadonlyArray<{ numero: number; apontamento: ApontamentoInput; naHomologacao: boolean }>,
  homologacao: { abertura: string; dados: DadosDaManifestacao } | null,
): string | null {
  const naoLida = paginas.find((p) => p.naoLida && p.texto.trim() === "")
  if (naoLida) return `A IA não leu a página ${naoLida.pagina}. Transcreva-a ou diga que ela está em branco.`
  const transcricao = juntarPaginas(paginas)
  if (transcricao === "" || transcricao.length > TRANSCRICAO_MAXIMA) {
    return "A transcrição precisa ter texto, com até 200.000 caracteres."
  }
  if (itens.length > MAX_APONTAMENTOS_DA_LEITURA) {
    return `A leitura registra até ${MAX_APONTAMENTOS_DA_LEITURA} apontamentos de cada vez.`
  }
  const inicio = homologacao ? inicioDaHomologacao(transcricao, homologacao.abertura) : null
  if (homologacao && inicio === null) {
    return "O começo da homologação não está no começo de uma linha da transcrição. Confira o texto da página."
  }
  for (const item of itens) {
    const problema = problemaNoApontamento(item.apontamento, transcricao)
    if (problema) return `Proposta ${item.numero}: ${problema}`
    // O item da homologação é conferido no texto dela, a partir da linha em que ela começa.
    if (item.naHomologacao && inicio !== null && !trechoEstaNoTexto(item.apontamento.trecho, transcricao.slice(inicio))) {
      return `Proposta ${item.numero}: o trecho não está no texto da homologação.`
    }
  }
  if (homologacao) {
    const problema = problemaNosDadosDaManifestacao(homologacao.dados)
    if (problema) return `Homologação: ${problema}`
  }
  return null
}

/**
 * O problema do intervalo digitado, ou `null`. Página em branco vale como a
 * primeira ou a última do arquivo, como no servidor.
 */
export function problemaNoIntervaloDaImagem(
  inicial: string,
  final: string,
  paginas: number,
  maxPaginas: number,
): string | null {
  if (inicial === "" && final === "") return null
  const de = inicial === "" ? 1 : Number(inicial)
  const ate = final === "" ? paginas : Number(final)
  if (de < 1 || ate < de || ate > paginas) {
    return `Informe um intervalo de páginas entre 1 e ${paginas}, da menor para a maior.`
  }
  return ate - de + 1 > maxPaginas ? `Escolha até ${maxPaginas} páginas por leitura.` : null
}
