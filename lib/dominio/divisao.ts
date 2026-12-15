import type { DestinoDoBloco, PropostaDeDivisao, SecaoDeDestino } from "@/lib/types"

/**
 * A conferência da divisão do documento feito fora (ADR-108 do back-end): os
 * blocos da proposta, o destino com que cada um começa e o que a tela avisa
 * antes de confirmar. Quem decide é o servidor, que recusa o que não cabe.
 */

/** Um bloco da proposta: do título até o próximo título, sem o carimbo. */
export interface BlocoDaDivisao {
  numero: number
  /** Ausente no texto antes do primeiro título. */
  titulo?: string
  texto: string
  /** A seção em que a proposta pôs o bloco. */
  secaoProposta?: string
  /** Quantos carimbos do GPI saíram do meio do bloco. */
  carimbos: number
}

/** O título da seção nova cabe até aqui (V018 do back-end). */
export const TITULO_MAXIMO_DA_SECAO = 200

/** Sem caixa, acento, espaço e pontuação: o mesmo critério do servidor. */
export function tituloComparavel(titulo: string): string {
  return titulo
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
}

/** Os blocos na ordem do original. O carimbo fica de fora, contado no bloco em que caiu. */
export function blocosDaProposta(proposta: PropostaDeDivisao): BlocoDaDivisao[] {
  const blocos = new Map<number, BlocoDaDivisao>()
  // O carimbo antes de qualquer bloco conta no primeiro.
  let pendentes = 0
  for (const trecho of proposta.trechos) {
    if (trecho.tipo === "carimbo") {
      const anterior = [...blocos.values()].at(-1)
      if (anterior) anterior.carimbos += 1
      else pendentes += 1
      continue
    }
    const parte = proposta.texto.slice(trecho.inicio, trecho.fim)
    const bloco = blocos.get(trecho.bloco)
    if (!bloco) {
      blocos.set(trecho.bloco, {
        numero: trecho.bloco,
        ...(trecho.titulo ? { titulo: trecho.titulo } : {}),
        texto: parte,
        ...(trecho.secao ? { secaoProposta: trecho.secao } : {}),
        carimbos: pendentes,
      })
      pendentes = 0
      continue
    }
    // A quebra de linha em volta do carimbo não se repete na junção.
    bloco.texto += bloco.texto.endsWith("\n") && parte.startsWith("\n") ? parte.slice(1) : parte
  }
  return [...blocos.values()].sort((a, b) => a.numero - b.numero)
}

/**
 * O destino com que o bloco começa: o preâmbulo fora, o bloco achado na seção
 * da proposta e o de título igual ao de uma seção do documento nessa seção.
 * O resto começa sem destino: o servidor decide cada um.
 */
export function destinoInicial(bloco: BlocoDaDivisao, secoes: SecaoDeDestino[]): DestinoDoBloco | null {
  if (bloco.numero === 0) return { tipo: "fora" }
  if (bloco.secaoProposta) return { tipo: "secao", secao: bloco.secaoProposta }
  const igual = bloco.titulo ? secaoDeMesmoTitulo(bloco.titulo, secoes) : undefined
  return igual ? { tipo: "secao", secao: igual.codigo } : null
}

function secaoDeMesmoTitulo(titulo: string, secoes: SecaoDeDestino[]): SecaoDeDestino | undefined {
  const procurado = tituloComparavel(titulo)
  return secoes.find((secao) => tituloComparavel(secao.titulo) === procurado)
}

/**
 * Onde a seção nova entra por padrão: depois da seção da estrutura que recebeu
 * o bloco anterior mais próximo, para seguir a ordem do original; sem
 * nenhum, depois da última seção da estrutura.
 */
export function ancoraPadrao(
  blocos: BlocoDaDivisao[],
  destinos: ReadonlyMap<number, DestinoDoBloco>,
  numero: number,
  secoes: SecaoDeDestino[],
): string | undefined {
  const ancoras = new Set(secoes.filter((secao) => secao.ancora).map((secao) => secao.codigo))
  const anteriores = blocos.filter((bloco) => bloco.numero < numero).reverse()
  for (const bloco of anteriores) {
    const destino = destinos.get(bloco.numero)
    if (destino?.tipo === "secao" && ancoras.has(destino.secao)) return destino.secao
    if (destino?.tipo === "nova") return destino.ancora
  }
  return [...ancoras].at(-1)
}

function primeiraLinha(texto: string): string {
  return texto.trim().replace(/\n[\s\S]*$/, "").trim()
}

function semTitulo(texto: string): string {
  const limpo = texto.trim()
  const quebra = limpo.indexOf("\n")
  return quebra < 0 ? "" : limpo.slice(quebra + 1).trim()
}

/** O que impede confirmar, ou `null`: a mesma ordem e as mesmas frases do servidor. */
export function problemaNaDivisao(
  blocos: BlocoDaDivisao[],
  destinos: ReadonlyMap<number, DestinoDoBloco>,
  secoes: SecaoDeDestino[],
): string | null {
  for (const bloco of blocos) {
    const destino = destinos.get(bloco.numero)
    if (!destino) {
      return bloco.numero === 0
        ? "Falta decidir o destino do texto antes do primeiro título."
        : `Falta decidir o destino do bloco "${primeiraLinha(bloco.texto)}".`
    }
    if (destino.tipo !== "nova" || !bloco.titulo) continue
    if (bloco.titulo.length > TITULO_MAXIMO_DA_SECAO) {
      return `O título "${bloco.titulo.slice(0, 40)}…" passa de ${TITULO_MAXIMO_DA_SECAO} caracteres e não cabe como título de seção: junte o bloco a uma seção.`
    }
    const igual = secaoDeMesmoTitulo(bloco.titulo, secoes)
    if (igual) return `O documento já tem a seção "${igual.titulo}": junte o bloco a ela.`
  }
  return null
}

/**
 * As seções com texto que a confirmação substituiria: só as que recebem
 * texto. O bloco que dá nome à seção chega sem a linha do título, e o que
 * fica vazio não substitui nada.
 */
export function secoesSubstituidas(
  blocos: BlocoDaDivisao[],
  destinos: ReadonlyMap<number, DestinoDoBloco>,
  secoes: SecaoDeDestino[],
): SecaoDeDestino[] {
  const recebem = new Set<string>()
  for (const bloco of blocos) {
    const destino = destinos.get(bloco.numero)
    if (destino?.tipo !== "secao") continue
    const titulo = secoes.find((secao) => secao.codigo === destino.secao)?.titulo
    const daNome =
      destino.secao === bloco.secaoProposta ||
      (bloco.titulo !== undefined && titulo !== undefined && tituloComparavel(titulo) === tituloComparavel(bloco.titulo))
    const conteudo = daNome ? semTitulo(bloco.texto) : bloco.texto.trim()
    if (conteudo !== "") recebem.add(destino.secao)
  }
  return secoes.filter((secao) => secao.escrita && recebem.has(secao.codigo))
}
