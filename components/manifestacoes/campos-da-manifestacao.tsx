"use client"

import { useId } from "react"

import { DateInput, Dropdown, FormField, Input } from "@/components/ui"
import { LEI_14133_PUBLICADA, TIPOS_DE_MANIFESTACAO } from "@/lib/dominio"
import { dataBrasiliaISO } from "@/lib/format"
import type { DadosDaManifestacao, TipoDeManifestacao } from "@/lib/types"

const OPCOES_DE_TIPO = TIPOS_DE_MANIFESTACAO.map((t) => ({ value: t.codigo, label: t.rotulo }))

/**
 * Os dados da manifestação (ADR-111 do back-end): tipo e emissor obrigatórios;
 * os dois números, a data e a peça, opcionais. A numeração é dupla nos autos
 * (Parecer 149 e Parecer nº 000085/2026 no protocolo), e os dois ficam.
 */
export function CamposDaManifestacao({
  valor,
  onChange,
  tipoFixo = false,
}: {
  valor: DadosDaManifestacao
  onChange: (valor: DadosDaManifestacao) => void
  /** O servidor fixa o tipo, como na homologação lida pela IA: mostra sem deixar trocar. */
  tipoFixo?: boolean
}) {
  const id = useId()
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <FormField label="Tipo" required>
        {tipoFixo ? (
          <p className="m-0 py-2 text-base text-text-1">
            {OPCOES_DE_TIPO.find((opcao) => opcao.value === valor.tipo)?.label}
          </p>
        ) : (
          <Dropdown
            value={valor.tipo}
            onChange={(tipo) => onChange({ ...valor, tipo: tipo as TipoDeManifestacao })}
            options={OPCOES_DE_TIPO}
          />
        )}
      </FormField>
      <FormField label="Órgão ou Unidade Emissora" required htmlFor={`${id}-emissor`}>
        <Input
          id={`${id}-emissor`}
          value={valor.emissor}
          onChange={(e) => onChange({ ...valor, emissor: e.target.value })}
          placeholder="Procuradoria-Geral do Município"
        />
      </FormField>
      <FormField label="Nº do Emissor" htmlFor={`${id}-numero`}>
        <Input
          id={`${id}-numero`}
          value={valor.numeroDoEmissor}
          onChange={(e) => onChange({ ...valor, numeroDoEmissor: e.target.value })}
          placeholder="149/2026"
        />
      </FormField>
      <FormField label="Nº no Protocolo" htmlFor={`${id}-protocolo`}>
        <Input
          id={`${id}-protocolo`}
          value={valor.protocolo}
          onChange={(e) => onChange({ ...valor, protocolo: e.target.value })}
          placeholder="Opcional"
        />
      </FormField>
      <FormField label="Data" htmlFor={`${id}-data`}>
        <DateInput
          id={`${id}-data`}
          value={valor.emitidaEm}
          onChange={(emitidaEm) => onChange({ ...valor, emitidaEm })}
          min={LEI_14133_PUBLICADA}
          max={dataBrasiliaISO()}
        />
      </FormField>
      <FormField label="Peça ou Folhas" htmlFor={`${id}-peca`}>
        <Input
          id={`${id}-peca`}
          value={valor.peca}
          onChange={(e) => onChange({ ...valor, peca: e.target.value })}
          placeholder="Peça 16 ou fls. 103/123"
        />
      </FormField>
    </div>
  )
}
