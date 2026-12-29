"use client"

import { useId, useState } from "react"

import { Button, FormField, Input, Tag, Textarea } from "@/components/ui"
import { IconCheck, IconSparkles } from "@/components/ui/icons"
import { InlineSpinner } from "@/components/shared/estados"
import { Lista } from "@/components/shared/lista"
import { useToast } from "@/components/shared/providers"
import {
  useAceitarProposta,
  useDescartarProposta,
  useEstadoDaIa,
  useProcesso,
  useProporAlternativas,
  usePropostasDeAlternativa,
  type EstadoDaIa,
} from "@/lib/api/hooks"
import { ehLimiteDaIa } from "@/lib/api/limite-da-ia"
import type { AlternativaProposta } from "@/lib/api/procurement-client"

const MOTIVO_DA_IA: Record<EstadoDaIa, string> = {
  verificando: "Verificando a IA...",
  "sem-modelo": "Nenhum modelo de IA configurado nesta instalação.",
  "sem-teto": "A IA não está liberada para esta entidade. Fale com o administrador da plataforma.",
  disponivel: "A IA lê o objeto e os itens do DFD. O que você já registrou não muda.",
}

/**
 * As alternativas do ETP 5 que a IA propõe (ADR 189; ADR-177 do back-end).
 *
 * Ficam fora do levantamento e do documento até o servidor aceitar. Aceitar só acrescenta ao que ele registrou, e a
 * recomendada não vira a solução escolhida: a escolha é feita no painel das alternativas.
 */
export function AlternativasPropostas({ processoId }: { processoId: string }) {
  const showToast = useToast()
  const estadoDaIa = useEstadoDaIa()
  const encerrado = useProcesso(processoId).data?.encerradoEm != null
  const consulta = usePropostasDeAlternativa(processoId)
  const propor = useProporAlternativas(processoId)
  const titulo = useId()
  const motivoId = useId()

  if (encerrado) return null
  const propostas = consulta.data?.propostas ?? []
  const recomendacao = consulta.data?.recomendacao

  const pedir = () =>
    propor.mutate(undefined, {
      onError: (erro) => {
        // O limite do plano abre o aviso próprio (ADR 109).
        if (ehLimiteDaIa(erro)) return
        showToast(erro.message || "Não foi possível propor alternativas.")
      },
    })

  return (
    <section aria-labelledby={titulo} className="mt-4 rounded-card border border-border bg-surface p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-64">
          <h3 id={titulo} className="m-0 font-display text-md font-bold text-text-1">
            Alternativas Propostas pela IA
          </h3>
          <p className="mb-0 mt-1 text-base text-text-muted">
            São hipóteses para você avaliar, e não pesquisa feita. Só entram no levantamento as que você aceitar.
          </p>
        </div>
        <Button
          size="sm"
          variant="secondary"
          icon={<IconSparkles size={13} />}
          disabled={estadoDaIa !== "disponivel" || propor.isPending}
          ariaDescribedBy={motivoId}
          onClick={pedir}
        >
          {propor.isPending ? "Propondo..." : propostas.length > 0 ? "Propor Outras" : "Propor Alternativas com IA"}
        </Button>
      </div>
      <p id={motivoId} className="mb-0 mt-2 text-xs text-text-muted">
        {MOTIVO_DA_IA[estadoDaIa]}
        {estadoDaIa === "disponivel" && propostas.length > 0 && " Propor outras troca as que estão abaixo."}
      </p>

      {propor.isPending && (
        <div className="mt-3">
          <InlineSpinner label="A IA está montando as alternativas... aguarde." />
        </div>
      )}
      {consulta.isError && (
        <p role="alert" className="mb-0 mt-4 text-sm text-danger">
          Não foi possível carregar as propostas. Recarregue a página.
        </p>
      )}
      {recomendacao && (
        <p className="mb-0 mt-4 rounded-lg bg-ice p-3 text-sm wrap-anywhere text-text-2">
          <strong>Recomendação da IA: {recomendacao.nome}.</strong> {recomendacao.motivo}
        </p>
      )}
      {propostas.length > 0 && (
        <Lista como="div" dentro className="mt-4">
          {propostas.map((proposta) => (
            <Proposta
              key={proposta.id}
              processoId={processoId}
              proposta={proposta}
              recomendada={proposta.nome.toLowerCase() === recomendacao?.nome.toLowerCase()}
            />
          ))}
        </Lista>
      )}
    </section>
  )
}

function Proposta({
  processoId,
  proposta,
  recomendada,
}: {
  processoId: string
  proposta: AlternativaProposta
  recomendada: boolean
}) {
  const showToast = useToast()
  const aceitar = useAceitarProposta(processoId)
  const descartar = useDescartarProposta(processoId)
  const [form, setForm] = useState<AlternativaProposta | null>(null)
  const motivoId = useId()
  const pendente = aceitar.isPending || descartar.isPending
  const falta = form !== null && (!form.nome.trim() || !form.descricao.trim())

  const levar = () =>
    aceitar.mutate(form ?? proposta, {
      onSuccess: () => showToast("Alternativa levada ao levantamento de mercado."),
      onError: (erro) => showToast(erro.message || "Não foi possível aceitar a proposta."),
    })
  const tirar = () =>
    descartar.mutate(proposta.id, {
      onSuccess: () => showToast("Proposta descartada."),
      onError: (erro) => showToast(erro.message || "Não foi possível descartar a proposta."),
    })
  const nome = <span className="sr-only">{proposta.nome}</span>

  return (
    <div role="group" aria-label={proposta.nome} className="grid gap-3">
      {form ? (
        <>
          <FormField label="Nome da alternativa" required>
            <Input value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} />
          </FormField>
          <FormField label="Descrição da solução" required>
            <Textarea
              value={form.descricao}
              rows={4}
              onChange={(e) => setForm({ ...form, descricao: e.target.value })}
            />
          </FormField>
          <div className="grid gap-3 md:grid-cols-2">
            <FormField label="Vantagens">
              <Textarea
                value={form.vantagens ?? ""}
                rows={4}
                onChange={(e) => setForm({ ...form, vantagens: e.target.value })}
              />
            </FormField>
            <FormField label="Limitações">
              <Textarea
                value={form.limitacoes ?? ""}
                rows={4}
                onChange={(e) => setForm({ ...form, limitacoes: e.target.value })}
              />
            </FormField>
          </div>
          <FormField label="Fonte ou referência consultada">
            <Input
              value={form.fonte ?? ""}
              onChange={(e) => setForm({ ...form, fonte: e.target.value })}
            />
          </FormField>
        </>
      ) : (
        <div className="min-w-0 text-sm wrap-anywhere text-text-2">
          <div className="flex flex-wrap items-center gap-2 text-base font-semibold text-text-1">
            {proposta.nome}
            {recomendada && <Tag tone="info">Recomendada pela IA</Tag>}
          </div>
          <p className="mb-0 mt-1">{proposta.descricao}</p>
          {proposta.vantagens && (
            <p className="mb-0 mt-1">
              <strong>Vantagens:</strong> {proposta.vantagens}
            </p>
          )}
          {proposta.limitacoes && (
            <p className="mb-0 mt-1">
              <strong>Limitações:</strong> {proposta.limitacoes}
            </p>
          )}
          <p className="mb-0 mt-1 text-xs text-text-muted">
            {proposta.fonte ? `Fonte: ${proposta.fonte}` : "Sem fonte: informe a que você consultar ao editar."}
          </p>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          icon={<IconCheck size={13} />}
          disabled={pendente || falta}
          ariaDescribedBy={falta ? motivoId : undefined}
          onClick={levar}
        >
          {aceitar.isPending ? "Aceitando..." : "Aceitar"} {nome}
        </Button>
        <Button size="sm" variant="secondary" disabled={pendente} onClick={() => setForm(form ? null : proposta)}>
          {form ? "Cancelar Edição" : "Editar Antes de Aceitar"} {nome}
        </Button>
        <Button size="sm" variant="ghost" disabled={pendente} onClick={tirar}>
          Descartar {nome}
        </Button>
      </div>
      {falta && (
        <p id={motivoId} className="m-0 text-xs text-text-muted">
          Informe o nome e a descrição para aceitar.
        </p>
      )}
    </div>
  )
}
