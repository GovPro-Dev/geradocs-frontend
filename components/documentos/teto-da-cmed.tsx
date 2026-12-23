"use client"

import { useId, useState } from "react"

import { Button, DateInput, Dropdown, FormField, Input, MoneyInput } from "@/components/ui"
import { Lista } from "@/components/shared/lista"
import { useToast } from "@/components/shared/providers"
import {
  useConferenciaDaPesquisa,
  useGravarTetoDaCmed,
  useRetirarTetoDaCmed,
} from "@/lib/api/hooks"
import type { ItemDaReferencia } from "@/lib/api/procurement-client"
import {
  dadosDoTeto,
  formularioDoTeto,
  type FormularioDoTeto,
  fraseDoTeto,
  LISTA_DA_CMED,
  MAXIMO_DA_APRESENTACAO,
  motivoSemComparacao,
  problemaDoTeto,
  TETO_EM_BRANCO,
} from "@/lib/dominio/teto-da-cmed"
import { problemaNaDataDigitada } from "@/lib/calendario"
import { dataBrasiliaISO } from "@/lib/format"

/**
 * O teto da CMED dos medicamentos da pesquisa (§176; ADR-161 do back-end).
 *
 * <p>A lista oficial é uma planilha mensal, sem consulta aberta: quem pesquisa copia o PMVG da embalagem. O teto
 * não entra na conta do preço. Só quando o preço apurado passa dele a conferência pede a justificativa, logo
 * acima. Sem medicamento na demanda o quadro é uma linha, e não pede nada.
 */
export function TetoDaCmed({
  processoId,
  itensDaReferencia,
  substituidos,
  somenteLeitura,
}: {
  processoId: string
  /** Os itens do preço de referência: os da demanda e os que saíram dela com preço coletado. */
  itensDaReferencia: readonly ItemDaReferencia[]
  /** Os que a solução escolhida trocou por outros (§181): estão na demanda, e não se compram. */
  substituidos: ReadonlySet<string>
  somenteLeitura: boolean
}) {
  const conferencia = useConferenciaDaPesquisa(processoId)
  const retirar = useRetirarTetoDaCmed(processoId)
  const showToast = useToast()
  const [aberto, setAberto] = useState<FormularioDoTeto | null>(null)
  const [confirmando, setConfirmando] = useState<string | null>(null)

  if (!conferencia.isSuccess) return null
  const { tetos } = conferencia.data
  if (somenteLeitura && tetos.length === 0) return null
  const itens = itensDaReferencia.filter((item) => item.pendencia !== "fora-da-demanda")
  const nomeDoItem = (itemId: string) =>
    itens.find((item) => item.itemId === itemId)?.descricao
    ?? (substituidos.has(itemId) ? "Item substituído na solução escolhida" : "Item fora do que se cota")
  const unidadeDoItem = (itemId: string) => itens.find((item) => item.itemId === itemId)?.unidade
  const semTeto = itens.filter((item) => !tetos.some((teto) => teto.itemId === item.itemId))

  return (
    <section aria-label="Teto da CMED" className="rounded-xl border border-border bg-ice px-3.5 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 flex-1 basis-60">
          <p className="m-0 text-base text-text-1">Teto da CMED</p>
          <p className="m-0 mt-0.5 text-sm text-text-3">
            Para medicamento: o preço máximo de venda ao governo (PMVG).{" "}
            <a className="font-semibold underline" href={LISTA_DA_CMED} target="_blank" rel="noopener noreferrer">
              Abrir a lista oficial
            </a>
          </p>
        </div>
        {!somenteLeitura && aberto === null && semTeto.length > 0 && (
          <Button
            size="sm"
            variant="secondary"
            // Com um item só não há o que escolher.
            onClick={() => setAberto({ ...TETO_EM_BRANCO, itemId: (semTeto.length === 1 && semTeto[0]?.itemId) || "" })}
          >
            Informar Teto
          </Button>
        )}
      </div>

      {tetos.length > 0 && (
        <Lista dentro rotulo="Tetos da CMED" className="mt-2.5">
          {tetos.map((teto) => {
            const semComparar = motivoSemComparacao(teto, unidadeDoItem(teto.itemId))
            return (
              <li key={teto.itemId} className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 flex-1 basis-60">
                  <p className="m-0 text-sm font-semibold text-text-1">{nomeDoItem(teto.itemId)}</p>
                  <p className="m-0 mt-0.5 text-sm text-text-1">{fraseDoTeto(teto)}</p>
                  <p className="m-0 mt-0.5 text-xs text-text-3">
                    {teto.apresentacao}
                    {teto.registro ? ` · registro ${teto.registro}` : ""}
                  </p>
                  {semComparar && (
                    <p className="m-0 mt-0.5 text-sm text-text-1">
                      Não foi possível comparar com o preço apurado: {semComparar}
                    </p>
                  )}
                </div>
                {!somenteLeitura && aberto === null && (
                  <div className="flex flex-wrap items-center gap-2">
                    {confirmando === teto.itemId ? (
                      <>
                        <span className="text-xs text-text-muted">Retirar o teto?</span>
                        <Button
                          size="sm"
                          variant="danger-soft"
                          disabled={retirar.isPending}
                          onClick={() =>
                            retirar.mutate(teto.itemId, {
                              onSuccess: () => {
                                setConfirmando(null)
                                showToast("Teto retirado.")
                              },
                              onError: (erro) =>
                                showToast(erro instanceof Error ? erro.message : "Não foi possível retirar o teto."),
                            })
                          }
                        >
                          {retirar.isPending ? "Retirando..." : "Confirmar"}
                        </Button>
                        <Button size="sm" variant="secondary" onClick={() => setConfirmando(null)}>
                          Cancelar
                        </Button>
                      </>
                    ) : (
                      <>
                        <Button size="sm" variant="secondary" onClick={() => setAberto(formularioDoTeto(teto))}>
                          Corrigir
                        </Button>
                        <Button size="sm" variant="secondary" onClick={() => setConfirmando(teto.itemId)}>
                          Retirar
                        </Button>
                      </>
                    )}
                  </div>
                )}
              </li>
            )
          })}
        </Lista>
      )}

      {aberto !== null && !somenteLeitura && (
        <Formulario
          processoId={processoId}
          inicial={aberto}
          corrigindo={tetos.some((teto) => teto.itemId === aberto.itemId)}
          unidadeDoItem={unidadeDoItem}
          itens={
            tetos.some((teto) => teto.itemId === aberto.itemId)
              ? [{ value: aberto.itemId, label: nomeDoItem(aberto.itemId) }]
              : semTeto.map((item) => ({
                  value: item.itemId,
                  label: item.unidade ? `${item.descricao} · ${item.unidade}` : item.descricao,
                }))
          }
          onFechar={() => setAberto(null)}
        />
      )}
    </section>
  )
}

function Formulario({
  processoId,
  inicial,
  corrigindo,
  itens,
  unidadeDoItem,
  onFechar,
}: {
  processoId: string
  inicial: FormularioDoTeto
  corrigindo: boolean
  itens: { value: string; label: string }[]
  unidadeDoItem: (itemId: string) => string | undefined
  onFechar: () => void
}) {
  const gravar = useGravarTetoDaCmed(processoId)
  const showToast = useToast()
  const [formulario, setFormulario] = useState(inicial)
  const oQueFalta = useId()
  const trocar = (campos: Partial<FormularioDoTeto>) => setFormulario((atual) => ({ ...atual, ...campos }))
  const problema = problemaNaDataDigitada(formulario.dataDaLista) ?? problemaDoTeto(formulario, dataBrasiliaISO())
  // Dito antes de salvar, e sem travar: quem sabe que está certo grava assim mesmo.
  const semComparar = problema === null && motivoSemComparacao(dadosDoTeto(formulario), unidadeDoItem(formulario.itemId))

  return (
    <div className="mt-2.5 rounded-lg border border-border bg-surface p-3">
      <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2">
        <FormField label="Medicamento" required>
          {corrigindo ? (
            <Input value={itens[0]?.label ?? ""} disabled ariaLabel="Medicamento" />
          ) : (
            <Dropdown
              value={formulario.itemId}
              ariaLabel="Medicamento"
              placeholder="Selecione o item..."
              options={itens}
              onChange={(itemId) => trocar({ itemId })}
            />
          )}
        </FormField>
        <FormField label="Produto e Apresentação" required hint="Como estão na lista.">
          <Input
            value={formulario.apresentacao}
            onChange={(e) => trocar({ apresentacao: e.target.value.slice(0, MAXIMO_DA_APRESENTACAO) })}
            ariaLabel="Produto e Apresentação"
            placeholder="Ex: Losartana 50 mg, 30 comprimidos"
          />
        </FormField>
        <FormField label="PMVG da Embalagem" required hint="Na alíquota de ICMS do seu estado.">
          <MoneyInput
            value={formulario.precoDaEmbalagem}
            onChange={(precoDaEmbalagem) => trocar({ precoDaEmbalagem })}
            ariaLabel="PMVG da Embalagem"
          />
        </FormField>
        <FormField label="Unidades na Embalagem" required hint="Na unidade do item: comprimido, ampola, frasco.">
          <Input
            value={formulario.unidadesPorEmbalagem}
            onChange={(e) => trocar({ unidadesPorEmbalagem: e.target.value.replace(/\D/g, "").slice(0, 6) })}
            inputMode="numeric"
            ariaLabel="Unidades na Embalagem"
            placeholder="Ex: 30"
          />
        </FormField>
        <FormField label="Data da Lista" required>
          <DateInput
            value={formulario.dataDaLista}
            onChange={(dataDaLista) => trocar({ dataDaLista })}
            max={dataBrasiliaISO()}
            ariaLabel="Data da Lista"
          />
        </FormField>
        <FormField label="Registro na Anvisa">
          <Input
            value={formulario.registro}
            onChange={(e) => trocar({ registro: e.target.value.slice(0, 20) })}
            inputMode="numeric"
            ariaLabel="Registro na Anvisa"
            placeholder="Ex: 1.0235.0123.001-1"
          />
        </FormField>
      </div>
      {semComparar && (
        <p className="m-0 mt-3 text-sm text-text-1">Assim não dá para comparar com o preço apurado: {semComparar}</p>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          disabled={problema !== null || gravar.isPending}
          ariaDescribedBy={oQueFalta}
          onClick={() =>
            gravar.mutate(
              { itemId: formulario.itemId, dados: dadosDoTeto(formulario) },
              {
                onSuccess: () => {
                  onFechar()
                  showToast("Teto da CMED salvo.")
                },
                onError: (erro) =>
                  showToast(erro instanceof Error ? erro.message : "Não foi possível salvar o teto."),
              },
            )
          }
        >
          {gravar.isPending ? "Gravando..." : "Salvar Teto"}
        </Button>
        <Button size="sm" variant="secondary" onClick={onFechar}>
          Cancelar
        </Button>
        <p id={oQueFalta} className={problema ? "m-0 text-xs text-text-muted" : "sr-only"}>
          {problema ?? "Tudo certo para salvar."}
        </p>
      </div>
    </div>
  )
}
