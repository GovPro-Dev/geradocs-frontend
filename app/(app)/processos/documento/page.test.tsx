import { act } from "react"
import { HttpResponse, http } from "msw"
import { beforeEach, describe, expect, it, vi } from "vitest"

import EditorDocumento from "@/app/(app)/processos/documento/page"
import { documentoApi, processoApi } from "@/lib/teste/fixtures-api"
import { urlDaApi } from "@/lib/teste/handlers"
import { clienteDeConsultas, renderizarCom, screen, userEvent, waitFor } from "@/lib/teste/renderizar"
import { servidor } from "@/lib/teste/servidor-msw"

/**
 * O editor com o processo encerrado e reaberto por outra pessoa enquanto a tela está aberta (decisão 183): em
 * leitura, mostra o que está gravado; o digitado e não salvo volta quando o processo reabre.
 */
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams({ id: processoApi.id, tipo: "etp" }),
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND")
  },
}))
vi.mock("@/components/shared/providers", async (original) => ({
  ...(await original<typeof import("@/components/shared/providers")>()),
  useToast: () => vi.fn(),
}))

const BASE = `${urlDaApi}/procurement-processes/:id`
const GRAVADO = "O texto gravado."

beforeEach(() => window.sessionStorage.clear())

async function abrirEditor() {
  let status = "DRAFT"
  const gravacoes: unknown[] = []
  const documento = {
    ...documentoApi,
    // Códigos do ETP sem painel próprio: o campo é o texto da seção, e só.
    sections: documentoApi.sections.map((secao, i) => ({
      ...secao, sectionCode: String(i + 8), title: `Seção ${i + 8}`, content: GRAVADO, resolved: true, aiSuggestions: [GRAVADO],
    })),
  }
  servidor.use(
    http.get(BASE, () =>
      HttpResponse.json({ ...processoApi, status, closedAt: status === "CLOSED" ? "2026-12-20T12:00:00Z" : null }),
    ),
    http.get(`${BASE}/documents/:tipo`, () => HttpResponse.json(documento)),
    http.put(`${BASE}/documents/:tipo/sections/:secao`, async ({ request }) => {
      gravacoes.push(await request.json())
      return HttpResponse.json(documento)
    }),
    http.get(`${BASE}/documents/:tipo/sections/:secao/ai-proposal`, () => new HttpResponse(null, { status: 204 })),
    http.get(`${BASE}/documentary-base`, () => HttpResponse.json({ documents: [], token: "vazia", acknowledgementRequired: false })),
    http.get(`${BASE}/dfds`, () => HttpResponse.json([])),
    http.get(`${BASE}/external-documents`, () => HttpResponse.json([])),
    http.get(`${BASE}/demand-consolidation`, () => HttpResponse.json({ items: [], pricedItems: [], incongruences: [] })),
  )
  const consultas = clienteDeConsultas()
  renderizarCom(consultas, <EditorDocumento />)
  const mudarPara = async (novo: "CLOSED" | "DRAFT") => {
    status = novo
    await act(() => consultas.invalidateQueries({ queryKey: ["processo"] }))
  }
  return { gravacoes, mudarPara }
}

const campo = () => screen.findByRole("textbox", { name: "Seção 8" })

describe("o processo encerrado com o editor aberto", () => {
  it("em leitura mostra o gravado, e ao reabrir devolve o digitado", async () => {
    const { gravacoes, mudarPara } = await abrirEditor()
    await userEvent.type(await campo(), " Digitado.")

    await mudarPara("CLOSED")
    expect(await screen.findByText(/O processo está encerrado/)).toBeInTheDocument()
    expect(screen.getByRole("region", { name: "Seção 8" })).toHaveTextContent(/^O texto gravado\.$/)

    await mudarPara("DRAFT")
    await waitFor(async () => expect(await campo()).toHaveValue(`${GRAVADO} Digitado.`))
    expect(gravacoes).toEqual([])
  })

  it("a sugestão da IA a conferir só aparece com o processo aberto (§188)", async () => {
    const { mudarPara } = await abrirEditor()
    expect(await screen.findByRole("region", { name: "1 Sugestão da IA para Conferir" })).toBeInTheDocument()
    await mudarPara("CLOSED")
    expect(await screen.findByText(/O processo está encerrado/)).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Conferi" })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Localizar" })).not.toBeInTheDocument()
  })

  it("o digitado volta também quando, em leitura, a pessoa passou por outra seção", async () => {
    const { gravacoes, mudarPara } = await abrirEditor()
    await userEvent.type(await campo(), " Digitado.")
    await mudarPara("CLOSED")
    await userEvent.click(await screen.findByRole("button", { name: "Próxima Seção →" }))
    expect(await screen.findByRole("heading", { name: "Seção 9", level: 2 })).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: /Seção Anterior/ }))
    expect(await screen.findByRole("region", { name: "Seção 8" })).toHaveTextContent(/^O texto gravado\.$/)

    await mudarPara("DRAFT")
    await waitFor(async () => expect(await campo()).toHaveValue(`${GRAVADO} Digitado.`))
    expect(gravacoes).toEqual([])
  })
})
