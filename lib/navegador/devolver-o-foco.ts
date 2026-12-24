import { useEffect, useRef, type RefObject } from "react"

/** Ao fechar o quadro que o botão abriu, o foco volta a ele, se ficou sem dono. */
export function useDevolverOFoco(aberto: boolean, botao: RefObject<HTMLElement | null>) {
  const abriu = useRef(false)
  useEffect(() => {
    if (aberto) {
      abriu.current = true
      return
    }
    if (!abriu.current) return
    abriu.current = false
    if (document.activeElement === null || document.activeElement === document.body) {
      botao.current?.querySelector("button")?.focus()
    }
  }, [aberto, botao])
}
