import { HttpResponse, http } from "msw"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { AvisosDaPesquisa, AvisosDasEscolhas, AvisosDeCoerencia, AvisosDoTexto, fraseDaCoerencia } from "@/components/documentos/avisos-do-texto"
import { SomenteLeitura } from "@/components/shared/somente-leitura"
import { urlDaApi } from "@/lib/teste/handlers"
import { renderizar, screen, userEvent, waitFor } from "@/lib/teste/renderizar"
import { servidor } from "@/lib/teste/servidor-msw"
import type { AvisoDeCoerencia, AvisoDoTexto } from "@/lib/types"

const toast = vi.fn()
vi.mock("@/components/shared/providers", () => ({ useToast: () => toast }))

const PROCESSO = "3f2b1a00-1111-4222-8333-444455556666"
const BASE = `${urlDaApi}/procurement-processes/${PROCESSO}/documents/ETP`

const PENDENCIA: AvisoDoTexto = {
  chave: "S3:INTERNAL_PENDING:a",
  tipo: "pendencia",
  tipoRotulo: "Pendência interna",
  vaiAoPainel: true,
  secao: { codigo: "3", titulo: "Requisitos" },
  assunto: "verificar",
  frase: "Verificar com o setor de compras.",
}

const LEI: AvisoDoTexto = {
  chave: "S4:REVOKED_FEDERAL_LAW:b",
  tipo: "lei_revogada",
  tipoRotulo: "Lei revogada",
  vaiAoPainel: false,
  secao: { codigo: "4" },
  assunto: "Lei nº 8.666/1993",
  frase: "Nos termos da Lei nº 8.666/1993.",
}

const SEM_SECAO: AvisoDoTexto = { ...LEI, chave: "v0:CHATBOT_TEXT:c", tipo: "chatbot", tipoRotulo: "Texto de chatbot" }
delete (SEM_SECAO as Partial<AvisoDoTexto>).secao

const MODALIDADE: AvisoDeCoerencia = {
  id: "c-1",
  secao: { codigo: "2", titulo: "Fundamentação" },
  origem: { tipo: "cadastro" },
  dadoRotulo: "modalidade",
  antes: "Pregão Eletrônico",
  depois: "Concorrência",
  frase: "Adota-se o pregão eletrônico.",
  criadoEm: "2026-12-16T10:00:00Z",
}

const LOTE: AvisoDeCoerencia = {
  id: "c-2",
  origem: { tipo: "versao", documento: "ETP", versao: 2 },
  dadoRotulo: "lote",
  antes: "lote 3",
  frase: "O lote 3 reúne os insumos.",
  criadoEm: "2026-12-16T11:00:00Z",
}

beforeEach(() => toast.mockReset())

describe("avisos do texto", () => {
  it("sem avisos não mostra nada", () => {
    const { container } = renderizar(<AvisosDoTexto processoId={PROCESSO} tipo="ETP" avisos={[]} />)
    expect(container).toBeEmptyDOMElement()
  })

  it("mostra tipo, seção e frase; só a pendência vai ao painel; Ciente tira o aviso da lista", async () => {
    let ciente = ""
    servidor.use(
      http.post(`${BASE}/warnings/:chave/acknowledge`, ({ params }) => {
        ciente = String(params.chave)
        return new HttpResponse(null, { status: 204 })
      }),
    )
    renderizar(<AvisosDoTexto processoId={PROCESSO} tipo="ETP" avisos={[PENDENCIA, LEI, SEM_SECAO]} />)

    expect(screen.getByRole("heading", { name: "Avisos do Texto (3)" })).toBeInTheDocument()
    expect(screen.getByText(/· Requisitos: “Verificar com o setor de compras\.”/)).toBeInTheDocument()
    expect(screen.getByText(/· Seção 4: “Nos termos/)).toBeInTheDocument()
    expect(screen.getAllByRole("button", { name: "Levar ao Painel" })).toHaveLength(1)

    await userEvent.click(screen.getAllByRole("button", { name: "Ciente" })[1]!)

    await waitFor(() => expect(screen.getByRole("heading", { name: "Avisos do Texto (2)" })).toBeInTheDocument())
    expect(ciente).toBe(LEI.chave)
    expect(toast).toHaveBeenCalledWith("Ciência registrada na trilha do processo.")
  })

  it("levar ao painel marca o aviso como No Painel; o já levado vem marcado", async () => {
    servidor.use(
      http.post(`${BASE}/warnings/:chave/finding`, () =>
        HttpResponse.json(
          {
            id: "ap-1",
            manifestationId: "m-int",
            position: 1,
            summary: PENDENCIA.frase,
            excerpt: PENDENCIA.frase,
            sourceRevision: 1,
            targetDocument: "ETP",
            conditionsProgress: false,
            origin: "WARNING",
            status: "OPEN",
            statusLabel: "Aberto",
            version: 0,
            recordedBy: "Ana Souza",
            recordedAt: "2026-12-16T12:00:00Z",
          },
          { status: 201 },
        ),
      ),
    )
    renderizar(
      <AvisosDoTexto
        processoId={PROCESSO}
        tipo="ETP"
        avisos={[PENDENCIA, { ...PENDENCIA, chave: "outra", apontamentoId: "ap-0" }]}
      />,
    )
    expect(screen.getAllByText("No Painel")).toHaveLength(1)

    await userEvent.click(screen.getByRole("button", { name: "Levar ao Painel" }))

    await waitFor(() => expect(screen.getAllByText("No Painel")).toHaveLength(2))
    expect(toast).toHaveBeenCalledWith("Levado ao painel, em Pendências internas.")
  })

  it("o erro do servidor vira aviso na tela e a lista fica como estava", async () => {
    servidor.use(
      http.post(`${BASE}/warnings/:chave/finding`, () =>
        HttpResponse.json({ title: "Conflito", status: 409, detail: "O documento já foi gerado." }, { status: 409 }),
      ),
      http.post(`${BASE}/warnings/:chave/acknowledge`, () => HttpResponse.error()),
    )
    renderizar(<AvisosDoTexto processoId={PROCESSO} tipo="ETP" avisos={[PENDENCIA]} />)

    await userEvent.click(screen.getByRole("button", { name: "Levar ao Painel" }))
    await waitFor(() => expect(toast).toHaveBeenCalledWith("O documento já foi gerado."))

    await userEvent.click(screen.getByRole("button", { name: "Ciente" }))
    await waitFor(() => expect(toast).toHaveBeenCalledTimes(2))
    expect(screen.getByRole("heading", { name: "Avisos do Texto (1)" })).toBeInTheDocument()
  })

  it("sem poder mudar, só lê", () => {
    renderizar(
      <SomenteLeitura value>
        <AvisosDoTexto processoId={PROCESSO} tipo="ETP" avisos={[PENDENCIA]} />
      </SomenteLeitura>,
    )
    expect(screen.queryByRole("button")).not.toBeInTheDocument()
  })
})

describe("avisos de coerência", () => {
  it("diz de onde o dado saiu, para onde foi e a frase do texto", () => {
    expect(fraseDaCoerencia(MODALIDADE)).toBe(
      "Modalidade mudou nos dados do processo: era “Pregão Eletrônico”, agora “Concorrência”.",
    )
    expect(fraseDaCoerencia({ ...MODALIDADE, depois: undefined } as unknown as AvisoDeCoerencia)).toBe(
      "Modalidade saiu dos dados do processo: era “Pregão Eletrônico”.",
    )
    expect(fraseDaCoerencia(LOTE)).toBe("Lote saiu do ETP na versão 2: era “lote 3”.")
  })

  it("sem avisos não mostra nada", () => {
    const { container } = renderizar(<AvisosDeCoerencia processoId={PROCESSO} tipo="ETP" avisos={[]} />)
    expect(container).toBeEmptyDOMElement()
  })

  it("na etapa final tem título e diz a seção; no editor, não", () => {
    const { unmount } = renderizar(
      <AvisosDeCoerencia processoId={PROCESSO} tipo="ETP" avisos={[MODALIDADE, LOTE]} comSecao />,
    )
    expect(screen.getByRole("heading", { name: "Avisos de Coerência (2)" })).toBeInTheDocument()
    expect(screen.getByText(/· Fundamentação: Modalidade mudou/)).toBeInTheDocument()
    unmount()

    renderizar(<AvisosDeCoerencia processoId={PROCESSO} tipo="ETP" avisos={[MODALIDADE]} />)
    expect(screen.queryByRole("heading")).not.toBeInTheDocument()
    expect(screen.queryByText(/Fundamentação/)).not.toBeInTheDocument()
  })

  it("Ciente registra a ciência; o erro vira aviso na tela", async () => {
    const pedidos: string[] = []
    servidor.use(
      http.post(`${BASE}/coherence-notices/:id/acknowledge`, ({ params }) => {
        pedidos.push(String(params.id))
        return pedidos.length === 1
          ? new HttpResponse(null, { status: 204 })
          : HttpResponse.json({ title: "Não encontrado", status: 404, detail: "O aviso já saiu." }, { status: 404 })
      }),
    )
    renderizar(<AvisosDeCoerencia processoId={PROCESSO} tipo="ETP" avisos={[MODALIDADE]} />)

    await userEvent.click(screen.getByRole("button", { name: "Ciente" }))
    await waitFor(() => expect(toast).toHaveBeenCalledWith("Ciência registrada na trilha do processo."))
    await userEvent.click(screen.getByRole("button", { name: "Ciente" }))
    await waitFor(() => expect(toast).toHaveBeenCalledWith("O aviso já saiu."))
    expect(pedidos).toEqual(["c-1", "c-1"])
  })

  it("sem poder mudar, só lê", () => {
    renderizar(
      <SomenteLeitura value>
        <AvisosDeCoerencia processoId={PROCESSO} tipo="ETP" avisos={[MODALIDADE]} />
      </SomenteLeitura>,
    )
    expect(screen.queryByRole("button")).not.toBeInTheDocument()
  })

  it("leva à seção do aviso; sem seção ou fora da etapa final, não oferece", async () => {
    const irPara = vi.fn()
    const semSecao = { ...LOTE, secao: undefined } as unknown as AvisoDeCoerencia
    const { unmount } = renderizar(
      <AvisosDeCoerencia
        processoId={PROCESSO}
        tipo="ETP"
        avisos={[MODALIDADE, semSecao]}
        comSecao
        onIrParaSecao={irPara}
      />,
    )
    await userEvent.click(screen.getByRole("button", { name: "Ir para a Seção" }))
    expect(irPara).toHaveBeenCalledWith(MODALIDADE.secao?.codigo)
    unmount()

    renderizar(<AvisosDeCoerencia processoId={PROCESSO} tipo="ETP" avisos={[MODALIDADE]} />)
    expect(screen.queryByRole("button", { name: "Ir para a Seção" })).not.toBeInTheDocument()
  })
})

describe("avisos da pesquisa de preços (§199)", () => {
  const VENCIDO = {
    codigo: "SIMILAR_CONTRACT_OLD",
    mensagem: "Contratação similar com resultado de mais de 12 meses, em 2 itens. Renove os preços na Cotação antes de publicar.",
    fundamento: "Art. 5º, II, IN SEGES/ME nº 65/2021",
  }

  it("sem aviso não mostra nada", () => {
    const { container } = renderizar(<AvisosDaPesquisa processoId={PROCESSO} avisos={[]} />)
    expect(container).toBeEmptyDOMElement()
  })

  it("mostra a frase e a base legal, e leva à Cotação, sem Ciente nem Levar ao Painel", () => {
    renderizar(<AvisosDaPesquisa processoId={PROCESSO} avisos={[VENCIDO]} />)

    expect(screen.getByRole("region", { name: "Avisos da pesquisa de preços" })).toBeInTheDocument()
    expect(screen.getByRole("heading", { name: "Avisos da Pesquisa de Preços (1)" })).toBeInTheDocument()
    expect(screen.getByText(/Contratação similar com resultado de mais de 12 meses, em 2 itens/)).toBeInTheDocument()
    expect(screen.getByText("Art. 5º, II, IN SEGES/ME nº 65/2021")).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Abrir a Cotação" })).toHaveAttribute(
      "href",
      expect.stringContaining(`id=${PROCESSO}&tipo=cotacao`),
    )
    expect(screen.queryByRole("button")).not.toBeInTheDocument()
  })

  it("no processo só para leitura, não pede para abrir a Cotação", () => {
    renderizar(
      <SomenteLeitura value>
        <AvisosDaPesquisa processoId={PROCESSO} avisos={[VENCIDO]} />
      </SomenteLeitura>,
    )
    expect(screen.getByText(/Contratação similar/)).toBeInTheDocument()
    expect(screen.queryByRole("link", { name: "Abrir a Cotação" })).not.toBeInTheDocument()
  })
})

describe("texto diferente das escolhas do processo (§213)", () => {
  const FECHADO = { codigo: "DISPUTE_MODE", mensagem: "O texto diz fechado.", secao: { codigo: "4", titulo: "Disputa" } }
  const PLANO = { codigo: "ANNUAL_PLAN", mensagem: "O texto diz fora do plano." }

  it("mostra cada aviso e leva à seção de quem tem seção", async () => {
    const abrir = vi.fn()
    renderizar(<AvisosDasEscolhas avisos={[FECHADO, PLANO]} onIrParaSecao={abrir} />)
    expect(screen.getByRole("region", { name: "Texto diferente das escolhas do processo" })).toHaveTextContent(
      "Disputa: O texto diz fechado.",
    )
    expect(screen.getByText("O texto diz fora do plano.")).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Ir para a Seção" }))
    expect(abrir).toHaveBeenCalledWith("4")
  })

  it("sem aviso, não ocupa a tela", () => {
    renderizar(<AvisosDasEscolhas avisos={[]} />)
    expect(screen.queryByRole("region")).not.toBeInTheDocument()
  })
})
