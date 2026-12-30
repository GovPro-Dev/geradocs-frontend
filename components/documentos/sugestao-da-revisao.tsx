"use client"

import { useRef, useState } from "react"

import { Button, InfoBanner, Tag } from "@/components/ui"
import { IaTrabalhando } from "@/components/shared/ia-magica"
import { compararRevisao } from "@/lib/documentos/revisao"
import type { ApoioDaSugestao } from "@/lib/dominio/apoio-da-revisao"
import { rotuloDoItem } from "@/lib/dominio/atender-apontamentos"
import { avisoDasTabelas } from "@/lib/dominio/tabela"
import type { ApontamentoDoDocumento } from "@/lib/types"

/** O que a revisão com IA propõe para uma seção, à espera de quem assina (§87). */
export interface Sugestao {
  secaoId: string
  titulo: string
  atual: string
  sugerido: string
  /** O que a IA leu das outras seções ao escrever esta (§199). */
  apoio: ApoioDaSugestao
  /** A proposta que o servidor da API registra ao atender apontamentos: aceitar a sugestão é aceitá-la (ADR-066). */
  propostaId?: string
  /** No modo "atender apontamentos" (ADR-116 do back-end): os itens atendidos. */
  atendidos?: { trocados: string[]; porIa: string[] }
  /** Os documentos incorporados que a IA consultou para esta sugestão (§159). */
  consultados?: string[]
  /** As seções em que a IA se apoiou, deste documento e dos outros. */
  lidas?: string[]
  /** O que faltou à IA para escrever (§199). */
  ausentes?: string[]
  /** Os avisos que pedem conferência antes de aceitar, e os demais (§199). */
  aConferir?: string[]
  avisos?: string[]
}

/** Uma sugestão marcada sobre o texto da seção, com o que conferir antes de aceitar. Nada aqui trava. */
export function SugestaoNaTela({
  sugestao,
  itens,
  abertos,
  desatualizada,
  refazendo,
  onAceitar,
  onDescartar,
  onRefazer,
  onAtender,
}: {
  sugestao: Sugestao
  itens: ApontamentoDoDocumento[]
  /** Quantos apontamentos abertos da seção esta sugestão não atende. */
  abertos: number
  /** Por que ela pode repetir o que o documento já não diz. Nulo quando está em dia. */
  desatualizada: string | null
  refazendo: boolean
  onAceitar: () => void
  onDescartar: () => void
  onRefazer: () => void
  /** Ausente quando nenhum dos abertos pode ser atendido daqui. */
  onAtender: (() => void) | undefined
}) {
  const quadro = useRef<HTMLElement>(null)
  // O botão clicado dá lugar ao andamento: o foco fica na sugestão.
  const refazer = () => {
    quadro.current?.focus({ preventScroll: true })
    onRefazer()
  }
  const atender = () => {
    quadro.current?.focus({ preventScroll: true })
    onAtender?.()
  }
  const tabelas = avisoDasTabelas(sugestao.atual, sugestao.sugerido)
  return (
    <article ref={quadro} tabIndex={-1} className="flex animate-ia-surgir flex-col gap-2.5 border-t border-border-soft pt-3">
      <div className="flex flex-wrap items-center gap-2">
        <h4 className="m-0 text-sm font-semibold text-text-1">{sugestao.titulo}</h4>
        {desatualizada && <Tag tone="warning">Desatualizada</Tag>}
      </div>
      {refazendo ? (
        <IaTrabalhando rotulo={`Refazendo: ${sugestao.titulo}`} />
      ) : (
        <>
          {desatualizada && (
            <div className="flex flex-wrap items-center gap-2 text-sm text-text-2">
              <span>{desatualizada}</span>
              <Button size="sm" variant="secondary" onClick={refazer}>
                Refazer <span className="sr-only">{sugestao.titulo}</span>
              </Button>
            </div>
          )}
          {abertos > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-sm text-text-2">
              <span>
                {abertos === 1 ? "1 apontamento aberto" : `${abertos} apontamentos abertos`} nesta seção, que esta revisão
                não atende.{onAtender ? "" : " Atenda no editor."}
              </span>
              {onAtender && (
                <Button size="sm" variant="secondary" onClick={atender}>
                  Atender Apontamentos <span className="sr-only">em {sugestao.titulo}</span>
                </Button>
              )}
            </div>
          )}
        </>
      )}
      {sugestao.atendidos && <ItensAtendidos atendidos={sugestao.atendidos} itens={itens} />}
      {sugestao.consultados && <Linha rotulo="Consultou" itens={sugestao.consultados} />}
      <Linha rotulo="A IA leu" itens={sugestao.lidas} maximo={3} />
      {/* A tabela que a IA mexeu é o erro que não pode passar despercebido (§101). */}
      {tabelas && <InfoBanner tone="warning">{tabelas}</InfoBanner>}
      {sugestao.aConferir?.map((aviso) => (
        <InfoBanner key={aviso} tone="warning">
          {aviso}
        </InfoBanner>
      ))}
      <Linha rotulo="Informações ausentes" itens={sugestao.ausentes} maximo={3} />
      <Linha rotulo="Avisos" itens={sugestao.avisos} maximo={3} />
      <p className="m-0 whitespace-pre-line text-sm leading-relaxed text-text-2">
        {compararRevisao(sugestao.atual, sugestao.sugerido).map((trecho, i) =>
          trecho.tipo === "igual" ? (
            <span key={i}>{trecho.texto}</span>
          ) : trecho.tipo === "removido" ? (
            <del key={i} className="bg-tint-danger-bg text-tint-danger-fg">
              <span className="sr-only">Removido: </span>
              {trecho.texto}
            </del>
          ) : (
            <ins key={i} className="bg-tint-success-bg text-tint-success-fg no-underline">
              <span className="sr-only">Incluído: </span>
              {trecho.texto}
            </ins>
          ),
        )}
      </p>
      {!refazendo && (
        <span className="flex gap-2">
          <Button size="sm" onClick={onAceitar}>
            Aceitar
          </Button>
          <Button size="sm" variant="ghost" onClick={onDescartar}>
            Descartar
          </Button>
        </span>
      )}
    </article>
  )
}

/** Uma lista em texto corrido, numa linha só. Acima do máximo, o resto abre no lugar. */
function Linha({ rotulo, itens = [], maximo = Infinity }: { rotulo: string; itens?: string[]; maximo?: number }) {
  const [todos, setTodos] = useState(false)
  if (itens.length === 0) return null
  const restam = todos ? 0 : itens.length - maximo
  return (
    <p className="m-0 text-xs text-text-3">
      <span className="font-semibold">{rotulo}:</span> {(restam > 0 ? itens.slice(0, maximo) : itens).join("; ")}
      {restam > 0 && (
        <>
          {" "}
          <button
            type="button"
            onClick={() => setTodos(true)}
            className="cursor-pointer border-0 bg-transparent p-0 font-semibold text-royal"
          >
            Ver mais {restam} <span className="sr-only">em {rotulo}</span>
          </button>
        </>
      )}
    </p>
  )
}

/** Os itens que a sugestão atende: os trocados pelo "onde se lê" e os da IA. */
function ItensAtendidos({
  atendidos,
  itens,
}: {
  atendidos: { trocados: string[]; porIa: string[] }
  itens: ApontamentoDoDocumento[]
}) {
  const linha = (rotulo: string, ids: string[]) => {
    const dos = itens.filter((item) => ids.includes(item.apontamento.id))
    return dos.length === 0 ? null : (
      <li>
        {rotulo}: {dos.map(rotuloDoItem).join("; ")}
      </li>
    )
  }
  return (
    <ul className="m-0 flex list-disc flex-col gap-0.5 pl-5 text-xs text-text-3">
      {linha("Trocado pelo Onde se Lê", atendidos.trocados)}
      {linha("Atendido pela IA", atendidos.porIa)}
    </ul>
  )
}
