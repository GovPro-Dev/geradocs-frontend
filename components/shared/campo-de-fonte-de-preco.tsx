"use client"

import { useState } from "react"

import { Dropdown, Input } from "@/components/ui"
import {
  canonica,
  ehFonteCanonica,
  FONTES_DE_PRECO,
  fundamentoDaFonte,
  OUTRA_FONTE,
} from "@/lib/dominio/fontes-de-preco"

/**
 * A fonte de pesquisa de preços, escolhida entre os parâmetros da lei.
 *
 * <p>São os cinco do Art. 23, § 1º, da Lei 14.133/21, na ordem de preferência
 * da IN SEGES/ME nº 65/2021 — os dois primeiros prioritários, a pesquisa direta
 * com fornecedores por último, porque a IN manda evitar que ela seja a única
 * fonte. O fundamento de cada uma aparece junto: parafrasear artigo de lei em
 * documento de contratação é defeito, não estilo.
 *
 * <p><b>"Outra" existe de propósito.</b> Contratação municipal tem exceção —
 * cotação de consórcio, tabela estadual —, e recusá-la transformaria orientação
 * em obstáculo. O que a plataforma não faz é inventar o artigo dela.
 */
export function CampoDeFonteDePreco({
  value,
  onChange,
  onSairDoCampoLivre,
  daPesquisa,
  ariaLabel = "Fonte de pesquisa de preços",
}: {
  value: string
  onChange: (fonte: string) => void
  /** A pessoa saiu do campo da fonte digitada: quem grava depois de uma espera grava já. */
  onSairDoCampoLivre?: () => void
  /** As fontes que a pesquisa do processo usou, oferecidas na lista quando são mais de uma. */
  daPesquisa?: string | null
  ariaLabel?: string
}) {
  // Fonte fora da lista é campo livre — inclusive a que chega depois, gravada
  // no processo (ADR-051 do back-end), e não só a que estava lá na montagem.
  // Aberto, o campo fica aberto até a pessoa escolher uma fonte da lista:
  // apagar o texto todo para escrever outro não o fecha (decisão 153).
  const [escolheuOutra, setEscolheuOutra] = useState(false)
  const digitada = value !== "" && !ehFonteCanonica(value)
  if (digitada && !escolheuOutra) setEscolheuOutra(true)
  if (ehFonteCanonica(value) && escolheuOutra) setEscolheuOutra(false)
  const livre = escolheuOutra || digitada
  const juntas = [...new Set([value, daPesquisa ?? ""])].filter(
    (fonte) => ehFonteCanonica(fonte) && !FONTES_DE_PRECO.some((daLista) => daLista.rotulo === canonica(fonte)),
  )

  return (
    <div className="flex flex-col gap-2">
      <Dropdown
        value={livre ? OUTRA_FONTE : value}
        ariaLabel={ariaLabel}
        onChange={(escolha) => {
          if (escolha === OUTRA_FONTE) {
            setEscolheuOutra(true)
            onChange("")
            return
          }
          setEscolheuOutra(false)
          onChange(escolha)
        }}
        options={[
          { value: "", label: "Selecione a fonte..." },
          // A pesquisa que usou mais de uma fonte grava todas juntas (§199.4).
          ...juntas.map((fonte) => ({ value: fonte, label: `${fonte} (${fundamentoDaFonte(fonte)})` })),
          ...FONTES_DE_PRECO.map((fonte) => ({
            value: fonte.rotulo,
            label: `${fonte.rotulo} (${fonte.fundamento})`,
          })),
          { value: OUTRA_FONTE, label: "Outra (informar)" },
        ]}
      />
      {livre && (
        <Input
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onBlur={onSairDoCampoLivre}
          ariaLabel={`${ariaLabel}: informe qual`}
          placeholder="Ex: cotação obtida junto ao consórcio intermunicipal"
        />
      )}
    </div>
  )
}
