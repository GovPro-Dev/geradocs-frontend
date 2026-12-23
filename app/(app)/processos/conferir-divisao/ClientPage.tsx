"use client"

import Link from "next/link"
import { notFound, useRouter, useSearchParams } from "next/navigation"
import { useState } from "react"

import { Button, ChoiceCard, InfoBanner } from "@/components/ui"
import { IconArrowRight } from "@/components/ui/icons"
import { ErrorState, LoadingState } from "@/components/shared/estados"
import { useToast } from "@/components/shared/providers"
import { AvisoDoProcessoEncerrado } from "@/components/processos/aviso-do-processo-encerrado"
import { ConferenciaDaDivisao } from "@/components/processos/conferencia-da-divisao"
import { AvisosDoTexto } from "@/components/documentos/avisos-do-texto"
import { BaixarVersaoExterna } from "@/components/processos/documento-externo"
import { useDocumentoEmElaboracao, useProcesso, usePropostaDeDivisao, useVersoesExternas } from "@/lib/api/hooks"
import { artigoDo, porSlug } from "@/lib/documentos/catalogo"
import { depoisDaConferencia, rotaDoProcesso } from "@/lib/documentos/rotas"
import { formatarBytes } from "@/lib/format"
import type { TipoDocumento } from "@/lib/types"

/**
 * A conferência da divisão do documento feito fora (ADR-129 do back-end).
 * Vale para a revisão vigente da versão 0. Vinda do assistente de
 * incorporação, segue para o próximo documento da fila.
 */
export default function ConferirDivisao() {
  const searchParams = useSearchParams()
  const processoId = searchParams.get("id") ?? ""
  const tipo = porSlug(searchParams.get("tipo") ?? "")
  if (!tipo) notFound()
  const parametroDaFila = searchParams.get("fila")
  const fila =
    parametroDaFila === null
      ? undefined
      : parametroDaFila
          .split(",")
          .map((slug) => porSlug(slug))
          .filter((t): t is TipoDocumento => t !== undefined)
  return <Conferencia key={`${processoId}/${tipo}`} processoId={processoId} tipo={tipo} fila={fila} />
}

function Conferencia({
  processoId,
  tipo,
  fila,
}: {
  processoId: string
  tipo: TipoDocumento
  fila: TipoDocumento[] | undefined
}) {
  const router = useRouter()
  const showToast = useToast()
  const versoes = useVersoesExternas(processoId)
  const processo = useProcesso(processoId)
  const vigente = (versoes.data ?? []).find((v) => v.tipo === tipo && v.vigente)
  const comTexto = vigente?.temTexto === true
  const documento = useDocumentoEmElaboracao(processoId, tipo)
  const escolhaPendente = documento.data?.escolhaDeModeloPendente === true
  const [modeloMarcado, setModeloMarcado] = useState<string | null>(null)
  const [modeloEscolhido, setModeloEscolhido] = useState<string | undefined>(undefined)
  const proposta = usePropostaDeDivisao(
    processoId,
    tipo,
    vigente?.revisao ?? 0,
    modeloEscolhido,
    comTexto && documento.isSuccess && (!escolhaPendente || modeloEscolhido !== undefined),
  )

  const seguir = (confirmada: boolean) => router.push(depoisDaConferencia(processoId, tipo, fila, confirmada))
  const proximo = fila?.[0]
  const artigo = artigoDo(tipo)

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

  const conteudo = () => {
    if (versoes.isPending || documento.isPending || processo.isPending) return <LoadingState label="Carregando o documento feito fora..." />
    if (processo.data?.status === "concluido") {
      return <AvisoDoProcessoEncerrado processo={processo.data} oQue="conferir a divisão do documento" />
    }
    if (versoes.isError) return <ErrorState message={versoes.error.message} onRetry={() => void versoes.refetch()} />
    if (documento.isError) return <ErrorState message={documento.error.message} onRetry={() => void documento.refetch()} />
    if (!vigente) {
      return <ErrorState message={`Este processo não tem ${tipo} feit${artigo} fora para dividir.`} />
    }
    if (!vigente.temTexto) {
      return (
        <InfoBanner tone="warning">
          O arquivo não tem texto selecionável, como um PDF digitalizado. Ele fica guardado como chegou, e {artigo} {tipo}{" "}
          se escreve no editor.
        </InfoBanner>
      )
    }
    if (escolhaPendente && modeloEscolhido === undefined) {
      return (
        <section aria-label="Escolha da minuta" className="flex flex-col gap-3">
          <p className="m-0 text-base text-text-2">
            {artigo.toUpperCase()} {tipo} tem mais de uma minuta. Escolha em qual estrutura dividir o documento feito fora.
          </p>
          {documento.data.modelos.map((modelo) => (
            <ChoiceCard
              key={modelo.codigo}
              size="small"
              selected={modeloMarcado === modelo.codigo}
              onClick={() => setModeloMarcado(modelo.codigo)}
              title={modelo.titulo}
              desc={modelo.descricao}
            />
          ))}
          <div>
            <p id="motivo-da-minuta" className="sr-only">
              {modeloMarcado === null ? "Escolha uma das minutas." : ""}
            </p>
            <Button
              disabled={modeloMarcado === null}
              ariaDescribedBy="motivo-da-minuta"
              onClick={() => setModeloEscolhido(modeloMarcado ?? undefined)}
            >
              Dividir Nesta Minuta
            </Button>
          </div>
        </section>
      )
    }
    if (proposta.isPending) return <LoadingState label="Dividindo o documento em seções..." />
    if (proposta.isError) return <ErrorState message={proposta.error.message} onRetry={() => void proposta.refetch()} />
    return (
      <div className="flex flex-col gap-5">
        {/* Os avisos sem IA do texto da versão 0 (ADR-115 do back-end): não travam a confirmação. */}
        <AvisosDoTexto
          key={`avisos-${proposta.dataUpdatedAt}`}
          processoId={processoId}
          tipo={tipo}
          avisos={proposta.data.avisos}
        />
        <ConferenciaDaDivisao
        // A proposta relida (depois de um 409) recomeça a conferência com as seções de agora.
        key={proposta.dataUpdatedAt}
        processoId={processoId}
        proposta={proposta.data}
        {...(modeloEscolhido ? { codigoDoModelo: modeloEscolhido } : {})}
        onRecarregar={() => void proposta.refetch()}
        onConfirmada={() => {
          showToast(`Divisão conferida. O texto d${artigo} ${tipo} está no rascunho.`)
          seguir(true)
        }}
        />
      </div>
    )
  }

  return (
    <div className="w-full p-4 sm:p-5 lg:p-7">
      {voltar}
      <div className="mb-4 rounded-card border border-border bg-surface p-5">
        <h1 className="m-0 font-display text-2xl font-extrabold tracking-tight text-text-1">Conferir Divisão d{artigo} {tipo}</h1>
        <p className="m-0 mt-1 text-base text-text-3">
          Confira para onde vai cada bloco do original. O texto vai para o rascunho, e a divisão fica registrada.
        </p>
        {vigente && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <span className="min-w-0 text-sm break-words text-text-3">
              Versão 0 · revisão {vigente.revisao} · {vigente.nomeDoArquivo} · {formatarBytes(vigente.tamanho)}
            </span>
            <BaixarVersaoExterna processoId={processoId} versao={vigente} />
          </div>
        )}
      </div>
      <div className="rounded-card border border-border bg-surface p-5">{conteudo()}</div>
      {fila !== undefined && (
        <div className="mt-4">
          <Button variant="ghost" onClick={() => seguir(false)}>
            {proximo ? `Conferir Depois e Seguir para ${artigoDo(proximo)} ${proximo}` : "Conferir Depois"}
          </Button>
        </div>
      )}
    </div>
  )
}
