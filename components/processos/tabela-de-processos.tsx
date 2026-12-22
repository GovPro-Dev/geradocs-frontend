import { StatusBadge, Tag } from "@/components/ui"
import { EmptyState } from "@/components/shared/estados"
import { Th } from "@/components/shared/tabela"
import { ProgressoDosObrigatorios } from "@/components/processos/progresso-dos-obrigatorios"
import { avisosDaSituacao, rotuloDaModalidade, type TomDoAviso } from "@/lib/dominio"
import { formatBRL, formatData, formatDataHora } from "@/lib/format"
import type { Processo } from "@/lib/types"

/**
 * As colunas aparecem pela largura do cartão, e não da janela: com o menu
 * lateral aberto, a mesma janela deixa menos espaço para a tabela. Cada uma só
 * entra quando o objeto ainda fica com uns 330px, e a tabela nunca rola na
 * horizontal. Enquanto Status, Documentos e Modalidade e Valor não têm coluna,
 * vêm dentro da célula do processo.
 */
const COLUNA = {
  status: "hidden @lg:table-cell",
  documentos: "hidden @2xl:table-cell",
  responsavel: "hidden @4xl:table-cell",
  // 960px, e não os 1.024 do @5xl: a 1280px de janela, com o menu, o cartão
  // tem 982px e as cinco colunas já cabem com o objeto em uns 330px.
  movimentacao: "hidden @min-[60rem]:table-cell",
  // A última a entrar: a modalidade e o valor identificam o processo, mas não
  // dizem em que pé ele está. Entra a partir de 1.216px de cartão (janela de
  // 1536px), para o objeto não cair abaixo de uns 330px.
  modalidadeEValor: "hidden @min-[76rem]:table-cell",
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
 * A lista de processos, da movimentação mais recente para a mais antiga, que é
 * a ordem em que o servidor a devolve com qualquer busca ou filtro: qual é, de
 * que modalidade e valor, em que fase está, quanto falta, com quem está e
 * quando mexeram nele.
 *
 * É a tabela do antigo painel (§162) com a modalidade e o valor da antiga lista
 * de processos, desde que as duas telas viraram uma (§163).
 */
export function TabelaDeProcessos({
  processos,
  vazio,
  onAbrir,
}: {
  processos: Processo[]
  /** O que dizer quando não há processo: nada cadastrado, ou nada para a busca. */
  vazio: string
  onAbrir: (id: string) => void
}) {
  if (processos.length === 0) return <EmptyState message={vazio} />
  return (
    <div className="@container">
      <table className="w-full border-collapse">
        <thead>
          <tr className="bg-ice">
            <Th className="border-b border-border-soft">Processo</Th>
            <Th className={`border-b border-border-soft ${COLUNA.modalidadeEValor}`}>Modalidade e Valor</Th>
            <Th className={`border-b border-border-soft ${COLUNA.status}`}>Status</Th>
            <Th className={`border-b border-border-soft ${COLUNA.documentos}`}>Documentos</Th>
            <Th className={`border-b border-border-soft ${COLUNA.responsavel}`}>Responsável</Th>
            <Th className={`border-b border-border-soft ${COLUNA.movimentacao}`}>Movimentação</Th>
          </tr>
        </thead>
        <tbody>
          {processos.map((p, i) => {
            const modalidade = rotuloDaModalidade(p.modalidade, p.formaDaDispensa)
            return (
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
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-text-muted">
                    <span>
                      <span className="font-mono">{p.numero}</span>
                      {p.secretaria && ` · ${p.secretaria}`}
                    </span>
                    {/* Aberto antes, no órgão, e trazido para cá (ADR-103 do back-end). */}
                    {p.incorporacao && <Tag tone="neutral">Incorporado</Tag>}
                  </div>
                  <div className="mt-1 text-xs text-text-3 @min-[76rem]:hidden" data-no-lugar-de="modalidade-e-valor">
                    {modalidade} · <span className="font-mono font-semibold text-petroleum">{formatBRL(p.valorEstimado)}</span>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 @lg:hidden" data-no-lugar-de="status">
                    <Situacao processo={p} />
                  </div>
                  <div className="mt-2 @2xl:hidden" data-no-lugar-de="documentos">
                    <ProgressoDosObrigatorios processo={p} barra larguraToda />
                  </div>
                </td>
                <td className={`px-4 py-3.25 ${COLUNA.modalidadeEValor}`}>
                  <div className="flex flex-col items-start gap-1">
                    <Tag tone="info">{modalidade}</Tag>
                    <span className="font-mono text-sm font-semibold whitespace-nowrap text-petroleum">
                      {formatBRL(p.valorEstimado)}
                    </span>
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
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
