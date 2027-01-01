"use client"

import { useSyncExternalStore } from "react"

import { InfoBanner } from "@/components/ui"
import { IconX } from "@/components/ui/icons"

/** O dia em que as telas mudaram: processo aberto depois dele já nasceu na tela nova. */
const MUDANCA = Date.parse("2027-01-01T08:00:00Z")

const TEXTOS = {
  processo: "Os dados, a demanda e as outras peças agora abrem ao clicar no bloco.",
  editor: "A IA agora fica num botão só em cada seção. O resto está em Mais Opções.",
  precos: "Corrigir e retirar um preço agora fica em Opções, na linha dele.",
} as const

const chave = (tela: keyof typeof TEXTOS) => `geradocs:onde-fica:${tela}`
const ouvintes = new Set<() => void>()
/** Sem armazenamento no navegador, fechar vale só nesta visita. */
const fechados = new Set<string>()

function assinar(avisar: () => void) {
  ouvintes.add(avisar)
  return () => ouvintes.delete(avisar)
}

function estaFechado(tela: keyof typeof TEXTOS): boolean {
  if (fechados.has(tela)) return true
  try {
    return window.localStorage.getItem(chave(tela)) !== null
  } catch {
    return false
  }
}

/**
 * Uma linha para quem já usava o sistema achar o que mudou de lugar (§224). Fechada uma vez, não volta naquele navegador.
 * Só aparece em processo aberto antes da mudança.
 */
export function OndeFicaAgora({
  tela,
  criadoEm,
  className,
}: {
  tela: keyof typeof TEXTOS
  criadoEm: string
  className?: string
}) {
  const fechado = useSyncExternalStore(assinar, () => estaFechado(tela), () => true)
  if (fechado || !(Date.parse(criadoEm) < MUDANCA)) return null

  const fechar = () => {
    fechados.add(tela)
    try {
      window.localStorage.setItem(chave(tela), "1")
    } catch {
      /* armazenamento bloqueado: vale só nesta visita */
    }
    ouvintes.forEach((avisar) => avisar())
  }

  return (
    <InfoBanner className={className}>
      <span>{TEXTOS[tela]}</span>{" "}
      <button
        type="button"
        onClick={fechar}
        aria-label="Fechar Aviso"
        className="cursor-pointer border-none bg-transparent p-0 align-middle text-current"
      >
        <IconX size={14} />
      </button>
    </InfoBanner>
  )
}
