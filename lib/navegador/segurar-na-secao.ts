/** O que mostra que a pessoa assumiu a rolagem: a partir daí a página não a leva mais. */
export const EVENTOS_DA_PESSOA = ["wheel", "touchstart", "keydown", "pointerdown"] as const

/**
 * Leva à seção e a mantém no alto enquanto a página carrega: o que está acima
 * dela ainda cresce e a empurraria para baixo. A rolagem é refeita a cada
 * mudança de altura do conteúdo, por até 4 segundos ou até a pessoa mexer.
 *
 * @param area o que rola e recebe os gestos da pessoa.
 * @param conteudo o que muda de altura.
 * @param aoSoltar chamado quando o prazo acaba ou a pessoa mexe; não ao desmontar.
 * @returns como parar, ao desmontar.
 */
export function segurarNaSecao(id: string, area: Element, conteudo: Element, aoSoltar?: () => void): () => void {
  const rolar = () => document.getElementById(id)?.scrollIntoView({ block: "start" })
  rolar()
  const observador = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(rolar)
  observador?.observe(conteudo)
  const parar = () => {
    observador?.disconnect()
    clearTimeout(prazo)
    for (const evento of EVENTOS_DA_PESSOA) area.removeEventListener(evento, soltar)
  }
  const soltar = () => {
    parar()
    aoSoltar?.()
  }
  const prazo = setTimeout(soltar, 4000)
  for (const evento of EVENTOS_DA_PESSOA) area.addEventListener(evento, soltar, { passive: true })
  return parar
}
