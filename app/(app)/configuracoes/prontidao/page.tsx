"use client"

import { ProntidaoDoOrgao } from "@/components/configuracoes/prontidao-do-orgao"
import { Redirecionar } from "@/components/layout/redirecionar"
import { usePerfil } from "@/lib/api/hooks"
import { ROTA_PADROES } from "@/lib/auth/acesso"

/**
 * O painel de prontidão do órgão (ADR-101 do back-end), para os servidores. Para o coordenador ele é o topo dos
 * Padrões do Órgão, e este endereço leva para lá (decisão 220).
 */
export default function ProntidaoPage() {
  if (usePerfil() === "coordenador") return <Redirecionar para={ROTA_PADROES} />
  return (
    <div className="w-full p-4 sm:p-5 lg:p-7">
      <ProntidaoDoOrgao />
    </div>
  )
}
