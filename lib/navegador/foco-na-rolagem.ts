const FOCAVEL = "a[href],button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled)"

/**
 * Referência da área com rolagem própria (tabela larga, lista alta): quem usa só o teclado precisa parar nela para rolar com
 * as setas. Só entra na ordem do Tab quando há o que rolar e nada dentro recebe foco (§221).
 */
export function focoNaRolagem(area: HTMLElement | null) {
  if (!area) return undefined
  const acertar = () => {
    const rola = area.scrollWidth > area.clientWidth || area.scrollHeight > area.clientHeight
    if (rola && !area.querySelector(FOCAVEL)) area.tabIndex = 0
    else area.removeAttribute("tabindex")
  }
  acertar()
  if (typeof ResizeObserver === "undefined") return undefined
  const observador = new ResizeObserver(acertar)
  observador.observe(area)
  if (area.firstElementChild) observador.observe(area.firstElementChild)
  return () => observador.disconnect()
}
