import { HttpResponse, http } from "msw"
import { describe, expect, it, vi } from "vitest"

import DocumentoGerado from "@/app/(app)/documentos/documento/page"
import { processoApi } from "@/lib/teste/fixtures-api"
import { urlDaApi } from "@/lib/teste/handlers"
import { renderizar, screen, userEvent } from "@/lib/teste/renderizar"
import { servidor } from "@/lib/teste/servidor-msw"

/** A página do documento: o que ela convida a fazer, com o processo aberto e encerrado (decisão 183). */
const push = vi.fn()
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
  useSearchParams: () => new URLSearchParams({ processo: processoApi.id, tipo: "etp" }),
}))
vi.mock("@/components/shared/providers", () => ({ useToast: () => vi.fn() }))

const EDITOR = `/processos/documento?id=${processoApi.id}&tipo=etp`

function abrir(status: "DRAFT" | "CLOSED", gerado: boolean) {
  servidor.use(
    http.get(`${urlDaApi}/procurement-processes/:id`, () => HttpResponse.json({ ...processoApi, status })),
    http.get(`${urlDaApi}/document-bundles`, () => HttpResponse.json([])),
    http.get(`${urlDaApi}/generated-documents`, () =>
      HttpResponse.json(
        gerado
          ? [{
              processId: processoApi.id, processNumber: processoApi.processNumber, processObject: processoApi.objectDescription,
              documentType: "ETP", documentVersion: 1, generatedAt: "2026-12-10T10:00:00Z", files: [],
            }]
          : [],
      ),
    ),
  )
  renderizar(<DocumentoGerado />)
}

describe("a página do documento", () => {
  it.each([true, false])("encerrado (gerado: %s), leva a ver as seções, sem convidar a elaborar nem revisar", async (gerado) => {
    push.mockClear()
    abrir("CLOSED", gerado)
    await userEvent.click(await screen.findByRole("button", { name: "Ver Seções" }))
    expect(push).toHaveBeenCalledExactlyOnceWith(EDITOR)
    expect(screen.queryByText(/Elaborar|elaborá-lo|Revisar|Retificar/)).not.toBeInTheDocument()
  })

  it("aberto, convida a revisar e retificar o gerado", async () => {
    abrir("DRAFT", true)
    expect(await screen.findByRole("button", { name: "Revisar Seções" })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Retificar" })).toBeInTheDocument()
  })

  it("aberto e sem versão, convida a elaborar", async () => {
    abrir("DRAFT", false)
    expect(await screen.findByRole("button", { name: "Elaborar Documento" })).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Abrir o editor para elaborá-lo" })).toHaveAttribute("href", EDITOR)
  })
})
