"use client"

import { CabecalhoComSecoes } from "@/components/configuracoes/cabecalho-com-secoes"
import { ProntidaoNosPadroes } from "@/components/configuracoes/prontidao-do-orgao"
import { TimbreDoOrgao } from "@/components/configuracoes/timbre-do-orgao"
import { ModelosDoOrgao } from "@/components/modelos/modelos-do-orgao"
import { NormasDoOrgao } from "@/components/normas/normas-do-orgao"

/** A ordem das seções é a da página: o que falta ao órgão, e depois da folha timbrada ao texto dos documentos. */
const SECOES = [
  { id: "prontidao", rotulo: "Prontidão" },
  { id: "timbre", rotulo: "Timbre" },
  { id: "normas", rotulo: "Normas" },
  { id: "modelos", rotulo: "Modelos" },
]

/**
 * Padrões do Órgão (§163): o que é particular de cada órgão e vale para todos
 * os documentos dele.
 *
 * Eram quatro menus (Timbre, Dados do Órgão, Normas do Órgão e Modelos do
 * Órgão). Os quatro tratam da mesma coisa, a padronização do órgão, e quem
 * mantém é sempre o coordenador: viraram uma tela, com uma seção para cada um
 * e a navegação no alto. Os endereços antigos levam à seção correspondente.
 *
 * A Prontidão do Órgão é o topo (decisão 220): diz o que falta e leva à seção onde
 * se resolve. As outras seções nascem recolhidas. Dados do Órgão saiu (decisão 226).
 */
export default function PadroesDoOrgao() {
  return (
    <div className="w-full p-4 sm:p-5 lg:p-7">
      <CabecalhoComSecoes
        titulo="Padrões do Órgão"
        descricao="O timbre, as normas e os modelos que valem para todos os documentos do órgão."
        secoes={SECOES}
      />
      <div className="flex flex-col gap-4">
        <ProntidaoNosPadroes />
        <TimbreDoOrgao />
        <NormasDoOrgao />
        <ModelosDoOrgao />
      </div>
    </div>
  )
}
