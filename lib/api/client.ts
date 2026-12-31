// Guarda explícita: o "banco" em memória abaixo é estado mutável de módulo e só
// pode viver no browser. Se algum RSC importar isto (ex.: prefetch no servidor),
// o build falha em vez de vazar estado entre requests/usuários.
import "client-only"

import {
  houveTroca,
  impactoTrocaModalidade,
  motivoDaTrocaDeModalidade,
  tituloComRotuloDeVersao,
  tituloDoDocumento,
} from "@/lib/dominio"
import type { Elaboracao } from "@/lib/documentos/elaboracao"
import type { BlocoDoDocumento, Retificacao } from "@/lib/dominio"
import {
  aoExpirarSessao,
  autenticar,
  encerrarSessao,
  obterSessao,
  redefinirSenha,
  sessaoTerminouPorPrazo,
  solicitarRedefinicao,
  trocarPropriaSenha as trocarSenhaNaApi,
} from "@/lib/api/auth-client"
import {
  criarDepartamento as criarDepartamentoNaApi,
  atualizarEntidade as atualizarEntidadeNaApi,
  criarEntidade as criarEntidadeNaApi,
  atualizarUsuario as atualizarUsuarioNaApi,
  criarUsuario as criarUsuarioNaApi,
  desativarDepartamento as desativarDepartamentoNaApi,
  atualizarDepartamento as atualizarDepartamentoNaApi,
  type SecretariaParaSalvar,
  desativarEntidade as desativarEntidadeNaApi,
  desativarUsuario as desativarUsuarioNaApi,
  transferirUsuario as transferirUsuarioNaApi,
  listarEntidades as listarEntidadesNaApi,
  listarUsuarios as listarUsuariosNaApi,
  obterTenant as obterTenantNaApi,
} from "@/lib/api/access-client"
import {
  acervoDoNome,
  resumoDoAcervo,
} from "@/lib/api/generation-client"
import {
  abrirDocumento,
  type DocumentoEmElaboracao,
  acrescentarSecao,
  incluirTopicoDoContexto,
  compararVersoes as compararVersoesNaApi,
  concluirDocumento,
  confirmarRetificacao,
  type ConfirmacaoDaRetificacao,
  corpoDaVersaoVigente,
  excluirSecao,
  historicoDeVersoes,
  previaDaTrocaDeModelo,
  reordenarSecoes,
  renomearSecao,
  type RascunhoEtpComFontes,
  revisarSecaoComFontes,
  salvarSecao,
  situacaoDaVersaoZero as situacaoDaVersaoZeroNaApi,
  trocarModeloDoDocumento,
  justificarDesvio as justificarDesvioDoDocumento,
  justificarModelo as justificarModeloDoDocumento,
  manterDianteDoAviso as manterDianteDoAvisoDoDocumento,
  type PreviaDaTroca,
  versoesComTexto,
} from "@/lib/api/authoring-client"
import {
  atualizarProcessoReal,
  consolidacaoDaDemanda,
  criarProcessoReal,
  declararEstimativaReal,
  encerrarProcessoReal,
  listarProcessos,
  obterProcesso,
  reabrirProcessoReal,
  estatisticasDeProcesso,
  trilhaDoProcesso,
} from "@/lib/api/procurement-client"
import {
  declararPrevisao,
  type PrevisaoDeclarada,
  importarPlano,
  baixarPlano,
  planoVigente,
  planosDoOrgao,
  verificacaoDoProcesso,
} from "@/lib/api/pca-client"
import { type FormatoArquivo, baixarArquivo, baixarJuntada, baixarJuntadaDeNovo, baixarMinutaDoDocumento, gerarArquivos } from "@/lib/api/generation-client"
import { consultarAuditoria, type ConsultaAuditoria, type PaginaAuditoria } from "@/lib/api/audit-client"

export type { ConsultaAuditoria } from "@/lib/api/audit-client"
export type { FichaParaSalvar, SecretariaParaSalvar } from "@/lib/api/access-client"
import { dataHoraBrasiliaISO } from "@/lib/format"
import type {
  OrigemUsada,
  FormaDaDispensa,
  FundamentoDaDispensa,
  DocumentoGerado,
  EstatisticasDashboard,
  EventoDoProcesso,
  MetodoDaEstimativa,
  Modalidade,
  NaturezaDoObjeto,
  NovoProcessoInput,
  PerfilAcesso,
  Processo,
  ResumoDocumentos,
  SecaoDocumento,
  Secretaria,
  Sessao,
  StatusProcesso,
  Tenant,
  TipoDocumento,
  TipoEntidade,
  Usuario,
  VersaoDocumento,
} from "@/lib/types"

/**
 * Fachada de dados do GeraDocs. Autenticação e recuperação usam a API Spring;
 * os módulos ainda não implementados no backend permanecem em memória sem
 * alterar as assinaturas consumidas pelas telas e hooks.
 */

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T

export async function login(identificador: string, senha: string): Promise<Sessao> {
  const sessao = await autenticar(identificador, senha)
  return clone(sessao)
}

export async function logout(): Promise<void> {
  await encerrarSessao()
}

/** A sessão em uso caiu por prazo (ADR-092 do backend): ver `aoExpirarSessao`. */
export { aoExpirarSessao, sessaoTerminouPorPrazo }

/** Sessão atual, ou null se ninguém está logado. */
export async function getSessao(): Promise<Sessao | null> {
  const sessao = await obterSessao()
  return sessao ? clone(sessao) : null
}

export async function getAuditoria(params: ConsultaAuditoria = {}): Promise<PaginaAuditoria> {
  return consultarAuditoria(params)
}

/**
 * Recuperação de senha — mock. Resposta sempre genérica (não revela se o e-mail
 * está cadastrado). A integração real dispara o e-mail de redefinição.
 */
export async function recuperarSenha(email: string): Promise<void> {
  await solicitarRedefinicao(email.trim())
}

export async function resetarSenha(token: string, senha: string): Promise<void> {
  await redefinirSenha(token, senha)
}

/**
 * Os indicadores do painel.
 *
 * Duas chamadas porque são dois assuntos: quantos processos existem e em que
 * estado (contratação), e quantos arquivos foram impressos e quando (acervo).
 * Nenhum módulo do servidor conta pelo outro — a soma é da tela (ADR-025).
 */
export async function getEstatisticas(): Promise<EstatisticasDashboard> {
  const [processos, acervo] = await Promise.all([
    estatisticasDeProcesso(),
    resumoDoAcervo(),
  ])
  return {
    processosAtivos: processos.ativos,
    processosNovosMes: processos.criadosNoMes,
    processosEmElaboracao: processos.emElaboracao,
    processosProntosParaEncerrar: processos.prontosParaEncerrar,
    documentosPendentes: processos.documentosPendentes,
    documentosGerados: acervo.total,
    documentosSemana: acervo.ultimosSeteDias,
    etpsConcluidos: acervo.etpsConcluidos,
    taxaConclusao: processos.taxaConclusao,
  }
}

/* ── Processos ─────────────────────────────────────────────────────────────── */

export interface ListaProcessosParams {
  busca?: string
  status?: StatusProcesso | "todos"
  pagina?: number
  porPagina?: number
}

export interface Paginado<T> {
  itens: T[]
  total: number
  pagina: number
  totalPaginas: number
}


export async function getProcessos(params: ListaProcessosParams = {}): Promise<Paginado<Processo>> {
  return listarProcessos(params)
}

export async function getProcesso(id: string): Promise<Processo> {
  return obterProcesso(id)
}

export async function criarProcesso(input: NovoProcessoInput): Promise<Processo> {
  return criarProcessoReal(input)
}

export interface AtualizarProcessoInput {
  id: string
  /** O id da secretaria requisitante, quando a capa a troca. */
  secretariaId?: string
  /** O id de quem responde pelo processo, quando a capa o troca. */
  responsavelId?: string
  objeto?: string
  objetoDemanda?: string
  documentos?: Array<TipoDocumento>
  modalidade?: Modalidade
  /** O valor estimado, no formato do formulário — a conciliação o adota (§75). */
  valorEstimado?: string
  /** O inciso do Art. 75, declarado depois da abertura (§77); `null` retira. */
  fundamentoDaDispensa?: FundamentoDaDispensa | null
  /** Direta ou com disputa (ADR-046); trocá-la muda os documentos cabíveis. */
  formaDaDispensa?: FormaDaDispensa
  /** A natureza do objeto (ADR-053); `null` retira a declaração. */
  naturezaDoObjeto?: NaturezaDoObjeto | null
  /** O número do processo no órgão (ADR-096); em branco retira, menos no incorporado. */
  numeroNoOrgao?: string
  /** A abertura no órgão (`AAAA-MM-DD`), só no processo incorporado (ADR-103). */
  abertoNoOrgaoEm?: string
}

/**
 * Edições feitas no hub do processo.
 *
 * O motivo da troca de modalidade vai **com** a edição, e não para um registro
 * paralelo: até o 12.1 ele era guardado na memória do navegador, e a trilha do
 * servidor registrava que o processo mudou sem registrar por quê.
 */
export async function atualizarProcesso(input: AtualizarProcessoInput): Promise<Processo> {
  const atual = await obterProcesso(input.id)
  let motivo: string | undefined
  const para = input.modalidade ?? atual.modalidade
  // A forma da dispensa conta como troca: a regra de documentos é outra (ADR-046).
  const formas = {
    de: atual.formaDaDispensa,
    para: input.formaDaDispensa === undefined ? atual.formaDaDispensa : input.formaDaDispensa,
  }
  if (houveTroca(atual.modalidade, para, formas)) {
    // Contra a lista que o processo tinha, e não contra a que está sendo salva:
    // é ela que diz o que a troca acrescentou e o que ficou sem estar previsto.
    const impacto = impactoTrocaModalidade(
      atual.modalidade,
      para,
      atual.documentos,
      await docsGeradosDo(atual.id),
      formas,
    )
    motivo = motivoDaTrocaDeModalidade(atual.modalidade, para, impacto, formas)
  }
  return atualizarProcessoReal(atual, {
    objeto: input.objeto,
    objetoDemanda: input.objetoDemanda,
    modalidade: input.modalidade,
    documentos: input.documentos,
    valorEstimado: input.valorEstimado,
    fundamentoDaDispensa: input.fundamentoDaDispensa,
    formaDaDispensa: input.formaDaDispensa,
    naturezaDoObjeto: input.naturezaDoObjeto,
    numeroNoOrgao: input.numeroNoOrgao,
    abertoNoOrgaoEm: input.abertoNoOrgaoEm,
    secretariaId: input.secretariaId,
    responsavelId: input.responsavelId,
    motivo,
  })
}

/** A trilha do processo, como o servidor a registrou (ADR-024). */
export async function getTrilha(processoId: string): Promise<EventoDoProcesso[]> {
  return trilhaDoProcesso(processoId)
}


/* ── Seções de documento (todos os tipos do catálogo) ──────────────────────── */

export async function getSecoes(processoId: string, tipo: TipoDocumento): Promise<SecaoDocumento[]> {
  return (await abrirDocumento(processoId, tipo)).secoes
}

/**
 * O documento em elaboração inteiro.
 *
 * <p>`getSecoes` devolve só as seções e joga fora o resto da mesma resposta. O
 * editor precisa do estado do documento — se o rascunho já não é o que a versão
 * gerada guardou (§80) —, e pedir o mesmo documento duas vezes seriam duas
 * viagens pela mesma resposta.
 */
export async function getDocumento(
  processoId: string,
  tipo: TipoDocumento,
): Promise<DocumentoEmElaboracao> {
  return abrirDocumento(processoId, tipo)
}

/** O que a troca de modelo faria com o texto já escrito (ADR-052 do back-end). */
export async function getPreviaDaTroca(
  processoId: string,
  tipo: TipoDocumento,
  codigo: string,
): Promise<PreviaDaTroca> {
  return previaDaTrocaDeModelo(processoId, tipo, codigo)
}

/** Escolhe ou troca a minuta que o documento segue. */
export async function trocarModelo(
  processoId: string,
  tipo: TipoDocumento,
  codigo: string,
): Promise<DocumentoEmElaboracao> {
  return trocarModeloDoDocumento(processoId, tipo, codigo)
}

/** A justificativa de o documento não seguir a minuta da AGU (Art. 19, § 2º). */
export async function justificarModelo(
  processoId: string,
  tipo: TipoDocumento,
  texto: string,
): Promise<DocumentoEmElaboracao> {
  return justificarModeloDoDocumento(processoId, tipo, texto)
}

/** A justificativa da alteração da minuta numa seção (Art. 19, § 2º). */
export async function justificarDesvio(
  processoId: string,
  tipo: TipoDocumento,
  secaoId: string,
  texto: string,
): Promise<DocumentoEmElaboracao> {
  return justificarDesvioDoDocumento(processoId, tipo, secaoId, texto)
}

/** Mantém a seção como está diante do aviso de norma alterada (ADR-100 do back-end). */
export async function manterDianteDoAviso(
  processoId: string,
  tipo: TipoDocumento,
  secaoId: string,
  avisoId: string,
): Promise<DocumentoEmElaboracao> {
  return manterDianteDoAvisoDoDocumento(processoId, tipo, secaoId, avisoId)
}

export interface AtualizarSecaoInput {
  processoId: string
  tipo: TipoDocumento
  secaoId: string
  conteudo: string
  status?: SecaoDocumento["status"]
  /**
   * Por que a seção dispensável fica em branco (Art. 18, § 2º).
   *
   * `undefined` não mexe no que já está gravado; string vazia retira a dispensa
   * — é assim que a tela desfaz sem precisar de uma operação própria.
   */
  justificativaDispensa?: string
  /** A proposta de IA de onde o texto veio (ADR-066); salvar é aceitá-la. */
  propostaId?: string
  /** De quais seções de outros documentos o texto foi trazido (§178). */
  origens?: OrigemUsada[]
  /** As sugestões da IA que o servidor marcou como conferidas (ADR 188). */
  sugestoesConferidas?: string[]
  /** Aprova o texto do ETP; com pendência, ele é salvo e volta com os motivos (decisão 200). */
  aprovar?: boolean
  /** Quem precisa validar a seção do ETP, e o quê; em branco retira o pedido. */
  validacaoTecnica?: string
  /** Os dados pedidos pela IA que o servidor deu por resolvidos (decisão 202). */
  dadosResolvidos?: string[]
}

export async function atualizarSecao(input: AtualizarSecaoInput): Promise<SecaoDocumento> {
  const documento = await salvarSecao(
    input.processoId,
    input.tipo,
    input.secaoId,
    input.conteudo,
    input.justificativaDispensa,
    input.propostaId,
    input.origens,
    input.sugestoesConferidas,
    { aprovar: input.aprovar, validacaoTecnica: input.validacaoTecnica, dadosResolvidos: input.dadosResolvidos },
  )
  const secao = documento.secoes.find((s) => s.id === input.secaoId)
  if (!secao) throw new Error(`Seção ${input.secaoId} não encontrada`)
  return secao
}

/**
 * Pede ao servidor a revisão do texto da seção (§87).
 *
 * Devolve o texto revisado, os documentos incorporados consultados (§159), o
 * que faltou à IA e os avisos dela (§199), e não grava nada: a sugestão só
 * entra se quem assina aceitar.
 */
export async function revisarSecao(
  processoId: string,
  tipo: TipoDocumento,
  secaoId: string,
  texto: string,
): Promise<RascunhoEtpComFontes> {
  return revisarSecaoComFontes(processoId, tipo, secaoId, texto)
}

/* ── Ciclo do processo ─────────────────────────────────────────────────────── */

/**
 * Os documentos que este processo já gerou.
 *
 * <p>Do servidor, e não da memória da aba. Até 26/08/2026 esta função lia o
 * acervo em memória do protótipo: recarregada a página, ela devolvia lista
 * vazia para todo processo real — e a troca de modalidade avisava "nenhum
 * documento gerado é afetado" justamente quando havia documento gerado.
 */
async function docsGeradosDo(processoId: string): Promise<TipoDocumento[]> {
  const acervo = await acervoDoNome()
  return acervo.filter((d) => d.processoId === processoId).map((d) => d.tipo)
}

/**
 * Encerra o processo. A plataforma termina aqui: protocolo, assinatura e
 * aprovação acontecem no sistema de processo administrativo da entidade.
 *
 * Documento pendente **não impede** o encerramento — apenas exige justificativa.
 * A plataforma orienta; quem decide é o servidor.
 */
/**
 * Encerra o processo. A plataforma termina aqui: protocolo, assinatura e
 * aprovação acontecem no sistema de processo administrativo da entidade.
 *
 * Documento pendente **não impede** o encerramento — apenas exige justificativa,
 * e quem cobra isso é o servidor, que sabe o que já foi concluído. Até 22/08/2026
 * esta função procurava o processo nas fixtures: todo processo real caía em
 * "não encontrado", e o botão da tela de detalhe estourava.
 */
export async function encerrarProcesso(processoId: string, justificativa = ""): Promise<Processo> {
  // Sem registro paralelo: o servidor grava o encerramento com a justificativa,
  // e a trilha da tela lê de lá (ADR-024).
  return encerrarProcessoReal(processoId, justificativa)
}

/** Declara a forma de cálculo e a fonte da estimativa de valor do processo (ADR-051). */
export async function declararEstimativa(
  processoId: string,
  estimativa: { metodo?: MetodoDaEstimativa; fonte?: string; formaNoServidor?: string; motivo?: string },
): Promise<Processo> {
  return declararEstimativaReal(processoId, estimativa)
}

/** Reabre um processo encerrado para retificar documento. */
export async function reabrirProcesso(processoId: string, motivo: string): Promise<Processo> {
  return reabrirProcessoReal(processoId, motivo)
}


/* ── Documentos ────────────────────────────────────────────────────────────── */

/** O acervo do órgão, como o servidor o guarda. */
export async function getDocumentos(): Promise<DocumentoGerado[]> {
  return acervoDoNome()
}

/**
 * Os números acima da lista de Documentos.
 *
 * Contados no banco, e não deduzidos da lista: a lista é o que cabe mostrar, e
 * o acervo é o que existe.
 */
export async function getResumoDocumentos(): Promise<ResumoDocumentos> {
  const resumo = await resumoDoAcervo()
  return {
    total: resumo.total,
    esteMes: resumo.esteMes,
    // O espaço ocupado interessa à GovPro, e não ao órgão: a tela mostra o
    // ritmo da semana no lugar dele (§163).
    ultimosSeteDias: resumo.ultimosSeteDias,
  }
}

/**
 * O texto do documento como ele saiu na geração.
 *
 * Vazio quando o documento ainda não foi gerado — não há retrato de algo que
 * não aconteceu.
 */
export async function getCorpoDocumento(
  processoId: string,
  tipo: TipoDocumento,
): Promise<BlocoDoDocumento[]> {
  return corpoDaVersaoVigente(processoId, tipo)
}

export async function getHistoricoVersoes(processoId: string, tipo: TipoDocumento): Promise<VersaoDocumento[]> {
  return historicoDeVersoes(processoId, tipo)
}

/**
 * As versões com o texto de cada uma.
 *
 * Separada de `getHistoricoVersoes` porque carrega o corpo inteiro: a listagem
 * do histórico não precisa dele, e trazê-lo ali faria toda abertura de painel
 * baixar todas as versões do documento.
 */
export async function getVersoesComTexto(processoId: string, tipo: TipoDocumento) {
  return versoesComTexto(processoId, tipo)
}

/** Acrescenta uma seção criada pelo servidor, ancorada em uma do catálogo. */
export async function acrescentarSecaoDoDocumento(
  processoId: string,
  tipo: TipoDocumento,
  titulo: string,
  ancora: string,
  subtopico: boolean,
) {
  return acrescentarSecao(processoId, tipo, titulo, ancora, subtopico)
}

/** Restaura o subtópico de um contexto declarado que foi tirado do documento (ADR-061). */
export async function incluirTopicoDoContextoNoDocumento(processoId: string, tipo: TipoDocumento, codigo: string) {
  return incluirTopicoDoContexto(processoId, tipo, codigo)
}

/** Exclui uma seção criada pelo servidor. As do catálogo têm a dispensa. */
export async function excluirSecaoDoDocumento(
  processoId: string,
  tipo: TipoDocumento,
  secaoId: string,
) {
  return excluirSecao(processoId, tipo, secaoId)
}

/** Troca o título de uma seção acrescentada (ADR-061). */
export async function renomearSecaoDoDocumento(
  processoId: string,
  tipo: TipoDocumento,
  secaoId: string,
  titulo: string,
) {
  return renomearSecao(processoId, tipo, secaoId, titulo)
}

/** Reordena as seções criadas pelo servidor. As do catálogo seguem a lei. */
export async function reordenarSecoesDoDocumento(
  processoId: string,
  tipo: TipoDocumento,
  secoesNaOrdem: string[],
) {
  return reordenarSecoes(processoId, tipo, secoesNaOrdem)
}

/** A demanda consolidada dos DFDs do processo. */
export async function getConsolidacaoDaDemanda(processoId: string) {
  return consolidacaoDaDemanda(processoId)
}

/** A verificação de previsão no PCA para o processo. */
export async function getVerificacaoPca(processoId: string) {
  return verificacaoDoProcesso(processoId)
}

/** O servidor informa o item do PCA de uma demanda que a busca não encontrou. */
export async function declararPrevisaoNoPca(
  processoId: string,
  entrada: PrevisaoDeclarada,
) {
  return declararPrevisao(processoId, entrada)
}

/** O plano do exercício corrente; `null` enquanto não houver um. */
export async function getPlanoPca() {
  return planoVigente()
}

/** Todos os planos do órgão, do exercício mais recente para o mais antigo. */
export async function getPlanosPca() {
  return planosDoOrgao()
}

export async function importarPlanoPca(entrada: { ano: number; arquivo: File }) {
  return importarPlano(entrada)
}

/** Os bytes da planilha importada naquele exercício. */
export async function baixarPlanoPca(ano: number) {
  return baixarPlano(ano)
}

/** Compara duas versões geradas e traz a errata. */
export async function compararVersoes(
  processoId: string,
  tipo: TipoDocumento,
  de: number,
  para: number,
) {
  return compararVersoesNaApi(processoId, tipo, de, para)
}

/** O que a v1 pode ser diante da versão 0 feita fora (ADR-109 do back-end). */
export async function situacaoDaVersaoZero(processoId: string, tipo: TipoDocumento) {
  return situacaoDaVersaoZeroNaApi(processoId, tipo)
}

export interface GerarDocumentoInput {
  processoId: string
  tipo: TipoDocumento
  /**
   * Presente quando a regeração é uma retificação declarada.
   *
   * Ausente, a regeração é apenas isso: o servidor mexeu numa seção e gerou de
   * novo antes de o documento sair da plataforma. Marcar tudo como retificação
   * esvaziaria a palavra justamente onde ela tem peso.
   */
  retificacao?: Retificacao
  /** Quem elaborou e o ato normativo (ADR-044); ausentes, vale o padrão do servidor. */
  elaboracao?: Elaboracao
  /** A v1 incorpora a versão 0 feita fora, com o mesmo texto (ADR-109 do back-end). */
  incorporacao?: boolean
}

/**
 * Finaliza um documento do processo. Na primeira geração cria o registro; na
 * regeração **incrementa a versão** e guarda a versão anterior no histórico —
 * nunca sobrescreve sem deixar rastro (rastreabilidade exigida pelo controle).
 */
/**
 * Conclui o documento.
 *
 * A conclusão em si e o corpo são do servidor — é ele que valida as seções
 * indispensáveis e congela o texto. O que ainda vive aqui é o **acervo**:
 * identificador `DOC-`, formato e tamanho do arquivo, que só passam a existir de
 * verdade quando o Bloco 11 produzir o arquivo.
 */

export async function gerarDocumento(input: GerarDocumentoInput): Promise<DocumentoGerado> {
  const concluido = await concluirDocumento(
    input.processoId,
    input.tipo,
    input.retificacao,
    input.elaboracao,
    input.incorporacao === true,
  )
  return arquivosDaVersao(input.processoId, input.tipo, concluido.versao)
}

export interface ConfirmarRetificacaoExternaInput {
  processoId: string
  tipo: TipoDocumento
  revisao: number
  confirmacao: ConfirmacaoDaRetificacao
}

/**
 * Confirma o documento retificado fora (ADR-117 do back-end): o servidor grava
 * a versão seguinte, e os arquivos dela saem como os de qualquer versão.
 */
export async function confirmarRetificacaoExterna(input: ConfirmarRetificacaoExternaInput): Promise<DocumentoGerado> {
  const confirmado = await confirmarRetificacao(input.processoId, input.tipo, input.revisao, input.confirmacao)
  return arquivosDaVersao(input.processoId, input.tipo, confirmado.versao)
}

/** Imprime os arquivos da versão que acabou de ser congelada e a devolve como o acervo a lê. */
async function arquivosDaVersao(processoId: string, tipo: TipoDocumento, versao: number): Promise<DocumentoGerado> {
  const processo = await obterProcesso(processoId)

  // O arquivo é impresso pelo servidor, a partir da versão que acabou de ser
  // congelada. Até 23/08/2026 o formato e o tamanho eram constantes por tipo de
  // documento — iguais para todo processo, e sem arquivo nenhum por trás.
  const geracao = await gerarArquivos(processoId, tipo)
  const geradoEm = geracao.arquivos[0]?.geradoEm ?? dataHoraBrasiliaISO()
  const arquivos = geracao.arquivos.map((arquivo) => ({
    id: arquivo.id,
    formato: arquivo.formato,
    nomeDoArquivo: arquivo.nomeDoArquivo,
    bytes: arquivo.bytes,
    checksum: arquivo.checksum,
  }))

  const doc: DocumentoGerado = {
    // O identificador é o da geração no servidor, e não um contador local: é por
    // ele que se pede o arquivo de volta.
    id: geracao.id,
    entidadeId: processo.entidadeId,
    processoId: processoId,
    titulo: tituloComRotuloDeVersao(
      tituloDoDocumento(tipo, processo.objeto),
      versao,
    ),
    tipo: tipo,
    geradoEm,
    status: "final",
    versao: versao,
    arquivos,
  }

  // Nada é gravado aqui. O acervo, o histórico de versões e o corpo congelado
  // são do servidor desde os Blocos 9 e 11, e a tela os recarrega — manter uma
  // cópia local seria um segundo lugar onde a mesma verdade mora, que envelhece
  // na primeira aba que não passar por este caminho.
  return clone(doc)
}

/** Baixa um arquivo gerado, autenticado, e entrega ao navegador. */
/** A juntada dos documentos gerados do processo, na ordem escolhida (ADR-048). */
export async function baixarJuntadaDoProcesso(
  processoId: string,
  formato: "PDF" | "DOCX",
  ordem: TipoDocumento[],
  despachos: string[],
) {
  return baixarJuntada(processoId, formato, ordem, despachos)
}

/** Baixa de novo uma juntada exportada: as mesmas peças, na mesma ordem (ADR-049). */
export async function baixarJuntadaExportada(juntadaId: string) {
  return baixarJuntadaDeNovo(juntadaId)
}

export async function baixarArquivoGerado(
  processoId: string,
  tipo: TipoDocumento,
  arquivoId: string,
) {
  return baixarArquivo(processoId, tipo, arquivoId)
}

/** A minuta do ETP com pendências: imprime o que há e não cria versão (decisão 200). */
export async function baixarMinuta(processoId: string, tipo: TipoDocumento, formato: FormatoArquivo) {
  return baixarMinutaDoDocumento(processoId, tipo, formato)
}

/* ── Configurações da entidade ───────────────────────────────────────────── */

export async function getConfigTenant(entidadeId: string): Promise<Tenant> {
  return obterTenantNaApi(entidadeId)
}

/**
 * Salva a configuração da entidade.
 *
 * O nome vai para o servidor; o resto — timbre, cabeçalho, rodapé — ainda é
 * fabricado por `tenantDa()` e está marcado como sintético na tela
 * (`lib/dominio/sintetico.ts`). Até 22/08/2026 **tudo** ia para uma fixture: a
 * tela dizia "salvo" e o recarregamento desfazia.
 */
export async function atualizarConfigTenant(patch: Partial<Tenant>, entidadeId: string): Promise<Tenant> {
  const salvo = await atualizarEntidadeNaApi(entidadeId, { nome: patch.nome })
  // Os campos que o servidor não guarda seguem no que a tela mandou, para que a
  // prévia continue mostrando o que a pessoa acabou de escolher nesta sessão.
  return { ...salvo, ...clone(patch), id: salvo.id }
}

/* ── Cadastro de entidades (admin geral) ─────────────────────────────────── */

export async function getEntidades(): Promise<Tenant[]> {
  return listarEntidadesNaApi()
}

export interface NovaEntidadeInput {
  /**
   * Autarquia ou fundação qualificada como agência executiva.
   *
   * <p>Dobra os limites de dispensa (Art. 75, § 2º). Declarada e não deduzida do
   * tipo: nem toda autarquia é agência executiva.
   */
  agenciaExecutiva?: boolean
  /** Máximo de usuários ativos do plano, de 1 a 999 (ADR-060 do back-end). */
  limiteUsuarios: number
  nome: string
  /** O servidor assume `prefeitura` sem este campo — ver `lib/types.ts`. */
  tipo: TipoEntidade
}

export async function criarEntidade(input: NovaEntidadeInput): Promise<Tenant> {
  return criarEntidadeNaApi(input)
}

/**
 * Muda o nome e o limite de usuários do plano da entidade. O limite, só o administrador da
 * plataforma — o servidor recusa o resto com 403, e recusa (400) limite abaixo
 * dos usuários ativos.
 */
export async function atualizarEntidade(
  id: string,
  mudancas: { nome?: string; limiteUsuarios?: number },
): Promise<Tenant> {
  return atualizarEntidadeNaApi(id, mudancas)
}

export async function removerEntidade(id: string): Promise<void> {
  await desativarEntidadeNaApi(id)
}

/* ── Cadastro de usuários (admin geral e coordenador da própria entidade) ── */

/**
 * @param busca trecho de nome ou matrícula; quem filtra é o servidor
 */
export async function getUsuarios(entidadeId?: string, busca?: string): Promise<Usuario[]> {
  return listarUsuariosNaApi(entidadeId, busca)
}

export interface NovoUsuarioInput {
  nome: string
  cpf: string
  email: string
  cargo: string
  matricula?: string
  decretoNomeacao?: string
  perfilAcesso: PerfilAcesso
  entidadeId: string | null
  secretaria?: string
}

/**
 * Cadastra o servidor. A senha vem sorteada do servidor, uma única vez.
 *
 * <p>Até 23/08/2026 quem cadastrava digitava a senha de quem era cadastrado —
 * e ela valia para sempre. Escolher significa saber, e saber a senha de outra
 * pessoa é poder agir como ela.
 */
export async function criarUsuario(input: NovoUsuarioInput) {
  return criarUsuarioNaApi({
    ...input,
    departamentoId: input.secretaria,
  })
}

/** Troca a própria senha — o que libera a sessão no primeiro acesso. */
export async function trocarPropriaSenha(senhaAtual: string, novaSenha: string) {
  return trocarSenhaNaApi(senhaAtual, novaSenha)
}

export interface AtualizarUsuarioInput {
  id: string
  nome?: string
  email?: string
  cargo?: string
  matricula?: string
  decretoNomeacao?: string
  perfilAcesso?: PerfilAcesso
  entidadeId?: string | null
  secretaria?: string
  ativo?: boolean
}

/**
 * Edita o servidor no cadastro.
 *
 * Até 22/08/2026 esta função procurava o usuário nas fixtures: a lista já vinha
 * do servidor, então editar qualquer pessoa real caía em "não encontrado".
 * `ativo` não entra aqui — desativar tem caminho próprio, com o motivo que a
 * trilha registra.
 */
export async function atualizarUsuario(input: AtualizarUsuarioInput): Promise<Usuario> {
  return atualizarUsuarioNaApi(input)
}

export async function removerUsuario(id: string): Promise<void> {
  await desativarUsuarioNaApi(id)
}

export interface TransferirUsuarioInput {
  userId: string
  sourceOrganizationId: string
  destinationOrganizationId: string
  destinationDepartmentId?: string | null
  reason: string
}

export async function transferirUsuario(input: TransferirUsuarioInput): Promise<Usuario> {
  return transferirUsuarioNaApi(input)
}

export async function criarSecretaria(entidadeId: string, secretaria: SecretariaParaSalvar): Promise<Secretaria> {
  return criarDepartamentoNaApi(entidadeId, secretaria)
}

/** O nome e a ficha da secretaria: e-mail, endereço, UG e o secretário (ADR-044 do back-end). */
export async function atualizarSecretaria(
  entidadeId: string,
  secretariaId: string,
  secretaria: SecretariaParaSalvar,
): Promise<Secretaria> {
  return atualizarDepartamentoNaApi(entidadeId, secretariaId, secretaria)
}

export async function removerSecretaria(entidadeId: string, secretariaId: string): Promise<void> {
  await desativarDepartamentoNaApi(entidadeId, secretariaId)
}
