import { HttpResponse, http } from "msw"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { NormaDaPesquisaDePrecos } from "@/components/normas/norma-da-pesquisa"
import { comNormaDaPesquisa, normaDaPesquisaApi, normaQueValeApi, parametrosDaIn65Api } from "@/lib/teste/conferencia-da-pesquisa"
import { problema } from "@/lib/teste/fixtures-api"
import { urlDaApi } from "@/lib/teste/handlers"
import { renderizar, screen, userEvent, waitFor } from "@/lib/teste/renderizar"
import { servidor } from "@/lib/teste/servidor-msw"

const toast = vi.fn()
vi.mock("@/components/shared/providers", async (original) => ({
  ...(await original<typeof import("@/components/shared/providers")>()),
  useToast: () => toast,
}))

beforeEach(() => toast.mockReset())

/**
 * O quadro Pesquisa de Preços de Normas do Órgão (§172; ADR-157 do back-end).
 *
 * <p>Todo servidor lê a norma que vale; só a coordenação troca. A IN 65 e a lei têm parâmetros fixos; a
 * norma do órgão leva os dela, dentro dos tetos da lei.
 */
const norma = (extras: Record<string, unknown>) => ({
  id: "0b4f1c2e-1111-4222-8333-444455556666",
  kind: "DECREE",
  kindLabel: "Decreto",
  number: "10.210",
  publishedOn: "2025-03-05",
  title: "Regulamenta a pesquisa de preços",
  notes: null,
  status: "IN_FORCE",
  revokedAt: null,
  revocationNote: null,
  currentFile: {
    version: 1,
    fileName: "decreto.pdf",
    mediaType: "application/pdf",
    byteSize: 1024,
    sha256: "a".repeat(64),
    textAvailable: true,
    textCharacters: 100,
    uploadedAt: "2026-10-13T12:00:00Z",
    current: true,
  },
  createdAt: "2026-10-13T12:00:00Z",
  updatedAt: "2026-10-13T12:00:00Z",
  version: 1,
  ...extras,
})
const DECRETO = norma({})
const REVOGADA = norma({ id: "0b4f1c2e-2222-4222-8333-444455556666", number: "8.000", status: "REVOKED" })
const ACORDAO = norma({ id: "0b4f1c2e-3333-4222-8333-444455556666", kind: "JURISPRUDENCE", kindLabel: "Jurisprudência", number: "Acórdão 1.234/2024-TCU-Plenário" })

function comNormas(normas: unknown[]) {
  servidor.use(http.get(`${urlDaApi}/regulations`, () => HttpResponse.json(normas)))
}

/** Guarda o corpo de cada troca e responde o que o teste diz. */
function comTroca(resposta: object) {
  const corpos: unknown[] = []
  servidor.use(
    http.put(`${urlDaApi}/price-search/research-norm`, async ({ request }) => {
      corpos.push(await request.json())
      return HttpResponse.json(resposta)
    }),
  )
  return corpos
}

const escolher = async (seletor: string, opcao: string | RegExp) => {
  await userEvent.click(screen.getByRole("button", { name: seletor }))
  await userEvent.click(screen.getByRole("option", { name: opcao }))
}

describe("pesquisa de preços: a norma da entidade", () => {
  it("o servidor lê a norma que vale e os parâmetros dela, sem poder trocar", async () => {
    renderizar(<NormaDaPesquisaDePrecos coordenador={false} />)

    expect(await screen.findByText("IN SEGES/ME nº 65/2021")).toBeInTheDocument()
    expect(screen.getByRole("heading", { name: "Pesquisa de Preços" })).toBeInTheDocument()
    expect(screen.getByText(/mínimo de 3 preços por item · contratação similar de até 12 meses/)).toBeInTheDocument()
    expect(screen.getByText("Já vem com o GeraDocs e vale até o órgão escolher outra norma.")).toBeInTheDocument()
    expect(screen.getByText("Quem escolhe a norma é a coordenação do órgão.")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Alterar Norma" })).not.toBeInTheDocument()
  })

  it("a norma escolhida que saiu de vigor é avisada: vale a Instrução Normativa 65 até a troca", async () => {
    comNormaDaPesquisa(
      normaDaPesquisaApi({
        configured: { ...parametrosDaIn65Api, kind: "ORGANIZATION", regulationId: REVOGADA.id },
        effective: normaQueValeApi({ reason: "REGULATION_NOT_IN_FORCE", regulationCitation: "Decreto nº 8.000, de 05/03/2025" }),
      }),
    )
    renderizar(<NormaDaPesquisaDePrecos coordenador />)

    expect(
      await screen.findByText(
        "Decreto nº 8.000, de 05/03/2025 não está mais em vigor: vale a Instrução Normativa 65 até o órgão escolher outra norma.",
      ),
    ).toBeInTheDocument()
    expect(screen.queryByText("Quem escolhe a norma é a coordenação do órgão.")).not.toBeInTheDocument()
  })

  it("a norma escolhida e em vigor aparece só com o nome e os parâmetros", async () => {
    comNormaDaPesquisa(
      normaDaPesquisaApi({ effective: normaQueValeApi({ label: "Lei nº 14.133/2021", reason: "CONFIGURED" }) }),
    )
    renderizar(<NormaDaPesquisaDePrecos coordenador />)

    expect(await screen.findByText("Lei nº 14.133/2021")).toBeInTheDocument()
    expect(screen.queryByText(/vale a Instrução Normativa 65/)).not.toBeInTheDocument()
  })

  it("a coordenação troca para só a lei: vai o tipo, e o quadro mostra a resposta", async () => {
    const corpos = comTroca(
      normaDaPesquisaApi({
        configured: { ...parametrosDaIn65Api, kind: "LAW_ONLY", minimumPrices: 1, approvalWhenBelowMinimum: false },
        effective: normaQueValeApi({ label: "Lei nº 14.133/2021", reason: "CONFIGURED" }),
      }),
    )
    renderizar(<NormaDaPesquisaDePrecos coordenador />)

    await userEvent.click(await screen.findByRole("button", { name: "Alterar Norma" }))
    expect(screen.getByText(/Mínimo de 3 preços por item, contratação de até 12 meses, orçamento de até 6 meses e aprovação da autoridade abaixo do mínimo\./)).toBeInTheDocument()
    await escolher("Norma da pesquisa de preços", "Lei nº 14.133/2021")
    expect(screen.getByText(/Sem regulamento próprio: valem só os prazos do Art. 23, § 1º/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Salvar Norma" }))

    await waitFor(() => expect(toast).toHaveBeenCalledWith("Norma da pesquisa de preços salva."))
    expect(corpos).toEqual([{ kind: "LAW_ONLY" }])
    expect(await screen.findByRole("button", { name: "Alterar Norma" })).toBeInTheDocument()
    expect(screen.getByText("Lei nº 14.133/2021")).toBeInTheDocument()
  })

  it("a norma do órgão pede a norma e os parâmetros, e só oferece norma em vigor que não seja jurisprudência", async () => {
    comNormas([DECRETO, REVOGADA, ACORDAO])
    const corpos = comTroca(normaDaPesquisaApi())
    renderizar(<NormaDaPesquisaDePrecos coordenador />)

    await userEvent.click(await screen.findByRole("button", { name: "Alterar Norma" }))
    await escolher("Norma da pesquisa de preços", "Norma do órgão")
    await userEvent.clear(screen.getByRole("textbox", { name: "Mínimo de preços por item" }))
    await userEvent.type(screen.getByRole("textbox", { name: "Mínimo de preços por item" }), "0")
    await userEvent.clear(screen.getByRole("textbox", { name: "Contratação similar, em meses" }))
    await userEvent.type(screen.getByRole("textbox", { name: "Contratação similar, em meses" }), "13")
    await userEvent.clear(screen.getByRole("textbox", { name: "Orçamento de fornecedor, em meses" }))
    await userEvent.type(screen.getByRole("textbox", { name: "Orçamento de fornecedor, em meses" }), "7")
    // Antes da primeira tentativa o formulário não acusa nada.
    expect(screen.queryByText("Escolha a norma do órgão.")).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Salvar Norma" }))

    expect(screen.getByText("Escolha a norma do órgão.")).toBeInTheDocument()
    expect(screen.getByText("De 1 a 10 preços.")).toBeInTheDocument()
    expect(screen.getByText("De 1 a 12 meses (Lei 14.133/21, art. 23, § 1º, II).")).toBeInTheDocument()
    expect(screen.getByText("De 1 a 6 meses (Lei 14.133/21, art. 23, § 1º, IV).")).toBeInTheDocument()
    expect(corpos).toEqual([])

    await userEvent.click(await screen.findByRole("button", { name: "Norma do órgão" }))
    expect(screen.queryByRole("option", { name: /8\.000/ })).not.toBeInTheDocument()
    expect(screen.queryByRole("option", { name: /Acórdão/ })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole("option", { name: "Decreto nº 10.210, de 05/03/2025" }))
    for (const [campo, valor] of [
      ["Mínimo de preços por item", "2"],
      ["Contratação similar, em meses", "10"],
      ["Orçamento de fornecedor, em meses", "4"],
    ] as const) {
      await userEvent.clear(screen.getByRole("textbox", { name: campo }))
      await userEvent.type(screen.getByRole("textbox", { name: campo }), valor)
    }
    await userEvent.click(screen.getByRole("checkbox", { name: /^Pedir quando o item ficar abaixo do mínimo/ }))
    await userEvent.click(screen.getByRole("button", { name: "Salvar Norma" }))

    await waitFor(() =>
      expect(corpos).toEqual([
        {
          kind: "ORGANIZATION",
          regulationId: DECRETO.id,
          minimumPrices: 2,
          similarContractMonths: 10,
          directQuoteMonths: 4,
          approvalWhenBelowMinimum: false,
        },
      ]),
    )
  })

  it("o formulário volta com a norma do órgão já escolhida, e cancelar não grava", async () => {
    comNormas([DECRETO])
    comNormaDaPesquisa(
      normaDaPesquisaApi({
        configured: { ...parametrosDaIn65Api, kind: "ORGANIZATION", regulationId: DECRETO.id, minimumPrices: 2 },
        effective: normaQueValeApi({ label: "Decreto nº 10.210, de 05/03/2025", reason: "CONFIGURED" }),
      }),
    )
    const corpos = comTroca(normaDaPesquisaApi())
    renderizar(<NormaDaPesquisaDePrecos coordenador />)

    await userEvent.click(await screen.findByRole("button", { name: "Alterar Norma" }))
    expect(screen.getByRole("textbox", { name: "Mínimo de preços por item" })).toHaveValue("2")
    expect(await screen.findByRole("button", { name: "Norma do órgão" })).toHaveTextContent("Decreto nº 10.210")
    expect(screen.getByRole("checkbox", { name: /^Pedir quando o item ficar abaixo do mínimo/ })).toBeChecked()
    await userEvent.click(screen.getByRole("button", { name: "Cancelar" }))

    expect(screen.getByRole("button", { name: "Alterar Norma" })).toBeInTheDocument()
    expect(corpos).toEqual([])
  })

  it("a validade da pesquisa é opcional e vai de 1 a 12 meses (§199)", async () => {
    comNormas([DECRETO])
    comNormaDaPesquisa(
      normaDaPesquisaApi({
        configured: { ...parametrosDaIn65Api, kind: "ORGANIZATION", regulationId: DECRETO.id, researchValidityMonths: 6 },
      }),
    )
    const corpos = comTroca(normaDaPesquisaApi())
    renderizar(<NormaDaPesquisaDePrecos coordenador />)

    await userEvent.click(await screen.findByRole("button", { name: "Alterar Norma" }))
    const campo = screen.getByRole("textbox", { name: "Validade da pesquisa, em meses" })
    expect(campo).toHaveValue("6")
    await userEvent.clear(campo)
    await userEvent.type(campo, "13")
    await userEvent.click(screen.getByRole("button", { name: "Salvar Norma" }))
    expect(screen.getByText("De 1 a 12 meses, ou marque Sem prazo próprio.")).toBeInTheDocument()
    expect(corpos).toEqual([])

    await userEvent.clear(campo)
    await userEvent.type(campo, "8")
    await userEvent.click(screen.getByRole("button", { name: "Salvar Norma" }))
    await waitFor(() => expect(corpos).toMatchObject([{ kind: "ORGANIZATION", researchValidityMonths: 8 }]))
  })

  it("sem prazo próprio desabilita a validade, e desmarcar pede os meses (§227)", async () => {
    comNormas([DECRETO])
    comNormaDaPesquisa(
      normaDaPesquisaApi({ configured: { ...parametrosDaIn65Api, kind: "ORGANIZATION", regulationId: DECRETO.id } }),
    )
    const corpos = comTroca(normaDaPesquisaApi())
    renderizar(<NormaDaPesquisaDePrecos coordenador />)

    await userEvent.click(await screen.findByRole("button", { name: "Alterar Norma" }))
    const campo = screen.getByRole("textbox", { name: "Validade da pesquisa, em meses" })
    const semPrazo = screen.getByRole("checkbox", { name: "Sem prazo próprio" })
    expect(semPrazo).toBeChecked()
    expect(campo).toBeDisabled()

    await userEvent.click(semPrazo)
    expect(campo).toBeEnabled()
    await userEvent.click(screen.getByRole("button", { name: "Salvar Norma" }))
    expect(screen.getByText("De 1 a 12 meses, ou marque Sem prazo próprio.")).toBeInTheDocument()
    expect(corpos).toEqual([])

    await userEvent.type(campo, "6")
    await userEvent.click(semPrazo)
    expect(campo).toHaveValue("")
    await userEvent.click(screen.getByRole("button", { name: "Salvar Norma" }))
    await waitFor(() => expect(corpos).toHaveLength(1))
    expect(corpos[0]).not.toHaveProperty("researchValidityMonths")
  })

  it("a norma substituída: o quadro diz qual vale no lugar, e o formulário abre com a nova (§199)", async () => {
    comNormas([DECRETO, REVOGADA])
    const configured = { ...parametrosDaIn65Api, kind: "ORGANIZATION", regulationId: REVOGADA.id, minimumPrices: 2 }
    comNormaDaPesquisa(
      normaDaPesquisaApi({
        configured,
        effective: normaQueValeApi({
          label: "Decreto nº 10.210, de 05/03/2025",
          reason: "REGULATION_REPLACED",
          regulationCitation: "Decreto nº 10.210, de 05/03/2025",
          replacedCitation: "Decreto nº 8.000, de 05/03/2020",
          parameters: { ...configured, regulationId: DECRETO.id },
        }),
      }),
    )
    renderizar(<NormaDaPesquisaDePrecos coordenador />)

    expect(
      await screen.findByText(/^Decreto nº 8\.000, de 05\/03\/2020: norma substituída por Decreto nº 10\.210/),
    ).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Alterar Norma" }))
    expect(await screen.findByRole("button", { name: "Norma do órgão" })).toHaveTextContent("Decreto nº 10.210")
    expect(screen.getByRole("textbox", { name: "Mínimo de preços por item" })).toHaveValue("2")
  })

  it("sem norma em vigor no acervo, diz para cadastrar o regulamento antes", async () => {
    comNormas([REVOGADA])
    renderizar(<NormaDaPesquisaDePrecos coordenador />)

    await userEvent.click(await screen.findByRole("button", { name: "Alterar Norma" }))
    await escolher("Norma da pesquisa de preços", "Norma do órgão")

    expect(await screen.findByText(/Nenhuma norma em vigor\./)).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Norma do órgão" })).not.toBeInTheDocument()
  })

  it("a recusa do servidor aparece, e o formulário segue aberto", async () => {
    servidor.use(
      http.put(`${urlDaApi}/price-search/research-norm`, () =>
        HttpResponse.json(problema(403, "Só a coordenação do órgão altera a norma."), { status: 403 }),
      ),
    )
    renderizar(<NormaDaPesquisaDePrecos coordenador />)

    await userEvent.click(await screen.findByRole("button", { name: "Alterar Norma" }))
    await userEvent.click(screen.getByRole("button", { name: "Salvar Norma" }))

    await waitFor(() => expect(toast).toHaveBeenCalledWith("Só a coordenação do órgão altera a norma."))
    expect(screen.getByRole("button", { name: "Salvar Norma" })).toBeInTheDocument()
  })

  it("a leitura que falha diz o erro e deixa tentar de novo", async () => {
    let tentativas = 0
    servidor.use(
      http.get(`${urlDaApi}/price-search/research-norm`, () => {
        tentativas += 1
        return tentativas === 1
          ? HttpResponse.json(problema(500, "Erro interno."), { status: 500 })
          : HttpResponse.json(normaDaPesquisaApi())
      }),
    )
    renderizar(<NormaDaPesquisaDePrecos coordenador />)

    expect(await screen.findByText("Não foi possível ler a norma da pesquisa de preços.")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Alterar Norma" })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Tentar de Novo" }))

    expect(await screen.findByText("IN SEGES/ME nº 65/2021")).toBeInTheDocument()
  })
})
