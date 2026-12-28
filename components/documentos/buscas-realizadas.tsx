"use client"

import { Lista } from "@/components/shared/lista"
import { LinhaDeAtencao } from "@/components/shared/linha-de-atencao"
import { Button, Tag } from "@/components/ui"
import { useBuscasRealizadas } from "@/lib/api/hooks"
import { criterioDaBusca, filtrosDaBusca, resultadoDaBusca } from "@/lib/dominio/buscas-realizadas"
import { formatContagemBR, formatData, formatDataHora } from "@/lib/format"

const comMaiuscula = (texto: string) => texto.charAt(0).toUpperCase() + texto.slice(1)

/**
 * As buscas de preço já feitas no processo (§189): uma linha recolhida, que abre com o que se procurou e o que voltou.
 * A busca sem nenhum preço também aparece, porque prova a pesquisa. São as mesmas do anexo da Cotação.
 */
export function BuscasRealizadas({ processoId }: { processoId: string }) {
  const buscas = useBuscasRealizadas(processoId)
  if (buscas.isPending) return null
  if (buscas.isError) {
    return (
      <LinhaDeAtencao
        tom="neutro"
        acoes={
          <Button size="sm" variant="ghost" onClick={() => void buscas.refetch()}>
            Tentar de Novo
          </Button>
        }
      >
        Não foi possível listar as buscas realizadas.
      </LinhaDeAtencao>
    )
  }
  const { length: quantas } = buscas.data
  if (quantas === 0) return null
  return (
    <LinhaDeAtencao
      tom="neutro"
      detalhe={{
        rotulo: "Ver Buscas",
        conteudo: (
          <Lista dentro rotulo="Buscas realizadas">
            {buscas.data.map((busca) => (
              <li key={`${busca.itemId}:${busca.base}:${busca.em}:${busca.procurado}`}>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="min-w-0 text-sm break-words text-text-1">
                    <strong>{busca.item}</strong> · {busca.fonte} · {criterioDaBusca(busca)}
                  </span>
                  <Tag tone={busca.situacao === "ANSWERED" ? "neutral" : "warning"}>
                    {comMaiuscula(resultadoDaBusca(busca))}
                  </Tag>
                </div>
                <p className="m-0 mt-0.5 text-xs text-text-3">
                  {filtrosDaBusca(busca)} · de {formatData(busca.de)} a {formatData(busca.ate)} · feita em{" "}
                  {formatDataHora(busca.em)}
                  {busca.quem ? ` por ${busca.quem}` : ""}
                </p>
              </li>
            ))}
          </Lista>
        ),
      }}
    >
      {quantas === 1
        ? "1 busca realizada em bases públicas."
        : `${formatContagemBR(quantas)} buscas realizadas em bases públicas.`}
    </LinhaDeAtencao>
  )
}
