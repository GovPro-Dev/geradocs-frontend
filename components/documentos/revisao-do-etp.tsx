"use client"

import { useId, useState } from "react"

import { Button, InfoBanner, Input, Tag } from "@/components/ui"
import { IconSparkles } from "@/components/ui/icons"
import { IaTrabalhando } from "@/components/shared/ia-magica"
import { Lista } from "@/components/shared/lista"
import { useToast } from "@/components/shared/providers"
import { acompanharIa } from "@/lib/api/acompanhar-ia"
import {
  useAfastarApontamentoDaRevisao,
  useEstadoDaIa,
  useProcesso,
  useRevisaoDoDocumento,
  useRevisarDocumento,
  type EstadoDaIa,
} from "@/lib/api/hooks"
import { ehLimiteDaIa } from "@/lib/api/limite-da-ia"
import type { ApontamentoDaRevisao, DocumentoRevisavel, GravidadeDoApontamento } from "@/lib/api/revisao-do-etp-client"
import { formatDataHora } from "@/lib/format"
import type { SecaoDocumento } from "@/lib/types"

const GRAVIDADE: Record<GravidadeDoApontamento, { rotulo: string; tom: "danger" | "warning" | "neutral" }> = {
  CRITICAL: { rotulo: "Crítico", tom: "danger" },
  HIGH: { rotulo: "Alto", tom: "warning" },
  MODERATE: { rotulo: "Moderado", tom: "neutral" },
  LOW: { rotulo: "Baixo", tom: "neutral" },
}

const MOTIVO_DA_IA: Record<EstadoDaIa, string | null> = {
  verificando: "Verificando a IA...",
  "sem-modelo": "Nenhum modelo de IA configurado nesta instalação.",
  "sem-teto": "A IA não está liberada para esta entidade. Fale com o administrador da plataforma.",
  disponivel: null,
}

const COM_ARTIGO: Record<DocumentoRevisavel, string> = {
  ETP: "o ETP",
  TR: "o TR",
  Edital: "o Edital",
  Aviso: "o Aviso",
  Contrato: "o Contrato",
}

/**
 * A revisão do documento inteiro, na etapa final (decisões 205 e 213; ADR-196 e ADR-224 do back-end).
 *
 * <p>A IA aponta e não reescreve. No ETP, o apontamento crítico em aberto segura a aprovação da seção; nos outros, só
 * avisa. O servidor sempre pode afastá-lo com o motivo.
 */
export function RevisaoDoDocumento({
  processoId,
  tipo,
  secoes,
  onAbrirSecao,
}: {
  processoId: string
  tipo: DocumentoRevisavel
  secoes: SecaoDocumento[]
  onAbrirSecao: (secaoId: string) => void
}) {
  const showToast = useToast()
  const id = useId()
  const estadoDaIa = useEstadoDaIa()
  const encerrado = useProcesso(processoId).data?.encerradoEm != null
  const consulta = useRevisaoDoDocumento(processoId, tipo)
  const revisar = useRevisarDocumento(processoId, tipo)
  const revisao = consulta.data
  const temTexto = secoes.some((secao) => secao.conteudo.trim() !== "")
  const motivo = encerrado
    ? "O processo está encerrado."
    : (MOTIVO_DA_IA[estadoDaIa] ?? (temTexto ? null : "Nenhuma seção escrita."))
  const titulos = new Map(secoes.map((secao) => [secao.id, secao.titulo]))
  const abertos = revisao?.apontamentos.filter((item) => item.situacao === "OPEN") ?? []
  const demais = revisao?.apontamentos.filter((item) => item.situacao !== "OPEN") ?? []
  const mudou = demais.some((item) => item.situacao === "TEXT_CHANGED") || revisao?.secoes.some((secao) => secao.alterada)

  const pedir = () =>
    void acompanharIa(() => revisar.mutateAsync()).catch((erro: Error) => {
      // O limite do plano abre o aviso próprio (ADR 109).
      if (!ehLimiteDaIa(erro)) showToast(erro.message || `Não foi possível revisar ${COM_ARTIGO[tipo]}.`)
    })

  return (
    <section aria-labelledby={`${id}-titulo`} className="flex flex-col gap-3 rounded-card border border-border bg-surface p-4">
      <div className="flex flex-wrap items-start justify-between gap-2.5">
        <div className="min-w-0 flex-1 basis-64">
          <h3 id={`${id}-titulo`} className="m-0 font-display text-md font-bold text-text-1">
            Revisão d{COM_ARTIGO[tipo]} com IA
          </h3>
          <p className="m-0 mt-1 text-sm text-text-3">
            Lê as seções salvas de uma vez e aponta contradição entre elas e trecho sem base. Nada muda no texto.
          </p>
        </div>
        <span className="flex flex-wrap items-center gap-2">
          {motivo && (
            <span id={`${id}-motivo`} className="text-xs text-text-muted">
              {motivo}
            </span>
          )}
          <Button
            size="sm"
            variant="secondary"
            icon={<IconSparkles size={13} />}
            disabled={motivo !== null || revisar.isPending}
            ariaDescribedBy={motivo ? `${id}-motivo` : undefined}
            onClick={pedir}
          >
            {revisao?.revisadoEm ? "Revisar de Novo" : `Revisar ${COM_ARTIGO[tipo]}`}
          </Button>
        </span>
      </div>

      {revisar.isPending && <IaTrabalhando rotulo={`Lendo ${COM_ARTIGO[tipo]} inteiro`} />}
      {consulta.isError && (
        <p role="alert" className="m-0 text-sm text-danger">
          Não foi possível carregar a última revisão. Recarregue a página.
        </p>
      )}

      {revisao?.revisadoEm && (
        <>
          <p role="status" className="m-0 text-sm text-text-2">
            <strong>{abertos.length}</strong> {abertos.length === 1 ? "apontamento em aberto" : "apontamentos em aberto"} ·
            revisado em {formatDataHora(revisao.revisadoEm)}
          </p>
          {mudou && (
            <InfoBanner tone="info">O texto mudou depois desta revisão. Revise de novo antes de concluir.</InfoBanner>
          )}
          {[...abertos, ...demais].length > 0 && (
            <Lista como="div" dentro>
              {[...abertos, ...demais].map((apontamento) => (
                <Apontamento
                  key={apontamento.id}
                  processoId={processoId}
                  tipo={tipo}
                  apontamento={apontamento}
                  titulos={titulos}
                  encerrado={encerrado}
                  onAbrirSecao={onAbrirSecao}
                />
              ))}
            </Lista>
          )}
          {revisao.secoes.length > 0 && (
            <details className="text-sm text-text-2">
              <summary className="cursor-pointer font-semibold text-text-1">
                O Que Foi Verificado nas Seções sem Apontamento
              </summary>
              <ul className="m-0 mt-2 flex list-disc flex-col gap-1 pl-5">
                {revisao.secoes.map((secao) => (
                  <li key={secao.id}>
                    <strong>{secao.titulo}:</strong>{" "}
                    {secao.alterada
                      ? "o texto mudou depois da revisão."
                      : (secao.verificado ?? "a IA não disse o que verificou. Confira esta seção.")}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
    </section>
  )
}

function Apontamento({
  processoId,
  tipo,
  apontamento,
  titulos,
  encerrado,
  onAbrirSecao,
}: {
  processoId: string
  tipo: DocumentoRevisavel
  apontamento: ApontamentoDaRevisao
  titulos: Map<string, string>
  encerrado: boolean
  onAbrirSecao: (secaoId: string) => void
}) {
  const showToast = useToast()
  const id = useId()
  const afastar = useAfastarApontamentoDaRevisao(processoId, tipo)
  const [motivo, setMotivo] = useState<string | null>(null)
  const { rotulo, tom } = GRAVIDADE[apontamento.gravidade]
  const aberto = apontamento.situacao === "OPEN"
  const titulo = (secaoId: string) => titulos.get(secaoId) ?? `Seção ${secaoId}`

  const decidir = (justificativa?: string) =>
    afastar.mutate(
      { id: apontamento.id, motivo: justificativa },
      {
        onSuccess: () => setMotivo(null),
        onError: (erro) => showToast(erro.message || "Não foi possível registrar a decisão."),
      },
    )

  return (
    <article aria-labelledby={`${id}-titulo`} className="flex flex-col gap-1.5 px-3 py-3 text-sm text-text-2">
      <div className="flex flex-wrap items-center gap-2">
        <h4 id={`${id}-titulo`} className="m-0 text-sm font-semibold text-text-1">
          {titulo(apontamento.secaoId)}
        </h4>
        {aberto && <Tag tone={tom}>{rotulo}</Tag>}
        {apontamento.situacao === "DISMISSED" && <Tag tone="neutral">Afastado</Tag>}
        {apontamento.situacao === "TEXT_CHANGED" && <Tag tone="neutral">Texto Alterado</Tag>}
      </div>
      <p className="m-0 wrap-anywhere">{apontamento.problema}</p>
      <p className="m-0 text-xs wrap-anywhere text-text-muted">&ldquo;{apontamento.trecho}&rdquo;</p>
      {apontamento.porQue && <p className="m-0 wrap-anywhere">Por que importa: {apontamento.porQue}</p>}
      {apontamento.correcao && (
        <p className="m-0 wrap-anywhere">
          <strong>O que fazer:</strong> {apontamento.correcao}
        </p>
      )}
      {apontamento.afetadas.length > 0 && (
        <p className="m-0 text-xs text-text-3">Também envolve: {apontamento.afetadas.map(titulo).join(", ")}.</p>
      )}
      {apontamento.motivo && (
        <p className="m-0 text-xs wrap-anywhere text-text-3">Motivo do afastamento: {apontamento.motivo}</p>
      )}
      {motivo === null ? (
        <span className="mt-1 flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" onClick={() => onAbrirSecao(apontamento.secaoId)}>
            Abrir Seção
          </Button>
          {aberto && !encerrado && (
            <Button size="sm" variant="ghost" onClick={() => setMotivo("")}>
              Não Se Aplica
            </Button>
          )}
          {apontamento.situacao === "DISMISSED" && !encerrado && (
            <Button size="sm" variant="ghost" disabled={afastar.isPending} onClick={() => decidir()}>
              Reabrir Apontamento
            </Button>
          )}
        </span>
      ) : (
        <form
          className="mt-1 flex flex-wrap items-end gap-2"
          onSubmit={(evento) => {
            evento.preventDefault()
            if (motivo.trim()) decidir(motivo.trim())
          }}
        >
          <label htmlFor={`${id}-motivo`} className="flex min-w-0 flex-[1_1_260px] flex-col gap-1 text-xs text-text-3">
            Por que não se aplica
            <Input
              id={`${id}-motivo`}
              value={motivo}
              onChange={(evento) => setMotivo(evento.target.value.slice(0, 500))}
            />
          </label>
          <Button
            size="sm"
            type="submit"
            disabled={afastar.isPending || !motivo.trim()}
            ariaDescribedBy={`${id}-ajuda`}
          >
            Afastar Apontamento
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setMotivo(null)}>
            Cancelar
          </Button>
          <p id={`${id}-ajuda`} className="m-0 w-full text-xs text-text-muted">
            Escreva o motivo. Ele fica registrado na trilha do processo.
          </p>
        </form>
      )}
    </article>
  )
}
