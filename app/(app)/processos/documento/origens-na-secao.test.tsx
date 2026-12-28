import { HttpResponse, http } from "msw"
import { beforeEach, describe, expect, it, vi } from "vitest"

import EditorDocumento from "@/app/(app)/processos/documento/page"
import { documentoApi, processoApi } from "@/lib/teste/fixtures-api"
import { urlDaApi } from "@/lib/teste/handlers"
import { clienteDeConsultas, renderizarCom, screen, userEvent, waitFor, within } from "@/lib/teste/renderizar"
import { comOrigens, origemApi, origemMudadaApi } from "@/lib/teste/reaproveitamento"
import { servidor } from "@/lib/teste/servidor-msw"

/**
 * O reaproveitamento na seção que o servidor criou e na cópia que saiu da oferta e mudou (§189): as origens aparecem,
 * a mudança pode ser trazida ou mantida, e a gravação leva de onde o texto veio.
 */
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams({ id: processoApi.id, tipo: "tr", secao: "S1" }),
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND")
  },
}))
vi.mock("@/components/shared/providers", async (original) => ({
  ...(await original<typeof import("@/components/shared/providers")>()),
  useToast: () => vi.fn(),
}))

const BASE = `${urlDaApi}/procurement-processes/:id`

beforeEach(() => window.sessionStorage.clear())

async function abrirSecaoDoServidor(conteudo: string) {
  const gravacoes: unknown[] = []
  const documento = {
    ...documentoApi,
    documentType: "TR",
    sections: [
      {
        ...documentoApi.sections[0]!,
        sectionCode: "S1",
        title: "Obrigações da Contratada",
        origin: "AD_HOC",
        content: conteudo,
        resolved: conteudo !== "",
      },
    ],
  }
  servidor.use(
    http.get(`${BASE}/documents/:tipo`, () => HttpResponse.json(documento)),
    http.put(`${BASE}/documents/:tipo/sections/:secao`, async ({ request }) => {
      gravacoes.push(await request.json())
      return HttpResponse.json(documento)
    }),
    http.get(`${BASE}/documents/:tipo/sections/:secao/ai-proposal`, () => new HttpResponse(null, { status: 204 })),
    http.get(`${BASE}/documentary-base`, () =>
      HttpResponse.json({ documents: [], token: "vazia", acknowledgementRequired: false }),
    ),
    http.get(`${BASE}/dfds`, () => HttpResponse.json([])),
    http.get(`${BASE}/external-documents`, () => HttpResponse.json([])),
    http.get(`${BASE}/demand-consolidation`, () => HttpResponse.json({ items: [], pricedItems: [], incongruences: [] })),
  )
  renderizarCom(clienteDeConsultas(), <EditorDocumento />)
  return gravacoes
}

const campo = () => screen.findByRole("textbox", { name: "Obrigações da Contratada" })

describe("as origens na seção criada pelo servidor (§189)", () => {
  it("oferece o texto do outro documento e grava de onde ele veio", async () => {
    comOrigens([origemApi({ sectionCode: "S1", sourceTitle: "Requisitos da Contratação" })])
    const gravacoes = await abrirSecaoDoServidor("")

    await userEvent.click(await screen.findByRole("button", { name: "Trazer de ETP, versão 2" }))
    expect(await campo()).toHaveValue("São 120 cadeiras.")
    await userEvent.keyboard("{Control>}s{/Control}")
    await waitFor(() => expect(gravacoes).toHaveLength(1))
    expect(gravacoes[0]).toMatchObject({ reuses: [{ documentType: "ETP", sectionCode: "1" }] })
  })

  it("a cópia que mudou fora da oferta pode ser trazida, trocando só o trecho, sem outra oferta igual", async () => {
    comOrigens([origemMudadaApi({ sectionCode: "S1" })])
    const gravacoes = await abrirSecaoDoServidor("Início.\nSão 120 cadeiras.\nFim.")

    const aviso = await screen.findByRole("region", { name: "Mudanças nas origens" })
    expect(screen.queryByRole("button", { name: "Trazer de ETP, versão 2" })).not.toBeInTheDocument()
    await userEvent.click(within(aviso).getByRole("button", { name: "Trazer de Novo" }))
    expect(await campo()).toHaveValue("Início.\nSão 200 cadeiras.\nFim.")
    await userEvent.keyboard("{Control>}s{/Control}")
    await waitFor(() => expect(gravacoes).toHaveLength(1))
    expect(gravacoes[0]).toMatchObject({ reuses: [{ documentType: "ETP", sectionCode: "1" }] })
  })

  it("ou mantida: o aviso sai e o texto fica", async () => {
    const mantidas = comOrigens([origemMudadaApi({ sectionCode: "S1" })])
    await abrirSecaoDoServidor("São 120 cadeiras.")

    await userEvent.click(await screen.findByRole("button", { name: "Manter o Texto" }))
    await waitFor(() => expect(screen.queryByRole("region", { name: "Mudanças nas origens" })).not.toBeInTheDocument())
    expect(mantidas).toEqual(["TR/S1<ETP/1"])
    expect(await campo()).toHaveValue("São 120 cadeiras.")
  })

  it("a que saiu da oferta e não mudou não mostra nada", async () => {
    comOrigens([origemApi({ sectionCode: "S1", text: null, copiedText: "São 120 cadeiras." })])
    await abrirSecaoDoServidor("São 120 cadeiras.")
    expect(await campo()).toHaveValue("São 120 cadeiras.")
    expect(screen.queryByRole("region", { name: "Mudanças nas origens" })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: /^Trazer de/ })).not.toBeInTheDocument()
  })
})
