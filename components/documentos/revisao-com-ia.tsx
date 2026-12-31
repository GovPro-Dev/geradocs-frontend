"use client"

import { useEffect, useId, useRef, useState } from "react"

import { MarcarOsAtendidos } from "@/components/documentos/apontamentos-da-secao"
import { Button, InfoBanner } from "@/components/ui"
import { IaTrabalhando } from "@/components/shared/ia-magica"
import { useToast } from "@/components/shared/providers"
import { acompanharIa } from "@/lib/api/acompanhar-ia"
import {
  useApontamentosDoDocumento,
  useAtenderComIa,
  useAtualizarSecao,
  useEstadoDaIa,
  useIaDisponivel,
  useRejeitarPropostaDeIa,
  useRevisarSecao,
  useTrocarOndeSeLe,
} from "@/lib/api/hooks"
import { ehLimiteDaIa, MOTIVO_DO_LIMITE_ESGOTADO } from "@/lib/api/limite-da-ia"
import { LIMITE_DO_TEXTO_PARA_A_IA, textoGrandeDemaisParaAIa } from "@/lib/documentos/orientacao"
import { compararRevisao, revisaoMudouOTexto } from "@/lib/documentos/revisao"
import {
  abertos,
  abertosSemSecao,
  motivoParaNaoAtender,
  rotuloDoItem,
  secoesApontadas,
} from "@/lib/dominio/atender-apontamentos"
import { formatContagemBR } from "@/lib/format"
import type { ApontamentoDoDocumento, SecaoDocumento, TipoDocumento } from "@/lib/types"
import { avisoDasTabelas, semLinhasEmBranco } from "@/lib/dominio/tabela"

type Sugestao = {
  secaoId: string
  titulo: string
  atual: string
  sugerido: string
  /** No modo "atender apontamentos" (ADR-116 do back-end): a proposta da IA, quando houve, e os itens atendidos. */
  propostaId?: string
  atendidos?: { trocados: string[]; porIa: string[] }
  /** Os documentos incorporados que a IA consultou para esta sugestão (§159). */
  consultados?: string[]
}

type Resultado = {
  modo: "revisar" | "atender"
  sugestoes: Sugestao[]
  semMudanca: number
  falhas: string[]
  erro?: string
  /** Seções que passam do texto que a IA recebe: não vão ao servidor, e a tela diz por quê. */
  grandes: { titulo: string; tamanho: number }[]
  /**
   * Seções sem texto, que ficam fora da revisão. Teste de tela em produção, 10/12/2026: a geração de uma seção do TR
   * falhou três vezes, ela ficou vazia, e a revisão disse "2 com sugestão · 16 sem alteração" sem mencioná-la.
   */
  vazias: string[]
  /** No modo "atender apontamentos": os itens que ficaram sem atender, com o motivo. */
  naoAtendidos: string[]
}

/**
 * A revisão do documento pela IA, na etapa final, antes do arquivo (§87).
 *
 * <p>Seção por seção, com a minuta, os dados do processo e as normas do órgão
 * (ADR-054 do back-end). A sugestão aparece marcada sobre o texto atual e só
 * entra se quem assina aceitar — a revisão nunca grava sozinha.
 */
export function RevisaoComIa({
  processoId,
  tipo,
  secoes,
  porSecao = true,
}: {
  processoId: string
  tipo: TipoDocumento
  secoes: SecaoDocumento[]
  /** Falso no ETP, que tem a revisão do documento inteiro (decisão 205): sobra só atender apontamentos. */
  porSecao?: boolean
}) {
  const revisar = useRevisarSecao(processoId, tipo)
  const atualizar = useAtualizarSecao(processoId, tipo)
  const showToast = useToast()
  const motivoId = useId()
  const [andamento, setAndamento] = useState<Andamento | null>(null)
  const [resultado, setResultado] = useState<Resultado | null>(null)
  const parar = useRef(false)

  // Sair da etapa no meio da revisão interrompe o laço: sem isto, ele seguiria
  // pedindo revisões que ninguém vai ver.
  useEffect(() => {
    parar.current = false
    return () => {
      parar.current = true
    }
  }, [])

  const atender = useModoAtender(processoId, tipo, secoes)

  const ia = useIaDisponivel()
  const escritas = secoes.filter((secao) => secao.conteudo.trim() !== "")
  // O motivo vem antes do clique, como no Gerar com IA da seção.
  const motivo = ia.isPending
    ? "Verificando a IA..."
    : ia.data !== true
      ? "Nenhum modelo de IA configurado nesta instalação."
      : escritas.length === 0
        ? "Nenhuma seção escrita."
        : null

  // O lote inteiro é uma ação só para o GovBô (§129): ele entra no começo, fica
  // enquanto as seções são revisadas e comemora no fim, se alguma deu certo.
  const iniciar = async (modo: Resultado["modo"]) => {
    parar.current = false
    setResultado(null)
    const trabalho = modo === "revisar" ? revisarTodas : () => atender.percorrer(parar, setAndamento)
    const parcial = await acompanharIa(trabalho, {
      deuCerto: (r) => r.sugestoes.length > 0 || r.semMudanca > 0,
    })
    setAndamento(null)
    setResultado(parcial)
  }

  const revisarTodas = async () => {
    // A seção acima do limite da IA voltava 400 "Existem campos inválidos." (exploratório de 02/12/2026): ela fica
    // de fora antes do pedido, como no Gerar com IA da seção (ADR 132), e as outras seguem.
    const grandes = escritas.filter((secao) => textoGrandeDemaisParaAIa(secao.conteudo))
    const revisaveis = escritas.filter((secao) => !textoGrandeDemaisParaAIa(secao.conteudo))
    const parcial: Resultado = {
      modo: "revisar",
      naoAtendidos: [],
      sugestoes: [],
      semMudanca: 0,
      falhas: [],
      grandes: grandes.map((secao) => ({ titulo: secao.titulo, tamanho: secao.conteudo.length })),
      vazias: secoes.filter((secao) => secao.conteudo.trim() === "").map((secao) => secao.titulo),
    }
    for (const [indice, secao] of revisaveis.entries()) {
      if (parar.current) break
      setAndamento({ indice: indice + 1, total: revisaveis.length, titulo: secao.titulo })
      try {
        const { texto: sugerido, consultados } = await revisar.mutateAsync({ secaoId: secao.id, texto: secao.conteudo })
        if (revisaoMudouOTexto(secao.conteudo, sugerido)) {
          // A sugestão vem sem linhas em branco, como o editor grava (§102).
          parcial.sugestoes.push({
            secaoId: secao.id,
            titulo: secao.titulo,
            atual: secao.conteudo,
            sugerido: semLinhasEmBranco(sugerido),
            ...(consultados.length > 0 ? { consultados } : {}),
          })
        } else {
          parcial.semMudanca++
        }
      } catch (erro) {
        parcial.falhas.push(secao.titulo)
        // Com o limite do plano esgotado, as próximas seções seriam recusadas
        // igual: a revisão para aqui, e o aviso do limite abre sozinho (§109).
        if (ehLimiteDaIa(erro)) {
          parcial.erro = MOTIVO_DO_LIMITE_ESGOTADO
          break
        }
        parcial.erro ??= erro instanceof Error ? erro.message : undefined
      }
    }
    return parcial
  }

  const retirar = (secaoId: string) =>
    setResultado((atual) =>
      atual ? { ...atual, sugestoes: atual.sugestoes.filter((s) => s.secaoId !== secaoId) } : atual,
    )

  const aceitar = (sugestao: Sugestao) => {
    if (atualizar.isPending) return
    atualizar.mutate(
      // Aceitar a sugestão que veio da IA é aceitar a proposta dela (ADR-066).
      { secaoId: sugestao.secaoId, conteudo: sugestao.sugerido, ...(sugestao.propostaId ? { propostaId: sugestao.propostaId } : {}) },
      {
        onSuccess: () => {
          retirar(sugestao.secaoId)
          if (sugestao.atendidos) atender.oferecerMarcar([...sugestao.atendidos.trocados, ...sugestao.atendidos.porIa])
          showToast(`Sugestão aceita em ${sugestao.titulo}.`)
        },
        onError: (erro) => showToast(erro instanceof Error ? erro.message : "Não foi possível salvar a sugestão."),
      },
    )
  }

  const descartar = (sugestao: Sugestao) => {
    if (sugestao.propostaId) atender.rejeitar(sugestao.secaoId, sugestao.propostaId)
    retirar(sugestao.secaoId)
  }

  if (!porSecao && !atender.haAbertos && !resultado && !andamento) return null

  return (
    <section aria-labelledby={`${motivoId}-titulo`} className="flex flex-col gap-3 rounded-card border border-border bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div>
          <h3 id={`${motivoId}-titulo`} className="m-0 font-display text-md font-bold text-text-1">
            {porSecao ? "Revisão com IA" : "Apontamentos dos Pareceres"}
          </h3>
          <p className="m-0 mt-1 text-sm text-text-3">
            {porSecao
              ? "Confere cada seção com a minuta, os dados do processo e as normas do órgão. Nada muda sem você aceitar."
              : "A IA propõe o texto que atende a cada apontamento em aberto. Nada muda sem você aceitar."}
          </p>
        </div>
        {andamento == null && (
          <span className="flex items-center gap-2">
            {porSecao && motivo && (
              <span id={motivoId} className="text-xs text-text-muted">
                {motivo}
              </span>
            )}
            {porSecao && (
              <Button
                size="sm"
                variant="secondary"
                disabled={motivo != null}
                ariaDescribedBy={motivo ? motivoId : undefined}
                onClick={() => void iniciar("revisar")}
              >
                {resultado?.modo === "revisar" ? "Revisar de Novo" : "Revisar com IA"}
              </Button>
            )}
            {atender.haAbertos && (
              <>
                {atender.motivo && (
                  <span id={`${motivoId}-atender`} className="text-xs text-text-muted">
                    {atender.motivo}
                  </span>
                )}
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={atender.motivo !== null}
                  ariaDescribedBy={atender.motivo ? `${motivoId}-atender` : undefined}
                  onClick={() => void iniciar("atender")}
                >
                  Atender Apontamentos
                </Button>
              </>
            )}
          </span>
        )}
      </div>

      {andamento && (
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="min-w-0 flex-1">
            <IaTrabalhando
              rotulo={`${andamento.atendendo ? "Atendendo" : "Revisando"} ${andamento.indice} de ${andamento.total}: ${andamento.titulo}`}
            />
          </div>
          <Button size="sm" variant="ghost" onClick={() => (parar.current = true)}>
            Parar
          </Button>
        </div>
      )}

      {resultado && (
        <p role="status" className="m-0 text-sm text-text-2">
          <strong>{resultado.sugestoes.length}</strong> com sugestão · <strong>{resultado.semMudanca}</strong> sem
          alteração
          {resultado.falhas.length > 0 && (
            <>
              {" "}
              · <strong>{resultado.falhas.length}</strong> {resultado.falhas.length === 1 ? "não revisada" : "não revisadas"}
            </>
          )}
          {resultado.vazias.length > 0 && (
            <>
              {" "}
              · <strong>{resultado.vazias.length}</strong> sem texto
            </>
          )}
        </p>
      )}
      {atender.semSecao > 0 && (
        <InfoBanner tone="info">
          {atender.semSecao === 1
            ? "1 apontamento aberto é do documento, sem seção, e fica fora de Atender Apontamentos."
            : `${atender.semSecao} apontamentos abertos são do documento, sem seção, e ficam fora de Atender Apontamentos.`}{" "}
          Vincule cada um a uma seção no editor.
        </InfoBanner>
      )}
      {atender.aMarcar.length > 0 && (
        <MarcarOsAtendidos processoId={processoId} itens={atender.aMarcar} onMarcados={atender.marcados} />
      )}
      {resultado && resultado.naoAtendidos.length > 0 && (
        <InfoBanner tone="warning">
          <span className="flex flex-col gap-1">
            <span>Não atendidos:</span>
            <ul className="m-0 flex list-disc flex-col gap-0.5 pl-5">
              {resultado.naoAtendidos.map((linha) => (
                <li key={linha}>{linha}</li>
              ))}
            </ul>
          </span>
        </InfoBanner>
      )}
      {resultado && resultado.grandes.length > 0 && (
        <InfoBanner tone="info">
          Não revisadas, porque a IA revisa seções de até {formatContagemBR(LIMITE_DO_TEXTO_PARA_A_IA)} caracteres:{" "}
          {`${resultado.grandes.map((g) => `${g.titulo} tem ${formatContagemBR(g.tamanho)} caracteres`).join("; ")}.`}{" "}
          Revise à mão ou tire as alternativas da minuta que não se aplicam.
        </InfoBanner>
      )}
      {resultado && resultado.vazias.length > 0 && (
        <InfoBanner tone="warning">
          Sem texto, e por isso fora da revisão: {resultado.vazias.join(", ")}. Escreva ou gere essas seções antes de
          gerar o documento.
        </InfoBanner>
      )}
      {resultado && resultado.falhas.length > 0 && (
        <InfoBanner tone="warning">
          Não foi possível revisar: {resultado.falhas.join(", ")}.{resultado.erro ? ` ${resultado.erro}` : ""}
        </InfoBanner>
      )}

      {resultado?.sugestoes.map((sugestao) => (
        <article key={sugestao.secaoId} className="flex animate-ia-surgir flex-col gap-2.5 border-t border-border-soft pt-3">
          <h4 className="m-0 text-sm font-semibold text-text-1">{sugestao.titulo}</h4>
          {sugestao.atendidos && <ItensAtendidos atendidos={sugestao.atendidos} itens={atender.itens} />}
          {sugestao.consultados && (
            <p className="m-0 text-xs text-text-3">
              <span className="font-semibold">Consultou:</span> {sugestao.consultados.join("; ")}
            </p>
          )}
          {/* A tabela que a IA mexeu é o erro que não pode passar despercebido (§101). */}
          {avisoDasTabelas(sugestao.atual, sugestao.sugerido) && (
            <InfoBanner tone="warning">{avisoDasTabelas(sugestao.atual, sugestao.sugerido)}</InfoBanner>
          )}
          <p className="m-0 whitespace-pre-line text-sm leading-relaxed text-text-2">
            {compararRevisao(sugestao.atual, sugestao.sugerido).map((trecho, i) =>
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
          <span className="flex gap-2">
            <Button size="sm" onClick={() => aceitar(sugestao)}>
              Aceitar
            </Button>
            <Button size="sm" variant="ghost" onClick={() => descartar(sugestao)}>
              Descartar
            </Button>
          </span>
        </article>
      ))}
    </section>
  )
}

type Andamento = { indice: number; total: number; titulo: string; atendendo?: boolean }

/**
 * O modo "atender apontamentos" da revisão final (ADR-116 do back-end): percorre só as seções com apontamento aberto
 * que vem marcado. Em cada uma, primeiro a troca literal do "onde se lê"; os itens que sobram vão ao "Atender com IA"
 * sobre o texto já trocado, quando a IA pode. Nada grava: a sugestão espera o "Aceitar".
 */
function useModoAtender(processoId: string, tipo: TipoDocumento, secoes: SecaoDocumento[]) {
  const consulta = useApontamentosDoDocumento(processoId, tipo)
  const trocar = useTrocarOndeSeLe(processoId, tipo)
  const atenderComIa = useAtenderComIa(processoId, tipo)
  const rejeitarProposta = useRejeitarPropostaDeIa(processoId, tipo)
  const estado = useEstadoDaIa()
  const [aMarcar, setAMarcar] = useState<string[]>([])
  const itens = consulta.data?.itens ?? []
  const apontadas = secoesApontadas(itens, secoes)

  const rejeitar = (secaoId: string, propostaId: string) => rejeitarProposta.mutate({ secaoId, propostaId })

  const percorrer = async (
    parar: { current: boolean },
    setAndamento: (andamento: Andamento) => void,
  ): Promise<Resultado> => {
    const parcial: Resultado = {
      modo: "atender",
      sugestoes: [],
      semMudanca: 0,
      falhas: [],
      grandes: [],
      vazias: [],
      naoAtendidos: [],
    }
    let esgotado = false
    for (const [indice, apontada] of apontadas.entries()) {
      if (parar.current) break
      const secao = secoes.find((s) => s.id === apontada.secaoId)!
      setAndamento({ indice: indice + 1, total: apontadas.length, titulo: secao.titulo, atendendo: true })
      const naoAtendido = (item: ApontamentoDoDocumento, motivo: string) =>
        parcial.naoAtendidos.push(`${secao.titulo}, ${rotuloDoItem(item)}: ${motivo}`)
      let texto = secao.conteudo
      let trocados: string[] = []
      const recusas = new Map<string, string>()
      const falhasDaIa = new Map<string, string>()
      const comPar = apontada.itens.filter((item) => item.trocas.length > 0)
      if (texto.trim() !== "" && comPar.length > 0) {
        try {
          const troca = await trocar.mutateAsync({
            secaoId: secao.id,
            texto,
            apontamentoIds: comPar.map((item) => item.apontamento.id),
          })
          texto = troca.conteudo
          trocados = troca.apontamentoIds
          troca.recusados.forEach((recusado) => recusas.set(recusado.apontamentoId, recusado.motivo))
        } catch (erro) {
          parcial.falhas.push(secao.titulo)
          parcial.erro ??= (erro as Error).message
          continue
        }
      }
      const sobra = apontada.itens.filter((item) => !trocados.includes(item.apontamento.id))
      let porIa: string[] = []
      let propostaId: string | undefined
      const motivoDaIa = esgotado
        ? MOTIVO_DO_LIMITE_ESGOTADO
        : textoGrandeDemaisParaAIa(texto)
          ? `A seção passa de ${formatContagemBR(LIMITE_DO_TEXTO_PARA_A_IA)} caracteres, o limite da IA.`
          : motivoParaNaoAtender(estado, texto, sobra.length)
      if (sobra.length > 0 && motivoDaIa === null) {
        try {
          const revisao = await atenderComIa.mutateAsync({
            secaoId: secao.id,
            texto,
            apontamentoIds: sobra.map((item) => item.apontamento.id),
          })
          if (revisaoMudouOTexto(texto, revisao.content)) {
            texto = semLinhasEmBranco(revisao.content)
            porIa = revisao.apontamentoIds ?? []
            propostaId = revisao.proposalId
          } else if (revisao.proposalId) {
            // A IA não mudou nada: a proposta não tem o que aceitar.
            rejeitar(secao.id, revisao.proposalId)
          }
        } catch (erro) {
          if (ehLimiteDaIa(erro)) esgotado = true
          const motivo = ehLimiteDaIa(erro) ? MOTIVO_DO_LIMITE_ESGOTADO : (erro as Error).message
          sobra.forEach((item) => falhasDaIa.set(item.apontamento.id, motivo))
        }
      }
      // O motivo mais preciso primeiro: o erro da IA, a recusa da troca, por que a IA não foi, e por fim a IA sem mudar.
      for (const item of sobra.filter((item) => !porIa.includes(item.apontamento.id))) {
        const id = item.apontamento.id
        naoAtendido(
          item,
          falhasDaIa.get(id) ?? recusas.get(id) ?? motivoDaIa ?? "A IA não mudou o texto. Retifique à mão no editor.",
        )
      }
      if (revisaoMudouOTexto(secao.conteudo, texto)) {
        parcial.sugestoes.push({
          secaoId: secao.id,
          titulo: secao.titulo,
          atual: secao.conteudo,
          sugerido: texto,
          ...(propostaId ? { propostaId } : {}),
          atendidos: { trocados, porIa },
        })
      } else {
        parcial.semMudanca++
      }
    }
    return parcial
  }

  const motivo =
    consulta.isPending
      ? "Lendo os apontamentos..."
      : apontadas.length === 0
        ? "Nenhum apontamento aberto e marcado está numa seção do documento."
        : null

  return {
    itens,
    haAbertos: abertos(itens).length > 0,
    semSecao: abertosSemSecao(itens).length,
    motivo,
    percorrer,
    rejeitar,
    aMarcar: itens.filter((item) => aMarcar.includes(item.apontamento.id) && item.apontamento.situacao === "aberto"),
    oferecerMarcar: (ids: string[]) => setAMarcar((atuais) => [...new Set([...atuais, ...ids])]),
    marcados: (ids: string[]) =>
      setAMarcar((atuais) => (ids.length === 0 ? [] : atuais.filter((id) => !ids.includes(id)))),
  }
}

/** Os itens que a sugestão atende: os trocados pelo "onde se lê" e os da IA. */
function ItensAtendidos({
  atendidos,
  itens,
}: {
  atendidos: { trocados: string[]; porIa: string[] }
  itens: ApontamentoDoDocumento[]
}) {
  const linha = (rotulo: string, ids: string[]) => {
    const dos = itens.filter((item) => ids.includes(item.apontamento.id))
    return dos.length === 0 ? null : (
      <li>
        {rotulo}: {dos.map(rotuloDoItem).join("; ")}
      </li>
    )
  }
  return (
    <ul className="m-0 flex list-disc flex-col gap-0.5 pl-5 text-xs text-text-3">
      {linha("Trocado pelo Onde se Lê", atendidos.trocados)}
      {linha("Atendido pela IA", atendidos.porIa)}
    </ul>
  )
}
