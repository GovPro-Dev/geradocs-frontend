"use client"

import { useId, useState } from "react"

import { Button, InfoBanner, Tag, ValidationMsg } from "@/components/ui"
import { IconSparkles } from "@/components/ui/icons"
import { InlineSpinner } from "@/components/shared/estados"
import { useToast } from "@/components/shared/providers"
import {
  useApontamentosDoDocumento,
  useAtenderComIa,
  useEstadoDaIa,
  useMarcarComoAtendido,
  useTrocarOndeSeLe,
  useVincularASecao,
} from "@/lib/api/hooks"
import type { RascunhoEtpComFontes } from "@/lib/api/authoring-client"
import { ehLimiteDaIa } from "@/lib/api/limite-da-ia"
import { ROTULO_DA_CONFERENCIA, TOM_DA_CONFERENCIA } from "@/lib/dominio"
import {
  abertos,
  apontamentosDaSecao,
  marcadosDeInicio,
  motivoParaNaoAtender,
  rotuloDoItem,
} from "@/lib/dominio/atender-apontamentos"
import { compararRevisao, revisaoMudouOTexto } from "@/lib/documentos/revisao"
import type { ApontamentoDoDocumento, TipoDocumento, TrocaNaSecao } from "@/lib/types"

/** A revisão que a IA devolveu e espera o servidor: o texto de antes e o sugerido, ligados aos itens. */
export interface AtendimentoPendente {
  secao: string
  /** O texto da seção quando o pedido saiu: é dele que a diferença parte. */
  base: string
  resultado: RascunhoEtpComFontes
}

/** A troca literal do "onde se lê, leia-se" que espera o servidor (ADR-116 do back-end). Não é proposta de IA. */
export interface TrocaPendente {
  secao: string
  /** O texto da seção quando o pedido saiu. */
  base: string
  troca: TrocaNaSecao
}

/**
 * Os apontamentos das manifestações que miram esta seção, e os do documento sem seção (ADR-114 do back-end). O
 * servidor marca quais vão à IA, que revisa o texto para atendê-los; a diferença aparece antes de aplicar. Marcar como
 * atendido fica com o servidor, item a item.
 */
export function ApontamentosDaSecao({
  processoId,
  tipo,
  secaoId,
  texto,
  destacado,
  pendente,
  atendidosNoTexto,
  onAtendimento,
  onAplicar,
  onDescartar,
  onAplicarTroca,
  onMarcados,
}: {
  processoId: string
  tipo: TipoDocumento
  secaoId: string
  /** O texto da seção agora, que a IA revisa. */
  texto: string
  /** O item que trouxe o servidor até aqui, pelo "Retificar". */
  destacado?: string
  pendente: AtendimentoPendente | null
  /** Os itens que o texto salvo atendeu com a proposta: a tela oferece marcá-los como atendidos. */
  atendidosNoTexto: string[]
  onAtendimento: (atendimento: AtendimentoPendente) => void
  onAplicar: (atendimento: AtendimentoPendente) => void
  onDescartar: (atendimento: AtendimentoPendente) => void
  onAplicarTroca: (troca: TrocaPendente) => void
  onMarcados: (ids: string[]) => void
}) {
  const showToast = useToast()
  const trocar = useTrocarOndeSeLe(processoId, tipo)
  // A troca vale para o texto de onde saiu: mudou a seção ou o texto, ela some, e o pedido se faz de novo.
  const [troca, setTroca] = useState<TrocaPendente | null>(null)
  const consulta = useApontamentosDoDocumento(processoId, tipo)
  const itens = apontamentosDaSecao(consulta.data?.itens ?? [], secaoId)
  const chave = itens.map((item) => `${item.apontamento.id}:${item.apontamento.versao}`).join(",")
  // A marcação começa pelo que pode ir, e recomeça quando a lista muda (outra seção, item novo, item resolvido).
  const [marcacao, setMarcacao] = useState<{ chave: string; ids: ReadonlySet<string> } | null>(null)
  const marcados =
    marcacao !== null && marcacao.chave === `${secaoId}|${chave}`
      ? marcacao.ids
      : new Set(marcadosDeInicio(itens))
  const alternar = (id: string, marcar: boolean) => {
    const novos = new Set(marcados)
    if (marcar) novos.add(id)
    else novos.delete(id)
    setMarcacao({ chave: `${secaoId}|${chave}`, ids: novos })
  }

  if (consulta.isPending || consulta.isError || itens.length === 0) {
    // Sem apontamento, o editor não ganha bloco vazio; o erro de leitura não trava a escrita da seção.
    return consulta.isError ? (
      <InfoBanner tone="warning">Não foi possível ler os apontamentos deste documento. Recarregue a página.</InfoBanner>
    ) : null
  }

  const naSecao = pendente !== null && pendente.secao === secaoId ? pendente : null
  const trocaNaSecao = troca !== null && troca.secao === secaoId && troca.base === texto ? troca : null
  const pedirTroca = (item: ApontamentoDoDocumento) =>
    trocar.mutate(
      { secaoId, texto, apontamentoIds: [item.apontamento.id] },
      {
        onSuccess: (resultado: TrocaNaSecao) => {
          if (resultado.apontamentoIds.length > 0) setTroca({ secao: secaoId, base: texto, troca: resultado })
          else showToast(resultado.recusados.map((recusado) => recusado.motivo).join(" "))
        },
        onError: (erro) => showToast(erro.message || "Não foi possível conferir a troca."),
      },
    )
  return (
    <section
      aria-labelledby={`apontamentos-${secaoId}`}
      className="flex flex-col gap-3 rounded-card border border-border bg-surface p-4"
    >
      <div className="flex flex-col gap-1">
        <h3 id={`apontamentos-${secaoId}`} className="m-0 font-display text-md font-bold text-text-1">
          Apontamentos desta seção
        </h3>
        <p className="m-0 text-sm text-text-3">
          {abertos(itens).length === 0
            ? "Todos os apontamentos desta seção foram resolvidos."
            : "Retifique o texto à mão ou marque os itens e peça à IA uma revisão que os atenda."}
        </p>
      </div>
      {atendidosNoTexto.length > 0 && (
        <MarcarOsAtendidos
          processoId={processoId}
          itens={itens.filter(
            (item) => atendidosNoTexto.includes(item.apontamento.id) && item.apontamento.situacao === "aberto",
          )}
          onMarcados={onMarcados}
        />
      )}
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {itens.map((item) => (
          <ItemDaSecao
            key={item.apontamento.id}
            processoId={processoId}
            secaoId={secaoId}
            item={item}
            marcado={marcados.has(item.apontamento.id)}
            destacado={item.apontamento.id === destacado}
            bloqueado={naSecao !== null || trocaNaSecao !== null}
            pendente={trocar.isPending}
            onAlternar={(marcar) => alternar(item.apontamento.id, marcar)}
            onTrocar={() => pedirTroca(item)}
          />
        ))}
      </ul>
      {trocaNaSecao ? (
        <DiferencaDaTroca
          pedido={trocaNaSecao}
          itens={itens}
          onAplicar={() => {
            setTroca(null)
            onAplicarTroca(trocaNaSecao)
          }}
          onDescartar={() => setTroca(null)}
        />
      ) : naSecao ? (
        <Diferenca atendimento={naSecao} itens={itens} onAplicar={onAplicar} onDescartar={onDescartar} />
      ) : (
        abertos(itens).length > 0 && (
          <AtenderComIa
            processoId={processoId}
            tipo={tipo}
            secaoId={secaoId}
            texto={texto}
            ids={abertos(itens)
              .map((item) => item.apontamento.id)
              .filter((id) => marcados.has(id))}
            onAtendimento={onAtendimento}
          />
        )
      )}
    </section>
  )
}

function ItemDaSecao({
  processoId,
  secaoId,
  item,
  marcado,
  destacado,
  bloqueado,
  pendente,
  onAlternar,
  onTrocar,
}: {
  processoId: string
  secaoId: string
  item: ApontamentoDoDocumento
  marcado: boolean
  destacado: boolean
  bloqueado: boolean
  /** A troca literal de algum item está em voo. */
  pendente: boolean
  onAlternar: (marcar: boolean) => void
  onTrocar: () => void
}) {
  const showToast = useToast()
  const vincular = useVincularASecao(processoId)
  const marcar = useMarcarComoAtendido(processoId)
  const { apontamento } = item
  const aberto = apontamento.situacao === "aberto"
  const rotulo = rotuloDoItem(item)
  return (
    <li
      className={`flex flex-col gap-2 rounded-md border px-3 py-2 ${destacado ? "border-royal bg-ice" : "border-border-soft"}`}
    >
      <label className={`flex items-start gap-2 ${aberto ? "cursor-pointer" : ""}`}>
        {aberto && (
          <input
            type="checkbox"
            className="mt-0.5 size-4 accent-royal"
            checked={marcado}
            disabled={bloqueado}
            aria-label={`Atender com IA: ${rotulo}`}
            onChange={(e) => onAlternar(e.target.checked)}
          />
        )}
        <span className="flex min-w-0 flex-col gap-1">
          <span className="text-xs text-text-3">{rotulo}</span>
          <span className="text-sm font-medium break-words text-text-1">{apontamento.resumo}</span>
          <span className="line-clamp-3 text-sm break-words text-text-2 italic">“{apontamento.trecho}”</span>
          <span className="flex flex-wrap gap-1.5">
            {!aberto && <Tag tone="success">{apontamento.formaRotulo ?? apontamento.situacaoRotulo}</Tag>}
            {!apontamento.secaoAlvo && <Tag tone="neutral">Do documento</Tag>}
            {item.conferencia && (
              <Tag tone={TOM_DA_CONFERENCIA[item.conferencia]}>{ROTULO_DA_CONFERENCIA[item.conferencia]}</Tag>
            )}
          </span>
          {aberto && item.motivoDesmarcado && (
            <span className="text-xs text-text-3">Vem desmarcado: {item.motivoDesmarcado}</span>
          )}
        </span>
      </label>
      {aberto && (
        <span className="flex flex-wrap gap-2">
          {/* Com a diferença na tela, a troca de outro item espera: ela partiria do texto de antes. */}
          {item.trocas.length > 0 && !bloqueado && (
            <Button size="sm" variant="secondary" disabled={pendente} onClick={onTrocar}>
              Aplicar Onde se Lê
            </Button>
          )}
          {!apontamento.secaoAlvo && (
            <Button
              size="sm"
              variant="ghost"
              disabled={vincular.isPending}
              onClick={() =>
                vincular.mutate(
                  { apontamento, secaoCodigo: secaoId },
                  {
                    onSuccess: () => showToast(`${rotulo} agora é desta seção.`),
                    onError: (erro) => showToast(erro.message || "Não foi possível vincular o apontamento."),
                  },
                )
              }
            >
              Vincular a esta seção
            </Button>
          )}
          <Button
            size="sm"
            variant="ghost"
            disabled={marcar.isPending}
            onClick={() =>
              marcar.mutate(apontamento, {
                onSuccess: () => showToast(`${rotulo} marcado como atendido. A versão sai na próxima geração.`),
                onError: (erro) => showToast(erro.message || "Não foi possível marcar o apontamento."),
              })
            }
          >
            Marcar como atendido
          </Button>
        </span>
      )}
    </li>
  )
}

function AtenderComIa({
  processoId,
  tipo,
  secaoId,
  texto,
  ids,
  onAtendimento,
}: {
  processoId: string
  tipo: TipoDocumento
  secaoId: string
  texto: string
  ids: string[]
  onAtendimento: (atendimento: AtendimentoPendente) => void
}) {
  const motivoId = useId()
  const estado = useEstadoDaIa()
  const atender = useAtenderComIa(processoId, tipo)
  const motivo = motivoParaNaoAtender(estado, texto, ids.length)
  return (
    <div className="flex flex-col gap-2">
      <span className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant="secondary"
          disabled={motivo !== null || atender.isPending}
          ariaDescribedBy={motivo ? motivoId : undefined}
          icon={<IconSparkles size={14} />}
          onClick={() =>
            atender.mutate(
              { secaoId, texto, apontamentoIds: ids },
              { onSuccess: (resultado) => onAtendimento({ secao: secaoId, base: texto, resultado }) },
            )
          }
        >
          Atender com IA
        </Button>
        {atender.isPending && <InlineSpinner label="A IA está revisando o texto... aguarde." />}
        {motivo && (
          <span id={motivoId} className="text-xs text-text-muted">
            {motivo}
          </span>
        )}
      </span>
      {atender.isError && !ehLimiteDaIa(atender.error) && (
        <ValidationMsg
          type="error"
          msg={atender.error.message || "Não foi possível atender com a IA. Tente novamente."}
        />
      )}
    </div>
  )
}

function Diferenca({
  atendimento,
  itens,
  onAplicar,
  onDescartar,
}: {
  atendimento: AtendimentoPendente
  itens: ApontamentoDoDocumento[]
  onAplicar: (atendimento: AtendimentoPendente) => void
  onDescartar: (atendimento: AtendimentoPendente) => void
}) {
  const { base, resultado } = atendimento
  const mudou = revisaoMudouOTexto(base, resultado.content)
  const atendidos = itens.filter((item) => resultado.apontamentoIds?.includes(item.apontamento.id))
  return (
    <article className="flex animate-ia-surgir flex-col gap-2.5 border-t border-border-soft pt-3">
      <h4 className="m-0 text-sm font-semibold text-text-1">Revisão da IA para atender</h4>
      {atendidos.length > 0 && (
        <ul className="m-0 flex list-disc flex-col gap-0.5 pl-5 text-xs text-text-3">
          {atendidos.map((item) => (
            <li key={item.apontamento.id}>
              {rotuloDoItem(item)} · {item.apontamento.resumo}
            </li>
          ))}
        </ul>
      )}
      {mudou ? (
        <DiferencaDoTexto antes={base} depois={resultado.content} />
      ) : (
        <p role="status" className="m-0 text-sm text-text-2">
          A IA não mudou o texto. Retifique à mão ou descarte a revisão.
        </p>
      )}
      {resultado.missingFacts.length > 0 && (
        <InfoBanner tone="warning">
          Faltam dados para atender por completo: {resultado.missingFacts.join("; ")}
        </InfoBanner>
      )}
      <span className="flex gap-2">
        {mudou && (
          <Button size="sm" onClick={() => onAplicar(atendimento)}>
            Aplicar ao texto
          </Button>
        )}
        <Button size="sm" variant="ghost" onClick={() => onDescartar(atendimento)}>
          Descartar
        </Button>
      </span>
    </article>
  )
}

/** O texto de antes e o de depois, palavra a palavra: o removido riscado, o incluído realçado. */
export function DiferencaDoTexto({ antes, depois }: { antes: string; depois: string }) {
  return (
    <p className="m-0 whitespace-pre-line text-sm leading-relaxed text-text-2">
      {compararRevisao(antes, depois).map((trecho, i) =>
        trecho.tipo === "igual" ? (
          <span key={i}>{trecho.texto}</span>
        ) : trecho.tipo === "removido" ? (
          <del key={i} className="bg-tint-danger-bg text-tint-danger-fg">
            <span className="sr-only">Removido: </span>
            {trecho.texto}
          </del>
        ) : (
          <ins key={i} className="bg-tint-success-bg text-tint-success-fg no-underline">
            <span className="sr-only">Incluído: </span>
            {trecho.texto}
          </ins>
        ),
      )}
    </p>
  )
}

/** A troca literal antes de entrar no texto: a diferença, o item trocado, e aplicar ou descartar. */
function DiferencaDaTroca({
  pedido,
  itens,
  onAplicar,
  onDescartar,
}: {
  pedido: TrocaPendente
  itens: ApontamentoDoDocumento[]
  onAplicar: () => void
  onDescartar: () => void
}) {
  const trocados = itens.filter((item) => pedido.troca.apontamentoIds.includes(item.apontamento.id))
  return (
    <article className="flex flex-col gap-2.5 border-t border-border-soft pt-3">
      <h4 className="m-0 text-sm font-semibold text-text-1">Troca do Onde se Lê</h4>
      <ul className="m-0 flex list-disc flex-col gap-0.5 pl-5 text-xs text-text-3">
        {trocados.map((item) => (
          <li key={item.apontamento.id}>
            {rotuloDoItem(item)} · {item.apontamento.resumo}
          </li>
        ))}
      </ul>
      <DiferencaDoTexto antes={pedido.base} depois={pedido.troca.conteudo} />
      <span className="flex gap-2">
        <Button size="sm" onClick={onAplicar}>
          Aplicar ao texto
        </Button>
        <Button size="sm" variant="ghost" onClick={onDescartar}>
          Descartar
        </Button>
      </span>
    </article>
  )
}

export function MarcarOsAtendidos({
  processoId,
  itens,
  onMarcados,
}: {
  processoId: string
  itens: ApontamentoDoDocumento[]
  onMarcados: (ids: string[]) => void
}) {
  const showToast = useToast()
  const marcar = useMarcarComoAtendido(processoId)
  const [pendente, setPendente] = useState(false)
  if (itens.length === 0) return null
  const marcarTodos = async () => {
    setPendente(true)
    const feitos: string[] = []
    for (const item of itens) {
      try {
        await marcar.mutateAsync(item.apontamento)
        feitos.push(item.apontamento.id)
      } catch (erro) {
        showToast(`${rotuloDoItem(item)}: ${(erro as Error).message || "não foi possível marcar."}`)
      }
    }
    setPendente(false)
    if (feitos.length > 0) {
      onMarcados(feitos)
      showToast("Itens marcados como atendidos. A versão sai na próxima geração.")
    }
  }
  return (
    <InfoBanner tone="success">
      <span className="flex flex-col gap-2">
        <span>
          O texto salvo veio da revisão para atender {itens.length === 1 ? "o item" : "os itens"}{" "}
          {itens.map(rotuloDoItem).join("; ")}. Se ele atende, marque como atendido.
        </span>
        <span className="flex items-center gap-2">
          <Button size="sm" disabled={pendente} onClick={() => void marcarTodos()}>
            Marcar como atendido
          </Button>
          <Button size="sm" variant="ghost" disabled={pendente} onClick={() => onMarcados([])}>
            Agora não
          </Button>
          {pendente && <InlineSpinner label="Marcando..." />}
        </span>
      </span>
    </InfoBanner>
  )
}
