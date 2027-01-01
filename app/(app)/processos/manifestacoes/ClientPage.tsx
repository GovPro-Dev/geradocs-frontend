"use client"

import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { useEffect, useRef, useState } from "react"

import { Button, InfoBanner, Tag } from "@/components/ui"
import { IconArrowRight, IconPlus } from "@/components/ui/icons"
import { MenuDeOpcoes } from "@/components/shared/menu-de-opcoes"
import { ErrorState, LoadingState } from "@/components/shared/estados"
import { AnexarManifestacao, chaveDaManifestacaoNova } from "@/components/manifestacoes/anexar-manifestacao"
import { ApontamentosDaManifestacao } from "@/components/manifestacoes/apontamentos-da-manifestacao"
import { DespachoDeResposta } from "@/components/manifestacoes/despacho-de-resposta"
import { PainelDaManifestacao } from "@/components/manifestacoes/painel-da-manifestacao"
import { PublicacaoNoProcesso, QuadroDoCaminho } from "@/components/manifestacoes/quadro-do-caminho"
import { AvaliarCaminho } from "@/components/manifestacoes/avaliar-caminho"
import { SugestaoDeArquivamento } from "@/components/manifestacoes/sugestao-de-arquivamento"
import { DecisaoDaAutoridade } from "@/components/manifestacoes/decisao-da-autoridade"
import { useAvaliacaoDoCaminho, useDetalheDaManifestacao, useManifestacoes, useProcesso } from "@/lib/api/hooks"
import {
  apontamentosAbertosPorExtenso,
  avisoDoEncerrado,
  condicionantesPorExtenso,
  manifestacaoAResponder,
} from "@/lib/dominio"
import {
  ANCORA_DOS_APONTAMENTOS,
  rotaDasManifestacoes,
  rotaDoProcesso,
  rotaDosApontamentos,
} from "@/lib/documentos/rotas"
import { formatData } from "@/lib/format"
import { useAbrirComRascunho } from "@/lib/navegador/rascunho-local"
import { segurarNaSecao } from "@/lib/navegador/segurar-na-secao"
import type { Manifestacao } from "@/lib/types"

/**
 * As manifestações que o processo recebeu e os apontamentos delas (ADR-111 do
 * back-end). Tudo funciona sem IA: o servidor anexa, registra cada pedido com
 * o trecho copiado e declara como atendeu.
 */
export default function ManifestacoesDoProcesso() {
  const searchParams = useSearchParams()
  const processoId = searchParams.get("id") ?? ""
  const aberta = searchParams.get("m") ?? ""
  return <Manifestacoes key={processoId} processoId={processoId} aberta={aberta} />
}

function Manifestacoes({ processoId, aberta }: { processoId: string; aberta: string }) {
  const router = useRouter()
  const processo = useProcesso(processoId)
  const manifestacoes = useManifestacoes(processoId)
  // Quem vem do aviso "N apontamentos a responder" chega à manifestação que os tem, aberta e à vista (§163).
  const gradeRef = useRef<HTMLDivElement>(null)
  const pronta = processo.isSuccess && manifestacoes.isSuccess
  const aResponder = manifestacaoAResponder(manifestacoes.data ?? [])
  useEffect(() => {
    if (!pronta || window.location.hash !== `#${ANCORA_DOS_APONTAMENTOS}`) return
    if (aberta === "" && aResponder !== null) {
      router.replace(rotaDosApontamentos(processoId, aResponder), { scroll: false })
      return
    }
    const area = gradeRef.current?.closest("main")
    const conteudo = gradeRef.current?.parentElement
    if (!area || !conteudo) return
    // Cumprida, a âncora sai do endereço: responder um apontamento não rola a página de novo.
    return segurarNaSecao(ANCORA_DOS_APONTAMENTOS, area, conteudo, () =>
      window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search),
    )
  }, [pronta, aberta, aResponder, processoId, router])
  const [anexando, setAnexando] = useState(false)
  const [verExcluidas, setVerExcluidas] = useState(false)
  /*
    Os caminhos surgem com a primeira manifestação (§219). Antes dela, só por
    Mais Opções, ou quando já há o que mostrar: a avaliação, a escolha ou o
    rascunho de uma.
  */
  const [verCaminhos, setVerCaminhos] = useState(false)
  const avaliacao = useAvaliacaoDoCaminho(processoId)
  const aberto = processo.data !== undefined && processo.data.status !== "concluido"
  useAbrirComRascunho(aberto ? `caminho:${processoId}:retificar` : null, () => setVerCaminhos(true))
  useAbrirComRascunho(aberto ? `caminho:${processoId}:responder` : null, () => setVerCaminhos(true))
  useAbrirComRascunho(aberto ? `caminho:${processoId}:recomecar` : null, () => setVerCaminhos(true))
  // Os dados da manifestação digitados e não anexados reabrem o formulário (§150).
  useAbrirComRascunho(
    processo.data && processo.data.status !== "concluido" ? chaveDaManifestacaoNova(processoId) : null,
    () => setAnexando(true),
  )

  const voltar = (
    <Link
      href={rotaDoProcesso(processoId)}
      className="mb-3 inline-flex items-center gap-1.5 text-sm font-semibold text-text-3 no-underline"
    >
      <span className="rotate-180">
        <IconArrowRight size={13} strokeWidth={2.5} />
      </span>
      Voltar ao Processo
    </Link>
  )

  if (processo.isPending || manifestacoes.isPending)
    return (
      <div className="w-full p-4 sm:p-5 lg:p-7">
        <LoadingState />
      </div>
    )
  if (processo.isError || manifestacoes.isError) {
    return (
      <div className="w-full p-4 sm:p-5 lg:p-7">
        {voltar}
        <ErrorState message={(processo.error ?? manifestacoes.error)?.message} />
      </div>
    )
  }

  const proc = processo.data
  const encerrado = proc.status === "concluido"
  const todas = manifestacoes.data
  const ativas = todas.filter((m) => !m.excluida)
  const excluidas = todas.filter((m) => m.excluida)
  const comCaminhos =
    todas.length > 0 || verCaminhos || Boolean(avaliacao.data?.avaliacao) || Boolean(avaliacao.data?.escolha)
  const abrir = (id: string) => router.replace(rotaDasManifestacoes(processoId, id), { scroll: false })

  return (
    <div className="w-full p-4 sm:p-5 lg:p-7">
      {voltar}
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="m-0 font-display text-2xl font-extrabold tracking-tight text-text-1">Manifestações do Processo</h1>
          <p className="m-0 mt-1 text-sm text-text-3">
            <span className="font-mono">{proc.numero}</span> · {proc.objeto}
          </p>
        </div>
        {!encerrado && !anexando && (
          <Button icon={<IconPlus size={14} strokeWidth={2.5} />} onClick={() => setAnexando(true)}>
            Anexar Manifestação
          </Button>
        )}
      </div>

      {encerrado && (
        <InfoBanner tone="info" className="mb-4">
          {avisoDoEncerrado(
            proc.decisaoDaAutoridade,
            "mudar as manifestações e os apontamentos",
            proc.processoNovo?.numero,
          )}
        </InfoBanner>
      )}

      {/* Com o arquivamento sugerido, ou com registro feito (ADR-125 do back-end); sem isso, nada aparece. */}
      <div className="mb-5 empty:hidden">
        <DecisaoDaAutoridade processo={proc} />
      </div>

      {anexando && (
        <div className="mb-5">
          <AnexarManifestacao
            processoId={processoId}
            onCancelar={() => setAnexando(false)}
            onAnexada={(m) => {
              setAnexando(false)
              abrir(m.id)
            }}
          />
        </div>
      )}

      {todas.length === 0 ? (
        !anexando && (
          <InfoBanner tone="info">
            Nenhuma manifestação anexada. Anexe o parecer ou o despacho que o processo recebeu para registrar o que ele
            pede.
          </InfoBanner>
        )
      ) : (
        <div
          ref={gradeRef}
          id={ANCORA_DOS_APONTAMENTOS}
          className="grid scroll-mt-4 grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]"
        >
          <nav aria-label="Manifestações" className="flex flex-col gap-2">
            {ativas.map((m) => (
              <ItemDaLista key={m.id} manifestacao={m} selecionada={m.id === aberta} onAbrir={() => abrir(m.id)} />
            ))}
            {ativas.length === 0 && <p className="m-0 text-sm text-text-3">Nenhuma manifestação ativa.</p>}
            {excluidas.length > 0 && (
              <div className="mt-2">
                <button
                  type="button"
                  aria-expanded={verExcluidas}
                  onClick={() => setVerExcluidas((v) => !v)}
                  className="cursor-pointer border-0 bg-transparent p-0 text-sm font-semibold text-royal"
                >
                  {verExcluidas ? "Ocultar excluídas" : `Excluídas (${excluidas.length})`}
                </button>
                {verExcluidas && (
                  <div className="mt-2 flex flex-col gap-2">
                    {excluidas.map((m) => (
                      <ItemDaLista
                        key={m.id}
                        manifestacao={m}
                        selecionada={m.id === aberta}
                        onAbrir={() => abrir(m.id)}
                      />
                    ))}
                  </div>
                )}
              </div>
            )}
          </nav>
          <div className="min-w-0">
            {aberta === "" ? (
              <p className="m-0 rounded-card border border-dashed border-border bg-surface px-5 py-4 text-sm text-text-3">
                Escolha uma manifestação para ver o arquivo e os apontamentos.
              </p>
            ) : (
              <ManifestacaoAberta
                key={aberta}
                processoId={processoId}
                manifestacaoId={aberta}
                documentos={proc.documentos}
                encerrado={encerrado}
                todas={todas}
                onAbrir={abrir}
              />
            )}
          </div>
        </div>
      )}

      {comCaminhos ? (
        <>
          {/* O que pesa nos autos e os caminhos, sem IA e com ela (ADR-121 e ADR-122 do back-end). */}
          <div className="mt-5">
            <QuadroDoCaminho processoId={processoId} somenteLeitura={encerrado} />
          </div>
          <div className="mt-5">
            <AvaliarCaminho processoId={processoId} somenteLeitura={encerrado} />
          </div>
        </>
      ) : (
        <>
          <div className="mt-5">
            <PublicacaoNoProcesso processoId={processoId} somenteLeitura={encerrado} />
          </div>
          <MenuDeOpcoes
            className="mt-4"
            rotulo="Mais Opções"
            opcoes={[
              {
                chave: "caminhos",
                rotulo: "Ver os Caminhos do Processo",
                descricao: "Retificar, responder ou recomeçar, e o que pesa em cada um.",
                onEscolher: () => setVerCaminhos(true),
              },
            ]}
          />
        </>
      )}

      {/* Com Recomeçar escolhido, ou com versão já confirmada (ADR-123 do back-end); sem isso, nada aparece. */}
      <div className="mt-5 empty:hidden">
        <SugestaoDeArquivamento processoId={processoId} somenteLeitura={encerrado} />
      </div>
    </div>
  )
}

function ItemDaLista({
  manifestacao,
  selecionada,
  onAbrir,
}: {
  manifestacao: Manifestacao
  selecionada: boolean
  onAbrir: () => void
}) {
  return (
    <button
      type="button"
      aria-current={selecionada ? "true" : undefined}
      onClick={onAbrir}
      className={`flex cursor-pointer flex-col gap-1 rounded-card border px-4 py-3 text-left transition-colors ${
        selecionada ? "border-royal bg-tint-royal-bg" : "border-border bg-surface hover:bg-ice"
      }`}
    >
      <span className="text-base font-semibold break-words text-text-1">{manifestacao.rotulo}</span>
      <span className="text-xs text-text-3">
        {manifestacao.emitidaEm ? `${formatData(manifestacao.emitidaEm)} · ` : ""}
        {manifestacao.totalDeApontamentos === 1 ? "1 apontamento" : `${manifestacao.totalDeApontamentos} apontamentos`}
      </span>
      <span className="flex flex-wrap gap-1.5">
        {manifestacao.excluida ? (
          <Tag tone="danger">Excluída</Tag>
        ) : manifestacao.apontamentosAbertos > 0 ? (
          <Tag tone="warning">{apontamentosAbertosPorExtenso(manifestacao.apontamentosAbertos)}</Tag>
        ) : (
          manifestacao.totalDeApontamentos > 0 && <Tag tone="success">Sem apontamento a responder</Tag>
        )}
        {!manifestacao.excluida && manifestacao.abertosQueCondicionam > 0 && (
          <Tag tone="violet">{condicionantesPorExtenso(manifestacao.abertosQueCondicionam)}</Tag>
        )}
      </span>
    </button>
  )
}

function ManifestacaoAberta({
  processoId,
  manifestacaoId,
  documentos,
  encerrado,
  todas,
  onAbrir,
}: {
  processoId: string
  manifestacaoId: string
  documentos: Parameters<typeof ApontamentosDaManifestacao>[0]["documentos"]
  encerrado: boolean
  /** A lista do processo: a homologação ligada nomeia a manifestação de origem por ela. */
  todas: Manifestacao[]
  onAbrir: (id: string) => void
}) {
  const detalhe = useDetalheDaManifestacao(processoId, manifestacaoId)
  if (detalhe.isPending) return <LoadingState />
  if (detalhe.isError) {
    return <ErrorState message={detalhe.error.message} onRetry={() => void detalhe.refetch()} />
  }
  return (
    <ConteudoDaManifestacao
      processoId={processoId}
      detalhe={detalhe.data}
      documentos={documentos}
      encerrado={encerrado}
      todas={todas}
      onAbrir={onAbrir}
    />
  )
}

/**
 * O parecer aberto mostra primeiro o que precisa de resposta (§219); sem nada
 * aberto, primeiro o arquivo. A ordem é a da abertura: responder o último item
 * não troca os blocos de lugar embaixo do cursor.
 */
function ConteudoDaManifestacao({
  processoId,
  detalhe,
  documentos,
  encerrado,
  todas,
  onAbrir,
}: {
  processoId: string
  detalhe: NonNullable<ReturnType<typeof useDetalheDaManifestacao>["data"]>
  documentos: Parameters<typeof ApontamentosDaManifestacao>[0]["documentos"]
  encerrado: boolean
  todas: Manifestacao[]
  onAbrir: (id: string) => void
}) {
  const { manifestacao, arquivos, apontamentos } = detalhe
  const [respostaPrimeiro] = useState(
    () => !manifestacao.excluida && apontamentos.some((item) => item.situacao === "aberto"),
  )
  const origem = manifestacao.origem ? todas.find((m) => m.id === manifestacao.origem?.manifestacaoId) : undefined
  const painel = (
    <PainelDaManifestacao
      processoId={processoId}
      manifestacao={manifestacao}
      arquivos={arquivos}
      somenteLeitura={encerrado}
      {...(origem ? { origem: { rotulo: origem.rotulo, onAbrir: () => onAbrir(origem.id) } } : {})}
    />
  )
  return (
    <div className="flex flex-col gap-5">
      {!respostaPrimeiro && painel}
      <ApontamentosDaManifestacao
        processoId={processoId}
        manifestacao={manifestacao}
        apontamentos={apontamentos}
        documentos={documentos}
        somenteLeitura={encerrado}
      />
      {/* As Pendências internas não têm a quem responder (ADR-118 do back-end). */}
      {!manifestacao.interna && (
        <DespachoDeResposta processoId={processoId} manifestacao={manifestacao} somenteLeitura={encerrado} />
      )}
      {respostaPrimeiro && painel}
    </div>
  )
}
