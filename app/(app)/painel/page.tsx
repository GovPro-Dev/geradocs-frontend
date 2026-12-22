"use client"

import PainelAdmin from "@/app/(app)/admin/PainelAdmin"
import { usePerfil } from "@/lib/api/hooks"

/**
 * O painel do sistema, do administrador geral: entidades e servidores.
 *
 * O dashboard do órgão virou a lista de processos (§163). O servidor e o
 * coordenador que chegam a este endereço são levados para ela pela guarda de
 * sessão, antes de esta página montar.
 */
export default function Painel() {
  return usePerfil() === "admin_geral" ? <PainelAdmin /> : null
}
