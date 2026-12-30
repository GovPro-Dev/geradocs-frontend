import { HttpResponse, http } from "msw"
import { beforeEach, describe, expect, it } from "vitest"

import { EscolhasDoEditalDoProcesso } from "@/components/processos/escolhas-do-edital"
import { Providers } from "@/components/shared/providers"
import { urlDaApi } from "@/lib/teste/handlers"
import { cleanup, renderizar, screen, userEvent, waitFor } from "@/lib/teste/renderizar"
import { servidor } from "@/lib/teste/servidor-msw"
import { comOrcamentoSigiloso } from "@/lib/teste/valor-da-contratacao"
import type { Modalidade, TipoDocumento } from "@/lib/types"

/** As escolhas do edital e da ata na capa do processo: opcionais, sem travar nada (ADR-190 do back-end). */
const PROCESSO = "3f2b1a00-1111-4222-8333-444455556666"
const ROTA = `${urlDaApi}/procurement-processes/${PROCESSO}/instrument-decisions`

const NADA = {
  accreditationHypothesis: null, disputeMode: null, bidInterval: null, platform: null, publicBudget: null,
  priceRegistration: null, ataTermMonths: null, ataRenewal: null, ataAdhesion: null, ataMinimumQuantity: null,
}

let gravado: unknown = null

function comEscolhas(iniciais: object = {}) {
  let atual = iniciais
  servidor.use(
    http.get(ROTA, () => HttpResponse.json(atual)),
    http.put(ROTA, async ({ request }) => {
      gravado = await request.json()
      atual = Object.fromEntries(Object.entries(gravado as object).filter(([, valor]) => valor !== null))
      return HttpResponse.json(atual)
    }),
  )
}

const tela = (modalidade: Modalidade = "Pregão Eletrônico", documentos: TipoDocumento[] = ["Edital"], somenteLeitura = false) =>
  renderizar(
    <Providers>
      <EscolhasDoEditalDoProcesso
        processoId={PROCESSO}
        modalidade={modalidade}
        documentos={documentos}
        somenteLeitura={somenteLeitura}
      />
    </Providers>,
  )

async function escolher(campo: RegExp, opcao: string) {
  await userEvent.click(screen.getByRole("button", { name: campo }))
  await userEvent.click(screen.getByRole("option", { name: opcao }))
}

beforeEach(() => {
  window.sessionStorage.clear()
  gravado = null
})

describe("escolhas do edital e da ata", () => {
  it("no pregão, grava a disputa e as regras da ata, e resume o decidido", async () => {
    comEscolhas()
    tela()
    expect(await screen.findByText(/Nenhuma informada\. São opcionais/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Informar Escolhas" }))

    expect(screen.queryByRole("button", { name: /Hipótese do Credenciamento/ })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: /Vigência Inicial da Ata/ })).not.toBeInTheDocument()
    await escolher(/Modo de Disputa/, "Aberto e Fechado")
    await userEvent.type(screen.getByRole("textbox", { name: /Intervalo Mínimo/ }), " R$ 0,50 ")
    await userEvent.type(screen.getByRole("textbox", { name: /Plataforma/ }), "Compras.gov.br")
    await waitFor(() => expect(screen.getByRole("button", { name: /Publicar o Orçamento/ })).toBeInTheDocument())
    await escolher(/Publicar o Orçamento/, "Sim")
    await escolher(/Registro de Preços/, "Sim")
    await escolher(/Vigência Inicial da Ata/, "12 meses")
    await escolher(/Renovar o Quantitativo/, "Não")
    await escolher(/Aceitar Adesão/, "Sim")
    await userEvent.type(screen.getByRole("textbox", { name: /Quantidade Mínima/ }), "100% do item")
    await userEvent.click(screen.getByRole("button", { name: "Gravar Escolhas" }))

    expect(
      await screen.findByText(
        /Disputa: aberto e fechado\. Intervalo entre lances: R\$ 0,50\. Plataforma: Compras\.gov\.br\. Orçamento publicado no edital\. Com registro de preços\. Ata de 12 meses\. Renovação do quantitativo não admitida\. Adesão de outros órgãos admitida\. Quantidade mínima: 100% do item\./,
      ),
    ).toBeInTheDocument()
    expect(gravado).toEqual({
      ...NADA, disputeMode: "OPEN_CLOSED", bidInterval: "R$ 0,50", platform: "Compras.gov.br", publicBudget: true,
      priceRegistration: true, ataTermMonths: 12, ataRenewal: false, ataAdhesion: true, ataMinimumQuantity: "100% do item",
    })
    expect(screen.getByText("Escolhas gravadas. A IA passa a escrever as cláusulas com elas.")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Gravar Escolhas" })).not.toBeInTheDocument()
  })

  it("sem registro de preços as regras da ata saem; no modo fechado, o intervalo entre lances", async () => {
    comEscolhas({ disputeMode: "OPEN", bidInterval: "1%", priceRegistration: true, ataTermMonths: 1, ataAdhesion: false })
    tela("Dispensa Art. 75", ["Aviso"])
    expect(await screen.findByText(/Ata de 1 mês\. Adesão de outros órgãos não admitida\./)).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Alterar Escolhas" }))
    await escolher(/Modo de Disputa/, "Fechado")
    expect(screen.queryByRole("textbox", { name: /Intervalo/ })).not.toBeInTheDocument()
    await escolher(/Registro de Preços/, "Não")
    await userEvent.click(screen.getByRole("button", { name: "Gravar Escolhas" }))
    expect(await screen.findByText(/Disputa: fechado\. Sem registro de preços\./)).toBeInTheDocument()
    expect(gravado).toEqual({ ...NADA, disputeMode: "CLOSED", priceRegistration: false })
  })

  it("o credenciamento pede a hipótese, e a contratação sem disputa não pergunta de lances", async () => {
    comEscolhas({ accreditationHypothesis: "HIPOTESE_NOVA" })
    comOrcamentoSigiloso("Mercado concentrado.")
    tela("Credenciamento", ["TR"])
    await userEvent.click(await screen.findByRole("button", { name: "Informar Escolhas" }))
    expect(screen.queryByRole("button", { name: /Modo de Disputa/ })).not.toBeInTheDocument()
    await escolher(/Hipótese do Credenciamento/, "Mercados fluidos (Art. 79, III)")
    // Com o sigilo declarado, não se pergunta se o orçamento é público.
    expect(screen.queryByRole("button", { name: /Publicar o Orçamento/ })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Gravar Escolhas" }))
    expect(await screen.findByText(/Hipótese do credenciamento: Mercados fluidos \(Art\. 79, III\)\./)).toBeInTheDocument()
    expect(gravado).toEqual({ ...NADA, accreditationHypothesis: "DYNAMIC_MARKET" })
    cleanup()

    comEscolhas()
    tela("Dispensa Art. 75", ["TR"])
    await userEvent.click(await screen.findByRole("button", { name: "Informar Escolhas" }))
    expect(screen.queryByRole("button", { name: /Modo de Disputa/ })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: /Hipótese/ })).not.toBeInTheDocument()
  })

  it("o texto longo é recusado antes de gravar, a falha é dita, o digitado volta e cancelar descarta", async () => {
    comEscolhas()
    tela()
    await userEvent.click(await screen.findByRole("button", { name: "Informar Escolhas" }))
    const plataforma = () => screen.getByRole("textbox", { name: /Plataforma/ })
    await userEvent.click(plataforma())
    await userEvent.paste("x".repeat(121))
    expect(screen.getByRole("button", { name: "Gravar Escolhas" })).toBeDisabled()
    expect(screen.getByRole("button", { name: "Gravar Escolhas" })).toHaveAccessibleDescription(
      "O nome da plataforma vai até 120 caracteres.",
    )
    await userEvent.clear(plataforma())
    await userEvent.type(plataforma(), "BLL")
    servidor.use(http.put(ROTA, () => HttpResponse.json({ title: "x", detail: "O processo está encerrado." }, { status: 400 })))
    await userEvent.click(screen.getByRole("button", { name: "Gravar Escolhas" }))
    expect(await screen.findByText("O processo está encerrado.")).toBeInTheDocument()

    cleanup()
    tela()
    expect(await screen.findByRole("textbox", { name: /Plataforma/ })).toHaveValue("BLL")
    await userEvent.click(screen.getByRole("button", { name: "Cancelar" }))
    await userEvent.click(screen.getByRole("button", { name: "Informar Escolhas" }))
    expect(plataforma()).toHaveValue("")
  })

  it("no processo encerrado só se lê, e a falha ao ler é dita", async () => {
    comEscolhas({ platform: "BLL" })
    tela("Pregão Eletrônico", ["Edital"], true)
    expect(await screen.findByText(/Plataforma: BLL\./)).toBeInTheDocument()
    expect(screen.queryByRole("button")).not.toBeInTheDocument()
    cleanup()
    servidor.use(http.get(ROTA, () => HttpResponse.json({}, { status: 500 })))
    tela()
    expect(
      await screen.findByText("Não foi possível ler as escolhas do edital e da ata.", {}, { timeout: 4000 }),
    ).toBeInTheDocument()
  })
})
