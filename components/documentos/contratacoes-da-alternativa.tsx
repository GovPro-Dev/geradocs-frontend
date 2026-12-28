"use client"

import { useRef, useState } from "react"

import { Button, Tag } from "@/components/ui"
import { IconSearch } from "@/components/ui/icons"
import { Lista } from "@/components/shared/lista"
import { useToast } from "@/components/shared/providers"
import { useSomenteLeitura } from "@/components/shared/somente-leitura"
import { BuscaDePrecos } from "@/components/documentos/busca-de-precos"
import type { ContratacaoLigada, PrecosDaAlternativa } from "@/lib/api/contratacoes-da-alternativa-client"
import { useConsolidacaoDaDemanda, useDesligarContratacao, useLigarContratacao } from "@/lib/api/hooks"
import type { AlternativaDeMercado } from "@/lib/api/procurement-client"
import { contaAOrigem, situacaoDaContratacao, itensParaLigar, textoDaFaixa } from "@/lib/dominio/contratacoes-da-alternativa"
import { formatData, formatPrecoUnitario } from "@/lib/format"

/** Quantas contratações aparecem antes de "Mostrar Todas". */
const A_VISTA = 3

const motivo = (erro: unknown, padrao: string) => (erro instanceof Error && erro.message ? erro.message : padrao)

/**
 * As contratações do PNCP que mostram quanto custa uma alternativa do estudo de mercado (§199): a faixa de preço por
 * item e unidade, cada contratação com a situação dela, ligar outra pela busca e desligar.
 *
 * <p>Nada aqui trava: a alternativa vale sem nenhuma ligada. A compra de onde ela nasceu só sai com a alternativa.
 */
export function ContratacoesDaAlternativa({
  processoId,
  alternativa,
  precos,
  origemAVista,
}: {
  processoId: string
  alternativa: AlternativaDeMercado
  precos: PrecosDaAlternativa
  /** O quadro da compra de origem já está na tela, logo acima. */
  origemAVista: boolean
}) {
  const somenteLeitura = useSomenteLeitura()
  const showToast = useToast()
  const desligar = useDesligarContratacao(processoId)
  const quadro = useRef<HTMLElement>(null)
  const [todas, setTodas] = useState(false)
  const [buscando, setBuscando] = useState(false)

  const lista = precos.contratacoes.filter(({ id }) => id !== null || !origemAVista)
  if (somenteLeitura && lista.length === 0) return null
  // Só com a de origem, já à vista, a faixa repetiria o preço dela.
  const faixas = lista.length === 0 ? [] : precos.faixas
  const aVista = todas ? lista : lista.slice(0, A_VISTA)

  const tirar = (ligacaoId: string) =>
    desligar.mutate(
      { alternativaId: alternativa.id, ligacaoId },
      {
        onSuccess: () => {
          showToast("Contratação desligada.")
          // A linha some com o botão clicado.
          quadro.current?.focus()
        },
        onError: (erro) => showToast(motivo(erro, "Não foi possível desligar a contratação.")),
      },
    )

  return (
    <section
      ref={quadro}
      tabIndex={-1}
      aria-label={`Contratações Ligadas a ${alternativa.nome}`}
      className="mt-3 flex flex-col gap-2 text-sm text-text-2"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="m-0 font-display text-sm font-bold text-text-1">
          Contratações Ligadas{lista.length > 0 ? ` (${lista.length})` : ""}
        </h4>
        {!somenteLeitura && !buscando && (
          <Button size="sm" variant="secondary" icon={<IconSearch size={13} />} onClick={() => setBuscando(true)}>
            Ligar Contratação <span className="sr-only">a {alternativa.nome}</span>
          </Button>
        )}
      </div>

      {precos.sigilo && lista.length > 0 && (
        <p className="m-0 text-xs text-text-3">Orçamento sigiloso: os preços não aparecem aqui nem no documento.</p>
      )}

      {!precos.sigilo && faixas.length > 0 && (
        <ul aria-label="Faixa de Preço" className="m-0 flex list-none flex-col gap-1 p-0">
          {faixas.map((faixa) => (
            <li key={`${faixa.itemId}:${faixa.unidade ?? ""}`}>
              <span className="font-medium text-text-1">{faixa.item}</span>
              {faixa.unidade ? `, por ${faixa.unidade}` : ""}: {textoDaFaixa(faixa, origemAVista && contaAOrigem(precos, faixa))}
            </li>
          ))}
        </ul>
      )}

      {lista.length > 0 && (
        <Lista dentro rotulo="Contratações">
          {aVista.map((compra) => (
            <LinhaDaContratacao
              key={compra.id ?? `${compra.itemId}:${compra.registro}`}
              compra={compra}
              pendente={desligar.isPending}
              onDesligar={somenteLeitura ? undefined : tirar}
            />
          ))}
        </Lista>
      )}
      {!todas && lista.length > A_VISTA && (
        <div>
          <Button size="sm" variant="secondary" onClick={() => setTodas(true)}>
            Mostrar Todas ({lista.length})
          </Button>
        </div>
      )}

      {buscando && !somenteLeitura && (
        <LigarContratacao
          processoId={processoId}
          alternativa={alternativa}
          precos={precos}
          onFechar={() => {
            setBuscando(false)
            quadro.current?.focus()
          }}
        />
      )}
    </section>
  )
}

function LinhaDaContratacao({
  compra,
  pendente,
  onDesligar,
}: {
  compra: ContratacaoLigada
  pendente: boolean
  onDesligar: ((ligacaoId: string) => void) | undefined
}) {
  const situacao = situacaoDaContratacao(compra.situacao)
  const { id } = compra
  return (
    <li className="flex flex-wrap items-start gap-x-3 gap-y-1">
      <div className="min-w-0 flex-1 basis-64">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium text-text-1">{compra.item}</span>
          {compra.preco !== null && (
            <span>
              <span className="font-mono font-semibold text-petroleum">{formatPrecoUnitario(compra.preco)}</span>
              {compra.unidade ? ` por ${compra.unidade}` : ""}
            </span>
          )}
          {id === null && <Tag tone="info">Compra de Origem</Tag>}
          <Tag tone={situacao.tom}>{situacao.texto}</Tag>
          {compra.foraDaDemanda && <Tag tone="warning">Item fora da demanda, fora da faixa</Tag>}
        </div>
        <p className="m-0 mt-0.5 text-xs text-text-3">
          {compra.orgao}
          {compra.lugar ? ` (${compra.lugar})` : ""} · resultado em {formatData(compra.data)}
          {compra.link && (
            <>
              {" · "}
              <a
                className="font-semibold underline"
                href={compra.link}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Ver a compra de ${compra.orgao} (abre em outra aba)`}
              >
                Ver a compra
              </a>
            </>
          )}
        </p>
        <p className="m-0 mt-0.5 line-clamp-2 text-xs text-text-muted">{compra.descricao}</p>
      </div>
      {id !== null && onDesligar && (
        <Button size="sm" variant="ghost" disabled={pendente} onClick={() => onDesligar(id)}>
          Desligar <span className="sr-only">a contratação de {compra.orgao}</span>
        </Button>
      )}
    </li>
  )
}

/** A busca de compras semelhantes, para ligar quantas a pessoa quiser. Montada só quando aberta. */
function LigarContratacao({
  processoId,
  alternativa,
  precos,
  onFechar,
}: {
  processoId: string
  alternativa: AlternativaDeMercado
  precos: PrecosDaAlternativa
  onFechar: () => void
}) {
  const showToast = useToast()
  const demanda = useConsolidacaoDaDemanda(processoId).data
  const ligar = useLigarContratacao(processoId)
  return (
    <BuscaDePrecos
      processoId={processoId}
      itemInicial=""
      onFechar={onFechar}
      ligar={{
        sigilo: precos.sigilo,
        alternativaId: alternativa.id,
        itens: demanda ? itensParaLigar(alternativa, demanda) : [],
        ligada: (itemId, registro) =>
          precos.contratacoes.some((compra) => compra.itemId === itemId && compra.registro === registro),
        isPending: ligar.isPending,
        onLigar: (itemId, registro, aoTerminar) =>
          ligar.mutate(
            { alternativaId: alternativa.id, itemId, registro },
            {
              onSuccess: () => {
                aoTerminar()
                showToast(`Contratação ligada a ${alternativa.nome}.`)
              },
              onError: (erro) => showToast(motivo(erro, "Não foi possível ligar a contratação.")),
            },
          ),
      }}
    />
  )
}
