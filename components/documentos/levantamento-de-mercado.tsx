"use client"

import { useState, type ReactNode } from "react"

import { Button } from "@/components/ui"
import { IconCheck } from "@/components/ui/icons"
import { AlternativasPropostas } from "@/components/documentos/alternativas-propostas"
import { PainelAlternativasMercado } from "@/components/documentos/painel-alternativas-mercado"
import { useAlternativasDeMercado, usePropostasDeAlternativa } from "@/lib/api/hooks"

/**
 * O Levantamento de Mercado em três passos à vista: levantar, escolher e escrever (decisão 217).
 *
 * <p>Os passos orientam e não travam: dá para escrever antes de escolher. Com texto na seção, ou com a solução
 * escolhida, o campo já vem aberto; uma vez aberto, não se fecha. Encerrado, não há passo, e tudo fica à vista.
 */
export function LevantamentoDeMercado({
  processoId,
  encerrado,
  temTexto,
  children,
}: {
  processoId: string
  encerrado: boolean
  temTexto: boolean
  /** O campo da seção, com o botão da IA. */
  children: ReactNode
}) {
  const consulta = useAlternativasDeMercado(processoId)
  const propostas = usePropostasDeAlternativa(processoId).data?.propostas ?? []
  const alternativas = consulta.data ?? []
  const escolhida = alternativas.find((alternativa) => alternativa.selecionada)
  const [escrevendo, setEscrevendo] = useState(false)
  const [pedindo, setPedindo] = useState(false)
  // Sem saber das alternativas, o campo não fica escondido atrás de um passo que pode já estar feito.
  if (!escrevendo && (temTexto || escolhida !== undefined || consulta.isError)) setEscrevendo(true)

  if (encerrado) {
    return (
      <>
        {children}
        <PainelAlternativasMercado processoId={processoId} />
      </>
    )
  }

  const passo = alternativas.length === 0 ? 1 : escolhida === undefined ? 2 : 3
  // Um botão de IA por momento: com a solução escolhida, propor outras fica em Adicionar Alternativa.
  const comPropostas = escolhida === undefined || propostas.length > 0 || pedindo
  const passos = [
    {
      nome: "Levantar as Alternativas",
      feito: alternativas.length === 0 ? "" : alternativas.length === 1 ? "1 levantada" : `${alternativas.length} levantadas`,
    },
    { nome: "Escolher Uma", feito: escolhida?.nome ?? "" },
    { nome: "Escrever o Texto", feito: temTexto ? "Com texto" : "" },
  ]

  return (
    <>
      {consulta.isSuccess && (
        <ol aria-label="Passos do levantamento" className="m-0 flex list-none flex-wrap gap-x-6 gap-y-2 p-0">
          {passos.map(({ nome, feito }, indice) => (
            <li
              key={nome}
              aria-current={indice + 1 === passo ? "step" : undefined}
              className="flex min-w-0 items-center gap-2 text-sm"
            >
              <span
                className={`flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                  indice + 1 === passo ? "bg-royal text-surface" : "bg-tint-royal-bg text-royal"
                }`}
              >
                {feito ? <IconCheck size={13} /> : indice + 1}
              </span>
              <span className="min-w-0">
                <span className={indice + 1 === passo ? "font-bold text-text-1" : "font-semibold text-text-3"}>{nome}</span>
                {feito && <span className="block max-w-60 truncate text-xs text-text-muted">{feito}</span>}
              </span>
            </li>
          ))}
        </ol>
      )}
      <PainelAlternativasMercado
        processoId={processoId}
        onProporComIa={comPropostas ? undefined : () => setPedindo(true)}
      />
      {comPropostas && <AlternativasPropostas processoId={processoId} />}
      <div className="mt-4">
        {escrevendo ? (
          children
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-border bg-surface px-5 py-4">
            <div className="min-w-0 flex-1 basis-64">
              <h3 className="m-0 font-display text-md font-bold text-text-1">Texto da Seção</h3>
              <p className="m-0 mt-1 text-sm text-text-3">
                Escolha a solução, e a IA escreve a comparação a partir das alternativas.
              </p>
            </div>
            <Button size="sm" variant="ghost" onClick={() => setEscrevendo(true)}>
              Escrever Agora
            </Button>
          </div>
        )}
      </div>
    </>
  )
}
