import { HttpResponse, http } from "msw"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { ApontamentosDaManifestacao } from "@/components/manifestacoes/apontamentos-da-manifestacao"
import { urlDaApi } from "@/lib/teste/handlers"
import { fireEvent, renderizar, screen, userEvent, waitFor, within } from "@/lib/teste/renderizar"
import { servidor } from "@/lib/teste/servidor-msw"
import type { Apontamento, Manifestacao } from "@/lib/types"

/**
 * Os apontamentos da manifestação (ADR-111 do back-end): o trecho é conferido
 * no texto antes de enviar, a forma decide a situação e nada disso precisa de IA.
 */
const avisos = vi.hoisted(() => vi.fn())
vi.mock("@/components/shared/providers", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/shared/providers")>()),
  useToast: () => avisos,
}))

beforeEach(() => avisos.mockClear())

const PROCESSO = "3f2b1a00-1111-4222-8333-444455556666"
const MANIFESTACAO = "7a1c2b00-2222-4333-8444-555566667777"
const BASE = `${urlDaApi}/procurement-processes/${PROCESSO}`
const TEXTO = `PARECER JURÍDICO Nº 9/2026
Recomenda-se a inclusão da justificativa
do quantitativo estimado, com memória de cálculo.`

const manifestacao: Manifestacao = {
  id: MANIFESTACAO,
  tipo: "LEGAL_OPINION",
  tipoRotulo: "Parecer jurídico",
  emissor: "Procuradoria Municipal",
  rotulo: "Parecer jurídico nº 9/2026 · Procuradoria Municipal",
  versao: 1,
  arquivoVigente: {
    revisao: 1,
    vigente: true,
    nomeDoArquivo: "parecer.pdf",
    formato: "PDF",
    tamanho: 1000,
    sha256: "a".repeat(64),
    temTexto: true,
    transcrito: false,
    transcritoPelaIa: false,
    anexadoPor: "Ana Souza",
    anexadoEm: "2026-12-15T13:00:00Z",
  },
  apontamentosAbertos: 1,
  abertosQueCondicionam: 1,
  totalDeApontamentos: 2,
  criadaPor: "Ana Souza",
  criadaEm: "2026-12-15T13:00:00Z",
  excluida: false,
  interna: false,
  herdada: false,
}

function apontamento(mudanca: Partial<Apontamento> = {}): Apontamento {
  return {
    id: "ap-1",
    manifestacaoId: MANIFESTACAO,
    ordem: 1,
    resumo: "Incluir a memória de cálculo",
    trecho: "justificativa do quantitativo estimado",
    revisaoDeOrigem: 1,
    condicionaSeguimento: true,
    origem: "manual",
    situacao: "aberto",
    situacaoRotulo: "Aberto",
    versao: 0,
    registradoPor: "Ana Souza",
    registradoEm: "2026-12-15T13:30:00Z",
    ...mudanca,
  }
}

const atendido = apontamento({
  id: "ap-2",
  ordem: 2,
  resumo: "Juntar a certidão",
  trecho: "com memória de cálculo",
  pagina: 2,
  documentoAlvo: "ETP",
  secaoAlvo: { codigo: "1", titulo: "Seção 1" },
  condicionaSeguimento: false,
  situacao: "atendido",
  situacaoRotulo: "Atendido",
  forma: "DOCUMENT_RECTIFICATION",
  formaRotulo: "Retificação do documento",
  nota: "Memória incluída.",
  versaoQueAtendeu: 3,
  resolvidoPor: "Ana Souza",
  resolvidoEm: "2026-12-16T10:00:00Z",
  versao: 4,
})

/** O apontamento como o servidor devolve, para as respostas das mudanças. */
function apontamentoApi(mudanca: Record<string, unknown> = {}) {
  return {
    id: "ap-1",
    manifestationId: MANIFESTACAO,
    position: 3,
    summary: "s",
    excerpt: "e",
    sourceRevision: 1,
    conditionsProgress: false,
    origin: "MANUAL",
    status: "OPEN",
    statusLabel: "Aberto",
    version: 0,
    recordedBy: "Ana Souza",
    recordedAt: "2026-12-15T13:30:00Z",
    ...mudanca,
  }
}

function comTexto(texto = TEXTO, precisaTranscricao = false) {
  servidor.use(
    http.get(`${BASE}/manifestations/${MANIFESTACAO}/text`, () =>
      HttpResponse.json({
        revision: 1,
        source: precisaTranscricao ? "NONE" : "EXTRACTED",
        text: texto,
        needsTranscription: precisaTranscricao,
      }),
    ),
  )
}

function renderizarLista(
  apontamentos: Apontamento[] = [apontamento(), atendido],
  extra: { somenteLeitura?: boolean; manifestacao?: Manifestacao } = {},
) {
  return renderizar(
    <ApontamentosDaManifestacao
      processoId={PROCESSO}
      manifestacao={extra.manifestacao ?? manifestacao}
      apontamentos={apontamentos}
      documentos={["ETP", "TR"]}
      somenteLeitura={extra.somenteLeitura ?? false}
    />,
  )
}

const itens = () => screen.getAllByRole("listitem")

/** Escolhe uma opção do menu Mais Opções da manifestação ou do item. */
async function emMaisOpcoes(opcao: string, menu: RegExp = /^Mais Opções do item/) {
  await userEvent.click(await screen.findByRole("button", { name: menu }))
  await userEvent.click(screen.getByRole("menuitem", { name: new RegExp(`^${opcao}`) }))
}

describe("a lista", () => {
  it("o que precisa de resposta vem primeiro; só com respondidos, a lista aparece aberta", async () => {
    comTexto()
    const { unmount } = renderizarLista([atendido, apontamento()])
    expect(itens()).toHaveLength(1)
    expect(within(itens()[0]!).getByText("Item 1")).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Já respondidos (1)" }))
    await userEvent.click(screen.getByRole("button", { name: "Ocultar os já respondidos" }))
    expect(itens()).toHaveLength(1)
    unmount()

    renderizarLista([atendido])
    expect(within(itens()[0]!).getByText("Atendido")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: /respondidos/ })).not.toBeInTheDocument()
  })

  it("um botão de IA por vez: com itens, conferir; ler de novo fica em Mais Opções", async () => {
    comTexto()
    renderizarLista()
    expect(await screen.findByRole("button", { name: "Conferir com IA" })).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Ler com IA" })).not.toBeInTheDocument()
    await emMaisOpcoes("Ler com IA", /^Mais Opções dos apontamentos/)
    expect(screen.getByRole("button", { name: "Ler com IA" })).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Conferir com IA" })).not.toBeInTheDocument()
  })

  it("mostra cada item com situação, condição, alvo, trecho, página, revisão e o atendimento", async () => {
    comTexto()
    renderizarLista()

    // Com item a responder, o já respondido começa recolhido.
    expect(itens()).toHaveLength(1)
    await userEvent.click(screen.getByRole("button", { name: "Já respondidos (1)" }))
    const [aberto, feito] = itens()
    expect(within(aberto!).getByText("Item 1")).toBeInTheDocument()
    expect(within(aberto!).getByText("Aberto")).toBeInTheDocument()
    expect(within(aberto!).getByText("Condiciona o seguimento")).toBeInTheDocument()
    expect(within(aberto!).getByText("Processo")).toBeInTheDocument()
    expect(within(aberto!).getByText(/revisão 1/)).toBeInTheDocument()
    expect(within(aberto!).getByRole("button", { name: "Registrar Atendimento" })).toBeInTheDocument()

    expect(within(feito!).getByText("Atendido")).toBeInTheDocument()
    expect(within(feito!).getByText("Estudo Técnico Preliminar · Seção 1")).toBeInTheDocument()
    expect(within(feito!).getByText(/p\. 2 · revisão 1/)).toBeInTheDocument()
    expect(within(feito!).getByText("Retificação do documento")).toBeInTheDocument()
    expect(within(feito!).getByText(/versão 3/)).toBeInTheDocument()
    expect(within(feito!).getByText("Memória incluída.")).toBeInTheDocument()
    expect(within(feito!).getByRole("button", { name: "Reabrir" })).toBeInTheDocument()
    expect(within(feito!).queryByText("Condiciona o seguimento")).not.toBeInTheDocument()
    await screen.findByRole("button", { name: "Novo Apontamento" })
  })

  it("o aberto com documento leva ao editor para retificar; o do processo e o resolvido, não (ADR-114)", async () => {
    comTexto()
    renderizarLista([
      apontamento(),
      apontamento({ id: "ap-doc", ordem: 4, documentoAlvo: "TR" }),
      apontamento({ id: "ap-sec", ordem: 5, documentoAlvo: "ETP", secaoAlvo: { codigo: "4", titulo: "Requisitos" } }),
      atendido,
    ])
    await userEvent.click(screen.getByRole("button", { name: "Já respondidos (1)" }))
    const [doProcesso, doDocumento, daSecao, feito] = itens()
    expect(within(doProcesso!).queryByRole("link", { name: "Retificar" })).not.toBeInTheDocument()
    expect(within(doDocumento!).getByRole("link", { name: "Retificar" })).toHaveAttribute(
      "href",
      `/processos/documento?id=${PROCESSO}&tipo=tr&secao=1&apontamento=ap-doc`,
    )
    expect(within(daSecao!).getByRole("link", { name: "Retificar" })).toHaveAttribute(
      "href",
      `/processos/documento?id=${PROCESSO}&tipo=etp&secao=4&apontamento=ap-sec`,
    )
    expect(within(feito!).queryByRole("link", { name: "Retificar" })).not.toBeInTheDocument()
    await screen.findByRole("button", { name: "Novo Apontamento" })
  })

  it("sem apontamentos, diz o que fazer", async () => {
    comTexto()
    renderizarLista([])
    expect(screen.getByText(/Nenhum apontamento registrado\. Registre cada pedido/)).toBeInTheDocument()
    await screen.findByRole("button", { name: "Novo Apontamento" })
  })

  it("somente leitura não lê o texto nem oferece mudança", () => {
    // Sem handler do texto: se a tela o pedisse, o servidor de teste falharia a requisição.
    renderizarLista([apontamento(), atendido], { somenteLeitura: true })
    expect(screen.getByText(/^Nenhum|Item 1/)).toBeInTheDocument()
    expect(screen.getAllByRole("button").map((botao) => botao.textContent)).toEqual(["Já respondidos (1)"])
  })

  it("nas Pendências internas o item de aviso tem a marca e se atende, mas não se acrescenta item nem se usa a IA", async () => {
    comTexto("Verificar com o setor de compras.")
    renderizarLista([apontamento({ origem: "aviso", trecho: "Verificar com o setor de compras." })], {
      manifestacao: { ...manifestacao, interna: true },
    })

    expect(within(itens()[0]!).getByText("Aviso")).toBeInTheDocument()
    expect(within(itens()[0]!).getByRole("button", { name: "Registrar Atendimento" })).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByText(/Registre cada pedido/)).not.toBeInTheDocument())
    expect(screen.queryByRole("button", { name: "Novo Apontamento" })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: /com IA/ })).not.toBeInTheDocument()
  })

  it("a manifestação excluída também é só leitura", () => {
    renderizarLista([], { manifestacao: { ...manifestacao, excluida: true } })
    expect(screen.getByText("Nenhum apontamento registrado.")).toBeInTheDocument()
    expect(screen.queryByRole("button")).not.toBeInTheDocument()
  })

  it("arquivo sem texto e sem transcrição avisa e não deixa registrar", async () => {
    comTexto("", true)
    renderizarLista([])
    expect(await screen.findByText(/não tem texto\. Cole a transcrição/)).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Novo Apontamento" })).not.toBeInTheDocument()
  })

  it("o texto que não carrega vira aviso, com o motivo do servidor", async () => {
    servidor.use(
      http.get(`${BASE}/manifestations/${MANIFESTACAO}/text`, () =>
        HttpResponse.json({ detail: "Manifestação não encontrada." }, { status: 404 }),
      ),
    )
    renderizarLista()
    expect(await screen.findByText(/Manifestação não encontrada\. Recarregue a página/)).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Novo Apontamento" })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: /^Mais Opções do item/ }))
    expect(screen.queryByRole("menuitem", { name: "Corrigir" })).not.toBeInTheDocument()
  })
})

describe("registrar", () => {
  it("o trecho fora do texto é apontado antes de enviar; dentro, sobe aparado com o processo como alvo", async () => {
    comTexto()
    let corpo: unknown
    servidor.use(
      http.post(`${BASE}/manifestations/${MANIFESTACAO}/findings`, async ({ request }) => {
        corpo = await request.json()
        return HttpResponse.json(apontamentoApi(), { status: 201 })
      }),
    )
    renderizarLista([])

    await userEvent.click(await screen.findByRole("button", { name: "Novo Apontamento" }))
    const registrar = screen.getByRole("button", { name: "Registrar Apontamento" })
    expect(registrar).toBeDisabled()
    expect(document.getElementById(registrar.getAttribute("aria-describedby") as string)).toHaveTextContent(
      "Informe o resumo do apontamento.",
    )

    await userEvent.type(screen.getByLabelText(/Resumo/), "Incluir a memória de cálculo")
    await userEvent.type(screen.getByLabelText(/Trecho da Manifestação/), "inclusao da justificativa do quantitativo")
    expect(screen.getByText(/O trecho não está no texto da manifestação/)).toBeInTheDocument()
    expect(registrar).toBeDisabled()

    await userEvent.clear(screen.getByLabelText(/Trecho da Manifestação/))
    // A quebra de linha do PDF no meio do trecho não conta.
    await userEvent.type(screen.getByLabelText(/Trecho da Manifestação/), "inclusão da justificativa do quantitativo")
    await userEvent.type(screen.getByLabelText(/Página/), "1a")
    await userEvent.click(screen.getByRole("checkbox", { name: /Condiciona o seguimento/ }))
    expect(screen.queryByText(/O trecho não está no texto/)).not.toBeInTheDocument()
    expect(screen.getByText("Escolha o documento primeiro.")).toBeInTheDocument()
    await userEvent.click(registrar)

    await waitFor(() =>
      expect(corpo).toEqual({
        summary: "Incluir a memória de cálculo",
        excerpt: "inclusão da justificativa do quantitativo",
        page: 1,
        targetDocument: null,
        targetSectionCode: null,
        conditionsProgress: true,
      }),
    )
    await waitFor(() => expect(avisos).toHaveBeenCalledWith("Item 3 registrado."))
    expect(screen.queryByRole("button", { name: "Registrar Apontamento" })).not.toBeInTheDocument()
  })

  it("o duplo clique em Registrar Apontamento manda um pedido só (auditoria: dois Item 1)", async () => {
    comTexto()
    let pedidos = 0
    servidor.use(
      http.post(`${BASE}/manifestations/${MANIFESTACAO}/findings`, () => {
        pedidos++
        return HttpResponse.json(apontamentoApi(), { status: 201 })
      }),
    )
    renderizarLista([])

    await userEvent.click(await screen.findByRole("button", { name: "Novo Apontamento" }))
    await userEvent.type(screen.getByLabelText(/Resumo/), "Incluir a memória de cálculo")
    await userEvent.type(screen.getByLabelText(/Trecho da Manifestação/), "com memória de cálculo")
    const registrar = screen.getByRole("button", { name: "Registrar Apontamento" })
    // Os dois cliques na mesma tarefa, antes de o botão ficar desligado.
    fireEvent.click(registrar)
    fireEvent.click(registrar)

    await waitFor(() => expect(avisos).toHaveBeenCalledWith("Item 3 registrado."))
    expect(pedidos).toBe(1)
    expect(avisos).toHaveBeenCalledTimes(1)
  })

  it("com documento e seção do processo, manda os dois; trocar o documento limpa a seção", async () => {
    comTexto()
    let corpo: { targetDocument: string | null; targetSectionCode: string | null; page: number | null } | undefined
    servidor.use(
      http.post(`${BASE}/manifestations/${MANIFESTACAO}/findings`, async ({ request }) => {
        corpo = (await request.json()) as typeof corpo
        return HttpResponse.json(apontamentoApi(), { status: 201 })
      }),
    )
    renderizarLista([])

    await userEvent.click(await screen.findByRole("button", { name: "Novo Apontamento" }))
    await userEvent.type(screen.getByLabelText(/Resumo/), "Rever a seção")
    await userEvent.type(screen.getByLabelText(/Trecho da Manifestação/), "com memória de cálculo")
    await userEvent.type(screen.getByLabelText(/Página/), "2")
    await userEvent.clear(screen.getByLabelText(/Página/))

    await userEvent.click(screen.getByRole("button", { name: /^Documento/ }))
    expect(screen.getByRole("option", { name: "Processo (sem documento)" })).toBeInTheDocument()
    expect(screen.queryByRole("option", { name: "Edital de Licitação" })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole("option", { name: "Estudo Técnico Preliminar" }))
    await userEvent.click(await screen.findByRole("button", { name: /^Seção/ }))
    await userEvent.click(screen.getByRole("option", { name: "Seção 3" }))

    await userEvent.click(screen.getByRole("button", { name: /^Documento/ }))
    await userEvent.click(screen.getByRole("option", { name: "Termo de Referência" }))
    await userEvent.click(await screen.findByRole("button", { name: /^Seção/ }))
    await userEvent.click(screen.getByRole("option", { name: "Seção 2" }))
    await userEvent.click(screen.getByRole("button", { name: "Registrar Apontamento" }))

    await waitFor(() => expect(corpo).toMatchObject({ targetDocument: "TR", targetSectionCode: "2", page: null }))
  })

  it("as seções que não carregam viram aviso no lugar da escolha", async () => {
    comTexto()
    servidor.use(
      http.get(`${BASE}/documents/:tipo`, () => HttpResponse.json({ detail: "falhou" }, { status: 500 })),
    )
    renderizarLista([])
    await userEvent.click(await screen.findByRole("button", { name: "Novo Apontamento" }))
    await userEvent.click(screen.getByRole("button", { name: /^Documento/ }))
    await userEvent.click(screen.getByRole("option", { name: "Estudo Técnico Preliminar" }))
    expect(await screen.findByText("Não foi possível carregar as seções.")).toBeInTheDocument()
  })

  it("a recusa do servidor chega como aviso, e o formulário fica aberto", async () => {
    comTexto()
    servidor.use(
      http.post(`${BASE}/manifestations/${MANIFESTACAO}/findings`, () =>
        HttpResponse.json({ detail: "O processo está encerrado." }, { status: 409 }),
      ),
    )
    renderizarLista([])
    await userEvent.click(await screen.findByRole("button", { name: "Novo Apontamento" }))
    await userEvent.type(screen.getByLabelText(/Resumo/), "Rever")
    await userEvent.type(screen.getByLabelText(/Trecho da Manifestação/), "com memória de cálculo")
    await userEvent.click(screen.getByRole("button", { name: "Registrar Apontamento" }))
    await waitFor(() => expect(avisos).toHaveBeenCalledWith("O processo está encerrado."))
    expect(screen.getByRole("button", { name: "Registrar Apontamento" })).toBeInTheDocument()
  })

  it("cancelar fecha o formulário sem enviar", async () => {
    comTexto()
    renderizarLista([])
    await userEvent.click(await screen.findByRole("button", { name: "Novo Apontamento" }))
    await userEvent.click(screen.getByRole("button", { name: "Cancelar" }))
    expect(screen.queryByLabelText(/Resumo/)).not.toBeInTheDocument()
  })
})

describe("corrigir", () => {
  it("abre com os dados do item, inclusive a seção, e manda a versão lida", async () => {
    comTexto()
    let corpo: unknown
    servidor.use(
      http.put(`${BASE}/findings/ap-2`, async ({ request }) => {
        corpo = await request.json()
        return HttpResponse.json(apontamentoApi({ position: 2 }))
      }),
    )
    renderizarLista([atendido])

    await emMaisOpcoes("Corrigir")
    expect(screen.getByLabelText(/Resumo/)).toHaveValue("Juntar a certidão")
    expect(screen.getByLabelText(/Página/)).toHaveValue("2")
    expect(await screen.findByRole("button", { name: /^Seção/ })).toHaveTextContent("Seção 1")
    await userEvent.type(screen.getByLabelText(/Resumo/), " negativa")
    await userEvent.click(screen.getByRole("button", { name: "Salvar Correção" }))

    await waitFor(() =>
      expect(corpo).toEqual({
        summary: "Juntar a certidão negativa",
        excerpt: "com memória de cálculo",
        page: 2,
        targetDocument: "ETP",
        targetSectionCode: "1",
        conditionsProgress: false,
        version: 4,
      }),
    )
    await waitFor(() => expect(avisos).toHaveBeenCalledWith("Item 2 corrigido."))
  })

  it("o documento que saiu do processo e a seção que saiu do documento continuam escolhíveis", async () => {
    comTexto()
    renderizarLista([
      apontamento({
        documentoAlvo: "Edital",
        secaoAlvo: { codigo: "ED-09", titulo: "Seção Antiga" },
        trecho: "com memória de cálculo",
      }),
    ])
    await emMaisOpcoes("Corrigir")
    expect(screen.getByRole("button", { name: /^Documento/ })).toHaveTextContent("Edital")
    await userEvent.click(await screen.findByRole("button", { name: /^Seção/ }))
    expect(screen.getByRole("option", { name: "Seção Antiga" })).toBeInTheDocument()
    expect(screen.getByRole("option", { name: "Seção 1" })).toBeInTheDocument()
  })
})

describe("atender", () => {
  it("a justificativa pede a nota, avisa que vira não acolhido e sobe a forma", async () => {
    comTexto()
    let corpo: unknown
    servidor.use(
      http.put(`${BASE}/findings/ap-1/resolution`, async ({ request }) => {
        corpo = await request.json()
        return HttpResponse.json(
          apontamentoApi({ position: 1, status: "NOT_ACCEPTED", statusLabel: "Não acolhido" }),
        )
      }),
    )
    renderizarLista([apontamento()])

    await userEvent.click(await screen.findByRole("button", { name: "Registrar Atendimento" }))
    expect(screen.getByText("Atendido", { selector: "strong" })).toBeInTheDocument()
    // Sem documento alvo, a versão que atendeu não aparece.
    expect(screen.queryByLabelText(/Versão que Atendeu/)).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole("button", { name: /^Forma de Atendimento/ }))
    await userEvent.click(screen.getByRole("option", { name: "Justificativa de não aplicação" }))
    expect(screen.getByText("Não acolhido", { selector: "strong" })).toBeInTheDocument()
    const salvar = screen.getByRole("button", { name: "Salvar Atendimento" })
    expect(salvar).toBeDisabled()
    expect(document.getElementById(salvar.getAttribute("aria-describedby") as string)).toHaveTextContent(
      "Informe por que o apontamento não se aplica.",
    )

    await userEvent.type(screen.getByLabelText(/Por que não se aplica/), "O quantitativo já consta do DFD.")
    await userEvent.click(salvar)

    await waitFor(() =>
      expect(corpo).toEqual({
        form: "NOT_APPLICABLE_JUSTIFICATION",
        note: "O quantitativo já consta do DFD.",
        attendedVersion: null,
        version: 0,
      }),
    )
    await waitFor(() => expect(avisos).toHaveBeenCalledWith("Item 1: não acolhido."))
  })

  it("a retificação de item com documento aceita a versão; trocar a forma a limpa", async () => {
    comTexto()
    let corpo: unknown
    servidor.use(
      http.put(`${BASE}/findings/ap-1/resolution`, async ({ request }) => {
        corpo = await request.json()
        return HttpResponse.json(apontamentoApi({ position: 1, status: "ATTENDED", statusLabel: "Atendido" }))
      }),
    )
    renderizarLista([apontamento({ documentoAlvo: "ETP" })])

    await userEvent.click(await screen.findByRole("button", { name: "Registrar Atendimento" }))
    await userEvent.type(screen.getByLabelText(/Versão que Atendeu/), "x2")
    expect(screen.getByLabelText(/Versão que Atendeu/)).toHaveValue("2")

    await userEvent.click(screen.getByRole("button", { name: /^Forma de Atendimento/ }))
    await userEvent.click(screen.getByRole("option", { name: "Cumprimento parcial" }))
    expect(screen.queryByLabelText(/Versão que Atendeu/)).not.toBeInTheDocument()
    expect(screen.getByLabelText(/O que ficou de fora e por quê/)).toBeInTheDocument()

    await userEvent.click(screen.getByRole("button", { name: /^Forma de Atendimento/ }))
    await userEvent.click(screen.getByRole("option", { name: "Retificação do documento" }))
    expect(screen.getByLabelText(/Versão que Atendeu/)).toHaveValue("")
    await userEvent.type(screen.getByLabelText(/Versão que Atendeu/), "3")
    await userEvent.clear(screen.getByLabelText(/Versão que Atendeu/))
    await userEvent.type(screen.getByLabelText(/Versão que Atendeu/), "3")
    await userEvent.type(screen.getByLabelText(/^Nota/), "Feito na versão 3.")
    await userEvent.click(screen.getByRole("button", { name: "Salvar Atendimento" }))

    await waitFor(() =>
      expect(corpo).toEqual({ form: "DOCUMENT_RECTIFICATION", note: "Feito na versão 3.", attendedVersion: 3, version: 0 }),
    )
    await waitFor(() => expect(avisos).toHaveBeenCalledWith("Item 1: atendido."))
  })

  it("a recusa chega como aviso, e cancelar fecha", async () => {
    comTexto()
    servidor.use(
      http.put(`${BASE}/findings/ap-1/resolution`, () =>
        HttpResponse.json({ detail: "Outra pessoa mudou este apontamento." }, { status: 412 }),
      ),
    )
    renderizarLista([apontamento()])
    await userEvent.click(await screen.findByRole("button", { name: "Registrar Atendimento" }))
    await userEvent.click(screen.getByRole("button", { name: "Salvar Atendimento" }))
    await waitFor(() => expect(avisos).toHaveBeenCalledWith("Outra pessoa mudou este apontamento."))
    await userEvent.click(screen.getByRole("button", { name: "Cancelar" }))
    expect(screen.queryByRole("button", { name: "Salvar Atendimento" })).not.toBeInTheDocument()
  })
})

describe("reabrir e excluir", () => {
  it("reabrir manda a versão lida e avisa", async () => {
    comTexto()
    let url = ""
    servidor.use(
      http.delete(`${BASE}/findings/ap-2/resolution`, ({ request }) => {
        url = request.url
        return HttpResponse.json(apontamentoApi({ id: "ap-2", position: 2 }))
      }),
    )
    renderizarLista([atendido])
    await userEvent.click(screen.getByRole("button", { name: "Reabrir" }))
    await waitFor(() => expect(avisos).toHaveBeenCalledWith("Item 2 reaberto."))
    expect(new URL(url).searchParams.get("version")).toBe("4")
  })

  it("reabrir recusado chega como aviso", async () => {
    comTexto()
    servidor.use(
      http.delete(`${BASE}/findings/ap-2/resolution`, () =>
        HttpResponse.json({ detail: "O processo está encerrado." }, { status: 409 }),
      ),
    )
    renderizarLista([atendido])
    await userEvent.click(screen.getByRole("button", { name: "Reabrir" }))
    await waitFor(() => expect(avisos).toHaveBeenCalledWith("O processo está encerrado."))
  })

  it("excluir pede confirmação, manda a versão e avisa", async () => {
    comTexto()
    let url = ""
    servidor.use(
      http.delete(`${BASE}/findings/ap-1`, ({ request }) => {
        url = request.url
        return new HttpResponse(null, { status: 204 })
      }),
    )
    renderizarLista([apontamento()])
    await emMaisOpcoes("Excluir")
    expect(screen.getByText(/Excluir o item 1\? Ele sai da lista/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Cancelar" }))
    expect(screen.queryByRole("button", { name: "Excluir Item" })).not.toBeInTheDocument()

    await emMaisOpcoes("Excluir")
    await userEvent.click(screen.getByRole("button", { name: "Excluir Item" }))
    await waitFor(() => expect(avisos).toHaveBeenCalledWith("Item 1 excluído."))
    expect(new URL(url).searchParams.get("version")).toBe("0")
  })

  it("excluir recusado avisa e fecha a confirmação", async () => {
    comTexto()
    servidor.use(
      http.delete(`${BASE}/findings/ap-1`, () =>
        HttpResponse.json({ detail: "Outra pessoa mudou este apontamento." }, { status: 412 }),
      ),
    )
    renderizarLista([apontamento()])
    await emMaisOpcoes("Excluir")
    await userEvent.click(screen.getByRole("button", { name: "Excluir Item" }))
    await waitFor(() => expect(avisos).toHaveBeenCalledWith("Outra pessoa mudou este apontamento."))
    expect(screen.queryByRole("button", { name: "Excluir Item" })).not.toBeInTheDocument()
  })
})

describe("o digitado e não salvo sobrevive à atualização da página (decisão 150)", () => {
  const guardado = (chave: string) => window.sessionStorage.getItem(`geradocs:rascunho:${chave}`)

  it("o item novo volta aberto, com o texto, e descartar o apaga", async () => {
    comTexto()
    const antes = renderizarLista([])
    await userEvent.click(await screen.findByRole("button", { name: "Novo Apontamento" }))
    await userEvent.type(screen.getByLabelText(/Resumo/), "Incluir a memória")
    await userEvent.type(screen.getByLabelText(/Página/), "7")
    expect(guardado(`apontamento:novo:${MANIFESTACAO}`)).toContain("Incluir a memória")
    antes.unmount()

    renderizarLista([])
    await waitFor(() => expect(screen.getByLabelText(/Resumo/)).toHaveValue("Incluir a memória"))
    expect(screen.getByLabelText(/Página/)).toHaveValue("7")
    expect(screen.getByText("Recuperamos o que você digitou aqui e não salvou.")).toBeInTheDocument()

    await userEvent.click(screen.getByRole("button", { name: "Descartar o recuperado" }))
    expect(screen.getByLabelText(/Resumo/)).toHaveValue("")
    expect(screen.getByLabelText(/Página/)).toHaveValue("")
    expect(screen.queryByText(/Recuperamos/)).not.toBeInTheDocument()
    expect(guardado(`apontamento:novo:${MANIFESTACAO}`)).toBeNull()
  })

  it("registrar e cancelar apagam o rascunho", async () => {
    comTexto()
    servidor.use(
      http.post(`${BASE}/manifestations/${MANIFESTACAO}/findings`, () =>
        HttpResponse.json(apontamentoApi(), { status: 201 }),
      ),
    )
    renderizarLista([])
    await userEvent.click(await screen.findByRole("button", { name: "Novo Apontamento" }))
    await userEvent.type(screen.getByLabelText(/Resumo/), "Incluir a memória")
    await userEvent.click(screen.getByRole("button", { name: "Cancelar" }))
    expect(guardado(`apontamento:novo:${MANIFESTACAO}`)).toBeNull()

    await userEvent.click(screen.getByRole("button", { name: "Novo Apontamento" }))
    await userEvent.type(screen.getByLabelText(/Resumo/), "Incluir a memória")
    await userEvent.type(screen.getByLabelText(/Trecho da Manifestação/), "com memória de cálculo")
    expect(guardado(`apontamento:novo:${MANIFESTACAO}`)).not.toBeNull()
    await userEvent.click(screen.getByRole("button", { name: "Registrar Apontamento" }))
    await waitFor(() => expect(avisos).toHaveBeenCalledWith("Item 3 registrado."))
    expect(guardado(`apontamento:novo:${MANIFESTACAO}`)).toBeNull()
  })

  it("o atendimento volta aberto, com a forma, a versão e a nota", async () => {
    comTexto()
    const antes = renderizarLista([apontamento({ documentoAlvo: "ETP" })])
    await userEvent.click(await screen.findByRole("button", { name: "Registrar Atendimento" }))
    await userEvent.type(screen.getByLabelText(/Versão que Atendeu/), "3")
    await userEvent.type(screen.getByLabelText(/^Nota/), "Feito na versão 3.")
    antes.unmount()

    renderizarLista([apontamento({ documentoAlvo: "ETP" })])
    await waitFor(() => expect(screen.getByLabelText(/^Nota/)).toHaveValue("Feito na versão 3."))
    expect(screen.getByLabelText(/Versão que Atendeu/)).toHaveValue("3")
    expect(screen.getByText("Recuperamos o que você digitou aqui e não salvou.")).toBeInTheDocument()
    await screen.findByRole("button", { name: "Novo Apontamento" })
  })

  it("a correção volta aberta, e avisa quando o item salvo mudou depois", async () => {
    comTexto()
    const antes = renderizarLista([apontamento()])
    await emMaisOpcoes("Corrigir")
    await userEvent.type(screen.getByLabelText(/Resumo/), " e a pesquisa")
    antes.unmount()

    renderizarLista([apontamento({ resumo: "Incluir a memória de cálculo do quantitativo", versao: 1 })])
    await waitFor(() => expect(screen.getByLabelText(/Resumo/)).toHaveValue("Incluir a memória de cálculo e a pesquisa"))
    expect(screen.getByText(/O texto salvo mudou depois disso: confira antes de salvar\./)).toBeInTheDocument()
    await screen.findByRole("button", { name: "Novo Apontamento" })
  })
})
