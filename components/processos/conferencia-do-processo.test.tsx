import { HttpResponse, http } from "msw"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { ConferenciaDoProcesso } from "@/components/processos/conferencia-do-processo"
import { CHAVE, comDivergencias, divergenciaApi } from "@/lib/teste/conferencia"
import { urlDaApi } from "@/lib/teste/handlers"
import { renderizar, screen, userEvent, waitFor } from "@/lib/teste/renderizar"
import { servidor } from "@/lib/teste/servidor-msw"

const toast = vi.fn()
vi.mock("@/components/shared/providers", () => ({ useToast: () => toast }))
beforeEach(() => {
  toast.mockReset()
  sessionStorage.clear()
})

const PROCESSO = "p-1"
const abrir = (nome = "Ver e Resolver") => screen.findByRole("button", { name: nome }).then((b) => userEvent.click(b))

describe("a Conferência do Processo (§179)", () => {
  it("sem divergência, a capa com documentos diz que está de acordo", async () => {
    renderizar(<ConferenciaDoProcesso processoId={PROCESSO} comTexto />)
    expect(await screen.findByText(/os documentos e o cadastro dizem a mesma coisa/)).toBeInTheDocument()
  })

  it("mostra o que cada um diz, com a frase e o atalho da seção", async () => {
    comDivergencias([divergenciaApi()])
    renderizar(<ConferenciaDoProcesso processoId={PROCESSO} />)

    expect(await screen.findByRole("region", { name: "Conferência do Processo" })).toHaveTextContent(
      "Conferência do Processo (1 divergência aberta)",
    )
    expect(screen.getByText(/TR: 12 meses · Contrato: 24 meses\./)).toBeInTheDocument()
    await abrir()
    expect(screen.getByText("“A vigência é de 12 meses.”")).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Abrir Vigência e Prorrogação (Contrato)" })).toHaveAttribute(
      "href",
      "/processos/documento?id=p-1&tipo=contrato&secao=3",
    )
  })

  it("junta quem diz o mesmo valor (§222)", async () => {
    const base = divergenciaApi()
    const lado = (documentType: string, value: string) => ({ ...base.statements[0]!, documentType, value })
    comDivergencias([{ ...base, statements: [lado("TR", "R$ 10,00"), lado("TR", "R$ 10,00"), lado("ETP", "R$ 8,00"), lado("EDITAL", "R$ 8,00")] }])
    renderizar(<ConferenciaDoProcesso processoId={PROCESSO} />)
    expect(await screen.findByText(/: TR: R\$ 10,00 · ETP e Edital: R\$ 8,00\./)).toBeInTheDocument()
  })

  it("justifica com um motivo pronto, e a linha fica resolvida", async () => {
    const gravadas = comDivergencias([divergenciaApi()])
    renderizar(<ConferenciaDoProcesso processoId={PROCESSO} />)
    await abrir()
    await userEvent.click(screen.getByRole("button", { name: /cita uma alternativa/ }))
    await userEvent.click(screen.getByRole("button", { name: "Salvar Justificativa" }))

    await waitFor(() => expect(toast).toHaveBeenCalledWith("Justificativa salva."))
    expect(gravadas).toEqual([{ chave: CHAVE, texto: "O documento cita uma alternativa que não foi a escolhida." }])
    expect(await screen.findByText(/diferença justificada/)).toBeInTheDocument()
    expect(screen.getByText(/0 divergências abertas/)).toBeInTheDocument()

    await userEvent.click(screen.getByRole("button", { name: "Editar Justificativa" }))
    await userEvent.clear(screen.getByRole("textbox", { name: "Justificativa" }))
    await userEvent.click(screen.getByRole("button", { name: "Salvar Justificativa" }))
    await waitFor(() => expect(toast).toHaveBeenCalledWith("Justificativa retirada."))
    expect(await screen.findByText(/1 divergência aberta/)).toBeInTheDocument()
  })

  it("a recusa diz o motivo", async () => {
    comDivergencias([divergenciaApi()])
    servidor.use(
      http.put(`${urlDaApi}/procurement-processes/:id/check/:chave/justification`, () =>
        HttpResponse.json({ detail: "Escreva a justificativa com 10 a 1.000 caracteres." }, { status: 400 }),
      ),
    )
    renderizar(<ConferenciaDoProcesso processoId={PROCESSO} />)
    await abrir()
    await userEvent.type(screen.getByRole("textbox", { name: "Justificativa" }), "curta")
    await userEvent.click(screen.getByRole("button", { name: "Salvar Justificativa" }))
    await waitFor(() => expect(toast).toHaveBeenCalledWith("Escreva a justificativa com 10 a 1.000 caracteres."))
  })

  it("no editor, só as do documento, e o atalho dele troca de seção", async () => {
    comDivergencias([
      divergenciaApi(),
      divergenciaApi({
        key: "e".repeat(64),
        subjectLabel: "quantidade do item",
        item: "Cadeira giratória",
        statements: [
          { value: "120 Unidade", sentence: "120 Unidade" },
          { documentType: "EDITAL", value: "100 Unidade", sentence: "São 100 unidades." },
        ],
      }),
    ])
    const ir = vi.fn()
    renderizar(<ConferenciaDoProcesso processoId={PROCESSO} tipo="TR" onIrParaSecao={ir} />)
    await abrir()
    expect(screen.queryByText(/Cadeira giratória/)).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Ir para a Seção" }))
    expect(ir).toHaveBeenCalledWith("8")
    expect(screen.getByRole("link", { name: "Abrir Vigência e Prorrogação (Contrato)" })).toBeInTheDocument()
  })

  it("mostra o item e o cadastro, e o arquivo feito fora abre pelo documento", async () => {
    comDivergencias([
      divergenciaApi({
        subjectLabel: "quantidade do item",
        item: "Cadeira giratória",
        statements: [
          { value: "120 Unidade", sentence: "120 Unidade" },
          { documentType: "EDITAL", value: "100 Unidade", sentence: "São 100 unidades." },
        ],
      }),
    ])
    renderizar(<ConferenciaDoProcesso processoId={PROCESSO} />)
    expect(await screen.findByText("Quantidade do item · Cadeira giratória")).toBeInTheDocument()
    await abrir()
    expect(screen.getByText("Cadastro do Processo")).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Abrir Edital de Licitação (Edital)" })).toHaveTextContent("Abrir o Documento")
  })

  it("no objeto, não repete os textos na linha", async () => {
    comDivergencias([divergenciaApi({ subjectLabel: "objeto" })])
    renderizar(<ConferenciaDoProcesso processoId={PROCESSO} />)
    expect(await screen.findByText(/o texto não fala do objeto do processo/)).toBeInTheDocument()
  })

  it("a consulta em erro se diz, com nova tentativa", async () => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/check`, () =>
        HttpResponse.json({ detail: "Não foi possível conferir." }, { status: 500 }),
      ),
    )
    renderizar(<ConferenciaDoProcesso processoId={PROCESSO} comTexto />)
    expect(await screen.findByRole("button", { name: /Tentar/ })).toBeInTheDocument()
    comDivergencias([divergenciaApi()])
    await userEvent.click(screen.getByRole("button", { name: /Tentar/ }))
    expect(await screen.findByText(/1 divergência aberta/)).toBeInTheDocument()
  })
})
