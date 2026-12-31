import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react"

/**
 * O que foi digitado e não salvo, guardado na aba (decisão 150).
 *
 * Cada formulário com texto livre chama `useRascunhoLocal` com uma chave que
 * diz o que ele edita ("apontamento:<manifestação>"), os valores dos campos, o
 * que eles valem sem nada digitado (o salvo, ou vazio) e como recolocá-los. O
 * texto fica no `sessionStorage`: sobrevive à atualização da página e à volta do
 * login, e some quando a aba é fechada.
 */

/** Como abrir o bloco recolhido em volta (decisão 215): o rascunho recuperado não pode ficar escondido. */
export const AbrirOBloco = createContext<(() => void) | null>(null)

const PREFIXO = "geradocs:rascunho:"
const DONO = "geradocs:rascunhos-de"

type Guardado = { base: string; valores: object }

/** Como o rascunho voltou: sobre o mesmo salvo, ou sobre um salvo que mudou depois. */
export type Recuperacao = "mesma-base" | "outra-base"

/** As chaves com texto por salvar num formulário aberto: com alguma, sair da aba pede confirmação. */
const pendentes = new Set<string>()

function avisarAoSair(evento: BeforeUnloadEvent) {
  if (pendentes.size === 0) return
  evento.preventDefault()
  // Navegadores mais antigos só mostram o aviso com o retorno preenchido.
  evento.returnValue = ""
}

let ouvindo = false

function ouvirSaida() {
  if (ouvindo) return
  ouvindo = true
  window.addEventListener("beforeunload", avisarAoSair)
}

/** O armazenamento da aba, ou nada quando o navegador o bloqueia (modo restrito, cota). */
function aba(): Storage | null {
  try {
    return window.sessionStorage
  } catch {
    return null
  }
}

function ler(chave: string): Guardado | null {
  const texto = aba()?.getItem(PREFIXO + chave)
  if (!texto) return null
  try {
    const guardado = JSON.parse(texto) as Partial<Guardado>
    if (typeof guardado.base !== "string" || typeof guardado.valores !== "object" || guardado.valores === null) {
      return null
    }
    return { base: guardado.base, valores: guardado.valores }
  } catch {
    return null
  }
}

function gravar(chave: string, guardado: Guardado) {
  try {
    aba()?.setItem(PREFIXO + chave, JSON.stringify(guardado))
  } catch {
    // Cota cheia: o formulário segue funcionando, só sem a cópia na aba.
  }
}

function remover(chave: string) {
  aba()?.removeItem(PREFIXO + chave)
}

/**
 * Apaga o rascunho de uma chave que a tela já deixou: o editor salva a seção ao
 * trocar de seção, e a resposta chega com outra seção aberta.
 */
export function esquecerRascunho(chave: string) {
  remover(chave)
  pendentes.delete(chave)
}

/** Há rascunho guardado nesta chave: o que abre recolhido pode abrir já aberto. */
export function temRascunho(chave: string) {
  return ler(chave) !== null
}

/** Apaga todos os rascunhos da aba. É o que sair da conta faz. */
export function apagarRascunhos() {
  const armazenamento = aba()
  if (!armazenamento) return
  const chaves: string[] = []
  for (let i = 0; i < armazenamento.length; i++) {
    const chave = String(armazenamento.key(i))
    if (chave.startsWith(PREFIXO)) chaves.push(chave)
  }
  chaves.forEach((chave) => armazenamento.removeItem(chave))
  armazenamento.removeItem(DONO)
}

/**
 * Quem entrou na aba. Os rascunhos de outra pessoa são apagados; os da mesma
 * pessoa, que volta depois de a sessão expirar, ficam.
 */
export function entrarNaAba(usuarioId: string) {
  const dono = aba()?.getItem(DONO)
  if (dono && dono !== usuarioId) apagarRascunhos()
  aba()?.setItem(DONO, usuarioId)
}

export type RascunhoLocal = {
  /** O rascunho que voltou ao abrir, enquanto a pessoa não o descarta nem salva. */
  recuperado: Recuperacao | null
  /** Volta os campos ao valor salvo e apaga o rascunho. */
  descartar: () => void
  /** Depois de salvar: apaga o rascunho, que só volta a ser guardado quando algo mudar. */
  concluir: () => void
}

/**
 * Guarda os campos na aba a cada mudança, e os recoloca uma vez por chave.
 *
 * @param chave o que o formulário edita; `null` desliga (formulário fechado, dado carregando).
 * @param valores o que os campos têm agora.
 * @param base o que os campos têm sem nada digitado: o salvo, ou vazio.
 * @param restaurar recoloca nos campos os valores dados.
 */
export function useRascunhoLocal<T extends object>(
  chave: string | null,
  valores: T,
  base: T,
  restaurar: (valores: T) => void,
): RascunhoLocal {
  const [recuperado, setRecuperado] = useState<Recuperacao | null>(null)
  const lidoPara = useRef<string | null>(null)
  const acabouDeRestaurar = useRef(false)
  const concluidoEm = useRef<string | null>(null)
  const restaurarAtual = useRef(restaurar)
  const textoDosValores = JSON.stringify(valores)
  const textoDaBase = JSON.stringify(base)

  useEffect(() => {
    restaurarAtual.current = restaurar
  }, [restaurar])

  useEffect(() => {
    ouvirSaida()
  }, [])

  // Recoloca o rascunho uma vez por chave, depois de montar: a página estática não tem a aba.
  useEffect(() => {
    if (lidoPara.current === chave) return
    // Desligado, esquece o que leu: religado com a mesma chave, lê de novo antes de o efeito abaixo guardar (§183).
    if (chave === null) {
      lidoPara.current = null
      return
    }
    lidoPara.current = chave
    const guardado = ler(chave)
    if (!guardado || JSON.stringify(guardado.valores) === textoDosValores) return
    acabouDeRestaurar.current = true
    restaurarAtual.current(guardado.valores as T)
    // eslint-disable-next-line react-hooks/set-state-in-effect -- o aviso nasce da leitura da aba, que só existe depois de montar
    setRecuperado(guardado.base === textoDaBase ? "mesma-base" : "outra-base")
  }, [chave, textoDosValores, textoDaBase])

  // Guarda a cada mudança. O que voltou ao salvo, ou acabou de ser salvo, sai da aba.
  useEffect(() => {
    // A leitura acima já marcou a chave: o guardado nunca é sobrescrito antes de lido.
    if (chave === null) return
    if (acabouDeRestaurar.current) {
      // Os campos ainda têm o valor de antes da restauração; a próxima passada guarda o restaurado.
      acabouDeRestaurar.current = false
      return
    }
    if (textoDosValores === textoDaBase || textoDosValores === concluidoEm.current) {
      remover(chave)
      pendentes.delete(chave)
      return
    }
    concluidoEm.current = null
    gravar(chave, { base: textoDaBase, valores: JSON.parse(textoDosValores) as object })
    pendentes.add(chave)
  }, [chave, textoDosValores, textoDaBase])

  // Fechado sem salvar, o formulário deixa o rascunho na aba, mas não segura mais a saída.
  useEffect(() => {
    if (chave === null) return
    return () => {
      pendentes.delete(chave)
    }
  }, [chave])

  const descartar = useCallback(() => {
    if (chave !== null) {
      remover(chave)
      pendentes.delete(chave)
    }
    setRecuperado(null)
    restaurarAtual.current(JSON.parse(textoDaBase) as T)
  }, [chave, textoDaBase])

  const concluir = useCallback(() => {
    if (chave !== null) {
      remover(chave)
      pendentes.delete(chave)
    }
    concluidoEm.current = textoDosValores
    setRecuperado(null)
  }, [chave, textoDosValores])

  return { recuperado, descartar, concluir }
}

/**
 * Abre o formulário que tem rascunho na aba, uma vez por chave, depois de montar:
 * o "Novo Apontamento" fechado pela atualização volta aberto, com o texto.
 */
export function useAbrirComRascunho(chave: string | null, abrir: () => void) {
  const abrirAtual = useRef(abrir)
  const abrirOBloco = useContext(AbrirOBloco)

  useEffect(() => {
    abrirAtual.current = abrir
  }, [abrir])

  useEffect(() => {
    if (chave === null || ler(chave) === null) return
    abrirOBloco?.()
    abrirAtual.current()
  }, [chave, abrirOBloco])
}

/**
 * Abre, uma vez, o primeiro item da lista com rascunho na aba: a linha que
 * estava em edição volta aberta. A lista nula espera os dados chegarem.
 */
export function useAbrirOQueTemRascunho<T>(
  itens: readonly T[] | null | undefined,
  chaveDe: (item: T) => string,
  abrir: (item: T) => void,
) {
  const procurou = useRef(false)
  const chaveAtual = useRef(chaveDe)
  const abrirAtual = useRef(abrir)
  const abrirOBloco = useContext(AbrirOBloco)

  useEffect(() => {
    chaveAtual.current = chaveDe
    abrirAtual.current = abrir
  }, [chaveDe, abrir])

  useEffect(() => {
    if (procurou.current || !itens) return
    procurou.current = true
    const achado = itens.find((item) => ler(chaveAtual.current(item)) !== null)
    if (achado === undefined) return
    abrirOBloco?.()
    abrirAtual.current(achado)
  }, [itens, abrirOBloco])
}

/**
 * Segura a saída da aba enquanto há o que gravar sozinho: o campo que grava
 * depois de uma espera (a fonte de preço digitada) não guarda rascunho, e
 * fechar ou atualizar a aba no meio da espera perderia o texto sem aviso.
 *
 * @param chave o que o campo grava.
 * @param pendente se ainda há texto que não chegou ao servidor.
 */
export function useSegurarSaida(chave: string, pendente: boolean) {
  useEffect(() => {
    ouvirSaida()
  }, [])

  useEffect(() => {
    if (!pendente) return
    pendentes.add(chave)
    return () => {
      pendentes.delete(chave)
    }
  }, [chave, pendente])
}

/** Para os testes: quantos formulários abertos seguram a saída. */
export function formulariosComTextoPorSalvar() {
  return pendentes.size
}
