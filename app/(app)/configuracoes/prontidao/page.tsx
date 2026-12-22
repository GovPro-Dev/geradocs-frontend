"use client"

import { TituloDaPagina } from "@/components/layout/titulo-da-pagina"
import { ProntidaoDoOrgao } from "@/components/configuracoes/prontidao-do-orgao"

/** O painel de prontidão do órgão (ADR-101 do back-end), para o coordenador e os servidores. */
export default function ProntidaoPage() {
  return (
    <div className="w-full p-4 sm:p-5 lg:p-7">
      <TituloDaPagina titulo="Prontidão do Órgão" />
      <ProntidaoDoOrgao />
    </div>
  )
}
