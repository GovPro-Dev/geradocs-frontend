import { HttpResponse, http } from "msw"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { CalculoDaQuantidade } from "@/components/documentos/calculo-da-quantidade"
import { processoApi } from "@/lib/teste/fixtures-api"
import { urlDaApi } from "@/lib/teste/handlers"
import { renderizar, screen, userEvent, waitFor } from "@/lib/teste/renderizar"
import { servidor } from "@/lib/teste/servidor-msw"

const toast = vi.hoisted(() => vi.fn())
vi.mock("@/components/shared/providers", () => ({ useToast: () => toast }))

const variavel = (code: string, label: string) => ({
  code, label, unit: "unidades", whereFound: "inventário", percent: false, zeroAllowed: true,
})
const metodos = [
  {
    code: "COMPUTERS", label: "Computadores", formula: "Usuários − equipamentos", rationale: "cada um usa um",
    unit: "equipamentos", variables: [variavel("activeUsers", "Usuários ativos"), variavel("reusable", "Aproveitáveis")],
  },
  {
    code: "SOFTWARE", label: "Software", formula: "Usuários − licenças", rationale: "a licença acompanha quem usa",
    unit: "licenças", variables: [variavel("users", "Usuários com acesso")],
  },
]
const vazio = { methods: metodos, suggested: "COMPUTERS", estimate: null }
const incompleto = {
  ...vazio,
  estimate: {
    method: "COMPUTERS", unit: null, sources: {}, places: [{ name: "Escola", values: { activeUsers: 30 } }],
    margin: null, marginReason: null, missing: ["Aproveitáveis (Escola)", "Fonte e período de: Usuários ativos"],
    results: [], closing: [], total: null, memory: null,
  },
}
const completo = {
  ...vazio,
  estimate: {
    method: "COMPUTERS", unit: "kits", sources: { activeUsers: "lotação", reusable: "inventário" },
    places: [{ name: "Escola", values: { activeUsers: 30, reusable: 12 } }], margin: 10, marginReason: "turmas",
    missing: [], results: [{ name: "Escola", steps: ["30 − 12 = 18."] }], closing: ["Margem de 10%: 19,8."],
    total: "20 kits", memory: "Memória pronta.",
  },
}
const rota = `${urlDaApi}/procurement-processes/:id/quantity-estimate`
let gravados: Record<string, unknown>[] = []

function comServidor(inicial: object, { depois = completo as object, falha = false, encerrado = false } = {}) {
  const erro = () => HttpResponse.json({ detail: "Recusado." }, { status: 400 })
  servidor.use(
    http.get(`${urlDaApi}/procurement-processes/:id`, () =>
      HttpResponse.json({ ...processoApi, ...(encerrado ? { closedAt: "2026-12-20T12:00:00Z" } : {}) }),
    ),
    http.get(rota, () => HttpResponse.json(inicial)),
    http.put(rota, async ({ request }) => {
      gravados.push((await request.json()) as Record<string, unknown>)
      return falha ? erro() : HttpResponse.json(depois)
    }),
    http.delete(rota, () => (falha ? erro() : HttpResponse.json(vazio))),
  )
}

const abrir = (onLevarAoTexto = vi.fn()) =>
  renderizar(<CalculoDaQuantidade processoId="p1" onLevarAoTexto={onLevarAoTexto} />)

describe("cálculo da quantidade (decisão 203)", () => {
  beforeEach(() => {
    gravados = []
    toast.mockClear()
  })

  it("a pessoa informa os dados, e a conta volta com os passos", async () => {
    comServidor(vazio)
    abrir()
    await userEvent.click(await screen.findByRole("button", { name: "Calcular a Quantidade" }))
    expect(screen.getByText("Usuários − equipamentos. Serve quando cada um usa um.")).toBeVisible()

    await userEvent.type(screen.getByLabelText("Local ou unidade 1"), "Escola")
    await userEvent.type(screen.getByLabelText("Usuários ativos (unidades)"), "30")
    await userEvent.type(screen.getByLabelText("Fonte: Usuários ativos"), "lotação")
    await userEvent.type(screen.getByLabelText("Unidade do resultado (opcional)"), "kits")
    await userEvent.type(screen.getByLabelText("Margem de segurança (%, opcional)"), "10")
    await userEvent.type(screen.getByLabelText("Motivo da margem"), "turmas")
    await userEvent.click(screen.getByRole("button", { name: "Adicionar Local" }))
    await userEvent.type(screen.getByLabelText("Local ou unidade 2"), "Creche")
    await userEvent.click(screen.getByRole("button", { name: /Remover\s*o local 2/ }))
    await userEvent.click(screen.getByRole("button", { name: "Calcular" }))

    expect(await screen.findByText("Quantidade calculada: 20 kits")).toBeVisible()
    expect(screen.getByText("Escola: 30 − 12 = 18.")).toBeVisible()
    expect(screen.getByText("Margem de 10%: 19,8.")).toBeVisible()
    expect(gravados).toEqual([
      {
        method: "COMPUTERS", unit: "kits", sources: { activeUsers: "lotação" },
        places: [{ name: "Escola", values: { activeUsers: 30 } }], margin: 10, marginReason: "turmas",
      },
    ])
  })

  it("com a conta fechada, leva a memória ao texto; retirar volta ao começo", async () => {
    comServidor(completo)
    const levar = vi.fn()
    abrir(levar)
    await userEvent.click(await screen.findByRole("button", { name: "Levar a Memória ao Texto" }))
    expect(levar).toHaveBeenCalledWith("Memória pronta.")

    await userEvent.click(screen.getByRole("button", { name: "Ver e Editar os Dados" }))
    expect(screen.getByLabelText("Aproveitáveis (unidades)")).toHaveValue("12,00")
    await userEvent.click(screen.getByRole("button", { name: "Retirar o Cálculo" }))
    await waitFor(() => expect(screen.getByLabelText("Aproveitáveis (unidades)")).toHaveValue(""))
    expect(screen.queryByRole("button", { name: "Levar a Memória ao Texto" })).not.toBeInTheDocument()
  })

  it("diz o que falta, e a troca de método pede outros dados", async () => {
    comServidor(incompleto, { depois: incompleto })
    abrir()
    expect(await screen.findByText("Faltam 2 dados para fechar a conta.")).toBeVisible()
    await userEvent.click(screen.getByRole("button", { name: "Ver e Editar os Dados" }))
    expect(screen.getByText("Aproveitáveis (Escola)")).toBeVisible()
    await userEvent.click(screen.getByRole("button", { name: "Calcular" }))
    await waitFor(() => expect(toast).toHaveBeenCalledWith("Dados gravados. Veja o que ainda falta."))

    await userEvent.click(screen.getByLabelText("Método"))
    await userEvent.click(screen.getByRole("option", { name: "Software" }))
    expect(screen.getByLabelText("Usuários com acesso (unidades)")).toBeVisible()
    await userEvent.click(screen.getByRole("button", { name: "Fechar" }))
    expect(screen.queryByLabelText("Método")).not.toBeInTheDocument()
  })

  it("a recusa do servidor aparece, ao gravar e ao retirar", async () => {
    comServidor(
      { ...incompleto, estimate: { ...incompleto.estimate, missing: ["Aproveitáveis (Escola)"] } },
      { falha: true },
    )
    abrir()
    expect(await screen.findByText("Falta 1 dado para fechar a conta.")).toBeVisible()
    await userEvent.click(screen.getByRole("button", { name: "Ver e Editar os Dados" }))
    await userEvent.click(screen.getByRole("button", { name: "Calcular" }))
    await waitFor(() => expect(toast).toHaveBeenCalledTimes(1))
    await userEvent.click(screen.getByRole("button", { name: "Retirar o Cálculo" }))
    await waitFor(() => expect(toast).toHaveBeenCalledTimes(2))
  })

  it("não aparece com o processo encerrado", async () => {
    comServidor(vazio, { encerrado: true })
    const { container } = abrir()
    await waitFor(() => expect(container).toBeEmptyDOMElement())
  })
})
