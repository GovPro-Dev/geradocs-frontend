"use client"

import { useId, useState } from "react"

import { Button, Checkbox, InfoBanner, Tag, Textarea, ValidationMsg } from "@/components/ui"
import { IconDownload, IconSparkles } from "@/components/ui/icons"
import { Lista } from "@/components/shared/lista"
import { ErrorState, InlineSpinner, LoadingState } from "@/components/shared/estados"
import { useToast } from "@/components/shared/providers"
import { RascunhoRecuperado } from "@/components/shared/rascunho-recuperado"
import { baixarSugestaoDeArquivamento } from "@/lib/api/sugestao-de-arquivamento-client"
import {
  useAvaliacaoDoCaminho,
  useConfirmarSugestaoDeArquivamento,
  useEstadoDaIa,
  usePropostaDaSugestaoDeArquivamento,
  useRedigirSugestaoDeArquivamentoComIa,
  useSugestoesDeArquivamento,
} from "@/lib/api/hooks"
import { ehLimiteDaIa } from "@/lib/api/limite-da-ia"
import { problemaNaSugestaoDeArquivamento } from "@/lib/dominio"
import { pedeCienciaDoSigilo } from "@/lib/dominio/orcamento-sigiloso"
import { formatarBytes, formatContagemBR, formatDataHora } from "@/lib/format"
import { salvarArquivo } from "@/lib/navegador/salvar-arquivo"
import type { ArquivoDoDespacho, SugestaoDeArquivamento as Sugestao, SugestaoRedigidaPelaIa } from "@/lib/types"
import { useAbrirComRascunho, useRascunhoLocal } from "@/lib/navegador/rascunho-local"

/** A mensagem do servidor, ou a de reserva. */
function mensagem(erro: unknown, reserva: string): string {
  return erro instanceof Error ? erro.message : reserva
}

/** O aviso diz o que a IA redigiu de fato: o item que caiu ficou com o texto proposto. */
function avisoDaRedacao(redigida: SugestaoRedigidaPelaIa): string {
  const redigidos = redigida.itens.filter((item) => item.redigido).map((item) => item.item)
  const propostos = redigida.itens.filter((item) => !item.redigido).map((item) => item.item)
  if (propostos.length === 0) return "Itens 3 e 6 redigidos pela IA: revise antes de confirmar."
  if (redigidos.length === 0) return "A IA não redigiu os itens 3 e 6: ficou o texto proposto."
  return `Item ${redigidos[0]} redigido pela IA, o item ${propostos[0]} ficou com o texto proposto: revise antes de confirmar.`
}

function plural(total: number, um: string, varios: string): string {
  return total === 1 ? `1 ${um}` : `${formatContagemBR(total)} ${varios}`
}

function vicios(total: number): string {
  return plural(total, "vício", "vícios")
}

const TITULO_DO_ITEM: Record<3 | 6, string> = {
  3: "Item 3 · Por que a retificação não basta",
  6: "Item 6 · Orientações para o processo novo",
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
  const podeRedigir = !somenteLeitura && recomecar && !semVicio && sugestoes.isSuccess
  // A redação digitada e não confirmada volta aberta depois de atualizar a página (decisão 150).
  useAbrirComRascunho(podeRedigir ? `arquivamento:${processoId}` : null, () => setRedigindo(true))

  if (!recomecar && versoes.length === 0) return null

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
        <Lista dentro rotulo="Versões do despacho de sugestão">
          {versoes.map((sugestao, indice) => (
            <Versao key={sugestao.id} processoId={processoId} sugestao={sugestao} vigente={indice === 0} />
          ))}
        </Lista>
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
  const [redacao, setRedacao] = useState<SugestaoRedigidaPelaIa | null>(null)
  // O texto que o servidor recusou por citar valor sigiloso: mudou o texto, a ciência é pedida de novo.
  const [comValor, setComValor] = useState<{ texto: string; aviso: string } | null>(null)
  const proposto = proposta.data?.texto ?? ""
  // O que foi digitado, e o que a IA redigiu, ficam na aba até confirmar (decisão 150). O proposto
  // entra na base: se os itens mudaram depois, o aviso pede para conferir.
  const local = useRascunhoLocal(
    proposta.isSuccess ? `arquivamento:${processoId}` : null,
    { digitado, redacao, proposto },
    { digitado: null, redacao: null, proposto },
    (valores) => {
      setDigitado(valores.digitado)
      setRedacao(valores.redacao)
    },
  )

  if (proposta.isPending) return <LoadingState label="Montando a proposta..." />
  if (proposta.isError) {
    return <ErrorState message={proposta.error.message} onRetry={() => void proposta.refetch()} />
  }
  const { vicios: total, versao } = proposta.data
  const texto = digitado ?? proposto
  const problema = problemaNaSugestaoDeArquivamento(texto)
  const avisoDoSigilo = redacao?.avisoDoSigilo ?? proposta.data.avisoDoSigilo
  const valorNoTexto = comValor?.texto === texto ? comValor.aviso : null

  return (
    <div className="flex flex-col gap-4 rounded-md border border-border p-4">
      <RascunhoRecuperado recuperado={local.recuperado} onDescartar={local.descartar} />
      <div className="flex flex-col gap-1.5">
        <label htmlFor={textoId} className="text-sm font-semibold text-text-2">
          Texto do despacho
        </label>
        <p className="m-0 text-sm text-text-3">
          Proposto com o quadro do caminho e {vicios(total)}, item a item. Os trechos entre colchetes são seus:
          preencha antes de confirmar, o arquivo sai com este texto.
        </p>
        <RedigirComIa
          processoId={processoId}
          vicios={total}
          onRedigido={(redigida) => {
            setRedacao(redigida)
            setDigitado(redigida.texto)
          }}
        />
        {redacao && <ResultadoDaRedacao redacao={redacao} />}
        <Textarea id={textoId} rows={18} value={texto} onChange={(e) => setDigitado(e.target.value)} />
        {digitado !== null && digitado !== proposto && (
          <button
            type="button"
            onClick={() => {
              setDigitado(null)
              setRedacao(null)
            }}
            className="cursor-pointer self-start border-0 bg-transparent p-0 text-sm font-semibold text-royal"
          >
            Voltar ao texto proposto
          </button>
        )}
      </div>

      {avisoDoSigilo && <InfoBanner tone="warning">{avisoDoSigilo}</InfoBanner>}
      {valorNoTexto && <InfoBanner tone="warning">{valorNoTexto}</InfoBanner>}

      <div className="flex flex-wrap items-center justify-end gap-2">
        {problema && (
          <span id={problemaId} className="mr-auto text-sm text-text-3">
            {problema}
          </span>
        )}
        <Button
          size="sm"
          variant="ghost"
          disabled={confirmar.isPending}
          onClick={() => {
            local.concluir()
            onFechar()
          }}
        >
          Cancelar
        </Button>
        <Button
          size="sm"
          disabled={confirmar.isPending || problema !== null}
          ariaDescribedBy={problema ? problemaId : undefined}
          onClick={() =>
            confirmar.mutate(
              { texto, versaoEsperada: versao, cienteDoSigilo: valorNoTexto !== null },
              {
                onSuccess: (gerado) => {
                  local.concluir()
                  showToast(`Despacho de sugestão versão ${gerado.versao} gerado.`)
                  onFechar()
                },
                onError: (erro) => {
                  if (pedeCienciaDoSigilo(erro)) return setComValor({ texto, aviso: erro.message })
                  showToast(mensagem(erro, "Não foi possível gerar o despacho."))
                  void proposta.refetch()
                },
              },
            )
          }
        >
          {confirmar.isPending ? "Gerando..." : valorNoTexto ? "Confirmar Mesmo Assim" : "Confirmar e Gerar"}
        </Button>
      </div>
    </div>
  )
}

/**
 * Pede à IA os itens 3 e 6 (ADR-124 do back-end). Só vai com a ciência, e o
 * texto que volta substitui o da caixa: nada é gravado até a confirmação.
 */
function RedigirComIa({
  processoId,
  vicios: total,
  onRedigido,
}: {
  processoId: string
  vicios: number
  onRedigido: (redacao: SugestaoRedigidaPelaIa) => void
}) {
  const id = useId()
  const showToast = useToast()
  const estadoDaIa = useEstadoDaIa()
  const redigir = useRedigirSugestaoDeArquivamentoComIa(processoId)
  const [pedindo, setPedindo] = useState(false)
  const [ciencia, setCiencia] = useState(false)

  const motivo =
    estadoDaIa === "verificando"
      ? "Verificando a IA..."
      : estadoDaIa === "sem-modelo"
        ? "Nenhum modelo de IA configurado nesta instalação. O texto proposto continua disponível."
        : estadoDaIa === "sem-teto"
          ? "A IA não está liberada para esta entidade. Fale com o administrador da plataforma."
          : "A IA redige os itens 3 e 6 citando só o que está nos vícios, na sua nota e nas normas do acervo."
  // O limite do plano abre o aviso próprio (ADR 109): repetir aqui seria dizer a mesma coisa duas vezes.
  const erro = redigir.isError && !ehLimiteDaIa(redigir.error) ? redigir.error : null

  const enviar = () =>
    redigir.mutate(undefined, {
      onSuccess: (redigida) => {
        setPedindo(false)
        setCiencia(false)
        onRedigido(redigida)
        showToast(avisoDaRedacao(redigida))
      },
    })

  if (!pedindo) {
    return (
      <div className="flex flex-col gap-1.5">
        <div>
          <Button
            size="sm"
            variant="secondary"
            icon={<IconSparkles size={14} />}
            disabled={estadoDaIa !== "disponivel"}
            ariaDescribedBy={`${id}-motivo`}
            onClick={() => {
              redigir.reset()
              setPedindo(true)
            }}
          >
            Redigir com IA
          </Button>
        </div>
        <p id={`${id}-motivo`} className="m-0 text-sm text-text-3">
          {motivo}
        </p>
      </div>
    )
  }

  return (
    <section aria-label="Redigir com IA" className="flex flex-col gap-2.5 rounded-md border border-border bg-ice p-3.5">
      <p className="m-0 text-sm text-text-2">
        Vão à IA {vicios(total)}, o quadro do caminho, a sua nota e a avaliação seguida. Ela redige só os itens 3 e 6;
        o resto é da plataforma. O texto que voltar substitui o da caixa.
      </p>
      <label htmlFor={`${id}-ciencia`} className="flex cursor-pointer items-start gap-2 text-sm text-text-2">
        <Checkbox
          checked={ciencia}
          onChange={setCiencia}
          id={`${id}-ciencia`}
          className="mt-0.5"
        />
        <span>
          Estou ciente de que os vícios, o quadro, a minha nota e os dados do processo vão para a IA de um terceiro.
          CPF, RG, matrícula, conta bancária, e-mail, telefone e OAB saem mascarados; nomes de pessoas não são reconhecidos e vão como estão.
        </span>
      </label>
      {erro && <ValidationMsg type="error" msg={erro.message} />}
      <div className="flex flex-wrap items-center justify-end gap-2">
        {redigir.isPending && <InlineSpinner label="Redigindo... aguarde." />}
        <Button size="sm" variant="ghost" disabled={redigir.isPending} onClick={() => setPedindo(false)}>
          Cancelar
        </Button>
        <Button size="sm" icon={<IconSparkles size={14} />} disabled={!ciencia || redigir.isPending} onClick={enviar}>
          Enviar à IA
        </Button>
      </div>
    </section>
  )
}

/** Os itens 3 e 6: o que a IA redigiu, com a origem de cada citação, e o que ficou com o texto proposto. */
function ResultadoDaRedacao({ redacao }: { redacao: SugestaoRedigidaPelaIa }) {
  const redigidos = redacao.itens.filter((item) => item.redigido).length
  const deFora = redacao.vicios - redacao.enviados
  return (
    <section aria-label="Redação pela IA" className="flex flex-col gap-2">
      <InfoBanner tone={redigidos === redacao.itens.length ? "success" : "warning"}>
        {plural(redigidos, "item redigido", "itens redigidos")} pela IA de {formatContagemBR(redacao.itens.length)} em{" "}
        {plural(redacao.chamadas, "chamada", "chamadas")}. Confira cada citação antes de confirmar.
        {deFora > 0 && ` ${plural(deFora, "vício ficou", "vícios ficaram")} de fora da chamada, pelo limite.`}
      </InfoBanner>
      <Lista dentro>
        {redacao.itens.map((item) => (
          <li key={item.item} className="text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-text-1">{TITULO_DO_ITEM[item.item]}</span>
              <Tag tone={item.redigido ? "success" : "warning"}>
                {item.redigido ? "Redigido pela IA" : "Texto proposto"}
              </Tag>
            </div>
            {item.motivo && <p className="m-0 mt-1 text-text-3">{item.motivo}</p>}
            {item.aviso && <p className="m-0 mt-1 text-text-3">{item.aviso}</p>}
            {item.orientacoes && (
              <ul aria-label="Origem das orientações" className="m-0 mt-1 flex list-none flex-col gap-0.5 p-0">
                {item.orientacoes.map((orientacao, indice) => (
                  <li key={indice} className="text-text-2">
                    {orientacao.texto}
                    <span className="text-text-3"> · {orientacao.origens.join("; ")}</span>
                  </li>
                ))}
              </ul>
            )}
            {item.citacoes.length > 0 && (
              <ul aria-label={`Citações do item ${item.item}`} className="m-0 mt-1 flex list-none flex-col gap-0.5 p-0">
                {item.citacoes.map((citacao, indice) => (
                  <li key={`${indice}-${citacao.texto}`} className="text-text-2">
                    <span className="font-semibold">{citacao.texto}</span>
                    <span className="text-text-3"> · {citacao.origem}</span>
                  </li>
                ))}
              </ul>
            )}
            {item.redigido && item.citacoes.length === 0 && (
              <p className="m-0 mt-1 text-text-3">Sem dispositivo citado.</p>
            )}
          </li>
        ))}
      </Lista>
    </section>
  )
}

/** Uma versão confirmada: quem, quando e os arquivos. O código de verificação não vai à tela (ADR-146 do back-end). */
function Versao({ processoId, sugestao, vigente }: { processoId: string; sugestao: Sugestao; vigente: boolean }) {
  const [aberta, setAberta] = useState(false)
  return (
    <li>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-base font-semibold text-text-1">Versão {sugestao.versao}</span>
            {vigente && <Tag tone="info">Mais recente</Tag>}
            <Tag tone="warning">{vicios(sugestao.vicios)}</Tag>
          </div>
          <p className="m-0 mt-0.5 text-sm text-text-3">
            Gerada por {sugestao.criadoPor} em {formatDataHora(sugestao.criadoEm)}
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
