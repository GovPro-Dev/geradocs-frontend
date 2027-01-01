import { HttpResponse, http } from "msw"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { urlDaApi } from "@/lib/teste/handlers"
import { renderizar, screen, userEvent, within } from "@/lib/teste/renderizar"
import { servidor } from "@/lib/teste/servidor-msw"

import Documentos from "./ClientPage"

const endereco = vi.hoisted(() => ({ consulta: "" }))

vi.mock("next/navigation", () => ({
  usePathname: () => "/documentos",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(endereco.consulta),
}))

/** Trinta processos com três documentos cada: noventa, do mais novo para o mais antigo. */
const acervo = Array.from({ length: 30 }, (_, processo) =>
  ["ETP", "TR", "CONTRATO"].map((documentType) => ({
    processId: `p-${processo + 1}`,
    processNumber: `PROC-${String(processo + 1).padStart(3, "0")}`,
    processObject: processo === 29 ? "Merenda escolar" : `Objeto ${processo + 1}`,
    documentType,
    documentVersion: 1,
    generatedAt: new Date(Date.UTC(2026, 10, 30 - processo, 12)).toISOString(),
    files: [],
  })),
).flat()

beforeEach(() => {
  endereco.consulta = ""
  Element.prototype.scrollIntoView = vi.fn()
  servidor.use(
    http.get(`${urlDaApi}/generated-documents`, () => HttpResponse.json(acervo)),
    http.get(`${urlDaApi}/generated-documents/summary`, () =>
      HttpResponse.json({ total: 90, thisMonth: 3, lastSevenDays: 2, storageBytes: 0, finishedEtps: 30 }),
    ),
    http.get(`${urlDaApi}/document-bundles`, () => HttpResponse.json([])),
  )
})

const processos = () => screen.getAllByRole("article").map((cartao) => within(cartao).getByText(/^PROC-/).textContent)

describe("documentos gerados, de vinte em vinte (§220)", () => {
  it("por processo, mostra processos inteiros até vinte documentos, e a página seguinte continua", async () => {
    renderizar(<Documentos />)
    expect(await screen.findByText("Exibindo 18 de 90 documentos")).toBeInTheDocument()
    expect(processos()).toEqual(["PROC-001", "PROC-002", "PROC-003", "PROC-004", "PROC-005", "PROC-006"])
    await userEvent.click(screen.getByRole("button", { name: /Próxima/ }))
    expect(processos()[0]).toBe("PROC-007")
  })

  it("a busca vale para todos e começa da primeira página; sem ela, volta à página em que se estava", async () => {
    renderizar(<Documentos />)
    await screen.findByText("Exibindo 18 de 90 documentos")
    await userEvent.click(screen.getByRole("button", { name: /Próxima/ }))
    await userEvent.type(screen.getByRole("textbox", { name: "Buscar por processo" }), "merenda")
    expect(processos()).toEqual(["PROC-030"])
    expect(screen.queryByText(/^Exibindo/)).not.toBeInTheDocument()
    await userEvent.clear(screen.getByRole("textbox", { name: "Buscar por processo" }))
    expect(processos()[0]).toBe("PROC-007")
  })

  it("todos os arquivos: vinte linhas por página, e a última com o que sobra", async () => {
    endereco.consulta = "visao=arquivos"
    renderizar(<Documentos />)
    expect(await screen.findByText("Exibindo 20 de 90 documentos")).toBeInTheDocument()
    expect(screen.getAllByRole("row")).toHaveLength(21)
    for (let i = 0; i < 4; i++) await userEvent.click(screen.getByRole("button", { name: /Próxima/ }))
    expect(screen.getByText("Exibindo 10 de 90 documentos")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: /Próxima/ })).toHaveAttribute("aria-disabled", "true")
  })

  it("o filtro do endereço vale sobre o acervo inteiro", async () => {
    endereco.consulta = "processo=p-25"
    renderizar(<Documentos />)
    await screen.findByRole("article")
    expect(processos()).toEqual(["PROC-025"])
  })
})
