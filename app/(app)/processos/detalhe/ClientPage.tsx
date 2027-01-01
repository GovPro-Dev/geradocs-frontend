"use client"

import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { useEffect, useId, useState, type ReactNode } from "react"

import {
  Button,
  ChoiceCard,
  DateInput,
  Dropdown,
  InfoBanner,
  Input,
  MoneyInput,
  ProgressBar,
  Tag,
  Textarea,
  ValidationMsg,
} from "@/components/ui"
import {
  IconArrowRight,
  IconCheckCircle,
  IconDownload,
  IconEye,
  IconFile,
  IconFileText,
  IconPlus,
} from "@/components/ui/icons"
import { ErrorState, LoadingState } from "@/components/shared/estados"
import { useToast } from "@/components/shared/providers"
import {
  useAtualizarProcesso,
  useConfigTenant,
  useConfirmarContextos,
  useContextosDaContratacao,
  useDfdsDoProcesso,
  useDotacoesDoProcesso,
  useDocumentos,
  useDocumentosConcluidos,
  useEncerrarProcesso,
  useManifestacoes,
  useProcesso,
  useSecoes,
  useServidoresDoOrgao,
  useSessao,
  useRetificacoesExternas,
  useVersoesExternas,
  useValorDaContratacao,
} from "@/lib/api/hooks"
import { ConferenciaDoProcesso } from "@/components/processos/conferencia-do-processo"
import { ValorPreliminar } from "@/components/shared/valor-preliminar"
import { ConciliacaoDeValores } from "@/components/processos/conciliacao-de-valores"
import { EscolhasDoEditalDoProcesso } from "@/components/processos/escolhas-do-edital"
import { OrcamentoSigilosoDoProcesso } from "@/components/processos/orcamento-sigiloso"
import { ArquivamentoSugerido } from "@/components/processos/arquivamento-sugerido"
import { AvisoDaSituacao } from "@/components/processos/aviso-da-situacao"
import { ResumoDaEstimativa } from "@/components/processos/resumo-da-estimativa"
import { ConferenciaDaDispensa } from "@/components/processos/conferencia-da-dispensa"
import { ConsolidacaoDaDemanda } from "@/components/processos/consolidacao-da-demanda"
import { ContextosDaContratacao } from "@/components/processos/contextos-da-contratacao"
import { NaturezaDoObjetoEmPilulas } from "@/components/processos/natureza-do-objeto"
import { DfdsDoProcesso } from "@/components/processos/dfds-do-processo"
import { AnexarDocumentoExterno, chaveDoDocumentoExterno, VersaoZero } from "@/components/processos/documento-externo"
import { PendenciaDaIncorporacao } from "@/components/processos/documentos-da-incorporacao"
import { DotacoesDoProcesso } from "@/components/processos/dotacoes-do-processo"
import { EncerramentoComPendencias } from "@/components/processos/encerramento-com-pendencias"
import { ManifestacoesDoProcesso } from "@/components/processos/manifestacoes-do-processo"
import { OutrasPecasDoProcesso } from "@/components/processos/outras-pecas-do-processo"
import { ItensDaDemanda } from "@/components/processos/itens-da-demanda"
import { JuntadaDoProcesso } from "@/components/processos/juntada-do-processo"
import { ProgressoDosObrigatorios } from "@/components/processos/progresso-dos-obrigatorios"
import { ANCORA_DA_REABERTURA, ReaberturaDoProcesso } from "@/components/processos/reabertura-do-processo"
import { contarAvisos } from "@/lib/normas/aviso-de-norma"
import { TrilhaDoProcesso } from "@/components/processos/trilha-do-processo"
import { RascunhoRecuperado } from "@/components/shared/rascunho-recuperado"
import { BlocoRecolhivel } from "@/components/shared/bloco-recolhivel"
import { rolarAte } from "@/lib/navegador/rolar-ate"
import { SomenteLeitura } from "@/components/shared/somente-leitura"
import {
  CATALOGO,
  agruparAnexos,
  documentosDaBarra,
  documentosDaModalidade,
  ehObrigatorio,
  ordenar,
  pendencias,
  segmentosDoQuadro,
} from "@/lib/documentos"
import {
  ANCORA_DA_DEMANDA,
  ANCORA_DOS_DADOS,
  rotaDoDocumentoGerado,
  rotaDosApontamentos,
  rotaDoProcesso,
  rotaDoProcessoNovo,
  rotaDoRetificadoFora,
  rotaDosDocumentosDoProcesso,
} from "@/lib/documentos/rotas"
import {
  documentosPendentes,
  apontamentosAbertosPorExtenso,
  avisoDosApontamentos,
  desfechoQueEncerrou,
  documentosPorFazerSemCobranca,
  houveTroca,
  impactoTrocaModalidade,
  podeAbrirProcessoNovo,
  LEI_14133_PUBLICADA,
  problemaNaAberturaNoOrgao,
  problemaNaDescricao,
  proximoPasso,
  type PontoDoDocumento,
  type ProximoPasso,
  problemaNoNumeroDoIncorporado,
  problemaNoObjetoDaDemanda,
  problemaNoNumeroDoProcessoNovo,
  somaDosApontamentos,
  rotuloDaModalidade,
  rotuloDaVersao,
} from "@/lib/dominio"
import { dataBrasiliaISO, formatBRL, formatData, formatDataHora, formatNumeroBR, parseValorBR } from "@/lib/format"
import { opcoesDeSecretaria } from "@/lib/secretarias/opcoes"
import {
  esquecerRascunho,
  useAbrirComRascunho,
  useAbrirOQueTemRascunho,
  useRascunhoLocal,
} from "@/lib/navegador/rascunho-local"
import {
  NATUREZA_DO_OBJETO,
  type NaturezaDoObjeto,
  FORMA_DA_DISPENSA,
  FUNDAMENTO_DA_DISPENSA,
  type FundamentoDaDispensa,
  MODALIDADE_LABEL,
  type FormaDaDispensa,
  type Modalidade,
  type Processo,
  STATUS_PROCESSO_LABEL,
  type StatusProcesso,
  type TipoDocumento,
} from "@/lib/types"

/** O cartão que encerra, para o próximo passo chegar nele. */
const ANCORA_DO_ENCERRAMENTO = "encerrar-processo"

/**
 * Rola até o cartão "Reabrir Processo" quando a URL traz a âncora dele.
 *
 * <p>É o endereço do link "Abrir o Processo" do aviso do processo encerrado, na Cotação. O cartão só
 * existe depois de o processo carregar, e a âncora do navegador já passou: sem isto a pessoa cairia
 * no topo da capa, com o cartão perto do fim. Sem o cartão (processo em andamento, ou encerrado pela
 * decisão da autoridade) nada rola.
 */
function useRolarAteAReabertura(carregado: boolean) {
  useEffect(() => {
    if (!carregado || window.location.hash !== `#${ANCORA_DA_REABERTURA}`) return
    const cartao = document.getElementById(ANCORA_DA_REABERTURA)
    return cartao === null ? undefined : rolarAte(cartao, "center")
  }, [carregado])
}

/**
 * O documento retificado fora da plataforma, que vira a versão seguinte (ADR-117 do back-end). Encerrado o processo,
 * o botão fica só onde há arquivo enviado: é por ele que se baixa (§183).
 */
function RetificadoFora({
  processoId,
  tipo,
  encerrado,
}: {
  processoId: string
  tipo: TipoDocumento
  encerrado: boolean
}) {
  const router = useRouter()
  const enviados = useRetificacoesExternas(encerrado ? processoId : "", tipo)
  if (encerrado && !enviados.data?.length) return null
  return (
    <Button size="sm" variant="ghost" onClick={() => router.push(rotaDoRetificadoFora(processoId, tipo))}>
      Retificado Fora
    </Button>
  )
}

/** O documento pronto mostra o que mais se usa. O resto fica a um clique, com o fundamento (§222). */
function MaisOpcoesDoDocumento({ titulo, fundamento, children }: { titulo: string; fundamento: string; children: ReactNode }) {
  const [abertas, setAbertas] = useState(false)
  const id = useId()
  return (
    <>
      <Button size="sm" variant="ghost" ariaExpanded={abertas} ariaControls={id} onClick={() => setAbertas(!abertas)}>
        {abertas ? "Menos Opções" : "Mais Opções"}
        <span className="sr-only">: {titulo}</span>
      </Button>
      {abertas && (
        <div id={id} className="flex w-full flex-wrap items-center gap-2">
          {children}
          <span className="w-full font-mono text-xs text-text-muted">{fundamento}</span>
        </div>
      )}
    </>
  )
}

export default function HubProcesso() {
  const searchParams = useSearchParams()
  const router = useRouter()
  const showToast = useToast()
  const processoId = searchParams.get("id") ?? ""

  const processo = useProcesso(processoId)
  const valorDaContratacao = useValorDaContratacao(processoId)
  useRolarAteAReabertura(processo.data != null)
  const documentos = useDocumentos()
  const dfds = useDfdsDoProcesso(processoId)
  const { data: tenant } = useConfigTenant()
  const atualizar = useAtualizarProcesso()
  const encerrar = useEncerrarProcesso()
  // Apontamento aberto não impede o encerramento: pede justificativa, como o documento que falta (ADR-111 do back-end).
  const manifestacoes = useManifestacoes(processoId)
  const apontamentos = somaDosApontamentos(manifestacoes.data ?? [])
  const apontamentosAbertos = apontamentos.total

  // Seções de cada tipo, para o progresso dos cards. As chamadas são explícitas
  // e em ordem fixa porque hooks não podem ser chamados em laço. Só consultamos
  // documentos que pertencem ao processo; pedir AVISO num pregão recebia 400.
  const temDocumento = (tipo: TipoDocumento) => processo.data?.documentos.includes(tipo) ?? false
  const secoesPorTipo: Record<TipoDocumento, ReturnType<typeof useSecoes>> = {
    "Cotação": useSecoes(processoId, "Cotação", temDocumento("Cotação")),
    ETP: useSecoes(processoId, "ETP", temDocumento("ETP")),
    Mapa: useSecoes(processoId, "Mapa", temDocumento("Mapa")),
    TR: useSecoes(processoId, "TR", temDocumento("TR")),
    Edital: useSecoes(processoId, "Edital", temDocumento("Edital")),
    Aviso: useSecoes(processoId, "Aviso", temDocumento("Aviso")),
    Contrato: useSecoes(processoId, "Contrato", temDocumento("Contrato")),
  }

  // Quais documentos da barra o servidor dá por concluídos: o mesmo critério da
  // lista (status final), lido do cache das seções que os cartões já pedem.
  const concluidos = useDocumentosConcluidos(processoId, processo.data ? documentosDaBarra(processo.data) : [])

  // O documento feito fora, a versão 0 de cada tipo (ADR-105 do back-end).
  const versoesExternas = useVersoesExternas(processoId)
  // O tipo cujo envio de documento feito fora está aberto no cartão.
  // O anexo de fora aberto: a revisão nova, ou a versão anterior que ficou de fora (ADR-140 do back-end).
  const [anexandoDeFora, setAnexandoDeFora] = useState<{ tipo: TipoDocumento; anterior: boolean } | null>(null)

  // Encerrado, o servidor da API recusa toda escrita: a capa só mostra, e reabrir é o caminho (§183).
  const encerrado = processo.data?.status === "concluido"
  const [emEdicao, setEditando] = useState(false)
  const editando = emEdicao && !encerrado
  // Os tópicos que cada natureza traz ao ETP, para a dica da escolha, e os
  // contextos declarados, que a edição da capa grava junto (ADR-061).
  const contextos = useContextosDaContratacao(processoId)
  const confirmarContextos = useConfirmarContextos(processoId)
  const [contextosEscolhidos, setContextosEscolhidos] = useState<string[]>([])
  const [objeto, setObjeto] = useState("")
  const [objetoDemanda, setObjetoDemanda] = useState("")
  const [numeroNoOrgao, setNumeroNoOrgao] = useState("")
  // Só o processo incorporado tem a data de abertura no órgão (ADR-103 do back-end).
  const [abertoNoOrgaoEm, setAbertoNoOrgaoEm] = useState("")
  const [secretaria, setSecretaria] = useState("")
  const [responsavel, setResponsavel] = useState("")
  const [valor, setValor] = useState("")
  const [fundamento, setFundamento] = useState<FundamentoDaDispensa | "">("")
  // Quem pode responder pelo processo: os colegas, quem está logado e o atual.
  const servidores = useServidoresDoOrgao(editando)
  const sessao = useSessao()
  const [naturezaDoObjeto, setNaturezaDoObjeto] = useState<NaturezaDoObjeto | "">("")
  // A modalidade em edição; o impacto da troca aparece antes de salvar.
  const [novaModalidade, setNovaModalidade] = useState<Modalidade | null>(null)
  // Na dispensa, a forma (direta ou com disputa) decide os documentos tanto
  // quanto a modalidade — e trocá-la passa pelo mesmo alerta (ADR-046).
  const [novaForma, setNovaForma] = useState<FormaDaDispensa | "">("")
  const [confirmandoEncerramento, setConfirmandoEncerramento] = useState(false)
  const [montandoJuntada, setMontandoJuntada] = useState(false)

  const declarados = (contextos.data?.contextos ?? []).filter((c) => c.confirmado).map((c) => c.codigo)

  /**
   * Abre a edição da capa inteira: um lugar só para mudar o bloco principal,
   * e um "Salvar" que grava tudo junto.
   */
  const capaSalva = processo.data
    ? {
        objeto: processo.data.objeto,
        objetoDemanda: processo.data.objetoDemanda ?? "",
        numeroNoOrgao: processo.data.numeroNoOrgao ?? "",
        abertoNoOrgaoEm: processo.data.incorporacao?.abertoNoOrgaoEm ?? "",
        secretaria: processo.data.secretariaId ?? "",
        responsavel: processo.data.responsavelId ?? "",
        valor: formatNumeroBR(processo.data.valorEstimado),
        fundamento: (processo.data.fundamentoDaDispensa ?? "") as FundamentoDaDispensa | "",
        naturezaDoObjeto: (processo.data.naturezaDoObjeto ?? "") as NaturezaDoObjeto | "",
        novaModalidade: processo.data.modalidade as Modalidade | null,
        novaForma: (processo.data.formaDaDispensa ?? "") as FormaDaDispensa | "",
        contextosEscolhidos: declarados,
      }
    : null
  type Capa = NonNullable<typeof capaSalva>
  const preencherCapa = (capa: Capa) => {
    setObjeto(capa.objeto)
    setObjetoDemanda(capa.objetoDemanda)
    setNumeroNoOrgao(capa.numeroNoOrgao)
    setAbertoNoOrgaoEm(capa.abertoNoOrgaoEm)
    setSecretaria(capa.secretaria)
    setResponsavel(capa.responsavel)
    setValor(capa.valor)
    setFundamento(capa.fundamento)
    setNaturezaDoObjeto(capa.naturezaDoObjeto)
    setNovaModalidade(capa.novaModalidade)
    setNovaForma(capa.novaForma)
    setContextosEscolhidos(capa.contextosEscolhidos)
  }

  const abrirEdicao = () => {
    if (!capaSalva) return
    preencherCapa(capaSalva)
    setEditando(true)
  }

  /*
    O digitado na capa sobrevive à atualização da página (§150): a edição volta
    aberta, com o que estava nos campos. Espera os contextos, que a capa grava
    junto: sem eles, o salvo pareceria outro.
  */
  const chaveDaCapa = `capa:${processoId}`
  const capaNaTela: Capa = {
    objeto,
    objetoDemanda,
    numeroNoOrgao,
    abertoNoOrgaoEm,
    secretaria,
    responsavel,
    valor,
    fundamento,
    naturezaDoObjeto,
    novaModalidade,
    novaForma,
    contextosEscolhidos,
  }
  const localDaCapa = useRascunhoLocal(
    editando && capaSalva ? chaveDaCapa : null,
    capaNaTela,
    capaSalva ?? capaNaTela,
    preencherCapa,
  )
  useAbrirComRascunho(capaSalva && !encerrado && !contextos.isPending ? chaveDaCapa : null, abrirEdicao)
  // A justificativa do encerramento digitada e não enviada reabre a janela (§150).
  const chaveDoEncerramento = `encerramento:${processoId}`
  useAbrirComRascunho(
    processo.data && !encerrado ? chaveDoEncerramento : null,
    () => setConfirmandoEncerramento(true),
  )
  // O anexo de fora com autor, data ou peça digitados volta aberto no documento certo (§150).
  useAbrirOQueTemRascunho(
    processo.data && !encerrado
      ? processo.data.documentos.flatMap((tipo) => [
          { tipo, anterior: false },
          { tipo, anterior: true },
        ])
      : null,
    (anexo) => chaveDoDocumentoExterno(processoId, anexo.tipo, anexo.anterior),
    setAnexandoDeFora,
  )

  const cancelarEdicao = () => {
    localDaCapa.concluir()
    setEditando(false)
    setNovaModalidade(null)
  }

  // Pelo estado atual: cliques seguidos nas pílulas não se perdem.
  const alternarContexto = (codigo: string) =>
    setContextosEscolhidos((atual) =>
      atual.includes(codigo) ? atual.filter((c) => c !== codigo) : [...atual, codigo],
    )

  if (processo.isPending) return <LoadingState label="Carregando processo..." />
  if (processo.isError || !processo.data) {
    return (
      <div className="p-4 sm:p-5 lg:p-7">
        <div className="rounded-card border border-border bg-surface">
          <ErrorState message={processo.error?.message} onRetry={() => void processo.refetch()} />
        </div>
      </div>
    )
  }

  const proc = processo.data
  // O mesmo aviso da lista. A contagem é a do cartão Manifestações; até ele carregar, a que veio com o processo.
  const aviso = avisoDosApontamentos({
    status: proc.status,
    apontamentosAbertos: manifestacoes.data ? apontamentos : proc.apontamentosAbertos,
  })
  const desfecho = desfechoQueEncerrou(proc)
  const docsGerados = (documentos.data ?? []).filter((d) => d.processoId === processoId)
  const tiposGeradosAgora = docsGerados.map((d) => d.tipo)

  const paraDispensa = novaModalidade === "Dispensa Art. 75"
  const formas = { de: proc.formaDaDispensa, para: paraDispensa && novaForma !== "" ? novaForma : undefined }
  // Sem a forma escolhida, a dispensa ainda não tem regra de documentos para comparar.
  const trocaDefinida = novaModalidade !== null && (!paraDispensa || novaForma !== "")
  const impacto =
    novaModalidade === null || !trocaDefinida
      ? null
      : impactoTrocaModalidade(proc.modalidade, novaModalidade, proc.documentos, tiposGeradosAgora, formas)

  const trocaDeModalidade = novaModalidade !== null && impacto !== null && houveTroca(proc.modalidade, novaModalidade, formas)
  const pendente = atualizar.isPending || confirmarContextos.isPending
  // Moeda em reais, positiva e com duas casas: a máscara do campo já garante o
  // formato, e aqui só falta o maior que zero.
  const valorValido = !editando || parseValorBR(valor) > 0
  // No incorporado o número é obrigatório e a data de abertura no órgão se
  // corrige aqui; no nativo o número é opcional e a data não existe (ADR-103).
  // O processo novo nunca leva o número do antigo (ADR-126 do back-end).
  const incorporacao = proc.incorporacao
  const problemaNoNumero = !editando
    ? null
    : incorporacao
      ? problemaNoNumeroDoIncorporado(numeroNoOrgao)
      : problemaNoNumeroDoProcessoNovo(numeroNoOrgao, proc.originadoDe?.numeroNoOrgao)
  const problemaNaAbertura = editando && incorporacao ? problemaNaAberturaNoOrgao(abertoNoOrgaoEm) : null
  // Os textos com os limites do servidor (§156): fora deles, o PATCH voltaria 400.
  const problemaNaDescricaoDaCapa = editando ? problemaNaDescricao(objeto) : null
  const problemaNoObjetoDaCapa = editando ? problemaNoObjetoDaDemanda(objetoDemanda) : null
  const problemaNaIdentificacao =
    problemaNaDescricaoDaCapa ?? problemaNoNumero ?? problemaNaAbertura ?? problemaNoObjetoDaCapa

  /**
   * Grava a capa inteira de uma vez: os dados do processo (com a troca de
   * modalidade, que acrescenta o que a nova exige e não tira nada, ADR-047) e
   * depois os contextos, se mudaram.
   */
  const salvarEdicao = async () => {
    try {
      await atualizar.mutateAsync({
        id: processoId,
        objeto: objeto.trim() || undefined,
        objetoDemanda: objetoDemanda.trim(),
        // Só quando muda: a troca vai para a trilha (ADR-096), e em branco apaga.
        ...(numeroNoOrgao.trim() !== (proc.numeroNoOrgao ?? "") ? { numeroNoOrgao: numeroNoOrgao.trim() } : {}),
        // Como o número: só a troca vai, e para a trilha (ADR-103).
        ...(incorporacao && abertoNoOrgaoEm !== incorporacao.abertoNoOrgaoEm ? { abertoNoOrgaoEm } : {}),
        // A troca de secretaria vai para a trilha; mantida, nem é enviada.
        secretariaId: secretaria && secretaria !== proc.secretariaId ? secretaria : undefined,
        // Como a secretaria: só a troca vai, e para a trilha.
        responsavelId: responsavel && responsavel !== proc.responsavelId ? responsavel : undefined,
        naturezaDoObjeto: naturezaDoObjeto === "" ? null : naturezaDoObjeto,
        valorEstimado: valor,
        // O inciso só existe na dispensa; fora dela, o que estava fica como estava.
        ...(paraDispensa ? { fundamentoDaDispensa: fundamento === "" ? null : fundamento } : {}),
        ...(trocaDeModalidade && novaModalidade && impacto
          ? {
              modalidade: novaModalidade,
              ...(formas.para ? { formaDaDispensa: formas.para } : {}),
              documentos: impacto.documentos,
            }
          : {}),
      })
      const mudaramOsContextos =
        contextosEscolhidos.length !== declarados.length || contextosEscolhidos.some((c) => !declarados.includes(c))
      if (mudaramOsContextos) {
        await confirmarContextos.mutateAsync(contextosEscolhidos)
      }
      localDaCapa.concluir()
      setEditando(false)
      showToast(
        trocaDeModalidade && novaModalidade
          ? `Dados do processo atualizados. Modalidade alterada para ${rotuloDaModalidade(novaModalidade, formas.para)}; a troca está na trilha.`
          : "Dados do processo atualizados.",
      )
      setNovaModalidade(null)
    } catch (erro) {
      showToast(erro instanceof Error ? erro.message : "Não foi possível salvar os dados do processo.")
    }
  }

  const adicionarDocumento = (tipo: TipoDocumento) => {
    atualizar.mutate(
      { id: processoId, documentos: ordenar([...proc.documentos, tipo]) },
      {
        onSuccess: () => showToast(`${CATALOGO[tipo].titulo} adicionado ao processo.`),
        onError: (erro) =>
          showToast(erro instanceof Error ? erro.message : "Não foi possível adicionar o documento."),
      },
    )
  }

  /**
   * Tira um documento do processo.
   *
   * <p>Entrava e não saía — nem por engano, nem quando o caso deixava de pedi-lo.
   * Enquanto ficava na lista, contava como pendência no encerramento para
   * sempre. O servidor recusa retirar o que já foi concluído, porque aí ele
   * virou peça dos autos, e o obrigatório da modalidade atual, que o
   * encerramento cobraria logo depois (ADR-047); a tela nem oferece nesses
   * casos.
   */
  const retirarDocumento = (tipo: TipoDocumento) => {
    atualizar.mutate(
      { id: processoId, documentos: proc.documentos.filter((t) => t !== tipo) },
      {
        onSuccess: () => showToast(`${CATALOGO[tipo].titulo} retirado do processo.`),
        onError: (erro) =>
          showToast(
            erro instanceof Error ? erro.message : "Não foi possível retirar o documento.",
          ),
      },
    )
  }

  // Encerramento: a plataforma termina quando os documentos estão prontos. O
  // protocolo e a aprovação acontecem no sistema administrativo da entidade.
  // A regra é do domínio, e não uma filtragem repetida aqui: o servidor cobra a
  // mesma coisa ao encerrar, e duas cópias da regra é como elas divergem.
  const pendentes = documentosPendentes(proc, tiposGeradosAgora)
  const temPendencia = pendentes.length > 0 || apontamentosAbertos > 0
  const semCobranca = documentosPorFazerSemCobranca(proc, tiposGeradosAgora)
  const podeEncerrar = !encerrado && proc.documentos.length > 0
  // O encerrado pela decisão da autoridade que arquiva, revoga ou anula não reabre (ADR-125 do
  // back-end): o caminho dele é o processo novo. O encerrado comum reabre, com o motivo.
  const podeReabrir = encerrado && desfecho === null

  // Pendência não impede: exige justificativa. A plataforma orienta, não trava.
  const encerrarProcesso = (justificativa: string) => {
    encerrar.mutate(
      { processoId, justificativa },
      {
        onSuccess: () => {
          esquecerRascunho(chaveDoEncerramento)
          setConfirmandoEncerramento(false)
          showToast("Processo encerrado. Protocole os documentos no sistema da entidade.")
        },
        onError: (e) => showToast(e instanceof Error ? e.message : "Não foi possível encerrar o processo."),
      },
    )
  }

  // Os documentos que ainda cabem acrescentar — limitados aos cabíveis à
  // modalidade (Dispensa não tem Edital).
  const tiposDisponiveis = documentosDaModalidade(proc.modalidade, proc.formaDaDispensa).filter(
    (t) => !proc.documentos.includes(t),
  )
  const tiposGerados = docsGerados.map((d) => d.tipo)
  const ehDaModalidade = (t: TipoDocumento) => ehObrigatorio(proc.modalidade, t, proc.formaDaDispensa)
  // O obrigatório que não está no processo aparece como cartão (decisão 212): antes só a conta, "0 de 1", o denunciava.
  const obrigatoriosQueFaltam = tiposDisponiveis.filter(ehDaModalidade)
  const outrosDisponiveis = tiposDisponiveis.filter((t) => !ehDaModalidade(t))
  const obrigatoriosDaModalidade = ordenar([...proc.documentos.filter(ehDaModalidade), ...obrigatoriosQueFaltam])
  // Um segmento por documento, com o nome (ADR-139 do back-end). Enquanto os
  // documentos não chegam, ou se divergirem da lista, a barra sai das contagens.
  const segmentosDosDocumentos = segmentosDoQuadro(proc, concluidos)
  const cartoesDosDocumentos = agruparAnexos(proc.documentos).flatMap((grupo, i) => [
    { tipo: grupo.tipo, numero: `${i + 1}.`, anexo: false },
    ...grupo.anexos.map((anexo, j) => ({ tipo: anexo, numero: `${i + 1}.${j + 1}`, anexo: true })),
  ])

  // O próximo passo, na ordem dos cartões. Sem todas as consultas, por espera ou por erro, a linha não afirma nada.
  const secoesDe = (tipo: TipoDocumento) => secoesPorTipo[tipo].data ?? []
  const pontoDe = (tipo: TipoDocumento): PontoDoDocumento => ({
    tipo,
    situacao: !proc.documentos.includes(tipo)
      ? "falta-adicionar"
      : tiposGerados.includes(tipo)
        ? "gerado"
        : secoesDe(tipo).length > 0 && secoesDe(tipo).every((s) => !s.obrigatoria || s.status === "Completo")
          ? "pronto-para-gerar"
          : secoesDe(tipo).some((s) => s.status === "Completo")
            ? "em-andamento"
            : "por-comecar",
  })
  const doFluxo = ordenar([...documentosDaBarra(proc), ...obrigatoriosQueFaltam])
  const sabeOPasso =
    documentos.isSuccess &&
    dfds.isSuccess &&
    manifestacoes.isSuccess &&
    doFluxo.every((tipo) => !proc.documentos.includes(tipo) || secoesPorTipo[tipo].isSuccess)
  const passo =
    encerrado || !sabeOPasso
      ? null
      : proximoPasso({
          documentos: doFluxo.map(pontoDe),
          temItens: (dfds.data ?? []).some((dfd) => dfd.itens.length > 0),
          apontamentosAbertos,
        })

  /**
   * Cartão de um documento do processo.
   *
   * @param anexo apresentado sob o principal — ganha a etiqueta e o fundamento
   *              de anexo
   */
  const cartaoDocumento = (tipo: TipoDocumento, numero: string, anexo = false) => {
    const principal = anexo ? CATALOGO[tipo].anexoDe : undefined
    const meta = CATALOGO[tipo]
    const gerado = docsGerados.find((d) => d.tipo === tipo)
    const finalizado = gerado != null
    const secoesLista = secoesPorTipo[tipo].data ?? []
    const concluidas = secoesLista.filter((s) => s.status === "Completo").length
    const total = secoesLista.length
    const progresso = finalizado ? 100 : total > 0 ? Math.round((concluidas / total) * 100) : 0
    // As normas citadas que mudaram (ADR-100 do back-end): o servidor só os manda no documento em elaboração.
    const avisosDeNorma = contarAvisos(secoesLista)
    // Enquanto as seções não chegam, o cartão não afirma "0%" nem "Elaborar":
    // no Render frio isso durava até 15 s, em documento já completo.
    const carregandoSecoes = !finalizado && secoesPorTipo[tipo].isPending
    // A versão 0 vem antes da primeira versão: anexar só cabe sem v1 e com o
    // processo aberto, as mesmas regras do servidor.
    const revisoesDeFora = (versoesExternas.data ?? []).filter((v) => v.tipo === tipo)
    const podeAnexarDeFora = !finalizado && !encerrado
    // A versão que ficou de fora entra no histórico também depois da v1: não muda a vigente.
    const podeAnexarAnterior = !encerrado && revisoesDeFora.length > 0
    const anexoAberto =
      anexandoDeFora?.tipo === tipo && (anexandoDeFora.anterior ? podeAnexarAnterior : podeAnexarDeFora)
        ? anexandoDeFora
        : null
    // O processo mudou de modalidade: o documento da anterior fica, como peça dos autos, e a barra não o conta.
    const foraDaModalidade = !documentosDaModalidade(proc.modalidade, proc.formaDaDispensa).includes(tipo)
    // Só as seções indispensáveis liberam a geração (no ETP, Art. 18, § 2º).
    const obrigatoriasOk =
      total > 0 && secoesLista.filter((s) => s.obrigatoria).every((s) => s.status === "Completo")
    // Dependências ainda não geradas: o TR se fundamenta no ETP, o Edital
    // tem o TR como anexo, e a minuta de contrato vincula-se a ambos.
    /*
      A dependência é **orientação**, e não trava.

      Antes o cartão bloqueado não tinha botão nenhum: não dava para abrir
      o documento nem para ler o que já estava escrito. Mas o TR se
      fundamenta no ETP e nada impede redigi-lo antes de gerar o ETP — a
      ordem é do fluxo, não da lei —, e travar transformava orientação em
      obstáculo, que é o que fez o fluxo de aprovação sair do produto
      (§24). A etiqueta continua dizendo o que falta (§80).
    */
    const bloqueios = pendencias(tipo, proc.documentos, tiposGerados)
    const dependePendente = bloqueios.length > 0 && !finalizado
    const fundamento = principal ? `${meta.fundamento} · ${principal.fundamento}` : meta.fundamento
    const comMaisOpcoes = finalizado && !encerrado
    const editorHref = `/processos/documento?id=${encodeURIComponent(processoId)}&tipo=${meta.slug}`

    return (
      <div
        /*
         * Bloqueado muda a superfície, não a opacidade.
         *
         * `opacity-70` no cartão inteiro apagava o texto junto: a 70% os
         * cinzas caem para 3,2:1, abaixo dos 4,5:1 da WCAG AA — e apagava
         * justamente a etiqueta que diz o que falta para desbloquear.
         */
        className={`flex flex-col rounded-card border border-border p-5 ${
          dependePendente ? "bg-ice" : "bg-surface"
        }`}
      >
        <div className="mb-3 flex items-start gap-3">
          <span className={`flex size-10 shrink-0 items-center justify-center rounded-lg ${meta.chip}`}>
            <IconFileText size={18} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="font-display text-md font-bold text-text-1">
              <span className="mr-1.5 font-mono text-xs text-text-muted">{numero}</span>
              {meta.titulo}
              {/*
                O que a modalidade exige leva o asterisco, como campo obrigatório
                de formulário: diz quais contam em "1 de 2 obrigatórios" sem
                crescer o cartão. A legenda fica no cabeçalho do bloco.
              */}
              {ehObrigatorio(proc.modalidade, tipo, proc.formaDaDispensa) && (
                <span
                  className="ml-0.5 text-royal"
                  title={`Obrigatório em ${rotuloDaModalidade(proc.modalidade, proc.formaDaDispensa)}`}
                >
                  <span aria-hidden="true">*</span>
                  <span className="sr-only"> (obrigatório)</span>
                </span>
              )}
            </div>
            {!comMaisOpcoes && <div className="mt-0.5 font-mono text-xs text-text-muted">{fundamento}</div>}
            {(principal || foraDaModalidade) && (
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {principal && <Tag tone="neutral">Anexo do {principal.tipo}</Tag>}
                {foraDaModalidade && <Tag tone="neutral">Fora da modalidade vigente</Tag>}
              </div>
            )}
          </div>
          {finalizado ? (
            <span className="flex flex-col items-end">
              <span className="flex items-center gap-1 text-sm font-semibold text-success">
                <IconCheckCircle size={15} strokeWidth={2.5} />
                Finalizado
              </span>
              {gerado && (
                <span
                  className={`mt-0.5 font-mono text-2xs ${
                    gerado.versao > 1 ? "font-semibold text-tint-warning-fg" : "text-text-muted"
                  }`}
                >
                  {rotuloDaVersao(gerado.versao)}
                </span>
              )}
            </span>
          ) : carregandoSecoes ? (
            <span role="status" className="text-sm text-text-muted">Carregando...</span>
          ) : (
            <span className="text-sm font-semibold text-text-3">{progresso}%</span>
          )}
        </div>

        <ProgressBar percent={progresso} />

        {revisoesDeFora.length > 0 && (
          <VersaoZero
            processoId={processoId}
            revisoes={revisoesDeFora}
            podeDividir={podeAnexarDeFora}
            podeCorrigirPeca={!encerrado}
          />
        )}
        {anexoAberto && (
          <AnexarDocumentoExterno
            key={anexoAberto.anterior ? "anterior" : "nova"}
            processoId={processoId}
            entidadeId={proc.entidadeId}
            tipo={tipo}
            jaTemRevisao={revisoesDeFora.length > 0}
            anterior={anexoAberto.anterior}
            onFechar={() => setAnexandoDeFora(null)}
          />
        )}
        <PendenciaDaIncorporacao
          processoId={processoId}
          chave={tipo}
          noProcesso={revisoesDeFora.map((revisao) => revisao.nomeDoArquivo)}
        />

        <div className="mt-4 flex flex-wrap items-center gap-2">
          {dependePendente && (
            <Tag tone="warning">
              Fundamenta-se em {bloqueios.map((d) => CATALOGO[d].titulo).join(" e ")}
            </Tag>
          )}
          {avisosDeNorma > 0 && (
            <Tag tone="warning">
              {avisosDeNorma === 1 ? "1 aviso de norma alterada" : `${avisosDeNorma} avisos de norma alterada`}
            </Tag>
          )}
          {finalizado ? (
            <>
              <Button
                size="sm"
                variant="secondary"
                icon={<IconEye size={13} />}
                onClick={() => router.push(rotaDoDocumentoGerado(processoId, tipo))}
              >
                Visualizar Documento
              </Button>
              {encerrado && (
                <Button size="sm" variant="ghost" onClick={() => router.push(editorHref)}>
                  Ver Seções
                </Button>
              )}
              {/*
                Leva ao editor, e não a um painel aqui: retificar é mudar o
                texto, e era o que o painel da capa não deixava fazer — pedia a
                natureza e a descrição e gerava a versão nova com as seções como
                estavam, iguais às da anterior (§93).
              */}
              {!encerrado && (
                <Button size="sm" variant="ghost" onClick={() => router.push(`${editorHref}&retificar=1`)}>
                  Retificar
                </Button>
              )}
              {encerrado ? (
                <RetificadoFora processoId={processoId} tipo={tipo} encerrado />
              ) : (
                <MaisOpcoesDoDocumento titulo={meta.titulo} fundamento={fundamento}>
                  <Button size="sm" variant="ghost" onClick={() => router.push(editorHref)}>
                    Revisar Seções
                  </Button>
                  <RetificadoFora processoId={processoId} tipo={tipo} encerrado={false} />
                </MaisOpcoesDoDocumento>
              )}
            </>
          ) : encerrado ? (
            <Button size="sm" variant="secondary" icon={<IconEye size={13} />} onClick={() => router.push(editorHref)}>
              Ver Seções
            </Button>
          ) : obrigatoriasOk ? (
            <>
              {/*
                Leva à prévia, e não gera na hora.

                Este botão gerava direto: era o mesmo atalho que a §69
                tirou de dentro das seções — "Finalizar e Gerar" sem
                passar pelo que vai sair — sobrevivendo do lado de fora.
                Agora abre o editor já na etapa de Revisão e Geração, que
                é onde o documento inteiro pode ser lido antes (§81).
              */}
              <Button
                size="sm"
                onClick={() => router.push(`${editorHref}&etapa=revisao`)}
              >
                Revisar e Gerar
              </Button>
              <Button size="sm" variant="ghost" onClick={() => router.push(editorHref)}>
                Revisar Seções
              </Button>
            </>
          ) : (
            <Button
              size="sm"
              icon={<IconArrowRight size={13} strokeWidth={2.5} />}
              onClick={() => router.push(editorHref)}
            >
              {carregandoSecoes ? `Abrir ${tipo}` : progresso > 0 ? `Continuar ${tipo}` : `Elaborar ${tipo}`}
            </Button>
          )}
          {/*
            Documento entrava no processo e não saía — nem por engano, e
            enquanto ficasse contava como pendência no encerramento para
            sempre. Concluído não sai: virou peça dos autos (§80).
          */}
          {podeAnexarDeFora && !anexoAberto && (
            <Button size="sm" variant="ghost" onClick={() => setAnexandoDeFora({ tipo, anterior: false })}>
              {revisoesDeFora.length > 0 ? "Anexar Nova Revisão" : "Anexar Documento Feito Fora"}
            </Button>
          )}
          {podeAnexarAnterior && !anexoAberto && (
            <Button size="sm" variant="ghost" onClick={() => setAnexandoDeFora({ tipo, anterior: true })}>
              Anexar Versão Anterior
            </Button>
          )}
          {/*
            Com a versão 0 anexada, o documento já é peça dos autos: retirá-lo
            esconderia o arquivo guardado, que seguiria contando no teto.
          */}
          {!encerrado && !finalizado && revisoesDeFora.length === 0 && !ehObrigatorio(proc.modalidade, tipo, proc.formaDaDispensa) && (
            <Button
              size="sm"
              variant="ghost"
              disabled={atualizar.isPending}
              onClick={() => retirarDocumento(tipo)}
            >
              Retirar do processo
            </Button>
          )}
        </div>

      </div>
    )
  }

  return (
    <SomenteLeitura value={encerrado}>
    <div className="w-full p-4 sm:p-5 lg:p-7">
      <Link href="/processos" className="mb-3 inline-flex items-center gap-1.5 text-sm font-semibold text-text-3 no-underline">
        <span className="rotate-180">
          <IconArrowRight size={13} strokeWidth={2.5} />
        </span>
        Voltar aos Processos
      </Link>

      {/* Um aviso só, no topo: o que segue é leitura e download, e o caminho para alterar. */}
      {encerrado && (
        <InfoBanner tone={desfecho ? "info" : "success"} className="mb-4">
          <span>
            {desfecho ? `Processo ${desfecho.rotulo.toLowerCase()} por decisão da autoridade.` : "Processo encerrado."}
          </span>{" "}
          <span>
            Só leitura e download.
            {podeReabrir && (
              <>
                {" "}
                <a href={`#${ANCORA_DA_REABERTURA}`} className="font-semibold underline">
                  Reabrir Processo
                </a>
              </>
            )}
          </span>
        </InfoBanner>
      )}

      {/* Cabeçalho do processo */}
      <div className="mb-6 rounded-card border border-border bg-surface p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            {/*
              Só o número e o título no topo: status e modalidade são campos da
              capa, como os outros, e os obrigatórios moram em Documentos do
              Processo, que é do que eles falam.
            */}
            <span className="font-mono text-xs text-text-muted">{proc.numero}</span>
            {proc.numeroNoOrgao && (
              <span className="ml-2 text-xs text-text-muted">
                · Processo no órgão nº <span className="font-mono">{proc.numeroNoOrgao}</span>
              </span>
            )}
            {incorporacao && (
              <span className="ml-2">
                <Tag tone="neutral">Incorporado</Tag>
              </span>
            )}
            <h1 className="mt-2 mb-0 font-display text-xl font-extrabold tracking-tight break-words text-text-1 sm:text-2xl">
              {proc.objeto}
            </h1>
            {/*
              O vínculo nos dois sentidos (ADR-126 do back-end): o antigo fica
              como referência, só para leitura, com os documentos e os downloads.
            */}
            {proc.originadoDe && (
              <p className="m-0 mt-1 text-sm text-text-3">
                Originado de{" "}
                <Link href={rotaDoProcesso(proc.originadoDe.processoId)} className="font-mono font-semibold text-royal">
                  {proc.originadoDe.numero}
                </Link>
                {proc.originadoDe.numeroNoOrgao && (
                  <>
                    {" "}
                    (nº <span className="font-mono">{proc.originadoDe.numeroNoOrgao}</span> no órgão)
                  </>
                )}
                , que fica como referência.
              </p>
            )}
            {proc.processoNovo && (
              <p className="m-0 mt-1 text-sm text-text-3">
                Processo novo aberto a partir deste:{" "}
                <Link href={rotaDoProcesso(proc.processoNovo.processoId)} className="font-mono font-semibold text-royal">
                  {proc.processoNovo.numero}
                </Link>
                .
              </p>
            )}
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {/* O encerrado pela autoridade diz como terminou, sem o "Concluído" verde ao lado (§163). */}
            {!desfecho && <Tag tone={TOM_DO_STATUS[proc.status]}>{STATUS_PROCESSO_LABEL[proc.status]}</Tag>}
            <Tag tone="info">{rotuloDaModalidade(proc.modalidade, proc.formaDaDispensa)}</Tag>
            <ArquivamentoSugerido processo={proc} comData />
            {aviso && <AvisoDaSituacao aviso={aviso} processoId={processoId} />}
          </div>
          {/* Um valor só, o que vale nos documentos, com a origem; os outros ficam em Ver Composição (decisão 215). */}
          <dl className="m-0">
            <Campo rotulo="Valor Estimado">
              <span className="font-mono text-md font-bold">
                {formatBRL(
                  valorDaContratacao.data?.origem === "PRICE_RESEARCH" ? valorDaContratacao.data.valor : proc.valorEstimado,
                )}
              </span>
              <span className="mt-0.5 block text-xs font-normal text-text-3">
                {valorDaContratacao.data?.origem === "PRICE_RESEARCH" ? "Da pesquisa de preços" : proc.valorEstimado > 0 ? "Declarado no processo" : "Ainda não informado"}
              </span>
              {valorDaContratacao.data?.preliminar && <ValorPreliminar />}
            </Campo>
          </dl>
        </div>

        {passo && (
          <ProximoPassoDoProcesso
            passo={passo}
            pendente={atualizar.isPending}
            onDocumento={(tipo, situacao) =>
              situacao === "falta-adicionar"
                ? adicionarDocumento(tipo)
                : router.push(
                    `/processos/documento?id=${encodeURIComponent(processoId)}&tipo=${CATALOGO[tipo].slug}${
                      situacao === "pronto-para-gerar" ? "&etapa=revisao" : ""
                    }`,
                  )
            }
            onApontamentos={() => router.push(rotaDosApontamentos(processoId))}
          />
        )}
      </div>

      {/* Documentos do processo — na ordem canônica do fluxo de contratação */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="m-0 font-display text-lg font-bold text-text-1">Documentos do Processo</h2>
          {/* A dica diz quais são, e cada cartão obrigatório leva o asterisco. */}
          <span
            className="mt-1 inline-flex items-start gap-2.5"
            title={`Obrigatórios nesta modalidade: ${obrigatoriosDaModalidade.map((t) => CATALOGO[t].titulo).join(", ")}.`}
          >
            <ProgressoDosObrigatorios processo={proc} barra documentos={segmentosDosDocumentos} />
            {obrigatoriosDaModalidade.length > 0 && (
              <span className="text-xs whitespace-nowrap text-text-muted" aria-hidden="true">
                <span className="text-royal">*</span> obrigatório nesta modalidade
              </span>
            )}
          </span>
        </div>
        {/*
          A juntada só existe com documento gerado: nada é gerado nela (ADR-048).
          E os documentos do processo também moram em Documentos (ADR-049).
        */}
        {docsGerados.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {!montandoJuntada && (
              <Button
                variant="secondary"
                size="sm"
                icon={<IconDownload size={13} />}
                onClick={() => setMontandoJuntada(true)}
              >
                Exportar Juntada
              </Button>
            )}
            <Button size="sm" variant="ghost" onClick={() => router.push(rotaDosDocumentosDoProcesso(processoId))}>
              Ver em Documentos
            </Button>
          </div>
        )}
      </div>

      {montandoJuntada && (
        <JuntadaDoProcesso
          processoId={processoId}
          solicitados={proc.documentos}
          gerados={docsGerados}
          onFechar={() => setMontandoJuntada(false)}
        />
      )}

      {/* Onde os documentos não dizem a mesma coisa (§179). Orienta, não trava. */}
      <div className="mb-3 empty:hidden">
        <ConferenciaDoProcesso processoId={processoId} comTexto={docsGerados.length > 1} />
      </div>

      {/*
        Um cartão por documento, na ordem do fluxo, cada um com metade da
        linha: o anexo vem logo depois do principal, numerado sob ele (4.1) e
        com a etiqueta "Anexo do Edital", e os cartões de uma linha têm a mesma
        altura, sem buraco entre eles.
      */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {obrigatoriosQueFaltam.map((tipo) => (
          <div
            key={tipo}
            role="group"
            aria-label={`${CATALOGO[tipo].titulo}, falta adicionar`}
            className="flex flex-wrap items-center gap-3 rounded-card border border-dashed border-warning bg-surface p-5"
          >
            <span className={`flex size-10 shrink-0 items-center justify-center rounded-lg ${CATALOGO[tipo].chip}`}>
              <IconFileText size={18} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="font-display text-md font-bold text-text-1">{CATALOGO[tipo].titulo}</div>
              <div className="mt-0.5 text-sm text-text-3">Obrigatório nesta modalidade. Falta adicionar.</div>
            </div>
            {!encerrado && (
              <Button
                size="sm"
                icon={<IconPlus size={13} strokeWidth={2.5} />}
                disabled={atualizar.isPending}
                onClick={() => adicionarDocumento(tipo)}
              >
                Adicionar
              </Button>
            )}
          </div>
        ))}
        {cartoesDosDocumentos.map((cartao) => (
          <div key={cartao.tipo} className="flex flex-col [&>*]:flex-1">
            {cartaoDocumento(cartao.tipo, cartao.numero, cartao.anexo)}
          </div>
        ))}
      </div>

      {/* Adicionar novos documentos */}
      {!encerrado && outrosDisponiveis.length > 0 && (
        <div className="mt-4 rounded-card border border-dashed border-border bg-surface px-5 py-4">
          <div className="mb-2.5 text-sm font-semibold text-text-2">Adicionar documento ao processo</div>
          <div className="flex flex-wrap gap-2">
            {outrosDisponiveis.map((tipo) => (
              <button
                key={tipo}
                type="button"
                disabled={atualizar.isPending}
                onClick={() => adicionarDocumento(tipo)}
                className="flex items-center gap-1.5 rounded-md border border-border bg-ice px-3 py-1.75 text-sm font-semibold text-text-2 transition-colors hover:bg-surface disabled:opacity-50"
              >
                <IconPlus size={13} strokeWidth={2.5} />
                {CATALOGO[tipo].titulo}
              </button>
            ))}
          </div>
        </div>
      )}

      {proc.documentos.length === 0 && (
        <InfoBanner tone="info" className="mt-4">
          Nenhum documento no processo.{!encerrado && " Adicione um acima."}
        </InfoBanner>
      )}

      {/*
        A capa inteira num bloco: o que se lê, o que se escolhe em lista e o que se descreve. Editar Dados abre o bloco
        e muda tudo num lugar só.
      */}
      <BlocoRecolhivel
        titulo="Dados da Contratação"
        ancora={ANCORA_DOS_DADOS}
        resumo={`${rotuloDaModalidade(proc.modalidade, proc.formaDaDispensa)} · ${proc.secretaria} · ${proc.responsavel}`}
        abrir={editando}
        acao={(abrir) =>
          encerrado ? null : !editando ? (
            <Button variant="secondary" size="sm" icon={<IconFile size={13} />} onClick={() => {
                abrir()
                abrirEdicao()
              }}>
              Editar Dados
            </Button>
          ) : (
            <div className="flex gap-2">
              <p id="motivo-salvar-capa" className="sr-only">
                {!valorValido
                  ? "Informe um valor estimado maior que zero."
                  : problemaNaIdentificacao ?? "Escolha a forma da dispensa: direta ou com disputa."}
              </p>
              <Button variant="secondary" size="sm" disabled={pendente} onClick={cancelarEdicao}>
                Cancelar
              </Button>
              <Button
                size="sm"
                disabled={pendente || !trocaDefinida || !valorValido || problemaNaIdentificacao !== null}
                ariaDescribedBy={
                  trocaDefinida && valorValido && problemaNaIdentificacao === null ? undefined : "motivo-salvar-capa"
                }
                onClick={() => void salvarEdicao()}
              >
                {pendente ? "Salvando..." : "Salvar"}
              </Button>
            </div>
          )
        }
      >
        <div className="flex flex-col gap-4">
            {/* Aberto antes, no órgão, e trazido para cá (ADR-103 do back-end). */}
            {incorporacao && (
              <p className="m-0 text-sm text-text-3">
                Aberto no órgão em {formatData(incorporacao.abertoNoOrgaoEm)}. Incorporado à plataforma em{" "}
                {formatDataHora(incorporacao.incorporadoEm)}.
              </p>
            )}
          {editando && localDaCapa.recuperado && (
            <RascunhoRecuperado recuperado={localDaCapa.recuperado} onDescartar={localDaCapa.descartar} />
          )}
          {editando && (
            <dl className="m-0">
<Campo rotulo="Descrição do Processo" editando>
              <Textarea
                value={objeto}
                onChange={(e) => setObjeto(e.target.value)}
                rows={2}
                ariaLabel="Descrição do Processo"
              />
              {problemaNaDescricaoDaCapa && (
                <div className="mt-2">
                  <ValidationMsg type="error" msg={problemaNaDescricaoDaCapa} />
                </div>
              )}
            </Campo>
          </dl>
          )}

          {editando && (
            <dl className="m-0">
              <Campo rotulo="Número do Processo no Órgão" editando>
                <Input
                  value={numeroNoOrgao}
                  onChange={(e) => setNumeroNoOrgao(e.target.value)}
                  ariaLabel="Número do processo no órgão"
                  placeholder="Ex: 004321/2025"
                />
                <p className="m-0 mt-1 text-xs text-text-3">
                  {problemaNoNumero ??
                    (incorporacao
                      ? "Obrigatório no processo incorporado. Sai na abertura dos documentos concluídos a partir de agora."
                      : "Opcional. Sai na abertura dos documentos concluídos a partir de agora.")}
                </p>
              </Campo>
            </dl>
          )}

          {editando && incorporacao && (
            <dl className="m-0">
              <Campo rotulo="Data de Abertura no Órgão" editando>
                <DateInput
                  value={abertoNoOrgaoEm}
                  onChange={setAbertoNoOrgaoEm}
                  min={LEI_14133_PUBLICADA}
                  max={dataBrasiliaISO()}
                  ariaLabel="Data de abertura no órgão"
                />
                <p className="m-0 mt-1 text-xs text-text-3">
                  {problemaNaAbertura ?? "O dia em que o processo foi aberto no órgão, de 01/04/2021 até hoje."}
                </p>
              </Campo>
            </dl>
          )}

          <dl className="m-0 grid grid-cols-1 gap-4 sm:grid-cols-3">
            {editando && (
              <Campo rotulo="Valor Estimado" editando>
                <MoneyInput value={valor} onChange={setValor} ariaLabel="Valor estimado" />
              </Campo>
            )}
            <Campo rotulo="Última Movimentação">{formatDataHora(proc.ultimaMovimentacaoEm)}</Campo>
          </dl>

          <dl className="m-0 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Campo rotulo="Modalidade" editando={editando && novaModalidade !== null}>
              {editando && novaModalidade !== null ? (
                <Dropdown
                  value={novaModalidade}
                  onChange={(v) => setNovaModalidade(v as Modalidade)}
                  ariaLabel="Modalidade do processo"
                  options={Object.entries(MODALIDADE_LABEL).map(([value, label]) => ({ value, label }))}
                />
              ) : (
                <Tag tone="info">{rotuloDaModalidade(proc.modalidade, proc.formaDaDispensa)}</Tag>
              )}
            </Campo>
            <Campo rotulo="Secretaria" editando={editando}>
              {editando ? (
                <Dropdown
                  value={secretaria}
                  onChange={setSecretaria}
                  ariaLabel="Secretaria requisitante"
                  options={opcoesDeSecretaria(tenant?.secretarias ?? [], proc)}
                />
              ) : (
                proc.secretaria
              )}
            </Campo>
            <Campo rotulo="Responsável" editando={editando}>
              {editando ? (
                <Dropdown
                  value={responsavel}
                  onChange={setResponsavel}
                  ariaLabel="Responsável pelo processo"
                  options={opcoesDeResponsavel(proc, sessao.data?.usuario, servidores.data ?? [])}
                />
              ) : (
                proc.responsavel
              )}
            </Campo>
          </dl>

          {editando && novaModalidade !== null && paraDispensa && (
            <div role="group" aria-label="Forma da dispensa" className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
              {(Object.keys(FORMA_DA_DISPENSA) as FormaDaDispensa[]).map((chave) => (
                <ChoiceCard
                  key={chave}
                  size="small"
                  title={FORMA_DA_DISPENSA[chave].titulo}
                  desc={FORMA_DA_DISPENSA[chave].descricao}
                  selected={novaForma === chave}
                  onClick={() => setNovaForma(chave)}
                />
              ))}
            </div>
          )}

          {/*
            O inciso do Art. 75 é o que decide se há teto de valor: por valor
            (I e II) a conferência compara com o limite do exercício; nas outras
            hipóteses (emergência, fornecedor exclusivo) não há teto (§77).
          */}
          {(editando ? paraDispensa : proc.modalidade === "Dispensa Art. 75") && (
            <dl className="m-0">
<Campo rotulo="Fundamento da Dispensa" editando={editando}>
              {editando ? (
                <Dropdown
                  value={fundamento}
                  onChange={(v) => setFundamento(v as FundamentoDaDispensa | "")}
                  ariaLabel="Fundamento da Dispensa"
                  options={[
                    { value: "", label: "Não declarado" },
                    ...(Object.keys(FUNDAMENTO_DA_DISPENSA) as FundamentoDaDispensa[]).map((chave) => ({
                      value: chave,
                      label: FUNDAMENTO_DA_DISPENSA[chave],
                    })),
                  ]}
                />
              ) : proc.fundamentoDaDispensa ? (
                <Tag tone="info">{FUNDAMENTO_DA_DISPENSA[proc.fundamentoDaDispensa]}</Tag>
              ) : (
                <span className="text-text-faint">Não declarado</span>
              )}
            </Campo>
          </dl>
          )}

          {/*
            A troca não tira nada (ADR-047): diz o que entra para elaboração e o
            que fica sem estar previsto, e quem não for usar retira depois.
          */}
          {editando && impacto && trocaDeModalidade && (
            <InfoBanner tone="info">
              <ul className="m-0 flex list-disc flex-col gap-1 pl-4">
                <li>
                  {impacto.entram.length > 0 ? (
                    <>
                      <strong>Entram para elaboração:</strong>{" "}
                      {impacto.entram.map((t) => CATALOGO[t].titulo).join(", ")}.
                    </>
                  ) : (
                    "Nenhum documento novo."
                  )}
                </li>
                {impacto.naoPrevistos.length > 0 && (
                  <li>
                    <strong>Continuam, sem serem exigidos:</strong>{" "}
                    {impacto.naoPrevistos.map((t) => CATALOGO[t].titulo).join(", ")}. Retire-os se não forem usados.
                  </li>
                )}
              </ul>
            </InfoBanner>
          )}

          {/*
            A natureza escolhe a minuta da AGU do TR e do Contrato (ADR-053) e
            traz ao ETP os tópicos dela (ADR-061). Em pílulas, como os contextos.
          */}
          <dl className="m-0">
<Campo rotulo="Natureza do Objeto" editando={editando}>
            {editando ? (
              <NaturezaDoObjetoEmPilulas
                valor={naturezaDoObjeto}
                onChange={setNaturezaDoObjeto}
                topicos={contextos.data?.topicosDaNatureza}
              />
            ) : proc.naturezaDoObjeto ? (
              <Tag tone="info">{NATUREZA_DO_OBJETO[proc.naturezaDoObjeto]}</Tag>
            ) : (
              <span className="text-text-faint">Não informada</span>
            )}
          </Campo>
          </dl>

          {/* Os contextos da contratação (ADR-061): campo da capa, como a natureza. */}
          <dl className="m-0">
<ContextosDaContratacao
            processoId={processoId}
            editando={editando}
            marcados={contextosEscolhidos}
            onAlternar={alternarContexto}
          />
          </dl>

          {/* Objeto da Demanda: trabalha junto com o DFD e alimenta o ETP. */}
          <dl className="m-0">
<Campo rotulo="Objeto da Demanda" editando={editando}>
            {editando ? (
              <>
                <Textarea
                  value={objetoDemanda}
                  onChange={(e) => setObjetoDemanda(e.target.value)}
                  rows={3}
                  ariaLabel="Objeto da Demanda"
                  placeholder="Ex: Aquisição de 150 microcomputadores tipo desktop e periféricos para os laboratórios..."
                />
                {problemaNoObjetoDaCapa && (
                  <div className="mt-2">
                    <ValidationMsg type="error" msg={problemaNoObjetoDaCapa} />
                  </div>
                )}
              </>
            ) : proc.objetoDemanda ? (
              proc.objetoDemanda
            ) : (
              <span className="text-text-faint">Não informado</span>
            )}
          </Campo>
          </dl>
        </div>

        {/*
          A conferência do valor contra o limite da dispensa. Informa e não
          impede: quem escolhe o fundamento é quem responde pelo processo, e há
          razão que a plataforma não vê (§77).
        */}
        <div className="mt-4">
          <ConferenciaDaDispensa processoId={processoId} />
        </div>

        {/*
          Os três valores do processo têm estatutos diferentes — preliminar do
          DFD (Decreto 10.947/2022, Art. 8º, IV), declarado no processo e apurado
          na pesquisa (Art. 23) — e eram três números soltos (§75).
        */}
        <ResumoDaEstimativa processo={proc} />
        <ConciliacaoDeValores processoId={processoId} valorDeclarado={proc.valorEstimado} />
        <OrcamentoSigilosoDoProcesso processoId={processoId} somenteLeitura={encerrado} />
        <EscolhasDoEditalDoProcesso
          processoId={processoId}
          modalidade={proc.modalidade}
          documentos={proc.documentos}
          somenteLeitura={encerrado}
        />
      </BlocoRecolhivel>

      {/*
        A demanda: o que foi pedido, de onde veio, como acrescentar e o crédito que a suporta. Uma pergunta encadeada,
        num bloco só.
      */}
      <BlocoRecolhivel
        titulo="Demanda Consolidada"
        ancora={ANCORA_DA_DEMANDA}
        resumo={<ResumoDaDemanda processoId={processoId} />}
      >
        <div className="flex flex-col gap-5">
          <ConsolidacaoDaDemanda processoId={processoId} />
          {/*
            Duas operações, e não uma. Registrar o DFD é um ato — o documento de
            uma secretaria pode entrar no meio do processo, o de outra depois —, e
            cadastrar item é outro, que declara a qual DFD aquela quantidade
            pertence (ADR-036). A ordem na tela é a ordem dos atos.
          */}
          <DfdsDoProcesso processoId={processoId} />
          <ItensDaDemanda processoId={processoId} />
          {/*
            O crédito que suporta a despesa. Fica aqui, no processo, e não em
            cada documento: ele serve a Adequação Orçamentária do TR, a Dotação
            do Edital e a cláusula do contrato — escrito à mão nas três, ele
            diverge em duas.
          */}
          <DotacoesDoProcesso processoId={processoId} valorEstimado={valorDaContratacao.data?.valor ?? proc.valorEstimado} />
        </div>
      </BlocoRecolhivel>

      <ManifestacoesDoProcesso processoId={processoId} />

      {/*
        As outras peças dos autos (ADR-141 do back-end): o que fundamenta o
        processo e não é um dos documentos da plataforma, no incorporado e no nativo.
      */}
      <OutrasPecasDoProcesso processoId={processoId} entidadeId={proc.entidadeId} encerrado={encerrado} />

      {/* Encerramento — a plataforma entrega os documentos; o protocolo é no GPI */}
      {podeEncerrar && (
        <div
          id={ANCORA_DO_ENCERRAMENTO}
          className="mt-6 flex scroll-mt-4 flex-wrap items-center justify-between gap-4 rounded-card border border-border bg-surface p-5"
        >
          <div className="min-w-0 flex-[1_1_220px]">
            <div className="font-display text-md font-bold text-text-1">Encerrar Processo</div>
            <p id="ajuda-encerrar" className="m-0 mt-1 text-sm text-text-3">
              {pendentes.length === 0
                ? apontamentosAbertos === 0
                  ? "Obrigatórios gerados. Protocole os arquivos no sistema da entidade."
                  : `Obrigatórios gerados, com ${apontamentosAbertosPorExtenso(apontamentosAbertos)}. Encerrar exige justificativa.`
                : `Faltam: ${pendentes.map((t) => CATALOGO[t].titulo).join(", ")}${
                    apontamentosAbertos > 0 ? `, e há ${apontamentosAbertosPorExtenso(apontamentosAbertos)}` : ""
                  }. Encerrar exige justificativa.`}
              {/* O opcional por fazer não é cobrado, mas fica dito: encerrar sem ele é escolha.
                  "Sem elaborar" chamava assim documento 100% preenchido que só faltava gerar (§140). */}
              {semCobranca.length > 0 &&
                ` Opcionais ainda não gerados: ${semCobranca
                  .map((t) => CATALOGO[t].titulo)
                  .join(", ")}.`}
            </p>
          </div>
          <Button
            icon={<IconArrowRight size={14} strokeWidth={2.5} />}
            disabled={encerrar.isPending}
            onClick={() =>
              temPendencia ? setConfirmandoEncerramento(true) : encerrarProcesso("")
            }
          >
            {encerrar.isPending ? "Encerrando..." : "Encerrar Processo"}
          </Button>
        </div>
      )}

      {confirmandoEncerramento && temPendencia && (
        <EncerramentoComPendencias
          chave={chaveDoEncerramento}
          pendentes={pendentes.map((t) => CATALOGO[t].titulo)}
          apontamentosAbertos={apontamentosAbertos}
          pendente={encerrar.isPending}
          onConfirmar={encerrarProcesso}
          onCancelar={() => setConfirmandoEncerramento(false)}
        />
      )}

      {/* Reabrir, no lugar do cartão de encerrar: a Cotação e as manifestações mandam reabrir, e é aqui que se reabre. */}
      {podeReabrir && <ReaberturaDoProcesso processoId={processoId} />}

      {/* O recomeço (ADR-126 do back-end): um processo novo por antigo, só depois da decisão que encerra. */}
      {podeAbrirProcessoNovo(proc) && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-4 rounded-card border border-border bg-surface p-5">
          <div className="min-w-0 flex-[1_1_220px]">
            <div className="font-display text-md font-bold text-text-1">Abrir Processo Novo</div>
            <p className="m-0 mt-1 text-sm text-text-3">
              Com o objeto, a secretaria e a modalidade deste para revisar, sem DFD e sem o valor estimado, e com os
              pontos de atenção que você escolher. Este processo fica como referência, e o registro da decisão não
              pode mais ser desfeito.
            </p>
          </div>
          <Link
            href={rotaDoProcessoNovo(proc.id)}
            className="flex h-9 shrink-0 items-center gap-1.75 rounded-md bg-royal px-3 text-base font-semibold text-surface no-underline transition-colors hover:bg-royal-hover"
          >
            Abrir Processo Novo
            <IconArrowRight size={14} strokeWidth={2.5} />
          </Link>
        </div>
      )}

      {/* Trilha — o que o servidor registrou, e não o que esta aba viu (ADR-024) */}
      <div className="mt-8">
        <h2 className="m-0 mb-3 font-display text-lg font-bold text-text-1">Trilha do Processo</h2>
        {/* O cartão é do próprio componente: é ele o alvo do clique que abre. */}
        <TrilhaDoProcesso processoId={processoId} />
      </div>
    </div>
    </SomenteLeitura>
  )
}

/** O tom da etiqueta de status, no formato das outras etiquetas da capa. */
const TOM_DO_STATUS: Record<StatusProcesso, "neutral" | "info" | "violet" | "success"> = {
  rascunho: "neutral",
  em_elaboracao: "info",
  pronto_para_encerrar: "violet",
  concluido: "success",
}

/** Um campo da capa: rótulo e valor, no mesmo desenho para todos. */
function Campo({
  rotulo,
  editando = false,
  children,
}: {
  rotulo: string
  editando?: boolean
  children: React.ReactNode
}) {
  return (
    <div>
      <dt className="text-2xs font-semibold tracking-caps text-text-muted uppercase">{rotulo}</dt>
      <dd className={`m-0 text-base text-text-1 ${editando ? "mt-1" : "mt-0.5"}`}>{children}</dd>
    </div>
  )
}

/**
 * Quem pode responder pelo processo: o atual, quem está logado e os colegas
 * do órgão, sem repetir. O servidor confere que é servidor ativo do órgão.
 */
function opcoesDeResponsavel(
  processo: Processo,
  eu: { id: string; nome: string } | undefined,
  colegas: { id: string; nome: string }[],
): { value: string; label: string }[] {
  const opcoes = new Map<string, string>()
  if (processo.responsavelId) opcoes.set(processo.responsavelId, processo.responsavel)
  if (eu) opcoes.set(eu.id, eu.nome)
  for (const colega of colegas) opcoes.set(colega.id, colega.nome)
  return [...opcoes].map(([value, label]) => ({ value, label }))
}

/** O resumo do bloco da demanda, na linha: "1 DFD, 80 itens, sem dotação". */
function ResumoDaDemanda({ processoId }: { processoId: string }) {
  const dfds = useDfdsDoProcesso(processoId)
  const dotacoes = useDotacoesDoProcesso(processoId)
  if (dfds.isPending || dotacoes.isPending) return "Carregando..."
  if (dfds.isError || dotacoes.isError) return "Não foi possível carregar tudo. Abra para ver."
  const itens = dfds.data.reduce((soma, dfd) => soma + dfd.itens.length, 0)
  const conta = (n: number, um: string, varios: string, nenhum: string) =>
    n === 0 ? nenhum : n === 1 ? `1 ${um}` : `${n} ${varios}`
  return [
    conta(dfds.data.length, "DFD", "DFDs", "Sem DFD"),
    conta(itens, "item", "itens", "sem item"),
    conta(dotacoes.data.length, "dotação", "dotações", "sem dotação"),
  ].join(", ")
}

const SITUACAO_POR_EXTENSO = {
  "falta-adicionar": "obrigatório nesta modalidade, falta adicionar",
  "por-comecar": "ainda não começou",
  "em-andamento": "em andamento",
  "pronto-para-gerar": "pronto para revisar e gerar",
} as const

/** Troca a âncora: o bloco se abre por ela, e o cartão de encerrar rola até a vista. Repetir o clique também leva. */
function irAte(ancora: string) {
  window.location.hash = ""
  window.location.hash = ancora
}

/** O próximo passo do processo, com um botão só (decisão 215). */
function ProximoPassoDoProcesso({
  passo,
  pendente,
  onDocumento,
  onApontamentos,
}: {
  passo: ProximoPasso
  pendente: boolean
  onDocumento: (tipo: TipoDocumento, situacao: Exclude<PontoDoDocumento["situacao"], "gerado">) => void
  onApontamentos: () => void
}) {
  const { texto, botao, onClick } = (() => {
    switch (passo.acao) {
      case "itens":
        return {
          texto: "cadastrar os itens da demanda",
          botao: "Ir para a Demanda",
          onClick: () => irAte(ANCORA_DA_DEMANDA),
        }
      case "apontamentos":
        return { texto: "responder os apontamentos abertos", botao: "Ir para os Apontamentos", onClick: onApontamentos }
      case "encerrar":
        return {
          texto: "documentos prontos, falta encerrar o processo",
          botao: "Ir para o Encerramento",
          onClick: () => irAte(ANCORA_DO_ENCERRAMENTO),
        }
      case "documento":
        return {
          texto: `${CATALOGO[passo.tipo].titulo}, ${SITUACAO_POR_EXTENSO[passo.situacao]}`,
          botao:
            passo.situacao === "falta-adicionar"
              ? "Adicionar Documento"
              : passo.situacao === "pronto-para-gerar"
                ? "Ir para a Revisão"
                : "Ir para o Documento",
          onClick: () => onDocumento(passo.tipo, passo.situacao),
        }
    }
  })()
  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border-soft pt-4">
      <p className="m-0 min-w-0 flex-[1_1_220px] text-base text-text-2">
        <span className="font-semibold text-text-1">Próximo passo:</span> {texto}.
      </p>
      <Button disabled={pendente} onClick={onClick}>
        {botao}
      </Button>
    </div>
  )
}
