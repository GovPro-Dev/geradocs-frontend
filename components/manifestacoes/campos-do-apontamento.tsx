"use client"

import { useId, useState } from "react"

import { Dropdown, FormField, Input, Textarea, ValidationMsg } from "@/components/ui"
import { useSecoes } from "@/lib/api/hooks"
import { CATALOGO } from "@/lib/documentos/catalogo"
import { trechoEstaNoTexto } from "@/lib/dominio"
import type { Apontamento, ApontamentoInput, TipoDocumento } from "@/lib/types"

/** O valor do seletor para "sem documento": o item é do processo. */
const DO_PROCESSO = ""

/**
 * Os campos do apontamento: resumo, trecho conferido no texto, página, alvo e
 * se condiciona o seguimento. Servem ao registro manual e à revisão do que a
 * IA propôs (ADR-111 e ADR-112 do back-end).
 */
export function CamposDoApontamento({
  processoId,
  documentos,
  texto,
  valor,
  onChange,
  anterior,
}: {
  processoId: string
  /** Os documentos previstos no processo: só eles podem ser alvo. */
  documentos: TipoDocumento[]
  /** O texto em que o trecho é conferido. */
  texto: string
  valor: ApontamentoInput
  onChange: (valor: ApontamentoInput) => void
  /** O apontamento em correção: o alvo que saiu do processo continua escolhido nele. */
  anterior?: Apontamento
}) {
  const id = useId()
  const [paginaDigitada, setPaginaDigitada] = useState(valor.pagina ? String(valor.pagina) : "")
  const secoes = useSecoes(processoId, valor.documentoAlvo ?? "ETP", valor.documentoAlvo !== null)
  const trechoFora = valor.trecho.trim().length > 0 && !trechoEstaNoTexto(valor.trecho, texto)
  // O que foi digitado vale enquanto diz a mesma página; a que voltou do rascunho (decisão 150) aparece como é.
  const paginaMostrada =
    (paginaDigitada === "" ? null : Number(paginaDigitada)) === valor.pagina
      ? paginaDigitada
      : valor.pagina === null
        ? ""
        : String(valor.pagina)

  // O documento que saiu do processo continua escolhido no item antigo, para a correção não o perder.
  const opcoesDeDocumento = [
    { value: DO_PROCESSO, label: "Processo (sem documento)" },
    ...Array.from(new Set([...documentos, ...(anterior?.documentoAlvo ? [anterior.documentoAlvo] : [])])).map((t) => ({
      value: t,
      label: CATALOGO[t].titulo,
    })),
  ]
  const opcoesDeSecao = [
    { value: "", label: "Sem seção" },
    ...(secoes.data ?? []).map((s) => ({ value: s.id, label: s.titulo })),
    ...(anterior?.secaoAlvo &&
    valor.documentoAlvo === anterior.documentoAlvo &&
    !(secoes.data ?? []).some((s) => s.id === anterior.secaoAlvo?.codigo)
      ? [{ value: anterior.secaoAlvo.codigo, label: anterior.secaoAlvo.titulo }]
      : []),
  ]

  return (
    <>
      <FormField label="Resumo" required htmlFor={`${id}-resumo`}>
        <Textarea
          id={`${id}-resumo`}
          rows={2}
          value={valor.resumo}
          onChange={(e) => onChange({ ...valor, resumo: e.target.value })}
          placeholder="O que a manifestação pede, em uma frase."
        />
      </FormField>
      <FormField
        label="Trecho da Manifestação"
        required
        htmlFor={`${id}-trecho`}
        hint="Copie do arquivo, exatamente como está. Quebras de linha e espaços a mais não contam."
      >
        <Textarea
          id={`${id}-trecho`}
          rows={4}
          value={valor.trecho}
          onChange={(e) => onChange({ ...valor, trecho: e.target.value })}
        />
        {trechoFora && (
          <ValidationMsg
            type="error"
            msg="O trecho não está no texto da manifestação. Copie o trecho exatamente como está nela."
          />
        )}
      </FormField>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <FormField label="Página" htmlFor={`${id}-pagina`} tip="Em branco no PDF com texto, a plataforma acha a página.">
          <Input
            id={`${id}-pagina`}
            inputMode="numeric"
            value={paginaMostrada}
            onChange={(e) => {
              const digitos = e.target.value.replace(/\D/g, "")
              setPaginaDigitada(digitos)
              onChange({ ...valor, pagina: digitos === "" ? null : Number(digitos) })
            }}
            placeholder="Opcional"
          />
        </FormField>
        <FormField label="Documento">
          <Dropdown
            value={valor.documentoAlvo ?? DO_PROCESSO}
            onChange={(escolhido) =>
              onChange({
                ...valor,
                documentoAlvo: escolhido === DO_PROCESSO ? null : (escolhido as TipoDocumento),
                secaoAlvo: null,
              })
            }
            options={opcoesDeDocumento}
          />
        </FormField>
        <FormField label="Seção">
          {valor.documentoAlvo === null ? (
            <p className="m-0 py-2 text-sm text-text-muted">Escolha o documento primeiro.</p>
          ) : secoes.isPending ? (
            <p className="m-0 py-2 text-sm text-text-muted">Carregando as seções...</p>
          ) : secoes.isError ? (
            <p className="m-0 py-2 text-sm text-danger">Não foi possível carregar as seções.</p>
          ) : (
            <Dropdown
              value={valor.secaoAlvo ?? ""}
              onChange={(escolhida) => onChange({ ...valor, secaoAlvo: escolhida === "" ? null : escolhida })}
              options={opcoesDeSecao}
            />
          )}
        </FormField>
      </div>
      <label htmlFor={`${id}-condiciona`} className="flex cursor-pointer items-start gap-2 text-sm text-text-2">
        <input
          id={`${id}-condiciona`}
          type="checkbox"
          className="mt-0.5 size-4 accent-royal"
          checked={valor.condicionaSeguimento}
          onChange={(e) => onChange({ ...valor, condicionaSeguimento: e.target.checked })}
        />
        <span>Condiciona o seguimento do processo (por exemplo, &quot;desde que observadas as diligências&quot;).</span>
      </label>
    </>
  )
}
