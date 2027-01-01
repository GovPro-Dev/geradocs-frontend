import { HttpResponse, http } from "msw"
import { beforeEach, describe, expect, it, vi } from "vitest"

import EditorDocumento from "@/app/(app)/processos/documento/page"
import { documentoApi, problema, processoApi } from "@/lib/teste/fixtures-api"
import { urlDaApi } from "@/lib/teste/handlers"
import { comPrecoDeReferencia, referenciaApi } from "@/lib/teste/preco-de-referencia"
import { renderizar, screen, userEvent, waitFor } from "@/lib/teste/renderizar"
import { servidor } from "@/lib/teste/servidor-msw"

/**
 * A seção de valor que a IA não consegue escrever porque faltam preços (decisão 212): a tela diz isso e leva à Cotação.
 * O texto recusado por outro motivo, com preços no processo, continua com a mensagem do servidor.
 */
const push = vi.hoisted(() => vi.fn())
const endereco = vi.hoisted(() => ({ tipo: "etp", secao: "" }))
const toast = vi.hoisted(() => vi.fn())
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams({ id: processoApi.id, ...endereco }),
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND")
  },
}))
vi.mock("@/components/shared/providers", async (original) => ({
  ...(await original<typeof import("@/components/shared/providers")>()),
  useToast: () => toast,
}))

const BASE = `${urlDaApi}/procurement-processes/:id`
const RECUSA = "A IA escreveu um texto que a plataforma recusou: contradizia um dado registrado no processo."

beforeEach(() => {
  window.sessionStorage.clear()
  push.mockClear()
  toast.mockClear()
  Object.assign(endereco, { tipo: "etp", secao: "" })
})

async function gerar({
  secao = "6",
  documentos = ["COTACAO", "ETP"],
  recusa = problema(502, RECUSA, "AI_GENERATED_DRAFT_REJECTED"),
}: { secao?: string; documentos?: string[]; recusa?: ReturnType<typeof problema> } = {}) {
  servidor.use(
    http.get(BASE, () => HttpResponse.json({ ...processoApi, documents: documentos })),
    http.get(`${BASE}/documents/:tipo`, () =>
      HttpResponse.json({
        ...documentoApi,
        sections: [{ ...documentoApi.sections[0], sectionCode: secao, title: "Estimativa do Valor da Contratação", content: "" }],
      }),
    ),
    http.post(`${BASE}/documents/:tipo/sections/:secao/ai-draft-with-sources`, () =>
      HttpResponse.json(recusa, { status: recusa.status }),
    ),
    http.get(`${BASE}/documents/:tipo/sections/:secao/ai-proposal`, () => new HttpResponse(null, { status: 204 })),
    http.get(`${BASE}/documentary-base`, () => HttpResponse.json({ documents: [], token: "vazia", acknowledgementRequired: false })),
    http.get(`${urlDaApi}/ai/status`, () => HttpResponse.json({ available: true })),
    http.get(`${BASE}/price-quotes`, () => HttpResponse.json([])),
    http.get(`${BASE}/dfds`, () => HttpResponse.json([])),
    http.get(`${BASE}/external-documents`, () => HttpResponse.json([])),
    http.get(`${BASE}/demand-consolidation`, () => HttpResponse.json({ items: [], pricedItems: [], incongruences: [] })),
  )
  renderizar(<EditorDocumento />)
  await userEvent.click(await screen.findByRole("button", { name: "Gerar com IA" }))
}

describe("a IA não escreve a seção de valor", () => {
  it("sem preço no processo, diz que faltam preços e leva à Cotação", async () => {
    await gerar()
    expect(await screen.findByText(/o processo ainda não tem preços/)).toBeInTheDocument()
    expect(screen.queryByText(RECUSA)).not.toBeInTheDocument()
    expect(toast).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole("button", { name: "Ir para Preços Coletados" }))
    expect(push).toHaveBeenCalledWith(`/processos/documento?id=${processoApi.id}&tipo=cotacao&secao=3`)
  })

  it("sem a Cotação no processo, leva ao processo para adicioná-la", async () => {
    await gerar({ documentos: ["ETP"] })
    await userEvent.click(await screen.findByRole("button", { name: "Adicionar a Cotação no Processo" }))
    expect(push).toHaveBeenCalledWith(`/processos/detalhe?id=${processoApi.id}`)
  })

  it("com preços no processo, mostra o motivo do servidor", async () => {
    comPrecoDeReferencia(referenciaApi())
    await gerar()
    expect(await screen.findByText(RECUSA)).toBeInTheDocument()
    expect(screen.queryByText(/ainda não tem preços/)).not.toBeInTheDocument()
  })

  it("sem conseguir ler os preços, mostra o motivo do servidor, sem supor que faltam", async () => {
    servidor.use(http.get(`${BASE}/price-reference`, () => HttpResponse.json(problema(500, "Falhou."), { status: 500 })))
    await gerar()
    expect(await screen.findByText(RECUSA)).toBeInTheDocument()
    expect(screen.queryByText(/ainda não tem preços/)).not.toBeInTheDocument()
  })

  it("em seção que não trata de valor, a recusa fica na tela e leva aos dados do processo", async () => {
    await gerar({ secao: "8" })
    expect(await screen.findByText(RECUSA)).toBeInTheDocument()
    expect(toast).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole("button", { name: "Ver Dados do Processo" }))
    expect(push).toHaveBeenCalledWith(`/processos/detalhe?id=${processoApi.id}#dados-da-contratacao`)
  })

  it("quando o serviço de IA não responde, o aviso é o de sempre", async () => {
    await gerar({ recusa: problema(503, "O serviço de IA não respondeu.", "AI_PROVIDER_FAILED") })
    await waitFor(() => expect(toast).toHaveBeenCalledWith("O serviço de IA não respondeu."))
    expect(screen.queryByText(/ainda não tem preços/)).not.toBeInTheDocument()
  })
})
