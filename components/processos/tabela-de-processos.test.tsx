import { describe, expect, it, vi } from "vitest"

import { TabelaDeProcessos } from "@/components/processos/tabela-de-processos"
import { renderizar, screen, userEvent, within } from "@/lib/teste/renderizar"
import type { Processo } from "@/lib/types"

const OBJETO_LONGO =
  "Registro de preços para eventual aquisição de material de limpeza e higiene destinado às unidades das Secretarias Municipais de Educação, Saúde e Administração, pelo período de 12 meses"

const processo = (extra: Partial<Processo>) =>
  ({
    id: "p1",
    numero: "PROC-2026-000022",
    objeto: OBJETO_LONGO,
    secretaria: "Secretaria de Planejamento e Governança",
    status: "em_elaboracao",
    modalidade: "Pregão Eletrônico",
    valorEstimado: 96318,
    responsavel: "Ana Paula Ribeiro",
    ultimaMovimentacaoEm: "2026-12-14T20:32:00Z",
    obrigatorios: { total: 3, concluidos: 1 },
    opcionais: { total: 3, concluidos: 0 },
    ...extra,
  }) as Processo

const cabecalhos = () => screen.getAllByRole("columnheader").map((th) => th.textContent)

describe("TabelaDeProcessos", () => {
  it("seis colunas, da identidade ao tempo; a secretaria não tem coluna", () => {
    renderizar(<TabelaDeProcessos vazio="Nenhum processo aberto ainda" processos={[processo({})]} onAbrir={() => {}} />)
    expect(cabecalhos()).toEqual([
      "Processo",
      "Modalidade e Valor",
      "Status",
      "Documentos",
      "Responsável",
      "Movimentação",
    ])
  })

  it("a modalidade e o valor na coluna e, enquanto ela não cabe, na célula do processo", () => {
    const { container } = renderizar(
      <TabelaDeProcessos vazio="Nenhum processo aberto ainda" processos={[processo({})]} onAbrir={() => {}} />,
    )
    const coluna = container.querySelectorAll("tbody td")[1] as HTMLElement
    expect(within(coluna).getByText("R$ 96.318,00")).toHaveClass("font-mono", "whitespace-nowrap")
    const modalidade = coluna.querySelector("span")?.textContent ?? ""
    expect(modalidade).not.toBe("")

    const naCelula = container.querySelector('[data-no-lugar-de="modalidade-e-valor"]') as HTMLElement
    expect(naCelula).toHaveClass("@min-[76rem]:hidden")
    expect(naCelula).toHaveTextContent(`${modalidade} · R$ 96.318,00`)
  })

  it("mostra o valor da contratação, o mesmo da capa; sem ele, o declarado (§199)", () => {
    const { container } = renderizar(
      <TabelaDeProcessos
        vazio="Nenhum processo aberto ainda"
        processos={[processo({ valorDaContratacao: 101200 }), processo({ id: "p2", valorDaContratacao: 0 })]}
        onAbrir={() => {}}
      />,
    )
    const linhas = Array.from(container.querySelectorAll("tbody tr"))
    expect(linhas[0]).not.toHaveTextContent("R$ 96.318,00")
    expect(within(linhas[0] as HTMLElement).getAllByText("R$ 101.200,00")).toHaveLength(2)
    expect(within(linhas[1] as HTMLElement).getAllByText("R$ 0,00")).toHaveLength(2)
  })

  it("o processo incorporado leva a marca ao lado do número", () => {
    renderizar(
      <TabelaDeProcessos
        vazio="Nenhum processo aberto ainda"
        processos={[processo({ incorporacao: { abertoNoOrgaoEm: "2026-03-02" } as Processo["incorporacao"] })]}
        onAbrir={() => {}}
      />,
    )
    expect(screen.getByText("Incorporado")).toBeInTheDocument()
  })

  it("o objeto em duas linhas, com o texto inteiro na dica; número e secretaria embaixo", () => {
    renderizar(<TabelaDeProcessos vazio="Nenhum processo aberto ainda" processos={[processo({})]} onAbrir={() => {}} />)
    const objeto = screen.getByRole("button", { name: OBJETO_LONGO })
    expect(objeto).toHaveAttribute("title", OBJETO_LONGO)
    expect(within(objeto).getByText(OBJETO_LONGO)).toHaveClass("line-clamp-2")
    expect(screen.getByText("PROC-2026-000022")).toHaveClass("font-mono")
    expect(screen.getByText(/· Secretaria de Planejamento e Governança/)).toBeInTheDocument()
  })

  it("sem secretaria, só o número", () => {
    renderizar(<TabelaDeProcessos vazio="Nenhum processo aberto ainda" processos={[processo({ secretaria: "" })]} onAbrir={() => {}} />)
    expect(screen.getByText("PROC-2026-000022").parentElement).toHaveTextContent(/^PROC-2026-000022$/)
  })

  it("as colunas entram pela largura do cartão, e o que não tem coluna vem na célula do processo", () => {
    const { container } = renderizar(<TabelaDeProcessos vazio="Nenhum processo aberto ainda" processos={[processo({})]} onAbrir={() => {}} />)
    expect(container.firstElementChild).toHaveClass("@container")
    const classesDo = (nome: string) => screen.getByRole("columnheader", { name: nome })
    expect(classesDo("Processo")).not.toHaveClass("hidden")
    expect(classesDo("Status")).toHaveClass("hidden", "@lg:table-cell")
    expect(classesDo("Documentos")).toHaveClass("hidden", "@2xl:table-cell")
    expect(classesDo("Responsável")).toHaveClass("hidden", "@4xl:table-cell")
    expect(classesDo("Movimentação")).toHaveClass("hidden", "@min-[60rem]:table-cell")
    expect(classesDo("Modalidade e Valor")).toHaveClass("hidden", "@min-[76rem]:table-cell")

    // As células de cada linha acompanham o cabeçalho.
    const celulas = Array.from(container.querySelectorAll("tbody tr td"))
    expect(celulas.map((td) => td.className.match(/@[\w[\]-]+:table-cell/)?.[0] ?? "sempre")).toEqual([
      "sempre",
      "@min-[76rem]:table-cell",
      "@lg:table-cell",
      "@2xl:table-cell",
      "@4xl:table-cell",
      "@min-[60rem]:table-cell",
    ])

    // No cartão estreito, a situação e os documentos vêm dentro da célula do processo.
    const noLugarDoStatus = container.querySelector('[data-no-lugar-de="status"]')
    expect(noLugarDoStatus).toHaveClass("@lg:hidden")
    expect(within(noLugarDoStatus as HTMLElement).getByText("Em Elaboração")).toBeInTheDocument()
    const noLugarDosDocumentos = container.querySelector('[data-no-lugar-de="documentos"]')
    expect(noLugarDosDocumentos).toHaveClass("@2xl:hidden")
    expect(within(noLugarDosDocumentos as HTMLElement).getByRole("progressbar")).toHaveAttribute("aria-valuenow", "33")
  })

  it("a situação é o selo do status e, embaixo, os avisos em texto, sem selo", () => {
    const { container } = renderizar(
      <TabelaDeProcessos
        vazio="Nenhum processo aberto ainda"
        processos={[
          processo({ apontamentosAbertos: { total: 2, condicionantes: 1 }, arquivamentoSugeridoEm: "2026-12-10T12:00:00Z" }),
        ]}
        onAbrir={() => {}}
      />,
    )
    const coluna = container.querySelectorAll("tbody td")[2] as HTMLElement
    expect(within(coluna).getByText("Em Elaboração")).toBeInTheDocument()

    // O texto não parte no meio: só o complemento pode descer de linha.
    const apontamentos = within(coluna).getByText("2 apontamentos a responder,")
    expect(apontamentos).toHaveClass("whitespace-nowrap")
    expect(apontamentos.parentElement).toHaveClass("text-xs", "font-semibold", "text-tint-violet-fg")
    expect(within(coluna).getByText("1 é condição para seguir")).toHaveClass("whitespace-nowrap")

    const sugerido = within(coluna).getByText("Arquivamento sugerido").parentElement
    expect(sugerido).toHaveClass("text-tint-danger-fg")
    expect(sugerido).toHaveAttribute("title", "Despacho de sugestão de arquivamento desde 10/12/2026")

    // Uma vez na coluna Status e outra na célula do processo; o CSS mostra só uma.
    expect(screen.getAllByText("Arquivamento sugerido")).toHaveLength(2)
    expect(screen.getAllByText("2 apontamentos a responder,")).toHaveLength(2)
  })

  it("o processo concluído mostra como terminou, sem os apontamentos que só se respondem reaberto", () => {
    const { container } = renderizar(
      <TabelaDeProcessos
        vazio="Nenhum processo aberto ainda"
        processos={[
          processo({
            status: "concluido",
            apontamentosAbertos: { total: 7, condicionantes: 0 },
            decisaoDaAutoridade: { desfecho: "REVOKED", registradaEm: "2026-12-17T23:11:17Z" },
          }),
        ]}
        onAbrir={() => {}}
      />,
    )
    const coluna = container.querySelectorAll("tbody td")[2] as HTMLElement
    // Em cinza e no lugar do "Concluído" verde: a contratação não aconteceu (§163).
    const selo = within(coluna).getByText("Revogado")
    expect(selo).toHaveClass("bg-status-draft-bg", "text-status-draft-fg")
    expect(selo.parentElement).toHaveAttribute(
      "title",
      "Encerrado sem contratação, por decisão da autoridade registrada em 17/12/2026",
    )
    expect(within(coluna).queryByText("Concluído")).not.toBeInTheDocument()
    expect(screen.queryByText(/apontamento/)).not.toBeInTheDocument()
  })

  it("o aviso dos apontamentos leva às Manifestações, sem abrir o processo pela linha (§163)", async () => {
    const abrir = vi.fn()
    const { container } = renderizar(
      <TabelaDeProcessos
        vazio="Nenhum processo aberto ainda"
        processos={[processo({ apontamentosAbertos: { total: 14, condicionantes: 0 } })]}
        onAbrir={abrir}
      />,
    )
    const coluna = container.querySelectorAll("tbody td")[2] as HTMLElement
    const aviso = within(coluna).getByRole("link", { name: "14 apontamentos a responder" })
    expect(aviso.getAttribute("href")).toMatch(/^\/processos\/manifestacoes\/?\?id=p1#apontamentos$/)
    expect(aviso).toHaveAccessibleDescription(/^Pontos de pareceres, de despachos ou do processo anterior/)
    // O jsdom não navega: aqui importa só que o clique não suba para a linha.
    aviso.addEventListener("click", (evento) => evento.preventDefault())
    await userEvent.click(aviso)
    expect(abrir).not.toHaveBeenCalled()
    await userEvent.click(within(coluna).getByText("Em Elaboração"))
    expect(abrir).toHaveBeenCalledWith("p1")
  })

  it("documentos com a barra na largura da célula", () => {
    const { container } = renderizar(<TabelaDeProcessos vazio="Nenhum processo aberto ainda" processos={[processo({})]} onAbrir={() => {}} />)
    const barras = within(container.querySelectorAll("tbody td")[3] as HTMLElement).getAllByRole("progressbar")
    expect(barras).toHaveLength(1)
    expect(barras[0]?.parentElement).toHaveClass("w-full")
    expect(screen.getAllByText(/1 de 3 obrigatórios/)).toHaveLength(2)
  })

  it("responsável e a data da movimentação, com a hora na dica", () => {
    renderizar(<TabelaDeProcessos vazio="Nenhum processo aberto ainda" processos={[processo({})]} onAbrir={() => {}} />)
    expect(screen.getByText("Ana Paula Ribeiro")).toBeInTheDocument()
    const data = screen.getByText("14/12/2026")
    expect(data).toHaveAttribute("title", "14/12/2026 às 17:32")
    expect(data).toHaveClass("whitespace-nowrap")
  })

  it("a linha abre o processo, pelo clique e pelo teclado no objeto", async () => {
    const onAbrir = vi.fn()
    renderizar(
      <TabelaDeProcessos vazio="Nenhum processo aberto ainda" processos={[processo({}), processo({ id: "p2", objeto: "Outro processo" })]} onAbrir={onAbrir} />,
    )
    // Clicar fora do objeto, numa célula qualquer da linha, também abre.
    const [responsavelDaPrimeira] = screen.getAllByText("Ana Paula Ribeiro")
    await userEvent.click(responsavelDaPrimeira as HTMLElement)
    expect(onAbrir).toHaveBeenLastCalledWith("p1")

    screen.getByRole("button", { name: "Outro processo" }).focus()
    await userEvent.keyboard("{Enter}")
    expect(onAbrir).toHaveBeenLastCalledWith("p2")
    expect(onAbrir).toHaveBeenCalledTimes(2)
  })

  it("sem processo, diz o que a tela mandou dizer", () => {
    renderizar(<TabelaDeProcessos vazio="Nenhum processo encontrado" processos={[]} onAbrir={() => {}} />)
    expect(screen.getByText("Nenhum processo encontrado")).toBeInTheDocument()
    expect(screen.queryByRole("table")).not.toBeInTheDocument()
  })
})
