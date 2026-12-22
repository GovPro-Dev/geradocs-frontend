"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useState } from "react"

import { FilterTabs, SearchInput, StatCard } from "@/components/ui"
import { IconCheckCircle, IconClock, IconDownload, IconFile, IconFolder, IconPlus } from "@/components/ui/icons"
import { ErrorState, SkeletonRows } from "@/components/shared/estados"
import { Paginacao } from "@/components/shared/paginacao"
import { TabelaDeProcessos } from "@/components/processos/tabela-de-processos"
import { useEstatisticas, useProcessos, useSessao } from "@/lib/api/hooks"
import { dataPorExtenso, formatContagemBR, saudacao } from "@/lib/format"
import { STATUS_PROCESSO_LABEL, type StatusProcesso } from "@/lib/types"

/**
 * Os rótulos saem de `STATUS_PROCESSO_LABEL`, não de uma lista paralela: o
 * vocabulário de status é normativo e vai encolher quando o fluxo de aprovação
 * sair do produto. Uma cópia local continuaria oferecendo filtro para status que
 * deixou de existir, sem quebrar nada.
 */
const statusFilters = [
  { key: "todos", label: "Todos" },
  ...(Object.keys(STATUS_PROCESSO_LABEL) as StatusProcesso[]).map((key) => ({
    key,
    label: STATUS_PROCESSO_LABEL[key],
  })),
]

/**
 * Processos: a primeira tela do servidor e do coordenador (§163).
 *
 * Era um dashboard com os cinco processos mais recentes e, em outro menu, a
 * lista inteira. Agora é uma tela só: a saudação com as duas formas de abrir um
 * processo, os números do órgão e a lista, com busca, filtro por status e
 * páginas. A ordem é sempre a da movimentação mais recente, com qualquer busca
 * ou filtro: é o servidor que ordena, e a coluna Movimentação mostra a data.
 */
export default function Processos() {
  const router = useRouter()
  const { data: sessao } = useSessao()
  const usuario = sessao?.usuario
  const estatisticas = useEstatisticas()
  const [activeFilter, setActiveFilter] = useState("todos")
  const [busca, setBusca] = useState("")
  const [pagina, setPagina] = useState(1)

  const processos = useProcessos({
    busca,
    status: activeFilter as StatusProcesso | "todos",
    pagina,
    porPagina: 8,
  })

  const itens = processos.data?.itens ?? []
  const filtrando = busca.trim() !== "" || activeFilter !== "todos"

  return (
    <div className="w-full p-4 sm:p-5 lg:p-7">
      {/* Saudação: data e período do dia no horário de Brasília; nome do servidor logado */}
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3 lg:mb-6">
        <div>
          <p className="m-0 mb-1 text-base text-text-3" suppressHydrationWarning>
            {dataPorExtenso()}
          </p>
          <h1 className="m-0 font-display text-2xl font-extrabold tracking-tight text-text-1" suppressHydrationWarning>
            {saudacao()}, {usuario?.primeiroNome ?? "..."}
          </h1>
          {sessao?.entidade && <p className="m-0 mt-0.5 text-sm text-text-muted">{sessao.entidade.nome}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          {/* O processo aberto antes, no órgão, entra pelo mesmo assistente (ADR-103 do back-end). */}
          <Link
            href="/processos/incorporar"
            className="flex h-9 items-center gap-1.75 rounded-md border border-border bg-surface px-4 text-base font-semibold text-text-3 no-underline transition-colors hover:bg-ice"
          >
            <IconFolder size={15} />
            Incorporar Processo
          </Link>
          <Link
            href="/processos/novo"
            className="flex h-9 items-center gap-1.75 rounded-md bg-royal px-4 text-base font-semibold text-surface no-underline transition-colors hover:bg-royal-hover"
          >
            <IconPlus size={15} strokeWidth={2.5} />
            Novo Processo
          </Link>
        </div>
      </div>

      {estatisticas.isError ? (
        <div className="mb-6 rounded-card border border-border bg-surface">
          <ErrorState onRetry={() => void estatisticas.refetch()} />
        </div>
      ) : (
        <div className="mb-5 grid grid-cols-1 gap-3 xs:grid-cols-2 lg:mb-6 lg:grid-cols-4 lg:gap-4">
          {estatisticas.isPending ? (
            Array.from({ length: 4 }, (_, i) => (
              <div key={i} aria-hidden className="h-31 rounded-card border border-border bg-surface" />
            ))
          ) : (
            <>
              <StatCard
                label="Processos Ativos"
                value={formatContagemBR(estatisticas.data.processosAtivos)}
                icon={IconFile}
                tone="slate"
              />
              <StatCard
                label="Em Elaboração"
                value={formatContagemBR(estatisticas.data.processosEmElaboracao)}
                icon={IconClock}
                tone="royal"
              />
              <StatCard
                label="Prontos para Encerrar"
                value={formatContagemBR(estatisticas.data.processosProntosParaEncerrar)}
                icon={IconCheckCircle}
                tone="teal"
              />
              <StatCard
                label="Documentos Gerados"
                value={formatContagemBR(estatisticas.data.documentosGerados)}
                icon={IconDownload}
                tone="success"
              />
            </>
          )}
        </div>
      )}

      {/*
        A lista inteira, no lugar dos cinco recentes. A busca e o filtro ficam no
        cabeçalho do cartão, junto do que eles filtram. Sem "Filtros" nem
        "Exportar": os dois botões só avisavam que ainda não faziam nada.
      */}
      <section aria-labelledby="titulo-da-lista" className="overflow-hidden rounded-card border border-border bg-surface">
        <div className="flex flex-wrap items-center gap-3 border-b border-border-soft px-4 py-3.5">
          <h2 id="titulo-da-lista" className="sr-only">
            Processos de Contratação
          </h2>
          <SearchInput
            grow
            placeholder="Buscar por objeto ou número..."
            value={busca}
            onChange={(e) => {
              setBusca(e.target.value)
              setPagina(1)
            }}
          />
          <FilterTabs
            options={statusFilters}
            active={activeFilter}
            onChange={(key) => {
              setActiveFilter(key)
              setPagina(1)
            }}
          />
        </div>

        {processos.isPending && <SkeletonRows rows={8} />}
        {processos.isError && <ErrorState onRetry={() => void processos.refetch()} />}
        {processos.isSuccess && (
          // Ao trocar busca, filtro ou página, a lista anterior fica à vista até a
          // nova chegar: esmaecida, para não passar por resultado do filtro novo.
          <div
            aria-busy={processos.isPlaceholderData}
            className={`transition-opacity ${processos.isPlaceholderData ? "opacity-50" : ""}`}
          >
            <TabelaDeProcessos
              processos={itens}
              vazio={filtrando ? "Nenhum processo encontrado" : "Nenhum processo aberto ainda"}
              onAbrir={(id) => router.push(`/processos/detalhe?id=${encodeURIComponent(id)}`)}
            />
          </div>
        )}

        {processos.isSuccess && processos.data.total > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border-soft px-4 py-3">
            <span className="text-sm text-text-muted">
              Exibindo {itens.length} de {formatContagemBR(processos.data.total)} processos, os mais recentes primeiro
            </span>
            <Paginacao pagina={pagina} totalPaginas={processos.data.totalPaginas} onPagina={setPagina} />
          </div>
        )}
      </section>
    </div>
  )
}
