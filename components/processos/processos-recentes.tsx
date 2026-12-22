import { StatusBadge } from "@/components/ui"
import { EmptyState } from "@/components/shared/estados"
import { Th } from "@/components/shared/tabela"
import { ProgressoDosObrigatorios } from "@/components/processos/progresso-dos-obrigatorios"
import { avisosDaSituacao, type TomDoAviso } from "@/lib/dominio"
import { formatData, formatDataHora } from "@/lib/format"
import type { Processo } from "@/lib/types"

/**
 * As colunas aparecem pela largura do cartão, e não da janela: com o menu
 * lateral aberto, a mesma janela deixa menos espaço para a tabela. Cada uma só
 * entra quando o objeto ainda fica com uns 330px, e a tabela nunca rola na
 * horizontal. Enquanto Status e Documentos não têm coluna, vêm dentro da
 * célula do processo.
 */
const COLUNA = {
  status: "hidden @lg:table-cell",
  documentos: "hidden @2xl:table-cell",
  responsavel: "hidden @4xl:table-cell",
  // 960px, e não os 1.024 do @5xl: a 1280px de janela, com o menu, o cartão
  // tem 982px e as cinco colunas já cabem com o objeto em uns 330px.
  movimentacao: "hidden @min-[60rem]:table-cell",
} as const

/** As cores dos selos de mesmo nome, no texto: o que pede ação em negrito. */
const COR_DO_AVISO: Record<TomDoAviso, string> = {
  apontamento: "font-semibold text-tint-warning-fg",
  condiciona: "font-semibold text-tint-violet-fg",
  sugerido: "font-semibold text-tint-danger-fg",
  saneamento: "font-semibold text-tint-warning-fg",
  encerrado: "font-medium text-text-muted",
}

/**
 * A fase do processo no selo e, em texto pequeno e sem selo, o que pede
 * atenção nele: o status se destaca, e o resto não pesa como ele.
 */
function Situacao({ processo }: { processo: Processo }) {
  return (
    <>
      <StatusBadge status={processo.status} size="sm" />
      {avisosDaSituacao(processo).map((aviso) => (
        <span key={aviso.tom} title={aviso.dica} className={`text-xs ${COR_DO_AVISO[aviso.tom]}`}>
          <span className="whitespace-nowrap">{aviso.texto}</span>
          {aviso.complemento && <> <span className="whitespace-nowrap">{aviso.complemento}</span></>}
        </span>
      ))}
    </>
  )
}

/**
 * Os processos com a movimentação mais recente, para retomar o trabalho:
 * qual é, em que fase está, quanto falta, com quem está e quando mexeram nele.
 * O valor e a modalidade ficam na lista de processos e na capa.
 */
export function ProcessosRecentes({
  processos,
  onAbrir,
}: {
  processos: Processo[]
  onAbrir: (id: string) => void
}) {
  if (processos.length === 0) return <EmptyState message="Nenhum processo movimentado ainda" />
  return (
    <div className="@container">
      <table className="w-full border-collapse">
        <thead>
          <tr className="bg-ice">
            <Th className="border-b border-border-soft">Processo</Th>
            <Th className={`border-b border-border-soft ${COLUNA.status}`}>Status</Th>
            <Th className={`border-b border-border-soft ${COLUNA.documentos}`}>Documentos</Th>
            <Th className={`border-b border-border-soft ${COLUNA.responsavel}`}>Responsável</Th>
            <Th className={`border-b border-border-soft ${COLUNA.movimentacao}`}>Movimentação</Th>
          </tr>
        </thead>
        <tbody>
          {processos.map((p, i) => (
            <tr
              key={p.id}
              onClick={() => onAbrir(p.id)}
              className={`cursor-pointer transition-colors hover:bg-ice ${i < processos.length - 1 ? "border-b border-ice" : ""}`}
            >
              <td className="px-4 py-3.25">
                {/*
                  O objeto é um botão para quem navega pelo teclado: `<tr>` não
                  recebe foco. Sem `onClick` próprio, o clique sobe para a linha.
                  Duas linhas bastam para reconhecer o processo; o texto inteiro
                  fica na dica e continua no DOM para o leitor de tela.
                */}
                <button
                  type="button"
                  title={p.objeto}
                  className="block cursor-pointer border-0 bg-transparent p-0 text-left text-base font-semibold text-text-1"
                >
                  <span className="line-clamp-2 break-words">{p.objeto}</span>
                </button>
                <div className="mt-0.5 text-xs text-text-muted">
                  <span className="font-mono">{p.numero}</span>
                  {p.secretaria && ` · ${p.secretaria}`}
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 @lg:hidden" data-no-lugar-de="status">
                  <Situacao processo={p} />
                </div>
                <div className="mt-2 @2xl:hidden" data-no-lugar-de="documentos">
                  <ProgressoDosObrigatorios processo={p} barra larguraToda />
                </div>
              </td>
              <td className={`px-4 py-3.25 ${COLUNA.status}`}>
                <div className="flex flex-col items-start gap-1">
                  <Situacao processo={p} />
                </div>
              </td>
              <td className={`px-4 py-3.25 ${COLUNA.documentos}`}>
                <ProgressoDosObrigatorios processo={p} barra larguraToda />
              </td>
              <td className={`max-w-40 px-4 py-3.25 text-sm text-text-3 ${COLUNA.responsavel}`}>{p.responsavel}</td>
              <td
                className={`px-4 py-3.25 text-sm whitespace-nowrap text-text-muted ${COLUNA.movimentacao}`}
                title={formatDataHora(p.ultimaMovimentacaoEm)}
              >
                {formatData(p.ultimaMovimentacaoEm)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
