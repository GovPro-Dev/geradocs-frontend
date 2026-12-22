"use client"

import { useRouter } from "next/navigation"
import { useEffect } from "react"

/**
 * Leva a um endereço que mudou de lugar, sem deixar o antigo no histórico.
 *
 * As telas que viraram seção de outra (§163) mantêm a rota antiga: os links
 * guardados e os atalhos de outras telas continuam chegando ao lugar certo.
 */
export function Redirecionar({ para }: { para: string }) {
  const router = useRouter()

  useEffect(() => {
    router.replace(para)
  }, [router, para])

  return null
}
