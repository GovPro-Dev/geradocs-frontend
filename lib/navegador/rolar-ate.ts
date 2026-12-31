/** Por quanto tempo a tela segue levando ao alvo depois de ele aparecer. */
const JANELA_DA_ROLAGEM_MS = 4_000

/** O que diz que a pessoa assumiu a página: daí em diante a tela não rola mais sozinha. */
const GESTOS_DA_PESSOA = ["wheel", "touchstart", "pointerdown", "keydown"] as const

/**
 * Rola até o alvo de um link e segue nele enquanto o que está acima carrega.
 *
 * <p>O alvo aparece antes do que fica acima dele: os valores, a demanda e as outras peças têm consulta própria e o
 * empurram para baixo quando chegam. Por isso rola de novo cada vez que ele muda de lugar dentro da tela, por alguns
 * segundos, e para assim que a pessoa rola, toca, clica ou usa o teclado. Quem pede menos movimento ao sistema vai
 * direto, sem animação. Sem `ResizeObserver` no navegador, rola uma vez.
 *
 * @returns como parar, para a limpeza do efeito
 */
export function rolarAte(alvo: HTMLElement, block: "center" | "start"): () => void {
  const reduzido = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false
  const rolar = () => alvo.scrollIntoView({ behavior: reduzido ? "auto" : "smooth", block })
  rolar()

  const tela = alvo.parentElement
  if (tela === null || typeof ResizeObserver === "undefined") return () => {}
  // A distância do alvo ao topo da tela: só muda quando muda a altura do que está acima dele.
  const distancia = () => alvo.getBoundingClientRect().top - tela.getBoundingClientRect().top
  let ultima = distancia()
  const observador = new ResizeObserver(() => {
    const agora = distancia()
    if (agora === ultima) return
    ultima = agora
    rolar()
  })
  let prazo = 0
  const parar = () => {
    observador.disconnect()
    window.clearTimeout(prazo)
    for (const gesto of GESTOS_DA_PESSOA) window.removeEventListener(gesto, parar)
  }
  prazo = window.setTimeout(parar, JANELA_DA_ROLAGEM_MS)
  for (const gesto of GESTOS_DA_PESSOA) window.addEventListener(gesto, parar, { passive: true })
  observador.observe(tela)
  return parar
}
