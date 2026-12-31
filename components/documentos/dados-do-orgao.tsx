"use client"

import { useId, useState } from "react"

import { Button, Input } from "@/components/ui"
import { IconCheck, IconSparkles } from "@/components/ui/icons"
import { useEstadoDaIa } from "@/lib/api/hooks"
import { motivoParaNaoUsar, orientacaoComRespostas, origemDoDado } from "@/lib/documentos/dados-do-orgao"
import type { DadoDoOrgao } from "@/lib/types"

/**
 * O que só o órgão sabe e a IA pediu para a seção aberta (decisão 202; ADR-192 do back-end).
 *
 * O dado que falta não vai mais entre colchetes no documento: fica aqui, com o motivo e onde achar. Responder e gerar
 * de novo leva as respostas à IA. Nada trava: a seção pode ser aprovada, e a conclusão do ETP sai com condicionante.
 */
export function DadosDoOrgao({
  dados,
  orientacao,
  gerando,
  onResolver,
  onUsarRespostas,
}: {
  dados: DadoDoOrgao[]
  /** A orientação que a pessoa já escreveu à IA: as respostas vão depois dela. */
  orientacao: string
  gerando: boolean
  onResolver: (dado: string) => void
  onUsarRespostas: (orientacao: string) => void
}) {
  const id = useId()
  const estadoDaIa = useEstadoDaIa()
  const [respostas, setRespostas] = useState<Record<string, string>>({})
  if (dados.length === 0) return null
  const respondidas = dados.flatMap(({ dado }) => {
    const resposta = respostas[dado]?.trim()
    return resposta ? [{ dado, resposta }] : []
  })
  const pedido = orientacaoComRespostas(orientacao, respondidas)
  const motivo = motivoParaNaoUsar(estadoDaIa, pedido)

  return (
    <section
      aria-labelledby={id}
      className="mb-3 flex flex-col gap-2 rounded-card border border-border bg-surface px-4 py-3"
    >
      <h3 id={id} className="m-0 text-sm font-semibold text-text-1">
        {dados.length === 1 ? "1 Dado que Só o Órgão Tem" : `${dados.length} Dados que Só o Órgão Tem`}
      </h3>
      <p className="m-0 text-xs text-text-3">
        Responda o que souber e gere a seção de novo. Dá para aprovar sem isso: a conclusão do ETP sai com
        condicionantes.
      </p>
      <ul className="m-0 flex list-none flex-col divide-y divide-border rounded-md border border-border p-0">
        {dados.map((item, indice) => (
          <li key={item.dado} className="flex flex-wrap items-end gap-2 px-3 py-2">
            <label
              htmlFor={`${id}-${indice}`}
              className="flex min-w-0 flex-[1_1_280px] flex-col gap-1 text-sm text-text-2 [overflow-wrap:anywhere]"
            >
              {item.dado}
              {item.porQue && <span className="text-xs text-text-3">Por que importa: {item.porQue}.</span>}
              {origemDoDado(item) && <span className="text-xs text-text-muted">{origemDoDado(item)}</span>}
              <Input
                id={`${id}-${indice}`}
                value={respostas[item.dado] ?? ""}
                onChange={(evento) => {
                  const valor = evento.target.value.slice(0, 200)
                  setRespostas((antes) => ({ ...antes, [item.dado]: valor }))
                }}
              />
            </label>
            <Button
              size="sm"
              variant="secondary"
              icon={<IconCheck size={13} />}
              onClick={() => onResolver(item.dado)}
            >
              Já Está Resolvido
              <span className="sr-only">: {item.dado}</span>
            </Button>
          </li>
        ))}
      </ul>
      {respondidas.length > 0 && (
        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            size="sm"
            icon={<IconSparkles size={13} />}
            disabled={gerando || motivo !== null}
            ariaDescribedBy={`${id}-motivo`}
            onClick={() => onUsarRespostas(pedido)}
          >
            {gerando ? "Gerando..." : "Gerar com as Respostas"}
          </Button>
          <span id={`${id}-motivo`} className="text-xs text-text-3">
            {motivo ?? "A IA reescreve a seção com o que você respondeu."}
          </span>
        </div>
      )}
    </section>
  )
}
