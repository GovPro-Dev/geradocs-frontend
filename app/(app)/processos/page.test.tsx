import { beforeEach, describe, expect, it, vi } from "vitest"

import type { ListaProcessosParams, Paginado } from "@/lib/api/client"
import { renderizar, screen, userEvent, waitFor, within } from "@/lib/teste/renderizar"
import type { EstatisticasDashboard, Processo } from "@/lib/types"

import Processos from "./page"

/**
 * Processos: o dashboard e a lista numa tela só (§163).
 *
 * <p>A ordem é a do servidor, a da movimentação mais recente, com qualquer busca
 * ou filtro: a tela não reordena, só repassa o que a pessoa pediu.
 */
const api = vi.hoisted(() => ({
  getProcessos: vi.fn(),
  getEstatisticas: vi.fn(),
}))

vi.mock("@/lib/api/client", async (importarOriginal) => ({
  ...(await importarOriginal<typeof import("@/lib/api/client")>()),
  getProcessos: api.getProcessos,
  getEstatisticas: api.getEstatisticas,
}))

const push = vi.fn()
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }))

const processo = (extra: Partial<Processo>) =>
  ({
    id: "p1",
    numero: "PROC-2026-000022",
    objeto: "Aquisição de material de limpeza",
    secretaria: "Secretaria de Administração",
    status: "em_elaboracao",
    modalidade: "Pregão Eletrônico",
    valorEstimado: 96318,
    responsavel: "Ana Paula Ribeiro",
    ultimaMovimentacaoEm: "2026-12-14T20:32:00Z",
    obrigatorios: { total: 3, concluidos: 1 },
    opcionais: { total: 3, concluidos: 0 },
    ...extra,
  }) as Processo

const pagina = (itens: Processo[], total = itens.length, totalPaginas = 1): Paginado<Processo> => ({
  itens,
  total,
  pagina: 1,
  totalPaginas,
})

const estatisticas: EstatisticasDashboard = {
  processosAtivos: 1474,
  processosNovosMes: 12,
  processosEmElaboracao: 151,
  processosProntosParaEncerrar: 2,
  documentosPendentes: 30,
  documentosGerados: 122,
  documentosSemana: 4,
  etpsConcluidos: 9,
  taxaConclusao: 40,
}

const ultimoPedido = () => api.getProcessos.mock.calls.at(-1)?.[0] as ListaProcessosParams

beforeEach(() => {
  push.mockClear()
  api.getProcessos.mockReset().mockResolvedValue(pagina([processo({}), processo({ id: "p2", objeto: "Reforma da escola" })]))
  api.getEstatisticas.mockReset().mockResolvedValue(estatisticas)
})

describe("tela de processos", () => {
  it("abre com a saudação, as duas formas de abrir processo, os números e a lista", async () => {
    renderizar(<Processos />)

    expect(await screen.findByRole("heading", { level: 1, name: /, Maria$/ })).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Novo Processo" })).toHaveAttribute("href", "/processos/novo")
    expect(screen.getByRole("link", { name: "Incorporar Processo" })).toHaveAttribute("href", "/processos/incorporar")

    // Os números com separador de milhar.
    expect(await screen.findByText("1.474")).toBeInTheDocument()
    for (const rotulo of ["Processos Ativos", "Em Elaboração", "Prontos para Encerrar", "Documentos Gerados"]) {
      expect(screen.getAllByText(rotulo).length).toBeGreaterThan(0)
    }

    const lista = screen.getByRole("region", { name: "Processos de Contratação" })
    expect(await within(lista).findByRole("button", { name: "Aquisição de material de limpeza" })).toBeInTheDocument()
    expect(within(lista).getByRole("button", { name: "Reforma da escola" })).toBeInTheDocument()
    expect(screen.queryByText("Processos Recentes")).not.toBeInTheDocument()
  })

  it("não tem Filtros nem Exportar: a busca e o status ficam no cartão da lista", async () => {
    renderizar(<Processos />)
    await screen.findByRole("button", { name: "Reforma da escola" })
    expect(screen.queryByRole("button", { name: /Filtros/ })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: /Exportar/ })).not.toBeInTheDocument()
    expect(screen.getByPlaceholderText("Buscar por objeto ou número...")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Todos" })).toBeInTheDocument()
  })

  it("pede oito por página e diz que a ordem é a dos mais recentes", async () => {
    api.getProcessos.mockResolvedValue(pagina([processo({})], 1543, 193))
    renderizar(<Processos />)
    expect(await screen.findByText("Exibindo 1 de 1.543 processos, os mais recentes primeiro")).toBeInTheDocument()
    expect(ultimoPedido()).toEqual({ busca: "", status: "todos", pagina: 1, porPagina: 8 })
    // Quase duzentas páginas, e nunca um botão para cada uma.
    expect(screen.getAllByRole("button", { name: /^Página \d+$/ })).toHaveLength(6)
  })

  it("a busca e o filtro voltam à primeira página, e o servidor continua ordenando", async () => {
    api.getProcessos.mockResolvedValue(pagina([processo({})], 30, 4))
    renderizar(<Processos />)
    await userEvent.click(await screen.findByRole("button", { name: "Página 3" }))
    await waitFor(() => expect(ultimoPedido().pagina).toBe(3))

    await userEvent.click(screen.getByRole("button", { name: "Concluído" }))
    await waitFor(() => expect(ultimoPedido()).toEqual({ busca: "", status: "concluido", pagina: 1, porPagina: 8 }))

    await userEvent.click(screen.getByRole("button", { name: "Página 2" }))
    await waitFor(() => expect(ultimoPedido().pagina).toBe(2))
    await userEvent.type(screen.getByPlaceholderText("Buscar por objeto ou número..."), "x")
    await waitFor(() => expect(ultimoPedido()).toEqual({ busca: "x", status: "concluido", pagina: 1, porPagina: 8 }))
  })

  it("enquanto o filtro novo não responde, a lista anterior fica esmaecida e marcada como ocupada", async () => {
    renderizar(<Processos />)
    const area = (await screen.findByRole("table")).closest("[aria-busy]") as HTMLElement
    expect(area).toHaveAttribute("aria-busy", "false")

    let responder: (lista: Paginado<Processo>) => void = () => {}
    api.getProcessos.mockReturnValueOnce(new Promise((resolve) => (responder = resolve)))
    await userEvent.click(screen.getByRole("button", { name: "Concluído" }))
    await waitFor(() => expect(area).toHaveAttribute("aria-busy", "true"))
    expect(area).toHaveClass("opacity-50")

    responder(pagina([processo({ objeto: "Processo já encerrado" })]))
    expect(await screen.findByRole("button", { name: "Processo já encerrado" })).toBeInTheDocument()
    expect(area).toHaveAttribute("aria-busy", "false")
  })

  it("sem processo nenhum, convida a abrir; com busca sem resultado, diz que não achou", async () => {
    api.getProcessos.mockResolvedValue(pagina([]))
    renderizar(<Processos />)
    expect(await screen.findByText("Nenhum processo aberto ainda")).toBeInTheDocument()
    expect(screen.queryByText(/Exibindo/)).not.toBeInTheDocument()

    await userEvent.type(screen.getByPlaceholderText("Buscar por objeto ou número..."), "inexistente")
    expect(await screen.findByText("Nenhum processo encontrado")).toBeInTheDocument()
  })

  it("a linha abre a capa do processo", async () => {
    renderizar(<Processos />)
    await userEvent.click(await screen.findByRole("button", { name: "Reforma da escola" }))
    expect(push).toHaveBeenCalledWith("/processos/detalhe?id=p2")
  })

  it("a lista que falha oferece tentar de novo, sem derrubar os números", async () => {
    api.getProcessos.mockRejectedValueOnce(new Error("fora do ar"))
    renderizar(<Processos />)
    await userEvent.click(await screen.findByRole("button", { name: /Tentar/ }))
    expect(await screen.findByRole("button", { name: "Reforma da escola" })).toBeInTheDocument()
    expect(screen.getByText("1.474")).toBeInTheDocument()
  })

  it("os números que falham oferecem tentar de novo, sem derrubar a lista", async () => {
    api.getEstatisticas.mockRejectedValueOnce(new Error("fora do ar"))
    renderizar(<Processos />)
    expect(await screen.findByRole("button", { name: "Reforma da escola" })).toBeInTheDocument()
    await userEvent.click(await screen.findByRole("button", { name: /Tentar/ }))
    expect(await screen.findByText("1.474")).toBeInTheDocument()
  })
})
