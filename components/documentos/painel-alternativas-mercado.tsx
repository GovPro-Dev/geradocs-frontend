"use client"

import { useId, useState } from "react"

import { Button, ChoiceCard, FormField, Input, Textarea } from "@/components/ui"
import { IconPencil, IconPlus, IconTrash } from "@/components/ui/icons"
import { Lista } from "@/components/shared/lista"
import { MenuDeOpcoes } from "@/components/shared/menu-de-opcoes"
import { ErrorState, LoadingState } from "@/components/shared/estados"
import { useToast } from "@/components/shared/providers"
import { RascunhoRecuperado } from "@/components/shared/rascunho-recuperado"
import { SomenteLeitura } from "@/components/shared/somente-leitura"
import { BuscaDePrecos } from "@/components/documentos/busca-de-precos"
import { ContratacoesDaAlternativa } from "@/components/documentos/contratacoes-da-alternativa"
import { LeiturasDaAtaGuardadas } from "@/components/documentos/leitura-da-ata-na-alternativa"
import { PainelATA } from "@/components/documentos/paineis"
import { ItensDaSolucao } from "@/components/documentos/itens-da-solucao"
import { OrigemDaAlternativa } from "@/components/documentos/origem-da-alternativa"
import {
  useAlternativasDeMercado,
  useAtualizarAlternativaDeMercado,
  useOrigensDasAlternativas,
  usePrecosDasAlternativas,
  useProcesso,
  useRegistrarAlternativaDeMercado,
  useRemoverAlternativaDeMercado,
} from "@/lib/api/hooks"
import type { AlternativaDeMercado } from "@/lib/api/procurement-client"
import type { ExemplosDeMercado } from "@/lib/api/valor-da-contratacao-client"
import type { Preenchimento } from "@/components/documentos/caminhos-da-secao"
import { useAbrirComRascunho, useAbrirOQueTemRascunho, useRascunhoLocal } from "@/lib/navegador/rascunho-local"

const VAZIA = {
  nome: "",
  descricao: "",
  vantagens: "",
  limitacoes: "",
  fonte: "",
  selecionada: false,
}

type Campos = typeof VAZIA

const chaveDaEdicao = (alternativaId: string) => `alternativa:${alternativaId}`

const mensagem = (erro: unknown, padrao: string) => (erro instanceof Error && erro.message ? erro.message : padrao)

/**
 * O preenchimento sem IA do estudo de mercado: as contratações semelhantes que a pesquisa de preços achou, de
 * outros órgãos e do próprio (§175, §182). Sem nenhuma, a seção não o oferece. Acrescenta ao fim: a seção traz também as alternativas.
 */
export function exemplosNaSecao(exemplos: ExemplosDeMercado | undefined): Preenchimento[] {
  if (!exemplos || exemplos.quantidade === 0) return []
  return [
    {
      chave: "exemplos-de-mercado",
      rotulo: "Contratações semelhantes",
      botao: "Inserir Contratações Semelhantes",
      dica: `acrescenta ${exemplos.quantidade === 1 ? "a contratação semelhante" : `as ${exemplos.quantidade} contratações semelhantes`} da pesquisa de preços.`,
      modo: "acrescentar",
      texto: () => exemplos.texto,
    },
  ]
}

/** Pesquisa factual da seção 5; a IA só recebe o que foi registrado aqui. Um botão reúne os caminhos (decisão 217). */
export function PainelAlternativasMercado({
  processoId,
  onProporComIa,
}: {
  processoId: string
  /** Mostra as propostas da IA, quando elas não estão na tela. */
  onProporComIa?: () => void
}) {
  const showToast = useToast()
  const query = useAlternativasDeMercado(processoId)
  const registrar = useRegistrarAlternativaDeMercado(processoId)
  const remover = useRemoverAlternativaDeMercado(processoId)
  const atualizar = useAtualizarAlternativaDeMercado(processoId)
  const encerrado = useProcesso(processoId).data?.encerradoEm != null
  const origens = useOrigensDasAlternativas(processoId, (query.data ?? []).length > 0)
  const precos = usePrecosDasAlternativas(processoId, (query.data ?? []).length > 0)
  const [editando, setEditando] = useState<string | null>(null)
  const [modo, setModo] = useState<"buscar" | "ata" | "propria" | null>(null)
  // A ata anexada e lida continua ali ao trocar de caminho.
  const [ataAberta, setAtaAberta] = useState(false)
  const [form, setForm] = useState(VAZIA)
  // A alternativa digitada e não registrada volta aberta depois de atualizar (§150).
  const chave = `alternativas:${processoId}`
  const local = useRascunhoLocal(encerrado ? null : chave, form, VAZIA, setForm)
  useAbrirComRascunho(encerrado ? null : chave, () => setModo("propria"))
  useAbrirOQueTemRascunho(query.data, ({ id }) => chaveDaEdicao(id), ({ id }) => setEditando(id))

  if (query.isLoading) return <LoadingState label="Carregando alternativas de mercado..." />
  if (query.isError) return <ErrorState message="Não foi possível carregar o levantamento de mercado." />

  const alternativas = query.data ?? []
  const falhou = (erro: unknown, padrao: string) =>
    showToast(mensagem(erro, padrao))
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
        <div className="min-w-0 flex-1 basis-64">
          <h3 className="m-0 font-display text-md font-bold text-text-1">Alternativas Pesquisadas</h3>
          {!encerrado && (
            <p className="mb-0 mt-1 text-base text-text-muted">
              Registre somente soluções e fontes efetivamente pesquisadas. Esses dados fundamentam o rascunho da IA.
            </p>
          )}
        </div>
        {!encerrado && (
          <MenuDeOpcoes
            rotulo="Adicionar Alternativa"
            icone={<IconPlus size={14} />}
            lado="baixo"
            alinhar="direita"
            opcoes={[
              {
                chave: "buscar",
                rotulo: "Buscar Compras Parecidas",
                descricao: "Procura atas e compras do seu órgão e de outros",
                onEscolher: () => setModo("buscar"),
              },
              {
                chave: "ata",
                rotulo: "Aderir a uma Ata",
                descricao: "Anexe a ata: a IA lê, e você confere",
                onEscolher: () => {
                  setAtaAberta(true)
                  setModo("ata")
                },
              },
              {
                chave: "propria",
                rotulo: "Escrever por Conta Própria",
                descricao: "Para a solução que você já pesquisou",
                onEscolher: () => setModo("propria"),
              },
              ...(onProporComIa
                ? [
                    {
                      chave: "ia",
                      rotulo: "Pedir Propostas à IA",
                      descricao: "Hipóteses para você avaliar",
                      onEscolher: onProporComIa,
                    },
                  ]
                : []),
            ]}
          />
        )}
      </div>

      {modo === "buscar" && !encerrado && (
        <div className="mt-4">
          <BuscaDePrecos processoId={processoId} fixo="ATAS_E_PROPRIAS" onFechar={() => setModo(null)} />
        </div>
      )}
      {ataAberta && !encerrado && (
        <div className="mt-4" hidden={modo !== "ata"}>
          <PainelATA processoId={processoId} onFechar={() => setModo(null)} />
        </div>
      )}

      {modo === "propria" && !encerrado && (
        <div className="mt-4 grid gap-3 border-t border-border pt-4">
          {local.recuperado && <RascunhoRecuperado recuperado={local.recuperado} onDescartar={local.descartar} />}
          <CamposDaAlternativa form={form} onTrocar={(mudanca) => setForm({ ...form, ...mudanca })} />
          <ChoiceCard
            size="small"
            selected={form.selecionada}
            onClick={() => setForm({ ...form, selecionada: !form.selecionada })}
            title="Solução escolhida pela Administração"
            desc="Marque somente após comparar as alternativas. Apenas uma pode ficar selecionada."
          />
          <div>
            <span className="flex flex-wrap items-center gap-2">
            <Button
              disabled={registrar.isPending || !form.nome.trim() || !form.descricao.trim()}
              ariaDescribedBy="requisitos-alternativa-mercado"
              onClick={() => registrar.mutate(form, {
                onSuccess: () => {
                  setForm(VAZIA)
                  setModo(null)
                  showToast("Alternativa registrada no processo.")
                },
                onError: (error) => showToast(error instanceof Error ? error.message : "Não foi possível registrar a alternativa."),
              })}
            >
              {registrar.isPending ? "Registrando..." : "Registrar Alternativa"}
            </Button>
            <Button variant="ghost" onClick={() => setModo(null)}>
              Fechar
            </Button>
            </span>
            <p id="requisitos-alternativa-mercado" className="mb-0 mt-1 text-xs text-text-muted">
              Informe o nome e a descrição da solução para registrar.
            </p>
          </div>
        </div>
      )}

      {origens.isError && (
        <p className="mb-0 mt-4 text-sm text-danger">
          Não foi possível conferir as Atas das alternativas. Recarregue a página.
        </p>
      )}

      {precos.isError && (
        <p className="mb-0 mt-4 text-sm text-danger">
          Não foi possível carregar as contratações ligadas. Recarregue a página.
        </p>
      )}

      {alternativas.length === 0 ? (
        <p className="mt-4 rounded-lg bg-ice p-3 text-sm text-text-muted">
          Nenhuma alternativa cadastrada.
          {!encerrado && " A IA indicará essa lacuna em vez de inventar pesquisa de mercado."}
        </p>
      ) : (
        <Lista como="div" dentro className="mt-4">
          {alternativas.map((item) => {
            const origem = origens.data?.find((uma) => uma.alternativaId === item.id)
            const daAlternativa = precos.data?.find((uma) => uma.alternativaId === item.id)
            return item.id === editando && !encerrado ? (
              <EditorDaAlternativa
                key={item.id}
                processoId={processoId}
                alternativa={item}
                onPronto={() => setEditando(null)}
              />
            ) : (
              <div key={item.id} className="flex flex-wrap items-start gap-3">
                <div className="min-w-0 flex-1 basis-64">
                  <div className="font-semibold text-text-1">
                    {item.nome}{item.selecionada ? " · Solução Escolhida" : ""}
                  </div>
                  <p className="mb-0 mt-1 whitespace-pre-wrap text-sm text-text-2">{item.descricao}</p>
                  {/* O endereço da compra já está no quadro de onde ela saiu. */}
                  {item.fonte && item.fonte !== origem?.link && (
                    <p className="mb-0 mt-1 text-xs wrap-anywhere text-text-muted">Fonte: {item.fonte}</p>
                  )}
                </div>
                {!encerrado && !item.selecionada && (
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={atualizar.isPending}
                    onClick={() => escolher(item)}
                  >
                    Escolher Esta Solução <span className="sr-only">{item.nome}</span>
                  </Button>
                )}
                {!encerrado && (
                  <>
                    <Button size="sm" variant="ghost" icon={<IconPencil size={13} />} onClick={() => setEditando(item.id)}>
                      Editar <span className="sr-only">{item.nome}</span>
                    </Button>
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
                  </>
                )}
                <div className="basis-full empty:hidden">
                  {origem && <OrigemDaAlternativa origem={origem} sigilo={daAlternativa?.sigilo} />}
                  <SomenteLeitura value={encerrado}>
                    {daAlternativa && (
                      <ContratacoesDaAlternativa
                        processoId={processoId}
                        alternativa={item}
                        precos={daAlternativa}
                        origemAVista={origem !== undefined}
                      />
                    )}
                    <ItensDaSolucao processoId={processoId} alternativa={item} />
                  </SomenteLeitura>
                </div>
              </div>
            )
          })}
        </Lista>
      )}

      {!encerrado && <LeiturasDaAtaGuardadas processoId={processoId} />}
    </section>
  )
}

function CamposDaAlternativa({ form, onTrocar }: { form: Campos; onTrocar: (mudanca: Partial<Campos>) => void }) {
  return (
    <>
      <FormField label="Nome da alternativa" required>
        <Input value={form.nome} onChange={(e) => onTrocar({ nome: e.target.value })} placeholder="Ex.: compra, locação ou contratação compartilhada" />
      </FormField>
      <FormField label="Descrição da solução" required>
        <Textarea value={form.descricao} onChange={(e) => onTrocar({ descricao: e.target.value })} rows={3} />
      </FormField>
      <div className="grid gap-3 md:grid-cols-2">
        <FormField label="Vantagens observadas">
          <Textarea value={form.vantagens} onChange={(e) => onTrocar({ vantagens: e.target.value })} rows={2} />
        </FormField>
        <FormField label="Limitações observadas">
          <Textarea value={form.limitacoes} onChange={(e) => onTrocar({ limitacoes: e.target.value })} rows={2} />
        </FormField>
      </div>
      <FormField label="Fonte ou referência consultada">
        <Input value={form.fonte} onChange={(e) => onTrocar({ fonte: e.target.value })} placeholder="Ex.: contrato similar, consulta a fornecedor ou catálogo público" />
      </FormField>
    </>
  )
}

/** Corrige o texto de uma alternativa registrada. A escolha e o que se cota não mudam aqui. */
function EditorDaAlternativa({
  processoId,
  alternativa,
  onPronto,
}: {
  processoId: string
  alternativa: AlternativaDeMercado
  onPronto: () => void
}) {
  const showToast = useToast()
  const atualizar = useAtualizarAlternativaDeMercado(processoId)
  const motivoId = useId()
  const [base] = useState<Campos>(() => ({
    nome: alternativa.nome,
    descricao: alternativa.descricao,
    vantagens: alternativa.vantagens ?? "",
    limitacoes: alternativa.limitacoes ?? "",
    fonte: alternativa.fonte ?? "",
    selecionada: alternativa.selecionada,
  }))
  const [form, setForm] = useState(base)
  const local = useRascunhoLocal(chaveDaEdicao(alternativa.id), form, base, setForm)
  const falta = !form.nome.trim() || !form.descricao.trim()

  const salvar = () =>
    atualizar.mutate(
      // A escolha pode ter mudado desde o rascunho: vale a de agora.
      { id: alternativa.id, dados: { ...form, selecionada: alternativa.selecionada } },
      {
        onSuccess: () => {
          local.concluir()
          showToast("Alternativa atualizada.")
          onPronto()
        },
        onError: (erro) => showToast(mensagem(erro, "Não foi possível atualizar a alternativa.")),
      },
    )

  return (
    <div role="group" aria-label={`Editar ${alternativa.nome}`} className="grid gap-3">
      {local.recuperado && <RascunhoRecuperado recuperado={local.recuperado} onDescartar={local.descartar} />}
      <CamposDaAlternativa form={form} onTrocar={(mudanca) => setForm({ ...form, ...mudanca })} />
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" disabled={falta || atualizar.isPending} ariaDescribedBy={motivoId} onClick={salvar}>
          {atualizar.isPending ? "Salvando..." : "Salvar Alternativa"}
        </Button>
        <Button
          size="sm"
          variant="secondary"
          onClick={() => {
            local.concluir()
            onPronto()
          }}
        >
          Cancelar
        </Button>
        <p id={motivoId} className={falta ? "m-0 text-xs text-text-muted" : "sr-only"}>
          {falta ? "Informe o nome e a descrição da solução para salvar." : "Tudo certo para salvar."}
        </p>
      </div>
    </div>
  )
}
