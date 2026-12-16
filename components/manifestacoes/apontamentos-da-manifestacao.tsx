"use client"

import { useId, useState } from "react"

import { Button, Dropdown, FormField, InfoBanner, Input, Tag, Textarea, ValidationMsg } from "@/components/ui"
import { IconPlus } from "@/components/ui/icons"
import { useToast } from "@/components/shared/providers"
import {
  useAtenderApontamento,
  useCorrigirApontamento,
  useExcluirApontamento,
  useReabrirApontamento,
  useRegistrarApontamento,
  useSecoes,
  useTextoDaManifestacao,
} from "@/lib/api/hooks"
import { CATALOGO } from "@/lib/documentos/catalogo"
import {
  FORMAS_DE_ATENDIMENTO,
  problemaNoApontamento,
  problemaNoAtendimento,
  trechoEstaNoTexto,
} from "@/lib/dominio"
import { formatDataHora } from "@/lib/format"
import type {
  Apontamento,
  ApontamentoInput,
  AtendimentoInput,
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

/** O valor do seletor para "sem documento": o item é do processo. */
const DO_PROCESSO = ""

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
  const texto = useTextoDaManifestacao(processoId, manifestacao.id, podeMudar)
  const precisaTranscricao = texto.data?.precisaTranscricao === true

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="m-0 font-display text-lg font-bold text-text-1">Apontamentos</h2>
        {/* Sem o texto não há onde conferir o trecho: o aviso abaixo diz o que fazer. */}
        {podeMudar && !registrando && texto.isSuccess && !precisaTranscricao && (
          <Button size="sm" icon={<IconPlus size={13} strokeWidth={2.5} />} onClick={() => setRegistrando(true)}>
            Novo Apontamento
          </Button>
        )}
      </div>

      {podeMudar && precisaTranscricao && (
        <InfoBanner tone="warning">
          O arquivo da manifestação não tem texto. Cole a transcrição antes de registrar o apontamento.
        </InfoBanner>
      )}

      {podeMudar && texto.isError && (
        <InfoBanner tone="danger">
          {mensagem(texto.error, "Não foi possível ler o texto da manifestação.")} Recarregue a página para registrar ou
          corrigir apontamentos.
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
          {podeMudar && " Registre cada pedido da manifestação, com o trecho copiado dela."}
        </p>
      ) : (
        <ol className="m-0 flex list-none flex-col gap-3 p-0">
          {apontamentos.map((apontamento) => (
            <ItemDoApontamento
              key={apontamento.id}
              processoId={processoId}
              manifestacaoId={manifestacao.id}
              apontamento={apontamento}
              documentos={documentos}
              texto={texto.data?.texto}
              podeMudar={podeMudar}
            />
          ))}
        </ol>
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
}: {
  processoId: string
  manifestacaoId: string
  apontamento: Apontamento
  documentos: TipoDocumento[]
  texto: string | undefined
  podeMudar: boolean
}) {
  const showToast = useToast()
  const [acao, setAcao] = useState<Acao>("nenhuma")
  const reabrir = useReabrirApontamento(processoId, manifestacaoId)
  const excluir = useExcluirApontamento(processoId, manifestacaoId)
  const aberto = apontamento.situacao === "aberto"
  const fechar = () => setAcao("nenhuma")

  return (
    <li className="flex flex-col gap-2.5 rounded-card border border-border bg-surface p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-sm font-bold text-text-2">Item {apontamento.ordem}</span>
        <Tag tone={TOM_DA_SITUACAO[apontamento.situacao]}>{apontamento.situacaoRotulo}</Tag>
        {apontamento.condicionaSeguimento && <Tag tone="violet">Condiciona o seguimento</Tag>}
        <span className="text-sm text-text-3">{alvo(apontamento)}</span>
      </div>
      <p className="m-0 text-base font-medium break-words text-text-1">{apontamento.resumo}</p>
      <blockquote className="m-0 border-l-2 border-border py-0.5 pl-3 text-sm break-words text-text-2 italic">
        “{apontamento.trecho}”
        <span className="ml-1 text-xs text-text-muted not-italic">
          {apontamento.pagina ? `p. ${apontamento.pagina} · ` : ""}revisão {apontamento.revisaoDeOrigem}
        </span>
      </blockquote>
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
          {texto !== undefined && (
            <Button size="sm" variant="ghost" onClick={() => setAcao("corrigir")}>
              Corrigir
            </Button>
          )}
          <Button size="sm" variant="ghost" onClick={() => setAcao("excluir")}>
            Excluir
          </Button>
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
  const [paginaDigitada, setPaginaDigitada] = useState(apontamento?.pagina ? String(apontamento.pagina) : "")
  const secoes = useSecoes(processoId, rascunho.documentoAlvo ?? "ETP", rascunho.documentoAlvo !== null)
  const pendente = registrar.isPending || corrigir.isPending
  const problema = problemaNoApontamento(rascunho, texto)
  const trechoFora = rascunho.trecho.trim().length > 0 && !trechoEstaNoTexto(rascunho.trecho, texto)

  // O documento que saiu do processo continua escolhido no item antigo, para a correção não o perder.
  const opcoesDeDocumento = [
    { value: DO_PROCESSO, label: "Processo (sem documento)" },
    ...Array.from(new Set([...documentos, ...(apontamento?.documentoAlvo ? [apontamento.documentoAlvo] : [])])).map(
      (t) => ({ value: t, label: CATALOGO[t].titulo }),
    ),
  ]
  const opcoesDeSecao = [
    { value: "", label: "Sem seção" },
    ...(secoes.data ?? []).map((s) => ({ value: s.id, label: s.titulo })),
    ...(apontamento?.secaoAlvo &&
    rascunho.documentoAlvo === apontamento.documentoAlvo &&
    !(secoes.data ?? []).some((s) => s.id === apontamento.secaoAlvo?.codigo)
      ? [{ value: apontamento.secaoAlvo.codigo, label: apontamento.secaoAlvo.titulo }]
      : []),
  ]

  const enviar = () => {
    const aoFalhar = (erro: unknown) => showToast(mensagem(erro, "Não foi possível salvar o apontamento."))
    if (apontamento) {
      corrigir.mutate(
        { apontamentoId: apontamento.id, apontamento: rascunho, versao: apontamento.versao },
        {
          onSuccess: () => {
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
        showToast(`Item ${novo.ordem} registrado.`)
        onFechar()
      },
      onError: aoFalhar,
    })
  }

  return (
    <div className="flex flex-col gap-3 rounded-card border border-border bg-surface p-4">
      <FormField label="Resumo" required htmlFor={`${id}-resumo`}>
        <Textarea
          id={`${id}-resumo`}
          rows={2}
          value={rascunho.resumo}
          onChange={(e) => setRascunho({ ...rascunho, resumo: e.target.value })}
          placeholder="O que a manifestação pede, em uma frase."
        />
      </FormField>
      <FormField
        label="Trecho da Manifestação"
        required
        htmlFor={`${id}-trecho`}
        hint="Copie do arquivo, exatamente como está. Quebras de linha e espaços a mais não contam."
      >
        <Textarea
          id={`${id}-trecho`}
          rows={4}
          value={rascunho.trecho}
          onChange={(e) => setRascunho({ ...rascunho, trecho: e.target.value })}
        />
        {trechoFora && (
          <ValidationMsg
            type="error"
            msg="O trecho não está no texto da manifestação. Copie o trecho exatamente como está nela."
          />
        )}
      </FormField>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <FormField label="Página" htmlFor={`${id}-pagina`} tip="Em branco no PDF com texto, a plataforma acha a página.">
          <Input
            id={`${id}-pagina`}
            inputMode="numeric"
            value={paginaDigitada}
            onChange={(e) => {
              const digitos = e.target.value.replace(/\D/g, "")
              setPaginaDigitada(digitos)
              setRascunho({ ...rascunho, pagina: digitos === "" ? null : Number(digitos) })
            }}
            placeholder="Opcional"
          />
        </FormField>
        <FormField label="Documento">
          <Dropdown
            value={rascunho.documentoAlvo ?? DO_PROCESSO}
            onChange={(valor) =>
              setRascunho({
                ...rascunho,
                documentoAlvo: valor === DO_PROCESSO ? null : (valor as TipoDocumento),
                secaoAlvo: null,
              })
            }
            options={opcoesDeDocumento}
          />
        </FormField>
        <FormField label="Seção">
          {rascunho.documentoAlvo === null ? (
            <p className="m-0 py-2 text-sm text-text-muted">Escolha o documento primeiro.</p>
          ) : secoes.isPending ? (
            <p className="m-0 py-2 text-sm text-text-muted">Carregando as seções...</p>
          ) : secoes.isError ? (
            <p className="m-0 py-2 text-sm text-danger">Não foi possível carregar as seções.</p>
          ) : (
            <Dropdown
              value={rascunho.secaoAlvo ?? ""}
              onChange={(valor) => setRascunho({ ...rascunho, secaoAlvo: valor === "" ? null : valor })}
              options={opcoesDeSecao}
            />
          )}
        </FormField>
      </div>
      <label htmlFor={`${id}-condiciona`} className="flex cursor-pointer items-start gap-2 text-sm text-text-2">
        <input
          id={`${id}-condiciona`}
          type="checkbox"
          className="mt-0.5 size-4 accent-royal"
          checked={rascunho.condicionaSeguimento}
          onChange={(e) => setRascunho({ ...rascunho, condicionaSeguimento: e.target.checked })}
        />
        <span>Condiciona o seguimento do processo (por exemplo, &quot;desde que observadas as diligências&quot;).</span>
      </label>
      <div className="flex flex-wrap items-center justify-end gap-2">
        {problema && !trechoFora && (
          <span id={`${id}-motivo`} className="mr-auto text-sm text-text-3">
            {problema}
          </span>
        )}
        <Button size="sm" variant="ghost" disabled={pendente} onClick={onFechar}>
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
  const [atendimento, setAtendimento] = useState<AtendimentoInput>({
    forma: "DOCUMENT_RECTIFICATION",
    nota: "",
    versaoQueAtendeu: null,
  })
  const [versaoDigitada, setVersaoDigitada] = useState("")
  const forma = FORMAS_DE_ATENDIMENTO.find((f) => f.codigo === atendimento.forma)
  const temDocumento = apontamento.documentoAlvo !== undefined
  const mostraVersao = atendimento.forma === "DOCUMENT_RECTIFICATION" && temDocumento
  const problema = problemaNoAtendimento(atendimento, temDocumento)

  return (
    <div className="flex flex-col gap-3 rounded-md border border-border p-4">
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
        <Button size="sm" variant="ghost" disabled={atender.isPending} onClick={onFechar}>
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
