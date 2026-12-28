import { HttpResponse, http } from "msw"
import { describe, expect, it, vi } from "vitest"

import { EstimativaDoProcesso } from "@/components/documentos/estimativa-do-processo"
import { comEstimativaQueGrava } from "@/lib/teste/estimativa"
import { problema, processoApi } from "@/lib/teste/fixtures-api"
import { urlDaApi } from "@/lib/teste/handlers"
import { comPrecoDeReferencia, itemDaReferenciaApi, referenciaApi } from "@/lib/teste/preco-de-referencia"
import { renderizar, screen, userEvent } from "@/lib/teste/renderizar"
import { servidor } from "@/lib/teste/servidor-msw"

/**
 * O seletor da estimativa com a forma de cálculo que esta versão da tela não conhece.
 *
 * O servidor da API, mais novo que a tela, pode ter gravado no processo uma forma que ela não sabe
 * nomear. A forma está declarada: o seletor não pede a escolha como se nada houvesse, não a apaga
 * sozinho e não trava a troca por uma das formas que a tela conhece.
 */
const FORMA_NOVA = "TRIMMED_MEAN"
const NAO_CONHECIDA =
  "Esta versão da tela não conhece a forma de cálculo declarada no processo. Recarregue a página para atualizar."

const opcoesDaForma = async () => (await screen.findAllByRole("option")).map((opcao) => opcao.textContent)

describe("a forma de cálculo que a tela não conhece, no seletor da estimativa", () => {
  it("diz que há forma declarada e que recarregar atualiza, sem pedir a escolha", async () => {
    comEstimativaQueGrava({ priceEstimationMethod: FORMA_NOVA })
    renderizar(<EstimativaDoProcesso processoId={processoApi.id} comFonte={false} />)

    const campo = await screen.findByRole("button", { name: "Forma de Cálculo" })
    expect(campo).toHaveTextContent("Forma declarada no processo")
    expect(screen.getByText(NAO_CONHECIDA)).toBeInTheDocument()
    expect(screen.queryByText("Selecione a forma de cálculo...")).not.toBeInTheDocument()

    // Nada trava: as formas que a tela conhece seguem na lista, sem o convite de quem não declarou.
    expect(campo).toBeEnabled()
    await userEvent.click(campo)
    expect(await opcoesDaForma()).toEqual([
      "Média dos preços obtidos",
      "Mediana dos preços obtidos",
      "Menor dos preços obtidos",
    ])
  })

  it("escolher outra forma grava a escolha, e o aviso sai", async () => {
    const gravadas = comEstimativaQueGrava({ priceEstimationMethod: FORMA_NOVA })
    renderizar(<EstimativaDoProcesso processoId={processoApi.id} comFonte={false} />)

    const campo = await screen.findByRole("button", { name: "Forma de Cálculo" })
    await userEvent.click(campo)
    await userEvent.click(await screen.findByRole("option", { name: "Mediana dos preços obtidos" }))

    await vi.waitFor(() => expect(gravadas).toEqual([{ method: "MEDIAN", source: null }]))
    await vi.waitFor(() => expect(campo).toHaveTextContent("Mediana dos preços obtidos"))
    expect(screen.queryByText(NAO_CONHECIDA)).not.toBeInTheDocument()
  })

  it("a forma antiga escrita no texto da seção não sobrescreve a forma declarada no processo", async () => {
    // Sem a forma no processo, a que vivia no texto é gravada nele. Com a forma declarada, mesmo sem nome, não.
    const gravadas = comEstimativaQueGrava({ priceEstimationMethod: FORMA_NOVA })
    renderizar(<EstimativaDoProcesso processoId={processoApi.id} comFonte={false} legado={{ metodo: "media" }} />)

    expect(await screen.findByText(NAO_CONHECIDA)).toBeInTheDocument()
    // Tempo para a gravação indevida chegar, se houvesse uma.
    await new Promise((pronto) => setTimeout(pronto, 50))
    expect(gravadas).toEqual([])
  })

  it("no processo encerrado, o resumo diz que há forma declarada", async () => {
    comEstimativaQueGrava(
      { priceEstimationMethod: FORMA_NOVA },
      { status: "CLOSED", closedAt: "2026-10-01T10:00:00-03:00", stage: "CLOSED" },
    )
    renderizar(<EstimativaDoProcesso processoId={processoApi.id} />)

    const resumo = (await screen.findByText(/Estimativa do processo:/)).parentElement
    expect(resumo).toHaveTextContent("Estimativa do processo: Forma de cálculo declarada.")
    expect(resumo).not.toHaveTextContent("não declarada")
  })

  it("sem forma declarada, o campo segue pedindo a escolha, sem o aviso", async () => {
    comEstimativaQueGrava()
    renderizar(<EstimativaDoProcesso processoId={processoApi.id} comFonte={false} />)

    expect(await screen.findByRole("button", { name: "Forma de Cálculo" })).toHaveTextContent(
      "Selecione a forma de cálculo...",
    )
    expect(screen.queryByText(NAO_CONHECIDA)).not.toBeInTheDocument()
  })
})

describe("o motivo de trocar a forma de cálculo (§189)", () => {
  const trocarPara = async (forma: string) => {
    await userEvent.click(await screen.findByRole("button", { name: "Forma de Cálculo" }))
    await userEvent.click(await screen.findByRole("option", { name: forma }))
  }
  const abrir = (forma: string | null, comPreco = true) => {
    const gravadas = comEstimativaQueGrava({ priceEstimationMethod: forma })
    comPrecoDeReferencia(referenciaApi({ items: [itemDaReferenciaApi({ quotes: comPreco ? 3 : 0 })] }))
    renderizar(<EstimativaDoProcesso processoId={processoApi.id} comFonte={false} />)
    return gravadas
  }

  it("com forma já escolhida e preço na pesquisa, oferece o motivo, de um toque", async () => {
    const gravadas = abrir("MEAN")
    await trocarPara("Mediana dos preços obtidos")

    expect(gravadas).toEqual([])
    await userEvent.click(screen.getByRole("button", { name: "Há preço muito acima ou abaixo dos outros." }))
    await userEvent.click(screen.getByRole("button", { name: "Trocar a Forma de Cálculo" }))
    await vi.waitFor(() =>
      expect(gravadas).toEqual([
        { method: "MEDIAN", source: null, reason: "Há preço muito acima ou abaixo dos outros." },
      ]),
    )
    expect(screen.queryByRole("textbox", { name: "Motivo (Opcional)" })).not.toBeInTheDocument()
  })

  it("sem motivo, a troca segue; e manter a atual não grava nem guarda o motivo", async () => {
    const gravadas = abrir("MEAN")
    await trocarPara("Mediana dos preços obtidos")
    await userEvent.type(screen.getByRole("textbox", { name: "Motivo (Opcional)" }), "Rascunho")
    await userEvent.click(screen.getByRole("button", { name: "Manter a Atual" }))
    expect(gravadas).toEqual([])

    await trocarPara("Menor dos preços obtidos")
    expect(screen.getByRole("textbox", { name: "Motivo (Opcional)" })).toHaveValue("")
    await userEvent.click(screen.getByRole("button", { name: "Trocar a Forma de Cálculo" }))
    await vi.waitFor(() => expect(gravadas).toEqual([{ method: "LOWEST", source: null }]))
  })

  it("a troca recusada mantém a escolha e o motivo, e a tentativa seguinte grava os dois", async () => {
    const gravadas = abrir("MEAN")
    let recusas = 0
    servidor.use(
      http.put(
        `${urlDaApi}/procurement-processes/:id/price-estimation`,
        () => {
          recusas += 1
          return HttpResponse.json(problema(500, "Falha"), { status: 500 })
        },
        { once: true },
      ),
    )
    await trocarPara("Mediana dos preços obtidos")
    await userEvent.type(screen.getByRole("textbox", { name: "Motivo (Opcional)" }), "Há um preço fora")
    await userEvent.click(screen.getByRole("button", { name: "Trocar a Forma de Cálculo" }))

    await vi.waitFor(() => expect(recusas).toBe(1))
    await vi.waitFor(() => expect(screen.getByRole("button", { name: "Trocar a Forma de Cálculo" })).toBeEnabled())
    expect(screen.getByRole("textbox", { name: "Motivo (Opcional)" })).toHaveValue("Há um preço fora")
    expect(screen.getByRole("button", { name: "Forma de Cálculo" })).toHaveTextContent("Mediana dos preços obtidos")
    expect(gravadas).toEqual([])

    await userEvent.click(screen.getByRole("button", { name: "Trocar a Forma de Cálculo" }))
    await vi.waitFor(() => expect(gravadas).toEqual([{ method: "MEDIAN", source: null, reason: "Há um preço fora" }]))
    await vi.waitFor(() =>
      expect(screen.queryByRole("textbox", { name: "Motivo (Opcional)" })).not.toBeInTheDocument(),
    )
  })

  it("outra forma escolhida enquanto a primeira grava segue esperando a confirmação", async () => {
    const gravadas = abrir("MEAN")
    let responder = () => {}
    const espera = new Promise<void>((pronto) => {
      responder = pronto
    })
    servidor.use(
      http.put(
        `${urlDaApi}/procurement-processes/:id/price-estimation`,
        async () => {
          await espera
          return HttpResponse.json({ ...processoApi, priceEstimationMethod: "MEDIAN" })
        },
        { once: true },
      ),
    )
    await trocarPara("Mediana dos preços obtidos")
    await userEvent.click(screen.getByRole("button", { name: "Trocar a Forma de Cálculo" }))
    expect(await screen.findByRole("button", { name: "Gravando..." })).toBeDisabled()
    await trocarPara("Menor dos preços obtidos")
    responder()

    const trocar = await screen.findByRole("button", { name: "Trocar a Forma de Cálculo" })
    expect(screen.getByRole("button", { name: "Forma de Cálculo" })).toHaveTextContent("Menor dos preços obtidos")
    await userEvent.click(trocar)
    await vi.waitFor(() => expect(gravadas).toEqual([{ method: "LOWEST", source: null }]))
  })

  it("ao fechar o quadro, o foco volta à forma de cálculo", async () => {
    abrir("MEAN")
    await trocarPara("Mediana dos preços obtidos")
    await userEvent.click(screen.getByRole("button", { name: "Manter a Atual" }))
    const campo = screen.getByRole("button", { name: "Forma de Cálculo" })
    expect(campo).toHaveFocus()

    await trocarPara("Mediana dos preços obtidos")
    await userEvent.click(screen.getByRole("button", { name: "Trocar a Forma de Cálculo" }))
    await vi.waitFor(() =>
      expect(screen.queryByRole("textbox", { name: "Motivo (Opcional)" })).not.toBeInTheDocument(),
    )
    expect(campo).toHaveFocus()
  })

  it("escolher de novo a forma gravada desfaz a troca pendente", async () => {
    const gravadas = abrir("MEAN")
    await trocarPara("Mediana dos preços obtidos")
    await trocarPara("Média dos preços obtidos")
    expect(screen.queryByRole("button", { name: "Trocar a Forma de Cálculo" })).not.toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Forma de Cálculo" })).toHaveTextContent("Média dos preços obtidos")
    expect(gravadas).toEqual([])
  })

  it.each([
    ["na primeira escolha", null, true],
    ["sem preço na pesquisa", "MEAN", false],
  ] as const)("%s, grava na hora, sem perguntar", async (_, forma, comPreco) => {
    const gravadas = abrir(forma, comPreco)
    await trocarPara("Mediana dos preços obtidos")
    await vi.waitFor(() => expect(gravadas).toEqual([{ method: "MEDIAN", source: null }]))
    expect(screen.queryByRole("textbox", { name: "Motivo (Opcional)" })).not.toBeInTheDocument()
  })
})
