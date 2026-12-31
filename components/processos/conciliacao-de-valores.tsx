"use client"

import { useState } from "react"

import { Button, Tag } from "@/components/ui"
import {
  useAtualizarProcesso,
  useConsolidacaoDaDemanda,
  useDfdsDoProcesso,
  usePrecoDeReferencia,
  useValorDaContratacao,
} from "@/lib/api/hooks"
import { PendenciaDoBloco } from "@/components/shared/bloco-recolhivel"
import { ValorPreliminar } from "@/components/shared/valor-preliminar"
import { useToast } from "@/components/shared/providers"
import { useSomenteLeitura } from "@/components/shared/somente-leitura"
import { compraDifereDaDemanda } from "@/lib/dominio/itens-da-solucao"
import { fraseDoErro } from "@/lib/dominio/pesquisa-de-precos"
import { formatBRL, formatNumeroBR, parseValorBR, SEM_VALOR } from "@/lib/format"

/**
 * Os três valores do processo, lado a lado.
 *
 * <p>Eles têm estatutos jurídicos diferentes e a plataforma os tratava como três
 * números soltos:
 *
 * <ul>
 *   <li>a <b>estimativa preliminar</b> de cada item no DFD — exigida pelo
 *       Decreto 10.947/2022, Art. 8º, IV, "por meio de procedimento
 *       simplificado", e que alimenta o PCA;</li>
 *   <li>o <b>valor declarado no processo</b>, que é a referência de planejamento e o único
 *       disponível antes dos DFDs. Começa com o da abertura e muda na edição e na conclusão da Cotação;</li>
 *   <li>o <b>valor apurado na pesquisa de preços</b>, que é o valor da
 *       contratação do Art. 23 da Lei 14.133/21.</li>
 * </ul>
 *
 * <p>O valor da abertura era digitado e nunca mais conversava com nada. Agora a
 * divergência fica à vista e há como adotar o número que a demanda mostra — sem
 * trocar sozinho, porque quem responde pelo processo é quem decide qual valor
 * ele declara.
 *
 * <p>O apurado é o preço de referência calculado pelo servidor da API (§166): o
 * mesmo número da Cotação e do painel de valor do ETP e do TR.
 *
 * <p>Consulta em erro não é resposta vazia. Sem os DFDs não há o que conciliar, e
 * a capa diz o erro. Sem o preço de referência, o apurado fica sem valor, e não
 * em R$ 0,00, e a capa não aponta diferença nem oferece adotar valor: não se sabe
 * qual deles a demanda sustenta. Enquanto as consultas carregam, nada aparece.
 *
 * <p>Na releitura do preço de referência ou da demanda, os valores da leitura anterior seguem na tela, e a capa
 * não deixa adotar: o número em cache pode ser o de antes de uma mudança na Cotação. O botão
 * diz "Conferindo o valor..." até a resposta chegar.
 *
 * <p>O valor que os documentos usam leva a etiqueta "Vale nos Documentos" (§175): o apurado quando a pesquisa
 * está completa, senão o declarado. Quem diz qual é o servidor da API.
 */
export function ConciliacaoDeValores({
  processoId,
  valorDeclarado,
}: {
  processoId: string
  valorDeclarado: number
}) {
  const dfds = useDfdsDoProcesso(processoId)
  const referencia = usePrecoDeReferencia(processoId)
  const consolidacao = useConsolidacaoDaDemanda(processoId)
  const vale = useValorDaContratacao(processoId)
  const atualizar = useAtualizarProcesso()
  const showToast = useToast()
  const somenteLeitura = useSomenteLeitura()
  const [composicao, setComposicao] = useState(false)

  if (dfds.isError) {
    return (
      <div className="mt-4 rounded-xl border border-border bg-ice px-4 py-3.5">
        <PendenciaDoBloco />
        <p className="m-0 text-sm text-danger">
          {fraseDoErro("Não foi possível carregar os itens dos DFDs.", dfds.error)}
        </p>
      </div>
    )
  }
  if (dfds.isPending || referencia.isPending || consolidacao.isPending) return null

  const itens = dfds.data.flatMap((dfd) => dfd.itens)
  if (itens.length === 0) return null

  const preliminar = itens.reduce(
    (soma, item) =>
      soma + parseValorBR(item.quantidade) * parseValorBR(item.valorUnitario ?? "0"),
    0,
  )
  // Com a consulta em erro, o que ficou de uma leitura anterior não é o preço de agora.
  const calculo = referencia.isError ? null : referencia.data
  // Os itens da demanda consolidada, sem os preços de item que não está nela.
  const daDemanda = (calculo?.itens ?? []).filter((item) => item.pendencia !== "fora-da-demanda")
  const comPreco = daDemanda.filter((item) => item.subtotal != null)
  const comColeta = daDemanda.filter((item) => item.considerados > 0)
  // Pesquisado é o item com preço coletado, mesmo que ele ainda não tenha preço apurado.
  const pesquisados = daDemanda.filter((item) => item.coletados > 0)
  // A forma que esta versão da tela não conhece está declarada: o apurado vale, sem o aviso de declarar.
  const semMetodo = calculo?.metodo == null && !calculo?.formaDesconhecida && comColeta.length > 0

  // A solução escolhida compra outro item (§181): a preliminar dos DFDs é de outra coisa, e não serve de valor.
  // Sem a demanda lida não se sabe o que se compra, e a preliminar também não é oferecida.
  const outraCompra = consolidacao.isError || compraDifereDaDemanda(consolidacao.data)

  /**
   * O valor que a demanda sustenta hoje: o apurado quando a pesquisa cobre tudo. Sem o cálculo não
   * se sabe qual é, e a capa não aponta diferença nem oferece adotar.
   */
  const sugerido = calculo == null ? null : calculo.completo ? calculo.total : outraCompra ? null : preliminar

  const origem = vale.isError ? undefined : vale.data?.origem
  const difere = sugerido != null && Math.abs(sugerido - valorDeclarado) >= 0.01

  return (
    <div className="mt-4 flex flex-col gap-2 rounded-xl border border-border bg-ice px-4 py-3.5">
      <PendenciaDoBloco quando={difere || referencia.isError || consolidacao.isError} />
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-text-3">
        <span>
          <span className="font-semibold text-text-1">Valor nos documentos:</span>{" "}
          {vale.isPending
            ? "conferindo..."
            : origem === undefined || vale.data === undefined
              ? "não foi possível conferir agora"
              : origem === "NONE"
                ? "ainda sem valor"
                : `${formatBRL(vale.data.valor)}, ${origem === "PRICE_RESEARCH" ? "da pesquisa de preços" : "declarado no processo"}`}
        </span>
        <Button
          size="sm"
          variant="ghost"
          ariaExpanded={composicao}
          onClick={() => setComposicao(!composicao)}
        >
          {composicao ? "Ocultar Composição" : "Ver Composição"}
        </Button>
      </div>
      {composicao && (
      <div className="flex flex-wrap items-start gap-x-5 gap-y-1.5">
        <Valor
          rotulo="Declarado no processo"
          valor={valorDeclarado}
          detalhe="Referência de planejamento"
          vale={origem === "DECLARED"}
        />
        <Valor
          rotulo="Estimativa preliminar dos DFDs"
          valor={preliminar}
          detalhe="Decreto 10.947/2022, Art. 8º, IV"
        />
        <Valor
          rotulo="Apurado na pesquisa"
          valor={calculo == null ? null : calculo.total}
          vale={origem === "PRICE_RESEARCH" && calculo != null}
          preliminar={calculo?.preliminar === true && comPreco.length > 0}
          detalhe={
            calculo == null
              ? "Art. 23, Lei 14.133/21"
              : semMetodo
                ? "Forma de cálculo não declarada"
                : pesquisados.length === 0
                  ? "Nenhum item pesquisado"
                  : `${comPreco.length} de ${daDemanda.length} ${daDemanda.length === 1 ? "item" : "itens"} · Art. 23`
          }
        />
      </div>
      )}
      {referencia.isError && (
        // A mesma frase do painel da Cotação, com a mensagem do erro quando houver.
        <p className="m-0 text-sm text-danger">
          {fraseDoErro("Não foi possível calcular o preço de referência.", referencia.error)}
        </p>
      )}
      {consolidacao.isError && calculo?.completo === false && (
        <p className="m-0 text-sm text-danger">
          {fraseDoErro("Não foi possível carregar o que se cota.", consolidacao.error)}
        </p>
      )}
      {difere && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Tag tone="warning">
            O valor declarado difere em {formatBRL(Math.abs(sugerido - valorDeclarado))} do que a
            demanda sustenta
          </Tag>
          {!somenteLeitura && (
            <Button
              size="sm"
              variant="secondary"
              disabled={atualizar.isPending || referencia.isFetching || consolidacao.isFetching}
              onClick={() =>
                atualizar.mutate(
                  { id: processoId, valorEstimado: formatNumeroBR(sugerido) },
                  {
                    onSuccess: () => showToast("Valor estimado do processo atualizado."),
                    onError: (erro) =>
                      showToast(
                        erro instanceof Error ? erro.message : "Não foi possível atualizar o valor.",
                      ),
                  },
                )
              }
            >
              {atualizar.isPending
                ? "Atualizando..."
                : referencia.isFetching || consolidacao.isFetching
                  ? "Conferindo o valor..."
                  : `Adotar ${formatBRL(sugerido)}`}
            </Button>
          )}
        </div>
      )}
    </div>
  )
}

function Valor({
  rotulo,
  valor,
  detalhe,
  vale = false,
  preliminar = false,
}: {
  rotulo: string
  /** É o valor que os documentos do processo usam agora. */
  vale?: boolean
  /** É o da pesquisa, e falta concluir a Cotação com ele (§199). */
  preliminar?: boolean
  /** `null` quando o valor não pôde ser lido: a capa não mostra zero no lugar dele. */
  valor: number | null
  detalhe: string
}) {
  return (
    <div className="min-w-0">
      <div className="text-2xs font-semibold tracking-caps text-text-muted uppercase">{rotulo}</div>
      <div className="mt-0.5 font-mono text-base font-bold text-petroleum">
        {valor == null ? SEM_VALOR : formatBRL(valor)}
      </div>
      <div className="text-xs text-text-3">{detalhe}</div>
      {(vale || preliminar) && (
        <div className="mt-1 flex flex-wrap gap-1.5">
          {vale && <Tag tone="info">Vale nos Documentos</Tag>}
          {preliminar && <ValorPreliminar compacta />}
        </div>
      )}
    </div>
  )
}
