"use client"

import Link from "next/link"
import { notFound, useRouter, useSearchParams } from "next/navigation"
import { useEffect, useRef, useState, type ReactNode } from "react"

import { Button, InfoBanner, ProgressBar, SectionBlock } from "@/components/ui"
import { IconArrowRight, IconCheckCircle, IconCheck } from "@/components/ui/icons"
import { FalhaDaSecaoDeValor, TextoRecusado } from "@/components/documentos/falha-da-secao-de-valor"
import { PainelDaSecao } from "@/components/documentos/paineis"
import { ErrorState, LoadingState } from "@/components/shared/estados"
import { TituloDaPagina } from "@/components/layout/titulo-da-pagina"
import { RascunhoRecuperado } from "@/components/shared/rascunho-recuperado"
import { SomenteLeitura } from "@/components/shared/somente-leitura"
import { AvisoDoProcessoEncerrado } from "@/components/processos/aviso-do-processo-encerrado"
import { esquecerRascunho, useRascunhoLocal } from "@/lib/navegador/rascunho-local"
import { registrarSalvamento } from "@/lib/navegador/salvar-antes-de-sair"
import { useRevelacaoDaIa } from "@/components/shared/ia-magica"
import { ApiError } from "@/lib/api/auth-client"
import { ehLimiteDaIa } from "@/lib/api/limite-da-ia"
import { useToast } from "@/components/shared/providers"
import { BLOCOS_DEPOIS_DAS_SECOES, type ModoDaRedacao, type RascunhoEtpComFontes } from "@/lib/api/authoring-client"
import {
  useAtualizarSecao,
  useDocumentos,
  useGerarDocumento,
  useGerarRascunhoDaSecao,
  useProcesso,
  useDocumentoEmElaboracao,
  useLimparPropostaPendente,
  usePropostaPendente,
  useRejeitarPropostaDeIa,
  useSecoes,
  useTemSessao,
  useAvisosDoDocumento,
  useOrigensDaSecao,
  useVersoesExternas,
  useExemplosDeMercado,
  useOrcamentoSigiloso,
} from "@/lib/api/hooks"
import { CATALOGO, doTipo, porSlug } from "@/lib/documentos"
import { fontesDaIa, usaPesquisaDePrecos } from "@/lib/documentos/fontes-da-ia"
import {
  ANCORA_DOS_DADOS,
  rotaDaSecao,
  rotaDoBlocoDoProcesso,
  rotaDoDocumentoGerado,
  rotaDoProcesso,
} from "@/lib/documentos/rotas"
import { CaminhosDaSecao, type Preenchimento } from "@/components/documentos/caminhos-da-secao"
import { CampoDaSecao } from "@/components/documentos/campo-da-secao"
import { OrientacaoDaIaContexto } from "@/components/documentos/orientacao-da-ia"
import {
  NavegacaoDaPesquisa,
  PAINEL_DO_DESTINO,
  type DestinoDaPesquisa,
} from "@/components/documentos/atalhos-da-pesquisa"
import { DispensaDeSecao } from "@/components/documentos/dispensa-de-secao"
import { EstadoDaSecaoDoEtp } from "@/components/documentos/estado-da-secao"
import { EtapaFinal, LeituraDoDocumento } from "@/components/documentos/etapa-final"
import { TopicosDoContexto } from "@/components/documentos/topicos-do-contexto"
import { ClausulasCondicionais } from "@/components/documentos/clausulas-condicionais"
import { AlteracoesDaMinuta, JustificativaDoDesvio } from "@/components/documentos/justificativa-da-minuta"
import { AvisosDeNorma } from "@/components/documentos/avisos-de-norma"
import { AvisosDeCoerencia } from "@/components/documentos/avisos-do-texto"
import { PrecosAntigosDaSecao } from "@/components/documentos/precos-antigos"
import { MudancasNasOrigens } from "@/components/documentos/origens-da-secao"
import { RevisaoComIa } from "@/components/documentos/revisao-com-ia"
import { RevisaoDoDocumento } from "@/components/documentos/revisao-do-etp"
import { temRevisaoInteira } from "@/lib/api/revisao-do-etp-client"
import { DocumentosIncorporados } from "@/components/documentos/base-documental"
import {
  ApontamentosDaSecao,
  type AtendimentoPendente,
  type TrocaPendente,
} from "@/components/documentos/apontamentos-da-secao"
import {
  EscolhaDoModelo,
  TextosDeOutroModelo,
  TrocaDeModelo,
} from "@/components/documentos/modelo-do-documento"
import {
  PainelDaAnaliseCritica,
  PainelDasColetas,
  PainelDasFontes,
  PainelDoPrecoDeReferencia,
} from "@/components/documentos/paineis-da-cotacao"
import { LinhaDeAtencao } from "@/components/shared/linha-de-atencao"
import { PainelDotacao } from "@/components/documentos/painel-dotacao"
import { BaixarVersaoExterna } from "@/components/processos/documento-externo"
import { OndeFicaAgora } from "@/components/processos/onde-fica-agora"
import { PainelPca } from "@/components/documentos/painel-pca"
import { LevantamentoDeMercado } from "@/components/documentos/levantamento-de-mercado"
import { exemplosNaSecao } from "@/components/documentos/painel-alternativas-mercado"
import {
  foiDispensada,
  foiRetificado,
  rotuloDaVersao,
} from "@/lib/dominio"
import { concluidas, ESTADO_DA_SECAO_LABEL, progresso, resumoDaVerificacao, secoesPrincipais } from "@/lib/dominio"
import { comAOrigemDeNovo, origensParaTrazer } from "@/lib/dominio/reaproveitamento"
import type { OrigemDaSecao, OrigemUsada, SecaoDocumento, StatusDocumento, TipoDocumento } from "@/lib/types"
import { documentoSemOrcamento, lembreteDoSigilo } from "@/lib/dominio/orcamento-sigiloso"
import { avisoDasTabelas, semLinhasEmBranco } from "@/lib/dominio/tabela"
import { avisoDaGeracao } from "@/lib/documentos/avisos-do-rascunho"
import { sugestoesPendentes, trechoNoTexto } from "@/lib/documentos/sugestoes-da-ia"
import { SugestoesDaSecao } from "@/components/documentos/conferencia-no-texto"
import { DadosDoOrgao } from "@/components/documentos/dados-do-orgao"
import { CalculoDaQuantidade } from "@/components/documentos/calculo-da-quantidade"
import { textoComMemoria } from "@/lib/documentos/quantidade"
import { dadosPendentes } from "@/lib/documentos/dados-do-orgao"

/** Preços Coletados, na Cotação. */
const SECAO_DOS_PRECOS = "3"

const statusRail: Record<StatusDocumento, { dot: string; chip: string }> = {
  "Completo": { dot: "bg-success", chip: "bg-tint-success-bg text-tint-success-fg" },
  "Em andamento": { dot: "bg-status-progress-dot", chip: "bg-tint-royal-bg text-royal-hover" },
  "Em revisão": { dot: "bg-warning", chip: "bg-tint-warning-chip-bg text-tint-warning-fg" },
  "Rejeitado": { dot: "bg-danger", chip: "bg-tint-danger-bg text-tint-danger-fg" },
  "Não iniciado": { dot: "bg-text-muted", chip: "bg-border-soft text-slate-strong" },
}

/**
 * A etapa final na trilha das seções.
 *
 * <p>Não é seção: não tem número, fundamento legal nem entra no progresso. É o
 * lugar do que é do documento inteiro — acrescentar seção, prévia, pendências e
 * a geração —, e que antes morava dentro da última seção da lei (§69).
 */
const ETAPA_FINAL = "__revisao__"

/**
 * O editor pode abrir direto na etapa final.
 *
 * <p>É por onde a tela do processo manda quem clicou em "Revisar e Gerar":
 * antes aquele botão gerava na hora, sem passar pela prévia — o mesmo atalho
 * que a §69 tirou de dentro das seções, sobrevivendo do lado de fora. Gerar sem
 * poder ver o que vai sair é o que ele restaurava (§81).
 */
const PARAMETRO_DA_ETAPA_FINAL = "etapa"
const VALOR_DA_ETAPA_FINAL = "revisao"
/** Abre o editor na seção que tem este painel — `?painel=valor`. */
const PARAMETRO_DO_PAINEL = "painel"

/**
 * O editor aberto para retificar — `?retificar=1`.
 *
 * <p>É por onde "Retificar", na capa e no acervo, traz a pessoa: retificar é
 * mudar o texto, e o texto se muda aqui. A natureza e a descrição se dizem na
 * etapa final, junto da versão nova.
 */
const PARAMETRO_DA_RETIFICACAO = "retificar"
/** O que a gravação leva da origem: qual é, e o resumo do texto que a pessoa viu (§178). */
const usadaDe = ({ documento, secaoDeOrigem, resumo = "" }: OrigemDaSecao): OrigemUsada => ({
  documento,
  secaoDeOrigem,
  resumo,
})

const mesmaOrigem = (usada: OrigemUsada, origem: { documento: TipoDocumento; secaoDeOrigem: string }) =>
  usada.documento === origem.documento && usada.secaoDeOrigem === origem.secaoDeOrigem

/**
 * `?secao=4&apontamento=…` abre na seção do apontamento e o destaca: é por onde o "Retificar" do painel de
 * apontamentos leva (ADR-114 do back-end). Sem seção, o apontamento do documento abre na primeira.
 */
const PARAMETRO_DA_SECAO = "secao"
const PARAMETRO_DO_APONTAMENTO = "apontamento"

/**
 * Cada documento tem o seu editor (decisão 212). Indo direto de um a outro, o Next mantém a tela montada, e a seção
 * aberta do primeiro sobrava no segundo. Ao desmontar, o texto por salvar segue pela gravação da saída.
 */
export default function PaginaDoEditor() {
  const searchParams = useSearchParams()
  return <EditorDocumento key={`${searchParams.get("id")}/${searchParams.get("tipo")}`} />
}

function EditorDocumento() {
  const searchParams = useSearchParams()
  const router = useRouter()
  const showToast = useToast()
  const processoId = searchParams.get("id") ?? ""
  const tipo = porSlug(searchParams.get("tipo") ?? "")
  if (!tipo) notFound()

  const meta = CATALOGO[tipo]

  const processo = useProcesso(processoId)
  // Encerrado, o servidor da API recusa toda escrita: o editor só mostra, e nada é gravado ao trocar de seção ou sair (§183).
  const encerrado = processo.data?.status === "concluido"
  const documento = useDocumentoEmElaboracao(processoId, tipo)
  const secoes = useSecoes(processoId, tipo)
  // A coerência fica na seção onde o dado aparece (ADR-115 do back-end); a lista inteira, na etapa final.
  const avisosDoDocumento = useAvisosDoDocumento(processoId, tipo)
  const documentos = useDocumentos()
  const salvar = useAtualizarSecao(processoId, tipo)
  const temSessao = useTemSessao()
  const gerar = useGerarRascunhoDaSecao(processoId, tipo)
  /*
    O texto da IA entra escrito, e não colado (§107). Enquanto a escrita corre,
    o "Gerar com IA" fica ocupado como durante o pedido: um segundo rascunho
    não começa por cima do primeiro.
  */
  const revelacao = useRevelacaoDaIa()
  const gerandoRascunho = gerar.isPending || revelacao.escrevendo
  const rejeitarProposta = useRejeitarPropostaDeIa(processoId, tipo)
  const limparPropostaPendente = useLimparPropostaPendente(processoId, tipo)
  const gerarDocumento = useGerarDocumento()
  // O documento feito fora, quando há: a versão 0 vigente (ADR-105 do back-end).
  const versoesExternas = useVersoesExternas(processoId)
  const versaoZero = (versoesExternas.data ?? []).find((v) => v.tipo === tipo && v.vigente)

  const documentoGerado = (documentos.data ?? []).find(
    (d) => d.processoId === processoId && d.tipo === tipo,
  )
  const jaGerado = documentoGerado != null
  const retificando = jaGerado && !encerrado && searchParams.get(PARAMETRO_DA_RETIFICACAO) === "1"

  const [activeSection, setActiveSection] = useState(
    searchParams.get(PARAMETRO_DA_ETAPA_FINAL) === VALOR_DA_ETAPA_FINAL
      ? ETAPA_FINAL
      : (searchParams.get(PARAMETRO_DA_SECAO) ?? "1"),
  )
  const apontamentoDestacado = searchParams.get(PARAMETRO_DO_APONTAMENTO) ?? undefined
  /** A revisão da IA para atender apontamentos, à espera de Aplicar ou Descartar (ADR-114 do back-end). */
  const [atendimento, setAtendimento] = useState<AtendimentoPendente | null>(null)
  /** Os itens que a proposta aplicada atende: salvá-la oferece marcá-los como atendidos. */
  const [itensDaProposta, setItensDaProposta] = useState<string[] | null>(null)
  const [atendidosNoTexto, setAtendidosNoTexto] = useState<{ secao: string; ids: string[] } | null>(null)
  /** Os itens trocados pelo "onde se lê" no texto da seção (ADR-116 do back-end): salvar oferece marcá-los. */
  const [itensDaTroca, setItensDaTroca] = useState<{ secao: string; ids: string[] } | null>(null)
  const [digitado, setRascunho] = useState("")
  /*
    A orientação à IA é da seção em que foi escrita (§91): trocar de seção a
    deixa para trás — e ela não vai a nenhuma outra.
  */
  const [orientacao, setOrientacao] = useState<{ secao: string; texto: string; avisos: string[]; erro?: string }>({
    secao: activeSection,
    texto: "",
    avisos: [],
  })
  const orientacaoDaSecao =
    orientacao.secao === activeSection ? orientacao : { secao: activeSection, texto: "", avisos: [] }
  // O texto que a plataforma recusou, com o motivo do servidor. Na seção de valor pode faltar preço (decisão 212).
  const [recusa, setRecusa] = useState<{ secao: string; mensagem: string; deValor: boolean } | null>(null)
  const [fontesDoRascunho, setFontesDoRascunho] = useState<RascunhoEtpComFontes | null>(null)
  /*
    A última escrita automática na seção, da IA ou sem IA (§114). Enquanto o
    texto continua como ela deixou, o bloco oferece "Desfazer", que devolve o
    texto de antes, salvo ou não. É o que substituiu as confirmações do
    navegador antes de escrever.
  */
  const [escrita, setEscrita] = useState<{
    secao: string
    anterior: string
    escrito: string
    rotulo: string
    ia: boolean
    /** As origens de antes desta escrita: "Desfazer" as devolve junto com o texto (§178). */
    origensDeAntes?: OrigemUsada[]
  } | null>(null)
  /** O que foi trazido de outros documentos para a seção aberta e a gravação ainda não levou (§178). */
  const [origensUsadas, setOrigensUsadas] = useState<OrigemUsada[]>([])
  const [rascunhoDaIaPendente, setRascunhoDaIaPendente] = useState(false)
  /** A proposta de IA registrada no servidor (ADR-066): salvar a aceita, descartar a rejeita. */
  const [propostaId, setPropostaId] = useState<string | null>(null)
  /** Os dados pedidos pela IA que a pessoa deu por resolvidos nesta seção (decisão 202). */
  const [resolvidos, setResolvidos] = useState<{ secao: string; dados: string[] }>({ secao: "", dados: [] })
  /** As sugestões da IA que o servidor conferiu na seção aberta e a gravação ainda não levou (ADR 188). */
  const [conferidas, setConferidas] = useState<{ secao: string; textos: string[] }>({ secao: "", textos: [] })
  const [saved, setSaved] = useState(false)
  const secaoAtivaRef = useRef(activeSection)
  /** Para o caminho manual levar o cursor ao campo, em vez de só apontá-lo. */
  const campoDoTexto = useRef<HTMLTextAreaElement>(null)
  const areaDaSecao = useRef<HTMLDivElement>(null)
  /** Retificar é editar o texto: leva ao campo da seção, o do painel inclusive. */
  const retificarASecao = () => {
    const campo = campoDoTexto.current ?? areaDaSecao.current?.querySelector("textarea")
    campo?.scrollIntoView({ block: "center", behavior: "smooth" })
    campo?.focus()
  }
  /** Aonde um atalho da pesquisa de preços levou (§199): vale até a próxima troca de seção. */
  const [destinoDaPesquisa, setDestinoDaPesquisa] = useState<DestinoDaPesquisa | null>(null)
  const irPara = (id: string) => {
    if (id !== secaoAtivaRef.current) {
      // O texto em escrita é da seção que ficou para trás.
      revelacao.cancelar()
      setEscrita(null)
      setFontesDoRascunho(null)
      setRascunhoDaIaPendente(false)
      // O servidor guarda a proposta como pendente: ao voltar, ela é restaurada.
      setPropostaId(null)
      setAtendimento(null)
      setItensDaProposta(null)
      setItensDaTroca(null)
      setOrigensUsadas([])
      // `atendidosNoTexto` fica: é da seção onde o texto foi salvo, e volta a aparecer nela.
    }
    secaoAtivaRef.current = id
    setActiveSection(id)
    setDestinoDaPesquisa(null)
  }

  const lista = secoes.data ?? []

  /*
    `?painel=valor` abre na seção que tem esse painel — é por onde a capa leva
    à estimativa de valor (ADR-051 do back-end). Só na chegada: depois, quem
    escolhe a seção é a pessoa.
  */
  const painelPedido = searchParams.get(PARAMETRO_DO_PAINEL)
  const [painelAplicado, setPainelAplicado] = useState(painelPedido == null)
  if (!painelAplicado && secoes.isSuccess) {
    setPainelAplicado(true)
    const alvo = lista.find((secao) => secao.painel === painelPedido)
    if (alvo) setActiveSection(alvo.id)
  }
  useEffect(() => {
    secaoAtivaRef.current = activeSection
  }, [activeSection])

  /*
    A seção aberta precisa existir na estrutura. O código passou a ser do
    modelo (ADR-052 do back-end): o Edital na minuta da AGU começa em "PC00", e
    a troca de minuta tira de baixo a seção que estava aberta. Nos dois casos,
    abre-se a primeira.
  */
  const primeira = lista[0]
  if (
    secoes.isSuccess &&
    primeira &&
    activeSection !== ETAPA_FINAL &&
    !lista.some((secao) => secao.id === activeSection)
  ) {
    setActiveSection(primeira.id)
  }
  const [trocandoModelo, setTrocandoModelo] = useState(false)

  const naEtapaFinal = activeSection === ETAPA_FINAL
  const active: SecaoDocumento | undefined = lista.find((s) => s.id === activeSection)
  // O estudo de mercado do ETP oferece as contratações achadas na pesquisa de preços (§175).
  const exemplos = useExemplosDeMercado(active?.painel === "ata" ? processoId : "")
  // O que os outros documentos do processo já disseram sobre o assunto desta seção (§178).
  const origens = useOrigensDaSecao(processoId, tipo, active?.id ?? null).data ?? []
  const sigilo = useOrcamentoSigiloso(processoId)
  const semOrcamento = documentoSemOrcamento(tipo, sigilo.data?.sigiloso)

  const [secaoSincronizada, setSecaoSincronizada] = useState<string | null>(null)
  /** O texto do servidor que o campo recebeu por último. */
  const [textoSincronizado, setTextoSincronizado] = useState("")
  if (secoes.isSuccess && activeSection !== secaoSincronizada) {
    setSecaoSincronizada(activeSection)
    // O editor abre sem as linhas em branco (§102): os tópicos seguem juntos,
    // como saem na prévia e no papel.
    setRascunho(semLinhasEmBranco(active?.conteudo ?? ""))
    setTextoSincronizado(semLinhasEmBranco(active?.conteudo ?? ""))
  }
  /*
    O texto do servidor pode chegar depois de a seção abrir: quem volta ao
    editor vê primeiro o que estava no cache. Enquanto a pessoa não mudou nada,
    o campo acompanha o servidor; senão ficaria com o texto antigo, dado como
    "por salvar", e sair o gravaria por cima do novo (§163).
  */
  const textoDoServidor = semLinhasEmBranco(active?.conteudo ?? "")
  if (active && activeSection === secaoSincronizada && textoDoServidor !== textoSincronizado) {
    setTextoSincronizado(textoDoServidor)
    if (semLinhasEmBranco(digitado) === textoSincronizado) setRascunho(textoDoServidor)
  }
  // Encerrado com o editor aberto: a tela mostra o que está gravado, e o digitado volta se o processo reabrir (§183).
  const rascunho = encerrado ? textoDoServidor : digitado
  const rascunhoAtualRef = useRef(rascunho)
  useEffect(() => { rascunhoAtualRef.current = rascunho }, [rascunho])

  // O subtópico complementa a seção-mãe (ADR-061 do back-end): não conta no
  // "Seção N de M", mas conta no progresso, porque vai ao papel.
  const principais = secoesPrincipais(lista)
  const completedCount = concluidas(lista).length
  const progress = progresso(lista)
  const comSubtopicos = principais.length < lista.length


  /**
   * Grava a seção; `proxima` diz para onde ir depois.
   *
   * <p>Da última seção o destino é a etapa final, e não outra seção: revisar o
   * documento e gerá-lo é o passo seguinte a escrever a última (§69).
   */
  /**
   * O que o `PUT` da seção grava.
   *
   * <p>Salvar não pode desfazer a dispensa. O `PUT` troca o par (texto,
   * justificativa), e mandar a justificativa vazia apagava a dispensa que a
   * pessoa acabara de registrar — em silêncio, no clique seguinte.
   *
   * <p>Só enquanto o texto continua em branco: escrever na seção **é** desfazer
   * a dispensa, e aí a justificativa some porque a seção passou a ter conteúdo.
   */
  const gravacaoDa = (secao: SecaoDocumento) => ({
    secaoId: secao.id,
    conteudo: semLinhasEmBranco(rascunho),
    ...(rascunho.trim() === "" && foiDispensada(secao)
      ? { justificativaDispensa: secao.justificativaDispensa }
      : {}),
    ...(origensUsadas.length > 0 ? { origens: origensUsadas } : {}),
    ...(conferidas.secao === secao.id && conferidas.textos.length > 0 ? { sugestoesConferidas: conferidas.textos } : {}),
    ...(resolvidos.secao === secao.id && resolvidos.dados.length > 0 ? { dadosResolvidos: resolvidos.dados } : {}),
  })

  /** Há texto na tela que ainda não está gravado na seção. */
  // A linha em branco não conta (§102): o texto gravado antes dela continua o mesmo.
  const igualAoGravado = active != null && semLinhasEmBranco(rascunho) === semLinhasEmBranco(active.conteudo ?? "")
  const naoGravado = !encerrado && active != null && !igualAoGravado
  /** Aprovação recusada nesta visita: mostra "Avançar sem Aprovar", com o destino que a pessoa pediu (decisão 200). */
  const [naoAprovada, setNaoAprovada] = useState<{ secao: string; proxima: string } | null>(null)
  const nadaAAprovar =
    active?.verificacao !== undefined &&
    !naoGravado &&
    !rascunhoDaIaPendente &&
    (active.status === "Completo" || rascunho.trim() === "")

  /**
   * Vai para outra seção guardando antes o que estava escrito.
   *
   * <p>O rascunho da tela é recarregado da seção de destino: sem esta gravação,
   * clicar na trilha ou em "Seção Anterior" descartava em silêncio o que a
   * pessoa tinha acabado de escrever. Guarda como rascunho — nunca "Completo",
   * que é o que só "Salvar e Avançar" declara.
   */
  /*
    Reabrir a seção encontra o rascunho que já foi pedido e não foi decidido
    (ADR-066): ele já custou uma chamada, e perdê-lo ao recarregar a página
    obrigava a pagar outra. Só se o campo continua como foi gravado — quem já
    digitou não tem o texto trocado por baixo.
  */
  const propostaPendente = usePropostaPendente(processoId, tipo, naEtapaFinal || encerrado ? null : activeSection)
  const propostaRestauravel = propostaPendente.data
  useEffect(() => {
    if (!propostaRestauravel?.proposalId || secaoSincronizada !== activeSection) return
    if (rascunhoDaIaPendente || propostaRestauravel.proposalId === propostaId) return
    if (semLinhasEmBranco(rascunhoAtualRef.current) !== semLinhasEmBranco(active?.conteudo ?? "")) return
    // A revisão para atender apontamentos volta como diferença, para Aplicar ou Descartar, e não escrita no campo.
    if (propostaRestauravel.apontamentoIds?.length) {
      if (atendimento?.resultado.proposalId === propostaRestauravel.proposalId) return
      setAtendimento({ secao: activeSection, base: rascunhoAtualRef.current, resultado: propostaRestauravel })
      showToast("Recuperamos a revisão da IA para atender apontamentos. Aplique ou descarte.")
      return
    }
    // Desfazer o rascunho restaurado é o mesmo que descartá-lo: volta o texto salvo (§114).
    setEscrita({
      secao: activeSection,
      anterior: rascunhoAtualRef.current,
      escrito: semLinhasEmBranco(propostaRestauravel.content),
      rotulo: "IA",
      ia: true,
    })
    setRascunho(semLinhasEmBranco(propostaRestauravel.content))
    setFontesDoRascunho(propostaRestauravel)
    setRascunhoDaIaPendente(true)
    setPropostaId(propostaRestauravel.proposalId)
    showToast("Recuperamos o rascunho da IA que ficou sem salvar. O texto salvo só muda quando você salvar.")
  }, [
    propostaRestauravel,
    secaoSincronizada,
    activeSection,
    rascunhoDaIaPendente,
    propostaId,
    active?.conteudo,
    showToast,
    atendimento?.resultado.proposalId,
  ])

  /*
    O que foi digitado e não salvo sobrevive à atualização da página (§150).
    Espera a proposta pendente da IA: se há uma, o efeito acima a recoloca
    antes, e o digitado por cima dela volta depois, com a proposta ainda à
    espera de salvar. O texto da IA intocado não é guardado aqui: o servidor já
    o guarda (ADR-066).
  */
  const chaveDoRascunho = (secaoId: string) => `secao:${processoId}:${tipo}:${secaoId}`
  const textoSalvo = semLinhasEmBranco(active?.conteudo ?? "")
  const textoDaIaIntocado =
    rascunhoDaIaPendente && escrita?.ia === true && escrita.secao === activeSection && rascunho === escrita.escrito
  const local = useRascunhoLocal(
    active && !encerrado && !naEtapaFinal && secaoSincronizada === activeSection && !propostaPendente.isLoading
      ? chaveDoRascunho(active.id)
      : null,
    {
      rascunho: igualAoGravado || textoDaIaIntocado ? textoSalvo : rascunho,
      orientacao: orientacaoDaSecao.texto,
      origens: igualAoGravado ? [] : origensUsadas,
    },
    { rascunho: textoSalvo, orientacao: "", origens: [] as OrigemUsada[] },
    (valores) => {
      setRascunho(valores.rascunho)
      // O rascunho guardado antes de existir a origem não a tem.
      setOrigensUsadas(valores.origens ?? [])
      setOrientacao({ secao: activeSection, texto: valores.orientacao, avisos: [] })
    },
  )
  const descartarRecuperado = () => {
    local.descartar()
    // Com a proposta da IA à espera, descartar o digitado volta ao texto dela, não ao salvo.
    if (rascunhoDaIaPendente && escrita?.ia === true && escrita.secao === activeSection) setRascunho(escrita.escrito)
  }

  /*
    Trocar de seção salva o que ficou por salvar (§114), sem perguntar. Vale
    também para o rascunho da IA: salvar é aceitá-lo (ADR-066), como no botão.
    Antes, o rascunho da IA pedia confirmação do navegador para sair.
  */
  /** Os itens que o texto atende: os da proposta da IA, que salvar aceita, e os trocados pelo "onde se lê". */
  const itensParaMarcar = (secaoId: string): string[] => [
    ...new Set([
      ...(rascunhoDaIaPendente && propostaId ? (itensDaProposta ?? []) : []),
      ...(itensDaTroca?.secao === secaoId ? itensDaTroca.ids : []),
    ]),
  ]

  const trocarSecao = (id: string) => {
    if (active && naoGravado) {
      const secaoId = active.id
      const aceitando = rascunhoDaIaPendente && propostaId ? propostaId : null
      const itens = itensParaMarcar(secaoId)
      salvar.mutate(
        { ...gravacaoDa(active), ...(aceitando ? { propostaId: aceitando } : {}) },
        {
          onSuccess: () => {
            limparPropostaPendente(secaoId)
            esquecerRascunho(chaveDoRascunho(secaoId))
            // Aceitou a revisão para atender apontamentos: a seção oferece marcá-los quando a pessoa voltar.
            if (itens.length > 0) setAtendidosNoTexto({ secao: secaoId, ids: itens })
          },
        },
      )
    }
    irPara(id)
  }

  /** Da análise ou da busca vazia à seção em que se resolve, gravando o digitado como na troca de seção. */
  const irNaPesquisa = (destino: DestinoDaPesquisa) => {
    const alvo = lista.find((secao) => secao.painel === PAINEL_DO_DESTINO[destino.para])
    if (!alvo) return
    // O achado dos Preços Coletados leva aos preços da própria seção: não há o que trocar.
    if (alvo.id !== active?.id) trocarSecao(alvo.id)
    setDestinoDaPesquisa(destino)
  }

  /** Registra quem precisa validar a seção do ETP, salvando junto o texto da tela (decisão 200). */
  const pedirValidacaoTecnica = (pedido: string) => {
    if (!active) return
    const secaoId = active.id
    salvar.mutate(
      {
        ...gravacaoDa(active),
        validacaoTecnica: pedido,
        ...(rascunhoDaIaPendente && propostaId ? { propostaId } : {}),
      },
      {
        onSuccess: () => {
          setFontesDoRascunho(null)
          setRascunhoDaIaPendente(false)
          setPropostaId(null)
          setEscrita(null)
          setOrigensUsadas([])
          limparPropostaPendente(secaoId)
          esquecerRascunho(chaveDoRascunho(secaoId))
          showToast(pedido ? "Validação técnica registrada." : "Pedido de validação técnica retirado.")
        },
        onError: (erro) => showToast(erro.message || "Não foi possível registrar o pedido."),
      },
    )
  }

  const handleSave = (avancar = false, proxima?: string) => {
    if (!active || encerrado) return
    salvar.mutate(
      {
        ...gravacaoDa(active),
        ...(avancar ? { status: "Completo" as const } : {}),
        // No ETP, avançar é aprovar (decisão 200). A seção apagada não tem o que aprovar.
        ...(avancar && active.verificacao && rascunho.trim() !== "" ? { aprovar: true } : {}),
        // Salvar é aceitar a proposta de IA de onde o texto veio (ADR-066).
        ...(rascunhoDaIaPendente && propostaId ? { propostaId } : {}),
      },
      {
        onSuccess: (salva) => {
          // Salvar aceitou a revisão para atender apontamentos: a tela oferece marcá-los (ADR-114 do back-end).
          const itens = itensParaMarcar(active.id)
          if (itens.length > 0) setAtendidosNoTexto({ secao: active.id, ids: itens })
          setItensDaProposta(null)
          setItensDaTroca(null)
          setOrigensUsadas([])
          setSaved(true)
          setFontesDoRascunho(null)
          setRascunhoDaIaPendente(false)
          setPropostaId(null)
          setEscrita(null)
          limparPropostaPendente(active.id)
          local.concluir()
          setTimeout(() => setSaved(false), 2500)
          // `irPara`, e não `trocarSecao`: o que havia na tela acabou de ser
          // gravado, e regravá-lo aqui devolveria a seção ao estado de rascunho.
          if (!avancar || !proxima) return
          // O texto foi salvo, mas não aprovado: fica na seção, com os motivos à vista e a saída ao lado (decisão 200).
          if (salva?.verificacao && salva.conteudo.trim() !== "" && salva.status !== "Completo") {
            setNaoAprovada({ secao: active.id, proxima })
            showToast("Texto salvo. A seção ainda tem pendências para aprovar.")
            return
          }
          setNaoAprovada(null)
          irPara(proxima)
        },
      }
    )
  }

  /*
    Sem o botão "Salvar Rascunho" (§163), duas coisas guardam o texto sem
    avançar: Ctrl+S, para quem salva por hábito, e a saída do editor, que grava
    o que ficou por salvar como a troca de seção faz (§114). Os dois passam por
    referências, porque os ouvintes nascem uma vez e o texto muda a cada tecla.
  */
  const salvarPeloTecladoRef = useRef(() => {})
  const salvarAoSairRef = useRef<() => Promise<void>>(() => Promise.resolve())
  useEffect(() => {
    salvarPeloTecladoRef.current = () => {
      if (naEtapaFinal || !naoGravado) return
      handleSave()
    }
    salvarAoSairRef.current = async () => {
      if (naEtapaFinal || !active || !naoGravado) return
      // Sem sessão não há o que gravar: "Sair da conta" já gravou antes, e na que
      // caiu por prazo o texto fica na aba para quando a pessoa voltar (§150).
      if (!temSessao()) return
      // "Salvar e Avançar" acabou de mandar este mesmo texto.
      const emCurso = salvar.isPending ? salvar.variables : undefined
      if (emCurso?.secaoId === active.id && emCurso.conteudo === gravacaoDa(active).conteudo) return
      const chave = chaveDoRascunho(active.id)
      const secaoId = active.id
      const aceitando = rascunhoDaIaPendente && propostaId ? propostaId : null
      // A promessa, e não os retornos do `mutate`: estes não rodam depois de a tela sair.
      await salvar
        .mutateAsync({ ...gravacaoDa(active), ...(aceitando ? { propostaId: aceitando } : {}) })
        .then(() => {
          limparPropostaPendente(secaoId)
          esquecerRascunho(chave)
        })
        // Falhou: o texto segue guardado na aba e volta ao reabrir a seção (§150).
        .catch(() => {})
    }
  })
  /*
    O atalho só anota o pedido; quem salva é o efeito, depois de a tela
    redesenhar. No meio da escrita da IA, Ctrl+S completa o texto antes, como o
    clique no botão fazia, e o efeito já encontra o texto inteiro para gravar.
  */
  const [pedidoDeSalvar, setPedidoDeSalvar] = useState(0)
  const concluirEscrita = revelacao.concluir
  useEffect(() => {
    const aoTeclar = (evento: KeyboardEvent) => {
      if (evento.key.toLowerCase() !== "s" || !(evento.ctrlKey || evento.metaKey) || evento.altKey) return
      // Sem isto, o navegador abre o "Salvar página como".
      evento.preventDefault()
      concluirEscrita()
      setPedidoDeSalvar((pedido) => pedido + 1)
    }
    window.addEventListener("keydown", aoTeclar)
    return () => window.removeEventListener("keydown", aoTeclar)
  }, [concluirEscrita])
  // Com uma gravação em curso, o pedido espera por ela em vez de se perder:
  // o botão de antes ficava desabilitado nessa hora, e o atalho não tem como.
  const pedidoAtendidoRef = useRef(0)
  const gravando = salvar.isPending
  useEffect(() => {
    if (pedidoDeSalvar === pedidoAtendidoRef.current || gravando) return
    pedidoAtendidoRef.current = pedidoDeSalvar
    salvarPeloTecladoRef.current()
  }, [pedidoDeSalvar, gravando])
  useEffect(() => {
    const cancelar = registrarSalvamento(() => salvarAoSairRef.current())
    return () => {
      cancelar()
      void salvarAoSairRef.current()
    }
  }, [])

  /**
   * O servidor descartou o rascunho: volta o texto salvo e a proposta vai como
   * rejeitada (ADR-066). A confirmação, quando há o que perder, é feita na
   * própria linha do bloco (§114), e não pelo navegador.
   */
  const descartarRascunhoDaIa = () => {
    if (!active) return
    setEscrita(null)
    if (propostaId) rejeitarProposta.mutate({ secaoId: active.id, propostaId })
    limparPropostaPendente(active.id)
    setPropostaId(null)
    setItensDaProposta(null)
    setFontesDoRascunho(null)
    setRascunhoDaIaPendente(false)
    setRascunho(semLinhasEmBranco(active.conteudo ?? ""))
    setOrigensUsadas([])
    showToast("Rascunho da IA descartado.")
  }

  const desfazerValido =
    escrita !== null && escrita.secao === activeSection && rascunho === escrita.escrito && !revelacao.escrevendo

  /** Volta o texto de antes da última escrita automática (§114). Da IA, é também rejeitar a proposta. */
  const desfazerEscrita = () => {
    if (!active || !escrita) return
    if (escrita.ia) {
      if (propostaId) rejeitarProposta.mutate({ secaoId: active.id, propostaId })
      limparPropostaPendente(active.id)
      setPropostaId(null)
      setItensDaProposta(null)
      setFontesDoRascunho(null)
      setRascunhoDaIaPendente(false)
    }
    setRascunho(escrita.anterior)
    if (escrita.origensDeAntes) setOrigensUsadas(escrita.origensDeAntes)
    setEscrita(null)
    setItensDaTroca(null)
    showToast("Texto anterior restaurado.")
  }

  /** A revisão para atender entra como a do "Gerar com IA": "Desfazer" volta o texto, salvar aceita (ADR-066). */
  const aplicarAtendimento = (pedido: AtendimentoPendente) => {
    if (!active || pedido.secao !== active.id) return
    if (rascunhoAtualRef.current !== pedido.base) {
      showToast("O texto foi alterado depois do pedido. Descarte a revisão e peça de novo.")
      return
    }
    const escrito = semLinhasEmBranco(pedido.resultado.content)
    setEscrita({ secao: active.id, anterior: pedido.base, escrito, rotulo: "IA", ia: true })
    setRascunho(escrito)
    setFontesDoRascunho(pedido.resultado)
    setRascunhoDaIaPendente(true)
    setPropostaId(pedido.resultado.proposalId ?? null)
    setItensDaProposta(pedido.resultado.apontamentoIds ?? [])
    setAtendimento(null)
    limparPropostaPendente(active.id)
    showToast("Revisão aplicada. Revise o texto e salve para aceitá-la.")
  }

  /** Uma escrita sem IA (§114). A que vem de outro documento guarda também a origem, para a gravação levar (§178). */
  const registrarEscrita = ({
    origem,
    ...nova
  }: {
    anterior: string
    escrito: string
    rotulo: string
    origem?: OrigemUsada
  }) => {
    setEscrita({ secao: activeSection, ...nova, ia: false, origensDeAntes: origensUsadas })
    if (origem) setOrigensUsadas([...origensUsadas.filter((usada) => !mesmaOrigem(usada, origem)), origem])
  }

  /** A troca literal entra como as escritas sem IA (§114): "Desfazer" volta o texto, e salvar a grava. */
  const aplicarTroca = (pedido: TrocaPendente) => {
    if (!active || pedido.secao !== active.id) return
    if (rascunhoAtualRef.current !== pedido.base) {
      showToast("O texto foi alterado depois do pedido. Peça a troca de novo.")
      return
    }
    const escrito = pedido.troca.conteudo
    setEscrita({ secao: active.id, anterior: pedido.base, escrito, rotulo: "Onde se lê", ia: false })
    setRascunho(escrito)
    setItensDaTroca({
      secao: active.id,
      ids: [...(itensDaTroca?.secao === active.id ? itensDaTroca.ids : []), ...pedido.troca.apontamentoIds],
    })
    showToast("Troca aplicada. Revise o texto e salve.")
  }

  /** Traz de novo a origem que mudou (§178): troca o trecho antigo, ou acrescenta ao fim se ele já foi mudado. */
  const trazerDeNovo = (origem: OrigemDaSecao) => {
    const escrito = comAOrigemDeNovo(rascunho, origem.textoTrazido ?? "", origem.texto ?? "")
    registrarEscrita({ anterior: rascunho, escrito, rotulo: origem.rotulo, origem: usadaDe(origem) })
    setRascunho(escrito)
    showToast("Texto da origem trazido. Revise e salve.")
  }

  const descartarAtendimento = (pedido: AtendimentoPendente) => {
    if (pedido.resultado.proposalId) {
      rejeitarProposta.mutate({ secaoId: pedido.secao, propostaId: pedido.resultado.proposalId })
    }
    limparPropostaPendente(pedido.secao)
    setAtendimento(null)
    showToast("Revisão da IA descartada.")
  }

  const handleGerarIA = () => gerarComIa("redigir")
  /** Completar (ADR 188): mantém o texto da seção e só acrescenta, com o acréscimo como sugestão. */
  const handleCompletarIA = () => gerarComIa("completar")
  /** Melhorar a Redação (§216): corrige e melhora o texto que está no campo. */
  const handleMelhorarIA = () => gerarComIa("melhorar")

  /*
    As sugestões da IA ainda no texto (ADR 188): as que a seção guarda e as do rascunho da IA que salvar vai
    aceitar. Editar o trecho tira a sugestão daqui, como no servidor da API.
  */
  const sugestoesNaTela = active
    ? sugestoesPendentes(
        [...(active.sugestoesDaIa ?? []), ...(rascunhoDaIaPendente ? (fontesDoRascunho?.sugestoes ?? []) : [])],
        rascunho,
        conferidas.secao === active.id ? conferidas.textos : [],
      )
    : []
  const localizarTrecho = (sugestao: string) => {
    const campo = campoDoTexto.current ?? areaDaSecao.current?.querySelector("textarea")
    const trecho = trechoNoTexto(rascunho, sugestao)
    if (!campo || !trecho) return
    campo.focus()
    campo.setSelectionRange(trecho.inicio, trecho.fim)
    campo.scrollIntoView({ block: "center", behavior: "smooth" })
  }
  const conferirSugestao = (sugestao: string) => {
    if (!active) return
    const textos = [...(conferidas.secao === active.id ? conferidas.textos : []), sugestao]
    setConferidas({ secao: active.id, textos })
    // Com o texto já gravado, conferir grava na hora; com texto por salvar, vai junto no próximo salvamento.
    if (!naoGravado && !rascunhoDaIaPendente) {
      salvar.mutate({ ...gravacaoDa(active), sugestoesConferidas: textos })
    }
  }

  const dadosDoOrgao = dadosPendentes(
    active?.verificacao?.dadosQueFaltam,
    fontesDoRascunho?.dadosQueFaltam,
    rascunhoDaIaPendente,
    resolvidos.secao === active?.id ? resolvidos.dados : [],
  )
  const resolverDado = (dado: string) => {
    if (!active) return
    const dados = [...(resolvidos.secao === active.id ? resolvidos.dados : []), dado]
    setResolvidos({ secao: active.id, dados })
    // Como na sugestão conferida: com o texto já gravado, grava na hora.
    if (!naoGravado && !rascunhoDaIaPendente) salvar.mutate({ ...gravacaoDa(active), dadosResolvidos: dados })
  }

  /** A memória do cálculo entra no texto como escrita sem IA, com o "Desfazer" (decisão 203). */
  const levarMemoria = (memoria: string) => {
    if (!active) return
    const escrito = textoComMemoria(rascunho, memoria)
    setEscrita({ secao: active.id, anterior: rascunho, escrito, rotulo: "Cálculo", ia: false })
    setRascunho(escrito)
    showToast("Memória de cálculo levada ao texto. Confira e salve.")
  }

  const gerarComIa = (modo: ModoDaRedacao, orientacaoComDados?: string) => {
    if (!active) return
    if (gerandoRascunho) return
    const secaoId = active.id
    const textoAntesDaGeracao = rascunho
    const aplicarRascunho = (conteudo: string, fontes: RascunhoEtpComFontes | null, proposta?: string) => {
      if (secaoAtivaRef.current !== secaoId) return
      if (rascunhoAtualRef.current !== textoAntesDaGeracao) {
        showToast("O texto foi alterado durante a geração. Seu rascunho foi preservado.")
        return
      }
      revelacao.revelar(semLinhasEmBranco(conteudo), (pedaco) => {
        // A seção mudou por fora (a estrutura trocou de modelo, por exemplo):
        // a escrita para, e não invade a seção nova.
        if (secaoAtivaRef.current !== secaoId) {
          revelacao.cancelar()
          return
        }
        setRascunho(pedaco)
      })
      // Sem confirmação antes de substituir (§114): o rodapé oferece "Desfazer".
      setEscrita({
        secao: secaoId,
        anterior: textoAntesDaGeracao,
        escrito: semLinhasEmBranco(conteudo),
        rotulo: "IA",
        ia: true,
      })
      setFontesDoRascunho(fontes)
      setRascunhoDaIaPendente(true)
      setPropostaId(proposta ?? null)
      limparPropostaPendente(secaoId)
      const aviso = avisoDasTabelas(textoAntesDaGeracao, conteudo)
      if (aviso) showToast(aviso)
      showToast(avisoDaGeracao(textoAntesDaGeracao, conteudo))
    }

    if (gerar.isPending) return
    // Um só caminho de redação (ADR-068): com ou sem orientação, o servidor monta
    // o mesmo contexto — preços, PCA, mercado, lacunas e evidências.
    const orientacaoDoPedido = orientacaoComDados ?? orientacaoDaSecao.texto
    const texto = orientacaoDoPedido.trim() ? orientacaoDoPedido : undefined
    const secaoDeValor = usaPesquisaDePrecos(tipo, active, documento.data?.estrutura.codigoDoModelo !== undefined)
    setRecusa(null)
    gerar.mutate(
      { secaoId, rascunho, orientacao: texto, ...(modo === "redigir" ? {} : { modo }) },
      {
        onSuccess: (resultado) => {
          aplicarRascunho(resultado.content, resultado, resultado.proposalId)
          if (texto) setOrientacao({ secao: secaoId, texto, avisos: resultado.guidanceWarnings })
        },
        onError: (erro) => {
          // O limite do plano tem aviso próprio, que abre sozinho (§109): repetir
          // aqui seria dizer a mesma coisa duas vezes, e na orientação, que não
          // tem culpa.
          if (ehLimiteDaIa(erro)) return
          const mensagem = erro.message || "Não foi possível gerar o rascunho. Tente novamente."
          // Serviço fora do ar ou ocupado é outra coisa: não há dado a conferir.
          if (erro instanceof ApiError && erro.code === "AI_GENERATED_DRAFT_REJECTED") {
            setRecusa({ secao: secaoId, mensagem, deValor: secaoDeValor })
            return
          }
          if (texto) setOrientacao({ secao: secaoId, texto, avisos: [], erro: mensagem })
          else showToast(mensagem)
        },
      },
    )
  }

  if (processo.isPending || secoes.isPending) {
    return <LoadingState label={`Carregando ${tipo}...`} />
  }
  if (processo.isError || secoes.isError) {
    return (
      <div className="p-4 sm:p-5 lg:p-7">
        <div className="rounded-card border border-border bg-surface">
          <ErrorState
            message={processo.error?.message ?? secoes.error?.message}
            onRetry={() => {
              void processo.refetch()
              void secoes.refetch()
            }}
          />
        </div>
      </div>
    )
  }

  const avisoDoEncerrado = encerrado && (
    <AvisoDoProcessoEncerrado processo={processo.data} oQue="alterar o documento" className="mb-4" />
  )

  if (documento.data?.escolhaDeModeloPendente) {
    return (
      <div className="p-4 sm:p-5 lg:p-7">
        <Link
          href={`/processos/detalhe?id=${encodeURIComponent(processoId)}`}
          className="mb-4 inline-flex items-center gap-1.5 text-xs font-semibold text-text-3 no-underline"
        >
          <span className="rotate-180">
            <IconArrowRight size={12} strokeWidth={2.5} />
          </span>
          Voltar ao Processo
        </Link>
        {avisoDoEncerrado || (
          <EscolhaDoModelo processoId={processoId} tipo={tipo} modelos={documento.data.modelos} />
        )}
      </div>
    )
  }

  const modelos = documento.data?.modelos ?? []
  const podeTrocarModelo = !encerrado && modelos.some((modelo) => !modelo.atual)

  // O que o servidor da API acrescenta depois da última seção.
  const anexosDoTexto = documento.data?.corpo.filter((bloco) => BLOCOS_DEPOIS_DAS_SECOES.includes(bloco.id))

  // A orientação da seção aberta, para o cartão "Gerar com IA" — esteja ele no
  // cartão genérico ou num painel especial.
  const textosDoModeloAnterior = active
    ? (documento.data?.textosDeOutroModelo ?? []).filter((texto) => texto.secaoAlvo === active.id)
    : []
  const preenchimentosDoEditor: Preenchimento[] = [
    ...(active?.textoDaMinuta
      ? [
          {
            chave: "minuta",
            rotulo: "Texto da minuta",
            botao: "Preencher com o texto da minuta",
            dica: "usa o texto padrão da minuta do documento.",
            modo: "substituir" as const,
            texto: () => semLinhasEmBranco(active.textoDaMinuta ?? ""),
          },
        ]
      : []),
    ...textosDoModeloAnterior.map((anterior) => ({
      chave: `anterior-${anterior.secao}`,
      rotulo: `Modelo anterior: ${anterior.titulo}`,
      botao: "Acrescentar o texto do modelo anterior",
      dica: `acrescenta ao fim o texto de "${anterior.titulo}", do modelo usado antes da troca.`,
      modo: "acrescentar" as const,
      texto: () => anterior.texto,
    })),
    ...origensParaTrazer(origens, rascunho).map((origem) => ({
      chave: `origem-${origem.processoAnterior ?? ""}-${origem.documento}-${origem.secaoDeOrigem}`,
      rotulo: `${origem.rotulo}: ${origem.titulo}`,
      botao: `Trazer de ${origem.rotulo}`,
      dica: origem.processoAnterior
        ? `acrescenta ao fim o texto de "${origem.titulo}" do processo anterior, sem os valores em reais.`
        : `acrescenta ao fim o texto de "${origem.titulo}" (${origem.rotulo}).`,
      modo: "acrescentar" as const,
      texto: () => origem.texto ?? "",
      // O processo encerrado não muda mais: não há cópia a acompanhar (§180).
      ...(origem.processoAnterior ? {} : { origem: usadaDe(origem) }),
    })),
  ]

  const contextoDaOrientacao = {
    texto: orientacaoDaSecao.texto,
    onTexto: (texto: string) => setOrientacao({ secao: activeSection, texto, avisos: [] }),
    avisos: orientacaoDaSecao.avisos,
    fontes: fontesDaIa(tipo, active, {
      comModelo: documento.data?.estrutura.codigoDoModelo !== undefined,
      semOrcamento,
      origens,
      comExemplos: (exemplos.data?.quantidade ?? 0) > 0,
    }),
    escrevendo: revelacao.escrevendo,
    // A base do rascunho fica no rodapé do bloco da IA, recolhida (§112).
    ...(fontesDoRascunho
      ? { rascunhoDaIa: { fontes: fontesDoRascunho, onDescartar: descartarRascunhoDaIa, pedeConfirmacao: naoGravado } }
      : {}),
    // O que escreve na seção sem IA fica num lugar só (§114): o editor junta a
    // minuta e o modelo anterior às origens de cada painel.
    preenchimentos: preenchimentosDoEditor,
    registrarEscrita,
    // Completar e melhorar só fazem sentido com texto na seção: sem ele, é a redação de sempre (ADR 188, §216).
    ...(rascunho.trim() ? { onCompletar: handleCompletarIA, onMelhorar: handleMelhorarIA } : {}),
    ...(desfazerValido && escrita
      ? { desfazer: { rotulo: escrita.rotulo, ia: escrita.ia, onDesfazer: desfazerEscrita } }
      : {}),
    ...(active?.notasDaMinuta?.length ? { notasDaMinuta: active.notasDaMinuta } : {}),
    ...(orientacaoDaSecao.erro ? { erro: orientacaoDaSecao.erro } : {}),
    ...(active ? { chaveDasTabelas: `tabela:${processoId}:${tipo}:${active.id}` } : {}),
  }

  /** No Levantamento de Mercado, o campo é o terceiro passo (§217). */
  const comLevantamento = (campo: ReactNode) =>
    active?.painel === "ata" ? (
      <LevantamentoDeMercado processoId={processoId} encerrado={encerrado} temTexto={rascunho.trim() !== ""}>
        {campo}
      </LevantamentoDeMercado>
    ) : (
      campo
    )

  return (
    <SomenteLeitura value={encerrado}>
    <NavegacaoDaPesquisa
      value={tipo === "Cotação" && !encerrado ? { destino: destinoDaPesquisa, onIr: irNaPesquisa } : null}
    >
    <OrientacaoDaIaContexto.Provider value={contextoDaOrientacao}>
    <SugestoesDaSecao.Provider value={encerrado ? null : { sugestoes: sugestoesNaTela, onConferir: conferirSugestao }}>
    {/*
      A área inteira, e não só o campo: o primeiro clique ou tecla durante a
      escrita da IA completa o texto antes de qualquer ação (salvar, trocar de
      seção, inserir tabela), para nenhuma delas pegar o texto pela metade.
    */}
    <div
      className="flex flex-col lg:h-full lg:flex-row lg:overflow-hidden"
      data-ia-escrevendo={revelacao.escrevendo || undefined}
      {...revelacao.interceptar}
    >
      {/* O nome do documento e o da seção estão à vista; o título da tela fica para o leitor de tela (§163). */}
      <TituloDaPagina titulo={`Editor de Documento: ${meta.titulo}`} oculto />
      {/* Rail de seções */}
      <div className="flex w-full shrink-0 flex-col overflow-hidden border-b border-border bg-surface lg:w-70 lg:min-w-70 lg:border-r lg:border-b-0">
        <div className="border-b border-border-soft px-4.5 pt-4.5 pb-3.5">
          <Link
            href={`/processos/detalhe?id=${encodeURIComponent(processoId)}`}
            className="mb-2.5 inline-flex items-center gap-1.5 text-xs font-semibold text-text-3 no-underline"
          >
            <span className="rotate-180">
              <IconArrowRight size={12} strokeWidth={2.5} />
            </span>
            Voltar ao Processo
          </Link>
          <div className="mb-3.5">
            {/*
              O número do processo, e não o UUID: é ele que o servidor usa em
              ofício e despacho, e a chave interna não identifica nada para
              gente (§54).
            */}
            <div className="font-mono text-xs text-text-muted">{processo.data.numero}</div>
            <div className="mt-0.5 text-base leading-snug font-bold break-words text-text-1">{processo.data.objeto}</div>
            <div className="mt-0.75 text-xs text-text-3">{processo.data.secretaria}</div>
            {!encerrado && (
              <OndeFicaAgora
                tela={tipo === "Cotação" ? "precos" : "editor"}
                criadoEm={processo.data.criadoEm}
                className="mt-2"
              />
            )}
            {documento.data && (
              <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-2xs text-text-muted">
                <span>{documento.data.estrutura.titulo}</span>
                {documento.data.versaoMaisNova && (
                  // A versão em uso continua valendo; a troca é a de sempre,
                  // com a prévia do que acontece com o texto (§88).
                  <span className="font-semibold text-tint-warning-fg">
                    Versão {documento.data.versaoMaisNova.publicadoEm} disponível
                  </span>
                )}
                {podeTrocarModelo && (
                  <button
                    type="button"
                    onClick={() => setTrocandoModelo(true)}
                    className="cursor-pointer border-none bg-transparent p-0 font-semibold text-royal"
                  >
                    Trocar Modelo
                  </button>
                )}
              </div>
            )}
            {documentoGerado && foiRetificado(documentoGerado.versao) && (
              // O cabeçalho é onde quem está editando descobre que trabalha
              // sobre um documento já retificado — antes de gerar mais uma versão.
              <div className="mt-1.5 inline-flex rounded-sm bg-tint-warning-bg px-1.5 py-0.5 font-mono text-2xs font-semibold text-tint-warning-fg">
                {rotuloDaVersao(documentoGerado.versao)}
              </div>
            )}
            {/*
              O rascunho já não é o que a versão gerada guardou.

              Editar depois de concluir é permitido — retificar é ato previsto, e
              travar transformaria orientação em obstáculo. O que não podia
              acontecer é a divergência ser silenciosa: o arquivo anexado ao
              processo dizendo uma coisa, esta tela mostrando outra e nada
              avisando (§80).
            */}
            {/*
              O que o órgão produziu fora continua guardado como chegou: quem
              redige aqui pode baixá-lo para conferir, sem sair do editor.
            */}
            {versaoZero && (
              <div className="mt-2 flex items-center justify-between gap-2 rounded-sm bg-ice px-2 py-1.5">
                <span className="min-w-0 text-2xs leading-snug text-text-3">
                  <span className="font-semibold text-text-2">Versão 0 feita fora</span> · revisão{" "}
                  {versaoZero.revisao}
                  <span className="block break-words">{versaoZero.nomeDoArquivo}</span>
                </span>
                <BaixarVersaoExterna processoId={processoId} versao={versaoZero} />
              </div>
            )}
            {documento.data?.alteradoDesdeAVersao && (
              <div className="mt-1.5 rounded-sm bg-tint-warning-bg px-2 py-1 text-2xs leading-snug text-tint-warning-fg">
                Mudou desde a última versão: texto ou dados do processo.
              </div>
            )}
          </div>
          <ProgressBar percent={progress} label={`Progresso ${doTipo(tipo)}`} sub={resumoDaVerificacao(lista) ?? `${completedCount} de ${lista.length} ${comSubtopicos ? "seções e subtópicos concluídos" : "seções concluídas"}`} />
        </div>

        {/*
          `relative` nos painéis que rolam: sem isso, o bloco de contenção de um
          filho absoluto é o `main`, e ele é colocado na posição estática que
          tem *dentro do conteúdo rolado* — esticando a rolagem da tela inteira.
        */}
        <div className="relative flex gap-1.5 overflow-x-auto p-2.5 lg:block lg:flex-1 lg:overflow-x-hidden lg:overflow-y-auto">
          {lista.map((s) => {
            const cfg = statusRail[s.status]
            const isActive = activeSection === s.id
            if (s.secaoPai !== undefined) {
              // Subtópico: recuado sob a seção-mãe e menor, para não se passar
              // por mais uma seção; o número dá lugar ao ✓ quando concluído,
              // como nas seções.
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => trocarSecao(s.id)}
                  className={`mb-0.5 flex w-52 shrink-0 cursor-pointer items-center gap-2 rounded-md py-1.5 pr-2.5 pl-2 text-left transition-colors lg:ml-7 lg:w-auto ${
                    isActive ? "border border-tint-royal-border bg-tint-royal-bg" : "border border-transparent bg-transparent"
                  }`}
                >
                  <span
                    className={`flex h-4.5 min-w-4.5 shrink-0 items-center justify-center rounded-sm px-0.5 font-mono text-2xs font-bold ${cfg.chip}`}
                  >
                    {s.status === "Completo" ? (
                      <span className="flex text-success" aria-label="Concluído">
                        <IconCheck size={9} strokeWidth={3} />
                      </span>
                    ) : (
                      numeroNoTrilho(s)
                    )}
                  </span>
                  <span
                    className={`block min-w-0 flex-1 text-xs leading-snug ${isActive ? "font-semibold text-royal-hover" : "text-text-3"}`}
                  >
                    {s.titulo}
                  </span>
                  <span className={`size-1.5 shrink-0 rounded-full ${cfg.dot}`} />
                </button>
              )
            }
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => trocarSecao(s.id)}
                className={`mb-0.5 flex w-60 shrink-0 cursor-pointer items-center gap-2.5 rounded-md p-2.5 text-left transition-colors lg:w-full ${
                  isActive ? "border border-tint-royal-border bg-tint-royal-bg" : "border border-transparent bg-transparent"
                }`}
              >
                <span className={`flex size-5.5 shrink-0 items-center justify-center rounded-sm font-mono text-2xs font-bold ${cfg.chip}`}>
                  {s.status === "Completo" ? (
                    <span className="flex text-success">
                      <IconCheck size={11} strokeWidth={3} />
                    </span>
                  ) : (
                    numeroNoTrilho(s)
                  )}
                </span>
                <span className="block min-w-0 flex-1">
                  <span className={`block text-sm leading-snug ${isActive ? "font-semibold text-royal-hover" : "font-medium text-text-2"}`}>
                    {s.titulo}
                    {s.origem === "servidor" ? (
                      // Distinta de "Opt.": a acrescentada não é dispensável pela
                      // lei, é uma seção que o servidor criou.
                      <span className="ml-1.25 text-2xs font-semibold text-text-muted">Adicional</span>
                    ) : foiDispensada(s) ? (
                      // "Dispensada" e não "Opt.": o trilho precisa distinguir a
                      // seção que pode ficar em branco daquela que já foi
                      // dispensada com justificativa registrada.
                      <span className="ml-1.25 text-2xs font-semibold text-royal">Dispensada</span>
                    ) : (
                      !s.obrigatoria && <span className="ml-1.25 text-2xs text-text-muted">Opcional</span>
                    )}
                  </span>
                  {s.verificacao && s.status === "Em revisão" && (
                    <span className="block text-2xs font-semibold text-tint-warning-fg">
                      {ESTADO_DA_SECAO_LABEL[s.verificacao.estado]}
                    </span>
                  )}
                </span>
                <span className={`size-1.5 shrink-0 rounded-full ${cfg.dot}`} />
              </button>
            )
          })}

          {/*
            A etapa final fecha a trilha. Fica sempre alcançável: revisar o
            documento inteiro não deveria depender de chegar à última seção.
          */}
          {lista.length > 0 && (
            <button
              type="button"
              onClick={() => trocarSecao(ETAPA_FINAL)}
              className={`mb-0.5 mt-1.5 flex w-60 shrink-0 cursor-pointer items-center gap-2.5 rounded-md border-t border-border-soft p-2.5 pt-3 text-left transition-colors lg:w-full ${
                naEtapaFinal
                  ? "border border-tint-royal-border bg-tint-royal-bg"
                  : "border-x border-b border-x-transparent border-b-transparent bg-transparent"
              }`}
            >
              <span className="flex size-5.5 shrink-0 items-center justify-center rounded-sm bg-border-soft text-slate-strong">
                <IconCheckCircle size={12} strokeWidth={2.5} />
              </span>
              <span className="block min-w-0 flex-1">
                <span
                  className={`block text-sm leading-snug ${naEtapaFinal ? "font-semibold text-royal-hover" : "font-medium text-text-2"}`}
                >
                  Revisão e Geração
                  {/* "Etapa" e não um número: ela não é um inciso do documento. */}
                  <span className="ml-1.25 text-2xs text-text-muted">Etapa</span>
                </span>
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Área do formulário */}
      <div className="flex flex-1 flex-col overflow-hidden bg-ice">
        <div className="flex shrink-0 flex-wrap items-center gap-3 border-b border-border bg-surface px-4 py-3.5">
          <div className="min-w-0 flex-[1_1_220px]">
            <div className="mb-0.5 text-xs text-text-muted">
              {naEtapaFinal
                ? `Etapa final · ${meta.titulo}`
                : `${
                    active?.secaoPai !== undefined
                      ? `Subtópico ${numeroNoTrilho(active)} de ${lista.find((s) => s.id === active.secaoPai)?.titulo ?? `Seção ${active.secaoPai}`}`
                      : `Seção ${principais.findIndex((s) => s.id === activeSection) + 1} de ${principais.length}`
                  }${active?.fundamentoLegal ? ` · ${active.fundamentoLegal}` : ""}`}
            </div>
            <h2 className="m-0 font-display text-panel font-bold text-text-1">
              {naEtapaFinal ? "Revisão e Geração" : active?.titulo}
            </h2>
          </div>
          {/*
            Sem "Orientações" nem "Salvar Rascunho" (§163). A orientação da
            seção já está escrita no bloco dela, e o botão só a repetia num
            aviso. O texto é salvo ao avançar, ao trocar de seção e ao sair do
            editor; Ctrl+S salva sem avançar. No lugar dos botões fica só o
            estado do salvamento, que some quando não há o que dizer.
          */}
          {/* O que a IA consulta do que veio de fora (§159): só aparece com documento incorporado. */}
          <DocumentosIncorporados processoId={processoId} />
          {!naEtapaFinal && !encerrado && (
            <span
              role="status"
              title="O texto é salvo ao avançar, ao trocar de seção e ao sair do editor. Ctrl+S salva sem avançar."
              className={`text-xs font-medium ${saved ? "text-success" : "text-text-muted"}`}
            >
              {salvar.isPending ? "Salvando..." : saved ? "Salvo" : naoGravado ? "Alterações por salvar" : ""}
            </span>
          )}
        </div>

        <div className="relative flex-1 overflow-y-auto p-4 lg:p-6">
          {avisoDoEncerrado}

          {documentoGerado && retificando && !naEtapaFinal && (
            <InfoBanner tone="warning" className="mb-4">
              <span>
                Retificando a v{documentoGerado.versao} do {tipo}. Ao terminar, conclua em{" "}
                <button
                  type="button"
                  onClick={() => trocarSecao(ETAPA_FINAL)}
                  className="cursor-pointer border-none bg-transparent p-0 font-semibold text-royal"
                >
                  Revisão e Geração
                </button>
                .
              </span>
            </InfoBanner>
          )}

          {semOrcamento && !encerrado && (
            <div className="mb-4">
              <LinhaDeAtencao tom="neutro">{lembreteDoSigilo(tipo)}</LinhaDeAtencao>
            </div>
          )}

          {/*
            Os subtópicos dos contextos que alguém tirou (ADR-061): uma linha,
            só enquanto houver o que restaurar. Os demais entram sozinhos.
          */}
          {!encerrado && documento.data && documento.data.topicosDoContexto.some((topico) => topico.secao === undefined) && (
            <div className="mb-4">
              <TopicosDoContexto
                processoId={processoId}
                tipo={tipo}
                topicos={documento.data.topicosDoContexto}
                secoes={lista}
              />
            </div>
          )}

          {/*
            A revisão da IA vem antes do arquivo, e nunca grava sozinha: cada
            sugestão entra só se quem assina aceitar (§87).
          */}
          {naEtapaFinal && (
            <div className="mb-4 flex flex-col gap-4">
              {temRevisaoInteira(tipo) && (
                <RevisaoDoDocumento processoId={processoId} tipo={tipo} secoes={lista} onAbrirSecao={trocarSecao} />
              )}
              {!encerrado && (
                <RevisaoComIa
                  processoId={processoId}
                  tipo={tipo}
                  secoes={lista}
                  porSecao={tipo !== "ETP"}
                  complementar={temRevisaoInteira(tipo)}
                />
              )}
            </div>
          )}
          {naEtapaFinal && documento.data && (
            <div className="mb-4">
              <AlteracoesDaMinuta
                processoId={processoId}
                tipo={tipo}
                secoes={lista}
                justificativa={documento.data.justificativaDoModelo}
                onAbrirSecao={trocarSecao}
              />
            </div>
          )}

          {naEtapaFinal && encerrado && (
            <LeituraDoDocumento
              processoId={processoId}
              tipo={tipo}
              secoes={lista}
              jaGerado={jaGerado}
              abertura={documento.data?.abertura}
              anexos={anexosDoTexto}
              onIrParaSecao={trocarSecao}
              onVisualizar={() => router.push(rotaDoDocumentoGerado(processoId, tipo))}
            />
          )}
          {naEtapaFinal && !encerrado && (
            /*
              Uma etapa só para gerar, regerar e retificar. A retificação tinha
              painel próprio — na capa e, com o modelo trocado, aqui no lugar
              desta etapa — e nos dois perdia quem elaborou e a portaria, que
              só esta etapa pergunta.
            */
            <EtapaFinal
              processoId={processoId}
              tipo={tipo}
              secoes={lista}
              jaGerado={jaGerado}
              versaoAtual={documentoGerado?.versao ?? documento.data?.versao ?? 0}
              alteradoDesdeAVersao={documento.data?.alteradoDesdeAVersao ?? false}
              retificacaoExigida={documento.data?.retificacaoExigida ?? false}
              abertura={documento.data?.abertura}
              anexos={anexosDoTexto}
              verificacao={documento.data?.verificacao}
              onAbrirSecao={trocarSecao}
              onEditarCapa={() => router.push(`/processos/detalhe?id=${encodeURIComponent(processoId)}`)}
              onIrParaSecao={trocarSecao}
              pendente={gerarDocumento.isPending}
              onGerar={(regerar, elaboracao, retificacao, incorporacao) =>
                gerarDocumento.mutate(
                  { processoId, tipo, elaboracao, retificacao, ...(incorporacao ? { incorporacao } : {}) },
                  {
                    // Vai ao documento gerado, e não de volta à capa: é ele
                    // que a pessoa quer ver e baixar (ADR-049).
                    onSuccess: (doc) => {
                      showToast(
                        incorporacao
                          ? `${tipo} incorporado (${rotuloDaVersao(doc.versao)}).`
                          : retificacao
                          ? `${tipo} retificado (${rotuloDaVersao(doc.versao)}).`
                          : `${tipo} ${regerar ? "regerado" : "gerado"}.`,
                      )
                      router.push(rotaDoDocumentoGerado(processoId, tipo, true))
                    },
                    // Sem isto a falha era muda: o botão voltava ao estado
                    // inicial e nenhum documento aparecia, sem dizer por quê.
                    onError: (erro) =>
                      showToast(
                        erro instanceof Error
                          ? erro.message
                          : `Não foi possível gerar o ${tipo}. Tente novamente.`,
                      ),
                  },
                )
              }
              onVisualizar={() => router.push(rotaDoDocumentoGerado(processoId, tipo))}
            />
          )}

          {/*
            A norma citada mudou depois de escrita (ADR-100 do back-end): o
            aviso fica acima do texto, em qualquer seção, e nada trava.
          */}
          {!naEtapaFinal && active?.avisosDeNorma?.length ? (
            <div className="mb-3">
              <AvisosDeNorma processoId={processoId} tipo={tipo} secao={active} onRetificar={retificarASecao} />
            </div>
          ) : null}
          {!naEtapaFinal && active ? (
            <div className="mb-3 empty:hidden">
              <PrecosAntigosDaSecao secao={active} />
            </div>
          ) : null}
          {!naEtapaFinal && active ? (
            <div className="mb-3 empty:hidden">
              <AvisosDeCoerencia
                processoId={processoId}
                tipo={tipo}
                avisos={(avisosDoDocumento.data?.coerencia ?? []).filter((aviso) => aviso.secao?.codigo === active.id)}
              />
            </div>
          ) : null}

          {!naEtapaFinal && !encerrado && active?.verificacao ? (
            <EstadoDaSecaoDoEtp
              key={active.id}
              secao={active}
              verificacao={active.verificacao}
              secoes={lista}
              alterado={naoGravado}
              pendente={salvar.isPending}
              onLocalizar={localizarTrecho}
              onValidacaoTecnica={pedirValidacaoTecnica}
            />
          ) : null}
          {!naEtapaFinal && active ? (
            <div className="mb-3 empty:hidden">
              <MudancasNasOrigens
                processoId={processoId}
                tipo={tipo}
                // A que acabou de ser trazida de novo espera só o salvamento.
                origens={origens.filter((origem) => origem.mudou && !origensUsadas.some((usada) => mesmaOrigem(usada, origem)))}
                onTrazer={trazerDeNovo}
              />
            </div>
          ) : null}

          {!naEtapaFinal && !encerrado && active?.verificacao ? (
            <DadosDoOrgao
              key={`dados-${active.id}`}
              dados={dadosDoOrgao}
              gerando={gerandoRascunho}
              onResolver={resolverDado}
              orientacao={orientacaoDaSecao.texto}
              onUsarRespostas={(orientacao) => gerarComIa("redigir", orientacao)}
            />
          ) : null}
          {!naEtapaFinal && !encerrado && active?.id === "4" && active.verificacao ? (
            <CalculoDaQuantidade processoId={processoId} onLevarAoTexto={levarMemoria} />
          ) : null}
          {local.recuperado && !naEtapaFinal ? (
            <RascunhoRecuperado recuperado={local.recuperado} onDescartar={descartarRecuperado} className="mb-3" />
          ) : null}
          <div ref={areaDaSecao}>
            {!naEtapaFinal && active?.painel && active.painel !== "ata" ? (
              /*
                O painel recebe a geração: ele é quem sabe montar o rascunho a
                partir do processo, e os dois botões ficam lado a lado lá dentro.
              */
              <>
                <PainelDaSecao
                  secao={active}
                  processoId={processoId}
                  rascunho={rascunho}
                  setRascunho={setRascunho}
                  gerando={gerandoRascunho}
                  onGerarComIa={handleGerarIA}
                  tipo={tipo}
                />
              </>
            ) : !naEtapaFinal && active ? (
              comLevantamento(
                <SectionBlock hint={active.hint ?? ""}>
                  {active.desvioDaMinuta && (
                    <div className="mb-3">
                      <JustificativaDoDesvio processoId={processoId} tipo={tipo} secao={active} />
                    </div>
                  )}
                  {/*
                    O campo, as ferramentas do texto e o bloco da IA, na mesma ordem
                    dos painéis (§112). A seção concluída também os mostra: era só
                    aqui que o texto da minuta ficava fora de alcance (§114).
                  */}
                  <div className="flex flex-col gap-3">
                    <CampoDaSecao
                      ref={campoDoTexto}
                      texto={rascunho}
                      onChange={setRascunho}
                      rows={6}
                      ariaLabel={active.titulo}
                      placeholder="Preencha o conteúdo desta seção..."
                    />
                    <CaminhosDaSecao
                      gerando={gerandoRascunho}
                      onGerarComIa={handleGerarIA}
                      texto={rascunho}
                      setTexto={setRascunho}
                      preenchimentos={active.painel === "ata" ? exemplosNaSecao(exemplos.data) : []}
                    />
                  </div>
                </SectionBlock>
              )
            ) : null}
          </div>
          {!naEtapaFinal && !encerrado && recusa && recusa.secao === active?.id ? (
            <div role="status" className="mt-3 empty:hidden">
              {recusa.deValor ? (
                <FalhaDaSecaoDeValor
                  processoId={processoId}
                  mensagem={recusa.mensagem}
                  comCotacao={processo.data.documentos.includes("Cotação")}
                  onIrParaPrecos={() =>
                    tipo === "Cotação"
                      ? trocarSecao(SECAO_DOS_PRECOS)
                      : router.push(rotaDaSecao(processoId, "Cotação", SECAO_DOS_PRECOS))
                  }
                  onIrParaProcesso={() => router.push(rotaDoProcesso(processoId))}
                  onVerDados={() => router.push(rotaDoBlocoDoProcesso(processoId, ANCORA_DOS_DADOS))}
                />
              ) : (
                <TextoRecusado mensagem={recusa.mensagem} onVerDados={() => router.push(rotaDoBlocoDoProcesso(processoId, ANCORA_DOS_DADOS))} />
              )}
            </div>
          ) : null}

          {/*
            As cláusulas "(Se for o caso)" valem em qualquer seção, inclusive nas de painel próprio: o texto é o mesmo
            `rascunho`, e quem decide quais tirar é quem assina (ADR 117).
          */}
          {!naEtapaFinal && !encerrado && active && (
            <div className="mb-4">
              <ApontamentosDaSecao
                processoId={processoId}
                tipo={tipo}
                secaoId={active.id}
                texto={rascunho}
                destacado={apontamentoDestacado}
                pendente={atendimento}
                atendidosNoTexto={atendidosNoTexto?.secao === active.id ? atendidosNoTexto.ids : []}
                onAtendimento={setAtendimento}
                onAplicar={aplicarAtendimento}
                onDescartar={descartarAtendimento}
                onAplicarTroca={aplicarTroca}
                onMarcados={() => setAtendidosNoTexto(null)}
              />
            </div>
          )}
          {!naEtapaFinal && !encerrado && active && (
            <ClausulasCondicionais
              processoId={processoId}
              tipo={tipo}
              secaoId={active.id}
              texto={rascunho}
              onTextoChange={(texto) => setRascunho(semLinhasEmBranco(texto))}
            />
          )}

          {/*
            As seções da Cotação. A pesquisa de preços é uma só: fontes, preços
            coletados e análise crítica leem da série coletada, e o preço de
            referência vem calculado do servidor da API (§166). Ninguém redigita
            o mesmo número quatro vezes.
          */}
          {active?.painel === "fontes" && (
            <PainelDasFontes
              secao={active}
              processoId={processoId}
              rascunho={rascunho}
              setRascunho={setRascunho}
              gerando={gerandoRascunho}
              onGerarComIa={handleGerarIA}
            />
          )}
          {active?.painel === "coletas" && (
            <PainelDasColetas
              secao={active}
              processoId={processoId}
              rascunho={rascunho}
              setRascunho={setRascunho}
              gerando={gerandoRascunho}
              onGerarComIa={handleGerarIA}
            />
          )}
          {active?.painel === "analise" && (
            <PainelDaAnaliseCritica
              secao={active}
              processoId={processoId}
              rascunho={rascunho}
              setRascunho={setRascunho}
              gerando={gerandoRascunho}
              onGerarComIa={handleGerarIA}
            />
          )}
          {active?.painel === "referencia" && (
            <PainelDoPrecoDeReferencia
              secao={active}
              processoId={processoId}
              rascunho={rascunho}
              setRascunho={setRascunho}
              gerando={gerandoRascunho}
              onGerarComIa={handleGerarIA}
            />
          )}

          {/*
            A dotação orçamentária — TR 'j', Edital (Art. 150) e a cláusula do
            contrato (Art. 92, VIII). O crédito é declarado uma vez, no processo;
            aqui ele é mostrado, confrontado com o valor estimado e escrito.
          */}
          {active?.painel === "dotacao" && (
            <PainelDotacao
              secao={active}
              processoId={processoId}
              rascunho={rascunho}
              setRascunho={setRascunho}
              gerando={gerandoRascunho}
              onGerarComIa={handleGerarIA}
              // A alínea 'j' do TR pede a dotação **e** a previsão no PCA; o
              // Art. 150 e o Art. 92, VIII pedem só o crédito.
              comPrevisaoNoPca={tipo === "TR"}
              tipo={tipo}
            />
          )}

          {/* Previsão no PCA — acompanha o inciso II. Precisa do processo, e
              por isso não passa pelo despachante genérico de painéis. */}
          {active?.painel === "pca" && (
            <PainelPca
              secao={active}
              processoId={processoId}
              rascunho={rascunho}
              setRascunho={setRascunho}
              gerando={gerandoRascunho}
              onGerarComIa={handleGerarIA}
            />
          )}

          {/*
            A dispensa vale para toda seção dispensável, tenha painel ou não. A
            do inciso II tem painel próprio e ficava sem a ação: a lei permite
            dispensá-la e a tela não oferecia o caminho. A seção
            acrescentada pelo servidor não se dispensa: o servidor recusa, e ela
            se exclui na etapa final.
          */}
          {active && !active.obrigatoria && active.origem === "catalogo" && rascunho.trim() === "" && (
            <div className="mt-4">
              <DispensaDeSecao
                key={active.id}
                processoId={processoId}
                secao={active}
                tipo={tipo}
                pendente={salvar.isPending}
                onDispensar={(justificativa) =>
                  salvar.mutate({
                    secaoId: active.id,
                    conteudo: "",
                    justificativaDispensa: justificativa,
                  })
                }
                onDesfazer={() =>
                  salvar.mutate({ secaoId: active.id, conteudo: "", justificativaDispensa: "" })
                }
              />
            </div>
          )}


          {/*
            O texto de outro modelo da seção aberta entra pelo "Preencher com"
            do bloco (§114); o que não tem seção correspondente fica na etapa
            final, para não se perder.
          */}
          {naEtapaFinal && (
            <TextosDeOutroModelo
              titulo="Textos Sem Seção Correspondente"
              textos={(documento.data?.textosDeOutroModelo ?? []).filter((texto) => texto.secaoAlvo === undefined)}
            />
          )}

          {trocandoModelo && !encerrado && documento.data && (
            <TrocaDeModelo
              processoId={processoId}
              tipo={tipo}
              modelos={documento.data.modelos}
              versaoGerada={documento.data.versao}
              secoesAtuais={lista.length}
              secoesDoServidor={lista.filter((secao) => secao.origem === "servidor").length}
              onFechar={() => setTrocandoModelo(false)}
            />
          )}

          {/*
            A navegação entre seções. Gerar o documento não está mais aqui: ele
            se gera na etapa final, depois de a pessoa ver o todo (§69).
          */}
          <div className="mt-6 flex flex-wrap justify-between gap-2.5">
            {activeSection === lista[0]?.id && (
              <p id="motivo-secao-anterior" className="sr-only">
                Esta é a primeira seção do documento.
              </p>
            )}
            <Button
              variant="secondary"
              disabled={activeSection === lista[0]?.id}
              ariaDescribedBy={activeSection === lista[0]?.id ? "motivo-secao-anterior" : undefined}
              onClick={() => {
                if (naEtapaFinal) {
                  const ultima = lista[lista.length - 1]
                  if (ultima) trocarSecao(ultima.id)
                  return
                }
                const idx = lista.findIndex((s) => s.id === activeSection)
                const anterior = lista[idx - 1]
                if (anterior) trocarSecao(anterior.id)
              }}
              className={activeSection === lista[0]?.id ? "opacity-40" : ""}
            >
              ← Seção Anterior
            </Button>
            {!naEtapaFinal && (
              <div className="flex flex-wrap gap-2.5">
                {active && naoAprovada?.secao === active.id && (
                  <Button variant="secondary" disabled={salvar.isPending} onClick={() => trocarSecao(naoAprovada.proxima)}>
                    Avançar sem Aprovar
                  </Button>
                )}
                <Button
                  disabled={salvar.isPending}
                  onClick={() => {
                    const idx = lista.findIndex((s) => s.id === activeSection)
                    // Da última seção o avanço leva à etapa final: é o passo
                    // seguinte, e antes ele simplesmente não existia.
                    const proxima = lista[idx + 1]?.id ?? ETAPA_FINAL
                    // No ETP, em branco ou já aprovada e sem mudança, não há o que aprovar: só avança.
                    if (encerrado || nadaAAprovar) irPara(proxima)
                    else handleSave(true, proxima)
                  }}
                >
                  {encerrado
                    ? "Próxima Seção →"
                    : !active?.verificacao
                    ? "Salvar e Avançar →"
                    : nadaAAprovar
                      ? "Avançar →"
                      : rascunho.trim() === ""
                        ? "Salvar e Avançar →"
                        : "Aprovar e Avançar →"}
                </Button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
    </SugestoesDaSecao.Provider>
    </OrientacaoDaIaContexto.Provider>
    </NavegacaoDaPesquisa>
    </SomenteLeitura>
  )
}

/**
 * O que o trilho mostra no lugar do número: o da minuta, quando ela o define
 * (o preâmbulo não tem, e mostra um ponto), ou o próprio código.
 */
function numeroNoTrilho(secao: SecaoDocumento): string {
  if (secao.numero === undefined) return secao.id
  return secao.numero === "" ? "•" : secao.numero
}
