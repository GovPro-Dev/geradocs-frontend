"use client"

import { useEffect, useId, useRef, useState } from "react"

import { Button, Checkbox, FormField, InfoBanner, Input, QuantityInput } from "@/components/ui"
import { IconPencil, IconPlus, IconSparkles, IconTrash } from "@/components/ui/icons"
import { CampoDeUnidade } from "@/components/shared/campo-de-unidade"
import { InlineSpinner } from "@/components/shared/estados"
import { useToast } from "@/components/shared/providers"
import { RascunhoRecuperado } from "@/components/shared/rascunho-recuperado"
import { useSomenteLeitura } from "@/components/shared/somente-leitura"
import {
  useConsolidacaoDaDemanda,
  useEstadoDaIa,
  useProporItensDaSolucao,
  useSalvarItensDaSolucao,
} from "@/lib/api/hooks"
import { ehLimiteDaIa } from "@/lib/api/limite-da-ia"
import type { AlternativaDeMercado, ItemConsolidado } from "@/lib/api/procurement-client"
import {
  type ItemDaSolucao,
  LINHA_VAZIA,
  type LinhaDaSolucao,
  linhasDaProposta,
  linhasDosItens,
  oQueFaltaNasLinhas,
  soComItensDaDemanda,
} from "@/lib/dominio/itens-da-solucao"
import { rotuloDaUnidade } from "@/lib/dominio/unidades"
import { formatNumeroBR, parseValorBR } from "@/lib/format"
import { useAbrirComRascunho, useRascunhoLocal } from "@/lib/navegador/rascunho-local"

const chaveDosItens = (alternativaId: string) => `itens-da-solucao:${alternativaId}`

/** A chave é só da tela: sem ela, o que um campo guarda passaria ao item que toma o lugar do removido. */
interface LinhaNaTela {
  chave: string
  linha: LinhaDaSolucao
}

const naTela = (linhas: readonly LinhaDaSolucao[]): LinhaNaTela[] =>
  linhas.map((linha) => ({ chave: crypto.randomUUID(), linha }))

const mensagem = (erro: unknown, padrao: string) => (erro instanceof Error && erro.message ? erro.message : padrao)

/**
 * O que se compra na alternativa de mercado (§181; ADR-166 do back-end).
 *
 * <p>A escolhida diz o que se cota e pode ser alterada. Nas outras aparece só o que já foi informado. Sem item
 * nenhum, valem os itens dos DFDs, e nada muda no processo.
 */
export function ItensDaSolucao({ processoId, alternativa }: { processoId: string; alternativa: AlternativaDeMercado }) {
  const somenteLeitura = useSomenteLeitura()
  const [editando, setEditando] = useState(false)
  const podeEditar = alternativa.selecionada && !somenteLeitura
  useAbrirComRascunho(podeEditar ? chaveDosItens(alternativa.id) : null, () => setEditando(true))
  const { itens } = alternativa

  if (!alternativa.selecionada && itens.length === 0) return null
  if (editando && podeEditar) {
    return <EditorDaSolucao processoId={processoId} alternativa={alternativa} onPronto={() => setEditando(false)} />
  }
  return (
    <div className="mt-3 flex flex-col gap-2 rounded-lg bg-ice p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="m-0 text-sm font-semibold text-text-1">O que se Cota</h4>
        {podeEditar && (
          <Button size="sm" variant="secondary" icon={<IconPencil size={13} />} onClick={() => setEditando(true)}>
            {itens.length === 0 ? "Cotar Outros Itens" : "Alterar Itens"}
          </Button>
        )}
      </div>
      {itens.length === 0 ? (
        <p className="m-0 text-sm text-text-3">
          {podeEditar
            ? "Os itens dos DFDs. Se esta solução compra outra coisa, como páginas impressas no lugar de toner, informe."
            : "Os itens dos DFDs."}
        </p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
          {itens.map((item) => (
            <LinhaDoItem key={item.id} item={item} />
          ))}
        </ul>
      )}
    </div>
  )
}

function LinhaDoItem({ item }: { item: ItemDaSolucao }) {
  return (
    <li className="text-sm text-text-2">
      <span className="font-medium text-text-1">{item.descricao}</span>
      {`: ${formatNumeroBR(item.quantidade)} ${rotuloDaUnidade(item.unidade)}`}
      {item.substitui.length > 0 && `, no lugar de ${item.substitui.map((s) => s.descricao).join(", ")}`}
      {item.conta && <span className="block text-xs text-text-3">Conta: {item.conta}</span>}
      {item.premissas.length > 0 && (
        <span className="block text-xs text-text-3">
          {`Confirme: ${item.premissas.join(", ")} não ${item.premissas.length === 1 ? "vem" : "vêm"} dos DFDs.`}
        </span>
      )}
      {item.avisos.map((aviso) => (
        <span key={aviso} className="mt-1 block">
          <InfoBanner tone="warning">{aviso}</InfoBanner>
        </span>
      ))}
    </li>
  )
}

function EditorDaSolucao(props: { processoId: string; alternativa: AlternativaDeMercado; onPronto: () => void }) {
  const consolidacao = useConsolidacaoDaDemanda(props.processoId)
  // As marcas do que se substitui dependem da demanda: o formulário só abre com ela na mão.
  if (consolidacao.isPending) return <InlineSpinner label="Carregando os itens dos DFDs..." />
  if (consolidacao.isError) {
    return (
      <InfoBanner tone="warning">
        Não foi possível carregar os itens dos DFDs. Recarregue a página.{" "}
        <Button size="sm" variant="ghost" onClick={props.onPronto}>
          Fechar
        </Button>
      </InfoBanner>
    )
  }
  return <CamposDaSolucao {...props} demanda={consolidacao.data.itens} />
}

function CamposDaSolucao({
  processoId,
  alternativa,
  demanda,
  onPronto,
}: {
  processoId: string
  alternativa: AlternativaDeMercado
  demanda: ItemConsolidado[]
  onPronto: () => void
}) {
  const showToast = useToast()
  const salvar = useSalvarItensDaSolucao(processoId)
  const propor = useProporItensDaSolucao(processoId)
  const estadoDaIa = useEstadoDaIa()
  const motivoId = useId()
  const naDemanda = demanda.map((item) => item.id)
  const [base] = useState(() => {
    const gravadas = linhasDosItens(alternativa.itens, naDemanda)
    return { linhas: gravadas.length === 0 ? [LINHA_VAZIA] : gravadas }
  })
  const [naLista, setNaLista] = useState(() => naTela(base.linhas))
  const [antesDaIa, setAntesDaIa] = useState<LinhaNaTela[] | null>(null)
  const [avisosDaIa, setAvisosDaIa] = useState<string[]>([])
  const linhas = naLista.map(({ linha }) => linha)
  // O DFD pode ter mudado depois do rascunho: a marca do item que saiu não aparece na tela e não pode voltar.
  const local = useRascunhoLocal(chaveDosItens(alternativa.id), { linhas }, base, (valores) =>
    setNaLista(naTela(soComItensDaDemanda(valores.linhas, naDemanda))),
  )
  // A resposta da IA chega segundos depois do clique: o Desfazer guarda as linhas da chegada, e não as do clique.
  const daChegada = useRef(naLista)
  useEffect(() => {
    daChegada.current = naLista
  }, [naLista])

  const trocar = (chave: string, mudanca: Partial<LinhaDaSolucao>) =>
    setNaLista((atuais) =>
      atuais.map((atual) => (atual.chave === chave ? { chave, linha: { ...atual.linha, ...mudanca } } : atual)),
    )
  const falta = oQueFaltaNasLinhas(linhas)
  const ocupado = salvar.isPending || propor.isPending

  const pedirProposta = () =>
    propor.mutate(alternativa.id, {
      onSuccess: ({ itens, avisos }) => {
        setAvisosDaIa(avisos)
        if (itens.length === 0) {
          showToast(
            avisos.length > 0
              ? "A IA não propôs itens. Veja o motivo no aviso."
              : "A IA não achou outro item: esta solução compra o que os DFDs pediram.",
          )
          return
        }
        setAntesDaIa(daChegada.current)
        setNaLista(naTela(linhasDaProposta(itens)))
      },
      onError: (erro) => {
        // O limite do plano abre o aviso próprio (ADR 109).
        if (ehLimiteDaIa(erro)) return
        showToast(mensagem(erro, "Não foi possível pedir a proposta da IA."))
      },
    })

  const gravar = () =>
    salvar.mutate(
      { alternativaId: alternativa.id, linhas: soComItensDaDemanda(linhas, naDemanda) },
      {
        onSuccess: () => {
          local.concluir()
          showToast(
            linhas.length === 0
              ? "O processo volta a cotar os itens dos DFDs."
              : "Itens salvos. A Cotação já usa a lista nova.",
          )
          onPronto()
        },
        onError: (erro) => showToast(mensagem(erro, "Não foi possível salvar os itens.")),
      },
    )

  return (
    <div className="mt-3 flex flex-col gap-3 rounded-lg border border-royal bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="m-0 text-sm font-semibold text-text-1">O que se Cota</h4>
        {/* Sem modelo ou sem limite a pessoa digita: o botão não fica morto na tela. */}
        {estadoDaIa === "disponivel" && demanda.length > 0 && (
          <Button size="sm" variant="secondary" icon={<IconSparkles size={14} />} disabled={ocupado} onClick={pedirProposta}>
            {propor.isPending ? "Lendo o Processo..." : "Propor com IA"}
          </Button>
        )}
      </div>
      {/* Enquanto a IA responde ou a lista é salva, o que se digitasse aqui se perderia na resposta. */}
      <fieldset disabled={ocupado} className="m-0 flex min-w-0 flex-col gap-3 border-0 p-0 disabled:opacity-60">
        {local.recuperado && <RascunhoRecuperado recuperado={local.recuperado} onDescartar={local.descartar} />}
        {antesDaIa && (
          <InfoBanner tone="info">
            <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span>Proposta da IA. Confira cada item e a conta antes de salvar.</span>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setNaLista(antesDaIa)
                  setAntesDaIa(null)
                  setAvisosDaIa([])
                }}
              >
                Desfazer
              </Button>
            </span>
          </InfoBanner>
        )}
        {avisosDaIa.map((aviso) => (
          <InfoBanner key={aviso} tone="warning">
            {aviso}
          </InfoBanner>
        ))}

        {linhas.length === 0 && (
          <p className="m-0 text-sm text-text-3">Sem itens aqui, o processo cota os itens dos DFDs.</p>
        )}
        {naLista.map(({ chave, linha }, posicao) => (
          <CamposDoItem
            key={chave}
            numero={posicao + 1}
            linha={linha}
            demanda={demanda}
            onTrocar={(mudanca) => trocar(chave, mudanca)}
            onRemover={() => setNaLista((atuais) => atuais.filter((atual) => atual.chave !== chave))}
          />
        ))}
      </fieldset>

      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" disabled={falta !== null || ocupado} ariaDescribedBy={motivoId} onClick={gravar}>
          {salvar.isPending ? "Salvando..." : "Salvar Itens"}
        </Button>
        <Button
          size="sm"
          variant="secondary"
          icon={<IconPlus size={13} />}
          disabled={ocupado}
          onClick={() => setNaLista([...naLista, ...naTela([LINHA_VAZIA])])}
        >
          Adicionar Item
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => {
            local.concluir()
            onPronto()
          }}
        >
          Cancelar
        </Button>
        <p id={motivoId} className={falta ? "m-0 text-xs text-text-muted" : "sr-only"}>
          {falta ?? "Tudo certo para salvar."}
        </p>
      </div>
    </div>
  )
}

function CamposDoItem({
  numero,
  linha,
  demanda,
  onTrocar,
  onRemover,
}: {
  numero: number
  linha: LinhaDaSolucao
  demanda: ItemConsolidado[]
  onTrocar: (mudanca: Partial<LinhaDaSolucao>) => void
  onRemover: () => void
}) {
  const id = useId()
  const alternar = (itemId: string) =>
    onTrocar({
      substitui: linha.substitui.includes(itemId)
        ? linha.substitui.filter((outro) => outro !== itemId)
        : [...linha.substitui, itemId],
    })
  return (
    <div role="group" aria-label={`Item ${numero}`} className="@container flex flex-col gap-2.5 border-t border-border-soft pt-3">
      {/* A largura que conta é a do painel, e não a da janela: ao lado da trilha das seções ele fica estreito. */}
      <div className="grid grid-cols-1 items-start gap-2.5 @sm:grid-cols-3 @3xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <div className="@sm:col-span-3 @3xl:col-span-1">
          <FormField label="Descrição" required>
            <Input
              value={linha.descricao}
              onChange={(e) => onTrocar({ descricao: e.target.value })}
              placeholder="Ex: Página impressa em preto e branco"
            />
          </FormField>
        </div>
        <FormField label="Unidade" required>
          <CampoDeUnidade value={linha.unidade} onChange={(unidade) => onTrocar({ unidade })} ariaLabel="Unidade" />
        </FormField>
        <FormField label="Quantidade" required>
          <QuantityInput value={linha.quantidade} onChange={(quantidade) => onTrocar({ quantidade })} />
        </FormField>
        <FormField label="Código do Catálogo">
          <Input
            value={linha.codigoCatalogo}
            onChange={(e) => onTrocar({ codigoCatalogo: e.target.value.replace(/\D/g, "").slice(0, 9) })}
            inputMode="numeric"
          />
        </FormField>
      </div>
      {/* O que falta é a quantidade: informada, o pedido sai da tela. */}
      {linha.falta && parseValorBR(linha.quantidade) <= 0 && <InfoBanner tone="warning">{linha.falta}</InfoBanner>}
      {demanda.length > 0 && (
        <fieldset className="m-0 border-0 p-0">
          <legend className="mb-1 p-0 text-sm font-medium text-text-2">No lugar de</legend>
          <ul className="m-0 flex max-h-48 list-none flex-col gap-1 overflow-y-auto p-0">
            {demanda.map((item) => (
              <li key={item.id}>
                <label htmlFor={`${id}-${item.id}`} className="flex cursor-pointer items-start gap-2 text-sm text-text-2">
                  <Checkbox
                    id={`${id}-${item.id}`}
                    className="mt-0.5"
                    checked={linha.substitui.includes(item.id)}
                    onChange={() => alternar(item.id)}
                  />
                  <span>
                    {item.descricao}
                    {item.somavel && ` (${formatNumeroBR(item.total)} ${rotuloDaUnidade(item.unidade)})`}
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </fieldset>
      )}
      <FormField label="Conta da quantidade">
        <Input
          value={linha.conta}
          onChange={(e) => onTrocar({ conta: e.target.value })}
          placeholder="Ex: 40 × 2.500 = 100.000 (toners vezes páginas por toner)"
        />
      </FormField>
      {linha.origens && (
        <ul aria-label="De onde vêm os números da conta" className="m-0 flex list-none flex-col gap-0.5 p-0 text-xs text-text-3">
          {linha.origens.map((origem) => (
            <li key={`${origem.numero}-${origem.trecho}`} className="break-words">
              {origem.numero}: “{origem.trecho}”
            </li>
          ))}
        </ul>
      )}
      <span>
        <Button size="sm" variant="ghost" icon={<IconTrash size={13} />} onClick={onRemover}>
          Remover Item <span className="sr-only">{numero}</span>
        </Button>
      </span>
    </div>
  )
}
