"use client"

import { DadosDoOrgao } from "@/components/configuracoes/dados-do-orgao"

/** Os dados que o próprio órgão declara (ADR-097 do back-end). */
export default function DadosDoOrgaoPage() {
  return (
    <div className="w-full p-4 sm:p-5 lg:p-7">
      <DadosDoOrgao />
    </div>
  )
}
