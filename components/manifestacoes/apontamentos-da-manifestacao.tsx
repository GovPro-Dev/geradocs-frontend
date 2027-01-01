"use client"

import Link from "next/link"
import { useId, useState } from "react"

import { Button, Dropdown, FormField, InfoBanner, Input, Tag, Textarea } from "@/components/ui"
import { IconPlus } from "@/components/ui/icons"
import { Lista } from "@/components/shared/lista"
import { MenuDeOpcoes } from "@/components/shared/menu-de-opcoes"
import { useToast } from "@/components/shared/providers"
import { RascunhoRecuperado } from "@/components/shared/rascunho-recuperado"
import { CamposDoApontamento } from "@/components/manifestacoes/campos-do-apontamento"
import { ConferenciaComIa, ConferenciaDoItem } from "@/components/manifestacoes/conferencia-com-ia"
import { LeituraComIa } from "@/components/manifestacoes/leitura-com-ia"
import { LeituraDaImagemComIa } from "@/components/manifestacoes/leitura-da-imagem-com-ia"
import {
  useAtenderApontamento,
  useConferenciaDosApontamentos,
  useCorrigirApontamento,
  useExcluirApontamento,
  useReabrirApontamento,
  useRegistrarApontamento,
  useTextoDaManifestacao,
} from "@/lib/api/hooks"
import { CATALOGO } from "@/lib/documentos/catalogo"
import { rotaDaRetificacao } from "@/lib/documentos/rotas"
import {
  FORMAS_DE_ATENDIMENTO,
  problemaNoApontamento,
  problemaNoAtendimento,
  trechoEstaNoTexto,
} from "@/lib/dominio"
import { formatDataHora } from "@/lib/format"
import { useAbrirComRascunho, useRascunhoLocal } from "@/lib/navegador/rascunho-local"
import type {
  Apontamento,
  ApontamentoInput,
  AtendimentoInput,
  ConferenciaDoItem as Conferencia,
  FormaDeAtendimento,
  Manifestacao,
  SituacaoDoApontamento,
  TipoDocumento,
} from "@/lib/types"

const TOM_DA_SITUACAO: Record<SituacaoDoApontamento, "warning" | "success" | "neutral"> = {
  aberto: "warning",
  atendido: "success",
  nao_acolhido: "neutral",
}

const OPCOES_DE_FORMA = FORMAS_DE_ATENDIMENTO.map((f) => ({ value: f.codigo, label: f.rotulo }))

const ATENDIMENTO_EM_BRANCO: AtendimentoInput = {
  forma: "DOCUMENT_RECTIFICATION",
  nota: "",
  versaoQueAtendeu: null,
}

function mensagem(erro: unknown, reserva: string): string {
  return erro instanceof Error ? erro.message : reserva
}

function rascunhoDe(apontamento?: Apontamento): ApontamentoInput {
  return {
    resumo: apontamento?.resumo ?? "",
    trecho: apontamento?.trecho ?? "",
    pagina: apontamento?.pagina ?? null,
    documentoAlvo: apontamento?.documentoAlvo ?? null,
    secaoAlvo: apontamento?.secaoAlvo?.codigo ?? null,
    condicionaSeguimento: apontamento?.condicionaSeguimento ?? false,
  }
}

/** "ETP · Justificativa", "Processo". */
function alvo(apontamento: Apontamento): string {
  if (!apontamento.documentoAlvo) return "Processo"
  const documento = CATALOGO[apontamento.documentoAlvo].titulo
  return apontamento.secaoAlvo ? `${documento} · ${apontamento.secaoAlvo.titulo}` : documento
}

/**
 * Os apontamentos da manifestação: o que ela pede, item a item, com o trecho
 * literal conferido pelo servidor. Quem atende declara a forma, e a situação
 * vem dela (ADR-111 do back-end).
 */
export function ApontamentosDaManifestacao({
  processoId,
  manifestacao,
  apontamentos,
  documentos,
  somenteLeitura,
}: {
  processoId: string
  manifestacao: Manifestacao
  apontamentos: Apontamento[]
  /** Os documentos previstos no processo: só eles podem ser alvo. */
  documentos: TipoDocumento[]
  somenteLeitura: boolean
}) {
  const [registrando, setRegistrando] = useState(false)
  const podeMudar = !somenteLeitura && !manifestacao.excluida
  // As Pendências internas recebem item só pelo "Levar ao painel" e não passam pela IA (ADR-115 do back-end).
  const podeAcrescentar = podeMudar && !manifestacao.interna
  const texto = useTextoDaManifestacao(processoId, manifestacao.id, podeMudar)
  const precisaTranscricao = texto.data?.precisaTranscricao === true
  // Os fatos dos autos aparecem sempre, também no processo encerrado; a conferência com IA só onde dá para mudar.
  const conferencia = useConferenciaDosApontamentos(processoId, manifestacao.id, !manifestacao.excluida)
  const porItem = new Map(conferencia.data?.itens.map((item) => [item.apontamentoId, item]))
  const aResponder = apontamentos.filter((a) => a.situacao === "aberto")
  const respondidos = apontamentos.filter((a) => a.situacao !== "aberto")
  const abertos = aResponder.length
  // Os já respondidos ficam recolhidos enquanto há o que responder (§219).
  const [vendoRespondidos, setVendoRespondidos] = useState<boolean | null>(null)
  const verRespondidos = vendoRespondidos ?? abertos === 0
  // Um botão de IA por vez: sem item, ler; com item, conferir, e ler de novo em Mais Opções.
  const [querLer, setQuerLer] = useState(false)
  const podeLer = podeAcrescentar && !registrando && !manifestacao.origem && texto.data !== undefined && !precisaTranscricao
  const item = (apontamento: Apontamento) => (
    <ItemDoApontamento
      key={apontamento.id}
      processoId={processoId}
      manifestacaoId={manifestacao.id}
      apontamento={apontamento}
      documentos={documentos}
      texto={texto.data?.texto}
      podeMudar={podeMudar}
      conferencia={porItem.get(apontamento.id)}
      onRascunho={() => setVendoRespondidos(true)}
    />
  )
  // O item novo digitado e não registrado volta aberto depois de atualizar a página (decisão 150).
  useAbrirComRascunho(podeAcrescentar ? `apontamento:novo:${manifestacao.id}` : null, () => setRegistrando(true))

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="m-0 font-display text-lg font-bold text-text-1">Apontamentos</h2>
        {/* Sem o texto não há onde conferir o trecho: o aviso abaixo diz o que fazer. */}
        {podeAcrescentar && !registrando && texto.isSuccess && !precisaTranscricao && (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" icon={<IconPlus size={13} strokeWidth={2.5} />} onClick={() => setRegistrando(true)}>
              Novo Apontamento
            </Button>
            {podeLer && apontamentos.length > 0 && !querLer && (
              <MenuDeOpcoes
                rotulo="Mais Opções"
                de="dos apontamentos"
                lado="baixo"
                alinhar="direita"
                largo={false}
                opcoes={[
                  {
                    chave: "ler",
                    rotulo: "Ler com IA",
                    descricao: "Procurar no arquivo o que ainda não está na lista.",
                    onEscolher: () => setQuerLer(true),
                  },
                ]}
              />
            )}
          </div>
        )}
      </div>

      {podeMudar && precisaTranscricao && (
        <InfoBanner tone="warning">
          O arquivo da manifestação não tem texto. Cole a transcrição antes de registrar o apontamento.
        </InfoBanner>
      )}

      {/* O PDF sem texto vai à IA como imagem (ADR-127 do back-end); a ligada é lida pela de origem, que tem o arquivo. */}
      {podeAcrescentar && precisaTranscricao && !manifestacao.origem && manifestacao.arquivoVigente.formato === "PDF" && (
        <LeituraDaImagemComIa processoId={processoId} manifestacao={manifestacao} documentos={documentos} />
      )}

      {podeMudar && texto.isError && (
        <InfoBanner tone="danger">
          {mensagem(texto.error, "Não foi possível ler o texto da manifestação.")} Recarregue a página para registrar ou
          corrigir apontamentos.
        </InfoBanner>
      )}

      {/* A ligada é lida pela de origem, que tem o arquivo (ADR-112 do back-end). */}
      {podeLer && texto.data && (
        <LeituraComIa
          processoId={processoId}
          manifestacao={manifestacao}
          documentos={documentos}
          texto={texto.data.texto}
          discreta={apontamentos.length > 0 && !querLer}
        />
      )}

      {podeAcrescentar && !registrando && apontamentos.length > 0 && !querLer && (
        <ConferenciaComIa processoId={processoId} manifestacaoId={manifestacao.id} abertos={abertos} />
      )}

      {conferencia.isError && apontamentos.length > 0 && (
        <InfoBanner tone="warning">
          {mensagem(conferencia.error, "Não foi possível ler a conferência dos apontamentos.")} Os itens seguem abaixo.
        </InfoBanner>
      )}

      {registrando && texto.data && (
        <FormularioDoApontamento
          processoId={processoId}
          manifestacaoId={manifestacao.id}
          documentos={documentos}
          texto={texto.data.texto}
          onFechar={() => setRegistrando(false)}
        />
      )}

      {apontamentos.length === 0 ? (
        <p className="m-0 rounded-card border border-dashed border-border bg-surface px-5 py-4 text-sm text-text-3">
          Nenhum apontamento registrado.
          {podeAcrescentar && " Registre cada pedido da manifestação, com o trecho copiado dela."}
        </p>
      ) : (
        <>
          {abertos > 0 && <Lista como="ol">{aResponder.map(item)}</Lista>}
          {respondidos.length > 0 && (
            <>
              {abertos > 0 && (
                <button
                  type="button"
                  aria-expanded={verRespondidos}
                  onClick={() => setVendoRespondidos(!verRespondidos)}
                  className="cursor-pointer self-start border-0 bg-transparent p-0 text-sm font-semibold text-royal"
                >
                  {verRespondidos ? "Ocultar os já respondidos" : `Já respondidos (${respondidos.length})`}
                </button>
              )}
              {/* Montados mesmo recolhidos: o rascunho de uma correção abre a lista. */}
              <div hidden={!verRespondidos}>
                <Lista como="ol">{respondidos.map(item)}</Lista>
              </div>
            </>
          )}
        </>
      )}
    </div>
  )
}

type Acao = "nenhuma" | "atender" | "corrigir" | "excluir"

function ItemDoApontamento({
  processoId,
  manifestacaoId,
  apontamento,
  documentos,
  texto,
  podeMudar,
  conferencia,
  onRascunho,
}: {
  processoId: string
  manifestacaoId: string
  apontamento: Apontamento
  documentos: TipoDocumento[]
  texto: string | undefined
  podeMudar: boolean
  conferencia: Conferencia | undefined
  /** Há uma correção digitada e não salva neste item. */
  onRascunho: () => void
}) {
  const showToast = useToast()
  const [acao, setAcao] = useState<Acao>("nenhuma")
  const reabrir = useReabrirApontamento(processoId, manifestacaoId)
  const excluir = useExcluirApontamento(processoId, manifestacaoId)
  const aberto = apontamento.situacao === "aberto"
  const fechar = () => setAcao("nenhuma")
  useAbrirComRascunho(podeMudar && aberto ? `apontamento:atender:${apontamento.id}` : null, () => setAcao("atender"))
  useAbrirComRascunho(podeMudar && texto !== undefined ? `apontamento:corrigir:${apontamento.id}` : null, () => {
    setAcao("corrigir")
    onRascunho()
  })

  return (
    <li className="flex flex-col gap-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-sm font-bold text-text-2">Item {apontamento.ordem}</span>
        <Tag tone={TOM_DA_SITUACAO[apontamento.situacao]}>{apontamento.situacaoRotulo}</Tag>
        {apontamento.condicionaSeguimento && <Tag tone="violet">Condiciona o seguimento</Tag>}
        {apontamento.origem === "aviso" && <Tag tone="neutral">Aviso</Tag>}
        <span className="text-sm text-text-3">{alvo(apontamento)}</span>
      </div>
      <p className="m-0 text-base font-medium break-words text-text-1">{apontamento.resumo}</p>
      <blockquote className="m-0 border-l-2 border-border py-0.5 pl-3 text-sm break-words text-text-2 italic">
        “{apontamento.trecho}”
        <span className="ml-1 text-xs text-text-muted not-italic">
          {apontamento.pagina ? `p. ${apontamento.pagina} · ` : ""}revisão {apontamento.revisaoDeOrigem}
        </span>
      </blockquote>
      {conferencia && <ConferenciaDoItem conferencia={conferencia} />}
      {!aberto && (
        <div className="rounded-md bg-ice px-3 py-2 text-sm text-text-2">
          <span className="font-semibold">{apontamento.formaRotulo}</span>
          {apontamento.versaoQueAtendeu && ` · versão ${apontamento.versaoQueAtendeu}`}
          {apontamento.nota && <p className="m-0 mt-1 break-words">{apontamento.nota}</p>}
          <p className="m-0 mt-1 text-xs text-text-muted">
            Registrado por {apontamento.resolvidoPor} em {formatDataHora(apontamento.resolvidoEm ?? "")}
          </p>
        </div>
      )}

      {podeMudar && acao === "nenhuma" && (
        <div className="flex flex-wrap gap-2">
          {aberto && rotaDaRetificacao(processoId, apontamento) && (
            <Link
              href={rotaDaRetificacao(processoId, apontamento) as string}
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-3 py-1.75 text-sm font-semibold text-royal no-underline hover:bg-ice"
            >
              Retificar
            </Link>
          )}
          {aberto ? (
            <Button size="sm" onClick={() => setAcao("atender")}>
              Registrar Atendimento
            </Button>
          ) : (
            <Button
              size="sm"
              variant="secondary"
              disabled={reabrir.isPending}
              onClick={() =>
                reabrir.mutate(
                  { apontamentoId: apontamento.id, versao: apontamento.versao },
                  {
                    onSuccess: () => showToast(`Item ${apontamento.ordem} reaberto.`),
                    onError: (erro) => showToast(mensagem(erro, "Não foi possível reabrir o apontamento.")),
                  },
                )
              }
            >
              {reabrir.isPending ? "Reabrindo..." : "Reabrir"}
            </Button>
          )}
          <MenuDeOpcoes
            rotulo="Mais Opções"
            de={`do item ${apontamento.ordem}`}
            largo={false}
            opcoes={[
              ...(texto !== undefined
                ? [{ chave: "corrigir", rotulo: "Corrigir", onEscolher: () => setAcao("corrigir") }]
                : []),
              { chave: "excluir", rotulo: "Excluir", onEscolher: () => setAcao("excluir") },
            ]}
          />
        </div>
      )}

      {acao === "atender" && (
        <FormularioDoAtendimento
          processoId={processoId}
          manifestacaoId={manifestacaoId}
          apontamento={apontamento}
          onFechar={fechar}
        />
      )}
      {acao === "corrigir" && texto !== undefined && (
        <FormularioDoApontamento
          processoId={processoId}
          manifestacaoId={manifestacaoId}
          documentos={documentos}
          texto={texto}
          apontamento={apontamento}
          onFechar={fechar}
        />
      )}
      {acao === "excluir" && (
        <div className="flex flex-wrap items-center justify-end gap-2 rounded-md border border-tint-danger-border p-3">
          <span className="mr-auto text-sm text-text-2">
            Excluir o item {apontamento.ordem}? Ele sai da lista e a trilha registra.
          </span>
          <Button size="sm" variant="ghost" disabled={excluir.isPending} onClick={fechar}>
            Cancelar
          </Button>
          <Button
            size="sm"
            disabled={excluir.isPending}
            onClick={() =>
              excluir.mutate(
                { apontamentoId: apontamento.id, versao: apontamento.versao },
                {
                  onSuccess: () => showToast(`Item ${apontamento.ordem} excluído.`),
                  onError: (erro) => {
                    showToast(mensagem(erro, "Não foi possível excluir o apontamento."))
                    fechar()
                  },
                },
              )
            }
          >
            {excluir.isPending ? "Excluindo..." : "Excluir Item"}
          </Button>
        </div>
      )}
    </li>
  )
}

/**
 * Registra ou corrige o apontamento. O trecho é conferido aqui, do mesmo jeito
 * que o servidor confere, para dizer antes de enviar que ele não está no texto.
 */
function FormularioDoApontamento({
  processoId,
  manifestacaoId,
  documentos,
  texto,
  apontamento,
  onFechar,
}: {
  processoId: string
  manifestacaoId: string
  documentos: TipoDocumento[]
  texto: string
  apontamento?: Apontamento
  onFechar: () => void
}) {
  const showToast = useToast()
  const id = useId()
  const registrar = useRegistrarApontamento(processoId, manifestacaoId)
  const corrigir = useCorrigirApontamento(processoId, manifestacaoId)
  const [rascunho, setRascunho] = useState<ApontamentoInput>(() => rascunhoDe(apontamento))
  const local = useRascunhoLocal(
    apontamento ? `apontamento:corrigir:${apontamento.id}` : `apontamento:novo:${manifestacaoId}`,
    rascunho,
    rascunhoDe(apontamento),
    setRascunho,
  )
  const pendente = registrar.isPending || corrigir.isPending
  const problema = problemaNoApontamento(rascunho, texto)
  const trechoFora = rascunho.trecho.trim().length > 0 && !trechoEstaNoTexto(rascunho.trecho, texto)

  const enviar = () => {
    const aoFalhar = (erro: unknown) => showToast(mensagem(erro, "Não foi possível salvar o apontamento."))
    if (apontamento) {
      corrigir.mutate(
        { apontamentoId: apontamento.id, apontamento: rascunho, versao: apontamento.versao },
        {
          onSuccess: () => {
            local.concluir()
            showToast(`Item ${apontamento.ordem} corrigido.`)
            onFechar()
          },
          onError: aoFalhar,
        },
      )
      return
    }
    registrar.mutate(rascunho, {
      onSuccess: (novo) => {
        local.concluir()
        showToast(`Item ${novo.ordem} registrado.`)
        onFechar()
      },
      onError: aoFalhar,
    })
  }

  return (
    <div className="flex flex-col gap-3 rounded-card border border-border bg-surface p-4">
      <RascunhoRecuperado recuperado={local.recuperado} onDescartar={local.descartar} />
      <CamposDoApontamento
        processoId={processoId}
        documentos={documentos}
        texto={texto}
        valor={rascunho}
        onChange={setRascunho}
        {...(apontamento ? { anterior: apontamento } : {})}
      />
      <div className="flex flex-wrap items-center justify-end gap-2">
        {problema && !trechoFora && (
          <span id={`${id}-motivo`} className="mr-auto text-sm text-text-3">
            {problema}
          </span>
        )}
        <Button
          size="sm"
          variant="ghost"
          disabled={pendente}
          onClick={() => {
            local.concluir()
            onFechar()
          }}
        >
          Cancelar
        </Button>
        <Button
          size="sm"
          disabled={pendente || problema !== null}
          ariaDescribedBy={problema && !trechoFora ? `${id}-motivo` : undefined}
          onClick={enviar}
        >
          {pendente ? "Salvando..." : apontamento ? "Salvar Correção" : "Registrar Apontamento"}
        </Button>
      </div>
    </div>
  )
}

/** Quem atende declara a forma; a justificativa e o cumprimento parcial pedem a nota. */
function FormularioDoAtendimento({
  processoId,
  manifestacaoId,
  apontamento,
  onFechar,
}: {
  processoId: string
  manifestacaoId: string
  apontamento: Apontamento
  onFechar: () => void
}) {
  const showToast = useToast()
  const id = useId()
  const atender = useAtenderApontamento(processoId, manifestacaoId)
  const [atendimento, setAtendimento] = useState<AtendimentoInput>(ATENDIMENTO_EM_BRANCO)
  const [versaoDigitada, setVersaoDigitada] = useState("")
  const local = useRascunhoLocal(
    `apontamento:atender:${apontamento.id}`,
    { atendimento, versaoDigitada },
    { atendimento: ATENDIMENTO_EM_BRANCO, versaoDigitada: "" },
    (valores) => {
      setAtendimento(valores.atendimento)
      setVersaoDigitada(valores.versaoDigitada)
    },
  )
  const forma = FORMAS_DE_ATENDIMENTO.find((f) => f.codigo === atendimento.forma)
  const temDocumento = apontamento.documentoAlvo !== undefined
  const mostraVersao = atendimento.forma === "DOCUMENT_RECTIFICATION" && temDocumento
  const problema = problemaNoAtendimento(atendimento, temDocumento)

  return (
    <div className="flex flex-col gap-3 rounded-md border border-border p-4">
      <RascunhoRecuperado recuperado={local.recuperado} onDescartar={local.descartar} />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <FormField label="Forma de Atendimento" required>
          <Dropdown
            value={atendimento.forma}
            onChange={(valor) => {
              const novaForma = valor as FormaDeAtendimento
              setAtendimento({
                ...atendimento,
                forma: novaForma,
                versaoQueAtendeu: novaForma === "DOCUMENT_RECTIFICATION" ? atendimento.versaoQueAtendeu : null,
              })
              if (novaForma !== "DOCUMENT_RECTIFICATION") setVersaoDigitada("")
            }}
            options={OPCOES_DE_FORMA}
          />
        </FormField>
        {mostraVersao && (
          <FormField
            label="Versão que Atendeu"
            htmlFor={`${id}-versao`}
            tip={`A versão de ${CATALOGO[apontamento.documentoAlvo as TipoDocumento].titulo} feita na plataforma.`}
          >
            <Input
              id={`${id}-versao`}
              inputMode="numeric"
              value={versaoDigitada}
              onChange={(e) => {
                const digitos = e.target.value.replace(/\D/g, "")
                setVersaoDigitada(digitos)
                setAtendimento({ ...atendimento, versaoQueAtendeu: digitos === "" ? null : Number(digitos) })
              }}
              placeholder="Opcional"
            />
          </FormField>
        )}
      </div>
      <p className="m-0 text-sm text-text-3">
        Situação ao salvar: <strong>{forma?.situacao === "nao_acolhido" ? "Não acolhido" : "Atendido"}</strong>.
      </p>
      <FormField
        label={
          atendimento.forma === "NOT_APPLICABLE_JUSTIFICATION"
            ? "Por que não se aplica"
            : atendimento.forma === "PARTIAL_COMPLIANCE"
              ? "O que ficou de fora e por quê"
              : "Nota"
        }
        required={forma?.pedeNota === true}
        htmlFor={`${id}-nota`}
      >
        <Textarea
          id={`${id}-nota`}
          rows={3}
          value={atendimento.nota}
          onChange={(e) => setAtendimento({ ...atendimento, nota: e.target.value })}
          placeholder={forma?.pedeNota ? "" : "Opcional"}
        />
      </FormField>
      <div className="flex flex-wrap items-center justify-end gap-2">
        {problema && (
          <span id={`${id}-motivo`} className="mr-auto text-sm text-text-3">
            {problema}
          </span>
        )}
        <Button
          size="sm"
          variant="ghost"
          disabled={atender.isPending}
          onClick={() => {
            local.concluir()
            onFechar()
          }}
        >
          Cancelar
        </Button>
        <Button
          size="sm"
          disabled={atender.isPending || problema !== null}
          ariaDescribedBy={problema ? `${id}-motivo` : undefined}
          onClick={() =>
            atender.mutate(
              { apontamentoId: apontamento.id, atendimento, versao: apontamento.versao },
              {
                onSuccess: (resolvido) => {
                  local.concluir()
                  showToast(`Item ${resolvido.ordem}: ${resolvido.situacaoRotulo.toLowerCase()}.`)
                  onFechar()
                },
                onError: (erro) => showToast(mensagem(erro, "Não foi possível registrar o atendimento.")),
              },
            )
          }
        >
          {atender.isPending ? "Salvando..." : "Salvar Atendimento"}
        </Button>
      </div>
    </div>
  )
}
