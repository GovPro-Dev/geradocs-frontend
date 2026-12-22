import { HttpResponse, http } from "msw"
import { describe, expect, it, vi } from "vitest"

import { sessaoAdmin, sessaoServidor } from "@/lib/teste/fixtures-api"
import { urlDaApi } from "@/lib/teste/handlers"
import { renderizar, screen } from "@/lib/teste/renderizar"
import { servidor } from "@/lib/teste/servidor-msw"

import Painel from "./page"

vi.mock("@/app/(app)/admin/PainelAdmin", () => ({ default: () => <p>Painel do administrador geral</p> }))

describe("painel do sistema", () => {
  it("é do administrador geral", async () => {
    servidor.use(http.get(`${urlDaApi}/me`, () => HttpResponse.json(sessaoAdmin)))
    renderizar(<Painel />)
    expect(await screen.findByText("Painel do administrador geral")).toBeInTheDocument()
  })

  it("o servidor do órgão não tem painel: a tela dele é a lista de processos (§163)", async () => {
    let respondeu = false
    servidor.use(
      http.get(`${urlDaApi}/me`, () => {
        respondeu = true
        return HttpResponse.json(sessaoServidor)
      }),
    )
    const { container } = renderizar(<Painel />)
    await vi.waitFor(() => expect(respondeu).toBe(true))
    expect(screen.queryByText("Painel do administrador geral")).not.toBeInTheDocument()
    expect(container).toBeEmptyDOMElement()
  })
})
