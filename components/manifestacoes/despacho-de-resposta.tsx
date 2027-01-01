"use client"

import { useId, useState } from "react"

import { Button, Checkbox, InfoBanner, Tag, Textarea, ValidationMsg } from "@/components/ui"
import { IconDownload, IconSparkles } from "@/components/ui/icons"
import { Lista } from "@/components/shared/lista"
import { ErrorState, InlineSpinner, LoadingState } from "@/components/shared/estados"
import { useToast } from "@/components/shared/providers"
import { RascunhoRecuperado } from "@/components/shared/rascunho-recuperado"
import { Th } from "@/components/shared/tabela"
import { baixarDespacho } from "@/lib/api/manifestacoes-client"
import {
  useConfirmarDespacho,
  useDespachos,
  useEstadoDaIa,
  usePropostaDoDespacho,
  useRedigirDespachoComIa,
} from "@/lib/api/hooks"
import { ehLimiteDaIa } from "@/lib/api/limite-da-ia"
import { celulasDoQuadro, problemaNoTextoDoDespacho, situacaoDosItens } from "@/lib/dominio"
import { pedeCienciaDoSigilo } from "@/lib/dominio/orcamento-sigiloso"
import { formatarBytes, formatContagemBR, formatDataHora } from "@/lib/format"
import { focoNaRolagem } from "@/lib/navegador/foco-na-rolagem"
import { salvarArquivo } from "@/lib/navegador/salvar-arquivo"
import type {
  ArquivoDoDespacho,
  DespachoDeResposta as Despacho,
  LinhaDoQuadro,
  Manifestacao,
  RedacaoPelaIa,
} from "@/lib/types"
import { useAbrirComRascunho, useRascunhoLocal } from "@/lib/navegador/rascunho-local"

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
  // A redação digitada e não confirmada volta aberta depois de atualizar a página (decisão 150).
  useAbrirComRascunho(podeRedigir && despachos.isSuccess ? `despacho:${manifestacao.id}` : null, () =>
    setRedigindo(true),
  )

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
        <Lista dentro rotulo="Versões do despacho">
          {versoes.map((despacho, indice) => (
            <Versao
              key={despacho.id}
              processoId={processoId}
              manifestacaoId={manifestacao.id}
              despacho={despacho}
              vigente={indice === 0}
            />
          ))}
        </Lista>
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
  const [redacao, setRedacao] = useState<RedacaoPelaIa | null>(null)
  // O texto que o servidor recusou por citar valor sigiloso: mudou o texto, a ciência é pedida de novo.
  const [comValor, setComValor] = useState<{ texto: string; aviso: string } | null>(null)
  const proposto = proposta.data?.texto ?? ""
  // O que foi digitado, e o que a IA redigiu, ficam na aba até confirmar (decisão 150). O proposto
  // entra na base: se os itens mudaram depois, o aviso pede para conferir.
  const local = useRascunhoLocal(
    proposta.isSuccess ? `despacho:${manifestacaoId}` : null,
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
  const { quadro, total, abertos, versao } = proposta.data
  const texto = digitado ?? proposto
  const problema = problemaNoTextoDoDespacho(texto)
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
          Proposto no molde dos despachos, com uma frase por item. Revise e ajuste antes de confirmar: o arquivo sai
          com este texto.
        </p>
        <RedigirComIa
          processoId={processoId}
          manifestacaoId={manifestacaoId}
          resolvidos={total - abertos}
          onRedigido={(redigida) => {
            setRedacao(redigida)
            setDigitado(redigida.texto)
          }}
        />
        <Textarea id={textoId} rows={14} value={texto} onChange={(e) => setDigitado(e.target.value)} />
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

      {redacao && <ResultadoDaRedacao redacao={redacao} />}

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
                  showToast(`Despacho versão ${gerado.versao} gerado.`)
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

function plural(total: number, um: string, varios: string): string {
  return total === 1 ? `1 ${um}` : `${formatContagemBR(total)} ${varios}`
}

/**
 * Pede à IA o parágrafo de cada item resolvido (ADR-119 do back-end). Só vai
 * com a ciência, e o texto que volta substitui o da caixa: nada é gravado até
 * a confirmação.
 */
function RedigirComIa({
  processoId,
  manifestacaoId,
  resolvidos,
  onRedigido,
}: {
  processoId: string
  manifestacaoId: string
  /** Quantos apontamentos já têm a decisão registrada. */
  resolvidos: number
  onRedigido: (redacao: RedacaoPelaIa) => void
}) {
  const id = useId()
  const showToast = useToast()
  const estadoDaIa = useEstadoDaIa()
  const redigir = useRedigirDespachoComIa(processoId, manifestacaoId)
  const [pedindo, setPedindo] = useState(false)
  const [ciencia, setCiencia] = useState(false)

  const motivo =
    resolvidos === 0
      ? "Resolva ao menos um apontamento: a IA redige a partir das suas decisões."
      : estadoDaIa === "verificando"
        ? "Verificando a IA..."
        : estadoDaIa === "sem-modelo"
          ? "Nenhum modelo de IA configurado nesta instalação. O texto proposto continua disponível."
          : estadoDaIa === "sem-teto"
            ? "A IA não está liberada para esta entidade. Fale com o administrador da plataforma."
            : "A IA redige o parágrafo de cada item resolvido citando só o que está nas suas notas e nas normas."
  // O limite do plano abre o aviso próprio (ADR 109): repetir aqui seria dizer a mesma coisa duas vezes.
  const erro = redigir.isError && !ehLimiteDaIa(redigir.error) ? redigir.error : null

  const enviar = () =>
    redigir.mutate(undefined, {
      onSuccess: (redigida) => {
        setPedindo(false)
        setCiencia(false)
        onRedigido(redigida)
        showToast("Texto redigido pela IA: revise antes de confirmar.")
      },
    })

  if (!pedindo) {
    return (
      <div className="flex flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="secondary"
            icon={<IconSparkles size={14} />}
            disabled={estadoDaIa !== "disponivel" || resolvidos === 0}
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
        Vão à IA {plural(resolvidos, "item resolvido", "itens resolvidos")}, com a sua decisão, a nota e as normas do
        acervo. Os itens abertos ficam com a frase de pendência. O texto que voltar substitui o da caixa.
      </p>
      <label htmlFor={`${id}-ciencia`} className="flex cursor-pointer items-start gap-2 text-sm text-text-2">
        <Checkbox
          checked={ciencia}
          onChange={setCiencia}
          id={`${id}-ciencia`}
          className="mt-0.5"
        />
        <span>
          Estou ciente de que os apontamentos resolvidos, as minhas notas e os dados do processo vão para a IA de um
          terceiro. CPF, RG, matrícula, conta bancária, e-mail, telefone e OAB saem mascarados; nomes de pessoas não são reconhecidos e vão como estão.
        </span>
      </label>
      {erro && <ValidationMsg type="error" msg={erro.message} />}
      <div className="flex flex-wrap items-center justify-end gap-2">
        {redigir.isPending && <InlineSpinner label="Redigindo... aguarde." />}
        <Button size="sm" variant="ghost" disabled={redigir.isPending} onClick={() => setPedindo(false)}>
          Cancelar
        </Button>
        <Button
          size="sm"
          icon={<IconSparkles size={14} />}
          disabled={!ciencia || redigir.isPending}
          onClick={enviar}
        >
          Enviar à IA
        </Button>
      </div>
    </section>
  )
}

/** Item a item: o que a IA redigiu, com a origem de cada citação, e o que ficou com o texto proposto. */
function ResultadoDaRedacao({ redacao }: { redacao: RedacaoPelaIa }) {
  const redigidos = redacao.itens.filter((item) => item.redigido).length
  return (
    <section aria-label="Redação pela IA" className="flex flex-col gap-2">
      <InfoBanner tone={redigidos === redacao.itens.length ? "success" : "warning"}>
        {plural(redigidos, "item redigido", "itens redigidos")} pela IA de{" "}
        {formatContagemBR(redacao.itens.length)} em {plural(redacao.chamadas, "chamada", "chamadas")}. Confira cada
        citação antes de confirmar.
      </InfoBanner>
      {redacao.naoEnviado && <InfoBanner tone="info">{redacao.naoEnviado}</InfoBanner>}
      <Lista dentro>
        {redacao.itens.map((item) => (
          <li key={item.apontamentoId} className="text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-text-1">Item {item.item}</span>
              <Tag tone={item.redigido ? "success" : "warning"}>
                {item.redigido ? "Redigido pela IA" : "Texto proposto"}
              </Tag>
            </div>
            {item.motivo && <p className="m-0 mt-1 text-text-3">{item.motivo}</p>}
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

function QuadroDaProposta({ linhas }: { linhas: LinhaDoQuadro[] }) {
  return (
    <div ref={focoNaRolagem} className="overflow-x-auto rounded-md border border-border">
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

/** Uma versão confirmada: quem, quando, a situação dos itens e os arquivos. O código de verificação não vai à tela (ADR-146 do back-end). */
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
  return (
    <li>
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
    <div ref={focoNaRolagem} className="overflow-x-auto rounded-md border border-border bg-surface">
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
