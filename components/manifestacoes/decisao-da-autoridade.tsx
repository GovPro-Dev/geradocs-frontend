"use client"

import Link from "next/link"
import { useId, useState } from "react"

import { Button, ChoiceCard, FormField, InfoBanner, Select, Tag, Textarea } from "@/components/ui"
import { ErrorState, LoadingState } from "@/components/shared/estados"
import { useToast } from "@/components/shared/providers"
import { RascunhoRecuperado } from "@/components/shared/rascunho-recuperado"
import {
  useDecisoesDaAutoridade,
  useDesfazerDecisaoDaAutoridade,
  useManifestacoes,
  useRegistrarDecisaoDaAutoridade,
} from "@/lib/api/hooks"
import { rotaDoProcesso, rotaDoProcessoNovo } from "@/lib/documentos/rotas"
import {
  encerraOProcesso,
  podeAbrirProcessoNovo,
  problemaNaDecisao,
  problemaNoMotivoDeDesfazer,
  ROTULO_DO_DESFECHO,
} from "@/lib/dominio"
import { formatDataHora } from "@/lib/format"
import { useAbrirComRascunho, useRascunhoLocal } from "@/lib/navegador/rascunho-local"
import type { DecisaoDaAutoridade as Decisao, DesfechoDaDecisao, Processo } from "@/lib/types"

const DESFECHOS: Array<{ desfecho: DesfechoDaDecisao; desc: string }> = [
  { desfecho: "ARCHIVED", desc: "Encerra o processo, que não reabre." },
  { desfecho: "REVOKED", desc: "Encerra o processo, que não reabre." },
  { desfecho: "ANNULLED", desc: "Encerra o processo, que não reabre." },
  { desfecho: "SANITATION", desc: "Tira a sugestão; o processo segue aberto." },
]

/**
 * A decisão da autoridade sobre o arquivamento sugerido (ADR-125 do back-end).
 * Aparece com o arquivamento sugerido ou com registro feito. O servidor aponta
 * a manifestação do tipo decisão e o desfecho: arquivado, revogado e anulado
 * encerram o processo; o retorno para saneamento tira a situação. O último
 * registro vigente pode ser desfeito com o motivo; nada é apagado. Com a
 * decisão que encerra, o processo novo pode ser aberto a partir deste
 * (ADR-126), e então o registro não se desfaz mais.
 */
export function DecisaoDaAutoridade({
  processo,
}: {
  processo: Pick<Processo, "id" | "status" | "arquivamentoSugeridoEm" | "decisaoDaAutoridade" | "processoNovo">
}) {
  const tituloId = useId()
  const [registrando, setRegistrando] = useState(false)
  const decisoes = useDecisoesDaAutoridade(processo.id)
  const registros = decisoes.data ?? []
  const sugerido = processo.arquivamentoSugeridoEm !== undefined
  const encerrado = processo.status === "concluido"
  const podeRegistrar = sugerido && !encerrado && decisoes.isSuccess
  // O registro digitado e não confirmado volta aberto depois de atualizar a página (decisão 150).
  useAbrirComRascunho(podeRegistrar ? `decisao:${processo.id}` : null, () => setRegistrando(true))

  if (!sugerido && registros.length === 0) return null
  // O último vigente é o de maior versão do despacho: só ele se desfaz.
  const ultimo = registros
    .filter((registro) => registro.vigente)
    .reduce<Decisao | null>((maior, r) => (maior && maior.versaoDoDespacho >= r.versaoDoDespacho ? maior : r), null)

  return (
    <section
      aria-labelledby={tituloId}
      className="flex flex-col gap-4 rounded-card border border-border bg-surface p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 id={tituloId} className="m-0 font-display text-md font-bold text-text-1">
            Decisão da Autoridade
          </h2>
          <p className="m-0 mt-0.5 text-sm text-text-3">
            Registra o que a autoridade decidiu diante do despacho de sugestão, com a manifestação que traz a decisão.
          </p>
        </div>
        {podeRegistrar && !registrando && (
          <Button size="sm" onClick={() => setRegistrando(true)}>
            Registrar Decisão
          </Button>
        )}
      </div>

      {sugerido && encerrado && (
        <InfoBanner tone="info">O processo está encerrado. Reabra-o para registrar a decisão da autoridade.</InfoBanner>
      )}

      {processo.processoNovo ? (
        <InfoBanner tone="info">
          Processo novo aberto a partir deste:{" "}
          <Link href={rotaDoProcesso(processo.processoNovo.processoId)} className="font-mono font-semibold text-royal">
            {processo.processoNovo.numero}
          </Link>
          . O registro da decisão não pode mais ser desfeito.
        </InfoBanner>
      ) : (
        podeAbrirProcessoNovo(processo) && (
          <InfoBanner tone="info">
            O processo encerrado pode recomeçar num processo novo, com os pontos de atenção daqui.{" "}
            <Link href={rotaDoProcessoNovo(processo.id)} className="font-semibold text-royal">
              Abrir Processo Novo
            </Link>
          </InfoBanner>
        )
      )}

      {registrando && podeRegistrar && (
        <Registro processoId={processo.id} registros={registros} onFechar={() => setRegistrando(false)} />
      )}

      {decisoes.isPending ? (
        <LoadingState label="Carregando os registros..." />
      ) : decisoes.isError ? (
        <ErrorState message={decisoes.error.message} onRetry={() => void decisoes.refetch()} />
      ) : registros.length === 0 ? (
        !registrando && <p className="m-0 text-sm text-text-3">Nenhuma decisão registrada.</p>
      ) : (
        <ul aria-label="Registros da decisão da autoridade" className="m-0 flex list-none flex-col gap-3 p-0">
          {registros.map((registro) => (
            <Registrado
              key={registro.id}
              processoId={processo.id}
              registro={registro}
              desfazivel={registro.id === ultimo?.id}
              processoNovo={processo.processoNovo?.numero}
            />
          ))}
        </ul>
      )}
    </section>
  )
}

/**
 * O formulário: a manifestação ativa do tipo decisão que ainda não sustenta
 * registro vigente, o desfecho e a observação. Sem manifestação assim, o aviso
 * diz o que anexar.
 */
function Registro({
  processoId,
  registros,
  onFechar,
}: {
  processoId: string
  registros: Decisao[]
  onFechar: () => void
}) {
  const showToast = useToast()
  const manifestacaoId = useId()
  const observacaoId = useId()
  const problemaId = useId()
  const manifestacoes = useManifestacoes(processoId)
  const registrar = useRegistrarDecisaoDaAutoridade(processoId)
  const [escolhida, setEscolhida] = useState("")
  const [desfecho, setDesfecho] = useState<DesfechoDaDecisao | null>(null)
  const [observacao, setObservacao] = useState("")
  const local = useRascunhoLocal(
    `decisao:${processoId}`,
    { escolhida, desfecho, observacao },
    { escolhida: "", desfecho: null, observacao: "" },
    (valores) => {
      setEscolhida(valores.escolhida)
      setDesfecho(valores.desfecho)
      setObservacao(valores.observacao)
    },
  )

  if (manifestacoes.isPending) return <LoadingState label="Carregando as manifestações..." />
  if (manifestacoes.isError) {
    return <ErrorState message={manifestacoes.error.message} onRetry={() => void manifestacoes.refetch()} />
  }
  const sustentam = new Set(registros.filter((r) => r.vigente).map((r) => r.manifestacaoId))
  const elegiveis = manifestacoes.data.filter(
    (m) => !m.excluida && m.tipo === "AUTHORITY_DECISION" && !sustentam.has(m.id),
  )
  if (elegiveis.length === 0) {
    return (
      <div className="flex flex-col gap-3 rounded-md border border-border p-4">
        <InfoBanner tone="info">
          Anexe a manifestação do tipo Homologação ou decisão da autoridade com o que a autoridade decidiu para registrar
          o desfecho.
        </InfoBanner>
        <Button size="sm" variant="ghost" className="self-end" onClick={onFechar}>
          Fechar
        </Button>
      </div>
    )
  }
  const problema = problemaNaDecisao(escolhida, desfecho, observacao)

  return (
    <div className="flex flex-col gap-4 rounded-md border border-border p-4">
      <RascunhoRecuperado recuperado={local.recuperado} onDescartar={local.descartar} />
      <FormField label="Manifestação com a decisão" required htmlFor={manifestacaoId}>
        <Select id={manifestacaoId} value={escolhida} onChange={(e) => setEscolhida(e.target.value)}>
          <option value="">Escolha a manifestação</option>
          {elegiveis.map((m) => (
            <option key={m.id} value={m.id}>
              {m.rotulo}
            </option>
          ))}
        </Select>
      </FormField>

      <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
        <legend className="mb-1.5 p-0 text-sm font-semibold text-text-2">Desfecho</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {DESFECHOS.map((opcao) => (
            <ChoiceCard
              key={opcao.desfecho}
              size="small"
              selected={desfecho === opcao.desfecho}
              onClick={() => setDesfecho(opcao.desfecho)}
              title={ROTULO_DO_DESFECHO[opcao.desfecho]}
              desc={opcao.desc}
            />
          ))}
        </div>
      </fieldset>

      <FormField label="Observação" hint="Opcional, até 1.000 caracteres." htmlFor={observacaoId}>
        <Textarea id={observacaoId} rows={3} value={observacao} onChange={(e) => setObservacao(e.target.value)} />
      </FormField>

      {desfecho !== null && encerraOProcesso(desfecho) && (
        <InfoBanner tone="warning">
          O processo será encerrado como {ROTULO_DO_DESFECHO[desfecho].toLowerCase()} e não poderá ser reaberto. Se o
          registro for engano, ele pode ser desfeito com o motivo.
        </InfoBanner>
      )}

      <div className="flex flex-wrap items-center justify-end gap-2">
        {problema && (
          <span id={problemaId} className="mr-auto text-sm text-text-3">
            {problema}
          </span>
        )}
        <Button
          size="sm"
          variant="ghost"
          disabled={registrar.isPending}
          onClick={() => {
            local.concluir()
            onFechar()
          }}
        >
          Cancelar
        </Button>
        <Button
          size="sm"
          disabled={registrar.isPending || problema !== null}
          ariaDescribedBy={problema ? problemaId : undefined}
          onClick={() =>
            registrar.mutate(
              // O botão só libera com o desfecho escolhido: `problema` cobra.
              { manifestacaoId: escolhida, desfecho: desfecho as DesfechoDaDecisao, observacao },
              {
                onSuccess: (registrada) => {
                  local.concluir()
                  showToast(`Decisão registrada: ${registrada.desfechoRotulo}.`)
                  onFechar()
                },
                onError: (erro) => showToast(erro.message),
              },
            )
          }
        >
          {registrar.isPending ? "Registrando..." : "Registrar"}
        </Button>
      </div>
    </div>
  )
}

/**
 * Um registro: o desfecho, a manifestação, quem registrou e, se desfeito, quem, quando e por quê.
 *
 * @param processoNovo o número do processo novo aberto a partir deste: com ele, o último vigente não se desfaz
 */
function Registrado({
  processoId,
  registro,
  desfazivel: ultimoVigente,
  processoNovo,
}: {
  processoId: string
  registro: Decisao
  desfazivel: boolean
  processoNovo: string | undefined
}) {
  const [desfazendo, setDesfazendo] = useState(false)
  const desfazivel = ultimoVigente && processoNovo === undefined
  useAbrirComRascunho(desfazivel ? `decisao:desfazer:${registro.id}` : null, () => setDesfazendo(true))
  return (
    <li className="flex flex-col gap-2 rounded-md border border-border p-4">
      <div className="flex flex-wrap items-center gap-2">
        <Tag tone={registro.vigente ? (registro.encerra ? "neutral" : "warning") : "info"}>
          {registro.desfechoRotulo}
        </Tag>
        {!registro.vigente && <Tag tone="neutral">Desfeito</Tag>}
        <span className="text-sm font-semibold text-text-1">{registro.manifestacaoRotulo}</span>
        {desfazivel && !desfazendo && (
          <Button size="sm" variant="secondary" className="ml-auto" onClick={() => setDesfazendo(true)}>
            Desfazer Registro
          </Button>
        )}
      </div>
      <p className="m-0 text-sm text-text-3">
        Registrado por {registro.registradaPor} em {formatDataHora(registro.registradaEm)}, sobre a versão{" "}
        {registro.versaoDoDespacho} do despacho de sugestão.
      </p>
      {registro.observacao && <p className="m-0 text-sm whitespace-pre-wrap text-text-2">{registro.observacao}</p>}
      {registro.desfeita && (
        <p className="m-0 text-sm text-text-3">
          Desfeito por {registro.desfeita.por} em {formatDataHora(registro.desfeita.em)}: {registro.desfeita.motivo}
        </p>
      )}
      {ultimoVigente && processoNovo !== undefined && (
        <p className="m-0 text-sm text-text-3">
          Não se desfaz: o processo novo <span className="font-mono">{processoNovo}</span> foi aberto a partir desta
          decisão.
        </p>
      )}
      {desfazendo && <Desfazer processoId={processoId} registro={registro} onFechar={() => setDesfazendo(false)} />}
    </li>
  )
}

/** O motivo e a confirmação. O desfecho que encerrava devolve o processo à elaboração. */
function Desfazer({ processoId, registro, onFechar }: { processoId: string; registro: Decisao; onFechar: () => void }) {
  const showToast = useToast()
  const motivoId = useId()
  const problemaId = useId()
  const desfazer = useDesfazerDecisaoDaAutoridade(processoId)
  const [motivo, setMotivo] = useState("")
  const local = useRascunhoLocal(`decisao:desfazer:${registro.id}`, { motivo }, { motivo: "" }, (valores) =>
    setMotivo(valores.motivo),
  )
  const problema = problemaNoMotivoDeDesfazer(motivo)

  return (
    <div className="flex flex-col gap-3 border-t border-border pt-3">
      <RascunhoRecuperado recuperado={local.recuperado} onDescartar={local.descartar} />
      <FormField label="Por que o registro é desfeito" required htmlFor={motivoId}>
        <Textarea id={motivoId} rows={3} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
      </FormField>
      <p className="m-0 text-sm text-text-3">
        {registro.encerra
          ? "O processo volta à elaboração e ao arquivamento sugerido. O registro fica no histórico."
          : "O processo volta ao arquivamento sugerido. O registro fica no histórico."}
      </p>
      <div className="flex flex-wrap items-center justify-end gap-2">
        {problema && (
          <span id={problemaId} className="mr-auto text-sm text-text-3">
            {problema}
          </span>
        )}
        <Button
          size="sm"
          variant="ghost"
          disabled={desfazer.isPending}
          onClick={() => {
            local.concluir()
            onFechar()
          }}
        >
          Cancelar
        </Button>
        <Button
          size="sm"
          variant="danger-soft"
          disabled={desfazer.isPending || problema !== null}
          ariaDescribedBy={problema ? problemaId : undefined}
          onClick={() =>
            desfazer.mutate(
              { decisaoId: registro.id, motivo },
              {
                onSuccess: () => {
                  local.concluir()
                  showToast("Registro da decisão desfeito.")
                  onFechar()
                },
                onError: (erro) => showToast(erro.message),
              },
            )
          }
        >
          {desfazer.isPending ? "Desfazendo..." : "Confirmar e Desfazer"}
        </Button>
      </div>
    </div>
  )
}
