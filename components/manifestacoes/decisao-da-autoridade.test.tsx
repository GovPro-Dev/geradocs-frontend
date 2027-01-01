import { HttpResponse, delay, http } from "msw"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { DecisaoDaAutoridade } from "@/components/manifestacoes/decisao-da-autoridade"
import { urlDaApi } from "@/lib/teste/handlers"
import { renderizar, screen, userEvent, waitFor, within } from "@/lib/teste/renderizar"
import { servidor } from "@/lib/teste/servidor-msw"

/**
 * A decisão da autoridade (ADR-125 do back-end): aparece com o arquivamento
 * sugerido ou com registro; escolhe a manifestação do tipo decisão e o
 * desfecho; o último registro vigente se desfaz com o motivo.
 */
const avisos = vi.hoisted(() => vi.fn())
vi.mock("@/components/shared/providers", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/shared/providers")>()),
  useToast: () => avisos,
}))

beforeEach(() => avisos.mockClear())

const PROCESSO = "3f2b1a00-1111-4222-8333-444455556666"
const ROTA = `${urlDaApi}/procurement-processes/${PROCESSO}`
const DECISAO_1 = "9b000000-0000-4000-8000-000000000001"
const DECISAO_2 = "9b000000-0000-4000-8000-000000000002"
const ROTULO_1 = "Decisão nº 1/2026 · Gabinete do Prefeito"
const ROTULO_2 = "Decisão nº 2/2026 · Gabinete do Prefeito"

/** Escolhe na lista do formulário: abre pelo botão do campo e clica na opção. */
async function escolherManifestacao(rotulo: string) {
  await userEvent.click(await screen.findByLabelText(/Manifestação com a decisão/))
  await userEvent.click(screen.getByRole("option", { name: rotulo }))
}
const PARECER = "9b000000-0000-4000-8000-000000000003"
const EXCLUIDA = "9b000000-0000-4000-8000-000000000004"

const SUGERIDO = { id: PROCESSO, status: "rascunho" as const, arquivamentoSugeridoEm: "2026-12-17T10:00:00Z" }
const SEM_SUGESTAO = { id: PROCESSO, status: "rascunho" as const }
const ENCERRADO = { id: PROCESSO, status: "concluido" as const }

function manifestacao(id: string, kind: string, label: string, excluded = false) {
  return {
    id,
    kind,
    kindLabel: kind === "AUTHORITY_DECISION" ? "Decisão da autoridade" : "Parecer jurídico",
    issuer: "Gabinete do Prefeito",
    label,
    version: 1,
    currentFile: {
      revision: 1,
      current: true,
      fileName: "decisao.pdf",
      mediaType: "application/pdf",
      byteSize: 1024,
      sha256: "a".repeat(64),
      textAvailable: true,
      transcribed: false,
      transcribedByAi: false,
      attachedBy: "Ana Souza",
      attachedAt: "2026-12-17T09:00:00Z",
    },
    openFindings: 0,
    openConditioningFindings: 0,
    totalFindings: 0,
    createdBy: "Ana Souza",
    createdAt: "2026-12-17T09:00:00Z",
    excluded,
  }
}

const MANIFESTACOES = [
  manifestacao(DECISAO_1, "AUTHORITY_DECISION", "Decisão nº 1/2026 · Gabinete do Prefeito"),
  manifestacao(DECISAO_2, "AUTHORITY_DECISION", "Decisão nº 2/2026 · Gabinete do Prefeito"),
  manifestacao(PARECER, "LEGAL_OPINION", "Parecer nº 9/2026 · Procuradoria"),
  manifestacao(EXCLUIDA, "AUTHORITY_DECISION", "Decisão nº 3/2026 · Gabinete do Prefeito", true),
]

type Desfecho = "ARCHIVED" | "REVOKED" | "ANNULLED" | "SANITATION"
const ROTULOS: Record<Desfecho, string> = {
  ARCHIVED: "Arquivado",
  REVOKED: "Revogado",
  ANNULLED: "Anulado",
  SANITATION: "Retorno para saneamento",
}

function registro(
  id: string,
  outcome: Desfecho,
  versao: number,
  extra: Partial<{ note: string; undoneBy: string; undoneAt: string; undoReason: string; manifestationId: string }> = {},
) {
  const desfeito = extra.undoneAt !== undefined
  return {
    id,
    manifestationId: extra.manifestationId ?? DECISAO_1,
    manifestationLabel: "Decisão nº 1/2026 · Gabinete do Prefeito",
    outcome,
    outcomeLabel: ROTULOS[outcome],
    closesProcess: outcome !== "SANITATION",
    suggestionVersion: versao,
    ...(extra.note ? { note: extra.note } : {}),
    recordedBy: "Maria Costa",
    recordedAt: "2026-12-17T13:45:00Z",
    active: !desfeito,
    ...(desfeito ? { undoneBy: extra.undoneBy, undoneAt: extra.undoneAt, undoReason: extra.undoReason } : {}),
  }
}

function comRegistros(...itens: ReturnType<typeof registro>[]) {
  servidor.use(http.get(`${ROTA}/authority-decisions`, () => HttpResponse.json(itens)))
}

function comManifestacoes(itens: unknown[] = MANIFESTACOES) {
  servidor.use(http.get(`${ROTA}/manifestations`, () => HttpResponse.json(itens)))
}

describe("decisão da autoridade", () => {
  it("sem arquivamento sugerido e sem registro, nada aparece", async () => {
    comRegistros()
    const { container } = renderizar(<DecisaoDaAutoridade processo={SEM_SUGESTAO} />)
    await waitFor(() => expect(container).toBeEmptyDOMElement())
  })

  it("com a sugestão, mostra que não há registro e oferece registrar", async () => {
    comRegistros()
    renderizar(<DecisaoDaAutoridade processo={SUGERIDO} />)
    expect(screen.getByRole("heading", { name: "Decisão da Autoridade" })).toBeInTheDocument()
    expect(screen.getByText("Carregando os registros...")).toBeInTheDocument()
    expect(await screen.findByText("Nenhuma decisão registrada.")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Registrar Decisão" })).toBeInTheDocument()
  })

  it("arquivar: só a manifestação ativa do tipo decisão, o aviso de encerrar e o que vai ao servidor", async () => {
    comRegistros()
    let recebido: unknown
    servidor.use(
      http.get(`${ROTA}/manifestations`, async () => {
        await delay(50)
        return HttpResponse.json(MANIFESTACOES)
      }),
      http.post(`${ROTA}/authority-decisions`, async ({ request }) => {
        recebido = await request.json()
        return HttpResponse.json(registro("r1", "ARCHIVED", 1, { note: "Conforme o despacho." }), { status: 201 })
      }),
    )
    renderizar(<DecisaoDaAutoridade processo={SUGERIDO} />)
    await userEvent.click(await screen.findByRole("button", { name: "Registrar Decisão" }))
    expect(screen.getByText("Carregando as manifestações...")).toBeInTheDocument()

    const campo = await screen.findByLabelText(/Manifestação com a decisão/)
    expect(campo).toHaveTextContent("Escolha a manifestação")
    await userEvent.click(campo)
    const opcoes = screen.getAllByRole("option").map((o) => o.textContent)
    expect(opcoes).toEqual([
      "Decisão nº 1/2026 · Gabinete do Prefeito",
      "Decisão nº 2/2026 · Gabinete do Prefeito",
    ])
    const registrar = screen.getByRole("button", { name: "Registrar" })
    expect(registrar).toBeDisabled()
    expect(document.getElementById(registrar.getAttribute("aria-describedby") as string)).toHaveTextContent(
      "Escolha a manifestação com a decisão da autoridade.",
    )
    await userEvent.click(screen.getByRole("option", { name: ROTULO_1 }))
    expect(document.getElementById(registrar.getAttribute("aria-describedby") as string)).toHaveTextContent(
      "Escolha o desfecho da decisão da autoridade.",
    )
    await userEvent.click(screen.getByRole("button", { name: /Arquivado/ }))
    expect(screen.getByText(/será encerrado como arquivado e não poderá ser reaberto/)).toBeInTheDocument()
    await userEvent.type(screen.getByLabelText(/Observação/), "  Conforme o despacho.  ")
    expect(registrar).toBeEnabled()
    expect(registrar).not.toHaveAttribute("aria-describedby")

    await userEvent.click(registrar)
    await waitFor(() => expect(avisos).toHaveBeenCalledWith("Decisão registrada: Arquivado."))
    expect(recebido).toEqual({ manifestationId: DECISAO_1, outcome: "ARCHIVED", note: "Conforme o despacho." })
    expect(screen.queryByRole("button", { name: "Registrar" })).not.toBeInTheDocument()
  })

  it("o saneamento não avisa encerramento; a observação em branco vai nula; a recusa do servidor avisa", async () => {
    comRegistros()
    comManifestacoes()
    let recebido: unknown
    servidor.use(
      http.post(`${ROTA}/authority-decisions`, async ({ request }) => {
        recebido = await request.json()
        return HttpResponse.json({ detail: "A manifestação foi excluída." }, { status: 422 })
      }),
    )
    renderizar(<DecisaoDaAutoridade processo={SUGERIDO} />)
    await userEvent.click(await screen.findByRole("button", { name: "Registrar Decisão" }))
    await escolherManifestacao(ROTULO_2)
    await userEvent.click(screen.getByRole("button", { name: /Retorno para saneamento/ }))
    expect(screen.queryByText(/será encerrado/)).not.toBeInTheDocument()
    await userEvent.type(screen.getByLabelText(/Observação/), "   ")
    await userEvent.click(screen.getByRole("button", { name: "Registrar" }))
    await waitFor(() => expect(avisos).toHaveBeenCalledWith("A manifestação foi excluída."))
    expect(recebido).toEqual({ manifestationId: DECISAO_2, outcome: "SANITATION", note: null })
    // O formulário fica, com o que foi escolhido, para tentar de novo.
    expect(screen.getByRole("button", { name: "Registrar" })).toBeEnabled()

    await userEvent.click(screen.getByRole("button", { name: "Cancelar" }))
    expect(screen.queryByLabelText(/Manifestação com a decisão/)).not.toBeInTheDocument()
  })

  it("a observação longa trava; a falha de rede também avisa", async () => {
    comRegistros()
    comManifestacoes()
    servidor.use(http.post(`${ROTA}/authority-decisions`, () => HttpResponse.error()))
    renderizar(<DecisaoDaAutoridade processo={SUGERIDO} />)
    await userEvent.click(await screen.findByRole("button", { name: "Registrar Decisão" }))
    await escolherManifestacao(ROTULO_1)
    await userEvent.click(screen.getByRole("button", { name: /Anulado/ }))
    const observacao = screen.getByLabelText(/Observação/)
    await userEvent.click(observacao)
    await userEvent.paste("x".repeat(1001))
    const registrar = screen.getByRole("button", { name: "Registrar" })
    expect(registrar).toBeDisabled()
    expect(document.getElementById(registrar.getAttribute("aria-describedby") as string)).toHaveTextContent(
      "A observação passa de 1.000 caracteres.",
    )
    await userEvent.clear(observacao)
    await userEvent.click(registrar)
    await waitFor(() => expect(avisos).toHaveBeenCalled())
    expect(avisos.mock.calls[0]?.[0]).toEqual(expect.any(String))
  })

  it("sem manifestação do tipo decisão livre, o aviso diz o que anexar e fecha", async () => {
    // A 1 sustenta o registro vigente; a 2 não existe; a excluída não vale.
    comRegistros(registro("r1", "SANITATION", 1))
    comManifestacoes([MANIFESTACOES[0], MANIFESTACOES[2], MANIFESTACOES[3]])
    renderizar(<DecisaoDaAutoridade processo={SUGERIDO} />)
    await userEvent.click(await screen.findByRole("button", { name: "Registrar Decisão" }))
    expect(await screen.findByText(/Para registrar o desfecho, anexe a manifestação do tipo Homologação ou decisão da autoridade\./)).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Fechar" }))
    expect(screen.queryByText(/Para registrar o desfecho, anexe a manifestação do tipo Homologação ou decisão da autoridade\./)).not.toBeInTheDocument()
  })

  it("a falha ao ler as manifestações oferece tentar de novo", async () => {
    comRegistros()
    servidor.use(
      http.get(`${ROTA}/manifestations`, () => HttpResponse.json({ detail: "Falhou a leitura." }, { status: 500 })),
    )
    renderizar(<DecisaoDaAutoridade processo={SUGERIDO} />)
    await userEvent.click(await screen.findByRole("button", { name: "Registrar Decisão" }))
    expect(await screen.findByText("Falhou a leitura.")).toBeInTheDocument()
    comManifestacoes()
    await userEvent.click(screen.getByRole("button", { name: /Tentar/ }))
    expect(await screen.findByLabelText(/Manifestação com a decisão/)).toBeInTheDocument()
  })

  it("a falha ao ler os registros oferece tentar de novo", async () => {
    servidor.use(
      http.get(`${ROTA}/authority-decisions`, () => HttpResponse.json({ detail: "Sem registros." }, { status: 500 })),
    )
    renderizar(<DecisaoDaAutoridade processo={SUGERIDO} />)
    expect(await screen.findByText("Sem registros.")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Registrar Decisão" })).not.toBeInTheDocument()
    comRegistros()
    await userEvent.click(screen.getByRole("button", { name: /Tentar/ }))
    expect(await screen.findByText("Nenhuma decisão registrada.")).toBeInTheDocument()
  })

  it("encerrado com a sugestão: pede para reabrir e não registra", async () => {
    comRegistros()
    renderizar(<DecisaoDaAutoridade processo={{ ...ENCERRADO, arquivamentoSugeridoEm: "2026-12-17T10:00:00Z" }} />)
    expect(
      await screen.findByText("O processo está encerrado. Reabra-o para registrar a decisão da autoridade."),
    ).toBeInTheDocument()
    await screen.findByText("Nenhuma decisão registrada.")
    expect(screen.queryByRole("button", { name: "Registrar Decisão" })).not.toBeInTheDocument()
  })

  it("o histórico: o vigente, o desfeito com quem e por quê, e só o último vigente se desfaz", async () => {
    comRegistros(
      registro("r3", "ARCHIVED", 3, { note: "Arquive-se.", manifestationId: DECISAO_2 }),
      registro("r2", "SANITATION", 2),
      registro("r1", "REVOKED", 1, {
        undoneBy: "Ana Souza",
        undoneAt: "2026-12-17T15:00:00Z",
        undoReason: "Registrado no processo errado.",
      }),
    )
    renderizar(<DecisaoDaAutoridade processo={ENCERRADO} />)
    const lista = await screen.findByRole("list", { name: "Registros da decisão da autoridade" })
    const itens = within(lista).getAllByRole("listitem")
    expect(itens).toHaveLength(3)
    expect(within(itens[0] as HTMLElement).getByText("Arquivado")).toBeInTheDocument()
    expect(within(itens[0] as HTMLElement).getByText("Arquive-se.")).toBeInTheDocument()
    expect(within(itens[0] as HTMLElement).getByText(/sobre a versão 3 do despacho de sugestão/)).toBeInTheDocument()
    expect(within(itens[0] as HTMLElement).getByRole("button", { name: "Desfazer Registro" })).toBeInTheDocument()
    expect(within(itens[1] as HTMLElement).getByText("Retorno para saneamento")).toBeInTheDocument()
    expect(within(itens[1] as HTMLElement).queryByRole("button")).not.toBeInTheDocument()
    expect(within(itens[2] as HTMLElement).getByText("Desfeito")).toBeInTheDocument()
    expect(
      within(itens[2] as HTMLElement).getByText(/Desfeito por Ana Souza em .*: Registrado no processo errado\./),
    ).toBeInTheDocument()
    expect(within(itens[2] as HTMLElement).queryByRole("button")).not.toBeInTheDocument()
    // Sem a sugestão não há o que registrar, mesmo com o histórico.
    expect(screen.queryByRole("button", { name: "Registrar Decisão" })).not.toBeInTheDocument()
  })

  it("desfazer o que encerra: o motivo é cobrado, vai aparado e o aviso confirma", async () => {
    comRegistros(registro("r1", "ARCHIVED", 1))
    let recebido: unknown
    servidor.use(
      http.post(`${ROTA}/authority-decisions/r1/undoing`, async ({ request }) => {
        recebido = await request.json()
        return HttpResponse.json(
          registro("r1", "ARCHIVED", 1, { undoneBy: "Maria Costa", undoneAt: "2026-12-17T16:00:00Z", undoReason: "Engano." }),
        )
      }),
    )
    renderizar(<DecisaoDaAutoridade processo={ENCERRADO} />)
    await userEvent.click(await screen.findByRole("button", { name: "Desfazer Registro" }))
    expect(screen.getByText(/O processo volta à elaboração\./)).toBeInTheDocument()
    const confirmar = screen.getByRole("button", { name: "Confirmar e Desfazer" })
    expect(confirmar).toBeDisabled()
    expect(document.getElementById(confirmar.getAttribute("aria-describedby") as string)).toHaveTextContent(
      "Informe por que o registro da decisão é desfeito",
    )
    await userEvent.type(screen.getByLabelText(/Por que o registro é desfeito/), "  Engano.  ")
    await userEvent.click(confirmar)
    await waitFor(() => expect(avisos).toHaveBeenCalledWith("Registro da decisão desfeito."))
    expect(recebido).toEqual({ reason: "Engano." })
    expect(screen.queryByLabelText(/Por que o registro é desfeito/)).not.toBeInTheDocument()
  })

  it("desfazer o saneamento: o texto certo, a recusa e a falha de rede avisam, e cancelar fecha", async () => {
    comRegistros(registro("r1", "SANITATION", 1))
    servidor.use(
      http.post(`${ROTA}/authority-decisions/r1/undoing`, () =>
        HttpResponse.json({ detail: "Só o último registro vigente pode ser desfeito." }, { status: 422 }),
      ),
    )
    renderizar(<DecisaoDaAutoridade processo={SEM_SUGESTAO} />)
    await userEvent.click(await screen.findByRole("button", { name: "Desfazer Registro" }))
    expect(screen.getByText("O processo volta ao arquivamento sugerido. O registro fica no histórico.")).toBeInTheDocument()
    await userEvent.type(screen.getByLabelText(/Por que o registro é desfeito/), "Engano.")
    await userEvent.click(screen.getByRole("button", { name: "Confirmar e Desfazer" }))
    await waitFor(() => expect(avisos).toHaveBeenCalledWith("Só o último registro vigente pode ser desfeito."))

    servidor.use(http.post(`${ROTA}/authority-decisions/r1/undoing`, () => HttpResponse.error()))
    await userEvent.click(screen.getByRole("button", { name: "Confirmar e Desfazer" }))
    await waitFor(() => expect(avisos).toHaveBeenCalledTimes(2))

    await userEvent.click(screen.getByRole("button", { name: "Cancelar" }))
    expect(screen.queryByLabelText(/Por que o registro é desfeito/)).not.toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Desfazer Registro" })).toBeInTheDocument()
  })

  describe("o processo novo a partir deste (ADR-126)", () => {
    const decidido = (desfecho: Desfecho) => ({
      ...ENCERRADO,
      decisaoDaAutoridade: { desfecho, registradaEm: "2026-12-17T13:45:00Z" },
    })

    it("com a decisão que encerra e sem processo novo, oferece abrir um, e o registro ainda se desfaz", async () => {
      comRegistros(registro("r1", "ARCHIVED", 1))
      renderizar(<DecisaoDaAutoridade processo={decidido("ARCHIVED")} />)
      const abrir = await screen.findByRole("link", { name: "Abrir Processo Novo" })
      expect(abrir).toHaveAttribute("href", `/processos/processo-novo?id=${PROCESSO}`)
      expect(
        screen.getByText(/O processo encerrado pode recomeçar num processo novo, com os pontos de atenção daqui\./),
      ).toBeInTheDocument()
      expect(await screen.findByRole("button", { name: "Desfazer Registro" })).toBeInTheDocument()
    })

    it("o saneamento não encerra: nada de processo novo", async () => {
      comRegistros(registro("r1", "SANITATION", 1))
      renderizar(<DecisaoDaAutoridade processo={{ ...decidido("SANITATION"), status: "rascunho" as const }} />)
      await screen.findByRole("button", { name: "Desfazer Registro" })
      expect(screen.queryByRole("link", { name: "Abrir Processo Novo" })).not.toBeInTheDocument()
    })

    it("com o processo novo aberto: o link para ele, e o último vigente não se desfaz mais", async () => {
      comRegistros(
        registro("r2", "REVOKED", 2),
        registro("r1", "ARCHIVED", 1, {
          undoneBy: "Ana Souza",
          undoneAt: "2026-12-17T15:00:00Z",
          undoReason: "Desfecho errado.",
        }),
      )
      const novo = "3f2b1a00-1111-4222-8333-000000000011"
      renderizar(
        <DecisaoDaAutoridade
          processo={{ ...decidido("REVOKED"), processoNovo: { processoId: novo, numero: "PROC-2026-000011" } }}
        />,
      )
      const lista = await screen.findByRole("list", { name: "Registros da decisão da autoridade" })
      expect(screen.getByRole("link", { name: "PROC-2026-000011" })).toHaveAttribute(
        "href",
        `/processos/detalhe?id=${novo}`,
      )
      expect(screen.getByText(/O registro da decisão não pode mais ser desfeito\./)).toBeInTheDocument()
      expect(screen.queryByRole("link", { name: "Abrir Processo Novo" })).not.toBeInTheDocument()
      const itens = within(lista).getAllByRole("listitem")
      expect(within(itens[0] as HTMLElement).queryByRole("button")).not.toBeInTheDocument()
      const frase = "Não se desfaz: o processo novo PROC-2026-000011 foi aberto a partir desta decisão."
      const naFrase = (_: string, el: Element | null) => el?.tagName === "P" && el.textContent === frase
      expect(within(itens[0] as HTMLElement).getByText(naFrase)).toBeInTheDocument()
      // O desfeito antigo não ganha a frase: só o último vigente.
      expect(within(itens[1] as HTMLElement).queryByText(naFrase)).not.toBeInTheDocument()
      expect(screen.queryByRole("button", { name: "Desfazer Registro" })).not.toBeInTheDocument()
    })
  })
})

describe("o digitado e não registrado sobrevive à atualização da página (decisão 150)", () => {
  it("o registro volta aberto com a manifestação, o desfecho e a observação", async () => {
    comRegistros()
    comManifestacoes()
    const antes = renderizar(<DecisaoDaAutoridade processo={SUGERIDO} />)
    await userEvent.click(await screen.findByRole("button", { name: "Registrar Decisão" }))
    await escolherManifestacao(ROTULO_1)
    await userEvent.click(screen.getByRole("button", { name: /Arquivado/ }))
    await userEvent.type(screen.getByLabelText(/Observação/), "Conforme o despacho.")
    antes.unmount()

    renderizar(<DecisaoDaAutoridade processo={SUGERIDO} />)
    await waitFor(() => expect(screen.getByLabelText(/Observação/)).toHaveValue("Conforme o despacho."))
    expect(screen.getByLabelText(/Manifestação com a decisão/)).toHaveTextContent(ROTULO_1)
    // O desfecho voltou escolhido: o aviso de encerrar só aparece com ele.
    expect(screen.getByText(/será encerrado como arquivado e não poderá ser reaberto/)).toBeInTheDocument()
    expect(screen.getByText("Recuperamos o que você não salvou.")).toBeInTheDocument()
  })

  it("o motivo de desfazer volta aberto", async () => {
    comRegistros(registro("r1", "ARCHIVED", 1))
    const antes = renderizar(<DecisaoDaAutoridade processo={SUGERIDO} />)
    await userEvent.click(await screen.findByRole("button", { name: "Desfazer Registro" }))
    await userEvent.type(screen.getByLabelText(/Por que o registro é desfeito/), "Engano.")
    antes.unmount()

    renderizar(<DecisaoDaAutoridade processo={SUGERIDO} />)
    await waitFor(() => expect(screen.getByLabelText(/Por que o registro é desfeito/)).toHaveValue("Engano."))
  })
})
