import { HttpResponse, http } from "msw"
import { beforeEach, describe, expect, it, vi } from "vitest"

import ManifestacoesPage from "@/app/(app)/processos/manifestacoes/page"
import { processoApi } from "@/lib/teste/fixtures-api"
import { urlDaApi } from "@/lib/teste/handlers"
import { cleanup, renderizar, screen, userEvent, waitFor, within } from "@/lib/teste/renderizar"
import { servidor } from "@/lib/teste/servidor-msw"

/**
 * A página das manifestações (ADR-111 do back-end): a lista à esquerda, a
 * aberta à direita pela URL, as excluídas recolhidas e o processo encerrado
 * só para leitura.
 */
const replace = vi.fn()
let consulta = new URLSearchParams()
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace }),
  useSearchParams: () => consulta,
}))
const toast = vi.fn()
vi.mock("@/components/shared/providers", async (original) => ({
  ...(await original<typeof import("@/components/shared/providers")>()),
  useToast: () => toast,
}))

beforeEach(() => {
  replace.mockClear()
  toast.mockClear()
})

const PROCESSO = processoApi.id
const BASE = `${urlDaApi}/procurement-processes/${PROCESSO}`
const SHA = "0".repeat(64)

function manifestacao(id: string, extra: Record<string, unknown> = {}) {
  return {
    id,
    kind: "LEGAL_OPINION",
    kindLabel: "Parecer jurídico",
    issuer: "Procuradoria Municipal",
    issuedOn: "2025-12-01",
    label: `Parecer ${id}`,
    version: 1,
    currentFile: {
      revision: 1,
      current: true,
      fileName: `${id}.pdf`,
      mediaType: "application/pdf",
      byteSize: 1000,
      sha256: SHA,
      textAvailable: true,
      transcribed: false,
      transcribedByAi: false,
      attachedBy: "Ana Souza",
      attachedAt: "2026-12-15T13:00:00Z",
    },
    openFindings: 0,
    openConditioningFindings: 0,
    totalFindings: 0,
    createdBy: "Ana Souza",
    createdAt: "2026-12-15T13:00:00Z",
    excluded: false,
    ...extra,
  }
}

function abrir(parametros: Record<string, string>, lista: unknown[] = []) {
  consulta = new URLSearchParams(parametros)
  servidor.use(http.get(`${BASE}/manifestations`, () => HttpResponse.json(lista)))
  return renderizar(<ManifestacoesPage />)
}

describe("a página das manifestações", () => {
  it("sem manifestação, explica e oferece anexar", async () => {
    abrir({ id: PROCESSO })
    expect(await screen.findByRole("heading", { name: "Manifestações do Processo" })).toBeInTheDocument()
    expect(screen.getByText(processoApi.processNumber)).toBeInTheDocument()
    expect(screen.getByText(/Nenhuma manifestação anexada/)).toBeInTheDocument()
    expect(screen.getByRole("link", { name: /Voltar ao Processo/ })).toHaveAttribute(
      "href",
      `/processos/detalhe?id=${PROCESSO}`,
    )

    await userEvent.click(screen.getByRole("button", { name: "Anexar Manifestação" }))
    expect(screen.getByRole("heading", { name: "Anexar Manifestação" })).toBeInTheDocument()
    expect(screen.queryByText(/Nenhuma manifestação anexada/)).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Anexar Manifestação" })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Cancelar" }))
    expect(screen.queryByRole("heading", { name: "Anexar Manifestação" })).not.toBeInTheDocument()
  })

  it("sem manifestação, mostra só a data do edital; os caminhos vêm por Mais Opções", async () => {
    abrir({ id: PROCESSO })
    expect(await screen.findByRole("heading", { name: "Publicação do Edital" })).toBeInTheDocument()
    expect(await screen.findByLabelText("Edital Publicado em")).toBeInTheDocument()
    expect(screen.queryByRole("heading", { name: "Quadro do Caminho" })).not.toBeInTheDocument()
    expect(screen.queryByRole("heading", { name: "Avaliar Caminho" })).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole("button", { name: "Mais Opções" }))
    await userEvent.click(screen.getByRole("menuitem", { name: /^Ver os Caminhos do Processo/ }))
    expect(screen.getByRole("heading", { name: "Quadro do Caminho" })).toBeInTheDocument()
    expect(screen.getByRole("heading", { name: "Avaliar Caminho" })).toBeInTheDocument()
    expect(screen.queryByRole("heading", { name: "Publicação do Edital" })).not.toBeInTheDocument()
  })

  it("com a primeira manifestação os caminhos aparecem; a escolha digitada antes dela também os abre", async () => {
    abrir({ id: PROCESSO }, [manifestacao("m-1")])
    expect(await screen.findByRole("heading", { name: "Avaliar Caminho" })).toBeInTheDocument()
    expect(screen.queryByRole("heading", { name: "Publicação do Edital" })).not.toBeInTheDocument()
    cleanup()

    window.sessionStorage.setItem(
      `geradocs:rascunho:caminho:${PROCESSO}:responder`,
      JSON.stringify({ base: JSON.stringify({ nota: "" }), valores: { nota: "Rascunho" } }),
    )
    abrir({ id: PROCESSO })
    expect(await screen.findByRole("heading", { name: "Avaliar Caminho" })).toBeInTheDocument()
    window.sessionStorage.clear()
  })

  it("anexada, abre a nova pela URL", async () => {
    servidor.use(
      http.post(`${BASE}/manifestations`, () => HttpResponse.json(manifestacao("nova"), { status: 201 })),
    )
    abrir({ id: PROCESSO })
    await userEvent.click(await screen.findByRole("button", { name: "Anexar Manifestação" }))
    await userEvent.upload(
      screen.getByLabelText(/parecer ou despacho/),
      new File(["%PDF"], "p.pdf", { type: "application/pdf" }),
    )
    await userEvent.type(screen.getByLabelText(/Órgão ou Unidade Emissora/), "Procuradoria")
    await userEvent.click(screen.getByRole("button", { name: "Anexar" }))
    await waitFor(() =>
      expect(replace).toHaveBeenCalledWith(`/processos/manifestacoes?id=${PROCESSO}&m=nova`, { scroll: false }),
    )
    expect(window.sessionStorage.getItem(`geradocs:rascunho:manifestacao-nova:${PROCESSO}`)).toBeNull()
  })

  it("os dados digitados e não anexados reabrem o formulário; o arquivo se escolhe de novo (decisão 150)", async () => {
    abrir({ id: PROCESSO })
    await userEvent.click(await screen.findByRole("button", { name: "Anexar Manifestação" }))
    await userEvent.type(screen.getByLabelText(/Órgão ou Unidade Emissora/), "Procuradoria")
    cleanup()

    abrir({ id: PROCESSO })
    expect(await screen.findByRole("heading", { name: "Anexar Manifestação" })).toBeInTheDocument()
    await waitFor(() => expect(screen.getByLabelText(/Órgão ou Unidade Emissora/)).toHaveValue("Procuradoria"))
    expect(screen.getByText("Recuperamos o que você digitou aqui e não salvou.")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Anexar" })).toBeDisabled()
    await userEvent.click(screen.getByRole("button", { name: "Cancelar" }))
    expect(window.sessionStorage.getItem(`geradocs:rascunho:manifestacao-nova:${PROCESSO}`)).toBeNull()
    cleanup()

    abrir({ id: PROCESSO })
    expect(await screen.findByRole("button", { name: "Anexar Manifestação" })).toBeInTheDocument()
    expect(screen.queryByRole("heading", { name: "Anexar Manifestação" })).not.toBeInTheDocument()
  })

  it("com o processo encerrado, o rascunho da manifestação não reabre o formulário", async () => {
    window.sessionStorage.setItem(
      `geradocs:rascunho:manifestacao-nova:${PROCESSO}`,
      JSON.stringify({ base: "{}", valores: { emissor: "Procuradoria" } }),
    )
    servidor.use(http.get(`${BASE}`, () => HttpResponse.json({ ...processoApi, status: "CLOSED" })))
    abrir({ id: PROCESSO })
    expect(await screen.findByText(/O processo está encerrado\. Reabra-o/)).toBeInTheDocument()
    expect(screen.queryByRole("heading", { name: "Anexar Manifestação" })).not.toBeInTheDocument()
  })

  it("quem vem do aviso da lista chega à manifestação que tem o que responder, aberta e à vista (§163)", async () => {
    const rolar = vi.spyOn(Element.prototype, "scrollIntoView").mockImplementation(() => {})
    window.history.replaceState(null, "", `/processos/manifestacoes?id=${PROCESSO}#apontamentos`)
    const lista = [manifestacao("m-1", { totalFindings: 1 }), manifestacao("m-2", { openFindings: 2, totalFindings: 2 })]
    abrir({ id: PROCESSO }, lista)
    await waitFor(() =>
      expect(replace).toHaveBeenCalledWith(`/processos/manifestacoes?id=${PROCESSO}&m=m-2#apontamentos`, {
        scroll: false,
      }),
    )
    expect(rolar).not.toHaveBeenCalled()
    cleanup()

    // Com ela aberta, a página rola até a lista; no primeiro gesto, a âncora sai do endereço.
    window.history.replaceState(null, "", `/processos/manifestacoes?id=${PROCESSO}&m=m-2#apontamentos`)
    consulta = new URLSearchParams({ id: PROCESSO, m: "m-2" })
    renderizar(
      <main>
        <ManifestacoesPage />
      </main>,
    )
    await waitFor(() => expect(rolar).toHaveBeenCalled())
    expect(rolar.mock.contexts[0]).toBe(document.getElementById("apontamentos"))
    await userEvent.click(screen.getByRole("heading", { name: "Manifestações do Processo" }))
    expect(window.location.hash).toBe("")
    expect(window.location.search).toContain("m=m-2")
    rolar.mockRestore()
  })

  it("lista as ativas com os abertos, recolhe as excluídas e abre a escolhida", async () => {
    abrir({ id: PROCESSO }, [
      manifestacao("m-1", { openFindings: 2, openConditioningFindings: 2, totalFindings: 3 }),
      manifestacao("m-2", { totalFindings: 1, issuedOn: undefined }),
      manifestacao("m-3"),
      manifestacao("m-4", { excluded: true, openFindings: 1, openConditioningFindings: 1, totalFindings: 1 }),
    ])
    const lista = await screen.findByRole("navigation", { name: "Manifestações" })
    const primeira = within(lista).getByRole("button", { name: /Parecer m-1/ })
    expect(within(primeira).getByText("2 apontamentos a responder")).toBeInTheDocument()
    expect(within(primeira).getByText("2 são condição para seguir")).toBeInTheDocument()
    expect(within(primeira).getByText("01/12/2025 · 3 apontamentos")).toBeInTheDocument()
    const segunda = within(lista).getByRole("button", { name: /Parecer m-2/ })
    expect(within(segunda).getByText("Sem apontamento a responder")).toBeInTheDocument()
    expect(within(segunda).getByText("1 apontamento")).toBeInTheDocument()
    expect(within(within(lista).getByRole("button", { name: /Parecer m-3/ })).queryByText(/Sem apontamento a responder/)).toBeNull()
    expect(within(lista).queryByRole("button", { name: /Parecer m-4/ })).not.toBeInTheDocument()
    expect(screen.getByText(/Escolha uma manifestação/)).toBeInTheDocument()

    await userEvent.click(within(lista).getByRole("button", { name: "Excluídas (1)" }))
    const excluida = within(lista).getByRole("button", { name: /Parecer m-4/ })
    expect(within(excluida).getByText("Excluída")).toBeInTheDocument()
    expect(within(excluida).queryByText(/condição para seguir/)).not.toBeInTheDocument()
    await userEvent.click(excluida)
    expect(replace).toHaveBeenCalledWith(`/processos/manifestacoes?id=${PROCESSO}&m=m-4`, { scroll: false })
    await userEvent.click(within(lista).getByRole("button", { name: "Ocultar excluídas" }))
    expect(within(lista).queryByRole("button", { name: /Parecer m-4/ })).not.toBeInTheDocument()

    await userEvent.click(primeira)
    expect(replace).toHaveBeenCalledWith(`/processos/manifestacoes?id=${PROCESSO}&m=m-1`, { scroll: false })
  })

  it("abre a manifestação da URL com o painel e os apontamentos", async () => {
    servidor.use(
      http.get(`${BASE}/manifestations/m-1`, () =>
        HttpResponse.json({ manifestation: manifestacao("m-1"), files: [manifestacao("m-1").currentFile], findings: [] }),
      ),
      http.get(`${BASE}/manifestations/m-1/text`, () =>
        HttpResponse.json({ revision: 1, source: "EXTRACTED", text: "texto", needsTranscription: false }),
      ),
    )
    abrir({ id: PROCESSO, m: "m-1" }, [manifestacao("m-1")])
    const lista = await screen.findByRole("navigation", { name: "Manifestações" })
    expect(within(lista).getByRole("button", { name: /Parecer m-1/ })).toHaveAttribute("aria-current", "true")
    expect(await screen.findByRole("heading", { name: "Parecer m-1" })).toBeInTheDocument()
    expect(screen.getByRole("heading", { name: "Apontamentos" })).toBeInTheDocument()
    expect(await screen.findByRole("button", { name: "Novo Apontamento" })).toBeInTheDocument()
  })

  it("a manifestação aberta traz o despacho de resposta; a pendência interna, não", async () => {
    const detalhe = (id: string, extra: Record<string, unknown> = {}) =>
      HttpResponse.json({ manifestation: manifestacao(id, extra), files: [manifestacao(id).currentFile], findings: [] })
    const texto = () =>
      HttpResponse.json({ revision: 1, source: "EXTRACTED", text: "texto", needsTranscription: false })
    servidor.use(
      http.get(`${BASE}/manifestations/m-1`, () => detalhe("m-1")),
      http.get(`${BASE}/manifestations/m-1/text`, texto),
      http.get(`${BASE}/manifestations/m-9`, () => detalhe("m-9", { internal: true })),
      http.get(`${BASE}/manifestations/m-9/text`, texto),
    )
    const comum = abrir({ id: PROCESSO, m: "m-1" }, [manifestacao("m-1")])
    expect(await screen.findByRole("heading", { name: "Despacho de Resposta" })).toBeInTheDocument()
    comum.unmount()

    abrir({ id: PROCESSO, m: "m-9" }, [manifestacao("m-9", { internal: true })])
    expect(await screen.findByRole("heading", { name: "Parecer m-9" })).toBeInTheDocument()
    expect(screen.getByRole("heading", { name: "Apontamentos" })).toBeInTheDocument()
    expect(screen.queryByRole("heading", { name: "Despacho de Resposta" })).not.toBeInTheDocument()
  })

  it("a manifestação que não abre mostra o erro e tenta de novo", async () => {
    let tentativas = 0
    servidor.use(
      http.get(`${BASE}/manifestations/m-9`, () => {
        tentativas += 1
        return HttpResponse.json({ detail: "Manifestação não encontrada." }, { status: 404 })
      }),
    )
    abrir({ id: PROCESSO, m: "m-9" }, [manifestacao("m-1")])
    expect(await screen.findByText("Manifestação não encontrada.")).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: /Tentar/ }))
    await waitFor(() => expect(tentativas).toBe(2))
  })

  it("só excluídas: diz que não há ativa", async () => {
    abrir({ id: PROCESSO }, [manifestacao("m-4", { excluded: true })])
    expect(await screen.findByText("Nenhuma manifestação ativa.")).toBeInTheDocument()
  })

  it("processo encerrado: avisa e não oferece anexar nem mudar", async () => {
    servidor.use(http.get(`${BASE}`, () => HttpResponse.json({ ...processoApi, status: "CLOSED" })))
    servidor.use(
      http.get(`${BASE}/manifestations/m-1`, () =>
        HttpResponse.json({ manifestation: manifestacao("m-1"), files: [], findings: [] }),
      ),
    )
    abrir({ id: PROCESSO, m: "m-1" }, [manifestacao("m-1")])
    expect(await screen.findByText(/O processo está encerrado\. Reabra-o/)).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Anexar Manifestação" })).not.toBeInTheDocument()
    expect(await screen.findByRole("heading", { name: "Parecer m-1" })).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Corrigir Dados" })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Novo Apontamento" })).not.toBeInTheDocument()
  })

  it("o erro da lista aparece com o motivo e o caminho de volta", async () => {
    consulta = new URLSearchParams({ id: PROCESSO })
    servidor.use(
      http.get(`${BASE}/manifestations`, () =>
        HttpResponse.json({ detail: "Processo de compra não encontrado." }, { status: 404 }),
      ),
    )
    renderizar(<ManifestacoesPage />)
    expect(await screen.findByText("Processo de compra não encontrado.")).toBeInTheDocument()
    expect(screen.getByRole("link", { name: /Voltar ao Processo/ })).toBeInTheDocument()
  })
})
