"use client"

import { Button, Tag } from "@/components/ui"
import { estadoDoCampo, type OpcaoLida } from "@/lib/dominio"

/**
 * O que a leitura dos documentos achou para o campo (§158): o valor lido que
 * está nele, com a origem e o trecho, para conferir; e os outros valores
 * lidos, cada um com a sua origem, para usar no lugar.
 */
export function SugestoesDoCampo({
  campo,
  atual,
  opcoes,
  onUsar,
}: {
  /** O nome do campo, para o botão dizer a quem serve. */
  campo: string
  atual: string
  opcoes: OpcaoLida[] | undefined
  onUsar: (valor: string) => void
}) {
  const { usado, outras } = estadoDoCampo(atual, opcoes)
  if (!usado && outras.length === 0) return null
  return (
    <div role="group" className="mt-2 flex flex-col gap-1.5" aria-label={`Lido para ${campo}`}>
      {usado && (
        <p className="m-0 flex flex-wrap items-center gap-2 text-sm text-text-3">
          <Tag tone="info">Confira</Tag>
          <span>{usado.origem}</span>
          {usado.trecho && <q className="text-text-muted italic">{usado.trecho}</q>}
        </p>
      )}
      {outras.map((opcao) => (
        <div
          key={opcao.valor}
          className="flex flex-wrap items-center gap-2 rounded-md border border-border bg-ice px-3 py-2 text-sm text-text-3"
        >
          <span className="min-w-0 flex-1 break-words">
            <span className="font-semibold text-text-2">
              {opcao.ia ? "Sugerido pela IA" : "Lido"}: {opcao.exibicao}
            </span>
            <span className="block">{opcao.origem}</span>
          </span>
          <Button size="sm" variant="secondary" onClick={() => onUsar(opcao.valor)}>
            {usado ? "Usar Este" : "Usar"}
          </Button>
        </div>
      ))}
    </div>
  )
}
