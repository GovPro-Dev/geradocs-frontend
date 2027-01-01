"use client"

import { useRouter, useSearchParams } from "next/navigation"
import { useMemo, useRef, useState, type ReactNode } from "react"

import { Button, DocPill, Dropdown, FilterTabs, Input, StatCard } from "@/components/ui"
import {
  IconArrowRight,
  IconCalendar,
  IconClock,
  IconDownload,
  IconFileText,
  IconPlus,
  IconX,
} from "@/components/ui/icons"
import { BaixarArquivos } from "@/components/documentos/baixar-arquivos"
import { JuntadasExportadas } from "@/components/documentos/juntadas-exportadas"
import { JuntadaDoProcesso } from "@/components/processos/juntada-do-processo"
import { Lista } from "@/components/shared/lista"
import { Paginacao } from "@/components/shared/paginacao"
import { EmptyState, ErrorState, SkeletonRows } from "@/components/shared/estados"
import { TituloDaPagina } from "@/components/layout/titulo-da-pagina"
import { Th } from "@/components/shared/tabela"
import { useDocumentos, useJuntadas, useResumoDocumentos } from "@/lib/api/hooks"
import type { Juntada } from "@/lib/api/generation-client"
import { CATALOGO, porSlug } from "@/lib/documentos"
import {
  agruparPorProcesso,
  emPaginasPorDocumento,
  rotaDoDocumentoGerado,
  tiposNoAcervo,
  type DocumentosDoProcesso,
} from "@/lib/documentos/rotas"
import { foiRetificado, rotuloDaVersao, totalDeBytes } from "@/lib/dominio"
import { formatarBytes, formatContagemBR, formatDataHora } from "@/lib/format"
import type { DocumentoGerado } from "@/lib/types"

type Visao = "processo" | "arquivos"

/** Quantos documentos por vez (decisão 220). Os filtros e a busca valem para todos. */
const POR_PAGINA = 20

/** Chip de filtro: marcado em royal, com o nome completo do tipo na dica. */
function ChipDeFiltro({
  ativo,
  titulo,
  onClick,
  children,
}: {
  ativo: boolean
  titulo?: string
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      aria-pressed={ativo}
      title={titulo}
      onClick={onClick}
      className={`flex cursor-pointer items-center gap-1.5 rounded-sm px-2.5 py-1 text-sm font-semibold transition-colors ${
        ativo ? "border border-royal bg-tint-royal-bg text-royal" : "border border-border bg-ice text-text-3"
      }`}
    >
      {children}
    </button>
  )
}

/** Baixar e abrir, na linha de um arquivo. */
function AcoesDoArquivo({ documento }: { documento: DocumentoGerado }) {
  const router = useRouter()
  return (
    <div className="flex items-center justify-end gap-1.5">
      <BaixarArquivos documento={documento} />
      <button
        type="button"
        aria-label={`Abrir ${CATALOGO[documento.tipo].titulo} de ${documento.processoNumero}`}
        title="Abrir o documento"
        onClick={() => router.push(rotaDoDocumentoGerado(documento.processoId, documento.tipo))}
        className="flex size-7 cursor-pointer items-center justify-center rounded-sm border border-border bg-ice text-royal"
      >
        <IconArrowRight size={13} strokeWidth={2.5} />
      </button>
    </div>
  )
}

/** Os documentos gerados de um processo, com a juntada e as juntadas exportadas. */
function ProcessoNoAcervo({
  grupo,
  juntadas,
  juntadaAberta,
}: {
  grupo: DocumentosDoProcesso
  juntadas: Juntada[]
  juntadaAberta: boolean
}) {
  const router = useRouter()
  const [montando, setMontando] = useState(juntadaAberta)
  const tituloId = `processo-${grupo.processoId}`

  return (
    <article aria-labelledby={tituloId}>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-[1_1_280px]">
          <h2 id={tituloId} className="m-0 font-display text-md font-bold text-text-1">
            <span className="font-mono">{grupo.numero}</span>
            {grupo.objeto && <span className="font-body font-semibold text-text-2"> · {grupo.objeto}</span>}
          </h2>
          <p className="m-0 mt-0.5 text-sm text-text-3">
            {grupo.documentos.length === 1 ? "1 documento gerado" : `${grupo.documentos.length} documentos gerados`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {!montando && (
            <Button size="sm" variant="secondary" icon={<IconDownload size={13} />} onClick={() => setMontando(true)}>
              Exportar Juntada
            </Button>
          )}
          <Button
            size="sm"
            variant="ghost"
            // Sem o ícone no celular, os dois botões cabem numa linha.
            icon={
              <span className="hidden xs:flex">
                <IconArrowRight size={13} />
              </span>
            }
            onClick={() => router.push(`/processos/detalhe?id=${encodeURIComponent(grupo.processoId)}`)}
          >
            Abrir Processo
          </Button>
        </div>
      </header>

      {montando && (
        <div className="mt-4">
          <JuntadaDoProcesso
            processoId={grupo.processoId}
            solicitados={grupo.documentos.map((documento) => documento.tipo)}
            gerados={grupo.documentos}
            onFechar={() => setMontando(false)}
          />
        </div>
      )}

      <ul className="m-0 mt-3 flex list-none flex-col p-0">
        {grupo.documentos.map((documento) => (
          <li
            key={documento.id}
            // No celular, duas linhas: o nome com Abrir, e a data com os arquivos. O tipo já está no nome.
            className="grid grid-cols-[1fr_auto] items-center gap-x-3 border-t border-border-soft py-2 first:border-t-0 xs:grid-cols-[auto_1fr_auto_auto] xs:py-2.5"
          >
            <span className="row-span-2 hidden xs:block">
              <DocPill status={documento.tipo} classes={CATALOGO[documento.tipo].chip} nome={CATALOGO[documento.tipo].titulo} />
            </span>
            <span className="min-w-0 text-base font-semibold text-text-1">
              {CATALOGO[documento.tipo].titulo}
              <span className="ml-2 font-mono text-xs font-normal text-text-muted">{rotuloDaVersao(documento.versao)}</span>
            </span>
            <span className="col-start-1 row-start-2 text-xs text-text-muted xs:col-start-2">
              Gerado em {formatDataHora(documento.geradoEm)}
            </span>
            <span className="col-start-2 row-start-2 justify-self-end xs:col-start-3 xs:row-span-2 xs:row-start-1">
              <BaixarArquivos documento={documento} />
            </span>
            <span className="col-start-2 row-start-1 justify-self-end xs:col-start-4 xs:row-span-2">
              <Button
                size="sm"
                variant="ghost"
                icon={<IconArrowRight size={13} />}
                onClick={() => router.push(rotaDoDocumentoGerado(documento.processoId, documento.tipo))}
              >
                Abrir
              </Button>
            </span>
          </li>
        ))}
      </ul>

      {juntadas.length > 0 && (
        <div className="mt-3 border-t border-border-soft pt-3">
          <h3 className="m-0 mb-2 text-sm font-bold text-text-2">Juntadas Exportadas</h3>
          <JuntadasExportadas juntadas={juntadas} vazio="" />
        </div>
      )}
    </article>
  )
}

/**
 * Os documentos gerados no órgão (ADR-049 do back-end).
 *
 * <p>Duas visões do mesmo acervo: **por processo** — a padrão, porque é como
 * os documentos se usam, com a juntada e as juntadas exportadas de cada um — e
 * **todos os arquivos**, a lista corrida para achar um documento ou versão. Os
 * filtros vão no endereço, para que "os documentos do processo X" tenha link.
 * A lista sai em páginas de vinte documentos, sem dividir processo (decisão 220).
 */
export default function Documentos() {
  const router = useRouter()
  const params = useSearchParams()
  const documentos = useDocumentos()
  const juntadas = useJuntadas()
  const resumoDados = useResumoDocumentos()

  const visao: Visao = params.get("visao") === "arquivos" ? "arquivos" : "processo"
  const processoFiltrado = params.get("processo") ?? ""
  const tipoFiltrado = porSlug(params.get("tipo") ?? "") ?? null
  const versaoFiltrada = params.get("versao") ?? ""
  const juntadaAberta = params.get("juntada") === "1"
  const [busca, setBusca] = useState("")

  /** Troca um filtro no endereço, mantendo os demais. */
  const filtrar = (chave: string, valor: string | null) => {
    const novos = new URLSearchParams(params.toString())
    if (valor === null || valor === "") novos.delete(chave)
    else novos.set(chave, valor)
    novos.delete("juntada")
    const consulta = novos.toString()
    router.replace(consulta ? `/documentos?${consulta}` : "/documentos")
  }

  const todos = useMemo(() => documentos.data ?? [], [documentos.data])
  const opcoesVersao = useMemo(() => {
    const versoes = [...new Set(todos.map((d) => d.versao))].sort((a, b) => a - b)
    return [{ value: "", label: "Todas as versões" }, ...versoes.map((v) => ({ value: String(v), label: `v${v}` }))]
  }, [todos])

  const termo = busca.trim().toLowerCase()
  const docs = todos.filter(
    (d: DocumentoGerado) =>
      (processoFiltrado === "" || d.processoId === processoFiltrado) &&
      (tipoFiltrado === null || d.tipo === tipoFiltrado) &&
      (versaoFiltrada === "" || String(d.versao) === versaoFiltrada) &&
      (termo === "" ||
        (d.processoNumero ?? "").toLowerCase().includes(termo) ||
        (d.processoObjeto ?? "").toLowerCase().includes(termo)),
  )
  // Filtro ou busca nova começa da primeira página.
  const recorte = [visao, processoFiltrado, tipoFiltrado, versaoFiltrada, termo].join("|")
  const [naPagina, setNaPagina] = useState({ recorte, pagina: 1 })
  const paginasDeProcessos = emPaginasPorDocumento(agruparPorProcesso(docs), POR_PAGINA)
  const totalPaginas = visao === "processo" ? paginasDeProcessos.length : Math.ceil(docs.length / POR_PAGINA)
  const pagina = naPagina.recorte === recorte ? Math.min(naPagina.pagina, Math.max(1, totalPaginas)) : 1
  const grupos = paginasDeProcessos[pagina - 1] ?? []
  const arquivos = docs.slice((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA)
  const aVista = visao === "processo" ? grupos.reduce((soma, grupo) => soma + grupo.documentos.length, 0) : arquivos.length
  const inicioDaLista = useRef<HTMLDivElement>(null)
  const irParaPagina = (nova: number) => {
    setNaPagina({ recorte, pagina: nova })
    inicioDaLista.current?.scrollIntoView({ block: "start" })
  }
  const temFiltro = busca.trim() !== "" || tipoFiltrado !== null || versaoFiltrada !== "" || processoFiltrado !== ""
  const limparFiltros = () => {
    setBusca("")
    router.replace(visao === "arquivos" ? "/documentos?visao=arquivos" : "/documentos")
  }
  const processoDoFiltro = processoFiltrado
    ? todos.find((d) => d.processoId === processoFiltrado)?.processoNumero ?? "processo selecionado"
    : null

  const r = resumoDados.data

  return (
    <div className="w-full p-4 sm:p-5 lg:p-7">
      <TituloDaPagina titulo="Documentos Gerados" />
      {/* No celular os três números cabem numa linha, e a lista começa logo. */}
      <p className="m-0 mb-4 text-base text-text-2 xs:hidden">
        {r
          ? `${formatContagemBR(r.total)} no total, ${formatContagemBR(r.esteMes)} neste mês, ${formatContagemBR(r.ultimosSeteDias)} em 7 dias.`
          : "..."}
      </p>
      <div className="mb-6 hidden grid-cols-3 gap-3 xs:grid">
        <StatCard label="Total de Documentos" value={r ? formatContagemBR(r.total) : "..."} icon={IconFileText} tone="royal" />
        <StatCard label="Gerados este Mês" value={r ? formatContagemBR(r.esteMes) : "..."} icon={IconCalendar} tone="teal" />
        {/* O ritmo da semana, e não o espaço ocupado: esse número só serve à GovPro (§163). */}
        <StatCard label="Gerados em 7 Dias" value={r ? formatContagemBR(r.ultimosSeteDias) : "..."} icon={IconClock} tone="success" />
      </div>

      {/*
        Duas linhas: primeiro como ver e o que procurar; depois o que refinar.
        Os tipos são só os que existem no acervo — chip de tipo sem documento
        era clique que dava em lista vazia —, cada um com quantos há.
      */}
      <div className="mb-4 flex flex-col gap-3 rounded-card border border-border bg-surface px-5 py-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <div role="group" aria-label="Visão dos documentos">
            <FilterTabs
              options={[
                { key: "processo", label: "Por processo" },
                { key: "arquivos", label: "Todos os arquivos" },
              ]}
              active={visao}
              onChange={(chave) => filtrar("visao", chave === "arquivos" ? "arquivos" : null)}
            />
          </div>
          <div className="min-w-0 flex-[1_1_280px]">
            <Input
              placeholder="Buscar por número ou objeto do processo"
              ariaLabel="Buscar por processo"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
            />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t border-border-soft pt-3">
          <span className="mr-1 hidden text-xs font-semibold tracking-caps text-text-muted uppercase xs:inline">Tipo</span>
          <div role="group" aria-label="Filtrar por tipo de documento" className="flex flex-wrap gap-1.5">
            <ChipDeFiltro ativo={tipoFiltrado === null} onClick={() => filtrar("tipo", null)}>
              Todos <span className="font-mono text-2xs">{todos.length}</span>
            </ChipDeFiltro>
            {tiposNoAcervo(todos).map(({ tipo, quantidade }) => {
              const ativo = tipoFiltrado === tipo
              return (
                <ChipDeFiltro
                  key={tipo}
                  ativo={ativo}
                  titulo={CATALOGO[tipo].titulo}
                  onClick={() => filtrar("tipo", ativo ? null : CATALOGO[tipo].slug)}
                >
                  {tipo} <span className="font-mono text-2xs">{quantidade}</span>
                </ChipDeFiltro>
              )
            })}
          </div>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <div className="w-44">
              <Dropdown
                value={versaoFiltrada}
                onChange={(valor) => filtrar("versao", valor)}
                ariaLabel="Filtrar por versão"
                options={opcoesVersao}
              />
            </div>
            {temFiltro && (
              <button
                type="button"
                onClick={limparFiltros}
                className="flex cursor-pointer items-center gap-1 border-0 bg-transparent px-1 text-sm font-semibold text-royal"
              >
                <IconX size={12} />
                Limpar filtros
              </button>
            )}
          </div>
        </div>
        {processoDoFiltro && (
          <div className="flex flex-wrap items-center gap-2 text-sm text-text-3">
            Mostrando os documentos de <span className="font-mono font-semibold text-text-1">{processoDoFiltro}</span>
            <button
              type="button"
              onClick={() => filtrar("processo", null)}
              className="flex cursor-pointer items-center gap-1 rounded-sm border border-border bg-ice px-2 py-0.5 text-xs font-semibold text-royal"
            >
              <IconX size={11} />
              Ver todos os processos
            </button>
          </div>
        )}
      </div>

      <div ref={inicioDaLista} className="scroll-mt-4" />
      {documentos.isPending && (
        <div className="rounded-card border border-border bg-surface">
          <SkeletonRows rows={5} />
        </div>
      )}
      {documentos.isError && (
        <div className="rounded-card border border-border bg-surface">
          <ErrorState onRetry={() => void documentos.refetch()} />
        </div>
      )}
      {documentos.isSuccess && docs.length === 0 && (
        <div className="rounded-card border border-border bg-surface">
          <EmptyState message="Nenhum documento encontrado para os filtros selecionados" />
        </div>
      )}

      {documentos.isSuccess && docs.length > 0 && visao === "processo" && (
        <Lista como="div">
          {grupos.map((grupo) => (
            <ProcessoNoAcervo
              key={grupo.processoId}
              grupo={grupo}
              juntadas={(juntadas.data ?? []).filter((juntada) => juntada.processoId === grupo.processoId)}
              juntadaAberta={juntadaAberta && grupo.processoId === processoFiltrado}
            />
          ))}
        </Lista>
      )}

      {documentos.isSuccess && docs.length > 0 && visao === "arquivos" && (
        <div className="overflow-hidden rounded-card border border-border bg-surface">
          <div className="@container">
            <table className="w-full border-collapse">
              <thead>
                <tr className="border-b border-border bg-ice">
                  <Th>Processo</Th>
                  <Th className="hidden @lg:table-cell">Tipo</Th>
                  <Th className="hidden @4xl:table-cell">Formato</Th>
                  <Th className="hidden @2xl:table-cell">Gerado em</Th>
                  <Th className="hidden @4xl:table-cell">Tamanho</Th>
                  <Th className="hidden @lg:table-cell">
                    <span className="sr-only">Ações</span>
                  </Th>
                </tr>
              </thead>
              <tbody>
                {arquivos.map((doc, i) => (
                  <tr key={doc.id} className={`transition-colors hover:bg-ice ${i < arquivos.length - 1 ? "border-b border-ice" : ""}`}>
                    <td className="px-4 py-2.5 @lg:py-3.25">
                      <div className="text-base font-semibold text-text-1">{doc.processoObjeto}</div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-royal">{doc.processoNumero}</span>
                        <span
                          className={`rounded-sm px-1.5 py-0.5 font-mono text-2xs font-semibold ${
                            foiRetificado(doc.versao)
                              ? "bg-tint-warning-bg text-tint-warning-fg"
                              : "bg-border-soft text-slate-strong"
                          }`}
                        >
                          {rotuloDaVersao(doc.versao)}
                        </span>
                      </div>
                      {/* No cartão estreito, o tipo, a data e os botões vêm aqui, no lugar das colunas. */}
                      <div className="mt-1 flex items-center justify-between gap-2 @2xl:hidden">
                        <div className="text-xs text-text-muted">
                          <span className="@lg:hidden">{CATALOGO[doc.tipo].titulo} · </span>
                          <span className="hidden @lg:inline">Gerado em </span>
                          {formatDataHora(doc.geradoEm)}
                        </div>
                        <div className="shrink-0 @lg:hidden">
                          <AcoesDoArquivo documento={doc} />
                        </div>
                      </div>
                    </td>
                    <td className="hidden px-4 py-3.25 @lg:table-cell">
                      <DocPill status={doc.tipo} classes={CATALOGO[doc.tipo].chip} nome={CATALOGO[doc.tipo].titulo} />
                    </td>
                    <td className="hidden px-4 py-3.25 text-sm text-text-3 @4xl:table-cell">
                      {doc.arquivos.map((arquivo) => arquivo.formato).join(" + ") || "Sem arquivo"}
                    </td>
                    <td className="hidden px-4 py-3.25 text-sm whitespace-nowrap text-text-3 @2xl:table-cell">{formatDataHora(doc.geradoEm)}</td>
                    <td className="hidden px-4 py-3.25 font-mono text-sm text-text-muted @4xl:table-cell">
                      {doc.arquivos.length > 0 ? formatarBytes(totalDeBytes(doc.arquivos)) : "Sem arquivo"}
                    </td>
                    <td className="hidden px-4 py-3.25 @lg:table-cell">
                      <AcoesDoArquivo documento={doc} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {totalPaginas > 1 && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <p className="m-0 text-sm text-text-3">
            {`Exibindo ${formatContagemBR(aVista)} de ${formatContagemBR(docs.length)} documentos`}
          </p>
          <Paginacao pagina={pagina} totalPaginas={totalPaginas} onPagina={irParaPagina} />
        </div>
      )}

      <div className="on-dark mt-5 flex flex-wrap items-center gap-5 rounded-card px-7 py-6 gradient-hero">
        <div className="flex-[1_1_260px]">
          <h3 className="m-0 mb-1.5 font-display text-md font-extrabold text-on-dark">Gerar Novo Documento</h3>
          <p className="m-0 text-base text-on-dark-60">
            Os documentos são elaborados no processo. Abra um processo para elaborar e gerar os documentos dele.
          </p>
        </div>
        <button
          type="button"
          onClick={() => router.push("/processos")}
          className="flex cursor-pointer items-center gap-2 rounded-lg border-0 bg-royal px-6 py-2.75 text-md font-bold whitespace-nowrap text-surface"
        >
          <IconPlus size={14} strokeWidth={2.5} />
          Selecionar Processo
        </button>
      </div>
    </div>
  )
}
