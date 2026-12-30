import type { CausaDoSemLugar, DestinoDoBloco, PropostaDeDivisao, SecaoDeDestino, SugestaoDaIa, TrechoParaColocar } from "@/lib/types"

/**
 * A conferência da divisão do documento feito fora (ADR-129 do back-end): os
 * blocos da proposta, o destino com que cada um começa e o que a tela avisa
 * antes de confirmar. Quem decide é o servidor, que recusa o que não cabe.
 */

/**
 * Um bloco da proposta: do título até o próximo título, sem o carimbo. O texto
 * antes do primeiro título pode estar cortado em partes (ADR-110 do back-end):
 * cada parte é um bloco 0 com o próprio começo e o próprio destino.
 */
export interface BlocoDaDivisao {
  /** Identifica o bloco, ou a parte, nos destinos da conferência. */
  chave: string
  numero: number
  /** Onde a parte começa no texto, só nas partes cortadas do bloco 0. */
  inicio?: number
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

/** A chave do bloco, ou da parte do bloco 0 que começa em `inicio`. */
export function chaveDa(numero: number, inicio?: number): string {
  return inicio === undefined ? String(numero) : `${numero}@${inicio}`
}

/**
 * Os blocos na ordem do original. O carimbo fica de fora, contado no bloco em
 * que caiu. Os cortes partem o texto antes do primeiro título; cada corte cai
 * no começo de uma linha, e quem confere isso de novo é o servidor.
 */
export function blocosDaProposta(proposta: PropostaDeDivisao, cortes: readonly number[] = []): BlocoDaDivisao[] {
  // Só vale o corte dentro do texto antes do primeiro título; no começo dele, o corte não parte nada.
  const doPreambulo = proposta.trechos.filter((trecho) => trecho.bloco === 0 && trecho.tipo !== "carimbo")
  const de = Math.min(...doPreambulo.map((trecho) => trecho.inicio))
  const ate = Math.max(...doPreambulo.map((trecho) => trecho.fim))
  const ordenados = [...new Set(cortes)].filter((corte) => corte > de && corte < ate).sort((a, b) => a - b)
  const parteDe = (posicao: number): number | undefined => ordenados.filter((corte) => corte <= posicao).at(-1)
  const blocos = new Map<string, BlocoDaDivisao>()
  // O carimbo antes de qualquer bloco conta no primeiro.
  let pendentes = 0
  const juntar = (numero: number, inicio: number | undefined, parte: string, trecho: PropostaDeDivisao["trechos"][number]) => {
    const chave = chaveDa(numero, inicio)
    const bloco = blocos.get(chave)
    if (!bloco) {
      blocos.set(chave, {
        chave,
        numero,
        ...(inicio === undefined ? {} : { inicio }),
        ...(trecho.titulo ? { titulo: trecho.titulo } : {}),
        texto: parte,
        ...(trecho.secao ? { secaoProposta: trecho.secao } : {}),
        carimbos: pendentes,
      })
      pendentes = 0
      return
    }
    // A quebra de linha em volta do carimbo não se repete na junção.
    bloco.texto += bloco.texto.endsWith("\n") && parte.startsWith("\n") ? parte.slice(1) : parte
  }
  for (const trecho of proposta.trechos) {
    const cortado = trecho.bloco === 0 && ordenados.length > 0
    if (trecho.tipo === "carimbo") {
      // Nas partes, o carimbo conta na parte em que começa; a que ainda não apareceu o recebe ao aparecer.
      const anterior = cortado
        ? blocos.get(chaveDa(0, parteDe(trecho.inicio)))
        : [...blocos.values()].at(-1)
      if (anterior) anterior.carimbos += 1
      else pendentes += 1
      continue
    }
    if (!cortado) {
      juntar(trecho.bloco, undefined, proposta.texto.slice(trecho.inicio, trecho.fim), trecho)
      continue
    }
    const limites = [trecho.inicio, ...ordenados.filter((c) => c > trecho.inicio && c < trecho.fim), trecho.fim]
    for (let i = 0; i + 1 < limites.length; i++) {
      const inicio = limites[i] as number
      juntar(0, parteDe(inicio), proposta.texto.slice(inicio, limites[i + 1]), trecho)
    }
  }
  // As partes entram na ordem do texto, e a ordenação é estável: só o número reordena.
  return [...blocos.values()].sort((a, b) => a.numero - b.numero)
}

/**
 * Aplica as sugestões da IA aos destinos de agora. A sugestão para o texto
 * antes do primeiro título troca as partes dele de uma vez; a parte do começo
 * sem sugestão fica com o destino que tinha. O trecho para colocar fica sem
 * destino, cortado do vizinho, até o servidor escolher. O resto não muda.
 */
export function comSugestoes(
  destinos: ReadonlyMap<string, DestinoDoBloco>,
  cortes: readonly number[],
  sugestoes: SugestaoDaIa[],
  paraColocar: TrechoParaColocar[] = [],
): {
  destinos: Map<string, DestinoDoBloco>
  cortes: number[]
  motivos: Map<string, string>
  causas: Map<string, CausaDoSemLugar>
} {
  const novos = new Map(destinos)
  const motivos = new Map<string, string>()
  const causas = new Map<string, CausaDoSemLugar>()
  const doPreambulo = [...sugestoes, ...paraColocar].filter((parte) => parte.bloco === 0)
  let novosCortes = [...cortes]
  if (doPreambulo.length > 0) {
    const doComeco = destinos.get(chaveDa(0))
    for (const chave of destinos.keys()) if (chave === "0" || chave.startsWith("0@")) novos.delete(chave)
    if (doComeco) novos.set(chaveDa(0), doComeco)
    novosCortes = [...new Set(doPreambulo.flatMap((s) => (s.inicio === undefined ? [] : [s.inicio])))].sort((a, b) => a - b)
  }
  for (const sugestao of sugestoes) {
    const chave = chaveDa(sugestao.bloco, sugestao.inicio)
    novos.set(chave, sugestao.destino)
    motivos.set(chave, sugestao.motivo)
  }
  for (const trecho of paraColocar) {
    const chave = chaveDa(trecho.bloco, trecho.inicio)
    novos.delete(chave)
    causas.set(chave, trecho.causa)
  }
  return { destinos: novos, cortes: novosCortes, motivos, causas }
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
  destinos: ReadonlyMap<string, DestinoDoBloco>,
  chave: string,
  secoes: SecaoDeDestino[],
): string | undefined {
  const ancoras = new Set(secoes.filter((secao) => secao.ancora).map((secao) => secao.codigo))
  const posicao = blocos.findIndex((bloco) => bloco.chave === chave)
  const anteriores = blocos.slice(0, Math.max(posicao, 0)).reverse()
  for (const bloco of anteriores) {
    const destino = destinos.get(bloco.chave)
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
  destinos: ReadonlyMap<string, DestinoDoBloco>,
  secoes: SecaoDeDestino[],
): string | null {
  for (const bloco of blocos) {
    const destino = destinos.get(bloco.chave)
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
  destinos: ReadonlyMap<string, DestinoDoBloco>,
  secoes: SecaoDeDestino[],
): SecaoDeDestino[] {
  const recebem = new Set<string>()
  for (const bloco of blocos) {
    const destino = destinos.get(bloco.chave)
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
