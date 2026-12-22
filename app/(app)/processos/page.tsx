"use client"

import { useRouter } from "next/navigation"
import { useState } from "react"

import { Button, FilterTabs, SearchInput, StatusBadge, Tag } from "@/components/ui"
import { ProgressoDosObrigatorios } from "@/components/processos/progresso-dos-obrigatorios"
import { rotuloDaModalidade } from "@/lib/dominio"
import { IconDownload, IconFilter, IconFolder } from "@/components/ui/icons"
import { EmptyState, ErrorState, SkeletonRows } from "@/components/shared/estados"
import { Th } from "@/components/shared/tabela"
import { useToast } from "@/components/shared/providers"
import { ApontamentosAbertos } from "@/components/processos/apontamentos-abertos"
import { ArquivamentoSugerido } from "@/components/processos/arquivamento-sugerido"
import { useProcessos } from "@/lib/api/hooks"
import { formatBRL } from "@/lib/format"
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

export default function Processos() {
  const router = useRouter()
  const showToast = useToast()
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

  return (
    <div className="p-4 sm:p-5 lg:p-7">
      {/* Filtros */}
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <SearchInput
          grow
          placeholder="Buscar por título ou número..."
          value={busca}
          onChange={(e) => {
            setBusca(e.target.value)
            setPagina(1)
          }}
          tone="surface"
        />

        <FilterTabs
          options={statusFilters}
          active={activeFilter}
          onChange={(key) => {
            setActiveFilter(key)
            setPagina(1)
          }}
        />

        <div className="ml-auto flex flex-wrap gap-2">
          {/* O processo aberto antes, no órgão, entra pelo mesmo assistente (ADR-103 do back-end). */}
          <Button
            variant="secondary"
            icon={<IconFolder size={14} />}
            onClick={() => router.push("/processos/incorporar")}
          >
            Incorporar Processo
          </Button>
          <Button
            variant="secondary"
            icon={<IconFilter size={14} />}
            onClick={() => showToast("Filtros avançados ficarão disponíveis na integração com o backend.")}
          >
            Filtros
          </Button>
          <Button
            variant="secondary"
            icon={<IconDownload size={14} />}
            onClick={() => showToast("Exportação da lista disponível na integração com o backend.")}
          >
            Exportar
          </Button>
        </div>
      </div>

      {/* Tabela */}
      <div className="overflow-hidden rounded-card border border-border bg-surface">
        {processos.isPending && <SkeletonRows rows={8} />}
        {processos.isError && <ErrorState onRetry={() => void processos.refetch()} />}

        {processos.isSuccess && itens.length > 0 && (
          <div className="overflow-x-auto">
            {/* 780px: a largura mínima caiu com a coluna do ícone e o
                identificador que saíram. Manter 880 forçaria rolagem horizontal
                por causa de espaço que já não é ocupado. */}
            <table className="w-full min-w-[780px] border-collapse">
              <thead>
                <tr className="border-b border-border bg-ice">
                  {["Processo / Objeto", "Secretaria", "Modalidade", "Valor Est.", "Documentos", "Responsável", "Status"].map((h) => (
                    <Th key={h}>{h}</Th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {itens.map((p, i) => (
                  <tr
                    key={p.id}
                    onClick={() => router.push(`/processos/detalhe?id=${encodeURIComponent(p.id)}`)}
                    className={`cursor-pointer transition-colors hover:bg-ice ${i < itens.length - 1 ? "border-b border-ice" : ""}`}
                  >
                    <td className="px-4 py-3.5">
                      {/*
                        A linha inteira abre o processo, e o objeto é um botão de
                        verdade: sem ele, quem navega por teclado não teria como
                        chegar aqui — `<tr>` não recebe foco. Sem `onClick`
                        próprio, porque o clique (inclusive o do Enter) sobe para
                        a linha, que trata; um handler aqui navegaria duas vezes.
                      */}
                      <button
                        type="button"
                        className="max-w-65 cursor-pointer border-0 bg-transparent p-0 text-left text-base font-semibold break-words text-text-1"
                      >
                        {p.objeto}
                      </button>
                      {/* O número do processo administrativo, que é como o
                          servidor se refere a ele fora da plataforma. */}
                      <div className="mt-0.75 flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-xs text-text-muted">{p.numero}</span>
                        {/* Aberto antes, no órgão, e trazido para cá (ADR-103 do back-end). */}
                        {p.incorporacao && <Tag tone="neutral">Incorporado</Tag>}
                      </div>
                    </td>
                    <td className="max-w-40 px-4 py-3.5 text-sm text-text-3">{p.secretaria}</td>
                    <td className="px-4 py-3.5">
                      <Tag tone="info">{rotuloDaModalidade(p.modalidade, p.formaDaDispensa)}</Tag>
                    </td>
                    <td className="px-4 py-3.5 font-mono text-base font-semibold whitespace-nowrap text-petroleum">
                      {formatBRL(p.valorEstimado)}
                    </td>
                    <td className="px-4 py-3.5">
                      {/* Os obrigatórios da modalidade, e não ETP e TR fixos:
                          Leilão não tem TR, e a Dispensa direta não tem ETP. */}
                      <ProgressoDosObrigatorios processo={p} barra larguraToda />
                    </td>
                    <td className="px-4 py-3.5 text-sm text-text-3">{p.responsavel}</td>
                    <td className="px-4 py-3.5">
                      <div className="flex flex-col items-start gap-1">
                        <StatusBadge status={p.status} size="sm" />
                        <ApontamentosAbertos processo={p} />
                        <ArquivamentoSugerido processo={p} />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {processos.isSuccess && itens.length === 0 && <EmptyState message="Nenhum processo encontrado" />}

        {processos.isSuccess && (
          <div className="flex items-center justify-between border-t border-border-soft px-4 py-3">
            <span className="text-sm text-text-muted">
              Exibindo {itens.length} de {processos.data.total} processos
            </span>
            <div className="flex gap-1.5">
              {Array.from({ length: processos.data.totalPaginas }, (_, i) => i + 1).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPagina(p)}
                  className={`size-7.5 cursor-pointer rounded-sm border border-border text-base font-semibold ${
                    p === pagina ? "bg-navy text-surface" : "bg-surface text-text-3"
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
