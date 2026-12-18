import { HttpResponse, http } from "msw"
import { describe, expect, it, vi } from "vitest"

import { JuntadasExportadas } from "@/components/documentos/juntadas-exportadas"
import type { Juntada } from "@/lib/api/generation-client"
import { urlDaApi } from "@/lib/teste/handlers"
import { renderizar, screen, userEvent, waitFor } from "@/lib/teste/renderizar"
import { servidor } from "@/lib/teste/servidor-msw"

const aviso = vi.fn()
vi.mock("@/components/shared/providers", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/shared/providers")>()),
  useToast: () => aviso,
}))

/** As juntadas exportadas (ADR-049), com os despachos que as abriram (ADR-120). */
const JUNTADA: Juntada = {
  id: "j-1",
  processoId: "p-1",
  processoNumero: "PROC-2026-000001",
  formato: "PDF",
  nomeDoArquivo: "PROC-2026-000001-JUNTADA-DESPACHO-v2-ETP-v1.pdf",
  exportadaEm: "2026-12-16T10:00:00Z",
  exportadaPor: "Maria Costa",
  despachos: [{ manifestacaoId: "m-1", rotulo: "Parecer jurídico nº 471/2025 · Procuradoria", versao: 2 }],
  itens: [{ tipo: "ETP", versao: 1 }],
}

describe("juntadas exportadas", () => {
  it("sem nenhuma, diz o vazio", () => {
    renderizar(<JuntadasExportadas juntadas={[]} vazio="Nenhuma juntada exportada." />)

    expect(screen.getByText("Nenhuma juntada exportada.")).toBeInTheDocument()
  })

  it("mostra o despacho que abriu a juntada e baixa de novo com o nome do servidor", async () => {
    servidor.use(
      http.get(`${urlDaApi}/document-bundles/:id/file`, () =>
        HttpResponse.arrayBuffer(new TextEncoder().encode("%PDF").buffer as ArrayBuffer, {
          headers: { "Content-Disposition": `attachment; filename="${JUNTADA.nomeDoArquivo}"` },
        }),
      ),
    )
    const criar = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:juntada")
    const revogar = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {})
    renderizar(<JuntadasExportadas juntadas={[JUNTADA]} vazio="" />)

    expect(screen.getByText("Despacho de Resposta v2 · Parecer jurídico nº 471/2025 · Procuradoria")).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: `Baixar de novo ${JUNTADA.nomeDoArquivo}` }))

    await waitFor(() => expect(revogar).toHaveBeenCalledWith("blob:juntada"))
    criar.mockRestore()
    revogar.mockRestore()
  })

  it("o erro do servidor vira aviso", async () => {
    servidor.use(
      http.get(`${urlDaApi}/document-bundles/:id/file`, () =>
        HttpResponse.json({ detail: "O PDF de 1. Edital não pôde ser lido." }, { status: 400 }),
      ),
    )
    renderizar(<JuntadasExportadas juntadas={[{ ...JUNTADA, despachos: [] }]} vazio="" />)

    expect(screen.queryByText(/Despacho de Resposta v/)).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: /Baixar de novo/ }))

    await waitFor(() => expect(aviso).toHaveBeenCalledWith("O PDF de 1. Edital não pôde ser lido."))
    await waitFor(() => expect(screen.getByRole("button", { name: /Baixar de novo/ })).toBeEnabled())
  })
})
