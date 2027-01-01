import { HttpResponse, http } from "msw"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { QuadroDoCaminho } from "@/components/manifestacoes/quadro-do-caminho"
import { quadroVazioApi, urlDaApi } from "@/lib/teste/handlers"
import { cleanup, renderizar, screen, userEvent, waitFor, within } from "@/lib/teste/renderizar"
import { comValorDaContratacao } from "@/lib/teste/valor-da-contratacao"
import { servidor } from "@/lib/teste/servidor-msw"

/**
 * O quadro do caminho (ADR-121 do back-end): fase, tempo, rodadas, alcance e
 * valor, sem IA; e a publicação do edital declarada, trocada e desfeita.
 */
const avisos = vi.hoisted(() => vi.fn())
vi.mock("@/components/shared/providers", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/shared/providers")>()),
  useToast: () => avisos,
}))

beforeEach(() => {
  avisos.mockClear()
})

const PROCESSO = "3f2b1a00-1111-4222-8333-444455556666"
const ROTA = `${urlDaApi}/procurement-processes/${PROCESSO}`

const quadroCheio = {
  phase: { signs: ["Impugnação nº 1/2026 · Licitante"], bidders: true },
  timing: { openedOn: "2025-11-03", ageInDays: 409, crossedFiscalYear: true },
  rounds: {
    manifestations: [
      {
        manifestationId: "m1",
        label: "Parecer jurídico nº 1/2026 · PGM",
        issuedOn: "2026-03-02",
        total: 2,
        open: 1,
      },
      { manifestationId: "m2", label: "Despacho · Gabinete", total: 1, open: 1 },
    ],
    returned: [
      {
        findingId: "f3",
        label: "Parecer jurídico nº 2/2026 · PGM, item 1",
        earlierLabel: "Parecer jurídico nº 1/2026 · PGM, item 1",
        earlierStatus: "ATTENDED",
        document: "ETP",
        documentLabel: "ETP",
        sectionTitle: "Estimativa do Valor da Contratação",
      },
    ],
    modalityQuestioned: [
      { findingId: "f2", label: "Parecer jurídico nº 1/2026 · PGM, item 2", summary: "Rever a dispensa", status: "OPEN" },
      { findingId: "f4", label: "Despacho · Gabinete, item 1", summary: "A modalidade", status: "ATTENDED" },
    ],
  },
  reach: {
    open: 3,
    conditioning: 1,
    targets: [
      {
        document: "ETP",
        documentLabel: "ETP",
        sectionCode: "6",
        sectionTitle: "Estimativa do Valor da Contratação",
        open: 2,
        conditioning: 1,
        topics: ["estimativa de valor"],
      },
      { open: 1, conditioning: 0, topics: [] },
      { document: "TR", documentLabel: "TR", open: 1, conditioning: 2, topics: [] },
    ],
    economicTopics: ["estimativa de valor"],
  },
  values: {
    registered: 98765.43,
    cited: [
      { document: "ETP", documentLabel: "ETP", sectionTitle: "Estimativa do Valor", amount: 158000 },
    ],
    diverge: true,
  },
}

describe("QuadroDoCaminho", () => {
  it("o processo novo mostra a fase sem publicação, o tempo e o valor, sem rodada", async () => {
    renderizar(<QuadroDoCaminho processoId={PROCESSO} somenteLeitura={false} />)

    expect(await screen.findByText("Edital não publicado.")).toBeInTheDocument()
    expect(screen.getByRole("heading", { name: "Quadro do Caminho" })).toBeInTheDocument()
    expect(screen.getByText("Aberto em 01/12/2026, há 16 dias.")).toBeInTheDocument()
    expect(screen.getByText("Nenhuma manifestação de terceiro.")).toBeInTheDocument()
    expect(screen.getByText("Nenhum apontamento de terceiro aberto.")).toBeInTheDocument()
    expect(screen.getByText("R$ 12.500,00")).toBeInTheDocument()
    expect(screen.queryByText(/Há licitantes/)).not.toBeInTheDocument()
    expect(screen.queryByText("Atravessou o exercício")).not.toBeInTheDocument()
    expect(screen.queryByText("Valores divergentes")).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Limpar" })).not.toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Salvar" })).toBeDisabled()
    expect(screen.getByRole("button", { name: "Salvar" })).toHaveAccessibleDescription("Escolha a data da publicação.")
  })

  it("diz que o valor da pesquisa é preliminar enquanto a Cotação não é concluída (§199)", async () => {
    comValorDaContratacao(12500, "PRICE_RESEARCH", { preliminary: true })
    renderizar(<QuadroDoCaminho processoId={PROCESSO} somenteLeitura={false} />)
    expect(await screen.findByText("Valor preliminar: falta concluir a Cotação com estes preços.")).toBeInTheDocument()
  })

  it("mostra os sinais, o exercício, as rodadas, o que voltou, a modalidade, o alcance e a divergência", async () => {
    servidor.use(http.get(`${ROTA}/path-board`, () => HttpResponse.json(quadroCheio)))
    renderizar(<QuadroDoCaminho processoId={PROCESSO} somenteLeitura />)

    expect(await screen.findByText("Edital publicado, pelos autos.")).toBeInTheDocument()
    expect(within(screen.getByRole("list", { name: "Sinais de publicação" })).getByText(/Impugnação/)).toBeInTheDocument()
    expect(screen.getByText(/Há licitantes: desfazer o certame pede a prévia manifestação/)).toBeInTheDocument()
    expect(screen.getByText("Atravessou o exercício")).toBeInTheDocument()
    expect(screen.getByText("Aberto em 03/11/2025, há 409 dias.")).toBeInTheDocument()

    expect(screen.getByText("2 manifestações.")).toBeInTheDocument()
    const ordem = within(screen.getByRole("list", { name: "Manifestações em ordem" })).getAllByRole("listitem")
    expect(ordem[0]).toHaveTextContent("Parecer jurídico nº 1/2026 · PGM, 02/03/2026: 2 itens, 1 aberto")
    expect(ordem[1]).toHaveTextContent("Despacho · Gabinete: 1 item, 1 aberto")

    expect(screen.getByText("1 item voltou ao mesmo ponto")).toBeInTheDocument()
    expect(within(screen.getByRole("list", { name: "Itens que voltaram" })).getByRole("listitem")).toHaveTextContent(
      "Parecer jurídico nº 2/2026 · PGM, item 1: ETP, Estimativa do Valor da Contratação. Já atendido em Parecer jurídico nº 1/2026 · PGM, item 1.",
    )
    expect(screen.getByText("Modalidade já questionada")).toBeInTheDocument()
    const modalidade = within(screen.getByRole("list", { name: "Itens sobre a modalidade" })).getAllByRole("listitem")
    expect(modalidade[0]).toHaveTextContent("Rever a dispensa (aberto)")
    expect(modalidade[1]).toHaveTextContent("A modalidade (resolvido)")

    expect(screen.getByText("3 apontamentos abertos, 1 condiciona o seguimento.")).toBeInTheDocument()
    expect(screen.getByText("Base econômica atingida, pelo título da seção: estimativa de valor.")).toBeInTheDocument()
    const pontos = within(screen.getByRole("list", { name: "Pontos atingidos" })).getAllByRole("listitem")
    expect(pontos[0]).toHaveTextContent("ETP, Estimativa do Valor da Contratação: 2 abertos, 1 condiciona (estimativa de valor)")
    expect(pontos[1]).toHaveTextContent("Processo: 1 aberto")
    expect(pontos[2]).toHaveTextContent("TR, documento todo: 1 aberto, 2 condicionam")

    expect(screen.getByText("R$ 98.765,43")).toBeInTheDocument()
    expect(within(screen.getByRole("list", { name: "Valores citados" })).getByRole("listitem")).toHaveTextContent(
      "ETP, Estimativa do Valor: R$ 158.000,00",
    )
    expect(screen.getByText("Valores divergentes")).toBeInTheDocument()
    // Encerrado: só lê.
    expect(screen.queryByLabelText("Edital Publicado em")).not.toBeInTheDocument()
  })

  it("um item só, um ponto com dois que condicionam e cadastro sem valor", async () => {
    servidor.use(
      http.get(`${ROTA}/path-board`, () =>
        HttpResponse.json({
          ...quadroVazioApi,
          phase: { noticePublishedOn: "2026-10-01", signs: [], bidders: true },
          timing: { openedOn: "2026-12-16", ageInDays: 1, crossedFiscalYear: false },
          rounds: {
            manifestations: [{ manifestationId: "m1", label: "Parecer · PGM", total: 0, open: 0 }],
            returned: [
              { findingId: "a", label: "A", earlierLabel: "B", earlierStatus: "NOT_ACCEPTED", document: "TR", documentLabel: "TR", sectionTitle: "X" },
              { findingId: "b", label: "C", earlierLabel: "D", earlierStatus: "ATTENDED", document: "TR", documentLabel: "TR", sectionTitle: "Y" },
            ],
            modalityQuestioned: [],
          },
          reach: { open: 1, conditioning: 0, targets: [], economicTopics: [] },
          values: { registered: 0, cited: [], diverge: false },
        }),
      ),
    )
    renderizar(<QuadroDoCaminho processoId={PROCESSO} somenteLeitura={false} />)

    expect(await screen.findByText("Edital publicado em 01/10/2026.")).toBeInTheDocument()
    expect(screen.getByText("Aberto em 16/12/2026, há 1 dia.")).toBeInTheDocument()
    expect(screen.getByText("1 manifestação.")).toBeInTheDocument()
    expect(screen.getByText("Parecer · PGM: 0 itens, 0 abertos")).toBeInTheDocument()
    expect(screen.getByText("2 itens voltaram ao mesmo ponto")).toBeInTheDocument()
    expect(screen.getByText(/A: TR, X\. Não acolhido em B\./)).toBeInTheDocument()
    expect(screen.getByText(/C: TR, Y\. Já atendido em D\./)).toBeInTheDocument()
    expect(screen.getByText("1 apontamento aberto, 0 condicionam o seguimento.")).toBeInTheDocument()
    expect(screen.getByText("Valor da contratação: não informado.")).toBeInTheDocument()
    expect(screen.getByLabelText("Edital Publicado em")).toHaveValue("01/10/2026")
  })

  it("declara, troca e desfaz a publicação do edital, e mostra a recusa do servidor", async () => {
    const corpos: unknown[] = []
    let publicado: string | undefined
    servidor.use(
      http.get(`${ROTA}/path-board`, () =>
        HttpResponse.json({ ...quadroVazioApi, phase: { noticePublishedOn: publicado, signs: [], bidders: !!publicado } }),
      ),
      http.put(`${ROTA}/notice-publication`, async ({ request }) => {
        const corpo = (await request.json()) as { publishedOn: string | null }
        corpos.push(corpo)
        if (corpo.publishedOn === "2030-01-01") {
          return HttpResponse.json(
            { detail: "A data de publicação do edital não pode ser futura." },
            { status: 400, headers: { "Content-Type": "application/problem+json" } },
          )
        }
        publicado = corpo.publishedOn ?? undefined
        return HttpResponse.json({
          ...quadroVazioApi,
          phase: { noticePublishedOn: publicado, signs: [], bidders: !!publicado },
        })
      }),
    )
    const user = userEvent.setup()
    renderizar(<QuadroDoCaminho processoId={PROCESSO} somenteLeitura={false} />)
    const campo = await screen.findByLabelText("Edital Publicado em")

    // A data pela metade não sai: o botão diz o que falta.
    await user.type(campo, "10/12")
    expect(screen.getByRole("button", { name: "Salvar" })).toHaveAccessibleDescription("Data incompleta. Use dd/mm/aaaa.")
    await user.type(campo, "/2026")
    await user.click(screen.getByRole("button", { name: "Salvar" }))
    expect(await screen.findByText("Edital publicado em 10/12/2026.")).toBeInTheDocument()
    expect(avisos).toHaveBeenCalledWith("Publicação do edital salva.")
    expect(screen.getByText(/Há licitantes/)).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Salvar" })).toHaveAccessibleDescription("Esta já é a data salva.")

    await user.clear(campo)
    await user.type(campo, "01012030")
    await user.click(screen.getByRole("button", { name: "Salvar" }))
    expect(await screen.findByText("A data de publicação do edital não pode ser futura.")).toBeInTheDocument()
    expect(screen.getByText("Edital publicado em 10/12/2026.")).toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: "Limpar" }))
    expect(await screen.findByText("Edital não publicado.")).toBeInTheDocument()
    expect(avisos).toHaveBeenCalledWith("Publicação do edital desfeita.")
    await waitFor(() => expect(campo).toHaveValue(""))
    expect(screen.queryByText("A data de publicação do edital não pode ser futura.")).not.toBeInTheDocument()
    expect(corpos).toEqual([{ publishedOn: "2026-12-10" }, { publishedOn: "2030-01-01" }, { publishedOn: null }])
    expect(window.sessionStorage.getItem(`geradocs:rascunho:edital:${PROCESSO}`)).toBeNull()
  })

  it("a data do edital escolhida e não salva volta depois de atualizar (decisão 150)", async () => {
    servidor.use(http.get(`${ROTA}/path-board`, () => HttpResponse.json(quadroVazioApi)))
    const user = userEvent.setup()
    renderizar(<QuadroDoCaminho processoId={PROCESSO} somenteLeitura={false} />)
    await user.type(await screen.findByLabelText("Edital Publicado em"), "10122026")
    cleanup()

    renderizar(<QuadroDoCaminho processoId={PROCESSO} somenteLeitura={false} />)
    const campo = await screen.findByLabelText("Edital Publicado em")
    await waitFor(() => expect(campo).toHaveValue("10/12/2026"))
    await user.click(screen.getByRole("button", { name: "Descartar o recuperado" }))
    expect(campo).toHaveValue("")
    expect(window.sessionStorage.getItem(`geradocs:rascunho:edital:${PROCESSO}`)).toBeNull()
  })

  it("o erro da leitura deixa tentar de novo", async () => {
    let falhar = true
    servidor.use(
      http.get(`${ROTA}/path-board`, () =>
        falhar
          ? HttpResponse.json({ detail: "Falhou." }, { status: 500, headers: { "Content-Type": "application/problem+json" } })
          : HttpResponse.json(quadroVazioApi),
      ),
    )
    const user = userEvent.setup()
    renderizar(<QuadroDoCaminho processoId={PROCESSO} somenteLeitura={false} />)
    const tentar = await screen.findByRole("button", { name: /Tentar/ })
    falhar = false
    await user.click(tentar)
    expect(await screen.findByText("Edital não publicado.")).toBeInTheDocument()
  })
})

describe("o tempo do processo com a abertura no futuro", () => {
  it.each([
    [-69, "Abre em 10/03/2027, daqui a 69 dias."],
    [-1, "Abre em 10/03/2027, daqui a 1 dia."],
  ])("com %i dias, diz quando abre, e nunca um número negativo", async (dias, frase) => {
    servidor.use(
      http.get(`${ROTA}/path-board`, () =>
        HttpResponse.json({ ...quadroCheio, timing: { openedOn: "2027-03-10", ageInDays: dias, crossedFiscalYear: false } }),
      ),
    )
    renderizar(<QuadroDoCaminho processoId={PROCESSO} somenteLeitura={false} />)
    expect(await screen.findByText(frase)).toBeInTheDocument()
    expect(screen.queryByText(/Aberto em|há -/)).not.toBeInTheDocument()
  })
})
