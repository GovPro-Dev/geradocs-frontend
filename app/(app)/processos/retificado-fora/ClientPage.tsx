"use client"

import Link from "next/link"
import { notFound, useRouter, useSearchParams } from "next/navigation"
import { useId, useState } from "react"

import { Button, Checkbox, ChoiceCard, FileUpload, InfoBanner, Tag, Textarea, ValidationMsg } from "@/components/ui"
import { IconArrowRight, IconDownload } from "@/components/ui/icons"
import { Lista } from "@/components/shared/lista"
import { ErrorState, LoadingState } from "@/components/shared/estados"
import { useToast } from "@/components/shared/providers"
import { AvisoDoProcessoEncerrado } from "@/components/processos/aviso-do-processo-encerrado"
import { ConferenciaDaDivisao } from "@/components/processos/conferencia-da-divisao"
import { ElaboracaoDoDocumento } from "@/components/documentos/elaboracao-do-documento"
import { RascunhoRecuperado } from "@/components/shared/rascunho-recuperado"
import { ApiError } from "@/lib/api/auth-client"
import { baixarRetificacaoExterna } from "@/lib/api/authoring-client"
import {
  useCompararRetificacao,
  useConfirmarRetificacaoExterna,
  useDocumentoEmElaboracao,
  useEnviarRetificacaoExterna,
  useProcesso,
  usePropostaDaRetificacao,
  useRetificacoesExternas,
} from "@/lib/api/hooks"
import { artigoDo, porSlug } from "@/lib/documentos/catalogo"
import {
  ESCOLHA_INICIAL,
  elaboracaoDe,
  errosDaElaboracao,
  type EscolhaDaElaboracao,
} from "@/lib/documentos/elaboracao"
import {
  DETALHE_MAXIMO_DA_RETIFICACAO,
  faltaNaConfirmacao,
  revisaoParaConferir,
  secoesQueMudam,
  situacaoDaRevisao,
  versaoVigenteDoRetificado,
} from "@/lib/documentos/retificado-fora"
import { rotaDoDocumentoGerado, rotaDoProcesso } from "@/lib/documentos/rotas"
import {
  MOTIVO_RETIFICACAO_EXPLICACAO,
  MOTIVO_RETIFICACAO_LABEL,
  problemaNoArquivoExterno,
  type MotivoRetificacao,
} from "@/lib/dominio"
import { formatarBytes, formatContagemBR, formatDataHora } from "@/lib/format"
import { salvarArquivo } from "@/lib/navegador/salvar-arquivo"
import { useRascunhoLocal } from "@/lib/navegador/rascunho-local"
import type {
  ComparacaoDaRetificacao,
  ConfirmacaoDaDivisao,
  RetificacaoExterna,
  SecaoComparada,
  TipoDocumento,
} from "@/lib/types"

/**
 * O documento retificado fora da plataforma depois da v1 (ADR-117 do
 * back-end): o arquivo é guardado como chegou, dividido nas seções da versão
 * vigente, comparado seção a seção e, confirmado, vira a versão seguinte como
 * retificação, com a nota que cita o arquivo.
 */
export default function RetificadoFora() {
  const searchParams = useSearchParams()
  const processoId = searchParams.get("id") ?? ""
  const tipo = porSlug(searchParams.get("tipo") ?? "")
  if (!tipo) notFound()
  return <Retificado key={`${processoId}/${tipo}`} processoId={processoId} tipo={tipo} />
}

const MOTIVOS = Object.keys(MOTIVO_RETIFICACAO_LABEL) as MotivoRetificacao[]

const TOM_DA_SITUACAO = {
  confirmada: "success",
  "sem-texto": "neutral",
  desatualizada: "warning",
  "a-conferir": "info",
} as const

function Retificado({ processoId, tipo }: { processoId: string; tipo: TipoDocumento }) {
  const documento = useDocumentoEmElaboracao(processoId, tipo)
  const revisoes = useRetificacoesExternas(processoId, tipo)
  const processo = useProcesso(processoId)
  const artigo = artigoDo(tipo)
  const versao = versaoVigenteDoRetificado(documento.data?.versao ?? 0, revisoes.data ?? [])

  const encerrado = processo.data?.status === "concluido"

  const conteudo = () => {
    if (documento.isPending || revisoes.isPending || processo.isPending) return <LoadingState label="Carregando o documento..." />
    if (processo.data && encerrado) {
      // Só esta tela baixa os arquivos enviados: encerrado o processo, eles seguem aqui (§183).
      return (
        <div className="flex flex-col gap-4">
          <AvisoDoProcessoEncerrado processo={processo.data} oQue="anexar o documento retificado fora" />
          {revisoes.isError ? (
            <ErrorState message={revisoes.error.message} onRetry={() => void revisoes.refetch()} />
          ) : (
            revisoes.data.length > 0 && (
              <section aria-label="Arquivos enviados" className="rounded-card border border-border bg-surface p-5">
                <h2 className="m-0 font-display text-md font-bold text-text-1">Arquivos Enviados</h2>
                <RevisoesEnviadas processoId={processoId} versao={versao} revisoes={revisoes.data} />
              </section>
            )
          )}
        </div>
      )
    }
    if (documento.isError) return <ErrorState message={documento.error.message} onRetry={() => void documento.refetch()} />
    if (revisoes.isError) return <ErrorState message={revisoes.error.message} onRetry={() => void revisoes.refetch()} />
    if (versao < 1) {
      return (
        <InfoBanner tone="warning">
          {artigo.toUpperCase()} {tipo} ainda não tem versão feita na plataforma. Antes da primeira versão, o documento
          feito fora entra como versão 0.
        </InfoBanner>
      )
    }
    const aConferir = revisaoParaConferir(revisoes.data, versao)
    return (
      <div className="flex flex-col gap-4">
        <EnvioDoArquivo processoId={processoId} tipo={tipo} versao={versao} revisoes={revisoes.data} />
        {aConferir && (
          <Conferencia
            // Outra revisão recomeça a conferência, a comparação e a confirmação.
            key={aConferir.revisao}
            processoId={processoId}
            tipo={tipo}
            versao={versao}
            revisao={aConferir}
          />
        )}
      </div>
    )
  }

  return (
    <div className="w-full p-4 sm:p-5 lg:p-7">
      <Link
        href={rotaDoProcesso(processoId)}
        className="mb-3 inline-flex items-center gap-1.5 text-sm font-semibold text-text-3 no-underline"
      >
        <span className="rotate-180">
          <IconArrowRight size={13} strokeWidth={2.5} />
        </span>
        Voltar ao Processo
      </Link>
      <div className="mb-4 rounded-card border border-border bg-surface p-5">
        <h1 className="m-0 font-display text-2xl font-extrabold tracking-tight text-text-1">
          Retificado Fora: {tipo}
        </h1>
        <p className="m-0 mt-1 text-base text-text-3">
          {encerrado
            ? "Os arquivos retificados fora da plataforma, como chegaram."
            : versao >= 1
              ? `O arquivo é dividido nas seções da v${versao}, comparado seção a seção e, confirmado, vira a v${versao + 1} como retificação.`
              : "O arquivo retificado fora vira a versão seguinte como retificação."}
        </p>
      </div>
      {conteudo()}
    </div>
  )
}

/** O envio do arquivo, com as revisões já enviadas. */
function EnvioDoArquivo({
  processoId,
  tipo,
  versao,
  revisoes,
}: {
  processoId: string
  tipo: TipoDocumento
  versao: number
  revisoes: RetificacaoExterna[]
}) {
  const showToast = useToast()
  const enviar = useEnviarRetificacaoExterna(processoId, tipo)
  const [arquivo, setArquivo] = useState<File | null>(null)
  const problema = arquivo ? problemaNoArquivoExterno(arquivo) : null

  const mandar = () => {
    if (!arquivo || problema) return
    enviar.mutate(arquivo, {
      onSuccess: (enviada) => {
        setArquivo(null)
        showToast(`Arquivo guardado como a revisão ${enviada.revisao}. Confira a divisão abaixo.`)
      },
    })
  }

  return (
    <section aria-label="Arquivo retificado" className="rounded-card border border-border bg-surface p-5">
      <h2 className="m-0 mb-1 font-display text-md font-bold text-text-1">Arquivo Retificado</h2>
      <p className="m-0 mb-3 text-sm text-text-3">
        PDF ou DOCX de até 20 MB. Fica guardado como chegou, com o SHA-256, e a nota da versão nova o cita.
      </p>
      <FileUpload
        file={arquivo?.name ?? null}
        onChange={() => undefined}
        onArquivo={(escolhido) => {
          if (enviar.isError) enviar.reset()
          setArquivo(escolhido)
        }}
        placeholder={`Clique para selecionar o ${tipo} retificado fora`}
      />
      {arquivo && (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          {problema ? (
            <ValidationMsg type="error" msg={problema} />
          ) : (
            <span className="text-sm text-text-3">{formatarBytes(arquivo.size)}</span>
          )}
          <p id="motivo-do-envio" className="sr-only">
            {problema ?? ""}
          </p>
          <Button disabled={problema !== null || enviar.isPending} ariaDescribedBy="motivo-do-envio" onClick={mandar}>
            {enviar.isPending ? "Enviando..." : "Enviar Arquivo"}
          </Button>
        </div>
      )}
      {enviar.isError && (
        <div className="mt-3">
          <ValidationMsg type="error" msg={enviar.error.message} />
        </div>
      )}

      {revisoes.length > 0 && <RevisoesEnviadas processoId={processoId} versao={versao} revisoes={revisoes} />}
    </section>
  )
}

/** As revisões já enviadas, cada uma com a situação diante da versão vigente e o arquivo para baixar. */
function RevisoesEnviadas({
  processoId,
  versao,
  revisoes,
}: {
  processoId: string
  versao: number
  revisoes: RetificacaoExterna[]
}) {
  return (
    <Lista dentro rotulo="Revisões enviadas" className="mt-4">
      {revisoes.map((revisao) => {
        const situacao = situacaoDaRevisao(revisao, versao)
        return (
          <li
            key={revisao.revisao}
            aria-label={`Revisão ${revisao.revisao}`}
            className="flex flex-wrap items-center justify-between gap-2"
          >
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold break-words text-text-1">
                  Revisão {revisao.revisao} · {revisao.nomeDoArquivo}
                </span>
                <Tag tone={TOM_DA_SITUACAO[situacao.tipo]}>{situacao.rotulo}</Tag>
              </span>
              <span className="text-xs text-text-3">
                {formatarBytes(revisao.tamanho)} · sobre a v{revisao.sobreAVersao} · enviada por {revisao.enviadoPor}{" "}
                em {formatDataHora(revisao.enviadoEm)}
                {revisao.confirmadoPor && revisao.confirmadoEm
                  ? ` · confirmada por ${revisao.confirmadoPor} em ${formatDataHora(revisao.confirmadoEm)}`
                  : ""}
              </span>
            </span>
            <BaixarRetificacao processoId={processoId} revisao={revisao} />
          </li>
        )
      })}
    </Lista>
  )
}

/** Baixa o arquivo pela requisição autenticada: uma âncora direta na rota daria 401. */
function BaixarRetificacao({ processoId, revisao }: { processoId: string; revisao: RetificacaoExterna }) {
  const showToast = useToast()
  const [baixando, setBaixando] = useState(false)
  const baixar = async () => {
    setBaixando(true)
    try {
      const { conteudo, nomeSugerido } = await baixarRetificacaoExterna(processoId, revisao.tipo, revisao.revisao)
      salvarArquivo(conteudo, nomeSugerido ?? revisao.nomeDoArquivo)
    } catch (erro) {
      showToast(erro instanceof Error ? erro.message : "Não foi possível baixar o arquivo.")
    } finally {
      setBaixando(false)
    }
  }
  return (
    <button
      type="button"
      disabled={baixando}
      aria-label={`Baixar ${revisao.nomeDoArquivo}, revisão ${revisao.revisao}`}
      onClick={() => void baixar()}
      className="flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-sm border border-border bg-surface px-2.5 text-xs font-semibold text-royal disabled:opacity-60"
    >
      <IconDownload size={13} strokeWidth={2.5} />
      {baixando ? "Baixando..." : "Baixar"}
    </button>
  )
}

/** A divisão conferida e a comparação que ela produz; a confirmação vem depois da comparação. */
function Conferencia({
  processoId,
  tipo,
  versao,
  revisao,
}: {
  processoId: string
  tipo: TipoDocumento
  versao: number
  revisao: RetificacaoExterna
}) {
  const proposta = usePropostaDaRetificacao(processoId, tipo, revisao.revisao, true)
  const comparar = useCompararRetificacao(processoId, tipo, revisao.revisao)
  const [comparada, setComparada] = useState<{
    destinos: ConfirmacaoDaDivisao["destinos"]
    resultado: ComparacaoDaRetificacao
  } | null>(null)

  const fazerComparacao = (destinos: ConfirmacaoDaDivisao["destinos"]) => {
    comparar.mutate(destinos, { onSuccess: (resultado) => setComparada({ destinos, resultado }) })
  }

  const divisao = () => {
    if (proposta.isPending) return <LoadingState label="Dividindo o arquivo nas seções..." />
    if (proposta.isError) return <ErrorState message={proposta.error.message} onRetry={() => void proposta.refetch()} />
    return (
      <ConferenciaDaDivisao
        key={proposta.dataUpdatedAt}
        processoId={processoId}
        proposta={proposta.data}
        onRecarregar={() => void proposta.refetch()}
        onConfirmada={() => undefined}
        paraComparar={{
          rotulo: comparar.isPending ? "Comparando..." : `Comparar com a v${versao}`,
          pendente: comparar.isPending,
          onComparar: fazerComparacao,
          onMudou: () => {
            if (comparar.isError) comparar.reset()
            setComparada(null)
          },
        }}
      />
    )
  }

  return (
    <>
      <section
        aria-label="Conferência da divisão"
        className="rounded-card border border-border bg-surface p-5"
      >
        <h2 className="m-0 mb-1 font-display text-md font-bold text-text-1">
          Conferir a Divisão da Revisão {revisao.revisao}
        </h2>
        <p className="m-0 mb-4 text-sm text-text-3">
          Confira para onde vai cada bloco do arquivo. A comparação mostra a v{versao + 1} sem gravar nada.
        </p>
        {divisao()}
        {comparar.isError && (
          <div className="mt-3">
            <ValidationMsg type="error" msg={comparar.error.message} />
          </div>
        )}
      </section>
      {comparada && (
        <Confirmacao
          // Uma comparação nova recomeça a marcação de aceitar o rascunho.
          key={JSON.stringify(comparada.resultado.alteracoesDoRascunho)}
          processoId={processoId}
          tipo={tipo}
          revisao={revisao.revisao}
          destinos={comparada.destinos}
          comparacao={comparada.resultado}
          onComparar={() => fazerComparacao(comparada.destinos)}
        />
      )}
    </>
  )
}

const ROTULO_DA_SITUACAO = {
  "mudada-pelo-arquivo": { texto: "Mudada pelo arquivo", tom: "info" },
  nova: { texto: "Seção nova", tom: "violet" },
  "do-rascunho": { texto: "Alteração do rascunho", tom: "warning" },
  igual: { texto: "Igual", tom: "neutral" },
} as const

/** O texto de um lado da comparação; a seção que sai da versão nova diz isso. */
function Texto({ rotulo, texto }: { rotulo: string; texto: string | undefined }) {
  return (
    <div className="min-w-0">
      <span className="mb-1 block text-xs font-semibold text-text-3">{rotulo}</span>
      <div
        tabIndex={0}
        aria-label={rotulo}
        className="max-h-60 overflow-y-auto rounded-md border border-border-soft bg-ice px-3 py-2 text-sm whitespace-pre-wrap text-text-2"
      >
        {texto === undefined ? "Não está nesta versão." : texto.trim() || "Em branco."}
      </div>
    </div>
  )
}

function SecaoDaComparacao({ secao, vigente, nova }: { secao: SecaoComparada; vigente: number; nova: number }) {
  const rotulo = ROTULO_DA_SITUACAO[secao.situacao]
  return (
    <li aria-label={secao.titulo} className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-display text-base font-bold break-words text-text-1">{secao.titulo}</span>
        <Tag tone={rotulo.tom}>{rotulo.texto}</Tag>
      </div>
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <Texto rotulo={`Na v${vigente}`} texto={secao.textoDaVersao} />
        <Texto rotulo={`Na v${nova}`} texto={secao.textoNovo} />
      </div>
    </li>
  )
}

/** A comparação seção a seção, a natureza, o detalhe, quem elaborou e a confirmação. */
function Confirmacao({
  processoId,
  tipo,
  revisao,
  destinos,
  comparacao,
  onComparar,
}: {
  processoId: string
  tipo: TipoDocumento
  revisao: number
  destinos: ConfirmacaoDaDivisao["destinos"]
  comparacao: ComparacaoDaRetificacao
  /** A recusa por alteração do rascunho pede a comparação de agora. */
  onComparar: () => void
}) {
  const id = useId()
  const router = useRouter()
  const showToast = useToast()
  const confirmar = useConfirmarRetificacaoExterna()
  const [natureza, setNatureza] = useState<MotivoRetificacao | null>(null)
  const [detalhe, setDetalhe] = useState("")
  const [aceitou, setAceitou] = useState(false)
  const [elaboracao, setElaboracao] = useState<EscolhaDaElaboracao>(ESCOLHA_INICIAL)
  const [tentou, setTentou] = useState(false)
  /*
    O digitado sobrevive à atualização da página (§150). O arquivo já está
    guardado como a revisão; comparar de novo traz o formulário de volta. A
    marcação do rascunho não volta: vale para a comparação daquela hora. O CPF
    digitado também não é guardado na aba.
  */
  const local = useRascunhoLocal(
    `retificacao-fora:${processoId}:${tipo}:${revisao}`,
    { natureza, detalhe, elaboracao: { ...elaboracao, cpf: "" } },
    { natureza: null as MotivoRetificacao | null, detalhe: "", elaboracao: ESCOLHA_INICIAL },
    (valores) => {
      setNatureza(valores.natureza)
      setDetalhe(valores.detalhe)
      setElaboracao({ ...valores.elaboracao, cpf: "" })
    },
  )

  const mudam = secoesQueMudam(comparacao)
  const iguais = comparacao.secoes.length - mudam.length
  const falta = faltaNaConfirmacao({ comparacao, natureza, detalhe, aceitouORascunho: aceitou })
  const elaboracaoOk = Object.keys(errosDaElaboracao(elaboracao)).length === 0
  const restante = DETALHE_MAXIMO_DA_RETIFICACAO - detalhe.trim().length

  const mudou = () => {
    if (confirmar.isError) confirmar.reset()
  }

  const enviar = () => {
    setTentou(true)
    if (falta !== null || natureza === null || !elaboracaoOk) return
    confirmar.mutate(
      {
        processoId,
        tipo,
        revisao,
        confirmacao: {
          destinos,
          retificacao: { motivo: natureza, detalhe: detalhe.trim() },
          elaboracao: elaboracaoDe(elaboracao, tipo),
          aceitarRascunho: comparacao.alteracoesDoRascunho.length > 0 && aceitou,
        },
      },
      {
        onSuccess: (gerado) => {
          local.concluir()
          showToast(`A v${gerado.versao} d${artigoDo(tipo)} ${tipo} foi gravada como retificação.`)
          router.push(rotaDoDocumentoGerado(processoId, tipo, true))
        },
        onError: (erro) => {
          // O rascunho mudou depois da comparação: a lista das seções precisa ser a de agora.
          if (erro instanceof ApiError && erro.code === "DRAFT_HAS_CHANGES") onComparar()
        },
      },
    )
  }

  return (
    <section aria-label="Comparação e confirmação" className="flex flex-col gap-4">
      <div className="rounded-card border border-border bg-surface p-5">
        <h2 className="m-0 mb-1 font-display text-md font-bold text-text-1">
          Comparação com a v{comparacao.versaoVigente}
        </h2>
        <p className="m-0 mb-4 text-sm text-text-3">
          {mudam.length === 1 ? "1 seção muda" : `${mudam.length} seções mudam`}
          {iguais > 0 && ` e ${iguais === 1 ? "1 fica igual" : `${iguais} ficam iguais`}`} na v{comparacao.versaoNova}.
        </p>
        {!comparacao.arquivoMudaAlgo && (
          <InfoBanner tone="warning">
            O arquivo tem o mesmo texto da v{comparacao.versaoVigente} nas seções que recebe: não há o que retificar.
          </InfoBanner>
        )}
        {mudam.length > 0 && (
          <Lista como="ol" dentro>
            {mudam.map((secao) => (
              <SecaoDaComparacao
                key={secao.codigo}
                secao={secao}
                vigente={comparacao.versaoVigente}
                nova={comparacao.versaoNova}
              />
            ))}
          </Lista>
        )}
      </div>

      {comparacao.arquivoMudaAlgo && (
        <>
          <div className="flex flex-col gap-4 rounded-card border border-border bg-surface p-5">
            <div>
              <h2 className="m-0 font-display text-md font-bold text-text-1">Retificação (v{comparacao.versaoNova})</h2>
              <p className="m-0 mt-0.5 text-sm text-text-3">
                A nota da versão cita o arquivo, a revisão e o SHA-256 depois do detalhe.
              </p>
            </div>
            {local.recuperado && <RascunhoRecuperado recuperado={local.recuperado} onDescartar={local.descartar} />}
            <div role="group" aria-label="Natureza da retificação" className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {MOTIVOS.map((motivo) => (
                <ChoiceCard
                  key={motivo}
                  size="small"
                  selected={natureza === motivo}
                  onClick={() => {
                    mudou()
                    setNatureza(motivo)
                  }}
                  title={`Retificação: ${MOTIVO_RETIFICACAO_LABEL[motivo]}`}
                  desc={MOTIVO_RETIFICACAO_EXPLICACAO[motivo]}
                />
              ))}
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor={`${id}-detalhe`} className="text-sm font-semibold text-text-2">
                O que está sendo retificado
              </label>
              <Textarea
                id={`${id}-detalhe`}
                value={detalhe}
                onChange={(e) => {
                  mudou()
                  setDetalhe(e.target.value)
                }}
                rows={3}
                placeholder="Ex: o prazo de entrega da seção 4 constava como 15 dias e o correto é 5 dias úteis."
              />
              <span className={`text-xs ${restante < 0 ? "text-danger" : "text-text-3"}`}>
                {restante < 0
                  ? `${formatContagemBR(-restante)} caracteres além do limite`
                  : `${formatContagemBR(restante)} caracteres restantes`}
              </span>
            </div>
          </div>

          <ElaboracaoDoDocumento
            processoId={processoId}
            tipo={tipo}
            escolha={elaboracao}
            onChange={(escolha) => {
              mudou()
              setElaboracao(escolha)
            }}
            mostrarErros={tentou}
          />

          {comparacao.alteracoesDoRascunho.length > 0 && (
            <InfoBanner tone="warning">
              <span className="block">
                O rascunho tem alteração que ainda não virou versão em:{" "}
                {comparacao.alteracoesDoRascunho
                  .map((secao) =>
                    secao.substituidaPeloArquivo ? `${secao.titulo} (o arquivo substitui)` : `${secao.titulo} (entra na versão)`,
                  )
                  .join("; ")}
                .
              </span>
              <label htmlFor={`${id}-aceitar`} className="mt-2 flex cursor-pointer items-center gap-2 font-semibold">
                <Checkbox
                  checked={aceitou}
                  onChange={(marcou) => {
                    mudou()
                    setAceitou(marcou)
                  }}
                  id={`${id}-aceitar`}
                />
                Aceito como essas seções ficam na v{comparacao.versaoNova}
              </label>
            </InfoBanner>
          )}

          {tentou && falta && <ValidationMsg type="error" msg={falta} />}
          {confirmar.isError && <ValidationMsg type="error" msg={confirmar.error.message} />}

          <p id={`${id}-motivo`} className="sr-only">
            {falta ?? ""}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button disabled={confirmar.isPending} ariaDescribedBy={`${id}-motivo`} onClick={enviar}>
              {confirmar.isPending ? "Gravando..." : `Confirmar a v${comparacao.versaoNova}`}
            </Button>
          </div>
        </>
      )}
    </section>
  )
}
