"use client"

import { PendenciaDoBloco } from "@/components/shared/bloco-recolhivel"
import { BuscaNaLista, useListaCurta, VerTodos } from "@/components/shared/lista-curta"
import { InfoBanner } from "@/components/ui"
import { Th } from "@/components/shared/tabela"
import { INCONGRUENCIA } from "@/lib/api/procurement-client"
import { useConsolidacaoDaDemanda } from "@/lib/api/hooks"
import { formatNumeroBR, SEM_VALOR } from "@/lib/format"
import { focoNaRolagem } from "@/lib/navegador/foco-na-rolagem"

/**
 * A demanda consolidada de vários DFDs: item × secretaria × total.
 *
 * É o que transforma "três secretarias pediram papel A4" em uma linha de compra.
 * Alimenta o painel de quantidades do ETP e a Cotação — e é aqui que as
 * divergências entre os pedidos aparecem antes de virarem edital.
 *
 * As incongruências são **alerta, não bloqueio**: a divergência pode ser
 * legítima (duas secretarias podem mesmo precisar de prazos diferentes), e
 * travar transformaria orientação em obstáculo. O que a plataforma faz é não
 * deixar passar em silêncio.
 */
export function ConsolidacaoDaDemanda({ processoId }: { processoId: string }) {
  const consolidacao = useConsolidacaoDaDemanda(processoId)

  const lista = useListaCurta(
    consolidacao.data?.itens ?? [],
    (item) => `${item.descricao} ${item.codigoCatalogo ?? ""}`,
  )

  if (consolidacao.isPending) {
    return <div className="text-sm text-text-muted">Consolidando a demanda...</div>
  }
  if (consolidacao.isError) {
    return (
      <div className="text-sm text-danger">
        <PendenciaDoBloco />
        Não foi possível consolidar a demanda.
      </div>
    )
  }
  // Sem item, a consolidação não desenha nada: os dois blocos logo abaixo —
  // o cadastro de DFDs e a tabela de itens — já dizem o que falta e onde
  // informá-lo. Repetir aqui era uma terceira voz sobre o mesmo assunto.
  if (consolidacao.data.itens.length === 0) return null

  const secretarias = [
    ...new Set(
      consolidacao.data.itens.flatMap((item) => item.porSecretaria.map((d) => d.secretaria)),
    ),
  ]

  return (
    <div className="flex flex-col gap-4">
      {consolidacao.data.incongruencias.length > 0 && (
        <div className="flex flex-col gap-2.5">
          <PendenciaDoBloco />
          {consolidacao.data.incongruencias.map((incongruencia, i) => (
            <InfoBanner key={`${incongruencia.item}-${incongruencia.tipo}-${i}`} tone="warning">
              <div className="font-semibold">
                {INCONGRUENCIA[incongruencia.tipo].rotulo}: {incongruencia.item}
              </div>
              <p className="m-0 mt-1">{INCONGRUENCIA[incongruencia.tipo].consequencia}</p>
              <ul className="m-0 mt-1.5 flex list-disc flex-col gap-0.5 pl-4">
                {incongruencia.valores.map((valor) => (
                  <li key={valor.secretaria}>
                    {/* A origem é o que permite perguntar à secretaria certa. */}
                    <strong>{valor.secretaria}</strong>: {valor.valor}
                  </li>
                ))}
              </ul>
            </InfoBanner>
          ))}
        </div>
      )}

      <div>
      <BuscaNaLista lista={lista} rotulo="Buscar na demanda consolidada" />
      <div ref={focoNaRolagem} className="overflow-x-auto rounded-card border border-border bg-surface">
        <table className="w-full min-w-[640px] border-collapse">
          <thead>
            <tr className="border-b border-border bg-ice">
              <Th>Item</Th>
              {secretarias.map((secretaria) => (
                <Th key={secretaria}>{secretaria}</Th>
              ))}
              <Th>Total</Th>
            </tr>
          </thead>
          <tbody>
            {lista.visiveis.map((item, i) => (
              <tr
                key={item.descricao}
                className={i < lista.visiveis.length - 1 ? "border-b border-ice" : ""}
              >
                <td className="px-4 py-3 text-base font-semibold text-text-1">
                  {item.descricao}
                  {item.codigoCatalogo && (
                    <span className="block font-mono text-2xs font-normal text-text-muted">
                      Código do catálogo {item.codigoCatalogo}
                    </span>
                  )}
                </td>
                {secretarias.map((secretaria) => {
                  const pedido = item.porSecretaria.find((d) => d.secretaria === secretaria)
                  return (
                    <td key={secretaria} className="px-4 py-3 font-mono text-sm text-text-3">
                      {pedido ? `${formatNumeroBR(pedido.quantidade)} ${pedido.unidade}` : SEM_VALOR}
                    </td>
                  )
                })}
                <td className="px-4 py-3 font-mono text-sm font-semibold text-text-1">
                  {item.somavel ? (
                    `${formatNumeroBR(item.total)} ${item.unidade}`
                  ) : (
                    // O total aparece, mas riscado: some-lo deixaria a pessoa
                    // sem ver o que já foi pedido; mostrá-lo como bom faria a
                    // Cotação sair com um número que ninguém pode usar.
                    <span className="text-tint-warning-fg">
                      <span className="line-through">{formatNumeroBR(item.total)}</span> (unidades divergentes)
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <VerTodos lista={lista} />
      </div>
    </div>
  )
}
