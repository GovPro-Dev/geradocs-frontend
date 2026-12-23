"use client"

import { useState } from "react"

import { Button, ChoiceCard, FormField, Input, Textarea } from "@/components/ui"
import { IconPlus, IconTrash } from "@/components/ui/icons"
import { Lista } from "@/components/shared/lista"
import { ErrorState, LoadingState } from "@/components/shared/estados"
import { useToast } from "@/components/shared/providers"
import { RascunhoRecuperado } from "@/components/shared/rascunho-recuperado"
import { ItensDaSolucao } from "@/components/documentos/itens-da-solucao"
import {
  useAlternativasDeMercado,
  useAtualizarAlternativaDeMercado,
  useRegistrarAlternativaDeMercado,
  useRemoverAlternativaDeMercado,
} from "@/lib/api/hooks"
import type { AlternativaDeMercado } from "@/lib/api/procurement-client"
import type { ExemplosDeMercado } from "@/lib/api/valor-da-contratacao-client"
import type { Preenchimento } from "@/components/documentos/caminhos-da-secao"
import { useAbrirComRascunho, useRascunhoLocal } from "@/lib/navegador/rascunho-local"

const VAZIA = {
  nome: "",
  descricao: "",
  vantagens: "",
  limitacoes: "",
  fonte: "",
  selecionada: false,
}

/**
 * O preenchimento sem IA do estudo de mercado: as contratações de outros órgãos que a pesquisa de preços achou
 * (§175). Sem nenhuma, a seção não o oferece. Acrescenta ao fim: a seção traz também as alternativas.
 */
export function exemplosNaSecao(exemplos: ExemplosDeMercado | undefined): Preenchimento[] {
  if (!exemplos || exemplos.quantidade === 0) return []
  return [
    {
      chave: "exemplos-de-mercado",
      rotulo: "Contratações de outros órgãos",
      botao: "Inserir Contratações de Outros Órgãos",
      dica: `acrescenta ${exemplos.quantidade === 1 ? "a contratação semelhante" : `as ${exemplos.quantidade} contratações semelhantes`} da pesquisa de preços.`,
      modo: "acrescentar",
      texto: () => exemplos.texto,
    },
  ]
}

/** Pesquisa factual da seção 5; a IA só recebe o que foi registrado aqui. */
export function PainelAlternativasMercado({ processoId }: { processoId: string }) {
  const showToast = useToast()
  const query = useAlternativasDeMercado(processoId)
  const registrar = useRegistrarAlternativaDeMercado(processoId)
  const remover = useRemoverAlternativaDeMercado(processoId)
  const atualizar = useAtualizarAlternativaDeMercado(processoId)
  const [aberto, setAberto] = useState(false)
  const [form, setForm] = useState(VAZIA)
  // A alternativa digitada e não registrada volta aberta depois de atualizar (§150).
  const chave = `alternativas:${processoId}`
  const local = useRascunhoLocal(chave, form, VAZIA, setForm)
  useAbrirComRascunho(chave, () => setAberto(true))

  if (query.isLoading) return <LoadingState label="Carregando alternativas de mercado..." />
  if (query.isError) return <ErrorState message="Não foi possível carregar o levantamento de mercado." />

  const alternativas = query.data ?? []
  const falhou = (erro: unknown, padrao: string) =>
    showToast(erro instanceof Error && erro.message ? erro.message : padrao)
  const escolher = (alternativa: AlternativaDeMercado) =>
    atualizar.mutate(
      { id: alternativa.id, dados: { ...alternativa, selecionada: true } },
      {
        onSuccess: () => showToast(`${alternativa.nome} é a solução escolhida.`),
        onError: (erro) => falhou(erro, "Não foi possível escolher a solução."),
      },
    )
  return (
    <section className="mt-4 rounded-card border border-border bg-surface p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="m-0 font-display text-md font-bold text-text-1">Alternativas Pesquisadas</h3>
          <p className="mb-0 mt-1 text-base text-text-muted">
            Registre somente soluções e fontes efetivamente pesquisadas. Esses dados fundamentam o rascunho da IA.
          </p>
        </div>
        <Button size="sm" variant="secondary" icon={<IconPlus size={14} />} onClick={() => setAberto(!aberto)}>
          {aberto ? "Fechar" : "Adicionar Alternativa"}
        </Button>
      </div>

      {alternativas.length === 0 ? (
        <p className="mt-4 rounded-lg bg-ice p-3 text-sm text-text-muted">
          Nenhuma alternativa cadastrada. A IA indicará essa lacuna em vez de inventar pesquisa de mercado.
        </p>
      ) : (
        <Lista como="div" dentro className="mt-4">
          {alternativas.map((item) => (
            <div key={item.id} className="flex flex-wrap items-start gap-3">
              <div className="min-w-0 flex-1 basis-64">
                <div className="font-semibold text-text-1">
                  {item.nome}{item.selecionada ? " · Solução Escolhida" : ""}
                </div>
                <p className="mb-0 mt-1 whitespace-pre-wrap text-sm text-text-2">{item.descricao}</p>
                {item.fonte && <p className="mb-0 mt-1 text-xs text-text-muted">Fonte: {item.fonte}</p>}
              </div>
              {!item.selecionada && (
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={atualizar.isPending}
                  onClick={() => escolher(item)}
                >
                  Escolher Esta Solução <span className="sr-only">{item.nome}</span>
                </Button>
              )}
              <Button
                size="sm"
                variant="ghost"
                icon={<IconTrash size={14} />}
                disabled={remover.isPending}
                onClick={() =>
                  remover.mutate(item.id, {
                    onSuccess: () => showToast("Alternativa removida."),
                    onError: (erro) => falhou(erro, "Não foi possível remover a alternativa."),
                  })
                }
              >
                Remover <span className="sr-only">{item.nome}</span>
              </Button>
              <div className="basis-full empty:hidden">
                <ItensDaSolucao processoId={processoId} alternativa={item} />
              </div>
            </div>
          ))}
        </Lista>
      )}

      {aberto && (
        <div className="mt-4 grid gap-3 border-t border-border pt-4">
          {local.recuperado && <RascunhoRecuperado recuperado={local.recuperado} onDescartar={local.descartar} />}
          <FormField label="Nome da alternativa" required>
            <Input value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} placeholder="Ex.: compra, locação ou contratação compartilhada" />
          </FormField>
          <FormField label="Descrição da solução" required>
            <Textarea value={form.descricao} onChange={(e) => setForm({ ...form, descricao: e.target.value })} rows={3} />
          </FormField>
          <div className="grid gap-3 md:grid-cols-2">
            <FormField label="Vantagens observadas">
              <Textarea value={form.vantagens} onChange={(e) => setForm({ ...form, vantagens: e.target.value })} rows={2} />
            </FormField>
            <FormField label="Limitações observadas">
              <Textarea value={form.limitacoes} onChange={(e) => setForm({ ...form, limitacoes: e.target.value })} rows={2} />
            </FormField>
          </div>
          <FormField label="Fonte ou referência consultada">
            <Input value={form.fonte} onChange={(e) => setForm({ ...form, fonte: e.target.value })} placeholder="Ex.: contrato similar, consulta a fornecedor ou catálogo público" />
          </FormField>
          <ChoiceCard
            size="small"
            selected={form.selecionada}
            onClick={() => setForm({ ...form, selecionada: !form.selecionada })}
            title="Solução escolhida pela Administração"
            desc="Marque somente após comparar as alternativas. Apenas uma pode ficar selecionada."
          />
          <div>
            <Button
              disabled={registrar.isPending || !form.nome.trim() || !form.descricao.trim()}
              ariaDescribedBy="requisitos-alternativa-mercado"
              onClick={() => registrar.mutate(form, {
                onSuccess: () => {
                  setForm(VAZIA)
                  setAberto(false)
                  showToast("Alternativa registrada no processo.")
                },
                onError: (error) => showToast(error instanceof Error ? error.message : "Não foi possível registrar a alternativa."),
              })}
            >
              {registrar.isPending ? "Registrando..." : "Registrar Alternativa"}
            </Button>
            <p id="requisitos-alternativa-mercado" className="mb-0 mt-1 text-xs text-text-muted">
              Informe o nome e a descrição da solução para registrar.
            </p>
          </div>
        </div>
      )}
    </section>
  )
}
