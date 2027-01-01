"use client"

import Link from "next/link"
import { useState } from "react"

import { TituloDaPagina } from "@/components/layout/titulo-da-pagina"
import { ErrorState, LoadingState } from "@/components/shared/estados"
import { Lista } from "@/components/shared/lista"
import { SecaoDaPagina } from "@/components/configuracoes/secao-da-pagina"
import { Button, InfoBanner, ProgressoSegmentado, Tag } from "@/components/ui"
import { usePerfil, useProntidao } from "@/lib/api/hooks"
import { ROTA_PADROES } from "@/lib/auth/acesso"
import { irParaSecao } from "@/lib/navegador/ir-para-secao"
import {
  avisosDaPlataforma,
  painelDeProntidao,
  resumoDoGrupo,
  rotuloDaSituacao,
  segmentosDoGrupo,
  type ItemDoPainel,
} from "@/lib/implantacao/prontidao"

const TOM = { Pronto: "success", Pendente: "warning", "Sem cadastro": "neutral" } as const

/**
 * O painel de prontidão do órgão (ADR-101 do back-end): o que o GeraDocs precisa
 * do órgão, item a item, com a tela onde se resolve. O grupo diz se o item é
 * obrigatório ou opcional; o selo, se está pronto (§163).
 *
 * <p>Orienta, não trava. O coordenador recebe o atalho; o servidor, que não
 * abre as telas de cadastro, vê quem resolve e onde.
 */
export function ProntidaoDoOrgao() {
  const prontidao = useProntidao()
  const perfil = usePerfil()
  const painel = prontidao.data ? painelDeProntidao(prontidao.data) : { obrigatorios: [], opcionais: [] }
  const avisos = prontidao.data ? avisosDaPlataforma(prontidao.data) : []
  const linhas = (itens: ItemDoPainel[]) =>
    itens.map((item) => <Item key={item.chave} item={item} coordenador={perfil === "coordenador"} />)
  return (
    <>
      <TituloDaPagina
        titulo="Prontidão do Órgão"
        descricao="O que o GeraDocs precisa do órgão. Com pendência, os processos seguem normalmente."
      >
        {/* Relê o painel depois que o coordenador resolve um item em outra aba. */}
        {prontidao.data && (
          <Button variant="secondary" onClick={() => void prontidao.refetch()} disabled={prontidao.isFetching}>
            {prontidao.isFetching ? "Conferindo..." : "Conferir de Novo"}
          </Button>
        )}
      </TituloDaPagina>
      {prontidao.isPending ? (
        <LoadingState label="Conferindo a prontidão do órgão..." />
      ) : prontidao.isError ? (
        <div className="rounded-card border border-border bg-surface">
          <ErrorState message={prontidao.error?.message} onRetry={() => void prontidao.refetch()} />
        </div>
      ) : (
        <div className="flex flex-col gap-7">
          <AvisosDaPlataforma avisos={avisos} />
          <SecaoDaPagina
            id="obrigatorios"
            titulo="Obrigatórios"
            descricao="Sem eles, os documentos saem incompletos ou sem conferência."
          >
            <Progresso itens={painel.obrigatorios} rotulo="Itens obrigatórios prontos" />
            <Lista rotulo="Itens obrigatórios">{linhas(painel.obrigatorios)}</Lista>
          </SecaoDaPagina>
          <SecaoDaPagina
            id="opcionais"
            titulo="Opcionais"
            descricao="Use se quiser. Não contam como pendência."
          >
            <Progresso itens={painel.opcionais} rotulo="Itens opcionais prontos" />
            <Lista rotulo="Itens opcionais">{linhas(painel.opcionais)}</Lista>
          </SecaoDaPagina>
        </div>
      )}
    </>
  )
}

/**
 * A prontidão no topo dos Padrões do Órgão, para o coordenador (decisão 220): quantos obrigatórios estão prontos e só
 * o que falta, com o atalho. Os prontos e os opcionais ficam a um clique.
 */
export function ProntidaoNosPadroes() {
  const prontidao = useProntidao()
  const [todos, setTodos] = useState(false)
  const painel = prontidao.data ? painelDeProntidao(prontidao.data) : { obrigatorios: [], opcionais: [] }
  const faltam = painel.obrigatorios.filter((item) => !item.pronto)
  const prontos = painel.obrigatorios.filter((item) => item.pronto)
  return (
    <SecaoDaPagina
      id="prontidao"
      titulo="Prontidão do Órgão"
      descricao="O que o GeraDocs precisa do órgão. Com pendência, os processos seguem normalmente."
      acoes={
        prontidao.data && (
          <Button size="sm" variant="secondary" onClick={() => void prontidao.refetch()} disabled={prontidao.isFetching}>
            {prontidao.isFetching ? "Conferindo..." : "Conferir de Novo"}
          </Button>
        )
      }
    >
      {prontidao.isPending ? (
        <LoadingState label="Conferindo a prontidão do órgão..." />
      ) : prontidao.isError ? (
        <div className="rounded-card border border-border bg-surface">
          <ErrorState message={prontidao.error?.message} onRetry={() => void prontidao.refetch()} />
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <AvisosDaPlataforma avisos={avisosDaPlataforma(prontidao.data)} />
          <div>
            <Progresso itens={painel.obrigatorios} rotulo="Itens obrigatórios prontos" />
            {faltam.length > 0 && (
              <Lista rotulo="Itens obrigatórios pendentes">
                {faltam.map((item) => (
                  <Item key={item.chave} item={item} coordenador />
                ))}
              </Lista>
            )}
          </div>
          <div>
            <Button size="sm" variant="ghost" onClick={() => setTodos(!todos)}>
              {todos ? "Ocultar Prontos e Opcionais" : `Ver Prontos e Opcionais (${prontos.length + painel.opcionais.length})`}
            </Button>
          </div>
          {todos && (
            <>
              {prontos.length > 0 && (
                <Lista rotulo="Itens obrigatórios prontos">
                  {prontos.map((item) => (
                    <Item key={item.chave} item={item} coordenador />
                  ))}
                </Lista>
              )}
              <div>
                <h3 className="m-0 mb-1 text-md font-bold text-text-1">Opcionais</h3>
                <p className="m-0 mb-2 text-sm text-text-3">Use se quiser. Não contam como pendência.</p>
                <Progresso itens={painel.opcionais} rotulo="Itens opcionais prontos" />
                <Lista rotulo="Itens opcionais">
                  {painel.opcionais.map((item) => (
                    <Item key={item.chave} item={item} coordenador />
                  ))}
                </Lista>
              </div>
            </>
          )}
        </div>
      )}
    </SecaoDaPagina>
  )
}

/** O que é da plataforma só aparece quando muda a conferência: o órgão não tem o que fazer. */
function AvisosDaPlataforma({ avisos }: { avisos: string[] }) {
  if (avisos.length === 0) return null
  return (
    <InfoBanner>
      {avisos.map((aviso) => (
        <p key={aviso} className="m-0">
          {aviso}
        </p>
      ))}
      <p className="m-0">Quem atualiza é o GeraDocs. O órgão não precisa fazer nada.</p>
    </InfoBanner>
  )
}

const CLASSE_DO_ATALHO =
  "inline-flex h-8 shrink-0 items-center rounded-md border border-border bg-surface px-3 text-sm font-semibold text-royal no-underline transition-colors hover:bg-ice"

/** O atalho para a tela do item. Na própria página dos Padrões é uma âncora, que abre a seção recolhida. */
function Atalho({ href, tela }: ItemDoPainel["atalho"]) {
  const secao = href.startsWith(`${ROTA_PADROES}#`) ? href.slice(ROTA_PADROES.length + 1) : null
  return secao ? (
    <a
      href={`#${secao}`}
      onClick={(evento) => {
        evento.preventDefault()
        irParaSecao(secao)
      }}
      className={CLASSE_DO_ATALHO}
    >
      Abrir {tela}
    </a>
  ) : (
    <Link href={href} className={CLASSE_DO_ATALHO}>
      Abrir {tela}
    </Link>
  )
}

/** Quantos do grupo estão prontos: em azul nos obrigatórios, em cinza nos opcionais. */
function Progresso({ itens, rotulo }: { itens: ItemDoPainel[]; rotulo: string }) {
  return (
    <>
      <p className="m-0 mb-2 text-sm text-text-3">{resumoDoGrupo(itens)}</p>
      <div className="mb-4">
        <ProgressoSegmentado segmentos={segmentosDoGrupo(itens)} rotulo={rotulo} largura="w-full" />
      </div>
    </>
  )
}

function Item({ item, coordenador }: { item: ItemDoPainel; coordenador: boolean }) {
  const situacao = rotuloDaSituacao(item)
  return (
    <li className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2" aria-label={item.titulo}>
      <div className="min-w-0 flex-1 basis-64">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="m-0 text-base font-semibold text-text-1">{item.titulo}</h3>
          <Tag tone={TOM[situacao]}>{situacao}</Tag>
        </div>
        <p className="m-0 mt-0.5 text-sm text-text-2">{item.frase}</p>
        {item.detalhes.length > 0 && (
          <ul className="m-0 mt-1 list-disc pl-5 text-sm text-text-2">
            {item.detalhes.map((detalhe) => (
              <li key={detalhe}>{detalhe}</li>
            ))}
          </ul>
        )}
        {item.consequencia && <p className="m-0 mt-1 text-sm text-text-3">{item.consequencia}</p>}
        {!coordenador && situacao === "Pendente" && (
          <p className="m-0 mt-1 text-sm text-text-3">O coordenador do órgão resolve em {item.atalho.tela}.</p>
        )}
      </div>
      {coordenador && (
        <Atalho {...item.atalho} />
      )}
    </li>
  )
}
