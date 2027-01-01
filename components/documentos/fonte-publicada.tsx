"use client"

import { Dropdown, FormField, Input } from "@/components/ui"
import type { EncargosSociais, TipoDaFontePublicada } from "@/lib/api/procurement-client"
import {
  ehTabelaDeObra,
  ENCARGOS_SOCIAIS,
  type FormularioDaFonte,
  mascaraDoMes,
  MAXIMO_DO_CODIGO,
  MAXIMO_DO_NOME,
  tiposDaFonte,
  UFS_DA_TABELA,
} from "@/lib/dominio/fonte-publicada"

/** Um endereço colado com rastreio passa dos 500 que o servidor aceita: o campo recebe, e o botão diz o que falta. */
const ENDERECO_NO_CAMPO = 2000

/**
 * O registro guiado do preço de tabela, sítio ou mídia (§176): cada fonte pede só o que permite achar o preço de
 * novo. SINAPI e SICRO pedem código, UF, mês e encargos; o sítio, o endereço; a mídia, o nome da publicação.
 */
export function CamposDaFontePublicada({
  fonte,
  formulario,
  onChange,
}: {
  /** A fonte escolhida na lista: diz quais tabelas ou publicações oferecer. */
  fonte: string
  formulario: FormularioDaFonte
  onChange: (formulario: FormularioDaFonte) => void
}) {
  const trocar = (campos: Partial<FormularioDaFonte>) => onChange({ ...formulario, ...campos })
  const { tipo } = formulario
  const deObra = ehTabelaDeObra(tipo)
  const deTabela = deObra || tipo === "FEDERAL_TABLE"
  const opcoes = tiposDaFonte(fonte)
  const rotulo = opcoes.some((opcao) => opcao.value === "WEBSITE") ? "Onde o Preço Foi Visto" : "Tabela"
  const rotuloDoNome =
    tipo === "FEDERAL_TABLE" ? "Nome da Tabela" : tipo === "MEDIA" ? "Nome da Publicação" : "Nome do Sítio"

  return (
    <div className="grid grid-cols-1 items-start gap-4 rounded-lg border border-border bg-ice p-3 sm:col-span-2 sm:grid-cols-2">
      <FormField label={rotulo} required>
        <Dropdown
          value={tipo}
          ariaLabel={rotulo}
          placeholder="Selecione..."
          options={opcoes}
          onChange={(valor) => trocar({ tipo: valor as TipoDaFontePublicada })}
        />
      </FormField>

      {(tipo === "FEDERAL_TABLE" || tipo === "MEDIA" || tipo === "WEBSITE") && (
        <FormField
          label={rotuloDoNome}
          required={tipo !== "WEBSITE"}
        >
          <Input
            value={formulario.nome}
            onChange={(e) => trocar({ nome: e.target.value.slice(0, MAXIMO_DO_NOME) })}
            ariaLabel={rotuloDoNome}
            placeholder={
              tipo === "FEDERAL_TABLE"
                ? "Ex: Tabela SUS (SIGTAP)"
                : tipo === "MEDIA"
                  ? "Ex: Guia da Farmácia"
                  : "Ex: Loja Exemplo"
            }
          />
        </FormField>
      )}

      {deTabela && (
        <>
          <FormField
            label="Código na Tabela"
            required={deObra}
            hint={deObra ? "O da composição ou do insumo." : undefined}
          >
            <Input
              value={formulario.codigo}
              onChange={(e) => trocar({ codigo: e.target.value.slice(0, MAXIMO_DO_CODIGO) })}
              ariaLabel="Código na Tabela"
              placeholder="Ex: 88309"
            />
          </FormField>
          <FormField label="Estado da Tabela" required={deObra}>
            <Dropdown
              value={formulario.uf}
              ariaLabel="Estado da Tabela"
              options={UFS_DA_TABELA}
              onChange={(uf) => trocar({ uf })}
            />
          </FormField>
          <FormField label="Mês de Referência" required>
            <Input
              value={formulario.mes}
              onChange={(e) => trocar({ mes: mascaraDoMes(e.target.value) })}
              inputMode="numeric"
              ariaLabel="Mês de Referência"
              placeholder="mm/aaaa"
            />
          </FormField>
        </>
      )}

      {deObra && (
        <FormField label="Encargos Sociais" required>
          <Dropdown
            value={formulario.encargos}
            ariaLabel="Encargos Sociais"
            placeholder="Selecione..."
            options={ENCARGOS_SOCIAIS}
            onChange={(valor) => trocar({ encargos: valor as EncargosSociais })}
          />
        </FormField>
      )}

      {tipo !== "" && (
        <div className="min-w-0 sm:col-span-2">
          <FormField
            label="Endereço da Página"
            required={tipo === "WEBSITE"}
            hint={tipo === "WEBSITE" ? "Anexe também a captura da página, com a data e a hora visíveis." : undefined}
          >
            <Input
              value={formulario.endereco}
              onChange={(e) => trocar({ endereco: e.target.value.slice(0, ENDERECO_NO_CAMPO) })}
              ariaLabel="Endereço da Página"
              placeholder="Ex: https://www.loja.com.br/produto"
            />
          </FormField>
        </div>
      )}
    </div>
  )
}
