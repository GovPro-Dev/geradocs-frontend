"use client"

import { useId, useState } from "react"

import { Button, Checkbox, Dropdown, FormField, InfoBanner, Input, ValidationMsg } from "@/components/ui"
import { InlineSpinner } from "@/components/shared/estados"
import { useToast } from "@/components/shared/providers"
import type { NormaDaPesquisa as Norma, TipoDaNorma } from "@/lib/api/conferencia-da-pesquisa-client"
import { useNormaDaPesquisa, useNormas, useTrocarNormaDaPesquisa } from "@/lib/api/hooks"
import {
  errosDaNorma,
  escolhaDaNorma,
  formularioDaNorma,
  fraseDoMotivo,
  fraseDosParametros,
  ROTULO_DO_TIPO_DA_NORMA,
  type FormularioDaNorma,
} from "@/lib/dominio/conferencia-da-pesquisa"
import { citacaoDaNorma } from "@/lib/normas/norma"

/**
 * Pesquisa de Preços: a norma que a entidade segue na cotação (§172; ADR-157 do back-end).
 *
 * <p>A IN 65/2021 é federal: o município só a segue se a adotou, se tem regulamento próprio que a repete, ou
 * quando o processo usa recurso da União. Aqui a coordenação diz qual vale, e a conferência da Cotação passa a
 * cobrar por ela. Todo servidor lê; só a coordenação troca.
 */
export function NormaDaPesquisaDePrecos({ coordenador }: { coordenador: boolean }) {
  const norma = useNormaDaPesquisa()
  const tituloId = useId()
  const [alterando, setAlterando] = useState(false)

  return (
    <section aria-labelledby={tituloId} className="mb-5 rounded-card border border-border bg-surface p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 id={tituloId} className="m-0 font-display text-lg font-bold text-text-1">
            Pesquisa de Preços
          </h3>
          <p className="m-0 mt-1 text-sm text-text-3">A norma que a Cotação segue ao conferir a pesquisa.</p>
        </div>
        {coordenador && norma.isSuccess && !alterando && (
          <Button size="sm" variant="secondary" onClick={() => setAlterando(true)}>
            Alterar Norma
          </Button>
        )}
      </div>

      {norma.isPending ? (
        <div className="mt-3">
          <InlineSpinner label="Carregando a norma da pesquisa..." />
        </div>
      ) : norma.isError ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <p className="m-0 text-sm text-tint-danger-fg">Não foi possível ler a norma da pesquisa de preços.</p>
          <Button size="sm" variant="ghost" onClick={() => void norma.refetch()}>
            Tentar de Novo
          </Button>
        </div>
      ) : alterando ? (
        <FormularioDaNormaDaPesquisa norma={norma.data} onFechar={() => setAlterando(false)} />
      ) : (
        <NormaQueVale norma={norma.data} coordenador={coordenador} />
      )}
    </section>
  )
}

function NormaQueVale({ norma, coordenador }: { norma: Norma; coordenador: boolean }) {
  const motivo = fraseDoMotivo(norma.vigente)
  return (
    <div className="mt-3">
      <p className="m-0 text-base text-text-1">
        <strong>{norma.vigente.rotulo}</strong>
      </p>
      <p className="m-0 mt-0.5 text-sm text-text-3">{fraseDosParametros(norma.vigente.parametros)}</p>
      {motivo &&
        (norma.vigente.motivo === "REGULATION_NOT_IN_FORCE" || norma.vigente.motivo === "REGULATION_REPLACED" ? (
          <InfoBanner tone={norma.vigente.motivo === "REGULATION_REPLACED" ? "info" : "warning"} className="mt-2">
            {motivo}
          </InfoBanner>
        ) : (
          <p className="m-0 mt-1 text-sm text-text-3">{motivo}</p>
        ))}
      {!coordenador && <p className="m-0 mt-1 text-sm text-text-3">Quem escolhe a norma é a coordenação do órgão.</p>}
    </div>
  )
}

function FormularioDaNormaDaPesquisa({ norma, onFechar }: { norma: Norma; onFechar: () => void }) {
  const showToast = useToast()
  const { normas } = useNormas()
  const trocar = useTrocarNormaDaPesquisa()
  const [formulario, setFormulario] = useState<FormularioDaNorma>(() =>
    // A escolhida que foi substituída não está mais na lista: o formulário abre com a que vale no lugar dela (§199).
    formularioDaNorma(norma.vigente.motivo === "REGULATION_REPLACED" ? norma.vigente.parametros : norma.escolhida),
  )
  const [tentou, setTentou] = useState(false)
  const aprovacaoId = useId()
  const semPrazoId = useId()

  // Só norma em vigor que não seja jurisprudência: é o que o servidor da API aceita.
  const disponiveis = (normas.data ?? []).filter((n) => n.vigente && n.especie !== "JURISPRUDENCE")
  const erros = errosDaNorma(formulario)
  const alterar = <C extends keyof FormularioDaNorma>(campo: C, valor: FormularioDaNorma[C]) =>
    setFormulario((atual) => ({ ...atual, [campo]: valor }))

  const salvar = () => {
    setTentou(true)
    if (Object.keys(erros).length > 0) return
    trocar.mutate(escolhaDaNorma(formulario), {
      onSuccess: () => {
        showToast("Norma da pesquisa de preços salva.")
        onFechar()
      },
      onError: (erro) => showToast(erro instanceof Error ? erro.message : "Não foi possível salvar a norma."),
    })
  }

  return (
    <div className="mt-4 flex flex-col gap-4">
      <FormField label="Norma" required>
        <Dropdown
          value={formulario.tipo}
          onChange={(valor) => alterar("tipo", valor as TipoDaNorma)}
          ariaLabel="Norma da pesquisa de preços"
          options={Object.entries(ROTULO_DO_TIPO_DA_NORMA).map(([value, label]) => ({ value, label }))}
        />
      </FormField>

      {formulario.tipo === "IN_65" && (
        <p className="m-0 text-sm text-text-3">
          Mínimo de 3 preços por item, contratação de até 12 meses, orçamento de até 6 meses e aprovação da autoridade abaixo do mínimo.
        </p>
      )}
      {formulario.tipo === "LAW_ONLY" && (
        <p className="m-0 text-sm text-text-3">
          Sem regulamento próprio: valem só os prazos do Art. 23, § 1º, da Lei nº 14.133/2021, sem mínimo de três
          preços nem preferência de fonte.
        </p>
      )}
      {formulario.tipo === "ORGANIZATION" && (
        <>
          <FormField label="Norma do órgão" required>
            {normas.isPending ? (
              <InlineSpinner label="Carregando normas..." />
            ) : disponiveis.length === 0 ? (
              <p className="m-0 text-sm text-text-3">
                Nenhuma norma em vigor. Cadastre o regulamento em Nova Norma.
              </p>
            ) : (
              <Dropdown
                value={formulario.normaDoOrgaoId}
                onChange={(valor) => alterar("normaDoOrgaoId", valor)}
                ariaLabel="Norma do órgão"
                options={[
                  { value: "", label: "Escolha" },
                  ...disponiveis.map((n) => ({ value: n.id, label: citacaoDaNorma(n) })),
                ]}
              />
            )}
            {tentou && erros.normaDoOrgaoId && <ValidationMsg type="error" msg={erros.normaDoOrgaoId} />}
          </FormField>
          <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2">
            <FormField label="Mínimo de preços por item" required>
              <Input
                value={formulario.minimoDePrecos}
                onChange={(e) => alterar("minimoDePrecos", e.target.value)}
                inputMode="numeric"
                ariaLabel="Mínimo de preços por item"
              />
              {tentou && erros.minimoDePrecos && <ValidationMsg type="error" msg={erros.minimoDePrecos} />}
            </FormField>
            <FormField label="Contratação similar, em meses" required>
              <Input
                value={formulario.mesesDaSimilar}
                onChange={(e) => alterar("mesesDaSimilar", e.target.value)}
                inputMode="numeric"
                ariaLabel="Contratação similar, em meses"
              />
              {tentou && erros.mesesDaSimilar && <ValidationMsg type="error" msg={erros.mesesDaSimilar} />}
            </FormField>
            <FormField label="Orçamento de fornecedor, em meses" required>
              <Input
                value={formulario.mesesDoOrcamento}
                onChange={(e) => alterar("mesesDoOrcamento", e.target.value)}
                inputMode="numeric"
                ariaLabel="Orçamento de fornecedor, em meses"
              />
              {tentou && erros.mesesDoOrcamento && <ValidationMsg type="error" msg={erros.mesesDoOrcamento} />}
            </FormField>
            <FormField label="Validade da pesquisa, em meses" required={!formulario.semPrazoProprio}>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <div className="min-w-36 flex-1">
                  <Input
                    value={formulario.semPrazoProprio ? "" : formulario.mesesDeValidade}
                    onChange={(e) => alterar("mesesDeValidade", e.target.value)}
                    inputMode="numeric"
                    ariaLabel="Validade da pesquisa, em meses"
                    placeholder={formulario.semPrazoProprio ? "Não se aplica" : "Ex.: 6"}
                    disabled={formulario.semPrazoProprio}
                  />
                </div>
                <label htmlFor={semPrazoId} className="flex cursor-pointer items-center gap-2 text-base text-text-1">
                  <Checkbox
                    id={semPrazoId}
                    checked={formulario.semPrazoProprio}
                    onChange={(marcada) => alterar("semPrazoProprio", marcada)}
                  />
                  Sem prazo próprio
                </label>
              </div>
              {tentou && erros.mesesDeValidade && <ValidationMsg type="error" msg={erros.mesesDeValidade} />}
            </FormField>
          </div>
          <FormField label="Aprovação da autoridade">
            <label
              htmlFor={aprovacaoId}
              className="flex cursor-pointer items-start gap-3 rounded-lg border border-border bg-surface px-3.5 py-3 text-base text-text-1"
            >
              <Checkbox
                id={aprovacaoId}
                checked={formulario.aprovacaoAbaixoDoMinimo}
                onChange={(marcada) => alterar("aprovacaoAbaixoDoMinimo", marcada)}
                className="mt-0.5"
              />
              <span>Pedir quando o item ficar abaixo do mínimo. A Cotação sai com a linha &quot;De acordo&quot; para assinar.</span>
            </label>
          </FormField>
        </>
      )}

      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button variant="secondary" onClick={onFechar}>
          Cancelar
        </Button>
        <Button onClick={salvar}>{trocar.isPending ? "Salvando..." : "Salvar Norma"}</Button>
      </div>
    </div>
  )
}
