"use client"

import {
  keepPreviousData,
  type QueryClient,
  skipToken,
  useIsMutating,
  useQueries,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query"
import { useCallback, useEffect, useMemo, useState } from "react"

// O envio igual, em curso, não sai duas vezes: o duplo clique não grava em dobro.
import { useMutation } from "@/lib/api/envio-unico"

import {
  enviarBrasao,
  listarServidoresDoOrgao,
  obterBrasao,
  obterTimbre,
  redefinirSenhaDeUsuario,
  removerBrasao,
  revelarCpf,
  salvarTextosDoTimbre,
} from "@/lib/api/access-client"
import {
  enviarFotoDePerfil,
  obterFotoDePerfil,
  removerFotoDePerfil,
} from "@/lib/api/avatar-client"
import { definirTetoDeIa, lerTetoDeIa } from "@/lib/api/ai-budget-client"
import {
  consultarConferenciaDaPesquisa,
  gravarTetoDaCmed,
  justificarRegraDaPesquisa,
  lerNormaDaPesquisa,
  responderRecursoDaUniao,
  retirarTetoDaCmed,
  trocarNormaDaPesquisa,
  type ConferenciaDaPesquisa,
  type DadosDoTeto,
  type EscolhaDaNorma,
} from "@/lib/api/conferencia-da-pesquisa-client"
import {
  gravarPedidoDeCotacao,
  listarPedidosDeCotacao,
  sugerirFornecedores,
  type GravacaoDoPedido,
} from "@/lib/api/pesquisa-direta-client"
import {
  lerCnpjsDoOrgao,
  listarOrigensDasAlternativas,
  salvarCnpjsDoOrgao,
  usarComoAlternativa,
} from "@/lib/api/atas-client"
import { desligarContratacao, ligarContratacao, listarPrecosDasAlternativas } from "@/lib/api/contratacoes-da-alternativa-client"
import {
  buscarPrecosPorTexto,
  buscarPrecosPublicos,
  importarPrecosDoIndice,
  importarPrecosPublicos,
  lerMunicipioDeReferencia,
  procurarMunicipios,
  procurarNoCatalogo,
  reconferirOrigemDaColeta,
  sugerirCodigosDoCatalogo,
  triarPrecosDoIndice,
  triarPrecosPublicos,
  trocarMunicipioDeReferencia,
  type EscolhidoParaImportar,
  type FiltrosDaBusca,
  type FiltrosDaBuscaPorTexto,
  type TipoDoCatalogo,
} from "@/lib/api/busca-de-precos-client"
import { listarBuscasRealizadas } from "@/lib/api/buscas-realizadas-client"
import {
  consultarExemplosDeMercado,
  consultarOrcamentoSigiloso,
  consultarValorDaContratacao,
  decidirOrcamentoSigiloso,
} from "@/lib/api/valor-da-contratacao-client"
import { lerAproveitamentoDaIa } from "@/lib/api/ai-proposal-summary-client"
import { escreverDemanda, melhorarSituacaoProblema } from "@/lib/api/text-improvement-client"
import { iaDisponivel } from "@/lib/api/ai-client"
import { enviarLead, municipiosDaUf } from "@/lib/api/onboarding-client"
import { lerDocumento } from "@/lib/api/leitura-client"
import {
  completarComIa,
  previaDoCompletar,
  registrarCompletarComIa,
  type PedidoDoCompletar,
} from "@/lib/api/completar-com-ia-client"
import type { Respostas } from "@/lib/onboarding/respostas"
import { acompanharIa } from "@/lib/api/acompanhar-ia"
import { comCienciaDaBase } from "@/lib/api/ciencia-da-base"
import {
  buscarNaBaseDocumental,
  darCienciaDaBaseDocumental,
  obterBaseDocumental,
} from "@/lib/api/base-documental-client"
import {
  guardarLeituraDaAta,
  listarLeiturasDaAta,
  revisarAta,
  tirarLeituraDaAta,
  type LeituraParaGuardar,
} from "@/lib/api/ata-client"
import {
  consultarEscolhasDoEdital,
  gravarEscolhasDoEdital,
  type EscolhasDoEdital,
} from "@/lib/api/escolhas-do-edital-client"
import { sugerirItensDoPca, type PrevisaoDeclarada } from "@/lib/api/pca-client"
import {
  analisarClausulasCondicionais,
  confirmarDivisao,
  gerarRascunhoDaSecaoComFontes,
  type ModoDaRedacao,
  atenderApontamentosComIa,
  lerPropostaPendenteDaSecao,
  previaDaIaNaDivisao,
  proporDivisao,
  sugerirDivisaoComIa,
  rejeitarPropostaDeIa,
  sugerirClausulasCondicionais,
  tirarClausulasCondicionais,
  compararRetificacao,
  enviarRetificacaoExterna,
  listarRetificacoesExternas,
  proporDivisaoDaRetificacao,
} from "@/lib/api/authoring-client"
import { confirmarContextos, contextosDoProcesso } from "@/lib/api/contextos-client"
import {
  darCienciaDaCoerencia,
  darCienciaDoAviso,
  lerAvisosDoDocumento,
  levarAvisoAoPainel,
} from "@/lib/api/avisos-client"
import {
  anexarVersaoExterna,
  type ChaveDoEnvio,
  type DocumentosDoEnvio,
  definirEspacoExterno,
  enviarDocumentosDoIncorporado,
  definirNumeroDaPeca,
  lerEspacoExterno,
  listarVersoesExternas,
} from "@/lib/api/documento-externo-client"
import {
  anexarOutraPeca,
  corrigirOutraPeca,
  listarOutrasPecas,
  retirarOutraPeca,
} from "@/lib/api/outras-pecas-client"
import {
  desativarModelo,
  detalheDoModelo,
  listarModelos,
  publicarModelo,
  publicarVersaoDoModelo,
} from "@/lib/api/modelos-client"
import { despachosParaJuntada, geracoesDoDocumento, listarJuntadas } from "@/lib/api/generation-client"
import {
  abrirProcessoNovo,
  propostaDoProcessoNovo,
  anexarArquivoAoDfd,
  listarVersoesDoArquivoDfd,
  anexarDocumentoDaColeta,
  conferenciaDaDispensa,
  atualizarColeta,
  atualizarDotacao,
  atualizarItensDoDfd,
  declararDotacao,
  listarColetas,
  listarDfds,
  listarDotacoes,
  registrarColeta,
  listarAlternativasDeMercado,
  registrarAlternativaDeMercado,
  atualizarAlternativaDeMercado,
  removerAlternativaDeMercado,
  proporItensDaSolucao,
  salvarItensDaSolucao,
  aceitarProposta,
  descartarProposta,
  listarPropostasDeAlternativa,
  proporAlternativas,
  registrarDfd,
  removerColeta,
  consultarPrecoDeReferencia,
  declararIndiceDeAtualizacao,
  desconsiderarColeta,
  reconsiderarColeta,
  removerDfd,
  removerDotacao,
  type DadosDaColeta,
  type IndiceDeAtualizacao,
  type AlternativaProposta,
  type DadosDaAlternativaDeMercado,
  type DadosDaDotacao,
  type ItemDoDfd,
} from "@/lib/api/procurement-client"
import {
  buscarCalculoDaQuantidade,
  gravarCalculoDaQuantidade,
  retirarCalculoDaQuantidade,
  type CalculoDaQuantidade,
  type DadosDaQuantidade,
} from "@/lib/api/quantidade-client"
import { analisarCaminhos, proporTipoDaDemanda, type Necessidade } from "@/lib/api/enquadramento-client"
import {
  afastarApontamento,
  buscarRevisaoDoDocumento,
  revisarDocumento,
  type DocumentoRevisavel,
  type RevisaoDoDocumento,
} from "@/lib/api/revisao-do-etp-client"
import * as api from "@/lib/api/client"
import type { LinhaDaSolucao } from "@/lib/dominio/itens-da-solucao"
import { listarNormasGerais, semBaseGeral } from "@/lib/api/general-regulation-client"
import { declararDimensionamento, obterDimensionamento, obterProntidao } from "@/lib/api/implantation-client"
import {
  cadastrarNorma,
  corrigirNorma,
  excluirNorma,
  listarNormas,
  restabelecerNorma,
  revogarNorma,
  trocarArquivoDaNorma,
  versoesDaNorma,
} from "@/lib/api/regulation-client"
import {
  anexarManifestacao,
  baixarArquivoDaManifestacao,
  confirmarDespacho,
  atenderApontamento,
  conferenciaDosApontamentos,
  conferirComIa,
  confirmarLeitura,
  confirmarLeituraDaImagem,
  corrigirApontamento,
  corrigirManifestacao,
  detalharManifestacao,
  excluirApontamento,
  excluirManifestacao,
  lerComIa,
  lerImagemComIa,
  lerTextoDaManifestacao,
  listarDespachos,
  listarManifestacoes,
  listarApontamentosDoDocumento,
  trocarOndeSeLe,
  previaDaConferencia,
  previaDaLeitura,
  previaDaLeituraDaImagem,
  reabrirApontamento,
  registrarApontamento,
  propostaDoDespacho,
  redigirDespachoComIa,
  transcreverManifestacao,
  trocarArquivoDaManifestacao,
} from "@/lib/api/manifestacoes-client"
import { declararPublicacaoDoEdital, quadroDoCaminho } from "@/lib/api/quadro-do-caminho-client"
import { justificarDivergencia, lerConferenciaDoProcesso } from "@/lib/api/conferencia-client"
import { lerCondicoesDaCompra } from "@/lib/api/condicoes-da-compra-client"
import { lerOrigensDaSecao, lerOrigensMudadas, manterTextoDaOrigem } from "@/lib/api/reaproveitamento-client"
import { avaliacaoDoCaminho, avaliarCaminhoComIa, escolherCaminho } from "@/lib/api/avaliacao-do-caminho-client"
import {
  confirmarSugestaoDeArquivamento,
  listarSugestoesDeArquivamento,
  redigirSugestaoDeArquivamentoComIa,
  propostaDaSugestaoDeArquivamento,
} from "@/lib/api/sugestao-de-arquivamento-client"
import {
  desfazerDecisaoDaAutoridade,
  listarDecisoesDaAutoridade,
  registrarDecisaoDaAutoridade,
} from "@/lib/api/decisao-da-autoridade-client"
import type { DocumentoEmElaboracao } from "@/lib/api/authoring-client"
import type { ListaProcessosParams } from "@/lib/api/client"
import { intervaloDaSugestao, municipioProcuravel } from "@/lib/dominio/busca-de-precos"
import type { CampoLido } from "@/lib/dominio/leitura-dos-documentos"
import { entradaDoApontamento } from "@/lib/dominio/atender-apontamentos"
import { apagarRascunhos } from "@/lib/navegador/rascunho-local"
import { salvarPendencias } from "@/lib/navegador/salvar-antes-de-sair"
import type {
  AberturaDoProcessoNovo,
  AnexoExternoInput,
  DadosDaOutraPeca,
  Apontamento,
  ApontamentoInput,
  AtendimentoInput,
  ConfirmacaoDaDivisao,
  ConfirmacaoDaLeitura,
  ConfirmacaoDaLeituraDaImagem,
  DadosDaManifestacao,
  DesfechoDaDecisao,
  EnvioDaConferencia,
  EscolhaDoCaminho,
  EnvioDaLeitura,
  EnvioDaLeituraDaImagem,
  MetodoDaEstimativa,
  Processo,
  TipoDocumento,
  Tenant,
} from "@/lib/types"

/**
 * Hooks de dados — única porta de entrada das views para a camada de API.
 * Nenhuma página importa mocks diretamente.
 */

export const chaves = {
  sessao: ["sessao"] as const,
  estatisticas: ["estatisticas"] as const,
  processos: (params: ListaProcessosParams) => ["processos", params] as const,
  processo: (id: string) => ["processo", id] as const,
  dfds: (id: string) => ["dfds", id] as const,
  versoesDfd: (processoId: string, dfdId: string) => ["versoes-dfd", processoId, dfdId] as const,
  dotacoes: (id: string) => ["dotacoes", id] as const,
  coletas: (id: string) => ["coletas", id] as const,
  precoDeReferencia: (id: string) => ["preco-de-referencia", id] as const,
  valorDaContratacao: (id: string) => ["valor-da-contratacao", id] as const,
  escolhasDoEdital: (id: string) => ["escolhas-do-edital", id] as const,
  orcamentoSigiloso: (id: string) => ["orcamento-sigiloso", id] as const,
  exemplosDeMercado: (id: string) => ["exemplos-de-mercado", id] as const,
  todosOsExemplosDeMercado: ["exemplos-de-mercado"] as const,
  conferenciaDaPesquisa: (id: string) => ["conferencia-da-pesquisa", id] as const,
  condicoesDaCompra: (id: string) => ["condicoes-da-compra", id] as const,
  pedidosDeCotacao: (id: string) => ["pedidos-de-cotacao", id] as const,
  todosOsFornecedoresSugeridos: (id: string) => ["fornecedores-sugeridos", id] as const,
  fornecedoresSugeridos: (id: string, itemId: string) => ["fornecedores-sugeridos", id, itemId] as const,
  buscasRealizadas: (id: string) => ["buscas-realizadas", id] as const,
  todasAsConferenciasDaPesquisa: ["conferencia-da-pesquisa"] as const,
  normaDaPesquisa: ["norma-da-pesquisa"] as const,
  buscasDePrecos: (processoId: string) => ["busca-de-precos", processoId] as const,
  buscaDePrecos: (
    processoId: string,
    itemId: string,
    filtros: FiltrosDaBusca | FiltrosDaBuscaPorTexto | null,
    vez: number,
  ) => ["busca-de-precos", processoId, itemId, filtros, vez] as const,
  todasAsBuscasDePrecos: ["busca-de-precos"] as const,
  municipioDeReferencia: ["municipio-de-referencia"] as const,
  municipios: (texto: string) => ["municipios", texto] as const,
  triagemDePrecos: (processoId: string) => ["triagem-de-precos", processoId] as const,
  sugestoesDeCodigo: (processoId: string, itemId: string, texto: string) =>
    ["sugestoes-de-codigo", processoId, itemId, texto] as const,
  catalogo: (texto: string, tipo: TipoDoCatalogo | "") => ["catalogo", texto, tipo] as const,
  leiturasDaAta: (id: string) => ["leituras-da-ata", id] as const,
  alternativasMercado: (id: string) => ["alternativas-mercado", id] as const,
  origensDasAlternativas: (id: string) => ["origens-das-alternativas", id] as const,
  precosDasAlternativas: (id: string) => ["precos-das-alternativas", id] as const,
  cnpjsDoOrgao: ["cnpjs-do-orgao"] as const,
  caminhos: (necessidade: Necessidade | null) => ["caminhos", necessidade] as const,
  revisaoDoDocumento: (id: string, tipo: DocumentoRevisavel) => ["revisao-do-documento", id, tipo] as const,
  calculoDaQuantidade: (id: string) => ["calculo-da-quantidade", id] as const,
  alternativasPropostas: (id: string) => ["alternativas-propostas", id] as const,
  dispensa: (id: string) => ["conferencia-dispensa", id] as const,
  iaDisponivel: ["ia-disponivel"] as const,
  tetoDeIa: (entidadeId: string) => ["teto-de-ia", entidadeId] as const,
  aproveitamentoDaIa: (entidadeId: string) => ["aproveitamento-da-ia", entidadeId] as const,
  secoes: (id: string, tipo: TipoDocumento) => ["secoes", id, tipo] as const,
  clausulasCondicionais: (id: string, tipo: TipoDocumento, secaoId: string, texto: string) =>
    ["clausulas-condicionais", id, tipo, secaoId, texto] as const,
  documentos: ["documentos"] as const,
  resumoDocumentos: ["documentos", "resumo"] as const,
  historicoVersoes: (id: string, tipo: TipoDocumento) => ["versoes", id, tipo] as const,
  tenant: (entidadeId?: string) => ["tenant", entidadeId ?? "sessao"] as const,
  usuarios: (entidadeId?: string, busca = "") => ["usuarios", entidadeId ?? "todos", busca] as const,
  entidades: ["entidades"] as const,
  foto: (usuarioId: string | undefined) => ["foto-de-perfil", usuarioId] as const,
  timbre: (entidadeId: string | undefined) => ["timbre", entidadeId] as const,
  brasao: (entidadeId: string | undefined) => ["brasao", entidadeId] as const,
  trilha: (processoId: string) => ["trilha", processoId] as const,
  contextos: (processoId: string) => ["contextos-da-contratacao", processoId] as const,
  auditoria: (params: api.ConsultaAuditoria) => ["auditoria", params] as const,
  servidoresDoOrgao: ["servidores-do-orgao"] as const,
  juntadas: (processoId?: string) => ["juntadas", processoId ?? "todas"] as const,
  despachosDaJuntada: (processoId: string) => ["despachos-da-juntada", processoId] as const,
  geracoes: (processoId: string, tipo: TipoDocumento) => ["geracoes", processoId, tipo] as const,
  versoesExternas: (processoId: string) => ["versoes-externas", processoId] as const,
  outrasPecas: (processoId: string) => ["outras-pecas", processoId] as const,
  baseDocumental: (processoId: string) => ["base-documental", processoId] as const,
  retificacoesExternas: (processoId: string, tipo: TipoDocumento) =>
    ["retificacoes-externas", processoId, tipo] as const,
  espacoExterno: (entidadeId: string) => ["espaco-externo", entidadeId] as const,
  manifestacoes: (processoId: string) => ["manifestacoes", processoId] as const,
  quadroDoCaminho: (processoId: string) => ["quadro-do-caminho", processoId] as const,
  avaliacaoDoCaminho: (processoId: string) => ["avaliacao-do-caminho", processoId] as const,
  manifestacao: (processoId: string, manifestacaoId: string) => ["manifestacao", processoId, manifestacaoId] as const,
  arquivoDaManifestacao: (processoId: string, manifestacaoId: string, revisao: number) =>
    ["arquivo-da-manifestacao", processoId, manifestacaoId, revisao] as const,
  textoDaManifestacao: (processoId: string, manifestacaoId: string) =>
    ["texto-da-manifestacao", processoId, manifestacaoId] as const,
  conferencias: (processoId: string) => ["conferencia-dos-apontamentos", processoId] as const,
  apontamentosDosDocumentos: (processoId: string) => ["apontamentos-do-documento", processoId] as const,
  apontamentosDoDocumento: (processoId: string, tipo: TipoDocumento) =>
    ["apontamentos-do-documento", processoId, tipo] as const,
  avisosDosDocumentos: (processoId: string) => ["avisos-do-documento", processoId] as const,
  avisosDoDocumento: (processoId: string, tipo: TipoDocumento) => ["avisos-do-documento", processoId, tipo] as const,
  /** O que as seções trazem dos outros documentos (§178): muda com qualquer seção do processo. */
  /** Dentro dos avisos do processo: relida sempre que um dado ou uma versão muda (§179). */
  conferenciaDoProcesso: (processoId: string) => ["avisos-do-documento", processoId, "conferencia"] as const,
  origensDoProcesso: (processoId: string) => ["origens-das-secoes", processoId] as const,
  origensDaSecao: (processoId: string, tipo: TipoDocumento, secaoId: string) =>
    ["origens-das-secoes", processoId, tipo, "secao", secaoId] as const,
  origensMudadas: (processoId: string, tipo: TipoDocumento) =>
    ["origens-das-secoes", processoId, tipo, "mudadas"] as const,
  conferencia: (processoId: string, manifestacaoId: string) =>
    ["conferencia-dos-apontamentos", processoId, manifestacaoId] as const,
  despachos: (processoId: string, manifestacaoId: string) => ["despachos", processoId, manifestacaoId] as const,
  propostaDoDespacho: (processoId: string, manifestacaoId: string) =>
    ["proposta-do-despacho", processoId, manifestacaoId] as const,
  sugestoesDeArquivamento: (processoId: string) => ["sugestoes-de-arquivamento", processoId] as const,
  propostaDaSugestaoDeArquivamento: (processoId: string) =>
    ["proposta-da-sugestao-de-arquivamento", processoId] as const,
  decisoesDaAutoridade: (processoId: string) => ["decisoes-da-autoridade", processoId] as const,
  propostaDoProcessoNovo: (processoId: string) => ["proposta-do-processo-novo", processoId] as const,
}

/* ── Sessão / autenticação ─────────────────────────────────────────────────── */

export function useSessao() {
  return useQuery({ queryKey: chaves.sessao, queryFn: api.getSessao, staleTime: Infinity })
}

export function useLogin() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { identificador: string; senha: string }) =>
      api.login(input.identificador, input.senha),
    onSuccess: (sessao) => {
      queryClient.setQueryData(chaves.sessao, sessao)
      void queryClient.invalidateQueries() // recarrega tudo no escopo do novo usuário
    },
  })
}

export function useLogout() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async () => {
      // O texto por salvar vai antes: depois do logout não há sessão para gravá-lo (§163).
      await salvarPendencias()
      return api.logout()
    },
    onSuccess: () => {
      apagarRascunhos()
      queryClient.setQueryData(chaves.sessao, null)
      queryClient.clear()
    },
  })
}

/**
 * Troca a própria senha. É o que libera a sessão no primeiro acesso.
 *
 * <p>Grava a sessão devolvida em vez de invalidá-la: a resposta já traz o
 * usuário sem o marcador, e invalidar faria a tela piscar de volta para a troca
 * antes de a consulta responder.
 */
export function useTrocarPropriaSenha() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { atual: string; nova: string }) =>
      api.trocarPropriaSenha(input.atual, input.nova),
    onSuccess: (sessao) => queryClient.setQueryData(chaves.sessao, sessao),
  })
}

export function useRecuperarSenha() {
  return useMutation({ mutationFn: (email: string) => api.recuperarSenha(email) })
}

export function useRedefinirSenha() {
  return useMutation({
    mutationFn: (input: { token: string; senha: string }) => api.resetarSenha(input.token, input.senha),
  })
}

/**
 * Pergunta, na hora, se ainda há sessão. Para quem grava ao fechar a tela: o
 * "Sair da conta" e a sessão que caiu também fecham a tela, e aí não há com
 * quem gravar (§163).
 */
export function useTemSessao(): () => boolean {
  const queryClient = useQueryClient()
  return useCallback(() => queryClient.getQueryData(chaves.sessao) != null, [queryClient])
}

/** Perfil de acesso do usuário logado (ou undefined enquanto carrega/deslogado). */
export function usePerfil() {
  const { data } = useSessao()
  return data?.usuario.perfilAcesso
}

/* ── Foto de perfil ────────────────────────────────────────────────────────── */

/**
 * A foto de uma pessoa, já como URL utilizável em `<img>`.
 *
 * <p>A rota é autenticada, então os bytes vêm por `fetch` e viram um object URL.
 * Ele é revogado quando o cache o descarta: sem isso, cada troca de foto deixaria
 * o blob anterior preso na memória da aba pelo resto da sessão.
 */
export function useFotoDePerfil(usuarioId: string | undefined) {
  const query = useQuery({
    queryKey: chaves.foto(usuarioId),
    queryFn: () => obterFotoDePerfil(usuarioId as string),
    enabled: usuarioId !== undefined,
    staleTime: Infinity,
  })
  const blob = query.data ?? null
  const url = useMemo(() => (blob ? URL.createObjectURL(blob) : null), [blob])

  // Revoga o anterior quando a foto muda e ao desmontar: sem isto cada troca
  // deixaria o blob antigo preso na memória da aba pelo resto da sessão.
  useEffect(() => {
    if (!url) return
    return () => URL.revokeObjectURL(url)
  }, [url])

  return { url, carregando: query.isPending && usuarioId !== undefined }
}

export function useEnviarFotoDePerfil(usuarioId: string | undefined) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (arquivo: File) => enviarFotoDePerfil(arquivo),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: chaves.foto(usuarioId) }),
  })
}

export function useRemoverFotoDePerfil(usuarioId: string | undefined) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => removerFotoDePerfil(),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: chaves.foto(usuarioId) }),
  })
}

/**
 * A administração redefine a senha de um servidor.
 *
 * <p>Não invalida a listagem: nada do que ela mostra mudou. O que muda é a
 * credencial, e ela volta na resposta para ser entregue.
 */
export function useRedefinirSenhaDeServidor() {
  return useMutation({ mutationFn: (id: string) => redefinirSenhaDeUsuario(id) })
}

/**
 * Revela o CPF inteiro de um servidor.
 *
 * <p>Mutação, e não consulta, embora leia: cada revelação vira uma linha de
 * auditoria, e uma consulta seria refeita sozinha ao remontar a tela ou ao
 * voltar o foco da aba — enchendo a trilha de revelações que ninguém pediu.
 */
export function useRevelarCpf() {
  return useMutation({ mutationFn: (id: string) => revelarCpf(id) })
}

/**
 * A trilha do processo, como o servidor a registrou.
 *
 * <p>Encerrar e reabrir mudam a trilha, e por isso invalidam esta chave — sem
 * isso a tela mostraria o processo encerrado com uma trilha que não registra o
 * encerramento.
 */
export function useTrilhaDoProcesso(processoId: string) {
  return useQuery({
    queryKey: chaves.trilha(processoId),
    queryFn: () => api.getTrilha(processoId),
  })
}

export function useEstatisticas() {
  return useQuery({ queryKey: chaves.estatisticas, queryFn: api.getEstatisticas })
}

export function useAuditoria(params: api.ConsultaAuditoria = {}) {
  return useQuery({
    queryKey: chaves.auditoria(params),
    queryFn: () => api.getAuditoria(params),
  })
}

export function useProcessos(params: ListaProcessosParams = {}) {
  return useQuery({
    queryKey: chaves.processos(params),
    queryFn: () => api.getProcessos(params),
    placeholderData: (anterior) => anterior,
  })
}

export function useProcesso(id: string) {
  return useQuery({
    queryKey: chaves.processo(id),
    queryFn: () => api.getProcesso(id),
    enabled: id !== "",
  })
}

export function useCriarProcesso() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: api.criarProcesso,
    // O assistente sai da tela depois de criar.
    umaVezSo: true,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["processos"] })
      void queryClient.invalidateQueries({ queryKey: chaves.estatisticas })
    },
  })
}

export function useAtualizarProcesso() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: api.AtualizarProcessoInput) => api.atualizarProcesso(input),
    onSuccess: (processo) => {
      queryClient.setQueryData(chaves.processo(processo.id), processo)
      void queryClient.invalidateQueries({ queryKey: ["processos"] })
      // A edição grava o porquê na trilha do servidor.
      void queryClient.invalidateQueries({ queryKey: chaves.trilha(processo.id) })
      // O valor e o inciso são o que a conferência compara: mantê-la velha
      // mostraria um alerta que a edição acabou de resolver.
      void queryClient.invalidateQueries({ queryKey: chaves.dispensa(processo.id) })
      void queryClient.invalidateQueries({ queryKey: chaves.valorDaContratacao(processo.id) })
      void queryClient.invalidateQueries({ queryKey: chaves.quadroDoCaminho(processo.id) })
      // Objeto, modalidade, valor e secretaria trocados viram aviso de coerência nos documentos (ADR-115 do back-end).
      void queryClient.invalidateQueries({ queryKey: chaves.avisosDosDocumentos(processo.id) })
    },
  })
}

/**
 * O documento em elaboração inteiro.
 *
 * <p>Uma consulta só, e duas leituras dela: as seções — que é o que a maior
 * parte da tela usa — e o estado do documento, que o editor precisa para dizer
 * que o rascunho já não é o que a versão gerada guardou (§80). Duas consultas
 * para o mesmo documento seriam duas viagens pela mesma resposta.
 */
export function useDocumentoEmElaboracao(processoId: string, tipo: TipoDocumento) {
  return useQuery({
    queryKey: chaves.secoes(processoId, tipo),
    queryFn: () => api.getDocumento(processoId, tipo),
    enabled: processoId !== "",
  })
}

/**
 * Os documentos que o servidor dá por concluídos, entre os `tipos` pedidos.
 *
 * É o mesmo critério das contagens do processo (status FINAL; ADR-050 e
 * ADR-139 do back-end), e não o acervo: concluir e imprimir são dois passos, e
 * o documento concluído cuja impressão falhou fica sem arquivo. A chave e a
 * consulta são as de `useSecoes`, então o quadro, que já pede cada documento,
 * não faz chamada nova.
 *
 * @returns os tipos concluídos, na ordem pedida; `undefined` enquanto algum
 *          documento não chegou ou não pôde ser lido
 */
export function useDocumentosConcluidos(processoId: string, tipos: TipoDocumento[]) {
  return useQueries({
    queries: tipos.map((tipo) => ({
      queryKey: chaves.secoes(processoId, tipo),
      queryFn: () => api.getDocumento(processoId, tipo),
      enabled: processoId !== "",
    })),
    combine: (resultados) =>
      resultados.every((r) => r.isSuccess)
        ? tipos.filter((_, i) => resultados[i]?.data?.concluido === true)
        : undefined,
  })
}

export function useSecoes(processoId: string, tipo: TipoDocumento, disponivel = true) {
  return useQuery({
    queryKey: chaves.secoes(processoId, tipo),
    queryFn: () => api.getDocumento(processoId, tipo),
    enabled: processoId !== "" && disponivel,
    select: (documento) => documento.secoes,
  })
}

export function useAtualizarSecao(processoId: string, tipo: TipoDocumento) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: {
      secaoId: string
      conteudo: string
      status?: import("@/lib/types").StatusDocumento
      justificativaDispensa?: string
      /** A proposta de IA de onde o texto veio (ADR-066): salvar é aceitá-la. */
      propostaId?: string
      /** De quais seções de outros documentos o texto foi trazido (§178). */
      origens?: import("@/lib/types").OrigemUsada[]
      /** As sugestões da IA que o servidor marcou como conferidas (ADR 188). */
      sugestoesConferidas?: string[]
      /** Aprova o texto do ETP (decisão 200). */
      aprovar?: boolean
      /** Quem precisa validar a seção do ETP, e o quê. */
      validacaoTecnica?: string
      /** Os dados pedidos pela IA que o servidor deu por resolvidos (decisão 202). */
      dadosResolvidos?: string[]
    }) => api.atualizarSecao({ processoId, tipo, ...input }),
    // Devolver a promessa faz o salvamento só terminar com as seções já relidas. Sem isso, a revisão em massa
    // começada logo depois de salvar partia da lista antiga e pulava a última seção (teste de tela em produção,
    // 10/12/2026).
    onSuccess: (secao) => {
      // O texto salvo entra já no cache: quem saiu do editor e volta em seguida
      // encontra o que gravou, e não o de antes enquanto a releitura não chega (§163).
      queryClient.setQueryData<DocumentoEmElaboracao>(chaves.secoes(processoId, tipo), (documento) =>
        documento && {
          ...documento,
          secoes: documento.secoes.map((atual) => (atual.id === secao.id ? secao : atual)),
        },
      )
      // Os avisos do texto e os de coerência saem do texto salvo (ADR-115 do back-end).
      void queryClient.invalidateQueries({ queryKey: chaves.avisosDoDocumento(processoId, tipo) })
      void queryClient.invalidateQueries({ queryKey: chaves.origensDoProcesso(processoId) })
      return queryClient.invalidateQueries({ queryKey: chaves.secoes(processoId, tipo) })
    },
  })
}

/** A prévia da troca de modelo — só quando há um modelo escolhido para comparar. */
export function usePreviaDaTroca(processoId: string, tipo: TipoDocumento, codigo: string | null) {
  return useQuery({
    queryKey: ["previa-da-troca", processoId, tipo, codigo],
    // `enabled` só deixa chegar aqui com o código escolhido.
    queryFn: () => api.getPreviaDaTroca(processoId, tipo, String(codigo)),
    enabled: processoId !== "" && codigo != null,
    // A prévia depende do texto do momento: guardada, mostraria o que a troca
    // faria com o texto de antes.
    staleTime: 0,
    gcTime: 0,
  })
}

/** Escolhe ou troca a minuta do documento (ADR-052 do back-end). */
export function useTrocarModelo(processoId: string, tipo: TipoDocumento) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (codigo: string) => api.trocarModelo(processoId, tipo, codigo),
    onSuccess: (documento) => {
      queryClient.setQueryData(chaves.secoes(processoId, tipo), documento)
      void queryClient.invalidateQueries({ queryKey: chaves.trilha(processoId) })
      void queryClient.invalidateQueries({ queryKey: chaves.origensDoProcesso(processoId) })
    },
  })
}

/**
 * A proposta de IA que ainda espera o servidor na seção (ADR-066).
 *
 * Sem cache: a pergunta é "o que há pendente agora", e uma resposta guardada
 * restauraria um rascunho que já foi salvo ou descartado.
 */
const chaveDaPropostaPendente = (processoId: string, tipo: TipoDocumento, secaoId: string | null) =>
  ["proposta-pendente", processoId, tipo, secaoId] as const

export function usePropostaPendente(processoId: string, tipo: TipoDocumento, secaoId: string | null) {
  return useQuery({
    queryKey: chaveDaPropostaPendente(processoId, tipo, secaoId),
    queryFn: () => lerPropostaPendenteDaSecao(processoId, tipo, String(secaoId)),
    enabled: processoId !== "" && secaoId != null,
    staleTime: 0,
    gcTime: 0,
    retry: false,
  })
}

/**
 * Diz à tela que a seção já não tem proposta pendente (foi salva, descartada ou
 * trocada por outra): sem isso, a resposta guardada a restauraria de novo.
 */
export function useLimparPropostaPendente(processoId: string, tipo: TipoDocumento) {
  const queryClient = useQueryClient()
  return (secaoId: string) =>
    queryClient.setQueryData(chaveDaPropostaPendente(processoId, tipo, secaoId), null)
}

/** O servidor descartou a proposta de IA; o motivo é opcional. */
export function useRejeitarPropostaDeIa(processoId: string, tipo: TipoDocumento) {
  return useMutation({
    mutationFn: (input: { secaoId: string; propostaId: string; motivo?: string }) =>
      rejeitarPropostaDeIa(processoId, tipo, input.secaoId, input.propostaId, input.motivo),
  })
}

/**
 * A redação da seção, sempre pelo mesmo caminho (ADR-068): com a orientação do
 * servidor, quando há, e com as fontes, as lacunas e os avisos.
 */
export function useGerarRascunhoDaSecao(processoId: string, tipo: TipoDocumento) {
  return useMutation({
    mutationFn: (input: { secaoId: string; rascunho: string; orientacao?: string; modo?: ModoDaRedacao }) =>
      comCienciaDaBase(processoId, () =>
        acompanharIa(() =>
          gerarRascunhoDaSecaoComFontes(
            processoId,
            tipo,
            input.secaoId,
            input.rascunho,
            input.orientacao,
            input.modo ?? "redigir",
          ),
        ),
      ),
  })
}

/**
 * As cláusulas "(Se for o caso)" do texto que o editor mostra (ADR 117; ADR-078 do back-end).
 *
 * `ativa` evita a chamada na seção que não tem a marcação. O texto entra na chave: os identificadores das
 * cláusulas valem só para aquele texto exato, e cache de outro texto apontaria para a linha errada.
 */
export function useClausulasCondicionais(
  processoId: string,
  tipo: TipoDocumento,
  secaoId: string,
  texto: string,
  ativa: boolean,
) {
  return useQuery({
    queryKey: chaves.clausulasCondicionais(processoId, tipo, secaoId, texto),
    queryFn: () => analisarClausulasCondicionais(processoId, tipo, secaoId, texto),
    enabled: ativa,
    staleTime: Infinity,
  })
}

/** A sugestão da IA de quais cláusulas provavelmente não se aplicam. Não grava nem tira nada. */
export function useSugerirClausulas(processoId: string, tipo: TipoDocumento) {
  return useMutation({
    mutationFn: (input: { secaoId: string; texto: string }) =>
      acompanharIa(() => sugerirClausulasCondicionais(processoId, tipo, input.secaoId, input.texto)),
  })
}

/** A IA lê a ATA anexada na adesão e a compara com o processo. Não grava nada, e não é parecer. */
export function useRevisarAta(processoId: string) {
  return useMutation({ mutationFn: (arquivo: File) => acompanharIa(() => revisarAta(processoId, arquivo)) })
}

/** As leituras de Ata guardadas nas alternativas do processo. */
export function useLeiturasDaAta(processoId: string) {
  return useQuery({
    queryKey: chaves.leiturasDaAta(processoId),
    queryFn: () => listarLeiturasDaAta(processoId),
    enabled: processoId !== "",
  })
}

/** Guardar substitui a leitura da mesma alternativa; tirar a apaga. */
export function useGuardarLeituraDaAta(processoId: string) {
  const queryClient = useQueryClient()
  const recarregar = () => queryClient.invalidateQueries({ queryKey: chaves.leiturasDaAta(processoId) })
  const guardar = useMutation({
    mutationFn: (leitura: LeituraParaGuardar) => guardarLeituraDaAta(processoId, leitura),
    onSuccess: recarregar,
  })
  const tirar = useMutation({
    mutationFn: (alternativaId: string) => tirarLeituraDaAta(processoId, alternativaId),
    onSuccess: recarregar,
  })
  return { guardar, tirar }
}

/** O texto sem as cláusulas escolhidas. Não grava: quem escolheu confere e salva pelo caminho de sempre. */
export function useTirarClausulas(processoId: string, tipo: TipoDocumento) {
  return useMutation({
    mutationFn: (input: { secaoId: string; texto: string; clausulaIds: string[] }) =>
      tirarClausulasCondicionais(processoId, tipo, input.secaoId, input.texto, input.clausulaIds),
  })
}

/** A justificativa de o documento não seguir a minuta da AGU (§88). */
export function useJustificarModelo(processoId: string, tipo: TipoDocumento) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (texto: string) => api.justificarModelo(processoId, tipo, texto),
    onSuccess: (documento) => {
      queryClient.setQueryData(chaves.secoes(processoId, tipo), documento)
      void queryClient.invalidateQueries({ queryKey: chaves.trilha(processoId) })
    },
  })
}

/** A justificativa da alteração da minuta numa seção (§88). */
export function useJustificarDesvio(processoId: string, tipo: TipoDocumento) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { secaoId: string; texto: string }) =>
      api.justificarDesvio(processoId, tipo, input.secaoId, input.texto),
    onSuccess: (documento) => {
      queryClient.setQueryData(chaves.secoes(processoId, tipo), documento)
      void queryClient.invalidateQueries({ queryKey: chaves.trilha(processoId) })
    },
  })
}

/** Mantém a seção diante do aviso de norma alterada; a decisão vai à trilha (ADR-100 do back-end). */
export function useManterDianteDoAviso(processoId: string, tipo: TipoDocumento) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { secaoId: string; avisoId: string }) =>
      api.manterDianteDoAviso(processoId, tipo, input.secaoId, input.avisoId),
    onSuccess: (documento) => {
      queryClient.setQueryData(chaves.secoes(processoId, tipo), documento)
      void queryClient.invalidateQueries({ queryKey: chaves.trilha(processoId) })
    },
  })
}

/** A revisão da seção pela IA: devolve a sugestão, sem gravar (§87). */
export function useRevisarSecao(processoId: string, tipo: TipoDocumento) {
  return useMutation({
    mutationFn: (input: { secaoId: string; texto: string }) =>
      comCienciaDaBase(processoId, () =>
        acompanharIa(() => api.revisarSecao(processoId, tipo, input.secaoId, input.texto)),
      ),
  })
}

/** Invalida tudo que depende do status ou da trilha de um processo. */
function invalidarProcesso(queryClient: ReturnType<typeof useQueryClient>, processoId: string) {
  void queryClient.invalidateQueries({ queryKey: ["processos"] })
  void queryClient.invalidateQueries({ queryKey: chaves.processo(processoId) })
  void queryClient.invalidateQueries({ queryKey: chaves.estatisticas })
  // Encerrar e reabrir viram evento no servidor: sem isto a tela mostraria o
  // processo encerrado com uma trilha que não registra o encerramento.
  void queryClient.invalidateQueries({ queryKey: chaves.trilha(processoId) })
}

/**
 * Encerra o processo, com a justificativa quando há documento pendente.
 *
 * <p>Grava no cache o processo que o servidor devolveu, além de invalidar: só invalidar deixava
 * "Encerrar Processo" habilitado na capa entre a resposta e a nova consulta.
 *
 * <p>A recusa também manda reler o processo e a trilha: o servidor recusa quando o processo já não
 * está como a tela o mostra (outra pessoa o encerrou), e a capa não pode contradizer a frase dele.
 */
export function useEncerrarProcesso() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { processoId: string; justificativa?: string }) =>
      api.encerrarProcesso(input.processoId, input.justificativa ?? ""),
    onSuccess: (processo) => {
      queryClient.setQueryData(chaves.processo(processo.id), processo)
      invalidarProcesso(queryClient, processo.id)
    },
    onError: (_erro, input) => invalidarProcesso(queryClient, input.processoId),
  })
}

/**
 * Declara a estimativa de valor do processo (ADR-051).
 *
 * <p>Invalida o processo inteiro: a escolha vale para ETP, TR e Cotação, e a
 * versão do processo muda — a capa precisa da nova para editar.
 *
 * <p>As gravações vão uma de cada vez, na ordem em que foram pedidas, e cada uma
 * parte do que a anterior gravou: trocar a forma de cálculo logo depois de
 * digitar a fonte não devolve a fonte antiga, e vice-versa. O campo ausente na
 * mudança fica como está; a forma de cálculo `null` é a não declarada, e nenhuma é assumida (§166).
 */
export function useDeclararEstimativa() {
  const queryClient = useQueryClient()
  return useMutation({
    scope: { id: "declarar-estimativa" },
    mutationFn: (input: {
      processoId: string
      metodo?: MetodoDaEstimativa | null
      fonte?: string
      /** Por que a forma já escolhida mudou (§199). */
      motivo?: string
    }) => {
      const gravada = queryClient.getQueryData<Processo>(chaves.processo(input.processoId))?.estimativa
      // Sem mudança na forma, vai a gravada. A que a tela não sabe nomear vai pelo código do servidor.
      const forma =
        input.metodo === undefined
          ? { metodo: gravada?.metodo, formaNoServidor: gravada?.formaNoServidor }
          : { metodo: input.metodo ?? undefined }
      return api.declararEstimativa(input.processoId, {
        ...forma,
        fonte: input.fonte ?? gravada?.fonte,
        motivo: input.motivo,
      })
    },
    onSuccess: (processo) => {
      queryClient.setQueryData(chaves.processo(processo.id), processo)
      invalidarProcesso(queryClient, processo.id)
      recarregarPrecoDeReferencia(queryClient, processo.id)
    },
  })
}

/**
 * Reabre o processo encerrado, com o motivo, que vai para a trilha.
 *
 * <p>Grava no cache o processo que o servidor devolveu, além de invalidar: a capa, a Cotação e
 * os documentos leem o encerramento desta chave, e só invalidar deixaria o processo encerrado
 * na tela até a nova consulta voltar.
 *
 * <p>A recusa também manda reler o processo e a trilha: quando outra pessoa já o reabriu, o
 * servidor responde "Só é possível reabrir um processo encerrado.", e a capa seguia com
 * "Processo encerrado." até a página ser recarregada.
 */
export function useReabrirProcesso() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { processoId: string; motivo: string }) =>
      api.reabrirProcesso(input.processoId, input.motivo),
    onSuccess: (processo) => {
      queryClient.setQueryData(chaves.processo(processo.id), processo)
      invalidarProcesso(queryClient, processo.id)
    },
    onError: (_erro, input) => invalidarProcesso(queryClient, input.processoId),
  })
}

/** O texto do documento como ele saiu na geração. Vazio antes da primeira. */
export function useCorpoDocumento(processoId: string, tipo: TipoDocumento) {
  return useQuery({
    queryKey: ["corpo-documento", processoId, tipo],
    queryFn: () => api.getCorpoDocumento(processoId, tipo),
    enabled: processoId !== "",
  })
}

/**
 * Acrescentar, renomear, excluir e reordenar as seções que o servidor cria.
 *
 * Todas invalidam as mesmas consultas porque mexem na mesma coisa, a
 * estrutura do documento, e separar as invalidações deixaria a tela mostrando
 * uma estrutura e o corpo de outra.
 */
export function useEstruturaDoDocumento(processoId: string, tipo: TipoDocumento) {
  const queryClient = useQueryClient()
  const invalidar = () => {
    void queryClient.invalidateQueries({ queryKey: chaves.secoes(processoId, tipo) })
    void queryClient.invalidateQueries({ queryKey: ["corpo-documento"] })
  }
  const acrescentar = useMutation({
    mutationFn: (input: { titulo: string; ancora: string; subtopico: boolean }) =>
      api.acrescentarSecaoDoDocumento(processoId, tipo, input.titulo, input.ancora, input.subtopico),
    onSuccess: invalidar,
  })
  const excluir = useMutation({
    mutationFn: (secaoId: string) => api.excluirSecaoDoDocumento(processoId, tipo, secaoId),
    onSuccess: invalidar,
  })
  const reordenar = useMutation({
    mutationFn: (secoesNaOrdem: string[]) =>
      api.reordenarSecoesDoDocumento(processoId, tipo, secoesNaOrdem),
    onSuccess: invalidar,
  })
  const renomear = useMutation({
    mutationFn: (input: { secaoId: string; titulo: string }) =>
      api.renomearSecaoDoDocumento(processoId, tipo, input.secaoId, input.titulo),
    onSuccess: invalidar,
  })
  /** Restaura o subtópico de um contexto declarado que foi tirado (ADR-061). */
  const incluirTopico = useMutation({
    mutationFn: (codigo: string) => api.incluirTopicoDoContextoNoDocumento(processoId, tipo, codigo),
    onSuccess: invalidar,
  })
  return { acrescentar, renomear, excluir, reordenar, incluirTopico }
}

/**
 * Os contextos da contratação do processo (ADR-061): o que a plataforma sugere
 * e o que o servidor confirmou.
 */
export function useContextosDaContratacao(processoId: string) {
  return useQuery({
    queryKey: chaves.contextos(processoId),
    queryFn: () => contextosDoProcesso(processoId),
    enabled: processoId !== "",
  })
}

/**
 * Confirma os contextos. Os documentos do processo passam a oferecer outros
 * tópicos, e a confirmação entra na trilha: os dois são recarregados.
 */
export function useConfirmarContextos(processoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (codigos: string[]) => confirmarContextos(processoId, codigos),
    onSuccess: (contextos) => {
      queryClient.setQueryData(chaves.contextos(processoId), contextos)
      void queryClient.invalidateQueries({ queryKey: ["secoes", processoId] })
      void queryClient.invalidateQueries({ queryKey: chaves.trilha(processoId) })
    },
  })
}

/** A demanda consolidada dos DFDs do processo. */
export function useConsolidacaoDaDemanda(processoId: string) {
  return useQuery({
    queryKey: ["consolidacao-demanda", processoId],
    queryFn: () => api.getConsolidacaoDaDemanda(processoId),
    enabled: processoId !== "",
  })
}

/**
 * A verificação de previsão no PCA e as duas ações do painel.
 *
 * Marcar recarrega a verificação: informar o item muda o que a tela afirma.
 * A citação **não** é uma ação de servidor — o parágrafo vem pronto na própria
 * verificação, e quem grava é quem assina, depois de ler e ajustar (ADR-039).
 */
export function usePrevisaoNoPca(processoId: string) {
  const queryClient = useQueryClient()
  const chave = ["previsao-pca", processoId]
  const verificacao = useQuery({
    queryKey: chave,
    queryFn: () => api.getVerificacaoPca(processoId),
    enabled: processoId !== "",
  })
  const marcar = useMutation({
    mutationFn: (entrada: PrevisaoDeclarada) =>
      api.declararPrevisaoNoPca(processoId, entrada),
    // Aguarda a verificação recarregar (§139): sem isso o formulário fechava com a lista
    // ainda antiga, e o mesmo item podia ser informado de novo nesse intervalo.
    onSuccess: () => queryClient.invalidateQueries({ queryKey: chave }),
  })
  return { verificacao, marcar }
}

/** A IA procura no plano o item de cada demanda sem previsão. Não grava nada. */
export function useSugerirItensDoPca(processoId: string) {
  return useMutation({ mutationFn: () => acompanharIa(() => sugerirItensDoPca(processoId)) })
}

/** O PCA do órgão, na tela de configurações. */
/**
 * Os planos do órgão e a importação de um deles.
 *
 * <p>Planos no plural: o órgão tem um por exercício, e a tela precisa mostrar
 * todos para que se veja **qual exercício está coberto** — é isso que separa
 * "temos PCA" de "temos o PCA do ano em que este processo corre".
 */
export function usePlanosPca() {
  const queryClient = useQueryClient()
  const planos = useQuery({ queryKey: ["planos-pca"], queryFn: () => api.getPlanosPca() })
  const importar = useMutation({
    mutationFn: (entrada: { ano: number; arquivo: File }) => api.importarPlanoPca(entrada),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["planos-pca"] })
      void queryClient.invalidateQueries({ queryKey: ["plano-pca"] })
      void queryClient.invalidateQueries({ queryKey: ["previsao-pca"] })
    },
  })
  return { planos, importar }
}

/**
 * A comparação entre duas versões, com a errata.
 *
 * `enabled` só quando há duas versões escolhidas: pedir a comparação antes
 * disso traria um 400 a cada abertura de painel.
 */
export function useComparacaoDeVersoes(
  processoId: string,
  tipo: TipoDocumento,
  de: number | null,
  para: number | null,
) {
  return useQuery({
    queryKey: ["comparacao-versoes", processoId, tipo, de, para],
    queryFn: () => api.compararVersoes(processoId, tipo, de!, para!),
    enabled: processoId !== "" && de != null && para != null,
  })
}

/**
 * O que a v1 pode ser diante da versão 0 feita fora (ADR-109 do back-end):
 * a etapa final pergunta incorporação ou retificação, e a errata oferece a
 * versão 0 quando a divisão foi conferida.
 */
export function useVersaoZero(processoId: string, tipo: TipoDocumento, ativo = true) {
  return useQuery({
    queryKey: ["versao-zero", processoId, tipo],
    queryFn: () => api.situacaoDaVersaoZero(processoId, tipo),
    enabled: processoId !== "" && ativo,
    // As diferenças seguem o texto das seções, que muda a cada salvamento:
    // a etapa final lê de novo ao abrir, e não a situação de antes da edição.
    refetchOnMount: "always",
  })
}

/** As versões com o texto de cada uma, para comparar o que mudou. */
export function useVersoesComTexto(processoId: string, tipo: TipoDocumento) {
  return useQuery({
    queryKey: ["versoes-com-texto", processoId, tipo],
    queryFn: () => api.getVersoesComTexto(processoId, tipo),
    enabled: processoId !== "",
  })
}

export function useHistoricoVersoes(processoId: string, tipo: TipoDocumento) {
  return useQuery({
    queryKey: chaves.historicoVersoes(processoId, tipo),
    queryFn: () => api.getHistoricoVersoes(processoId, tipo),
    enabled: processoId !== "",
  })
}

export function useDocumentos() {
  return useQuery({ queryKey: chaves.documentos, queryFn: api.getDocumentos })
}

export function useResumoDocumentos() {
  return useQuery({ queryKey: chaves.resumoDocumentos, queryFn: api.getResumoDocumentos })
}

export function useGerarDocumento() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: api.GerarDocumentoInput) => api.gerarDocumento(input),
    onSuccess: (_doc, input) => depoisDaNovaVersao(queryClient, input.processoId),
  })
}

/**
 * Confirma o documento retificado fora (ADR-117 do back-end): a versão nova
 * mexe no mesmo que a conclusão, e a lista dos arquivos retificados mostra a
 * revisão confirmada.
 */
export function useConfirmarRetificacaoExterna() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: api.ConfirmarRetificacaoExternaInput) => api.confirmarRetificacaoExterna(input),
    onSuccess: (_doc, input) => {
      depoisDaNovaVersao(queryClient, input.processoId)
      void queryClient.invalidateQueries({ queryKey: chaves.retificacoesExternas(input.processoId, input.tipo) })
      void queryClient.invalidateQueries({ queryKey: chaves.trilha(input.processoId) })
    },
    // A recusa pode vir de outra confirmação da mesma revisão: a lista é lida de novo.
    onError: (_erro, input) => {
      void queryClient.invalidateQueries({ queryKey: chaves.retificacoesExternas(input.processoId, input.tipo) })
    },
  })
}

/** Os arquivos retificados fora do documento, da revisão mais nova para a mais antiga. */
export function useRetificacoesExternas(processoId: string, tipo: TipoDocumento) {
  return useQuery({
    queryKey: chaves.retificacoesExternas(processoId, tipo),
    queryFn: () => listarRetificacoesExternas(processoId, tipo),
    enabled: processoId !== "",
  })
}

/** Envia o arquivo retificado fora. Nada muda no documento; o espaço do órgão, sim. */
export function useEnviarRetificacaoExterna(processoId: string, tipo: TipoDocumento) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (arquivo: File) => enviarRetificacaoExterna(processoId, tipo, arquivo),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: chaves.retificacoesExternas(processoId, tipo) })
      void queryClient.invalidateQueries({ queryKey: chaves.trilha(processoId) })
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["espaco-externo"] })
    },
  })
}

/**
 * A divisão do arquivo retificado nas seções do documento vigente. Sem cache e
 * sem nova tentativa, como a proposta da versão 0: depende do rascunho do momento.
 */
export function usePropostaDaRetificacao(processoId: string, tipo: TipoDocumento, revisao: number, habilitada: boolean) {
  return useQuery({
    queryKey: ["proposta-da-retificacao", processoId, tipo, revisao],
    queryFn: () => proporDivisaoDaRetificacao(processoId, tipo, revisao),
    enabled: processoId !== "" && habilitada,
    staleTime: 0,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  })
}

/** A versão nova comparada com a vigente. É POST, mas o servidor desfaz tudo: nada se grava. */
export function useCompararRetificacao(processoId: string, tipo: TipoDocumento, revisao: number) {
  return useMutation({
    mutationFn: (destinos: ConfirmacaoDaDivisao["destinos"]) => compararRetificacao(processoId, tipo, revisao, destinos),
  })
}

/** O que muda depois de uma versão nova: o acervo, o histórico, o rascunho, os apontamentos e os avisos. */
function depoisDaNovaVersao(queryClient: QueryClient, processoId: string) {
  void queryClient.invalidateQueries({ queryKey: chaves.documentos })
  void queryClient.invalidateQueries({ queryKey: chaves.resumoDocumentos })
  void queryClient.invalidateQueries({ queryKey: chaves.estatisticas })
  void queryClient.invalidateQueries({ queryKey: ["processos"] })
  void queryClient.invalidateQueries({ queryKey: ["secoes"] })
  void queryClient.invalidateQueries({ queryKey: ["versoes"] })
  void queryClient.invalidateQueries({ queryKey: ["corpo-documento"] })
  void queryClient.invalidateQueries({ queryKey: ["versoes-com-texto"] })
  void queryClient.invalidateQueries({ queryKey: ["versao-zero"] })
  void queryClient.invalidateQueries({ queryKey: ["geracoes"] })
  void queryClient.invalidateQueries({ queryKey: chaves.processo(processoId) })
  // A Cotação concluída fixa o valor estimado do processo (ADR-160 do back-end), que deixa de ser preliminar (§199).
  // Com ele voltam o quadro do caminho e os avisos: o que saiu do texto na versão nova vira aviso nos outros
  // documentos (ADR-115 do back-end).
  recarregarPrecoDeReferencia(queryClient, processoId)
  // A geração preenche a versão que atendeu os itens marcados como atendidos por retificação (ADR-114).
  void queryClient.invalidateQueries({ queryKey: chaves.apontamentosDosDocumentos(processoId) })
  void queryClient.invalidateQueries({ queryKey: chaves.manifestacoes(processoId) })
  void queryClient.invalidateQueries({ queryKey: ["manifestacao", processoId] })
  void queryClient.invalidateQueries({ queryKey: chaves.avaliacaoDoCaminho(processoId) })
}

/** As gerações do documento, cada uma com os seus arquivos — a mais recente primeiro. */
export function useGeracoesDoDocumento(processoId: string, tipo: TipoDocumento) {
  return useQuery({
    queryKey: chaves.geracoes(processoId, tipo),
    queryFn: () => geracoesDoDocumento(processoId, tipo),
    enabled: processoId !== "",
  })
}

/** As juntadas exportadas (ADR-049); com o processo, só as dele. */
export function useJuntadas(processoId?: string) {
  return useQuery({ queryKey: chaves.juntadas(processoId), queryFn: () => listarJuntadas(processoId) })
}

/**
 * Os despachos de resposta que podem abrir a juntada (ADR-120). Relidos a cada
 * abertura: a confirmação de uma versão ou a exclusão da manifestação mudam a oferta.
 */
export function useDespachosParaJuntada(processoId: string) {
  return useQuery({
    queryKey: chaves.despachosDaJuntada(processoId),
    queryFn: () => despachosParaJuntada(processoId),
    staleTime: 0,
  })
}

/**
 * Exporta a juntada e devolve o arquivo. Recarrega as juntadas e a trilha: a
 * exportação fica registrada e entra no histórico do processo (ADR-049).
 */
export function useExportarJuntada() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { processoId: string; formato: "PDF" | "DOCX"; ordem: TipoDocumento[]; despachos: string[] }) =>
      api.baixarJuntadaDoProcesso(input.processoId, input.formato, input.ordem, input.despachos),
    onSuccess: (_arquivo, input) => {
      void queryClient.invalidateQueries({ queryKey: ["juntadas"] })
      void queryClient.invalidateQueries({ queryKey: chaves.trilha(input.processoId) })
    },
  })
}

/**
 * Config da entidade em foco — sem id, a da sessão.
 *
 * <p>Quem resolve "a da sessão" é este hook, e não a fachada. Antes o `enabled`
 * exigia um id vindo da tela, e as telas que dependem da entidade da própria
 * pessoa — o cadastro de processo, o detalhe — chamavam sem id: a consulta
 * nunca saía, e o seletor de secretaria ficava permanentemente vazio sem
 * nenhum erro na tela.
 *
 * <p>O `enabled` continua existindo, agora pelo motivo certo: esperar a sessão
 * chegar. Um administrador geral não tem entidade, e para ele não há o que
 * consultar até que uma seja escolhida.
 */
export function useConfigTenant(entidadeId?: string) {
  const { data: sessao } = useSessao()
  const id = entidadeId ?? sessao?.entidade?.id
  return useQuery({
    queryKey: chaves.tenant(id),
    queryFn: () => api.getConfigTenant(id as string),
    enabled: id != null,
  })
}

export function useAtualizarConfigTenant(entidadeId: string | undefined) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (patch: Partial<Tenant>) => {
      if (!entidadeId) throw new Error("Entidade não identificada.")
      return api.atualizarConfigTenant(patch, entidadeId)
    },
    onSuccess: (tenant) => {
      queryClient.setQueryData(chaves.tenant(entidadeId), tenant)
      void queryClient.invalidateQueries({ queryKey: chaves.entidades })
      void queryClient.invalidateQueries({ queryKey: chaves.sessao })
    },
  })
}

/* ── Cadastros: entidades e usuários ─────────────────────────────────────── */

export function useEntidades() {
  return useQuery({ queryKey: chaves.entidades, queryFn: api.getEntidades })
}

export function useCriarEntidade() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: api.NovaEntidadeInput) => api.criarEntidade(input),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: chaves.entidades }),
  })
}

/** O limite de usuários do plano; muda o que a entidade e as telas de cadastro mostram. */
export function useAtualizarEntidade() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, ...mudancas }: { id: string; nome?: string; limiteUsuarios?: number }) =>
      api.atualizarEntidade(id, mudancas),
    onSuccess: (tenant) => {
      void queryClient.invalidateQueries({ queryKey: chaves.entidades })
      void queryClient.invalidateQueries({ queryKey: chaves.tenant(tenant.id) })
    },
  })
}

/** O teto mensal de IA da entidade (ADR-064 do back-end). */
export function useTetoDeIa(entidadeId: string) {
  return useQuery({
    queryKey: chaves.tetoDeIa(entidadeId),
    queryFn: () => lerTetoDeIa(entidadeId),
    enabled: entidadeId !== "",
  })
}

/** Quanto da IA a entidade aproveita no mês (ADR-071 do back-end). */
export function useAproveitamentoDaIa(entidadeId: string) {
  return useQuery({
    queryKey: chaves.aproveitamentoDaIa(entidadeId),
    queryFn: () => lerAproveitamentoDaIa(entidadeId),
    enabled: entidadeId !== "",
  })
}

/** Só o administrador da plataforma define; o servidor recusa os demais. */
export function useDefinirTetoDeIa() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ entidadeId, teto }: { entidadeId: string; teto: number }) =>
      definirTetoDeIa(entidadeId, teto),
    onSuccess: (_resposta, { entidadeId }) => {
      void queryClient.invalidateQueries({ queryKey: chaves.tetoDeIa(entidadeId) })
    },
  })
}

export function useRemoverEntidade() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => api.removerEntidade(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: chaves.entidades })
      void queryClient.invalidateQueries({ queryKey: ["usuarios"] })
    },
  })
}

/**
 * Espera a digitação parar antes de consultar.
 *
 * Sem isso, buscar "MAT-4471" dispararia oito requisições e a lista piscaria a
 * cada tecla — e a última resposta a chegar poderia não ser a do último termo.
 */
function useBuscaAdiada(busca: string, milissegundos = 300): string {
  const [adiada, setAdiada] = useState(busca)
  useEffect(() => {
    const temporizador = setTimeout(() => setAdiada(busca), milissegundos)
    return () => clearTimeout(temporizador)
  }, [busca, milissegundos])
  return adiada
}

/**
 * @param busca trecho de nome ou matrícula, como a pessoa digita
 */
export function useUsuarios(entidadeId?: string, busca = "") {
  const buscaAdiada = useBuscaAdiada(busca)
  return useQuery({
    queryKey: chaves.usuarios(entidadeId, buscaAdiada),
    queryFn: () => api.getUsuarios(entidadeId, buscaAdiada),
    // Sem isto a lista some e volta a cada termo novo, em vez de atualizar.
    placeholderData: keepPreviousData,
  })
}

function invalidarUsuarios(queryClient: ReturnType<typeof useQueryClient>) {
  void queryClient.invalidateQueries({ queryKey: ["usuarios"] })
  // As entidades trazem quantos usuários ocupam vaga: cadastrar, desativar ou
  // transferir muda a conta que habilita o botão de cadastro (ADR-060 do back-end).
  void queryClient.invalidateQueries({ queryKey: chaves.entidades })
  void queryClient.invalidateQueries({ queryKey: ["tenant"] })
}

export function useCriarUsuario() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: api.NovoUsuarioInput) => api.criarUsuario(input),
    onSuccess: () => invalidarUsuarios(queryClient),
  })
}

export function useAtualizarUsuario() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: api.AtualizarUsuarioInput) => api.atualizarUsuario(input),
    onSuccess: () => invalidarUsuarios(queryClient),
  })
}

export function useRemoverUsuario() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => api.removerUsuario(id),
    onSuccess: () => invalidarUsuarios(queryClient),
  })
}

export function useTransferirUsuario() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: api.transferirUsuario,
    onSuccess: () => invalidarUsuarios(queryClient),
  })
}

/** Cria a secretaria já com a ficha (ADR-044 do back-end). */
export function useCriarSecretaria(entidadeId: string | undefined) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (secretaria: api.SecretariaParaSalvar) => {
      if (!entidadeId) throw new Error("Entidade não identificada.")
      return api.criarSecretaria(entidadeId, secretaria)
    },
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: chaves.tenant(entidadeId) }),
  })
}

/**
 * Grava o nome e a ficha da secretaria.
 *
 * <p>Invalida o tenant, que é de onde a lista vem: a tela mostra o que mudou
 * porque o servidor confirmou, e não porque a tela adiantou.
 */
export function useAtualizarSecretaria(entidadeId: string | undefined) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { id: string } & api.SecretariaParaSalvar) => {
      if (!entidadeId) throw new Error("Entidade não identificada.")
      return api.atualizarSecretaria(entidadeId, input.id, { nome: input.nome, ficha: input.ficha })
    },
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: chaves.tenant(entidadeId) }),
  })
}

export function useRemoverSecretaria(entidadeId: string | undefined) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (secretariaId: string) => {
      if (!entidadeId) throw new Error("Entidade não identificada.")
      return api.removerSecretaria(entidadeId, secretariaId)
    },
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: chaves.tenant(entidadeId) }),
  })
}

/* ── Timbre do órgão ───────────────────────────────────────────────────────── */

/**
 * O timbre da entidade: brasão, cabeçalho e rodapé (ADR-026).
 *
 * <p>É o que sai impresso em todo documento do órgão, então a tela de
 * configuração e a prévia leem daqui — e não de um objeto montado no cliente.
 */
export function useTimbre(entidadeId: string | undefined) {
  return useQuery({
    queryKey: chaves.timbre(entidadeId),
    queryFn: () => obterTimbre(entidadeId as string),
    enabled: entidadeId != null,
  })
}

/** O brasão como URL utilizável em `<img>`; a rota é autenticada. */
export function useBrasao(entidadeId: string | undefined, temBrasao: boolean) {
  const query = useQuery({
    queryKey: chaves.brasao(entidadeId),
    queryFn: () => obterBrasao(entidadeId as string),
    enabled: entidadeId != null && temBrasao,
    staleTime: Infinity,
  })
  const blob = query.data ?? null
  const url = useMemo(() => (blob ? URL.createObjectURL(blob) : null), [blob])

  useEffect(() => {
    if (!url) return
    return () => URL.revokeObjectURL(url)
  }, [url])

  return url
}

export function useSalvarTextosDoTimbre(entidadeId: string | undefined) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { cabecalho: string; rodape: string }) =>
      salvarTextosDoTimbre(entidadeId as string, input.cabecalho, input.rodape),
    onSuccess: (timbre) => queryClient.setQueryData(chaves.timbre(entidadeId), timbre),
  })
}

export function useEnviarBrasao(entidadeId: string | undefined) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (arquivo: File) => enviarBrasao(entidadeId as string, arquivo),
    onSuccess: (timbre) => {
      queryClient.setQueryData(chaves.timbre(entidadeId), timbre)
      void queryClient.invalidateQueries({ queryKey: chaves.brasao(entidadeId) })
    },
  })
}

export function useRemoverBrasao(entidadeId: string | undefined) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => removerBrasao(entidadeId as string),
    onSuccess: (timbre) => {
      queryClient.setQueryData(chaves.timbre(entidadeId), timbre)
      void queryClient.invalidateQueries({ queryKey: chaves.brasao(entidadeId) })
    },
  })
}

/**
 * Registra um DFD no processo — quem formalizou, como o processo se refere a
 * ele e, quando houver, o arquivo assinado.
 *
 * <p>Recarrega a consolidação: é dela que saem o painel de quantidades do ETP e
 * a Cotação, e mantê-la velha faria a tela mostrar um total que já mudou.
 */
export function useRegistrarDfd(processoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: {
      secretariaId: string
      identificacao: string
      arquivo?: File | null
      dataPrevista?: string
      problema?: string
    }) => registrarDfd(processoId, input.secretariaId, input.identificacao, input.arquivo, input.dataPrevista, input.problema),
    onSuccess: () => recarregarDemanda(queryClient, processoId),
  })
}

/**
 * O que muda quando o cadastro de DFDs muda.
 *
 * <p>A consolidação sai dos itens dos DFDs, e é dela que saem o painel de
 * quantidades do ETP e a Cotação: mantê-la velha faria a tela mostrar um total
 * que já mudou. Os preços, os pedidos e as buscas apontam para o item, que pode
 * ter saído ou trocado de id com a gravação: tudo que os lista é relido (§199).
 */
function recarregarDemanda(queryClient: QueryClient, processoId: string) {
  void queryClient.invalidateQueries({ queryKey: ["consolidacao-demanda", processoId] })
  // A conta da solução escolhida é conferida contra os DFDs (§181).
  void queryClient.invalidateQueries({ queryKey: chaves.alternativasMercado(processoId) })
  recarregarColetas(queryClient, processoId)
  void queryClient.invalidateQueries({ queryKey: chaves.pedidosDeCotacao(processoId) })
  void queryClient.invalidateQueries({ queryKey: chaves.buscasRealizadas(processoId) })
  void queryClient.invalidateQueries({ queryKey: chaves.dfds(processoId) })
  void queryClient.invalidateQueries({ queryKey: ["versoes-dfd", processoId] })
  void queryClient.invalidateQueries({ queryKey: chaves.processo(processoId) })
}

/**
 * Troca os itens de um DFD já registrado.
 *
 * <p>O item pertence ao DFD, e corrigir uma quantidade não pode custar um DFD
 * novo na listagem — foi assim que o cadastro virou uma pilha de linhas iguais.
 */
export function useAtualizarItensDoDfd(processoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { dfdId: string; itens: ItemDoDfd[]; dataPrevista: string | null; problema?: string }) =>
      atualizarItensDoDfd(processoId, input.dfdId, input.itens, input.dataPrevista, input.problema),
    onSuccess: () => recarregarDemanda(queryClient, processoId),
  })
}

/** Guarda o arquivo de um DFD já registrado — ele chega no tempo dele (ADR-036). */
export function useAnexarArquivoAoDfd(processoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { dfdId: string; arquivo: File }) =>
      anexarArquivoAoDfd(processoId, input.dfdId, input.arquivo),
    onSuccess: () => recarregarDemanda(queryClient, processoId),
  })
}

/** Tira um DFD do processo, com os itens e o arquivo dele. */
export function useRemoverDfd(processoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (dfdId: string) => removerDfd(processoId, dfdId),
    onSuccess: () => recarregarDemanda(queryClient, processoId),
  })
}

/**
 * Os DFDs anexados ao processo.
 *
 * <p>Anexar de novo versiona em vez de substituir (ADR-028), então a tela mostra
 * uma lista — com a data de cada anexo, que é o que responde "qual DFD embasou
 * o ETP daquela data".
 */
/** As revisões dos documentos feitos fora do processo, a versão 0 (ADR-105 do back-end). */
export function useVersoesExternas(processoId: string) {
  return useQuery({
    queryKey: chaves.versoesExternas(processoId),
    queryFn: () => listarVersoesExternas(processoId),
    enabled: processoId !== "",
  })
}

/**
 * O espaço dos documentos de fora do órgão (ADR-106 do back-end). Todo anexo
 * muda o ocupado, e a recusa pode vir de um envio de outra pessoa: depois de
 * cada tentativa, o espaço é lido de novo.
 */
export function useEspacoExterno(entidadeId: string) {
  return useQuery({
    queryKey: chaves.espacoExterno(entidadeId),
    queryFn: () => lerEspacoExterno(entidadeId),
    enabled: entidadeId !== "",
  })
}

/** Só o administrador da plataforma define; o servidor recusa os demais. */
export function useDefinirEspacoExterno() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ entidadeId, megabytes }: { entidadeId: string; megabytes: number }) =>
      definirEspacoExterno(entidadeId, megabytes),
    onSuccess: (_resposta, { entidadeId }) => {
      void queryClient.invalidateQueries({ queryKey: chaves.espacoExterno(entidadeId) })
    },
  })
}

/**
 * Os documentos da incorporação, enviados depois que o processo existe: os
 * DFDs e as versões de cada tipo. Retoma de onde parou com `jaEnviados`.
 */
export function useEnviarDocumentosDoIncorporado() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: {
      processoId: string
      documentos: DocumentosDoEnvio
      jaEnviados?: Partial<Record<ChaveDoEnvio, number>>
    }) => enviarDocumentosDoIncorporado(input.processoId, input.documentos, input.jaEnviados),
    onSettled: (_resultado, _erro, { processoId }) => {
      void queryClient.invalidateQueries({ queryKey: ["espaco-externo"] })
      void queryClient.invalidateQueries({ queryKey: chaves.versoesExternas(processoId) })
      void queryClient.invalidateQueries({ queryKey: chaves.dfds(processoId) })
      void queryClient.invalidateQueries({ queryKey: chaves.outrasPecas(processoId) })
    },
  })
}

/** As outras peças dos autos do processo (ADR-141 do back-end), as retiradas junto. */
export function useOutrasPecas(processoId: string) {
  return useQuery({
    queryKey: chaves.outrasPecas(processoId),
    queryFn: () => listarOutrasPecas(processoId),
    enabled: processoId !== "",
  })
}

/** Anexa a outra peça; a lista, a trilha e o espaço do órgão mudam juntos. */
export function useAnexarOutraPeca(processoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { arquivo: File; dados: DadosDaOutraPeca }) =>
      anexarOutraPeca(processoId, input.arquivo, input.dados),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: chaves.outrasPecas(processoId) })
      void queryClient.invalidateQueries({ queryKey: chaves.trilha(processoId) })
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["espaco-externo"] })
    },
  })
}

/**
 * Corrige os dados da peça. Com a versão velha o servidor recusa: a lista é
 * lida de novo também na recusa, para a pessoa ver o que a outra mudou.
 */
export function useCorrigirOutraPeca(processoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { pecaId: string; versao: number; dados: DadosDaOutraPeca }) =>
      corrigirOutraPeca(processoId, input.pecaId, input.versao, input.dados),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: chaves.trilha(processoId) })
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: chaves.outrasPecas(processoId) })
    },
  })
}

/** Retira a peça com motivo: o arquivo sai, e o espaço do órgão volta. */
export function useRetirarOutraPeca(processoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { pecaId: string; versao: number; motivo: string }) =>
      retirarOutraPeca(processoId, input.pecaId, input.versao, input.motivo),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: chaves.trilha(processoId) })
      void queryClient.invalidateQueries({ queryKey: ["espaco-externo"] })
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: chaves.outrasPecas(processoId) })
    },
  })
}

/**
 * Corrige o número da peça de uma revisão (ADR-109 do back-end): a lista, a
 * trilha e a situação da versão 0, que a errata e a etapa final leem, mudam juntas.
 */
export function useDefinirNumeroDaPeca(processoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { tipo: TipoDocumento; revisao: number; peca: string }) =>
      definirNumeroDaPeca(processoId, input.tipo, input.revisao, input.peca),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: chaves.versoesExternas(processoId) })
      void queryClient.invalidateQueries({ queryKey: chaves.trilha(processoId) })
      void queryClient.invalidateQueries({ queryKey: ["versao-zero", processoId] })
      void queryClient.invalidateQueries({ queryKey: ["comparacao-versoes", processoId] })
    },
  })
}

/**
 * Anexa o documento feito fora; a lista, a trilha e o espaço do órgão mudam juntos. A Cotação feita fora conta como
 * concluída, e o valor da pesquisa deixa de ser preliminar (§199).
 */
export function useAnexarVersaoExterna(processoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { tipo: TipoDocumento } & AnexoExternoInput) =>
      anexarVersaoExterna(processoId, input.tipo, input),
    onSuccess: (_versao, { tipo }) => {
      if (tipo === "Cotação") recarregarPrecoDeReferencia(queryClient, processoId)
      void queryClient.invalidateQueries({ queryKey: chaves.versoesExternas(processoId) })
      void queryClient.invalidateQueries({ queryKey: chaves.trilha(processoId) })
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["espaco-externo"] })
    },
  })
}

/**
 * A proposta de divisão da revisão do documento feito fora (ADR-107 do
 * back-end). Sem cache e sem nova tentativa: depende do rascunho do momento,
 * e a recusa (arquivo sem texto, revisão substituída) não muda tentando de novo.
 *
 * @param habilitada falso enquanto a minuta do documento em branco não foi escolhida
 */
export function usePropostaDeDivisao(
  processoId: string,
  tipo: TipoDocumento,
  revisao: number,
  codigoDoModelo: string | undefined,
  habilitada: boolean,
) {
  return useQuery({
    queryKey: ["proposta-de-divisao", processoId, tipo, revisao, codigoDoModelo ?? null],
    queryFn: () => proporDivisao(processoId, tipo, revisao, codigoDoModelo),
    enabled: processoId !== "" && habilitada,
    staleTime: 0,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  })
}

/**
 * Confirma a divisão conferida (ADR-129 do back-end). O rascunho, a lista das
 * revisões (quem conferiu), a trilha e o progresso do processo mudam juntos.
 */
/** O que iria à IA na sugestão da divisão (ADR-110 do back-end). É POST, mas não chama a IA nem grava. */
export function usePreviaDaIaNaDivisao(processoId: string, tipo: TipoDocumento, revisao: number) {
  return useMutation({
    mutationFn: (codigoDoModelo: string | undefined) => previaDaIaNaDivisao(processoId, tipo, revisao, codigoDoModelo),
  })
}

/**
 * A sugestão da IA para o texto sem lugar (ADR-110 do back-end). Não invalida
 * nada: a sugestão só preenche a conferência, e nada é gravado até confirmar.
 */
export function useSugerirDivisaoComIa(processoId: string, tipo: TipoDocumento, revisao: number) {
  return useMutation({
    mutationFn: (envio: { codigoDoModelo?: string; tirados: number[]; ciencia: boolean }) =>
      acompanharIa(() => sugerirDivisaoComIa(processoId, tipo, revisao, envio)),
  })
}

export function useConfirmarDivisao(processoId: string, tipo: TipoDocumento, revisao: number) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (confirmacao: ConfirmacaoDaDivisao) => confirmarDivisao(processoId, tipo, revisao, confirmacao),
    onSuccess: (documento) => {
      queryClient.setQueryData(chaves.secoes(processoId, tipo), documento)
      void queryClient.invalidateQueries({ queryKey: chaves.versoesExternas(processoId) })
      void queryClient.invalidateQueries({ queryKey: chaves.trilha(processoId) })
      void queryClient.invalidateQueries({ queryKey: chaves.processo(processoId) })
      void queryClient.invalidateQueries({ queryKey: ["processos"] })
      void queryClient.invalidateQueries({ queryKey: ["versao-zero", processoId] })
    },
  })
}

export function useDfdsDoProcesso(processoId: string) {
  return useQuery({
    queryKey: chaves.dfds(processoId),
    queryFn: () => listarDfds(processoId),
  })
}

/** Historico sob demanda: evita baixar metadados de todos os DFDs ao abrir a tela. */
export function useVersoesDoArquivoDfd(processoId: string, dfdId: string, habilitado: boolean) {
  return useQuery({
    queryKey: chaves.versoesDfd(processoId, dfdId),
    queryFn: () => listarVersoesDoArquivoDfd(processoId, dfdId),
    enabled: habilitado,
  })
}

/**
 * As dotações orçamentárias do processo.
 *
 * <p>Uma vez declaradas, servem três seções em três documentos: a Adequação
 * Orçamentária do TR, a Dotação do Edital e a cláusula do contrato. Por isso a
 * consulta é do processo, e não do documento.
 */
export function useDotacoesDoProcesso(processoId: string) {
  return useQuery({
    queryKey: chaves.dotacoes(processoId),
    queryFn: () => listarDotacoes(processoId),
  })
}

/** A dotação que muda avisa os documentos que citam a de antes (§177). */
function recarregarDotacoes(queryClient: QueryClient, processoId: string) {
  void queryClient.invalidateQueries({ queryKey: chaves.dotacoes(processoId) })
  void queryClient.invalidateQueries({ queryKey: chaves.avisosDosDocumentos(processoId) })
}

export function useDeclararDotacao(processoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (dados: DadosDaDotacao) => declararDotacao(processoId, dados),
    onSuccess: () => recarregarDotacoes(queryClient, processoId),
  })
}

/** Corrige uma dotação já declarada — o mesmo registro, com o crédito certo. */
export function useAtualizarDotacao(processoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { dotacaoId: string; dados: DadosDaDotacao }) =>
      atualizarDotacao(processoId, input.dotacaoId, input.dados),
    onSuccess: () => recarregarDotacoes(queryClient, processoId),
  })
}

/** Retira uma dotação do processo. */
export function useRemoverDotacao(processoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (dotacaoId: string) => removerDotacao(processoId, dotacaoId),
    onSuccess: () => recarregarDotacoes(queryClient, processoId),
  })
}

/**
 * A conferência do valor contra o limite da dispensa (Art. 75, I e II).
 *
 * <p>Depende do valor do processo e do inciso declarado, e ambos mudam na tela —
 * por isso a chave é do processo e a consulta acompanha as invalidações dele.
 */
export function useConferenciaDaDispensa(processoId: string) {
  return useQuery({
    queryKey: chaves.dispensa(processoId),
    queryFn: () => conferenciaDaDispensa(processoId),
    enabled: processoId !== "",
  })
}

/**
 * Os preços coletados na pesquisa do processo.
 *
 * <p>São a série do Art. 3º da IN SEGES 65/2021: dela saem as seções da Cotação
 * e, adiante, o preço de referência que embasa a estimativa do ETP e do TR. Por
 * isso a consulta é do processo — a pesquisa é uma só, e vários documentos a
 * leem.
 */
export function useColetasDoProcesso(processoId: string) {
  return useQuery({
    queryKey: chaves.coletas(processoId),
    queryFn: () => listarColetas(processoId),
  })
}

/**
 * O que muda quando um preço coletado muda: a lista, o preço de referência e a trilha.
 *
 * <p>O servidor grava um evento a cada alteração de preço (registrar, corrigir, anexar o
 * comprovante, retirar, desconsiderar com o motivo e reconsiderar). Sem recarregar a trilha, quem
 * ia da Cotação à capa do processo em menos de 30 segundos via a trilha de antes.
 */
function recarregarColetas(queryClient: QueryClient, processoId: string) {
  void queryClient.invalidateQueries({ queryKey: chaves.coletas(processoId) })
  recarregarPrecoDeReferencia(queryClient, processoId)
  void queryClient.invalidateQueries({ queryKey: chaves.trilha(processoId) })
  // A sugestão de fornecedores diz quem já recebeu pedido e quem já deu preço (§199).
  void queryClient.invalidateQueries({ queryKey: chaves.todosOsFornecedoresSugeridos(processoId) })
}

/** As buscas de preço já feitas no processo, da mais recente à mais antiga (§199). */
export function useBuscasRealizadas(processoId: string) {
  return useQuery({
    queryKey: chaves.buscasRealizadas(processoId),
    queryFn: () => listarBuscasRealizadas(processoId),
    enabled: processoId !== "",
  })
}

/**
 * O preço de referência muda com as coletas, a demanda e a forma de cálculo do processo. A conferência da
 * pesquisa (§172) lê o mesmo cálculo e muda junto.
 */
function recarregarPrecoDeReferencia(queryClient: QueryClient, processoId: string) {
  void queryClient.invalidateQueries({ queryKey: chaves.precoDeReferencia(processoId) })
  void queryClient.invalidateQueries({ queryKey: chaves.conferenciaDaPesquisa(processoId) })
  // Os avisos da alternativa comparam com o que se cota e com a mediana da pesquisa (§182).
  void queryClient.invalidateQueries({ queryKey: chaves.origensDasAlternativas(processoId) })
  // A coleta que o PNCP diz que não vale mais sai também da faixa da alternativa (§199).
  void queryClient.invalidateQueries({ queryKey: chaves.precosDasAlternativas(processoId) })
  recarregarValorDaContratacao(queryClient, processoId)
}

/** O valor da contratação sai do preço de referência, e a mudança dele avisa os documentos que citam o antigo (§175). */
function recarregarValorDaContratacao(queryClient: QueryClient, processoId: string) {
  void queryClient.invalidateQueries({ queryKey: chaves.valorDaContratacao(processoId) })
  // O limite da dispensa e o painel de caminhos conferem com o mesmo valor (§177).
  void queryClient.invalidateQueries({ queryKey: chaves.dispensa(processoId) })
  void queryClient.invalidateQueries({ queryKey: chaves.quadroDoCaminho(processoId) })
  // O PCA mostra o previsto ao lado do valor da contratação (§199).
  void queryClient.invalidateQueries({ queryKey: ["previsao-pca", processoId] })
  void queryClient.invalidateQueries({ queryKey: chaves.exemplosDeMercado(processoId) })
  void queryClient.invalidateQueries({ queryKey: chaves.avisosDosDocumentos(processoId) })
  // A Cotação leva o anexo dos comprovantes (§173) e diz qual seção foi escrita com os preços de antes (§199).
  void queryClient.invalidateQueries({ queryKey: chaves.secoes(processoId, "Cotação") })
  // A lista de processos mostra o mesmo valor (§199).
  void queryClient.invalidateQueries({ queryKey: ["processos"] })
}

/** O valor que todos os documentos do processo usam (§175). Relido a cada tela, como o preço de referência. */
export function useValorDaContratacao(processoId: string) {
  return useQuery({
    queryKey: chaves.valorDaContratacao(processoId),
    queryFn: () => consultarValorDaContratacao(processoId),
    enabled: processoId !== "",
    staleTime: 0,
    refetchOnMount: "always",
  })
}

/** Se o orçamento do processo é sigiloso, e por quê (Art. 24, Lei 14.133/21; §175). */
export function useOrcamentoSigiloso(processoId: string) {
  return useQuery({
    queryKey: chaves.orcamentoSigiloso(processoId),
    queryFn: () => consultarOrcamentoSigiloso(processoId),
    enabled: processoId !== "",
  })
}

/** Declara o sigilo do orçamento, ou o retira com `null`. */
export function useDecidirOrcamentoSigiloso(processoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (justificativa: string | null) => decidirOrcamentoSigiloso(processoId, justificativa),
    onSuccess: async (sigilo) => {
      // A leitura que saiu antes da gravação não pode voltar por cima dela.
      await queryClient.cancelQueries({ queryKey: chaves.orcamentoSigiloso(processoId) })
      queryClient.setQueryData(chaves.orcamentoSigiloso(processoId), sigilo)
      void queryClient.invalidateQueries({ queryKey: chaves.trilha(processoId) })
      // O TR, o edital e o aviso ganham ou perdem o bloco do Art. 24, e a versão gerada passa a dizer que mudou.
      void queryClient.invalidateQueries({ queryKey: ["secoes", processoId] })
      // Com o sigilo, a faixa de preço das alternativas vem sem valor (§199).
      void queryClient.invalidateQueries({ queryKey: chaves.precosDasAlternativas(processoId) })
    },
  })
}

/** As escolhas do edital, do aviso e da ata; tudo opcional. */
export function useEscolhasDoEdital(processoId: string) {
  return useQuery({
    queryKey: chaves.escolhasDoEdital(processoId),
    queryFn: () => consultarEscolhasDoEdital(processoId),
    enabled: processoId !== "",
  })
}

export function useGravarEscolhasDoEdital(processoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (escolhas: EscolhasDoEdital) => gravarEscolhasDoEdital(processoId, escolhas),
    onSuccess: async (escolhas) => {
      // A leitura que saiu antes da gravação não pode voltar por cima dela.
      await queryClient.cancelQueries({ queryKey: chaves.escolhasDoEdital(processoId) })
      queryClient.setQueryData(chaves.escolhasDoEdital(processoId), escolhas)
      void queryClient.invalidateQueries({ queryKey: chaves.trilha(processoId) })
    },
  })
}

/** As contratações semelhantes que a pesquisa achou, para o estudo de mercado do ETP (§175). */
export function useExemplosDeMercado(processoId: string) {
  return useQuery({
    queryKey: chaves.exemplosDeMercado(processoId),
    queryFn: () => consultarExemplosDeMercado(processoId),
    enabled: processoId !== "",
    staleTime: 0,
    refetchOnMount: "always",
  })
}

/**
 * O que a pesquisa de preços do processo ainda pede, pela norma que vale nele (§172). É relida a cada tela
 * que a abre, como o preço de referência: depende das coletas, da demanda, da forma de cálculo e da norma.
 */
export function useConferenciaDaPesquisa(processoId: string, ligada = true) {
  return useQuery({
    queryKey: chaves.conferenciaDaPesquisa(processoId),
    queryFn: () => consultarConferenciaDaPesquisa(processoId),
    enabled: ligada && processoId !== "",
    staleTime: 0,
    refetchOnMount: "always",
  })
}

/**
 * Põe na tela a conferência que a gravação devolveu. A leitura em voo saiu antes da gravação (a tela relê
 * quando a janela ganha foco): é cancelada, para a resposta dela não cobrir a que acabou de ser gravada.
 */
async function conferenciaGravada(queryClient: QueryClient, processoId: string, conferencia: ConferenciaDaPesquisa) {
  await queryClient.cancelQueries({ queryKey: chaves.conferenciaDaPesquisa(processoId) })
  queryClient.setQueryData(chaves.conferenciaDaPesquisa(processoId), conferencia)
  void queryClient.invalidateQueries({ queryKey: chaves.trilha(processoId) })
}

/** Grava a justificativa de uma regra da pesquisa; com o texto vazio, retira. A trilha ganha a linha. */
export function useJustificarRegraDaPesquisa(processoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (entrada: { regra: string; itemId: string | null; texto: string }) =>
      justificarRegraDaPesquisa(processoId, entrada),
    onSuccess: (conferencia) => conferenciaGravada(queryClient, processoId, conferencia),
  })
}

/** Grava o teto da CMED de um item (§176): a conferência volta já comparada com ele. */
export function useGravarTetoDaCmed(processoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (entrada: { itemId: string; dados: DadosDoTeto }) =>
      gravarTetoDaCmed(processoId, entrada.itemId, entrada.dados),
    onSuccess: (conferencia) => conferenciaGravada(queryClient, processoId, conferencia),
  })
}

/** Retira o teto da CMED de um item. */
export function useRetirarTetoDaCmed(processoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (itemId: string) => retirarTetoDaCmed(processoId, itemId),
    onSuccess: (conferencia) => conferenciaGravada(queryClient, processoId, conferencia),
  })
}

/** Grava se o processo usa recurso da União por transferência voluntária: com sim, vale a IN 65. */
export function useResponderRecursoDaUniao(processoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (resposta: boolean | null) => responderRecursoDaUniao(processoId, resposta),
    onSuccess: (conferencia) => conferenciaGravada(queryClient, processoId, conferencia),
  })
}

/** A norma da pesquisa de preços da entidade (§172). */
export function useNormaDaPesquisa() {
  return useQuery({
    queryKey: chaves.normaDaPesquisa,
    queryFn: lerNormaDaPesquisa,
    staleTime: 5 * 60 * 1000,
  })
}

/** Troca a norma da pesquisa de preços da entidade. As conferências em tela são relidas: dependem dela. */
export function useTrocarNormaDaPesquisa() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (escolha: EscolhaDaNorma) => trocarNormaDaPesquisa(escolha),
    onSuccess: async (norma) => {
      // A leitura em voo saiu antes da troca: é cancelada, para não cobrir a norma recém-gravada.
      await queryClient.cancelQueries({ queryKey: chaves.normaDaPesquisa })
      queryClient.setQueryData(chaves.normaDaPesquisa, norma)
      void queryClient.invalidateQueries({ queryKey: chaves.todasAsConferenciasDaPesquisa })
    },
  })
}

/**
 * O preço de referência do processo, calculado pelo servidor da API (§166).
 *
 * <p>É o único cálculo do total: a Cotação, o painel de valor do ETP, do TR e do aviso e a capa
 * do processo leem daqui. A consulta é refeita a cada tela que a abre, porque o valor depende
 * das coletas, da demanda e da forma de cálculo, que mudam em outras telas.
 */
export function usePrecoDeReferencia(processoId: string, ligada = true) {
  return useQuery({
    queryKey: chaves.precoDeReferencia(processoId),
    queryFn: () => consultarPrecoDeReferencia(processoId),
    enabled: ligada && processoId !== "",
    staleTime: 0,
    refetchOnMount: "always",
  })
}

/**
 * Troca o índice que atualiza os preços importados do processo (§173). O preço de referência novo vale na
 * hora; as coletas, a conferência e a trilha são relidas, porque mudam com ele.
 */
export function useDeclararIndiceDeAtualizacao(processoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (indice: IndiceDeAtualizacao | null) => declararIndiceDeAtualizacao(processoId, indice),
    onSuccess: async (referencia) => {
      // A leitura que saiu antes da gravação não pode voltar por cima do cálculo novo.
      await queryClient.cancelQueries({ queryKey: chaves.precoDeReferencia(processoId) })
      queryClient.setQueryData(chaves.precoDeReferencia(processoId), referencia)
      void queryClient.invalidateQueries({ queryKey: chaves.coletas(processoId) })
      void queryClient.invalidateQueries({ queryKey: chaves.conferenciaDaPesquisa(processoId) })
      recarregarValorDaContratacao(queryClient, processoId)
      void queryClient.invalidateQueries({ queryKey: chaves.trilha(processoId) })
    },
  })
}

/** Tira um preço do cálculo, com o motivo: ele segue na pesquisa. */
export function useDesconsiderarColeta(processoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { coletaId: string; motivo: string }) =>
      desconsiderarColeta(processoId, input.coletaId, input.motivo),
    onSuccess: () => recarregarColetas(queryClient, processoId),
  })
}

/** Devolve ao cálculo um preço desconsiderado. */
export function useReconsiderarColeta(processoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (coletaId: string) => reconsiderarColeta(processoId, coletaId),
    onSuccess: () => recarregarColetas(queryClient, processoId),
  })
}

export function useRegistrarColeta(processoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (dados: DadosDaColeta) => registrarColeta(processoId, dados),
    onSuccess: () => recarregarColetas(queryClient, processoId),
  })
}

/** Corrige uma coleta já registrada — a mesma coleta, com o dado certo. */
export function useAtualizarColeta(processoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { coletaId: string; dados: DadosDaColeta }) =>
      atualizarColeta(processoId, input.coletaId, input.dados),
    onSuccess: () => recarregarColetas(queryClient, processoId),
  })
}

/** Guarda o documento de suporte de uma coleta — ele chega no tempo dele. */
export function useAnexarDocumentoDaColeta(processoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { coletaId: string; arquivo: File }) =>
      anexarDocumentoDaColeta(processoId, input.coletaId, input.arquivo),
    onSuccess: () => recarregarColetas(queryClient, processoId),
  })
}

/** Retira uma coleta da pesquisa. O pedido de cotação de onde ela veio perde a ligação (§174). */
export function useRemoverColeta(processoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { coletaId: string; motivo?: string }) =>
      removerColeta(processoId, input.coletaId, input.motivo),
    onSuccess: () => {
      recarregarColetas(queryClient, processoId)
      void queryClient.invalidateQueries({ queryKey: chaves.pedidosDeCotacao(processoId) })
    },
  })
}

/** Os pedidos de cotação da pesquisa direta com fornecedores (§174). */
export function usePedidosDeCotacao(processoId: string) {
  return useQuery({
    queryKey: chaves.pedidosDeCotacao(processoId),
    queryFn: () => listarPedidosDeCotacao(processoId),
    enabled: processoId !== "",
  })
}

/**
 * As condições da compra que os documentos já dizem, para o primeiro pedido (§180). Relidas a cada abertura: o
 * formulário nasce com elas, e o TR pode ter mudado desde a última vez.
 */
export function useCondicoesDaCompra(processoId: string, ligada: boolean) {
  return useQuery({
    queryKey: chaves.condicoesDaCompra(processoId),
    queryFn: () => lerCondicoesDaCompra(processoId),
    enabled: processoId !== "" && ligada,
    gcTime: 0,
    // É ajuda ao preenchimento: na falha, o formulário abre em branco na hora, sem esperar outra tentativa.
    retry: false,
  })
}

/**
 * As gravações do pedido de cotação. Todas mudam a lista, a conferência, a trilha e o anexo da Cotação; a
 * proposta registrada muda também os preços coletados e o de referência.
 */
export function useGravarPedidoDeCotacao(processoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (gravacao: GravacaoDoPedido) => gravarPedidoDeCotacao(processoId, gravacao),
    onSuccess: async (_, gravacao) => {
      recarregarColetas(queryClient, processoId)
      const lista = queryClient.invalidateQueries({ queryKey: chaves.pedidosDeCotacao(processoId) })
      // Espera a lista nova: a tela fecha o formulário já com o pedido no lugar. Na exclusão não espera: a
      // linha sairia da tela antes de ela dizer que excluiu.
      if (gravacao.acao !== "excluir") await lista
    },
  })
}

/** Quem venceu compras parecidas com o item no PNCP. Só sai quando o servidor pede. */
export function useFornecedoresSugeridos(processoId: string, itemId: string, ligada: boolean) {
  return useQuery({
    queryKey: chaves.fornecedoresSugeridos(processoId, itemId),
    queryFn: () => sugerirFornecedores(processoId, itemId),
    enabled: ligada && processoId !== "" && itemId !== "",
    staleTime: 5 * 60 * 1000,
    refetchInterval: ({ state }) =>
      state.status === "error" ? false : intervaloDaSugestao(state.data?.pendente, state.dataUpdateCount),
  })
}

/**
 * A busca de preços do item em base pública (§170).
 *
 * <p>Só sai quando o servidor pede: `filtros` nulo é a tela ainda sem busca. `vez` muda a cada clique em
 * Buscar, para o mesmo filtro voltar ao servidor da API, que responde da cópia quando a tem. A fonte fora do
 * ar vem na resposta, e não em erro: por isso não há nova tentativa automática.
 *
 * <p>Enquanto o PNCP consultado na hora responde (§210), a mesma busca é relida sozinha. A releitura que falha
 * é tentada de novo e, se não der, fica o que já veio.
 */
export function useBuscaDePrecos(
  processoId: string,
  itemId: string,
  filtros: FiltrosDaBusca | FiltrosDaBuscaPorTexto | null,
  vez: number,
) {
  const queryClient = useQueryClient()
  const queryKey = chaves.buscaDePrecos(processoId, itemId, filtros, vez)
  return useQuery({
    queryKey,
    // Os filtros com código são da busca no Compras.gov.br; sem ele, da busca por texto no índice do PNCP (§171).
    queryFn: () =>
      (filtros !== null && "codigo" in filtros
        ? buscarPrecosPublicos(processoId, itemId, filtros)
        : buscarPrecosPorTexto(processoId, itemId, filtros as FiltrosDaBuscaPorTexto)
      ).finally(() => {
        // A própria busca grava o critério no servidor da API (§199). A de ligar contratação, não.
        if (filtros !== null && "alternativaId" in filtros) return
        void queryClient.invalidateQueries({ queryKey: chaves.buscasRealizadas(processoId) })
      }),
    enabled: filtros !== null && itemId !== "",
    retry: (falhas) => falhas < 3 && queryClient.getQueryData(queryKey) !== undefined,
    staleTime: Infinity,
    refetchInterval: ({ state }) =>
      state.status === "error"
        ? false
        : intervaloDaSugestao(state.data?.texto?.aoVivo === "PENDING", state.dataUpdateCount),
  })
}

/**
 * O município de onde a entidade mede a proximidade das compras na busca por texto (§171). Nulo enquanto
 * ninguém informou.
 */
export function useMunicipioDeReferencia(ligada: boolean) {
  return useQuery({
    queryKey: chaves.municipioDeReferencia,
    queryFn: lerMunicipioDeReferencia,
    enabled: ligada,
    staleTime: 5 * 60 * 1000,
  })
}

/** Os municípios do IBGE que casam com o texto. Só sai com duas letras ou mais. */
export function useMunicipios(texto: string) {
  return useQuery({
    queryKey: chaves.municipios(texto),
    queryFn: () => procurarMunicipios(texto),
    enabled: municipioProcuravel(texto),
    retry: false,
    staleTime: Infinity,
  })
}

/**
 * Informa ou troca o município de referência da entidade. As buscas em tela são relidas: a ordem delas
 * depende dele. Os CNPJs também: as sugestões são os órgãos do município (§182).
 */
export function useTrocarMunicipioDeReferencia() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (codigo: number) => trocarMunicipioDeReferencia(codigo),
    onSuccess: (municipio) => {
      queryClient.setQueryData(chaves.municipioDeReferencia, municipio)
      void queryClient.invalidateQueries({ queryKey: chaves.cnpjsDoOrgao })
      void queryClient.invalidateQueries({ queryKey: chaves.todasAsBuscasDePrecos })
    },
  })
}

/** Os CNPJs com que a entidade compra, para a busca nas compras do próprio órgão (§182). */
export function useCnpjsDoOrgao(ligada: boolean) {
  return useQuery({
    queryKey: chaves.cnpjsDoOrgao,
    queryFn: lerCnpjsDoOrgao,
    enabled: ligada,
    staleTime: 5 * 60 * 1000,
  })
}

/**
 * Troca os CNPJs do órgão. As buscas em tela são relidas: a ordem e o recorte delas dependem deles. As contratações
 * semelhantes também, em todo processo da entidade: o texto delas diz quais são do próprio órgão.
 */
export function useSalvarCnpjsDoOrgao() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (cnpjs: string[]) => salvarCnpjsDoOrgao(cnpjs),
    onSuccess: (cnpjs) => {
      queryClient.setQueryData(chaves.cnpjsDoOrgao, cnpjs)
      void queryClient.invalidateQueries({ queryKey: chaves.todosOsExemplosDeMercado })
      void queryClient.invalidateQueries({ queryKey: chaves.todasAsBuscasDePrecos })
    },
  })
}

/** De onde saiu cada alternativa que nasceu de uma compra do PNCP, com os avisos de hoje (§182). */
export function useOrigensDasAlternativas(processoId: string, ligada: boolean) {
  return useQuery({
    queryKey: chaves.origensDasAlternativas(processoId),
    queryFn: () => listarOrigensDasAlternativas(processoId),
    enabled: ligada && processoId !== "",
  })
}

/** Põe a compra de um preço da busca nas alternativas do ETP, ou define a Ata da que já está lá (§182). */
export function useUsarComoAlternativa(processoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { itemId: string; registro: string; ata: string | null }) =>
      usarComoAlternativa(processoId, input.itemId, input.registro, input.ata),
    onSuccess: () => {
      recarregarAlternativas(queryClient, processoId)
      void queryClient.invalidateQueries({ queryKey: chaves.trilha(processoId) })
    },
  })
}

/** As contratações ligadas a cada alternativa do estudo de mercado, com a faixa de preço (§199). */
export function usePrecosDasAlternativas(processoId: string, ligada: boolean) {
  return useQuery({
    queryKey: chaves.precosDasAlternativas(processoId),
    queryFn: () => listarPrecosDasAlternativas(processoId),
    enabled: ligada && processoId !== "",
  })
}

/** As alternativas são origem do estudo de mercado do ETP: o que mudou nelas é oferecido na seção. */
function recarregarContratacoesLigadas(queryClient: QueryClient, processoId: string) {
  void queryClient.invalidateQueries({ queryKey: chaves.precosDasAlternativas(processoId) })
  void queryClient.invalidateQueries({ queryKey: chaves.origensDoProcesso(processoId) })
  void queryClient.invalidateQueries({ queryKey: chaves.trilha(processoId) })
}

/** Liga a uma alternativa a contratação de um preço da busca (§199). */
export function useLigarContratacao(processoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { alternativaId: string; itemId: string; registro: string }) =>
      ligarContratacao(processoId, input.alternativaId, input.itemId, input.registro),
    onSuccess: () => recarregarContratacoesLigadas(queryClient, processoId),
  })
}

/** Desliga da alternativa uma contratação. A busca a liga de novo (§199). */
export function useDesligarContratacao(processoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { alternativaId: string; ligacaoId: string }) =>
      desligarContratacao(processoId, input.alternativaId, input.ligacaoId),
    // A que outra pessoa já desligou também sai da lista.
    onSettled: () => recarregarContratacoesLigadas(queryClient, processoId),
  })
}

/** Os códigos do catálogo que casam com o item, ou com o texto digitado, e quantos preços cada um tem. */
export function useSugestoesDeCodigo(processoId: string, itemId: string, texto: string, ligada: boolean) {
  return useQuery({
    queryKey: chaves.sugestoesDeCodigo(processoId, itemId, texto),
    queryFn: () => sugerirCodigosDoCatalogo(processoId, itemId, texto),
    enabled: ligada && itemId !== "",
    retry: false,
    staleTime: 5 * 60 * 1000,
    // A base pode demorar para dizer o uso de uma família: o servidor da API responde logo e segue perguntando.
    refetchInterval: (consulta) => intervaloDaSugestao(consulta.state.data?.usoPendente, consulta.state.dataUpdateCount),
  })
}

/** Os itens do catálogo que casam com o texto. Só procura quando a pessoa pede: sem texto, nada é consultado. */
export function useProcurarNoCatalogo(texto: string, tipo: TipoDoCatalogo | "") {
  return useQuery({
    queryKey: chaves.catalogo(texto, tipo),
    queryFn: () => procurarNoCatalogo(texto, tipo || undefined),
    enabled: texto !== "",
    retry: false,
    staleTime: 5 * 60 * 1000,
  })
}

/**
 * Importa os preços escolhidos na busca.
 *
 * <p>Recarrega as coletas, o preço de referência e a trilha mesmo quando a importação para no meio: os
 * lotes anteriores já estão gravados. As buscas em tela são relidas para marcar o que já entrou.
 */
export function useImportarPrecos(processoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    // Sem consulta, os escolhidos são da busca por texto: o recorte é o índice do PNCP (§171).
    mutationFn: (input: { itemId: string; consulta: string | null; escolhidos: EscolhidoParaImportar[] }) =>
      input.consulta === null
        ? importarPrecosDoIndice(processoId, input.itemId, input.escolhidos)
        : importarPrecosPublicos(processoId, input.itemId, input.consulta, input.escolhidos),
    onSuccess: () => {
      recarregarColetas(queryClient, processoId)
      void queryClient.invalidateQueries({ queryKey: chaves.buscasDePrecos(processoId) })
    },
  })
}

/**
 * Pede as marcas da IA para os candidatos à vista. A tela pede um lote por vez.
 *
 * <p>A tela pede a triagem dentro de um efeito, assim que os candidatos chegam. Por isso a resposta vem
 * pela promessa de `triar`, e o "em curso" vem da fila de envios do processo, e não do observador desta
 * tela: o React, no modo estrito, desmonta e monta a tela de novo logo depois do pedido, e o observador
 * que pediu deixa de ouvir a resposta. Com o "em curso" lido da fila, a busca seguinte também espera a
 * triagem da anterior terminar, e o servidor nunca recebe duas triagens do mesmo processo ao mesmo tempo.
 */
export function useTriarPrecos(processoId: string) {
  const chave = chaves.triagemDePrecos(processoId)
  const { mutateAsync: triar } = useMutation({
    mutationKey: chave,
    mutationFn: (input: { itemId: string; consulta: string | null; registros: string[] }) =>
      input.consulta === null
        ? triarPrecosDoIndice(processoId, input.itemId, input.registros)
        : triarPrecosPublicos(processoId, input.itemId, input.consulta, input.registros),
  })
  const triando = useIsMutating({ mutationKey: chave }) > 0
  return { triar, triando }
}

/** Refaz a conferência do resultado da compra de um preço importado. */
export function useReconferirOrigem(processoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (coletaId: string) => reconferirOrigemDaColeta(processoId, coletaId),
    onSuccess: () => recarregarColetas(queryClient, processoId),
  })
}

export function useAlternativasDeMercado(processoId: string) {
  return useQuery({
    queryKey: chaves.alternativasMercado(processoId),
    queryFn: () => listarAlternativasDeMercado(processoId),
    enabled: processoId !== "",
  })
}

function recarregarAlternativas(queryClient: QueryClient, processoId: string) {
  void queryClient.invalidateQueries({ queryKey: chaves.alternativasMercado(processoId) })
  // A solução escolhida define o que se cota: mudam os itens, o preço e o valor (§181), e com o valor os avisos dos
  // documentos que citam a de antes (§177).
  void queryClient.invalidateQueries({ queryKey: ["consolidacao-demanda", processoId] })
  recarregarPrecoDeReferencia(queryClient, processoId)
}

export function useRegistrarAlternativaDeMercado(processoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (dados: DadosDaAlternativaDeMercado) => registrarAlternativaDeMercado(processoId, dados),
    onSuccess: () => recarregarAlternativas(queryClient, processoId),
  })
}

export function useAtualizarAlternativaDeMercado(processoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { id: string; dados: DadosDaAlternativaDeMercado }) =>
      atualizarAlternativaDeMercado(processoId, input.id, input.dados),
    onSuccess: () => recarregarAlternativas(queryClient, processoId),
  })
}

/** Troca o que se compra na alternativa (§181). */
export function useSalvarItensDaSolucao(processoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { alternativaId: string; linhas: LinhaDaSolucao[] }) =>
      salvarItensDaSolucao(processoId, input.alternativaId, input.linhas),
    onSuccess: () => recarregarAlternativas(queryClient, processoId),
  })
}

/** A proposta da IA do que se compra na alternativa. Não grava nada. */
export function useProporItensDaSolucao(processoId: string) {
  return useMutation({
    mutationFn: (alternativaId: string) => acompanharIa(() => proporItensDaSolucao(processoId, alternativaId)),
  })
}

export function useRemoverAlternativaDeMercado(processoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => removerAlternativaDeMercado(processoId, id),
    onSuccess: () => recarregarAlternativas(queryClient, processoId),
  })
}

/** O cálculo da quantidade do ETP 4 (decisão 203). */
export function useCalculoDaQuantidade(processoId: string) {
  return useQuery({
    queryKey: chaves.calculoDaQuantidade(processoId),
    queryFn: () => buscarCalculoDaQuantidade(processoId),
    enabled: processoId !== "",
  })
}

/** A conta muda o que a seção 4 precisa ter para ser aprovada: as seções são relidas. */
function aplicarCalculo(queryClient: QueryClient, processoId: string, calculo: CalculoDaQuantidade) {
  queryClient.setQueryData(chaves.calculoDaQuantidade(processoId), calculo)
  void queryClient.invalidateQueries({ queryKey: chaves.secoes(processoId, "ETP") })
}

export function useGravarCalculoDaQuantidade(processoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (dados: DadosDaQuantidade) => gravarCalculoDaQuantidade(processoId, dados),
    onSuccess: (calculo) => aplicarCalculo(queryClient, processoId, calculo),
  })
}

export function useRetirarCalculoDaQuantidade(processoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => retirarCalculoDaQuantidade(processoId),
    onSuccess: (calculo) => aplicarCalculo(queryClient, processoId, calculo),
  })
}

/** A última revisão do ETP inteiro (decisão 205). Relida ao abrir a etapa: o texto pode ter mudado desde ela. */
/**
 * Os caminhos que cabem para a necessidade (decisão 206). Nula desliga. A análise anterior fica na tela enquanto a nova
 * não chega: responder uma pergunta não pode apagar a lista.
 */
export function useAnaliseDosCaminhos(necessidade: Necessidade | null) {
  return useQuery({
    queryKey: chaves.caminhos(necessidade),
    queryFn: necessidade === null ? skipToken : () => analisarCaminhos(necessidade),
    placeholderData: keepPreviousData,
    staleTime: Infinity,
  })
}

/** O tipo da demanda pelo texto. Só no clique: a IA de reserva é paga, e não roda a cada letra. */
export function useProporTipoDaDemanda() {
  return useMutation({ mutationFn: proporTipoDaDemanda })
}

export function useRevisaoDoDocumento(processoId: string, tipo: DocumentoRevisavel) {
  return useQuery({
    queryKey: chaves.revisaoDoDocumento(processoId, tipo),
    queryFn: () => buscarRevisaoDoDocumento(processoId, tipo),
    enabled: processoId !== "",
    refetchOnMount: "always",
  })
}

/** No ETP, o apontamento crítico segura a aprovação da seção: as seções são relidas. */
function aplicarRevisao(
  queryClient: QueryClient,
  processoId: string,
  tipo: DocumentoRevisavel,
  revisao: RevisaoDoDocumento,
) {
  queryClient.setQueryData(chaves.revisaoDoDocumento(processoId, tipo), revisao)
  void queryClient.invalidateQueries({ queryKey: chaves.secoes(processoId, tipo) })
}

export function useRevisarDocumento(processoId: string, tipo: DocumentoRevisavel) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => revisarDocumento(processoId, tipo),
    onSuccess: (revisao) => aplicarRevisao(queryClient, processoId, tipo, revisao),
  })
}

/** Com motivo, afasta o apontamento; sem motivo, ele volta a valer. */
export function useAfastarApontamentoDaRevisao(processoId: string, tipo: DocumentoRevisavel) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, motivo }: { id: string; motivo?: string }) => afastarApontamento(processoId, tipo, id, motivo),
    onSuccess: (revisao) => aplicarRevisao(queryClient, processoId, tipo, revisao),
  })
}

/** As alternativas que a IA propôs e esperam decisão (ADR 189). */
export function usePropostasDeAlternativa(processoId: string) {
  return useQuery({
    queryKey: chaves.alternativasPropostas(processoId),
    queryFn: () => listarPropostasDeAlternativa(processoId),
    enabled: processoId !== "",
  })
}

export function useProporAlternativas(processoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => proporAlternativas(processoId),
    onSuccess: (propostas) => queryClient.setQueryData(chaves.alternativasPropostas(processoId), propostas),
  })
}

export function useAceitarProposta(processoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (proposta: AlternativaProposta) => aceitarProposta(processoId, proposta),
    onSuccess: (propostas) => {
      queryClient.setQueryData(chaves.alternativasPropostas(processoId), propostas)
      recarregarAlternativas(queryClient, processoId)
    },
    // Outra aba pode ter decidido antes: a lista volta a ser a do servidor.
    onError: () => void queryClient.invalidateQueries({ queryKey: chaves.alternativasPropostas(processoId) }),
  })
}

export function useDescartarProposta(processoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => descartarProposta(processoId, id),
    onSuccess: (propostas) => queryClient.setQueryData(chaves.alternativasPropostas(processoId), propostas),
    onError: () => void queryClient.invalidateQueries({ queryKey: chaves.alternativasPropostas(processoId) }),
  })
}

/**
 * Se esta instalação tem assistência de IA (ADR-029).
 *
 * <p>Não expira: o provedor é configuração de quem hospeda, e não muda enquanto
 * a pessoa preenche um ETP. Perguntar a cada seção seria uma requisição por
 * clique para saber a mesma coisa.
 */
export function useIaDisponivel() {
  return useQuery({
    queryKey: chaves.iaDisponivel,
    queryFn: iaDisponivel,
    staleTime: Infinity,
  })
}

/**
 * O que a tela pode prometer da IA agora (ADR-029 e ADR-064 do back-end).
 *
 * Cada estado tem um motivo diferente e uma saída diferente: sem modelo, é da
 * instalação; sem teto, é pedir ao administrador que defina. Enquanto a
 * resposta não chega, é `verificando`: habilitar por otimismo devolveria o
 * clique que dá erro.
 *
 * <p>Teto definido e já consumido **não** desliga o botão (§109): o clique vai
 * ao servidor, a recusa abre o aviso do limite com o contato da GovPro, e
 * quando o limite é renovado ou ampliado a IA volta a responder no clique
 * seguinte, sem esperar a tela reler o teto.
 */
export type EstadoDaIa = "verificando" | "sem-modelo" | "sem-teto" | "disponivel"

export function useEstadoDaIa(): EstadoDaIa {
  const ia = useIaDisponivel()
  const sessao = useSessao()
  const teto = useTetoDeIa(ia.data === true ? (sessao.data?.usuario.entidadeId ?? "") : "")
  if (ia.isPending) return "verificando"
  if (ia.data !== true) return "sem-modelo"
  if (teto.data !== undefined && !teto.data.definido) return "sem-teto"
  return "disponivel"
}

/**
 * A sugestão de redação da situação-problema do DFD (ADR-072 do back-end).
 *
 * Não invalida nada: a sugestão não grava no DFD, e o texto só muda quando a
 * pessoa o salva pelo caminho de sempre.
 */
export function useMelhorarSituacaoProblema(processoId: string) {
  return useMutation({
    mutationFn: (texto: string) => acompanharIa(() => melhorarSituacaoProblema(processoId, texto)),
  })
}

/** A situação-problema escrita a partir de uma frase (ADR-198 do back-end). Também não grava nada. */
export function useEscreverDemanda(processoId: string) {
  return useMutation({
    mutationFn: ({ frase, unidade }: { frase: string; unidade?: string }) =>
      acompanharIa(() => escreverDemanda(processoId, frase, unidade)),
  })
}

/* ── Modelos do órgão (ADR-056 do back-end) ────────────────────────────────── */

const CHAVE_MODELOS = ["modelos-de-estrutura"] as const

/**
 * As minutas da AGU e os modelos do órgão, com as operações do coordenador.
 *
 * <p>Toda publicação recarrega a lista e os documentos abertos: o modelo novo
 * passa a ser opção na escolha da minuta, e o desativado deixa de ser.
 */
export function useModelosDoOrgao() {
  const queryClient = useQueryClient()
  const modelos = useQuery({ queryKey: CHAVE_MODELOS, queryFn: listarModelos })
  const recarregar = () => {
    void queryClient.invalidateQueries({ queryKey: CHAVE_MODELOS })
    void queryClient.invalidateQueries({ queryKey: ["secoes"] })
  }
  return {
    modelos,
    publicar: useMutation({ mutationFn: publicarModelo, onSuccess: recarregar }),
    publicarVersao: useMutation({ mutationFn: publicarVersaoDoModelo, onSuccess: recarregar }),
    desativar: useMutation({ mutationFn: desativarModelo, onSuccess: recarregar }),
  }
}

/** O modelo inteiro, seção a seção — só quando há um escolhido. */
export function useDetalheDoModelo(codigo: string | null) {
  return useQuery({
    queryKey: [...CHAVE_MODELOS, codigo],
    // `enabled` só deixa chegar aqui com o código escolhido.
    queryFn: () => detalheDoModelo(String(codigo)),
    enabled: codigo != null,
  })
}

/* ── Normas do órgão (ADR-043 do back-end) ─────────────────────────────────── */

const CHAVE_NORMAS = ["normas"] as const

/**
 * O acervo de normas do órgão e as operações do coordenador sobre ele.
 *
 * <p>Toda operação recarrega a lista: a resposta de uma traz só a norma
 * alterada, e a ordem da lista (vigentes primeiro) depende de todas.
 */
/**
 * Os colegas de quem está logado, para indicar quem elaborou o documento
 * (ADR-045 do back-end). Só busca quando a pessoa escolhe essa opção.
 */
export function useServidoresDoOrgao(habilitado: boolean) {
  return useQuery({
    queryKey: chaves.servidoresDoOrgao,
    queryFn: listarServidoresDoOrgao,
    enabled: habilitado,
    staleTime: 5 * 60_000,
  })
}

export function useNormas() {
  const queryClient = useQueryClient()
  const normas = useQuery({ queryKey: CHAVE_NORMAS, queryFn: listarNormas })
  const recarregar = () => {
    void queryClient.invalidateQueries({ queryKey: CHAVE_NORMAS })
    // Revogar, restabelecer ou excluir a norma escolhida muda a norma da pesquisa de preços que vale (§172).
    void queryClient.invalidateQueries({ queryKey: chaves.normaDaPesquisa })
  }
  return {
    normas,
    cadastrar: useMutation({ mutationFn: cadastrarNorma, onSuccess: recarregar }),
    corrigir: useMutation({ mutationFn: corrigirNorma, onSuccess: recarregar }),
    trocarArquivo: useMutation({ mutationFn: trocarArquivoDaNorma, onSuccess: recarregar }),
    revogar: useMutation({ mutationFn: revogarNorma, onSuccess: recarregar }),
    restabelecer: useMutation({ mutationFn: restabelecerNorma, onSuccess: recarregar }),
    excluir: useMutation({ mutationFn: excluirNorma, onSuccess: recarregar }),
  }
}

/** As versões do arquivo de uma norma, só quando o painel delas é aberto. */
export function useVersoesDaNorma(id: string, aberto: boolean) {
  return useQuery({
    queryKey: [...CHAVE_NORMAS, id, "versoes"],
    queryFn: () => versoesDaNorma(id),
    enabled: aberto,
  })
}

/* ── Normas gerais da plataforma (ADR-098) ─────────────────────────────────── */

/**
 * A Lei 14.133 compilada e o decreto de valores. Mudam só quando a plataforma
 * publica redação nova, por isso a lista fica valendo por uma hora.
 */
export function useNormasGerais() {
  return useQuery({
    queryKey: ["normas-gerais"],
    queryFn: listarNormasGerais,
    staleTime: 60 * 60 * 1000,
    // A rota que não existe não passa a existir na segunda tentativa.
    retry: (falhas, erro) => !semBaseGeral(erro) && falhas < 1,
  })
}

/* ── Implantação do órgão (ADR-097) ─────────────────────────────────────────── */

const CHAVE_DIMENSIONAMENTO = ["implantacao", "dimensionamento"] as const

/** Número de servidores e média de processos por mês, e o uso real do mês. */
export function useDimensionamento() {
  const queryClient = useQueryClient()
  const dimensionamento = useQuery({ queryKey: CHAVE_DIMENSIONAMENTO, queryFn: obterDimensionamento })
  return {
    dimensionamento,
    declarar: useMutation({
      mutationFn: declararDimensionamento,
      onSuccess: (salvo) => queryClient.setQueryData(CHAVE_DIMENSIONAMENTO, salvo),
    }),
  }
}

/**
 * O painel de prontidão do órgão (ADR-101). Lido de novo a cada vez que a tela
 * abre: o que ele confere muda nas outras telas (normas, timbre, secretarias).
 */
export function useProntidao() {
  return useQuery({ queryKey: ["implantacao", "prontidao"], queryFn: obterProntidao, staleTime: 0, refetchOnMount: "always" })
}

/* ── Onboarding da GovPri (§130) ────────────────────────────────────────────── */

/** Os municípios da UF (IBGE). Lista estável: fica em cache a sessão inteira. */
export function useMunicipiosDaUf(uf: string | undefined) {
  return useQuery({
    queryKey: ["municipios-da-uf", uf],
    queryFn: () => municipiosDaUf(uf as string),
    enabled: Boolean(uf),
    staleTime: Infinity,
    retry: 1,
  })
}

/** Envia o lead do onboarding. Sem sessão e sem cache para invalidar. */
export function useEnviarLead() {
  return useMutation({
    mutationFn: (input: { respostas: Respostas; origem: string }) => enviarLead(input.respostas, input.origem),
  })
}

/* ── Manifestações e apontamentos (ADR-111 do back-end) ───────────────────── */

/** As manifestações do processo; o cartão do processo e o encerramento contam os apontamentos abertos. */
export function useManifestacoes(processoId: string) {
  return useQuery({
    queryKey: chaves.manifestacoes(processoId),
    queryFn: () => listarManifestacoes(processoId),
    enabled: processoId !== "",
  })
}

export function useDetalheDaManifestacao(processoId: string, manifestacaoId: string) {
  return useQuery({
    queryKey: chaves.manifestacao(processoId, manifestacaoId),
    queryFn: () => detalharManifestacao(processoId, manifestacaoId),
    enabled: processoId !== "" && manifestacaoId !== "",
  })
}

/** O texto em que o trecho é conferido. Muda com a troca do arquivo e com a transcrição. */
export function useTextoDaManifestacao(processoId: string, manifestacaoId: string, habilitado = true) {
  return useQuery({
    queryKey: chaves.textoDaManifestacao(processoId, manifestacaoId),
    queryFn: () => lerTextoDaManifestacao(processoId, manifestacaoId),
    enabled: processoId !== "" && manifestacaoId !== "" && habilitado,
  })
}

/**
 * Tudo o que uma mudança numa manifestação pode alterar: a lista (contagens),
 * o detalhe, o texto, a trilha e o processo (o encerramento lê os abertos).
 * Também no erro: a recusa por versão velha pede a leitura nova.
 */
function invalidarManifestacoes(queryClient: QueryClient, processoId: string, manifestacaoId?: string) {
  void queryClient.invalidateQueries({ queryKey: chaves.manifestacoes(processoId) })
  void queryClient.invalidateQueries({ queryKey: chaves.trilha(processoId) })
  // O quadro do caminho conta as rodadas e os itens abertos (ADR-121 do back-end).
  void queryClient.invalidateQueries({ queryKey: chaves.quadroDoCaminho(processoId) })
  // Os caminhos e a avaliação da IA olham os mesmos abertos (ADR-122 do back-end).
  void queryClient.invalidateQueries({ queryKey: chaves.avaliacaoDoCaminho(processoId) })
  // Os fatos dos autos olham os itens atendidos das outras manifestações do processo.
  void queryClient.invalidateQueries({ queryKey: chaves.conferencias(processoId) })
  // O editor mostra os apontamentos de cada documento (ADR-114).
  void queryClient.invalidateQueries({ queryKey: chaves.apontamentosDosDocumentos(processoId) })
  if (manifestacaoId !== undefined) {
    void queryClient.invalidateQueries({ queryKey: chaves.manifestacao(processoId, manifestacaoId) })
    void queryClient.invalidateQueries({ queryKey: chaves.textoDaManifestacao(processoId, manifestacaoId) })
  }
}

/** O arquivo soma no espaço do órgão (ADR-106 do back-end): o espaço é lido de novo depois de cada envio. */
export function useAnexarManifestacao(processoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { arquivo: File; dados: DadosDaManifestacao }) =>
      anexarManifestacao(processoId, input.arquivo, input.dados),
    onSettled: () => {
      invalidarManifestacoes(queryClient, processoId)
      void queryClient.invalidateQueries({ queryKey: ["espaco-externo"] })
    },
  })
}

export function useCorrigirManifestacao(processoId: string, manifestacaoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { dados: DadosDaManifestacao; versao: number }) =>
      corrigirManifestacao(processoId, manifestacaoId, input.dados, input.versao),
    onSettled: () => invalidarManifestacoes(queryClient, processoId, manifestacaoId),
  })
}

export function useTrocarArquivoDaManifestacao(processoId: string, manifestacaoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { arquivo: File; versao: number }) =>
      trocarArquivoDaManifestacao(processoId, manifestacaoId, input.arquivo, input.versao),
    onSettled: () => {
      invalidarManifestacoes(queryClient, processoId, manifestacaoId)
      void queryClient.invalidateQueries({ queryKey: ["espaco-externo"] })
    },
  })
}

export function useTranscreverManifestacao(processoId: string, manifestacaoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { transcricao: string; versao: number }) =>
      transcreverManifestacao(processoId, manifestacaoId, input.transcricao, input.versao),
    onSettled: () => invalidarManifestacoes(queryClient, processoId, manifestacaoId),
  })
}

export function useExcluirManifestacao(processoId: string, manifestacaoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { motivo: string; versao: number }) =>
      excluirManifestacao(processoId, manifestacaoId, input.motivo, input.versao),
    onSettled: () => invalidarManifestacoes(queryClient, processoId, manifestacaoId),
  })
}

/** Os parágrafos como iriam à IA (ADR-112 do back-end). Não invalida nada: a prévia não chama a IA nem grava. */
export function usePreviaDaLeitura(processoId: string, manifestacaoId: string) {
  return useMutation({
    mutationFn: (intervalo: { paginaInicial: number | null; paginaFinal: number | null }) =>
      previaDaLeitura(processoId, manifestacaoId, intervalo),
  })
}

/**
 * A leitura pela IA. Só a trilha muda (a ciência do envio vai para ela); as propostas voltam à tela e nada é
 * gravado até a confirmação.
 */
export function useLerComIa(processoId: string, manifestacaoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (envio: EnvioDaLeitura) => acompanharIa(() => lerComIa(processoId, manifestacaoId, envio)),
    onSettled: () => void queryClient.invalidateQueries({ queryKey: chaves.trilha(processoId) }),
  })
}

/** Grava os itens marcados e a homologação ligada: a lista ganha a manifestação nova. */
export function useConfirmarLeitura(processoId: string, manifestacaoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (confirmacao: ConfirmacaoDaLeitura) => confirmarLeitura(processoId, manifestacaoId, confirmacao),
    onSettled: () => invalidarManifestacoes(queryClient, processoId, manifestacaoId),
  })
}

/**
 * O PDF da revisão, para conferir a transcrição ao lado dele (ADR-127 do back-end). A rota é autenticada: os bytes
 * vêm por `fetch` e viram um object URL, revogado ao fechar, e o cache não guarda o arquivo depois disso.
 */
export function useArquivoDaManifestacaoNaTela(processoId: string, manifestacaoId: string, revisao: number) {
  const query = useQuery({
    queryKey: chaves.arquivoDaManifestacao(processoId, manifestacaoId, revisao),
    queryFn: async () => {
      const { conteudo } = await baixarArquivoDaManifestacao(processoId, manifestacaoId, revisao)
      // O tipo explícito faz o navegador abrir o visualizador de PDF, qualquer que seja o cabeçalho da resposta.
      return new Blob([conteudo], { type: "application/pdf" })
    },
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
  })
  const blob = query.data ?? null
  const url = useMemo(() => (blob ? URL.createObjectURL(blob) : null), [blob])
  useEffect(() => {
    if (!url) return
    return () => URL.revokeObjectURL(url)
  }, [url])
  return { url, carregando: query.isPending, falhou: query.isError }
}

/** As páginas, as chamadas e o tamanho do que iria à IA (ADR-127 do back-end). Não invalida nada: não chama a IA. */
export function usePreviaDaLeituraDaImagem(processoId: string, manifestacaoId: string) {
  return useMutation({
    mutationFn: (intervalo: { paginaInicial: number | null; paginaFinal: number | null }) =>
      previaDaLeituraDaImagem(processoId, manifestacaoId, intervalo),
  })
}

/** A leitura da imagem pela IA. Só a trilha muda (a ciência do envio vai para ela); nada é gravado até a confirmação. */
export function useLerImagemComIa(processoId: string, manifestacaoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (envio: EnvioDaLeituraDaImagem) =>
      acompanharIa(() => lerImagemComIa(processoId, manifestacaoId, envio)),
    onSettled: () => void queryClient.invalidateQueries({ queryKey: chaves.trilha(processoId) }),
  })
}

/** Grava a transcrição, os itens e a homologação ligada: o texto passa a existir, e a lista ganha a manifestação nova. */
export function useConfirmarLeituraDaImagem(processoId: string, manifestacaoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (confirmacao: ConfirmacaoDaLeituraDaImagem) =>
      confirmarLeituraDaImagem(processoId, manifestacaoId, confirmacao),
    onSettled: () => invalidarManifestacoes(queryClient, processoId, manifestacaoId),
  })
}

/** Os fatos dos autos de cada apontamento, sem IA, e a última conferência (ADR-113 do back-end). */
export function useConferenciaDosApontamentos(processoId: string, manifestacaoId: string, habilitado = true) {
  return useQuery({
    queryKey: chaves.conferencia(processoId, manifestacaoId),
    queryFn: () => conferenciaDosApontamentos(processoId, manifestacaoId),
    enabled: processoId !== "" && manifestacaoId !== "" && habilitado,
  })
}

/** O que iria à IA, menos os tirados. Não invalida nada: a prévia não chama a IA nem grava. */
export function usePreviaDaConferencia(processoId: string, manifestacaoId: string) {
  return useMutation({
    mutationFn: (tirados: string[]) => previaDaConferencia(processoId, manifestacaoId, tirados),
  })
}

/** Confere com a IA e grava a última conferência: a conferência e a trilha são lidas de novo, também no erro. */
export function useConferirComIa(processoId: string, manifestacaoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (envio: EnvioDaConferencia) =>
      acompanharIa(() => conferirComIa(processoId, manifestacaoId, envio)),
    onSuccess: (resultado) => queryClient.setQueryData(chaves.conferencia(processoId, manifestacaoId), resultado),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: chaves.conferencia(processoId, manifestacaoId) })
      void queryClient.invalidateQueries({ queryKey: chaves.trilha(processoId) })
    },
  })
}

export function useRegistrarApontamento(processoId: string, manifestacaoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (apontamento: ApontamentoInput) => registrarApontamento(processoId, manifestacaoId, apontamento),
    onSettled: () => invalidarManifestacoes(queryClient, processoId, manifestacaoId),
  })
}

export function useCorrigirApontamento(processoId: string, manifestacaoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { apontamentoId: string; apontamento: ApontamentoInput; versao: number }) =>
      corrigirApontamento(processoId, input.apontamentoId, input.apontamento, input.versao),
    onSettled: () => invalidarManifestacoes(queryClient, processoId, manifestacaoId),
  })
}

export function useExcluirApontamento(processoId: string, manifestacaoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { apontamentoId: string; versao: number }) =>
      excluirApontamento(processoId, input.apontamentoId, input.versao),
    onSettled: () => invalidarManifestacoes(queryClient, processoId, manifestacaoId),
  })
}

export function useAtenderApontamento(processoId: string, manifestacaoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { apontamentoId: string; atendimento: AtendimentoInput; versao: number }) =>
      atenderApontamento(processoId, input.apontamentoId, input.atendimento, input.versao),
    onSettled: () => invalidarManifestacoes(queryClient, processoId, manifestacaoId),
  })
}

/* ── Despacho de resposta (ADR-118 do back-end) ────────────────────────────── */

/**
 * O texto no molde e a prévia do quadro. Só é lido quando a pessoa abre a
 * redação, e sempre de novo: a prévia segue os apontamentos de agora.
 */
export function usePropostaDoDespacho(processoId: string, manifestacaoId: string, habilitado: boolean) {
  return useQuery({
    queryKey: chaves.propostaDoDespacho(processoId, manifestacaoId),
    queryFn: () => propostaDoDespacho(processoId, manifestacaoId),
    enabled: processoId !== "" && manifestacaoId !== "" && habilitado,
    staleTime: 0,
    gcTime: 0,
  })
}

/** As versões confirmadas, da mais nova para a mais antiga. */
export function useDespachos(processoId: string, manifestacaoId: string) {
  return useQuery({
    queryKey: chaves.despachos(processoId, manifestacaoId),
    queryFn: () => listarDespachos(processoId, manifestacaoId),
    enabled: processoId !== "" && manifestacaoId !== "",
  })
}

/**
 * O quadro do caminho (ADR-121 do back-end), relido a cada visita: o texto das
 * seções muda o valor citado sem passar pelas manifestações.
 */
export function useQuadroDoCaminho(processoId: string) {
  return useQuery({
    queryKey: chaves.quadroDoCaminho(processoId),
    queryFn: () => quadroDoCaminho(processoId),
    enabled: processoId !== "",
    staleTime: 0,
  })
}

/** Declara, troca ou desfaz a publicação do edital. A declaração vai para a trilha do processo. */
export function useDeclararPublicacaoDoEdital(processoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (publicadoEm: string | null) => declararPublicacaoDoEdital(processoId, publicadoEm),
    onSuccess: (quadro) => queryClient.setQueryData(chaves.quadroDoCaminho(processoId), quadro),
    onSettled: () => {
      // Publicado o edital, os avisos de preço vencido saem; desfeita a publicação, voltam (§199).
      void queryClient.invalidateQueries({ queryKey: chaves.avisosDosDocumentos(processoId) })
      void queryClient.invalidateQueries({ queryKey: chaves.quadroDoCaminho(processoId) })
      void queryClient.invalidateQueries({ queryKey: chaves.avaliacaoDoCaminho(processoId) })
      void queryClient.invalidateQueries({ queryKey: chaves.trilha(processoId) })
    },
  })
}

/** Os três caminhos, a última sugestão da IA e a escolha vigente (ADR-122 do back-end). */
export function useAvaliacaoDoCaminho(processoId: string) {
  return useQuery({
    queryKey: chaves.avaliacaoDoCaminho(processoId),
    queryFn: () => avaliacaoDoCaminho(processoId),
    enabled: processoId !== "",
    staleTime: 0,
  })
}

/** Pede a sugestão do caminho à IA, com a ciência. A ciência e a avaliação vão para a trilha. */
export function useAvaliarCaminho(processoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => acompanharIa(() => avaliarCaminhoComIa(processoId)),
    onSuccess: (avaliacao) => queryClient.setQueryData(chaves.avaliacaoDoCaminho(processoId), avaliacao),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: chaves.avaliacaoDoCaminho(processoId) })
      void queryClient.invalidateQueries({ queryKey: chaves.trilha(processoId) })
    },
  })
}

/** Registra a escolha do caminho. Também no erro relê: a recusa por avaliação antiga pede a leitura nova. */
export function useEscolherCaminho(processoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (escolha: EscolhaDoCaminho) => escolherCaminho(processoId, escolha),
    onSuccess: (avaliacao) => queryClient.setQueryData(chaves.avaliacaoDoCaminho(processoId), avaliacao),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: chaves.avaliacaoDoCaminho(processoId) })
      void queryClient.invalidateQueries({ queryKey: chaves.trilha(processoId) })
    },
  })
}

/** Grava a versão seguinte. Também no erro relê a lista: a recusa por versão velha pede a leitura nova. */
export function useConfirmarDespacho(processoId: string, manifestacaoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { texto: string; versaoEsperada: number; cienteDoSigilo: boolean }) =>
      confirmarDespacho(processoId, manifestacaoId, input.texto, input.versaoEsperada, input.cienteDoSigilo),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: chaves.despachos(processoId, manifestacaoId) })
      void queryClient.invalidateQueries({ queryKey: chaves.despachosDaJuntada(processoId) })
      void queryClient.invalidateQueries({ queryKey: chaves.trilha(processoId) })
    },
  })
}

/**
 * A redação do despacho pela IA (ADR-119 do back-end), com o Bô em cena. Não
 * grava: o texto vai para a caixa e só vira versão na confirmação. A ciência
 * fica registrada na trilha, por isso ela é relida também na recusa.
 */
export function useRedigirDespachoComIa(processoId: string, manifestacaoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => acompanharIa(() => redigirDespachoComIa(processoId, manifestacaoId)),
    onSettled: () => void queryClient.invalidateQueries({ queryKey: chaves.trilha(processoId) }),
  })
}

/* ── Despacho de sugestão de arquivamento (ADR-123 do back-end) ────────────── */

/**
 * O texto proposto com os vícios de agora. Só é lido quando a pessoa abre a
 * redação, e sempre de novo: os apontamentos e a escolha podem ter mudado.
 */
export function usePropostaDaSugestaoDeArquivamento(processoId: string, habilitado: boolean) {
  return useQuery({
    queryKey: chaves.propostaDaSugestaoDeArquivamento(processoId),
    queryFn: () => propostaDaSugestaoDeArquivamento(processoId),
    enabled: processoId !== "" && habilitado,
    staleTime: 0,
    gcTime: 0,
  })
}

/** A IA redige os itens 3 e 6, com a ciência; nada é gravado, e a trilha ganha a ciência. */
export function useRedigirSugestaoDeArquivamentoComIa(processoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => acompanharIa(() => redigirSugestaoDeArquivamentoComIa(processoId)),
    onSettled: () => void queryClient.invalidateQueries({ queryKey: chaves.trilha(processoId) }),
  })
}

/** As versões confirmadas, da mais nova para a mais antiga. */
export function useSugestoesDeArquivamento(processoId: string) {
  return useQuery({
    queryKey: chaves.sugestoesDeArquivamento(processoId),
    queryFn: () => listarSugestoesDeArquivamento(processoId),
    enabled: processoId !== "",
  })
}

/**
 * Grava a versão seguinte. Também no erro relê: a recusa por versão velha
 * pede a leitura nova. O processo e a lista passam a mostrar "Arquivamento sugerido".
 */
export function useConfirmarSugestaoDeArquivamento(processoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { texto: string; versaoEsperada: number; cienteDoSigilo: boolean }) =>
      confirmarSugestaoDeArquivamento(processoId, input.texto, input.versaoEsperada, input.cienteDoSigilo),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: chaves.sugestoesDeArquivamento(processoId) })
      void queryClient.invalidateQueries({ queryKey: chaves.processo(processoId) })
      void queryClient.invalidateQueries({ queryKey: ["processos"] })
      void queryClient.invalidateQueries({ queryKey: chaves.trilha(processoId) })
    },
  })
}

/* ── A decisão da autoridade (ADR-125 do back-end) ────────────────────────── */

/** Os registros da decisão, do mais novo para o mais antigo, os desfeitos junto. */
export function useDecisoesDaAutoridade(processoId: string) {
  return useQuery({
    queryKey: chaves.decisoesDaAutoridade(processoId),
    queryFn: () => listarDecisoesDaAutoridade(processoId),
    enabled: processoId !== "",
  })
}

/**
 * Tudo o que o registro e o desfazimento mudam: os registros, o processo (a
 * situação e o encerramento), a lista, a trilha e as manifestações (a que
 * sustenta o registro fica). Também no erro: a recusa pede a leitura nova.
 */
function invalidarDecisoes(queryClient: QueryClient, processoId: string) {
  void queryClient.invalidateQueries({ queryKey: chaves.decisoesDaAutoridade(processoId) })
  void queryClient.invalidateQueries({ queryKey: chaves.processo(processoId) })
  void queryClient.invalidateQueries({ queryKey: ["processos"] })
  void queryClient.invalidateQueries({ queryKey: chaves.trilha(processoId) })
  void queryClient.invalidateQueries({ queryKey: chaves.manifestacoes(processoId) })
}

/** Registra a decisão; arquivado, revogado e anulado encerram o processo. */
export function useRegistrarDecisaoDaAutoridade(processoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { manifestacaoId: string; desfecho: DesfechoDaDecisao; observacao: string }) =>
      registrarDecisaoDaAutoridade(processoId, input),
    onSettled: () => invalidarDecisoes(queryClient, processoId),
  })
}

/** Desfaz o último registro vigente, com o motivo. */
export function useDesfazerDecisaoDaAutoridade(processoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { decisaoId: string; motivo: string }) =>
      desfazerDecisaoDaAutoridade(processoId, input.decisaoId, input.motivo),
    onSettled: () => invalidarDecisoes(queryClient, processoId),
  })
}

/* ── O processo novo a partir do antigo (ADR-126 do back-end) ─────────────── */

/**
 * Os dados de partida e os pontos candidatos. Lida de novo a cada visita: os
 * apontamentos do antigo e o despacho podem ter mudado.
 */
export function usePropostaDoProcessoNovo(processoId: string) {
  return useQuery({
    queryKey: chaves.propostaDoProcessoNovo(processoId),
    queryFn: () => propostaDoProcessoNovo(processoId),
    enabled: processoId !== "",
    staleTime: 0,
    retry: false,
  })
}

/**
 * Abre o processo novo. O antigo ganha o vínculo e a trilha, e o registro da
 * decisão dele deixa de poder ser desfeito; a lista ganha o novo. Também no
 * erro: a recusa pede a proposta nova.
 */
export function useAbrirProcessoNovo(processoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: AberturaDoProcessoNovo) => abrirProcessoNovo(processoId, input),
    // O assistente sai da tela depois de abrir.
    umaVezSo: true,
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: chaves.propostaDoProcessoNovo(processoId) })
      void queryClient.invalidateQueries({ queryKey: chaves.processo(processoId) })
      void queryClient.invalidateQueries({ queryKey: chaves.trilha(processoId) })
      void queryClient.invalidateQueries({ queryKey: chaves.decisoesDaAutoridade(processoId) })
      void queryClient.invalidateQueries({ queryKey: ["processos"] })
      void queryClient.invalidateQueries({ queryKey: chaves.estatisticas })
    },
  })
}

/* ── Atender apontamentos no editor (ADR-114 do back-end) ──────────────────── */

/** Os apontamentos que miram o documento, com o motivo de vir desmarcado e o detalhe da retificação. */
export function useApontamentosDoDocumento(processoId: string, tipo: TipoDocumento) {
  return useQuery({
    queryKey: chaves.apontamentosDoDocumento(processoId, tipo),
    queryFn: () => listarApontamentosDoDocumento(processoId, tipo),
    enabled: processoId !== "",
  })
}

/** A IA revisa o texto da seção para atender os itens marcados. Não grava: a proposta espera o servidor. */
export function useAtenderComIa(processoId: string, tipo: TipoDocumento) {
  return useMutation({
    mutationFn: (input: { secaoId: string; texto: string; apontamentoIds: string[] }) =>
      comCienciaDaBase(processoId, () =>
        acompanharIa(() =>
          atenderApontamentosComIa(processoId, tipo, input.secaoId, input.texto, input.apontamentoIds),
        ),
      ),
  })
}

/**
 * A troca literal do "onde se lê, leia-se" dos itens no texto da seção (ADR-116 do back-end). Sem IA e sem gravar: o
 * texto entra quando o servidor salva.
 */
export function useTrocarOndeSeLe(processoId: string, tipo: TipoDocumento) {
  return useMutation({
    mutationFn: (input: { secaoId: string; texto: string; apontamentoIds: string[] }) =>
      trocarOndeSeLe(processoId, tipo, input.secaoId, input.texto, input.apontamentoIds),
  })
}

/**
 * Marca o item como atendido por retificação do documento, com a versão vazia: a geração da próxima versão a
 * preenche (ADR-114 do back-end).
 */
export function useMarcarComoAtendido(processoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (apontamento: Apontamento) =>
      atenderApontamento(
        processoId,
        apontamento.id,
        { forma: "DOCUMENT_RECTIFICATION", nota: "", versaoQueAtendeu: null },
        apontamento.versao,
      ),
    onSettled: (_resultado, _erro, apontamento) =>
      invalidarManifestacoes(queryClient, processoId, apontamento.manifestacaoId),
  })
}

/** O apontamento só do documento passa a ser desta seção. O servidor confere o trecho de novo. */
export function useVincularASecao(processoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { apontamento: Apontamento; secaoCodigo: string }) =>
      corrigirApontamento(
        processoId,
        input.apontamento.id,
        entradaDoApontamento(input.apontamento, input.secaoCodigo),
        input.apontamento.versao,
      ),
    onSettled: (_resultado, _erro, input) =>
      invalidarManifestacoes(queryClient, processoId, input.apontamento.manifestacaoId),
  })
}

export function useReabrirApontamento(processoId: string, manifestacaoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { apontamentoId: string; versao: number }) =>
      reabrirApontamento(processoId, input.apontamentoId, input.versao),
    onSettled: () => invalidarManifestacoes(queryClient, processoId, manifestacaoId),
  })
}

/**
 * Os avisos sem IA do documento (ADR-115 do back-end): os do texto, recalculados
 * pelo servidor a cada leitura, e os de coerência. Sempre relidos ao abrir.
 */
export function useAvisosDoDocumento(processoId: string, tipo: TipoDocumento, habilitado = true) {
  return useQuery({
    queryKey: chaves.avisosDoDocumento(processoId, tipo),
    queryFn: () => lerAvisosDoDocumento(processoId, tipo),
    enabled: processoId !== "" && habilitado,
    staleTime: 0,
  })
}

/** O que a seção pode trazer dos outros documentos (§178). Relido a cada abertura: a origem muda noutra tela. */
export function useOrigensDaSecao(processoId: string, tipo: TipoDocumento, secaoId: string | null) {
  return useQuery({
    queryKey: chaves.origensDaSecao(processoId, tipo, String(secaoId)),
    queryFn: () => lerOrigensDaSecao(processoId, tipo, String(secaoId)),
    enabled: processoId !== "" && secaoId !== null,
    staleTime: 0,
  })
}

/** As seções do documento com texto trazido de uma origem que mudou (§178). */
export function useOrigensMudadas(processoId: string, tipo: TipoDocumento) {
  return useQuery({
    queryKey: chaves.origensMudadas(processoId, tipo),
    queryFn: () => lerOrigensMudadas(processoId, tipo),
    enabled: processoId !== "",
    staleTime: 0,
  })
}

/** Onde os documentos do processo não dizem a mesma coisa (§179). Relida a cada abertura: o texto muda noutra tela. */
export function useConferenciaDoProcesso(processoId: string) {
  return useQuery({
    queryKey: chaves.conferenciaDoProcesso(processoId),
    queryFn: () => lerConferenciaDoProcesso(processoId),
    enabled: processoId !== "",
    staleTime: 0,
  })
}

/** A justificativa da divergência que fica como está; em branco, a retira. */
export function useJustificarDivergencia(processoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { chave: string; texto: string }) => justificarDivergencia(processoId, input.chave, input.texto),
    onSettled: () => {
      // Também no erro: a divergência que já foi corrigida some na releitura.
      void queryClient.invalidateQueries({ queryKey: chaves.conferenciaDoProcesso(processoId) })
      void queryClient.invalidateQueries({ queryKey: chaves.trilha(processoId) })
    },
  })
}

/** "Manter o Texto": a origem mudou, e a seção fica como está. */
export function useManterTextoDaOrigem(processoId: string, tipo: TipoDocumento) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (origem: import("@/lib/types").OrigemDaSecao) => manterTextoDaOrigem(processoId, tipo, origem),
    onSettled: () => {
      // Também no erro: a origem que já saiu some na releitura.
      void queryClient.invalidateQueries({ queryKey: chaves.origensDoProcesso(processoId) })
      void queryClient.invalidateQueries({ queryKey: chaves.trilha(processoId) })
    },
  })
}

/** "Ciente" no aviso do texto: some da lista e volta se a frase mudar. */
export function useCienteDoAviso(processoId: string, tipo: TipoDocumento) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (chave: string) => darCienciaDoAviso(processoId, tipo, chave),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: chaves.avisosDoDocumento(processoId, tipo) })
      void queryClient.invalidateQueries({ queryKey: chaves.trilha(processoId) })
    },
  })
}

/** Leva a pendência ou o marcador ao painel, no grupo "Pendências internas". */
export function useLevarAvisoAoPainel(processoId: string, tipo: TipoDocumento) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (chave: string) => levarAvisoAoPainel(processoId, tipo, chave),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: chaves.avisosDoDocumento(processoId, tipo) })
      invalidarManifestacoes(queryClient, processoId)
    },
  })
}

/** "Ciente" no aviso de coerência. */
export function useCienteDaCoerencia(processoId: string, tipo: TipoDocumento) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (avisoId: string) => darCienciaDaCoerencia(processoId, tipo, avisoId),
    onSettled: () => {
      // Também no erro: o aviso que já saiu (404) some na releitura.
      void queryClient.invalidateQueries({ queryKey: chaves.avisosDoDocumento(processoId, tipo) })
      void queryClient.invalidateQueries({ queryKey: chaves.trilha(processoId) })
    },
  })
}

/**
 * Lê o arquivo de fora sem guardar (ADR-142 do back-end, §158). Cada arquivo
 * chama o `mutateAsync` e espera a sua resposta: vários são lidos ao mesmo tempo.
 */
export function useLerDocumento() {
  return useMutation({ mutationFn: (arquivo: File) => lerDocumento(arquivo) })
}

/** O que o "Completar com IA" mandaria à IA (ADR-144 do back-end): sem IA e sem gravar. */
export function usePreviaDoCompletarComIa() {
  return useMutation({ mutationFn: (pedido: PedidoDoCompletar) => previaDoCompletar(pedido) })
}

/**
 * O envio à IA dos Dados do Processo da incorporação, com a ciência. Não
 * invalida nada: o processo ainda não existe, e as sugestões só preenchem o
 * formulário.
 */
export function useCompletarComIa() {
  return useMutation({
    mutationFn: (pedido: PedidoDoCompletar & { leitura: string; ciencia: boolean }) =>
      acompanharIa(() => completarComIa(pedido)),
  })
}

/** Registra no processo criado os campos que ficaram com o valor da IA. */
export function useRegistrarCompletarComIa() {
  return useMutation({
    mutationFn: ({ processoId, leitura, campos }: { processoId: string; leitura: string; campos: CampoLido[] }) =>
      registrarCompletarComIa(processoId, leitura, campos),
  })
}

/**
 * A base documental do processo (ADR-143 do back-end): os documentos incorporados que a IA consulta ao redigir e
 * revisar a seção, e a situação da ciência. Sempre lida de novo ao abrir: uma peça anexada em outra tela muda a lista.
 */
export function useBaseDocumental(processoId: string, ativa = true) {
  return useQuery({
    queryKey: chaves.baseDocumental(processoId),
    queryFn: () => obterBaseDocumental(processoId),
    enabled: ativa && processoId !== "",
    staleTime: 0,
  })
}

/** A busca no texto dos documentos incorporados. */
export function useBuscarNaBaseDocumental(processoId: string) {
  return useMutation({ mutationFn: (procurado: string) => buscarNaBaseDocumental(processoId, procurado) })
}

/** A ciência da lista que a pessoa viu; a resposta já é a base com a ciência. */
export function useDarCienciaDaBaseDocumental(processoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (codigo: string) => darCienciaDaBaseDocumental(processoId, codigo),
    onSuccess: (base) => queryClient.setQueryData(chaves.baseDocumental(processoId), base),
  })
}
