"use client"

import { useEffect, useId, useRef, useState } from "react"

import { MarcarOsAtendidos } from "@/components/documentos/apontamentos-da-secao"
import { SugestaoNaTela, type Sugestao } from "@/components/documentos/sugestao-da-revisao"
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
import { LIMITE_DO_TEXTO_PARA_A_IA, tamanhoParaAIa, textoGrandeDemaisParaAIa } from "@/lib/documentos/orientacao"
import { documentosConsultados, separarAvisosDoRascunho } from "@/lib/documentos/avisos-do-rascunho"
import { revisaoMudouOTexto } from "@/lib/documentos/revisao"
import {
  abertos,
  abertosSemSecao,
  motivoParaNaoAtender,
  rotuloDoItem,
  secoesApontadas,
} from "@/lib/dominio/atender-apontamentos"
import { formatContagemBR } from "@/lib/format"
import type { RascunhoEtpComFontes } from "@/lib/api/authoring-client"
import { apoioDaSugestao, motivoDaDesatualizada, nomesDasLidas } from "@/lib/dominio/apoio-da-revisao"
import type { ApontamentoDoDocumento, SecaoDocumento, TipoDocumento } from "@/lib/types"
import { semLinhasEmBranco } from "@/lib/dominio/tabela"

type Resultado = {
  modo: "revisar" | "atender"
  sugestoes: Sugestao[]
  /** As seções que a IA leu e deixou como estavam. */
  semMudanca: string[]
  falhas: { secaoId: string; titulo: string }[]
  erro?: string
  /** Seções que passam do texto que a IA recebe: não vão ao servidor, e a tela diz por quê. */
  grandes: { titulo: string; tamanho: number }[]
  /**
   * Seções sem texto, que ficam fora da revisão. Teste de tela em produção, 10/12/2026: a geração de uma seção do TR
   * falhou três vezes, ela ficou vazia, e a revisão disse "2 com sugestão · 16 sem alteração" sem mencioná-la.
   */
  vazias: string[]
  /** No modo "atender apontamentos": os itens que ficaram sem atender, com o motivo. */
  naoAtendidos: { secaoId: string; linha: string }[]
  /** No mesmo modo: por que a IA não respondeu em alguma seção, que por isso ficou como estava. */
  semResposta?: string
}

const VAZIO = { sugestoes: [], semMudanca: [], falhas: [], grandes: [], vazias: [], naoAtendidos: [] }

/**
 * O que veio da IA além do texto: o que faltou, os avisos, o que ela consultou e, ao atender apontamentos, a proposta a
 * aceitar ou recusar. Os avisos sobre os apontamentos atendidos (marca, urgência, fornecedor) vêm em campo próprio.
 */
function comFontes(revisao: RascunhoEtpComFontes): Partial<Sugestao> {
  const consultados = documentosConsultados(revisao)
  const { aVista, demais } = separarAvisosDoRascunho(revisao.warnings)
  return {
    ausentes: revisao.missingFacts,
    aConferir: [...new Set([...revisao.guidanceWarnings, ...aVista])],
    lidas: nomesDasLidas(revisao.secoesLidas),
    avisos: demais.filter((aviso) => !revisao.guidanceWarnings.includes(aviso)),
    ...(revisao.proposalId ? { propostaId: revisao.proposalId } : {}),
    ...(consultados.length > 0 ? { consultados } : {}),
  }
}

/**
 * A revisão do documento pela IA, na etapa final, antes do arquivo (§87).
 *
 * <p>Seção por seção, com a minuta, os dados do processo e as normas do órgão
 * (ADR-054 do back-end). A sugestão aparece marcada sobre o texto atual e só
 * entra se quem assina aceitar — a revisão nunca grava sozinha.
 *
 * <p>Ela não atende apontamento, e diz quando a seção tem um aberto (§199). A sugestão feita com o texto que outra
 * seção já não tem fica marcada, e pode ser refeita sozinha.
 */
export function RevisaoComIa({
  processoId,
  tipo,
  secoes,
  porSecao = true,
  complementar = false,
}: {
  processoId: string
  tipo: TipoDocumento
  secoes: SecaoDocumento[]
  /** Falso no ETP, que tem a revisão do documento inteiro (decisão 205): sobra só atender apontamentos. */
  porSecao?: boolean
  /** O documento tem a revisão inteira, que é a ação de IA da etapa: melhorar as seções uma a uma fica em Mais Opções. */
  complementar?: boolean
}) {
  const revisar = useRevisarSecao(processoId, tipo)
  const atualizar = useAtualizarSecao(processoId, tipo)
  const showToast = useToast()
  const motivoId = useId()
  const [andamento, setAndamento] = useState<Andamento | null>(null)
  const [resultado, setResultado] = useState<Resultado | null>(null)
  /** As seções que estão sendo refeitas, uma a uma, com o resto do resultado na tela. */
  const [refazendo, setRefazendo] = useState<ReadonlySet<string>>(new Set())
  const [maisOpcoes, setMaisOpcoes] = useState(false)
  const parar = useRef(false)
  const quadro = useRef<HTMLElement>(null)
  // O pedido refeito parte do texto de agora, e não do que a tela tinha no clique de outra seção.
  const atuais = useRef(secoes)
  useEffect(() => {
    atuais.current = secoes
  }, [secoes])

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
        : refazendo.size > 0
          ? "Refazendo a sugestão..."
          : null

  // O lote inteiro é uma ação só para o GovBô (§129): ele entra no começo, fica
  // enquanto as seções são revisadas e comemora no fim, se alguma deu certo.
  const iniciar = async (modo: Resultado["modo"]) => {
    parar.current = false
    setResultado(null)
    const parcial = await pedir(modo, setAndamento)
    setAndamento(null)
    setResultado(parcial)
  }

  const pedir = (modo: Resultado["modo"], aoAndar: (andamento: Andamento) => void, so?: string) =>
    acompanharIa(() => (modo === "revisar" ? revisarTodas(aoAndar, so) : atender.percorrer(parar, aoAndar, so)), {
      deuCerto: (r) => r.sugestoes.length > 0 || r.semMudanca.length > 0,
    })

  /**
   * Refaz uma seção só, com o texto de agora, sem mexer nas outras sugestões: a que ficou desatualizada, ou a que a
   * pessoa quer que atenda os apontamentos. Sem resposta da IA, a sugestão que havia continua.
   */
  const refazer = async (secaoId: string, modo: Resultado["modo"], antiga?: Sugestao) => {
    parar.current = false
    setRefazendo((ids) => new Set(ids).add(secaoId))
    const parcial = await pedir(modo, () => {}, secaoId)
    setRefazendo((ids) => new Set([...ids].filter((id) => id !== secaoId)))
    const { titulo } = atuais.current.find((secao) => secao.id === secaoId) ?? { titulo: "" }
    const nova = parcial.sugestoes[0]
    // A troca literal não passa pela IA: a proposta que ela substitui fica sem quem a aceite.
    if (nova && antiga?.propostaId && !nova.propostaId) atender.rejeitar(secaoId, antiga.propostaId)
    const naoMudou = parcial.semMudanca.includes(secaoId) && !parcial.semResposta
    // O pedido de atender que não muda nada não tira a revisão que já estava ali.
    const daRevisao = modo === "atender" && !antiga?.atendidos ? antiga : undefined
    const fica = nova ?? (naoMudou ? daRevisao : antiga)
    setResultado((atual) => {
      if (!atual || (antiga && !atual.sugestoes.includes(antiga))) return atual
      const outras = atual.sugestoes.filter((s) => s.secaoId !== secaoId)
      const ordem = atuais.current.map((secao) => secao.id)
      return {
        ...atual,
        sugestoes: (fica ? [...outras, fica] : outras).toSorted(
          (a, b) => ordem.indexOf(a.secaoId) - ordem.indexOf(b.secaoId),
        ),
        semMudanca: [...atual.semMudanca.filter((id) => id !== secaoId), ...(fica ? [] : [secaoId])],
        naoAtendidos: [...atual.naoAtendidos.filter((item) => item.secaoId !== secaoId), ...parcial.naoAtendidos],
      }
    })
    if (nova) showToast(`Sugestão pronta em ${titulo}.`)
    else if (naoMudou) showToast(`A IA não mudou ${titulo}.`)
    else showToast(parcial.erro ?? parcial.semResposta ?? `Não foi possível refazer ${titulo}. A sugestão anterior continua.`)
  }

  const revisarTodas = async (aoAndar: (andamento: Andamento) => void, so?: string): Promise<Resultado> => {
    const secoes = atuais.current
    const escritas = secoes.filter((secao) => secao.conteudo.trim() !== "" && (so === undefined || secao.id === so))
    // A seção acima do limite da IA voltava 400 "Existem campos inválidos." (exploratório de 02/12/2026): ela fica
    // de fora antes do pedido, como no Gerar com IA da seção (ADR 132), e as outras seguem.
    const grandes = escritas.filter((secao) => textoGrandeDemaisParaAIa(secao.conteudo))
    const revisaveis = escritas.filter((secao) => !textoGrandeDemaisParaAIa(secao.conteudo))
    const parcial: Resultado = {
      ...VAZIO,
      modo: "revisar",
      sugestoes: [],
      semMudanca: [],
      falhas: [],
      grandes: grandes.map((secao) => ({ titulo: secao.titulo, tamanho: tamanhoParaAIa(secao.conteudo) })),
      vazias: secoes.filter((secao) => secao.conteudo.trim() === "").map((secao) => secao.titulo),
    }
    for (const [indice, secao] of revisaveis.entries()) {
      if (parar.current) break
      aoAndar({ indice: indice + 1, total: revisaveis.length, titulo: secao.titulo })
      const noPedido = atuais.current
      try {
        const revisao = await revisar.mutateAsync({ secaoId: secao.id, texto: secao.conteudo })
        if (revisaoMudouOTexto(secao.conteudo, revisao.content)) {
          // A sugestão vem sem linhas em branco, como o editor grava (§102).
          parcial.sugestoes.push({
            secaoId: secao.id,
            titulo: secao.titulo,
            atual: secao.conteudo,
            sugerido: semLinhasEmBranco(revisao.content),
            apoio: apoioDaSugestao(noPedido, tipo, revisao.secoesLidas),
            ...comFontes(revisao),
          })
        } else {
          parcial.semMudanca.push(secao.id)
        }
      } catch (erro) {
        parcial.falhas.push({ secaoId: secao.id, titulo: secao.titulo })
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
      // Só o atender apontamentos registra proposta: aceitar a sugestão é aceitá-la (ADR-066 e ADR-114 do back-end).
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

  // O texto aceito chega à lista antes de a sugestão sair da tela: ele mudou porque ela foi aceita, e não depois dela.
  const aceitando = atualizar.isPending ? atualizar.variables.secaoId : null

  // O "sem alteração" não pode parecer aprovação de quem ainda tem apontamento a atender.
  const iguaisComAberto = (resultado?.modo === "revisar" ? secoes : []).filter(
    ({ id }) => resultado?.semMudanca.includes(id) && atender.abertosNa(id) > 0,
  )

  if (!porSecao && !atender.haAbertos && !resultado && !andamento) return null
  // Sem nada em curso nem a atender, o que complementa a revisão cabe num botão (§216).
  if (complementar && !maisOpcoes && !atender.haAbertos && !resultado && !andamento) {
    return (
      <div className="-mt-2 flex justify-end">
        <Button size="sm" variant="ghost" ariaExpanded={false} onClick={() => setMaisOpcoes(true)}>
          Mais Opções
        </Button>
      </div>
    )
  }

  const titulo = !porSecao || (complementar && atender.haAbertos && !maisOpcoes && resultado?.modo !== "revisar")
    ? "Apontamentos dos Pareceres"
    : complementar
      ? "Melhorar o Texto das Seções"
      : "Revisão com IA"
  // Com apontamento a atender, a revisão seção a seção espera em Mais Opções.
  const comRevisar = porSecao && (!complementar || maisOpcoes || resultado?.modo === "revisar")

  return (
    <section
      ref={quadro}
      tabIndex={-1}
      aria-labelledby={`${motivoId}-titulo`}
      className="flex flex-col gap-3 rounded-card border border-border bg-surface p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div>
          <h3 id={`${motivoId}-titulo`} className="m-0 font-display text-md font-bold text-text-1">
            {titulo}
          </h3>
          <p className="m-0 mt-1 text-sm text-text-3">
            {comRevisar
              ? "Confere cada seção com a minuta, os dados do processo e as normas do órgão. Nada muda sem você aceitar."
              : "A IA propõe o texto que atende a cada apontamento em aberto. Nada muda sem você aceitar."}
          </p>
        </div>
        {andamento == null && (
          <span className="flex items-center gap-2">
            {comRevisar && motivo && (
              <span id={motivoId} className="text-xs text-text-muted">
                {motivo}
              </span>
            )}
            {porSecao && !comRevisar && (
              <Button size="sm" variant="ghost" ariaExpanded={false} onClick={() => setMaisOpcoes(true)}>
                Mais Opções
              </Button>
            )}
            {comRevisar && (
              <Button
                size="sm"
                variant="secondary"
                disabled={motivo != null}
                ariaDescribedBy={motivo ? motivoId : undefined}
                onClick={() => void iniciar("revisar")}
              >
                {complementar
                  ? resultado?.modo === "revisar"
                    ? "Melhorar de Novo"
                    : "Melhorar com IA"
                  : resultado?.modo === "revisar"
                    ? "Revisar de Novo"
                    : "Revisar com IA"}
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
                  disabled={atender.motivo !== null || refazendo.size > 0}
                  ariaDescribedBy={
                    atender.motivo ? `${motivoId}-atender` : refazendo.size > 0 && motivo ? motivoId : undefined
                  }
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
          <strong>{resultado.sugestoes.length}</strong> com sugestão · <strong>{resultado.semMudanca.length}</strong> sem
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
              · <strong>{resultado.vazias.length}</strong> sem texto, fora da revisão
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
              {resultado.naoAtendidos.map(({ linha }) => (
                <li key={linha}>{linha}</li>
              ))}
            </ul>
          </span>
        </InfoBanner>
      )}
      {resultado && resultado.grandes.length > 0 && (
        <InfoBanner tone="info">
          Não revisadas, porque a IA revisa seções de até {formatContagemBR(LIMITE_DO_TEXTO_PARA_A_IA)} caracteres, sem contar tabelas:{" "}
          {`${resultado.grandes.map((g) => `${g.titulo} tem ${formatContagemBR(g.tamanho)} caracteres`).join("; ")}.`}{" "}
          Revise à mão ou tire as alternativas da minuta que não se aplicam.
        </InfoBanner>
      )}
      {resultado && resultado.falhas.length > 0 && (
        <InfoBanner tone="warning">
          Não foi possível revisar: {resultado.falhas.map(({ titulo }) => titulo).join(", ")}.{resultado.erro ? ` ${resultado.erro}` : ""}
        </InfoBanner>
      )}

      {iguaisComAberto.length > 0 && (
        <InfoBanner tone="warning">
          <span className="flex flex-col items-start gap-1.5">
            <span>
              Sem alteração, mas com apontamento aberto: {iguaisComAberto.map(({ titulo }) => titulo).join(", ")}. Esta
              revisão não atende apontamento.
            </span>
            {iguaisComAberto
              .filter(({ id }) => atender.podeAtender(id))
              .map(({ id, titulo }) =>
                refazendo.has(id) ? (
                  <IaTrabalhando key={id} rotulo={`Atendendo: ${titulo}`} />
                ) : (
                  <Button
                    key={id}
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      // O botão dá lugar ao andamento.
                      quadro.current?.focus({ preventScroll: true })
                      void refazer(id, "atender")
                    }}
                  >
                    Atender Apontamentos em {titulo}
                  </Button>
                ),
              )}
          </span>
        </InfoBanner>
      )}

      {resultado?.sugestoes.map((sugestao) => (
        <SugestaoNaTela
          key={sugestao.secaoId}
          sugestao={sugestao}
          itens={atender.itens}
          abertos={sugestao.atendidos ? 0 : atender.abertosNa(sugestao.secaoId)}
          desatualizada={sugestao.secaoId === aceitando ? null : motivoDaDesatualizada(sugestao, secoes)}
          refazendo={refazendo.has(sugestao.secaoId)}
          onAceitar={() => aceitar(sugestao)}
          onDescartar={() => descartar(sugestao)}
          onRefazer={() => void refazer(sugestao.secaoId, sugestao.atendidos ? "atender" : "revisar", sugestao)}
          onAtender={
            atender.podeAtender(sugestao.secaoId)
              ? () => void refazer(sugestao.secaoId, "atender", sugestao)
              : undefined
          }
        />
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
    so?: string,
  ): Promise<Resultado> => {
    const parcial: Resultado = { ...VAZIO, modo: "atender", sugestoes: [], semMudanca: [], falhas: [], naoAtendidos: [] }
    let esgotado = false
    const daVez = so === undefined ? apontadas : apontadas.filter(({ secaoId }) => secaoId === so)
    for (const [indice, apontada] of daVez.entries()) {
      if (parar.current) break
      const secao = secoes.find((s) => s.id === apontada.secaoId)!
      let lidas: RascunhoEtpComFontes["secoesLidas"]
      setAndamento({ indice: indice + 1, total: daVez.length, titulo: secao.titulo, atendendo: true })
      const naoAtendido = (item: ApontamentoDoDocumento, motivo: string) =>
        parcial.naoAtendidos.push({ secaoId: secao.id, linha: `${secao.titulo}, ${rotuloDoItem(item)}: ${motivo}` })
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
          parcial.falhas.push({ secaoId: secao.id, titulo: secao.titulo })
          parcial.erro ??= (erro as Error).message
          continue
        }
      }
      const sobra = apontada.itens.filter((item) => !trocados.includes(item.apontamento.id))
      let porIa: string[] = []
      let daIa: Partial<Sugestao> = {}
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
            daIa = comFontes(revisao)
            lidas = revisao.secoesLidas
          } else if (revisao.proposalId) {
            // A IA não mudou nada: a proposta não tem o que aceitar.
            rejeitar(secao.id, revisao.proposalId)
          }
        } catch (erro) {
          if (ehLimiteDaIa(erro)) esgotado = true
          const motivo = ehLimiteDaIa(erro) ? MOTIVO_DO_LIMITE_ESGOTADO : (erro as Error).message
          sobra.forEach((item) => falhasDaIa.set(item.apontamento.id, motivo))
          parcial.semResposta ??= motivo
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
          apoio: apoioDaSugestao(secoes, tipo, lidas),
          ...daIa,
          atendidos: { trocados, porIa },
        })
      } else {
        parcial.semMudanca.push(secao.id)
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
    abertosNa: (secaoId: string) => abertos(itens).filter((item) => item.apontamento.secaoAlvo?.codigo === secaoId).length,
    podeAtender: (secaoId: string) => apontadas.some((apontada) => apontada.secaoId === secaoId),
    percorrer,
    rejeitar,
    aMarcar: itens.filter((item) => aMarcar.includes(item.apontamento.id) && item.apontamento.situacao === "aberto"),
    oferecerMarcar: (ids: string[]) => setAMarcar((atuais) => [...new Set([...atuais, ...ids])]),
    marcados: (ids: string[]) =>
      setAMarcar((atuais) => (ids.length === 0 ? [] : atuais.filter((id) => !ids.includes(id)))),
  }
}
