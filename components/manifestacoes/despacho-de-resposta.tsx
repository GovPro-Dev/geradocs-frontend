"use client"

import { useId, useState } from "react"

import { Button, InfoBanner, Tag, Textarea } from "@/components/ui"
import { IconDownload } from "@/components/ui/icons"
import { ErrorState, LoadingState } from "@/components/shared/estados"
import { useToast } from "@/components/shared/providers"
import { Th } from "@/components/shared/tabela"
import { baixarDespacho } from "@/lib/api/manifestacoes-client"
import { useConfirmarDespacho, useDespachos, usePropostaDoDespacho } from "@/lib/api/hooks"
import { celulasDoQuadro, problemaNoTextoDoDespacho, situacaoDosItens } from "@/lib/dominio"
import { formatarBytes, formatDataHora } from "@/lib/format"
import { salvarArquivo } from "@/lib/navegador/salvar-arquivo"
import type { ArquivoDoDespacho, DespachoDeResposta as Despacho, LinhaDoQuadro, Manifestacao } from "@/lib/types"

/** A mensagem do servidor, ou a de reserva. */
function mensagem(erro: unknown, reserva: string): string {
  return erro instanceof Error ? erro.message : reserva
}

/**
 * O despacho que responde à manifestação item a item (ADR-118 do back-end).
 * A plataforma propõe o texto no molde dos despachos; a pessoa revisa e
 * confirma. Cada confirmação é uma versão nova, com o quadro de atendimento
 * congelado e o PDF e o DOCX impressos; as anteriores continuam baixáveis.
 */
export function DespachoDeResposta({
  processoId,
  manifestacao,
  somenteLeitura,
}: {
  processoId: string
  manifestacao: Manifestacao
  somenteLeitura: boolean
}) {
  const tituloId = useId()
  const [redigindo, setRedigindo] = useState(false)
  const despachos = useDespachos(processoId, manifestacao.id)
  const semApontamentos = manifestacao.totalDeApontamentos === 0
  const podeRedigir = !somenteLeitura && !manifestacao.excluida && !semApontamentos
  const versoes = despachos.data ?? []

  return (
    <section
      aria-labelledby={tituloId}
      className="flex flex-col gap-4 rounded-card border border-border bg-surface p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 id={tituloId} className="m-0 font-display text-md font-bold text-text-1">
            Despacho de Resposta
          </h2>
          <p className="m-0 mt-0.5 text-sm text-text-3">
            Responde à manifestação item a item, com o quadro de atendimento.
          </p>
        </div>
        {podeRedigir && !redigindo && despachos.isSuccess && (
          <Button size="sm" onClick={() => setRedigindo(true)}>
            {versoes.length === 0 ? "Redigir Despacho" : "Redigir Nova Versão"}
          </Button>
        )}
      </div>

      {semApontamentos && !manifestacao.excluida && (
        <InfoBanner tone="info">
          Registre os apontamentos da manifestação antes do despacho: ele responde item a item.
        </InfoBanner>
      )}

      {redigindo && (
        <Redacao processoId={processoId} manifestacaoId={manifestacao.id} onFechar={() => setRedigindo(false)} />
      )}

      {despachos.isPending ? (
        <LoadingState label="Carregando as versões..." />
      ) : despachos.isError ? (
        <ErrorState message={despachos.error.message} onRetry={() => void despachos.refetch()} />
      ) : versoes.length === 0 ? (
        !redigindo && !semApontamentos && <p className="m-0 text-sm text-text-3">Nenhuma versão confirmada.</p>
      ) : (
        <ul aria-label="Versões do despacho" className="m-0 flex list-none flex-col gap-3 p-0">
          {versoes.map((despacho, indice) => (
            <Versao
              key={despacho.id}
              processoId={processoId}
              manifestacaoId={manifestacao.id}
              despacho={despacho}
              vigente={indice === 0}
            />
          ))}
        </ul>
      )}
    </section>
  )
}

/**
 * O texto proposto, editável, e a prévia do quadro como os apontamentos estão
 * agora. A confirmação leva a versão lida com a proposta: se outra pessoa
 * confirmou antes, o servidor recusa e a proposta é lida de novo, sem perder
 * o que foi digitado.
 */
function Redacao({
  processoId,
  manifestacaoId,
  onFechar,
}: {
  processoId: string
  manifestacaoId: string
  onFechar: () => void
}) {
  const showToast = useToast()
  const textoId = useId()
  const problemaId = useId()
  const proposta = usePropostaDoDespacho(processoId, manifestacaoId, true)
  const confirmar = useConfirmarDespacho(processoId, manifestacaoId)
  const [digitado, setDigitado] = useState<string | null>(null)

  if (proposta.isPending) return <LoadingState label="Montando a proposta..." />
  if (proposta.isError) {
    return <ErrorState message={proposta.error.message} onRetry={() => void proposta.refetch()} />
  }
  const { texto: proposto, quadro, total, abertos, versao } = proposta.data
  const texto = digitado ?? proposto
  const problema = problemaNoTextoDoDespacho(texto)

  return (
    <div className="flex flex-col gap-4 rounded-md border border-border p-4">
      <div className="flex flex-col gap-1.5">
        <label htmlFor={textoId} className="text-sm font-semibold text-text-2">
          Texto do despacho
        </label>
        <p className="m-0 text-sm text-text-3">
          Proposto no molde dos despachos, com uma frase por item. Revise e ajuste antes de confirmar: o arquivo sai
          com este texto.
        </p>
        <Textarea id={textoId} rows={14} value={texto} onChange={(e) => setDigitado(e.target.value)} />
        {digitado !== null && digitado !== proposto && (
          <button
            type="button"
            onClick={() => setDigitado(null)}
            className="cursor-pointer self-start border-0 bg-transparent p-0 text-sm font-semibold text-royal"
          >
            Voltar ao texto proposto
          </button>
        )}
      </div>

      <div className="flex flex-col gap-2">
        <p className="m-0 text-sm font-semibold text-text-2">Prévia do quadro de atendimento</p>
        <QuadroDaProposta linhas={quadro} />
      </div>

      {abertos > 0 && (
        <InfoBanner tone="warning">
          {situacaoDosItens(abertos, total)}. O despacho pode ser confirmado assim: o quadro registra cada item aberto
          como &quot;Aberto&quot;.
        </InfoBanner>
      )}

      <div className="flex flex-wrap items-center justify-end gap-2">
        {problema && (
          <span id={problemaId} className="mr-auto text-sm text-text-3">
            {problema}
          </span>
        )}
        <Button size="sm" variant="ghost" disabled={confirmar.isPending} onClick={onFechar}>
          Cancelar
        </Button>
        <Button
          size="sm"
          disabled={confirmar.isPending || problema !== null}
          ariaDescribedBy={problema ? problemaId : undefined}
          onClick={() =>
            confirmar.mutate(
              { texto, versaoEsperada: versao },
              {
                onSuccess: (gerado) => {
                  showToast(`Despacho versão ${gerado.versao} gerado.`)
                  onFechar()
                },
                onError: (erro) => {
                  showToast(mensagem(erro, "Não foi possível gerar o despacho."))
                  void proposta.refetch()
                },
              },
            )
          }
        >
          {confirmar.isPending ? "Gerando..." : "Confirmar e Gerar"}
        </Button>
      </div>
    </div>
  )
}

function QuadroDaProposta({ linhas }: { linhas: LinhaDoQuadro[] }) {
  return (
    <div className="overflow-x-auto rounded-md border border-border">
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr>
            <Th>Item</Th>
            <Th>Apontamento</Th>
            <Th>Trecho da manifestação</Th>
            <Th>Atendimento</Th>
            <Th>Providência</Th>
          </tr>
        </thead>
        <tbody>
          {linhas.map((linha) => (
            <tr key={linha.item} className="border-b border-border-soft align-top last:border-b-0">
              <td className="px-2.5 py-2 font-mono text-text-2">{linha.item}</td>
              <td className="px-2.5 py-2 text-text-1">{linha.apontamento}</td>
              <td className="px-2.5 py-2 text-text-3">{linha.trecho}</td>
              <td className="px-2.5 py-2">
                {linha.aberto ? <Tag tone="warning">Aberto</Tag> : <span className="text-text-2">{linha.atendimento}</span>}
              </td>
              <td className="px-2.5 py-2 text-text-3">{linha.providencia}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function Versao({
  processoId,
  manifestacaoId,
  despacho,
  vigente,
}: {
  processoId: string
  manifestacaoId: string
  despacho: Despacho
  vigente: boolean
}) {
  const [aberta, setAberta] = useState(false)
  const codigo = despacho.arquivos[0]?.codigo
  return (
    <li className="rounded-md border border-border bg-ice px-3.5 py-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-base font-semibold text-text-1">Versão {despacho.versao}</span>
            {vigente && <Tag tone="info">Mais recente</Tag>}
            <Tag tone={despacho.abertos > 0 ? "warning" : "success"}>
              {situacaoDosItens(despacho.abertos, despacho.total)}
            </Tag>
          </div>
          <p className="m-0 mt-0.5 text-sm text-text-3">
            Gerada por {despacho.criadoPor} em {formatDataHora(despacho.criadoEm)}
            {codigo && (
              <>
                {" "}
                · código <span className="font-mono">{codigo}</span>
              </>
            )}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {despacho.arquivos.map((arquivo) => (
            <BaixarDespacho
              key={arquivo.formato}
              processoId={processoId}
              manifestacaoId={manifestacaoId}
              versao={despacho.versao}
              arquivo={arquivo}
            />
          ))}
        </div>
      </div>
      <button
        type="button"
        aria-expanded={aberta}
        onClick={() => setAberta((v) => !v)}
        className="mt-2 cursor-pointer border-0 bg-transparent p-0 text-sm font-semibold text-royal"
      >
        {aberta ? "Ocultar texto e quadro" : "Ver texto e quadro"}
      </button>
      {aberta && (
        <div className="mt-3 flex flex-col gap-3">
          <p className="m-0 text-sm whitespace-pre-wrap text-text-1">{despacho.texto}</p>
          <QuadroGuardado quadro={despacho.quadro} />
        </div>
      )}
    </li>
  )
}

/** O quadro como estava na confirmação: os apontamentos mudarem depois não o alteram. */
function QuadroGuardado({ quadro }: { quadro: string }) {
  const { cabecalho, linhas } = celulasDoQuadro(quadro)
  return (
    <div className="overflow-x-auto rounded-md border border-border bg-surface">
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr>
            {cabecalho.map((titulo) => (
              <Th key={titulo}>{titulo}</Th>
            ))}
          </tr>
        </thead>
        <tbody>
          {linhas.map((linha) => (
            <tr key={linha.join("|")} className="border-b border-border-soft align-top last:border-b-0">
              {linha.map((celula, i) => (
                <td key={i} className="px-2.5 py-2 text-text-2">
                  {celula}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** Baixa pela requisição autenticada: uma âncora direta daria 401. */
function BaixarDespacho({
  processoId,
  manifestacaoId,
  versao,
  arquivo,
}: {
  processoId: string
  manifestacaoId: string
  versao: number
  arquivo: ArquivoDoDespacho
}) {
  const showToast = useToast()
  const [baixando, setBaixando] = useState(false)
  const baixar = async () => {
    setBaixando(true)
    try {
      const { conteudo, nomeSugerido } = await baixarDespacho(processoId, manifestacaoId, versao, arquivo.formato)
      salvarArquivo(conteudo, nomeSugerido ?? arquivo.nomeDoArquivo)
    } catch (erro) {
      showToast(mensagem(erro, "Não foi possível baixar o arquivo."))
    } finally {
      setBaixando(false)
    }
  }
  return (
    <button
      type="button"
      disabled={baixando}
      aria-label={`Baixar o ${arquivo.formato} da versão ${versao}`}
      title={`${arquivo.nomeDoArquivo} · ${formatarBytes(arquivo.tamanho)}`}
      onClick={() => void baixar()}
      className="flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-sm border border-border bg-surface px-2.5 text-xs font-semibold text-royal disabled:opacity-60"
    >
      <IconDownload size={13} strokeWidth={2.5} />
      {baixando ? "Baixando..." : arquivo.formato}
    </button>
  )
}
