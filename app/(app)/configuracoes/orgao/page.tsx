"use client"

import { DadosDoOrgao } from "@/components/configuracoes/dados-do-orgao"
import { NavegacaoDaPagina } from "@/components/configuracoes/navegacao-da-pagina"
import { SecaoDaPagina } from "@/components/configuracoes/secao-da-pagina"
import { TimbreDoOrgao } from "@/components/configuracoes/timbre-do-orgao"
import { TituloDaPagina } from "@/components/layout/titulo-da-pagina"
import { ModelosDoOrgao } from "@/components/modelos/modelos-do-orgao"
import { NormasDoOrgao } from "@/components/normas/normas-do-orgao"

/** A ordem das seções é a da página: da folha timbrada ao texto dos documentos. */
const SECOES = [
  { id: "timbre", rotulo: "Timbre" },
  { id: "dados-do-orgao", rotulo: "Dados do Órgão" },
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
 */
export default function PadroesDoOrgao() {
  return (
    <div className="w-full p-4 sm:p-5 lg:p-7">
      <TituloDaPagina
        titulo="Padrões do Órgão"
        descricao="O timbre, os dados, as normas e os modelos que valem para todos os documentos do órgão."
      />
      <NavegacaoDaPagina secoes={SECOES} />
      <div className="flex flex-col gap-10">
        <TimbreDoOrgao />
        <SecaoDaPagina
          id="dados-do-orgao"
          titulo="Dados do Órgão"
          descricao="O tamanho do órgão, declarado por ele, ao lado do uso real do mês."
        >
          <DadosDoOrgao />
        </SecaoDaPagina>
        <NormasDoOrgao />
        <ModelosDoOrgao />
      </div>
    </div>
  )
}
