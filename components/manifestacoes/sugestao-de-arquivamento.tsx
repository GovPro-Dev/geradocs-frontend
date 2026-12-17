"use client"

import { useId, useState } from "react"

import { Button, InfoBanner, Tag, Textarea } from "@/components/ui"
import { IconDownload } from "@/components/ui/icons"
import { ErrorState, LoadingState } from "@/components/shared/estados"
import { useToast } from "@/components/shared/providers"
import { baixarSugestaoDeArquivamento } from "@/lib/api/sugestao-de-arquivamento-client"
import {
  useAvaliacaoDoCaminho,
  useConfirmarSugestaoDeArquivamento,
  usePropostaDaSugestaoDeArquivamento,
  useSugestoesDeArquivamento,
} from "@/lib/api/hooks"
import { problemaNaSugestaoDeArquivamento } from "@/lib/dominio"
import { formatarBytes, formatContagemBR, formatDataHora } from "@/lib/format"
import { salvarArquivo } from "@/lib/navegador/salvar-arquivo"
import type { ArquivoDoDespacho, SugestaoDeArquivamento as Sugestao } from "@/lib/types"

/** A mensagem do servidor, ou a de reserva. */
function mensagem(erro: unknown, reserva: string): string {
  return erro instanceof Error ? erro.message : reserva
}

function vicios(total: number): string {
  return total === 1 ? "1 vício" : `${formatContagemBR(total)} vícios`
}

/**
 * O despacho de sugestão de arquivamento (ADR-123 do back-end). Aparece com o
 * caminho Recomeçar escolhido: a plataforma propõe o texto com os vícios item a
 * item, e o servidor preenche o que é dele antes de confirmar. Trocar de
 * caminho depois não apaga nada: as versões continuam baixáveis.
 */
export function SugestaoDeArquivamento({
  processoId,
  somenteLeitura,
}: {
  processoId: string
  somenteLeitura: boolean
}) {
  const tituloId = useId()
  const [redigindo, setRedigindo] = useState(false)
  const caminho = useAvaliacaoDoCaminho(processoId)
  const sugestoes = useSugestoesDeArquivamento(processoId)
  const recomecar = caminho.data?.escolha?.caminho === "recomecar"
  const semVicio = (caminho.data?.abertos ?? 0) === 0
  const versoes = sugestoes.data ?? []

  if (!recomecar && versoes.length === 0) return null
  const podeRedigir = !somenteLeitura && recomecar && !semVicio && sugestoes.isSuccess

  return (
    <section
      aria-labelledby={tituloId}
      className="flex flex-col gap-4 rounded-card border border-border bg-surface p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 id={tituloId} className="m-0 font-display text-md font-bold text-text-1">
            Despacho de Sugestão de Arquivamento
          </h2>
          <p className="m-0 mt-0.5 text-sm text-text-3">
            Leva à autoridade os vícios que a retificação não resolve e as orientações para o processo novo.
          </p>
        </div>
        {podeRedigir && !redigindo && (
          <Button size="sm" onClick={() => setRedigindo(true)}>
            {versoes.length === 0 ? "Redigir Despacho" : "Redigir Nova Versão"}
          </Button>
        )}
      </div>

      {!recomecar && (
        <InfoBanner tone="info">
          O caminho vigente não é Recomeçar. As versões continuam baixáveis; para redigir outra, escolha Recomeçar em
          Avaliar Caminho.
        </InfoBanner>
      )}
      {recomecar && semVicio && !somenteLeitura && (
        <InfoBanner tone="info">
          Não há apontamento aberto de manifestação: sem vício, não há o que sugerir à autoridade.
        </InfoBanner>
      )}

      {redigindo && podeRedigir && <Redacao processoId={processoId} onFechar={() => setRedigindo(false)} />}

      {sugestoes.isPending ? (
        <LoadingState label="Carregando as versões..." />
      ) : sugestoes.isError ? (
        <ErrorState message={sugestoes.error.message} onRetry={() => void sugestoes.refetch()} />
      ) : versoes.length === 0 ? (
        !redigindo && !semVicio && <p className="m-0 text-sm text-text-3">Nenhuma versão confirmada.</p>
      ) : (
        <ul aria-label="Versões do despacho de sugestão" className="m-0 flex list-none flex-col gap-3 p-0">
          {versoes.map((sugestao, indice) => (
            <Versao key={sugestao.id} processoId={processoId} sugestao={sugestao} vigente={indice === 0} />
          ))}
        </ul>
      )}
    </section>
  )
}

/**
 * O texto proposto, editável. A confirmação leva a versão lida com a proposta:
 * se outra pessoa confirmou antes, ou se o caminho mudou, o servidor recusa e
 * a proposta é lida de novo, sem perder o que foi digitado.
 */
function Redacao({ processoId, onFechar }: { processoId: string; onFechar: () => void }) {
  const showToast = useToast()
  const textoId = useId()
  const problemaId = useId()
  const proposta = usePropostaDaSugestaoDeArquivamento(processoId, true)
  const confirmar = useConfirmarSugestaoDeArquivamento(processoId)
  const [digitado, setDigitado] = useState<string | null>(null)

  if (proposta.isPending) return <LoadingState label="Montando a proposta..." />
  if (proposta.isError) {
    return <ErrorState message={proposta.error.message} onRetry={() => void proposta.refetch()} />
  }
  const { texto: proposto, vicios: total, versao } = proposta.data
  const texto = digitado ?? proposto
  const problema = problemaNaSugestaoDeArquivamento(texto)

  return (
    <div className="flex flex-col gap-4 rounded-md border border-border p-4">
      <div className="flex flex-col gap-1.5">
        <label htmlFor={textoId} className="text-sm font-semibold text-text-2">
          Texto do despacho
        </label>
        <p className="m-0 text-sm text-text-3">
          Proposto com o quadro do caminho e {vicios(total)}, item a item. Os trechos entre colchetes são seus:
          preencha antes de confirmar, o arquivo sai com este texto.
        </p>
        <Textarea id={textoId} rows={18} value={texto} onChange={(e) => setDigitado(e.target.value)} />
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
                  showToast(`Despacho de sugestão versão ${gerado.versao} gerado.`)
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

/** Uma versão confirmada: quem, quando, o código impresso e os arquivos. */
function Versao({ processoId, sugestao, vigente }: { processoId: string; sugestao: Sugestao; vigente: boolean }) {
  const [aberta, setAberta] = useState(false)
  const codigo = sugestao.arquivos[0]?.codigo
  return (
    <li className="rounded-md border border-border bg-ice px-3.5 py-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-base font-semibold text-text-1">Versão {sugestao.versao}</span>
            {vigente && <Tag tone="info">Mais recente</Tag>}
            <Tag tone="warning">{vicios(sugestao.vicios)}</Tag>
          </div>
          <p className="m-0 mt-0.5 text-sm text-text-3">
            Gerada por {sugestao.criadoPor} em {formatDataHora(sugestao.criadoEm)}
            {codigo && (
              <>
                {" "}
                · código <span className="font-mono">{codigo}</span>
              </>
            )}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {sugestao.arquivos.map((arquivo) => (
            <Baixar key={arquivo.formato} processoId={processoId} versao={sugestao.versao} arquivo={arquivo} />
          ))}
        </div>
      </div>
      <button
        type="button"
        aria-expanded={aberta}
        onClick={() => setAberta((v) => !v)}
        className="mt-2 cursor-pointer border-0 bg-transparent p-0 text-sm font-semibold text-royal"
      >
        {aberta ? "Ocultar texto" : "Ver texto"}
      </button>
      {aberta && <p className="m-0 mt-3 text-sm whitespace-pre-wrap text-text-1">{sugestao.texto}</p>}
    </li>
  )
}

/** Baixa pela requisição autenticada: uma âncora direta daria 401. */
function Baixar({ processoId, versao, arquivo }: { processoId: string; versao: number; arquivo: ArquivoDoDespacho }) {
  const showToast = useToast()
  const [baixando, setBaixando] = useState(false)
  const baixar = async () => {
    setBaixando(true)
    try {
      const { conteudo, nomeSugerido } = await baixarSugestaoDeArquivamento(processoId, versao, arquivo.formato)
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
      aria-label={`Baixar o ${arquivo.formato} da sugestão versão ${versao}`}
      title={`${arquivo.nomeDoArquivo} · ${formatarBytes(arquivo.tamanho)}`}
      onClick={() => void baixar()}
      className="flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-sm border border-border bg-surface px-2.5 text-xs font-semibold text-royal disabled:opacity-60"
    >
      <IconDownload size={13} strokeWidth={2.5} />
      {baixando ? "Baixando..." : arquivo.formato}
    </button>
  )
}
