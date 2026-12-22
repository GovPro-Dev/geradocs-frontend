import { useState } from "react"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { useRascunhoLocal } from "@/lib/navegador/rascunho-local"
import { sessaoServidor } from "@/lib/teste/fixtures-api"
import { act, renderizar, screen, waitFor } from "@/lib/teste/renderizar"

/**
 * O ouvinte que a guarda registra no cliente de autenticação, capturado para o
 * teste disparar a queda da sessão sem esperar 10h.
 */
const expiracao = vi.hoisted(() => ({ ouvinte: null as (() => void) | null, cancelado: false }))

vi.mock("@/lib/api/client", async (importarOriginal) => {
  const real = await importarOriginal<typeof import("@/lib/api/client")>()
  return {
    ...real,
    aoExpirarSessao: (ouvinte: () => void) => {
      expiracao.ouvinte = ouvinte
      return () => {
        expiracao.cancelado = true
      }
    },
  }
})

const replace = vi.fn()
const rota = vi.hoisted(() => ({ atual: "/processos" }))
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace }),
  usePathname: () => rota.atual,
}))

async function importarGuarda() {
  const { default: GuardaSessao } = await import("./GuardaSessao")
  return GuardaSessao
}

describe("GuardaSessao: sessão que cai com a tela aberta", () => {
  beforeEach(() => {
    replace.mockClear()
    rota.atual = "/processos"
    expiracao.ouvinte = null
    expiracao.cancelado = false
  })

  it("quem não pode ver a rota vai para a primeira tela do seu perfil (§163)", async () => {
    // O painel é do administrador geral: o servidor que chega pelo endereço
    // antigo do dashboard cai na lista de processos.
    rota.atual = "/painel"
    const GuardaSessao = await importarGuarda()
    renderizar(
      <GuardaSessao>
        <p>Conteúdo do painel</p>
      </GuardaSessao>,
    )
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/processos"))
    expect(screen.queryByText("Conteúdo do painel")).not.toBeInTheDocument()
  })

  it("leva ao login quando a sessão expira, em vez de deixar a tela falhando", async () => {
    const GuardaSessao = await importarGuarda()
    renderizar(
      <GuardaSessao>
        <p>Conteúdo do painel</p>
      </GuardaSessao>,
    )
    expect(await screen.findByText("Conteúdo do painel")).toBeInTheDocument()
    expect(replace).not.toHaveBeenCalled()

    act(() => expiracao.ouvinte?.())

    await waitFor(() => expect(replace).toHaveBeenCalledWith("/login"))
    expect(screen.queryByText("Conteúdo do painel")).not.toBeInTheDocument()
  })

  it("para de ouvir ao sair da área logada", async () => {
    const GuardaSessao = await importarGuarda()
    const { unmount } = renderizar(
      <GuardaSessao>
        <p>Conteúdo do painel</p>
      </GuardaSessao>,
    )
    await screen.findByText("Conteúdo do painel")

    unmount()

    expect(expiracao.cancelado).toBe(true)
  })
})

/** Uma tela com um campo, que recoloca o rascunho da aba como as de verdade. */
function TelaComCampo() {
  const [nota, setNota] = useState({ texto: "" })
  const { recuperado } = useRascunhoLocal("nota:1", nota, { texto: "" }, setNota)
  return <p>{recuperado ? `Recuperado: ${nota.texto}` : "Campo vazio"}</p>
}

function guardarRascunhoDe(dono: string) {
  window.sessionStorage.setItem("geradocs:rascunhos-de", dono)
  window.sessionStorage.setItem(
    "geradocs:rascunho:nota:1",
    JSON.stringify({ base: JSON.stringify({ texto: "" }), valores: { texto: "o que ficou por salvar" } }),
  )
}

describe("GuardaSessao: rascunhos da aba (decisão 150)", () => {
  it("a mesma pessoa encontra o que digitou e não salvou", async () => {
    guardarRascunhoDe(sessaoServidor.user.id)
    const GuardaSessao = await importarGuarda()
    renderizar(
      <GuardaSessao>
        <TelaComCampo />
      </GuardaSessao>,
    )
    expect(await screen.findByText("Recuperado: o que ficou por salvar")).toBeInTheDocument()
  })

  it("outra pessoa na mesma aba não vê o rascunho de quem saiu", async () => {
    guardarRascunhoDe("outra-pessoa")
    const GuardaSessao = await importarGuarda()
    renderizar(
      <GuardaSessao>
        <TelaComCampo />
      </GuardaSessao>,
    )
    expect(await screen.findByText("Campo vazio")).toBeInTheDocument()
    expect(window.sessionStorage.getItem("geradocs:rascunho:nota:1")).toBeNull()
    expect(window.sessionStorage.getItem("geradocs:rascunhos-de")).toBe(sessaoServidor.user.id)
  })
})
