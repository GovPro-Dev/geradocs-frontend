import "client-only"

import { imagemProtegida, requisicaoProtegida } from "@/lib/api/auth-client"
import { iniciaisDe, primeiroNome, tipoDaEntidade } from "@/lib/dominio"
import type { PerfilAcesso, Secretaria, Tenant, TipoEntidade, Usuario } from "@/lib/types"
import type { components } from "@/lib/api/gerado/v1"

type TransferUserOrganizationRequest = components["schemas"]["TransferUserOrganizationRequest"]

type BackendProfile = "ADMIN_GERAL" | "COORDENADOR" | "SERVIDOR"

interface BackendOrganization {
  id: string
  name: string
  unit: string | null
  entityType: BackendTipoEntidade
  executiveAgency?: boolean
  maxUsers?: number
  activeUsers?: number | null
  status: "ACTIVE" | "INACTIVE"
  version: number
}

type BackendTipoEntidade = "PREFEITURA" | "CAMARA" | "AUTARQUIA" | "FUNDACAO" | "CONSORCIO" | "OUTRO"

const TIPO_PARA_BACKEND: Record<TipoEntidade, BackendTipoEntidade> = {
  prefeitura: "PREFEITURA",
  camara: "CAMARA",
  autarquia: "AUTARQUIA",
  fundacao: "FUNDACAO",
  consorcio: "CONSORCIO",
  outro: "OUTRO",
}

interface BackendDepartment {
  id: string
  organizationId: string
  name: string
  acronym: string | null
  active: boolean
  version: number
  details?: {
    institutionalEmail?: string | null
    address?: string | null
    managementUnit?: string | null
    secretaryName?: string | null
    secretaryCpf?: string | null
    secretaryAppointment?: string | null
  }
}

interface BackendMembership {
  organizationId: string
  departmentId: string | null
  active: boolean
}

interface BackendUser {
  /** A senha sorteada; só vem na resposta do cadastro. */
  provisionalPassword?: string
  passwordChangeRequired?: boolean
  id: string
  name: string
  cpf: string
  email: string
  jobTitle: string | null
  registrationNumber: string | null
  appointmentDecree: string | null
  profileAccess: BackendProfile
  status: "PENDING_ACTIVATION" | "ACTIVE" | "INACTIVE"
  memberships: BackendMembership[]
  lastAccessAt: string | null
  version?: number
}

const perfis: Record<BackendProfile, PerfilAcesso> = {
  ADMIN_GERAL: "admin_geral",
  COORDENADOR: "coordenador",
  SERVIDOR: "servidor",
}


/** ETag no formato que o backend espera em If-Match. */
function ifMatch(version: number): string {
  return `"${version}"`
}

function tenantDa(organization: BackendOrganization, secretarias: Secretaria[] = []): Tenant {
  return {
    id: organization.id,
    nome: organization.name,
    tipo: tipoDaEntidade(organization.entityType),
    // Só dobra o limite de dispensa quando declarada (Art. 75, § 2º).
    agenciaExecutiva: organization.executiveAgency === true,
    limiteUsuarios: organization.maxUsers,
    usuariosAtivos: organization.activeUsers ?? undefined,
    secretarias,
    timbrado: true,
    cabecalho: organization.name.toUpperCase(),
    rodape: "Documento gerado eletronicamente pela plataforma GeraDocs · {data} · Processo nº {processo}",
  }
}

function usuarioDa(user: BackendUser): Usuario {
  const membership = user.memberships.find((item) => item.active)
  return {
    id: user.id,
    nome: user.name,
    primeiroNome: primeiroNome(user.name),
    iniciais: iniciaisDe(user.name),
    cpf: user.cpf,
    email: user.email,
    cargo: user.jobTitle ?? "",
    matricula: user.registrationNumber ?? undefined,
    decretoNomeacao: user.appointmentDecree ?? undefined,
    perfilAcesso: perfis[user.profileAccess],
    entidadeId: membership?.organizationId ?? null,
    secretaria: membership?.departmentId ?? undefined,
    ultimoAcesso: user.lastAccessAt ?? "",
    ativo: user.status === "ACTIVE",
  }
}

/** O perfil como o servidor o nomeia. */
function perfilBackend(perfil: PerfilAcesso): BackendProfile {
  return Object.entries(perfis).find(([, valor]) => valor === perfil)?.[0] as BackendProfile
}

/** A lotação ativa, que é o que a edição precisa reenviar quando não muda. */
function lotacaoDe(user: BackendUser) {
  return user.memberships.find((item) => item.active)
}

function secretariaDa(department: BackendDepartment): Secretaria {
  const ficha = department.details ?? {}
  return {
    id: department.id,
    nome: department.name,
    sigla: department.acronym ?? undefined,
    ficha: {
      email: ficha.institutionalEmail ?? null,
      endereco: ficha.address ?? null,
      ug: ficha.managementUnit ?? null,
      secretario: ficha.secretaryName ?? null,
      cpfDoSecretario: ficha.secretaryCpf ?? null,
      decretoDeNomeacao: ficha.secretaryAppointment ?? null,
    },
  }
}

export interface NovaEntidadeInput {
  /**
   * Autarquia ou fundação qualificada como agência executiva.
   *
   * <p>Dobra os limites de dispensa (Art. 75, § 2º). Declarada e não deduzida do
   * tipo: nem toda autarquia é agência executiva.
   */
  agenciaExecutiva?: boolean
  /** Máximo de usuários ativos do plano, de 1 a 999. Obrigatório no servidor. */
  limiteUsuarios: number
  nome: string
  /**
   * O que a entidade é.
   *
   * <p>Vai junto do nome porque o servidor assume `PREFEITURA` quando o campo
   * não chega — e uma câmara gravada como prefeitura é o erro de nomenclatura
   * de volta, só que invisível.
   */
  tipo: TipoEntidade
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
  departamentoId?: string | null
}

export async function listarEntidades(): Promise<Tenant[]> {
  const organizations = await requisicaoProtegida<BackendOrganization[]>("/organizations")
  return organizations.filter((item) => item.status === "ACTIVE").map((item) => tenantDa(item))
}

export async function criarEntidade(input: NovaEntidadeInput): Promise<Tenant> {
  const organization = await requisicaoProtegida<BackendOrganization>("/organizations", {
    method: "POST",
    body: JSON.stringify({
      name: input.nome.trim(),
      entityType: TIPO_PARA_BACKEND[input.tipo],
      executiveAgency: input.agenciaExecutiva ?? false,
      maxUsers: input.limiteUsuarios,
    }),
  })
  return tenantDa(organization)
}

export async function desativarEntidade(id: string): Promise<void> {
  const organization = await requisicaoProtegida<BackendOrganization>(`/organizations/${id}`)
  await requisicaoProtegida<void>(`/organizations/${id}/deactivate`, {
    method: "POST",
    headers: { "If-Match": ifMatch(organization.version) },
    body: JSON.stringify({ reason: "Desativada pela administração da plataforma." }),
  })
}

/**
 * Renomeia a entidade ou, para o administrador da plataforma, muda o limite de usuários.
 *
 * <p>Timbre, cabeçalho e rodapé continuam fabricados por `tenantDa()` e marcados
 * como sintéticos na tela — gravá-los aqui daria a impressão de terem sido
 * salvos. A unidade, o tipo e a agência executiva que o servidor guarda são
 * reenviados como estão: o servidor lê a ausência do tipo como `PREFEITURA` e a
 * da agência como "não", e renomear uma câmara a transformava em prefeitura.
 *
 * <p>O limite só vai quando pedido: o servidor recusa (403) o campo vindo de quem
 * não administra a plataforma — e o coordenador também renomeia a entidade.
 */
export async function atualizarEntidade(
  id: string,
  patch: { nome?: string; limiteUsuarios?: number },
): Promise<Tenant> {
  const atual = await requisicaoProtegida<BackendOrganization>(`/organizations/${id}`)
  const organization = await requisicaoProtegida<BackendOrganization>(`/organizations/${id}`, {
    method: "PATCH",
    // A API troca o recurso inteiro: o que não muda é reenviado como está.
    headers: { "If-Match": ifMatch(atual.version) },
    body: JSON.stringify({
      name: patch.nome?.trim() || atual.name,
      unit: atual.unit ?? null,
      entityType: atual.entityType,
      executiveAgency: atual.executiveAgency === true,
      ...(patch.limiteUsuarios === undefined ? {} : { maxUsers: patch.limiteUsuarios }),
    }),
  })
  return tenantDa(organization)
}

export async function obterTenant(id: string): Promise<Tenant> {
  const organizationPromise = requisicaoProtegida<BackendOrganization>(`/organizations/${id}`)
  const departmentsPromise = requisicaoProtegida<BackendDepartment[]>(`/organizations/${id}/departments`)
  const [organization, departments] = await Promise.all([organizationPromise, departmentsPromise])
  return tenantDa(organization, departments.filter((item) => item.active).map(secretariaDa))
}

/**
 * A ficha da secretaria, como a tela de Secretarias a edita (ADR-044 do back-end).
 *
 * @param cpfDoSecretario o CPF digitado agora. Ausente, o servidor mantém o que
 *                        está guardado — a tela só o tem mascarado e não tem como
 *                        reenviá-lo; vazio, remove
 */
export interface FichaParaSalvar {
  email: string
  endereco: string
  ug: string
  secretario: string
  cpfDoSecretario?: string
  decretoDeNomeacao: string
}

/** O nome e a ficha, gravados juntos: a tela cadastra e edita os dois no mesmo formulário. */
export interface SecretariaParaSalvar {
  nome: string
  ficha: FichaParaSalvar
}

function detalhesDa(ficha: FichaParaSalvar) {
  return {
    institutionalEmail: ficha.email.trim() || null,
    address: ficha.endereco.trim() || null,
    managementUnit: ficha.ug.trim() || null,
    secretaryName: ficha.secretario.trim() || null,
    secretaryCpf: ficha.cpfDoSecretario,
    secretaryAppointment: ficha.decretoDeNomeacao.trim() || null,
  }
}

/** Cria a secretaria já com a ficha — quem cadastra não precisa voltar a ela para completar o DFD. */
export async function criarDepartamento(organizationId: string, secretaria: SecretariaParaSalvar): Promise<Secretaria> {
  const department = await requisicaoProtegida<BackendDepartment>(`/organizations/${organizationId}/departments`, {
    method: "POST",
    body: JSON.stringify({ name: secretaria.nome.trim(), acronym: "", details: detalhesDa(secretaria.ficha) }),
  })
  return secretariaDa(department)
}

/**
 * Grava o nome e a ficha da secretaria numa requisição só.
 *
 * <p>A sigla é reenviada como está: a tela não a edita, e a API troca o recurso
 * inteiro — omiti-la apagaria de passagem um campo que ninguém pediu para mudar.
 *
 * <p>A versão vem da listagem porque não há GET de uma secretaria só; é o mesmo
 * caminho da desativação, e é ele que carrega o `If-Match` que impede
 * sobrescrever a edição de outra pessoa.
 */
export async function atualizarDepartamento(
  organizationId: string,
  departmentId: string,
  secretaria: SecretariaParaSalvar,
): Promise<Secretaria> {
  const atual = await departamentoDa(organizationId, departmentId)
  const department = await requisicaoProtegida<BackendDepartment>(
    `/organizations/${organizationId}/departments/${departmentId}`,
    {
      method: "PATCH",
      headers: { "If-Match": ifMatch(atual.version) },
      body: JSON.stringify({
        name: secretaria.nome.trim(),
        acronym: atual.acronym ?? "",
        details: detalhesDa(secretaria.ficha),
      }),
    },
  )
  return secretariaDa(department)
}

/** A secretaria dentro da organização — o escopo é o que impede alcançar a de outro órgão. */
async function departamentoDa(organizationId: string, departmentId: string): Promise<BackendDepartment> {
  const departments = await requisicaoProtegida<BackendDepartment[]>(
    `/organizations/${organizationId}/departments`,
  )
  const department = departments.find((item) => item.id === departmentId)
  if (!department) throw new Error("Secretaria não encontrada.")
  return department
}

export async function desativarDepartamento(organizationId: string, departmentId: string): Promise<void> {
  const department = await departamentoDa(organizationId, departmentId)
  await requisicaoProtegida<void>(`/organizations/${organizationId}/departments/${departmentId}/deactivate`, {
    method: "POST",
    headers: { "If-Match": ifMatch(department.version) },
    body: JSON.stringify({ reason: "Desativado pela administração da organização." }),
  })
}

/**
 * @param busca trecho de nome ou matrícula; o servidor filtra antes de devolver
 */
export async function listarUsuarios(organizationId?: string, busca?: string): Promise<Usuario[]> {
  const parametros = new URLSearchParams()
  if (organizationId) parametros.set("organizationId", organizationId)
  if (busca != null && busca.trim() !== "") parametros.set("search", busca.trim())
  const query = parametros.size > 0 ? `?${parametros}` : ""
  const users = await requisicaoProtegida<BackendUser[]>(`/users${query}`)
  return users.map(usuarioDa)
}

/**
 * Cadastra o servidor. A senha é sorteada pelo servidor, não escolhida aqui.
 *
 * <p>Volta **uma vez**, para ser entregue a quem foi cadastrado, e o primeiro
 * acesso obriga a troca. Quem cadastra escolher a senha significaria saber a
 * senha de outra pessoa — e poder agir como ela.
 */
export async function criarUsuario(
  input: NovoUsuarioInput,
): Promise<{ usuario: Usuario; senhaProvisoria: string }> {
  const profileAccess = perfilBackend(input.perfilAcesso)
  const user = await requisicaoProtegida<BackendUser>("/users", {
    method: "POST",
    body: JSON.stringify({
      name: input.nome.trim(),
      cpf: input.cpf,
      email: input.email.trim(),
      jobTitle: input.cargo.trim() || null,
      registrationNumber: input.matricula?.trim() || null,
      appointmentDecree: input.decretoNomeacao?.trim() || null,
      profileAccess,
      organizationId: input.perfilAcesso === "admin_geral" ? null : input.entidadeId,
      departmentId: input.perfilAcesso === "admin_geral" ? null : input.departamentoId ?? null,
    }),
  })
  if (!user.provisionalPassword) {
    // Sem ela não há como entregar o acesso, e o cadastro já foi gravado: dizer
    // isso é melhor que devolver um cadastro que ninguém consegue usar.
    throw new Error(
      "O servidor foi cadastrado, mas a senha provisória não veio na resposta. " +
        "Use a recuperação de senha para liberar o primeiro acesso.",
    )
  }
  return { usuario: usuarioDa(user), senhaProvisoria: user.provisionalPassword }
}


/**
 * Edita o servidor no cadastro.
 *
 * <p>A versão é relida do próprio recurso, como na desativação: o `If-Match` é o
 * que impede duas edições simultâneas de se sobrescreverem em silêncio, e a
 * lista da tela não carrega a versão de cada usuário.
 *
 * <p>A API troca o recurso inteiro, então o que não muda é reenviado como está —
 * um PATCH que omitisse o e-mail o apagaria.
 */
export async function atualizarUsuario(input: {
  id: string
  nome?: string
  email?: string
  cargo?: string
  matricula?: string
  decretoNomeacao?: string
  perfilAcesso?: PerfilAcesso
  entidadeId?: string | null
  secretaria?: string
}): Promise<Usuario> {
  const atual = await requisicaoProtegida<BackendUser>(`/users/${input.id}`)
  if (atual.version == null) throw new Error("Não foi possível identificar a versão atual do usuário.")
  const perfil = input.perfilAcesso ?? perfis[atual.profileAccess]
  const lotacao = lotacaoDe(atual)
  const user = await requisicaoProtegida<BackendUser>(`/users/${input.id}`, {
    method: "PATCH",
    headers: { "If-Match": ifMatch(atual.version) },
    body: JSON.stringify({
      name: input.nome ?? atual.name,
      email: input.email ?? atual.email,
      jobTitle: input.cargo ?? atual.jobTitle ?? null,
      registrationNumber: input.matricula ?? atual.registrationNumber ?? null,
      appointmentDecree: input.decretoNomeacao ?? atual.appointmentDecree ?? null,
      profileAccess: perfilBackend(perfil),
      organizationId:
        perfil === "admin_geral" ? null : input.entidadeId ?? lotacao?.organizationId ?? null,
      departmentId:
        perfil === "admin_geral" ? null : input.secretaria ?? lotacao?.departmentId ?? null,
    }),
  })
  return usuarioDa(user)
}

export async function desativarUsuario(id: string): Promise<void> {
  const user = await requisicaoProtegida<BackendUser>(`/users/${id}`)
  if (user.version == null) throw new Error("Não foi possível identificar a versão atual do usuário.")
  await requisicaoProtegida<void>(`/users/${id}/deactivate`, {
    method: "POST",
    headers: { "If-Match": ifMatch(user.version) },
    body: JSON.stringify({ reason: "Desativado pela administração." }),
  })
}

/** Comando administrativo explícito; a confirmação já foi feita pela tela. */
export async function transferirUsuario(input: {
  userId: string
  sourceOrganizationId: TransferUserOrganizationRequest["sourceOrganizationId"]
  destinationOrganizationId: TransferUserOrganizationRequest["destinationOrganizationId"]
  destinationDepartmentId?: TransferUserOrganizationRequest["destinationDepartmentId"] | null
  reason: string
}): Promise<Usuario> {
  const user = await requisicaoProtegida<BackendUser>(`/users/${input.userId}/organization-transfer`, {
    method: "POST",
    body: JSON.stringify({
      sourceOrganizationId: input.sourceOrganizationId,
      destinationOrganizationId: input.destinationOrganizationId,
      destinationDepartmentId: input.destinationDepartmentId ?? null,
      reason: input.reason.trim(),
      confirmed: true,
    }),
  })
  return usuarioDa(user)
}

/**
 * A administração devolve o acesso de quem perdeu a senha.
 *
 * <p>A senha volta **uma vez**, como no cadastro, e a pessoa retorna ao estado
 * de primeiro acesso: as sessões abertas dela caem e o aviso de troca reaparece
 * (ADR-022). Quem redefine precisa entregar a senha — não há segunda chance de
 * lê-la.
 */
export async function redefinirSenhaDeUsuario(id: string): Promise<string> {
  const resposta = await requisicaoProtegida<{ provisionalPassword?: string }>(
    `/users/${id}/password-reset`,
    { method: "POST" },
  )
  if (!resposta.provisionalPassword) {
    // A senha já foi trocada no servidor a esta altura: dizer isso é melhor do
    // que deixar a pessoa achar que nada aconteceu e tentar de novo.
    throw new Error(
      "A senha nova não apareceu. Redefina de novo.",
    )
  }
  return resposta.provisionalPassword
}

/**
 * O CPF inteiro de um servidor.
 *
 * <p>A listagem mascara de propósito, e revelar é um pedido à parte: fica
 * registrado na trilha quem revelou, de quem e quando (ADR-023). Não existe
 * caminho que devolva a coluna inteira em claro.
 */
export async function revelarCpf(id: string): Promise<string> {
  const resposta = await requisicaoProtegida<{ cpf?: string }>(`/users/${id}/cpf`)
  if (!resposta.cpf) {
    throw new Error("O servidor não devolveu o CPF.")
  }
  return resposta.cpf
}

/* ── Timbre do órgão (ADR-026) ─────────────────────────────────────────────── */

export interface Timbre {
  temBrasao: boolean
  cabecalho: string
  rodape: string
  /** Sobe a cada alteração; é o que o arquivo gerado registra. */
  versao: number
}

/** Os formatos que o DOCX e o PDF embutem sem conversão. */
export const FORMATOS_DE_BRASAO = "image/png,image/jpeg"

/** 512 KB, o mesmo teto da foto de perfil. */
export const TAMANHO_MAXIMO_DO_BRASAO = 512 * 1024

interface TimbreBackend {
  hasLogo?: boolean
  headerText?: string
  footerText?: string
  version?: number
}

function timbreDe(resposta: TimbreBackend): Timbre {
  return {
    temBrasao: resposta.hasLogo ?? false,
    cabecalho: resposta.headerText ?? "",
    rodape: resposta.footerText ?? "",
    versao: resposta.version ?? 1,
  }
}

export async function obterTimbre(organizationId: string): Promise<Timbre> {
  return timbreDe(
    await requisicaoProtegida<TimbreBackend>(`/organizations/${organizationId}/letterhead`),
  )
}

export async function salvarTextosDoTimbre(
  organizationId: string,
  cabecalho: string,
  rodape: string,
): Promise<Timbre> {
  return timbreDe(
    await requisicaoProtegida<TimbreBackend>(`/organizations/${organizationId}/letterhead`, {
      method: "PUT",
      body: JSON.stringify({ headerText: cabecalho, footerText: rodape }),
    }),
  )
}

export async function enviarBrasao(organizationId: string, arquivo: File): Promise<Timbre> {
  const corpo = new FormData()
  corpo.append("file", arquivo)
  return timbreDe(
    await requisicaoProtegida<TimbreBackend>(`/organizations/${organizationId}/letterhead/logo`, {
      method: "PUT",
      body: corpo,
    }),
  )
}

export async function removerBrasao(organizationId: string): Promise<Timbre> {
  return timbreDe(
    await requisicaoProtegida<TimbreBackend>(`/organizations/${organizationId}/letterhead/logo`, {
      method: "DELETE",
    }),
  )
}

/** @returns os bytes do brasão, ou `null` quando o órgão não cadastrou um */
export async function obterBrasao(organizationId: string): Promise<Blob | null> {
  return imagemProtegida(`/organizations/${organizationId}/letterhead/logo`)
}

/**
 * Um servidor do órgão, como pode ser indicado responsável pela elaboração
 * (ADR-045 do back-end). O CPF vem sempre mascarado: o inteiro é lido do
 * cadastro pelo servidor na hora de concluir, e não passa pela tela.
 */
export interface ServidorDoOrgao {
  id: string
  nome: string
  cargo: string | null
  matricula: string | null
  /** Mascarado: `***.456.789-**`. */
  cpf: string
}

/** Os colegas de quem está logado — ativos, com CPF no cadastro, sem ele mesmo. */
export async function listarServidoresDoOrgao(): Promise<ServidorDoOrgao[]> {
  const servidores = await requisicaoProtegida<components["schemas"]["StaffMemberResponse"][]>("/staff")
  return servidores.map((s) => ({
    id: s.id,
    nome: s.name,
    cargo: s.jobTitle ?? null,
    matricula: s.registrationNumber ?? null,
    cpf: s.cpf,
  }))
}
