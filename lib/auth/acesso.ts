/**
 * Controle de acesso por perfil (RBAC) — fonte única.
 *
 * `rotaPermitida` gate de rota (usado na guarda do shell); `navegacao` o menu
 * lateral por perfil. Ícones ficam como chaves (a Sidebar mapeia para
 * componentes), mantendo este módulo sem React.
 */

import type { PerfilAcesso } from "@/lib/types"

/**
 * O painel do sistema, do administrador geral (§126). A raiz `/` é a página da
 * GovPro, pública.
 */
export const ROTA_PAINEL = "/painel"

/** A lista de processos: a primeira tela do servidor e do coordenador (§163). */
export const ROTA_PROCESSOS = "/processos"

/** Timbre, dados do órgão, normas e modelos numa tela só (§163). */
export const ROTA_PADROES = "/configuracoes/orgao"

/** Secretarias e usuários numa tela só (§163). */
export const ROTA_EQUIPE = "/configuracoes/equipe"

/** Para onde vai quem entra, e quem é barrado pelo RBAC. */
export function rotaInicial(perfil: PerfilAcesso): string {
  return perfil === "admin_geral" ? ROTA_PAINEL : ROTA_PROCESSOS
}

/** Prefixo de rota → perfis que podem acessá-lo. Rota sem regra é liberada. */
const ACESSO_ROTA: Array<{ prefixo: string; perfis: PerfilAcesso[] }> = [
  // O painel é do administrador geral. O dashboard do órgão virou a lista de
  // processos (§163): quem chega ao endereço antigo é levado para ela.
  { prefixo: ROTA_PAINEL, perfis: ["admin_geral"] },
  { prefixo: "/admin", perfis: ["admin_geral"] },
  { prefixo: "/configuracoes", perfis: ["coordenador"] },
  // O painel de prontidão é do órgão inteiro (ADR-101): o servidor vê o que
  // falta, e quem resolve é o coordenador.
  { prefixo: "/configuracoes/prontidao", perfis: ["servidor", "coordenador"] },
  { prefixo: "/processos", perfis: ["servidor", "coordenador"] },
  { prefixo: "/documentos", perfis: ["servidor", "coordenador"] },
  // Normas e modelos são especificação técnica do órgão: quem mantém é o
  // coordenador (§89). O servidor os usa onde eles servem — o ato normativo na
  // etapa final, a minuta na escolha do modelo, os trechos na redação com IA.
  // Os dois endereços seguem válidos e levam aos Padrões do Órgão (§163).
  { prefixo: "/normas", perfis: ["coordenador"] },
  { prefixo: "/modelos", perfis: ["coordenador"] },
  { prefixo: "/perfil", perfis: ["servidor", "coordenador", "admin_geral"] },
]

/** O perfil pode acessar a rota? Casa o prefixo mais específico; raiz é liberada. */
export function rotaPermitida(perfil: PerfilAcesso, pathname: string): boolean {
  const regra = [...ACESSO_ROTA]
    .sort((a, b) => b.prefixo.length - a.prefixo.length)
    .find((r) => pathname === r.prefixo || pathname.startsWith(`${r.prefixo}/`))
  return regra ? regra.perfis.includes(perfil) : true
}

export type IconeNav =
  | "dashboard"
  | "processos"
  | "documentos"
  | "pca"
  | "padroes"
  | "equipe"
  | "entidades"
  | "servidores"
  | "prontidao"

export interface ItemNav {
  href: string
  label: string
  icone: IconeNav
}

/**
 * O menu lateral por perfil, numa lista só (§163).
 *
 * <p>Eram duas seções, "Principal" e "Configurações", com onze entradas para o
 * coordenador. O dashboard e a lista de processos viraram uma tela; timbre,
 * dados do órgão, normas e modelos, que são os padrões de cada órgão, viraram
 * outra; secretarias e usuários, que são as pessoas, uma terceira. Com seis
 * entradas, a subdivisão deixou de ajudar. Primeiro o trabalho de todo dia,
 * depois o que o coordenador mantém, e por fim a conferência disso tudo.
 */
export function navegacao(perfil: PerfilAcesso): ItemNav[] {
  if (perfil === "admin_geral") {
    return [
      { href: ROTA_PAINEL, label: "Painel do Sistema", icone: "dashboard" },
      { href: "/admin/entidades", label: "Entidades", icone: "entidades" },
      { href: "/admin/servidores", label: "Servidores", icone: "servidores" },
    ]
  }
  // O painel de prontidão (ADR-101) confere o que as telas do coordenador
  // guardam; o servidor não mantém cadastro nenhum, mas vê o que falta ao órgão.
  const prontidao: ItemNav = { href: "/configuracoes/prontidao", label: "Prontidão do Órgão", icone: "prontidao" }
  const trabalho: ItemNav[] = [
    { href: ROTA_PROCESSOS, label: "Processos", icone: "processos" },
    { href: "/documentos", label: "Documentos", icone: "documentos" },
  ]
  if (perfil === "servidor") return [...trabalho, prontidao]
  return [
    ...trabalho,
    { href: "/configuracoes/pca", label: "PCA", icone: "pca" },
    { href: ROTA_PADROES, label: "Padrões do Órgão", icone: "padroes" },
    { href: ROTA_EQUIPE, label: "Equipe", icone: "equipe" },
    prontidao,
  ]
}

/** O item do menu está ativo nesta rota: a própria, ou uma tela dentro dela. */
export function itemAtivo(item: Pick<ItemNav, "href">, pathname: string): boolean {
  return pathname === item.href || pathname.startsWith(`${item.href}/`)
}
