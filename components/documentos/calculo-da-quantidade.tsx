"use client"

import { useId, useState } from "react"

import { Button, Dropdown, FormField, Input, QuantityInput } from "@/components/ui"
import { IconCheck, IconPlus, IconTrash } from "@/components/ui/icons"
import { Lista } from "@/components/shared/lista"
import { useToast } from "@/components/shared/providers"
import {
  useCalculoDaQuantidade,
  useGravarCalculoDaQuantidade,
  useProcesso,
  useRetirarCalculoDaQuantidade,
} from "@/lib/api/hooks"
import type { CalculoDaQuantidade as Calculo, CodigoDoMetodo, MetodoDeQuantidade } from "@/lib/api/quantidade-client"
import { dadosDoForm, formDosDados, type FormDaQuantidade } from "@/lib/documentos/quantidade"

/** O limite de locais do servidor. */
const MAX_LOCAIS = 40

/**
 * O cálculo da quantidade do ETP 4 (decisão 203; ADR-193 do back-end): a pessoa informa os números, o sistema faz a
 * conta e a memória vai ao texto. Usar é opcional: quem já tem a memória pronta escreve direto na seção.
 */
export function CalculoDaQuantidade({
  processoId,
  onLevarAoTexto,
}: {
  processoId: string
  onLevarAoTexto: (memoria: string) => void
}) {
  const consulta = useCalculoDaQuantidade(processoId)
  const encerrado = useProcesso(processoId).data?.encerradoEm != null
  const [aberto, setAberto] = useState(false)
  const titulo = useId()

  // A API anterior à ADR-193 não tem a rota: a seção segue como era.
  if (!consulta.data || encerrado) return null
  const calculo = consulta.data

  return (
    <section aria-labelledby={titulo} className="mb-3 rounded-card border border-border bg-surface p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-64">
          <h3 id={titulo} className="m-0 font-display text-md font-bold text-text-1">
            Cálculo da Quantidade
          </h3>
          <p className="mt-1 mb-0 text-base text-text-muted">
            {calculo.total
              ? `Quantidade calculada: ${calculo.total}.`
              : "Informe os números, e o sistema faz a conta. Se já tem a memória pronta, escreva direto no texto."}
          </p>
        </div>
        {calculo.memoria && (
          <Button size="sm" icon={<IconCheck size={13} />} onClick={() => onLevarAoTexto(String(calculo.memoria))}>
            Levar a Memória ao Texto
          </Button>
        )}
        <Button size="sm" variant="secondary" ariaExpanded={aberto} onClick={() => setAberto(!aberto)}>
          {aberto ? "Fechar" : calculo.dados ? "Ver e Editar os Dados" : "Calcular a Quantidade"}
        </Button>
      </div>
      {!aberto && calculo.falta.length > 0 && (
        <p className="mt-3 mb-0 text-sm text-text-2">
          {calculo.falta.length === 1 ? "Falta 1 dado" : `Faltam ${calculo.falta.length} dados`} para fechar a conta.
        </p>
      )}
      {aberto && <Formulario processoId={processoId} calculo={calculo} />}
    </section>
  )
}

function Formulario({ processoId, calculo }: { processoId: string; calculo: Calculo }) {
  const showToast = useToast()
  const gravar = useGravarCalculoDaQuantidade(processoId)
  const retirar = useRetirarCalculoDaQuantidade(processoId)
  const [form, setForm] = useState<FormDaQuantidade>(() => formDosDados(calculo.dados, calculo.sugerido))
  const id = useId()
  const pendente = gravar.isPending || retirar.isPending
  // A biblioteca vem inteira do servidor, e o método do formulário sai dela.
  const metodo = calculo.metodos.find((item) => item.codigo === form.metodo) as MetodoDeQuantidade

  const mudarLocal = (chave: number, mudanca: (local: FormDaQuantidade["locais"][number]) => object) =>
    setForm((antes) => ({
      ...antes,
      locais: antes.locais.map((local) => (local.chave === chave ? { ...local, ...mudanca(local) } : local)),
    }))
  const calcular = () =>
    gravar.mutate(dadosDoForm(form), {
      onSuccess: (novo) =>
        showToast(novo.total ? `Quantidade calculada: ${novo.total}.` : "Dados gravados. Veja o que ainda falta."),
      onError: (erro) => showToast(erro.message || "Não foi possível gravar o cálculo."),
    })
  const tirar = () =>
    retirar.mutate(undefined, {
      onSuccess: (novo) => {
        setForm(formDosDados(undefined, novo.sugerido))
        showToast("Cálculo retirado. A seção volta a ser conferida só pelo texto.")
      },
      onError: (erro) => showToast(erro.message || "Não foi possível retirar o cálculo."),
    })

  return (
    <div className="mt-4 flex flex-col gap-4">
      <FormField
        label="Método"
        htmlFor={`${id}-metodo`}
        hint={`${metodo.formula}. Serve quando ${metodo.motivo}.`}
      >
        <Dropdown
          id={`${id}-metodo`}
          value={form.metodo}
          onChange={(valor) => setForm((antes) => ({ ...antes, metodo: valor as CodigoDoMetodo }))}
          options={calculo.metodos.map((item) => ({
            value: item.codigo,
            label: item.codigo === calculo.sugerido ? `${item.nome} (sugerido pelo objeto)` : item.nome,
          }))}
        />
      </FormField>

      <Lista dentro rotulo="Locais atendidos">
        {form.locais.map((local, indice) => (
          <li key={local.chave} className="flex flex-col gap-3">
            <div className="flex items-end gap-2">
              <div className="min-w-0 flex-1">
                <FormField label={`Local ou unidade ${indice + 1}`} htmlFor={`${id}-local-${local.chave}`}>
                  <Input
                    id={`${id}-local-${local.chave}`}
                    value={local.nome}
                    placeholder="Secretaria de Educação"
                    onChange={(evento) => mudarLocal(local.chave, () => ({ nome: evento.target.value.slice(0, 160) }))}
                  />
                </FormField>
              </div>
              {form.locais.length > 1 && (
                <Button
                  size="sm"
                  variant="ghost"
                  icon={<IconTrash size={13} />}
                  onClick={() =>
                    setForm((antes) => ({
                      ...antes,
                      locais: antes.locais.filter((item) => item.chave !== local.chave),
                    }))
                  }
                >
                  Remover
                  <span className="sr-only"> o local {indice + 1}</span>
                </Button>
              )}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {metodo.variaveis.map((variavel) => (
                <FormField
                  key={variavel.codigo}
                  label={`${variavel.nome} (${variavel.unidade})`}
                  htmlFor={`${id}-${local.chave}-${variavel.codigo}`}
                >
                  <QuantityInput
                    id={`${id}-${local.chave}-${variavel.codigo}`}
                    value={local.valores[variavel.codigo] ?? ""}
                    onChange={(valor) =>
                      mudarLocal(local.chave, (atual) => ({ valores: { ...atual.valores, [variavel.codigo]: valor } }))
                    }
                  />
                </FormField>
              ))}
            </div>
          </li>
        ))}
      </Lista>
      {form.locais.length < MAX_LOCAIS && (
        <Button
          size="sm"
          variant="secondary"
          className="self-start"
          icon={<IconPlus size={13} />}
          onClick={() =>
            setForm((antes) => ({
              ...antes,
              locais: [
                ...antes.locais,
                { chave: Math.max(...antes.locais.map((local) => local.chave)) + 1, nome: "", valores: {} },
              ],
            }))
          }
        >
          Adicionar Local
        </Button>
      )}

      <fieldset className="m-0 flex flex-col gap-3 border-0 p-0">
        <legend className="mb-2 p-0 text-base font-semibold text-text-2">Fonte e Período de Cada Dado</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {metodo.variaveis.map((variavel) => (
            <FormField key={variavel.codigo} label={`Fonte: ${variavel.nome}`} htmlFor={`${id}-fonte-${variavel.codigo}`}>
              <Input
                id={`${id}-fonte-${variavel.codigo}`}
                value={form.fontes[variavel.codigo] ?? ""}
                placeholder={variavel.ondeAchar}
                onChange={(evento) => {
                  const fonte = evento.target.value.slice(0, 200)
                  setForm((antes) => ({ ...antes, fontes: { ...antes.fontes, [variavel.codigo]: fonte } }))
                }}
              />
            </FormField>
          ))}
        </div>
      </fieldset>

      <div className="grid gap-3 sm:grid-cols-3">
        <FormField label="Unidade do resultado (opcional)" htmlFor={`${id}-unidade`}>
          <Input
            id={`${id}-unidade`}
            value={form.unidade}
            placeholder={metodo.unidade}
            onChange={(evento) => {
              const unidade = evento.target.value.slice(0, 60)
              setForm((antes) => ({ ...antes, unidade }))
            }}
          />
        </FormField>
        <FormField label="Margem de segurança (%, opcional)" htmlFor={`${id}-margem`}>
          <QuantityInput
            id={`${id}-margem`}
            value={form.margem}
            onChange={(margem) => setForm((antes) => ({ ...antes, margem }))}
          />
        </FormField>
        <FormField label="Motivo da margem" htmlFor={`${id}-motivo`}>
          <Input
            id={`${id}-motivo`}
            value={form.motivoDaMargem}
            onChange={(evento) => {
              const motivoDaMargem = evento.target.value.slice(0, 300)
              setForm((antes) => ({ ...antes, motivoDaMargem }))
            }}
          />
        </FormField>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={pendente} onClick={calcular}>
          {gravar.isPending ? "Calculando..." : "Calcular"}
        </Button>
        {calculo.dados && (
          <Button size="sm" variant="ghost" disabled={pendente} onClick={tirar}>
            Retirar o Cálculo
          </Button>
        )}
      </div>

      {calculo.falta.length > 0 && (
        <div role="status" className="rounded-lg bg-ice p-3 text-sm text-text-2">
          <strong>Falta para fechar a conta:</strong>
          <ul className="mt-1 mb-0 pl-5">
            {calculo.falta.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      )}
      {calculo.total && (
        <div role="status" className="rounded-lg bg-ice p-3 text-sm wrap-anywhere text-text-2">
          <strong>Quantidade calculada: {calculo.total}</strong>
          <ul className="mt-1 mb-0 pl-5">
            {calculo.passos.map((local, indice) => (
              <li key={indice}>
                {local.nome}: {local.passos.join(" ")}
              </li>
            ))}
            {calculo.fechamento.map((passo) => (
              <li key={passo}>{passo}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
