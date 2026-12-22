import { describe, expect, it } from "vitest"

import { itemAtivo, navegacao, rotaInicial, rotaPermitida } from "@/lib/auth/acesso"
import type { PerfilAcesso } from "@/lib/types"

/**
 * RBAC de rota é conveniência de interface, não segurança — quem barra de
 * verdade é o backend. Ainda assim, uma rota liberada por engano mostra à pessoa
 * uma tela que ela não deveria ver, e a tela pede dados que o servidor vai negar.
 */

const perfis: PerfilAcesso[] = ["admin_geral", "coordenador", "servidor"]

const matriz: Array<{ rota: string; permitidos: PerfilAcesso[] }> = [
  { rota: "/", permitidos: perfis },
  // O painel é do administrador geral; o do órgão virou a lista de processos (§163).
  { rota: "/painel", permitidos: ["admin_geral"] },
  { rota: "/admin", permitidos: ["admin_geral"] },
  { rota: "/admin/entidades", permitidos: ["admin_geral"] },
  { rota: "/admin/servidores", permitidos: ["admin_geral"] },
  { rota: "/configuracoes", permitidos: ["coordenador"] },
  { rota: "/configuracoes/timbre", permitidos: ["coordenador"] },
  { rota: "/configuracoes/secretarias", permitidos: ["coordenador"] },
  { rota: "/configuracoes/pca", permitidos: ["coordenador"] },
  { rota: "/configuracoes/usuarios", permitidos: ["coordenador"] },
  { rota: "/configuracoes/orgao", permitidos: ["coordenador"] },
  { rota: "/configuracoes/equipe", permitidos: ["coordenador"] },
  // O painel de prontidão é do órgão inteiro (ADR-101); o resto de Configurações, não.
  { rota: "/configuracoes/prontidao", permitidos: ["servidor", "coordenador"] },
  { rota: "/configuracoes/prontidao/", permitidos: ["servidor", "coordenador"] },
  { rota: "/processos", permitidos: ["servidor", "coordenador"] },
  { rota: "/processos/novo", permitidos: ["servidor", "coordenador"] },
  { rota: "/processos/incorporar", permitidos: ["servidor", "coordenador"] },
  { rota: "/documentos", permitidos: ["servidor", "coordenador"] },
  // Normas e modelos são especificação do órgão: só o coordenador mantém (§89).
  { rota: "/normas", permitidos: ["coordenador"] },
  { rota: "/modelos", permitidos: ["coordenador"] },
  { rota: "/perfil", permitidos: perfis },
]

describe("matriz de rotas por perfil", () => {
  for (const { rota, permitidos } of matriz) {
    for (const perfil of perfis) {
      const esperado = permitidos.includes(perfil)
      it(`${perfil} ${esperado ? "acessa" : "não acessa"} ${rota}`, () => {
        expect(rotaPermitida(perfil, rota)).toBe(esperado)
      })
    }
  }
})

describe("resolução do prefixo", () => {
  it("casa o prefixo mais específico", () => {
    // "/admin/entidades" precisa cair na regra de "/admin", não numa mais
    // genérica que a preceda na lista.
    expect(rotaPermitida("coordenador", "/admin/entidades")).toBe(false)
    expect(rotaPermitida("admin_geral", "/admin/entidades")).toBe(true)
  })

  it("não confunde rota que apenas começa com o mesmo texto", () => {
    // "/processos-antigos" não é filha de "/processos": sem a barra, o prefixo
    // liberaria uma rota que ninguém declarou.
    expect(rotaPermitida("admin_geral", "/processos-antigos")).toBe(true)
  })

  it("libera rota não declarada", () => {
    expect(rotaPermitida("servidor", "/rota-nova")).toBe(true)
  })
})

describe("navegação por perfil", () => {
  const hrefs = (perfil: PerfilAcesso) => navegacao(perfil).map((item) => item.href)

  it("o administrador geral não vê processos nem documentos", () => {
    expect(hrefs("admin_geral")).toEqual(["/painel", "/admin/entidades", "/admin/servidores"])
  })

  it("o coordenador tem seis entradas, numa lista só: o trabalho, o que ele mantém e a conferência (§163)", () => {
    expect(navegacao("coordenador").map((item) => item.label)).toEqual([
      "Processos",
      "Documentos",
      "PCA",
      "Padrões do Órgão",
      "Equipe",
      "Prontidão do Órgão",
    ])
    expect(hrefs("coordenador")).toEqual([
      "/processos",
      "/documentos",
      "/configuracoes/pca",
      "/configuracoes/orgao",
      "/configuracoes/equipe",
      "/configuracoes/prontidao",
    ])
  })

  it("o servidor vê o trabalho e a prontidão do órgão, sem o que só o coordenador mantém", () => {
    expect(hrefs("servidor")).toEqual(["/processos", "/documentos", "/configuracoes/prontidao"])
  })

  it("o painel do órgão saiu do menu: a primeira tela é a lista de processos (§163)", () => {
    expect(hrefs("coordenador")).not.toContain("/painel")
    expect(hrefs("servidor")).not.toContain("/painel")
  })

  it("todo item do menu aponta para rota que o perfil pode acessar", () => {
    // Menu que oferece rota bloqueada leva a pessoa a um redirecionamento sem
    // explicação.
    for (const perfil of perfis) {
      for (const item of navegacao(perfil)) {
        expect(rotaPermitida(perfil, item.href), `${perfil} em ${item.href}`).toBe(true)
      }
    }
  })
})

describe("rota inicial", () => {
  it("o administrador geral entra no painel do sistema; o órgão, na lista de processos", () => {
    expect(rotaInicial("admin_geral")).toBe("/painel")
    expect(rotaInicial("coordenador")).toBe("/processos")
    expect(rotaInicial("servidor")).toBe("/processos")
  })

  it("a rota inicial de cada perfil é uma rota que ele pode acessar", () => {
    // É para onde a guarda manda quem foi barrado: se fosse barrada também, a
    // pessoa ficaria num laço de redirecionamento.
    for (const perfil of perfis) {
      expect(rotaPermitida(perfil, rotaInicial(perfil))).toBe(true)
    }
  })
})

describe("item ativo do menu", () => {
  it("a própria rota e as telas dentro dela", () => {
    expect(itemAtivo({ href: "/processos" }, "/processos")).toBe(true)
    expect(itemAtivo({ href: "/processos" }, "/processos/novo")).toBe(true)
    expect(itemAtivo({ href: "/processos" }, "/documentos")).toBe(false)
  })

  it("não acende por rota que só começa com o mesmo texto", () => {
    expect(itemAtivo({ href: "/configuracoes/orgao" }, "/configuracoes/orgao-antigo")).toBe(false)
  })
})
