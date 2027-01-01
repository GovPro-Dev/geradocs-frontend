import { HttpResponse, http } from "msw"
import { describe, expect, it, vi } from "vitest"

import { PainelPca } from "@/components/documentos/painel-pca"
import { documentoApi, sessaoServidor } from "@/lib/teste/fixtures-api"
import { urlDaApi } from "@/lib/teste/handlers"
import { cleanup, renderizar, screen, userEvent, waitFor } from "@/lib/teste/renderizar"
import { comValorDaContratacao } from "@/lib/teste/valor-da-contratacao"
import { servidor } from "@/lib/teste/servidor-msw"
import type { SecaoDocumento } from "@/lib/types"

const toast = vi.hoisted(() => vi.fn())
vi.mock("@/components/shared/providers", async (original) => ({ ...(await original<object>()), useToast: () => toast }))

/**
 * O painel do inciso II — Art. 18, § 1º, II, Lei 14.133/21.
 *
 * Duas coisas o teste guarda: item fora do plano **não trava**, e "encontrado
 * pela plataforma" nunca aparece com a mesma cara de "informado por você".
 */
const PROCESSO = documentoApi.processId

const SECAO: SecaoDocumento = {
  id: "2",
  titulo: "Demonstração da Previsão no PCA",
  status: "Não iniciado",
  obrigatoria: false,
  origem: "catalogo",
  conteudo: "",
  hint: "Demonstre que a contratação está prevista no PCA vigente.",
  painel: "pca",
}

const PLANO = {
  year: 2026,
  sourceFileName: "pca-2026.csv",
  importedAt: "2026-08-22T12:00:00-03:00",
  indexedItems: 247,
}

function verificacao(sobrescrever: Record<string, unknown> = {}) {
  return {
    plan: PLANO,
    exerciseYear: 2026,
    foreseen: true,
    citable: true,
    citation: "A presente contratação está prevista no Plano de Contratações Anual de 2026.",
    findings: [
      {
        demand: "Papel A4 75 g/m2",
        foreseen: true,
        kind: "TERMS",
        code: "2026-0142",
        description: "Papel A4 75 g/m2, resma com 500 folhas",
        unit: "RESMA",
        quantity: 1200,
        estimatedValue: 28800,
      },
    ],
    ...sobrescrever,
  }
}

function responder(corpo: Record<string, unknown>) {
  servidor.use(
    http.get(`${urlDaApi}/procurement-processes/${PROCESSO}/pca`, () => HttpResponse.json(corpo)),
  )
}

const setRascunho = vi.fn()
const gerar = vi.fn()

function painel(rascunho = "") {
  setRascunho.mockClear()
  return (
    <PainelPca
      secao={SECAO}
      processoId={PROCESSO}
      rascunho={rascunho}
      setRascunho={setRascunho}
      gerando={false}
      onGerarComIa={gerar}
    />
  )
}

describe("painel de previsão no PCA", () => {
  it("mostra o item encontrado com código, quantidade e valor", async () => {
    responder(verificacao())
    renderizar(painel())

    expect(await screen.findByText(/2026-0142/)).toBeInTheDocument()
    expect(screen.getByText(/1\.200,00 RESMA/)).toBeInTheDocument()
    expect(screen.getByText(/PCA 2026/)).toBeInTheDocument()
  })

  it("item fora do plano orienta e não trava", async () => {
    responder(
      verificacao({
        foreseen: false,
        findings: [
          ...verificacao().findings,
          { demand: "Cimento CP-II 50 kg", foreseen: false },
        ],
      }),
    )
    renderizar(painel())

    expect(await screen.findByText(/1 item fora do PCA/)).toBeInTheDocument()
    expect(screen.getByText(/justifique no texto \(Art\. 18, § 1º, II\)/)).toBeInTheDocument()
    // Continua citável: o texto sai com a justificativa entre colchetes, e é
    // travar que transformaria orientação em obstáculo.
    expect(screen.getByRole("button", { name: "Preencher com dados do processo" })).toBeEnabled()
    // E o campo da seção está aberto: escrever à mão é sempre possível.
    expect(screen.getByLabelText(/O que vai para a seção/)).toBeInTheDocument()
  })

  it("sem nada encontrado, o botão de citar diz o que falta", async () => {
    responder(
      verificacao({
        plan: null,
        foreseen: false,
        citable: false,
        citation: undefined,
        findings: [{ demand: "Cimento CP-II 50 kg", foreseen: false }],
      }),
    )
    renderizar(painel())

    // Sem parágrafo a oferecer não há botão de citar — e a tela diz o caminho:
    // informar o item, ou escrever a justificativa no campo, que está aberto.
    await screen.findByLabelText(/O que vai para a seção/)
    expect(screen.queryByRole("button", { name: "Preencher com dados do processo" })).not.toBeInTheDocument()
    // O aviso do item fora do PCA já diz o caminho; a linha de rodapé não o repete (§112).
    expect(screen.getByText(/1 item fora do PCA/)).toBeInTheDocument()
    expect(screen.queryByText(/Sem item do plano a citar/)).not.toBeInTheDocument()
    // O ano é dito: o plano que falta é o de 2026, e pode existir um de outro
    // exercício — que não demonstra a previsão desta contratação.
    expect(screen.getByText(/Nenhum PCA de 2026 anexado/)).toBeInTheDocument()
  })

  it.each([["COORDENADOR", true], ["SERVIDOR", false]])("sem plano, %s só vê o caminho que pode seguir", async (perfil, comLink) => {
    servidor.use(
      http.get(`${urlDaApi}/me`, () =>
        HttpResponse.json({ ...sessaoServidor, user: { ...sessaoServidor.user, profileAccess: perfil } }),
      ),
    )
    responder(verificacao({ plan: null, foreseen: false, citable: false, citation: undefined, findings: [] }))
    renderizar(painel())

    if (comLink) {
      expect(await screen.findByRole("link", { name: "Anexe no Painel PCA" })).toHaveAttribute("href", "/configuracoes/pca")
      return
    }
    expect(await screen.findByText(/Nenhum PCA de 2026 anexado\. Informe o item abaixo\./)).toBeInTheDocument()
    expect(screen.queryByRole("link", { name: /Painel PCA/ })).not.toBeInTheDocument()
  })

  it("o que o servidor informou não se confunde com o que a plataforma encontrou", async () => {
    responder(
      verificacao({
        findings: [
          {
            demand: "Cimento CP-II 50 kg",
            foreseen: true,
            kind: "DECLARED",
            code: "2026-0731",
            // A nota é do item: era uma por processo, e a tela a mostrava
            // colada em todos (ADR-038).
            declaredNote: "Conferido no portal do município.",
          },
        ],
      }),
    )
    renderizar(painel())

    expect(await screen.findByText("Informado por você")).toBeInTheDocument()
    expect(screen.getByText(/Não conferido pela plataforma/)).toBeInTheDocument()
    expect(screen.getByText(/Conferido no portal do município\./)).toBeInTheDocument()
    expect(
      screen.getByRole("button", { name: "Corrigir o item informado" }),
    ).toBeInTheDocument()
  })

  it("marcar exige o item do plano — “está no PCA” sem dizer onde não demonstra nada", async () => {
    responder(
      verificacao({
        plan: null,
        foreseen: false,
        citable: false,
        citation: undefined,
        findings: [{ demand: "Cimento CP-II 50 kg", foreseen: false }],
      }),
    )
    let enviado: Record<string, unknown> | undefined
    servidor.use(
      http.post(
        `${urlDaApi}/procurement-processes/${PROCESSO}/pca/declaration`,
        async ({ request }) => {
          enviado = (await request.json()) as Record<string, unknown>
          return HttpResponse.json(verificacao())
        },
      ),
    )
    renderizar(painel())

    await userEvent.click(await screen.findByRole("button", { name: "Informar o item do PCA" }))
    const registrar = screen.getByRole("button", { name: "Registrar item informado" })
    expect(registrar).toBeDisabled()
    expect(screen.getByText(/Informe o item do plano: só dizer que está no PCA não basta\./)).toBeInTheDocument()

    await userEvent.type(screen.getByLabelText(/Item do PCA/), "2026-0731")
    await userEvent.click(screen.getByRole("button", { name: "Registrar item informado" }))

    // A demanda vai junto: a declaração é dela, e não do processo inteiro.
    await waitFor(() =>
      expect(enviado).toEqual({
        demand: "Cimento CP-II 50 kg",
        itemCode: "2026-0731",
        note: null,
      }),
    )
  })

  it("o item digitado volta com o formulário da demanda aberto; cancelar o tira da aba (decisão 150)", async () => {
    responder(
      verificacao({
        plan: null,
        foreseen: false,
        citable: false,
        citation: undefined,
        findings: [
          { demand: "Cimento CP-II 50 kg", foreseen: false },
          { demand: "Areia média", foreseen: false },
        ],
      }),
    )
    renderizar(painel())
    const informar = await screen.findAllByRole("button", { name: "Informar o item do PCA" })
    await userEvent.click(informar[1]!)
    await userEvent.type(screen.getByLabelText(/Item do PCA/), "2026-0731")
    cleanup()

    renderizar(painel())
    await waitFor(() => expect(screen.getByLabelText(/Item do PCA/)).toHaveValue("2026-0731"))
    expect(screen.getByText("Recuperamos o que você não salvou.")).toBeInTheDocument()
    // Voltou na demanda certa: a outra segue com o botão.
    expect(screen.getAllByRole("button", { name: "Informar o item do PCA" })).toHaveLength(1)
    await userEvent.click(screen.getByRole("button", { name: "Cancelar" }))
    expect(window.sessionStorage.getItem(`geradocs:rascunho:pca:${PROCESSO}:Areia média`)).toBeNull()
  })

  it("o item já informado, aberto sem mudança, não vira rascunho", async () => {
    responder(
      verificacao({
        findings: [
          { demand: "Cimento CP-II 50 kg", foreseen: true, kind: "DECLARED", code: "2026-0731", declaredNote: "Portal." },
        ],
      }),
    )
    renderizar(painel())
    await userEvent.click(await screen.findByRole("button", { name: "Corrigir o item informado" }))
    expect(screen.getByLabelText(/Item do PCA/)).toHaveValue("2026-0731")
    expect(window.sessionStorage.getItem(`geradocs:rascunho:pca:${PROCESSO}:Cimento CP-II 50 kg`)).toBeNull()
  })

  it("citar preenche o rascunho da seção, e não grava por conta própria", async () => {
    responder(verificacao())
    renderizar(painel())

    await userEvent.click(await screen.findByRole("button", { name: "Preencher com dados do processo" }))

    // A citação é facilitador de rascunho: quem assina revisa, ajusta e grava.
    // Escrevê-la direto no documento era texto de processo administrativo
    // entrando sem ninguém ler (ADR-039).
    expect(setRascunho).toHaveBeenCalledWith(
      expect.stringContaining("A presente contratação está prevista no Plano"),
    )
  })

  it("com a seção já escrita, preencher troca o texto sem perguntar (há Desfazer), e a IA continua ali (§114)", async () => {
    responder(verificacao())
    renderizar(painel("Texto que o servidor escreveu."))

    const preencher = await screen.findByRole("button", { name: "Preencher com dados do processo" })
    expect(preencher).toHaveAttribute("title", "Sem IA: cita o PCA conferido pela plataforma.")
    expect(screen.getByRole("button", { name: /Gerar com IA/ })).toBeInTheDocument()

    const popup = vi.spyOn(window, "confirm")
    await userEvent.click(preencher)
    expect(popup).not.toHaveBeenCalled()
    expect(setRascunho).toHaveBeenCalledWith(expect.stringContaining("A presente contratação está prevista no Plano"))
  })

  it("consulta indisponível não impede escrever a seção à mão", async () => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/${PROCESSO}/pca`, () =>
        HttpResponse.json({ detail: "falha" }, { status: 500 }),
      ),
    )
    renderizar(painel())

    expect(await screen.findByText(/Não foi possível consultar o PCA/)).toBeInTheDocument()
  })

  it("cada item tem a sua declaração — informar um não marca o outro", async () => {
    responder(
      verificacao({
        plan: null,
        foreseen: false,
        citable: false,
        citation: undefined,
        findings: [
          { demand: "Cimento CP-II 50 kg", foreseen: false },
          { demand: "Areia lavada", foreseen: false },
        ],
      }),
    )
    let enviado: Record<string, unknown> | undefined
    servidor.use(
      http.post(
        `${urlDaApi}/procurement-processes/${PROCESSO}/pca/declaration`,
        async ({ request }) => {
          enviado = (await request.json()) as Record<string, unknown>
          return HttpResponse.json(verificacao())
        },
      ),
    )
    renderizar(painel())

    // Havia um formulário só para o processo inteiro: com dois itens fora do
    // plano, informar um código marcava os dois com o mesmo item (ADR-038).
    const acoes = await screen.findAllByRole("button", { name: "Informar o item do PCA" })
    expect(acoes).toHaveLength(2)

    await userEvent.click(acoes[1]!)
    await userEvent.type(screen.getByLabelText(/Item do PCA/), "2026-0999")
    await userEvent.click(screen.getByRole("button", { name: "Registrar item informado" }))

    await waitFor(() => expect(enviado?.demand).toBe("Areia lavada"))
  })

  it("item já encontrado oferece corrigir, e não informar do zero", async () => {
    responder(
      verificacao({
        findings: [
          { demand: "Papel A4", foreseen: true, kind: "TERMS", code: "2026-0142" },
        ],
      }),
    )
    renderizar(painel())

    // A ação continua existindo: a busca pode ter apontado o item errado, e
    // corrigir é diferente de informar o que ela não achou.
    expect(
      await screen.findByRole("button", { name: "Informar outro item do plano" }),
    ).toBeInTheDocument()
  })

  it("oferece os itens parecidos, e o confirmado deixa de ser só informado", async () => {
    const candidato = { reference: "Locação de automóveis", code: null, description: "Locação de automóveis" }
    const semPrevisao = verificacao({
      foreseen: false,
      citable: false,
      citation: undefined,
      absenceRecord: "Em 30/12/2026, foi consultado o Plano. [informar o motivo].",
      findings: [
        {
          demand: "Veículos",
          foreseen: false,
          candidates: [
            candidato,
            { reference: "9", code: "9", description: "Frota", unit: "UN", quantity: 2, estimatedValue: 100 },
          ],
        },
      ],
    })
    let corpo: unknown
    responder(semPrevisao)
    servidor.use(
      http.post(`${urlDaApi}/procurement-processes/${PROCESSO}/pca/declaration`, async ({ request }) => {
        corpo = await request.json()
        const confirmada = verificacao({
          findings: [
            { demand: "Veículos", foreseen: true, kind: "DECLARED", description: "Locação de automóveis", inPlan: true },
          ],
        })
        // A tela recarrega a verificação depois de confirmar.
        responder(confirmada)
        return HttpResponse.json(confirmada)
      }),
    )
    renderizar(painel())

    expect(await screen.findByText(/item 9: Frota · 2,00 UN · R\$/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Preencher com dados do processo" }))
    expect(setRascunho).toHaveBeenCalledWith(expect.stringContaining("foi consultado o Plano"))

    await userEvent.click(screen.getByRole("button", { name: /É Este Item\s*: Locação de automóveis/ }))
    expect(await screen.findByText("Confirmado por você")).toBeInTheDocument()
    expect(corpo).toEqual({ demand: "Veículos", itemCode: "Locação de automóveis", note: null })
    expect(screen.queryByText(/Não conferido pela plataforma/)).not.toBeInTheDocument()
  })

  it("diz quando a confirmação não foi gravada", async () => {
    responder(
      verificacao({
        citable: false,
        citation: undefined,
        findings: [
          { demand: "Veículos", foreseen: false, candidates: [{ reference: "9", code: "9", description: "Frota" }] },
        ],
      }),
    )
    servidor.use(
      http.post(`${urlDaApi}/procurement-processes/${PROCESSO}/pca/declaration`, () =>
        HttpResponse.json({ detail: "Processo encerrado." }, { status: 400 }),
      ),
    )
    renderizar(painel())
    await userEvent.click(await screen.findByRole("button", { name: /É Este Item/ }))
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.stringContaining("Processo encerrado")))
  })
})

describe("o previsto ao lado do valor da contratação (§175)", () => {
  const comparacao = (extras: Record<string, unknown> = {}) => ({
    planned: 28800,
    contract: 36000,
    difference: 7200,
    percent: 25,
    partial: false,
    ...extras,
  })

  it.each([
    ["acima", comparacao(), /R\$\s7\.200,00 \(25,0%\) acima do previsto\.$/],
    ["abaixo", comparacao({ contract: 21600, difference: -7200, percent: -25 }), /R\$\s7\.200,00 \(25,0%\) abaixo do previsto\.$/],
    ["igual", comparacao({ contract: 28800, difference: 0, percent: 0 }), /sem diferença\.$/],
    ["parcial", comparacao({ partial: true }), /não cobre todos os itens da demanda\.$/],
    ["previsto zero", comparacao({ planned: 0, difference: 36000, percent: null }), /R\$\s36\.000,00 acima do previsto\.$/],
  ])("diz a diferença: %s", async (_caso, valueComparison, frase) => {
    responder(verificacao({ valueComparison }))
    renderizar(painel())
    expect((await screen.findByText(/^Previsto no PCA/)).textContent).toMatch(frase)
  })

  it("diz que o valor da pesquisa é preliminar enquanto a Cotação não é concluída (§199)", async () => {
    comValorDaContratacao(36000, "PRICE_RESEARCH", { preliminary: true })
    responder(verificacao({ valueComparison: comparacao() }))
    renderizar(painel())
    expect(await screen.findByText("Valor preliminar: falta concluir a Cotação com estes preços.")).toBeInTheDocument()
  })

  it("diz quando o plano não traz o valor, e nada quando falta só o do processo", async () => {
    const [achado] = verificacao().findings
    responder(verificacao({ findings: [{ ...achado, estimatedValue: undefined }] }))
    renderizar(painel())
    expect(await screen.findByText(/O plano não traz o valor previsto/)).toBeInTheDocument()
    cleanup()

    responder(verificacao())
    renderizar(painel())
    expect(await screen.findByText("Papel A4 75 g/m2")).toBeInTheDocument()
    expect(screen.queryByText(/O plano não traz o valor previsto/)).not.toBeInTheDocument()
    expect(screen.queryByText(/^Previsto no PCA/)).not.toBeInTheDocument()
  })

  describe("o item parecido e a busca com IA", () => {
    const FORA = verificacao({
      foreseen: false,
      citable: false,
      findings: [
        { demand: "Caneta azul", foreseen: false, candidates: [{ reference: "77", code: "77", description: "Material de expediente" }] },
        { demand: "Grampeador", foreseen: false },
      ],
    })

    function comIa(resposta: () => Response) {
      const declarados: unknown[] = []
      servidor.use(
        http.get(`${urlDaApi}/ai/status`, () => HttpResponse.json({ available: true })),
        http.post(`${urlDaApi}/procurement-processes/${PROCESSO}/pca/suggestions`, resposta),
        http.post(`${urlDaApi}/procurement-processes/${PROCESSO}/pca/declaration`, async ({ request }) => {
          declarados.push(await request.json())
          return HttpResponse.json(FORA)
        }),
      )
      return declarados
    }

    it("o parecido e o sugerido só viram previsão com a confirmação, e cada um diz de onde veio", async () => {
      responder(FORA)
      const declarados = comIa(() =>
        HttpResponse.json({
          items: [
            { demand: "Caneta azul", itemCode: "77", code: "77", description: "Material de expediente", reason: "Caneta é material de expediente." },
          ],
          warnings: ["A IA leu os 300 itens do plano mais próximos da demanda, de 900."],
        }),
      )
      renderizar(painel())
      expect(await screen.findByText("item 77: Material de expediente")).toBeInTheDocument()
      await userEvent.click(screen.getByRole("button", { name: /É Este Item/ }))
      await waitFor(() => expect(declarados).toHaveLength(1))
      expect(declarados[0]).toEqual({ demand: "Caneta azul", itemCode: "77", note: null })

      await userEvent.click(await screen.findByRole("button", { name: "Procurar no Plano com IA" }))
      expect(await screen.findByText("Sugerido pela IA.")).toBeInTheDocument()
      expect(screen.getByText("Caneta é material de expediente.")).toBeInTheDocument()
      expect(screen.getByText(/300 itens do plano mais próximos/)).toBeInTheDocument()
      // O mesmo item pelos dois caminhos aparece uma vez; o que a IA não achou é dito.
      expect(screen.getAllByRole("button", { name: /É Este Item/ })).toHaveLength(1)
      expect(screen.getByText("A IA não achou no plano item que o abranja.")).toBeInTheDocument()

      await userEvent.click(screen.getByRole("button", { name: /É Este Item/ }))
      await waitFor(() => expect(declarados).toHaveLength(2))
      expect(declarados[1]).toEqual({ demand: "Caneta azul", itemCode: "77", note: null, suggestedByAi: true })
    })

    it("a falha da IA e a da confirmação aparecem, e nada é registrado", async () => {
      responder(FORA)
      comIa(() => HttpResponse.json({ title: "Falha", detail: "A IA não respondeu a tempo." }, { status: 502 }))
      servidor.use(
        http.post(`${urlDaApi}/procurement-processes/${PROCESSO}/pca/declaration`, () => HttpResponse.json({}, { status: 500 })),
      )
      renderizar(painel())
      await userEvent.click(await screen.findByRole("button", { name: "Procurar no Plano com IA" }))
      expect(await screen.findByText(/A IA não respondeu a tempo/)).toBeInTheDocument()
      await userEvent.click(screen.getByRole("button", { name: /É Este Item/ }))
      await waitFor(() => expect(toast).toHaveBeenCalledWith("Não foi possível concluir a solicitação."))
    })

    it("sem plano anexado não há o que procurar", async () => {
      responder({ ...FORA, plan: null, findings: [{ demand: "Caneta azul", foreseen: false }] })
      comIa(() => HttpResponse.json({ items: [], warnings: [] }))
      renderizar(painel())
      expect(await screen.findByText(/Nenhum PCA de 2026 anexado/)).toBeInTheDocument()
      expect(screen.queryByRole("button", { name: "Procurar no Plano com IA" })).not.toBeInTheDocument()
    })

    it("o confirmado diz que a IA sugeriu; o plano que não numera mostra só a descrição", async () => {
      responder(verificacao({
        findings: [{ demand: "Caneta azul", foreseen: true, kind: "WIDENED", description: "Material de expediente" }],
      }))
      renderizar(painel())
      expect(await screen.findByText("Sugerido pela IA e confirmado por você.")).toBeInTheDocument()
      expect(screen.getByText(/, Material de expediente/)).toBeInTheDocument()
    })
  })
})
