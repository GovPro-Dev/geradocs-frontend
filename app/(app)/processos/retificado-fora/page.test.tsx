import { HttpResponse, http } from "msw"
import { beforeEach, describe, expect, it, vi } from "vitest"

import RetificadoFora from "@/app/(app)/processos/retificado-fora/page"
import { documentoApi, processoApi } from "@/lib/teste/fixtures-api"
import { urlDaApi } from "@/lib/teste/handlers"
import { cleanup, fireEvent, renderizar, screen, userEvent, waitFor, within } from "@/lib/teste/renderizar"
import { servidor } from "@/lib/teste/servidor-msw"

/**
 * A tela do documento retificado fora (ADR-117 do back-end): o envio, a
 * conferência da divisão, a comparação seção a seção e a confirmação, que
 * grava a versão seguinte e gera os arquivos dela.
 */
const push = vi.fn()
const naoEncontrada = vi.fn(() => {
  throw new Error("NEXT_NOT_FOUND")
})
let consulta = new URLSearchParams()
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
  useSearchParams: () => consulta,
  notFound: () => naoEncontrada(),
}))
const toast = vi.fn()
vi.mock("@/components/shared/providers", async (original) => ({
  ...(await original<typeof import("@/components/shared/providers")>()),
  useToast: () => toast,
}))
const salvar = vi.fn()
vi.mock("@/lib/navegador/salvar-arquivo", () => ({ salvarArquivo: (...args: unknown[]) => salvar(...args) }))

const PROCESSO = "3f2b1a00-1111-4222-8333-444455556666"
const BASE = `${urlDaApi}/procurement-processes/${PROCESSO}`
const ROTA = `${BASE}/documents/ETP/external-rectifications`

function revisao(numero: number, extra: Record<string, unknown> = {}) {
  return {
    documentType: "ETP",
    revision: numero,
    fileName: `ETP r${numero}.pdf`,
    mediaType: "application/pdf",
    byteSize: 2048,
    sha256: "0".repeat(64),
    textAvailable: true,
    basedOnVersion: 1,
    attachedBy: "Ana Souza",
    attachedAt: "2026-12-17T10:00:00Z",
    // Como o servidor manda a revisão ainda não aplicada: os campos com `null`, não ausentes.
    appliedVersion: null,
    appliedBy: null,
    appliedAt: null,
    ...extra,
  }
}

const PROPOSTA = {
  documentType: "ETP",
  revision: 2,
  structureTitle: "Estudo Técnico Preliminar",
  text: "1. DESCRIÇÃO DA NECESSIDADE\nA merenda acabou.\n2. PRAZO\n5 dias úteis.",
  sections: [],
  segments: [
    { kind: "SECTION", start: 0, end: 46, block: 1, heading: "1. DESCRIÇÃO DA NECESSIDADE", sectionCode: "1" },
    { kind: "SECTION", start: 46, end: 70, block: 2, heading: "2. PRAZO", sectionCode: "2" },
  ],
  documentSections: [
    { code: "1", title: "Descrição da Necessidade", anchor: true, written: true },
    { code: "2", title: "Prazo", anchor: true, written: true },
  ],
  warnings: [] as unknown[],
}

const COMPARACAO = {
  basedOnVersion: 1,
  nextVersion: 2,
  fileChangesSomething: true,
  sections: [
    { sectionCode: "1", title: "Descrição da Necessidade", status: "UNCHANGED", versionText: "A", newText: "A" },
    { sectionCode: "2", title: "Prazo", status: "CHANGED_BY_FILE", versionText: "15 dias.", newText: "5 dias úteis." },
  ],
  draftChanges: [] as unknown[],
}

function comDocumento(versao: number) {
  servidor.use(
    http.get(`${BASE}/documents/ETP`, () => HttpResponse.json({ ...documentoApi, processId: PROCESSO, currentVersion: versao })),
  )
}

function comRevisoes(lista: unknown[]) {
  servidor.use(http.get(ROTA, () => HttpResponse.json(lista)))
}

function comProposta() {
  servidor.use(http.post(`${ROTA}/2/segmentation`, () => HttpResponse.json(PROPOSTA)))
}

function comComparacao(respostas: Record<string, unknown>[]) {
  const corpos: unknown[] = []
  servidor.use(
    http.post(`${ROTA}/2/comparison`, async ({ request }) => {
      corpos.push(await request.json())
      return HttpResponse.json(respostas[Math.min(corpos.length - 1, respostas.length - 1)])
    }),
  )
  return corpos
}

function comNormas() {
  servidor.use(http.get(`${urlDaApi}/regulations`, () => HttpResponse.json([])))
}

function abrir(parametros: Record<string, string> = { id: PROCESSO, tipo: "etp" }) {
  consulta = new URLSearchParams(parametros)
  renderizar(<RetificadoFora />)
}

/** A mensagem visível e a mesma descrição, para o leitor de tela, do botão que ela trava. */
async function mensagemDupla(texto: string) {
  await waitFor(() => expect(screen.getAllByText(texto)).toHaveLength(2))
}

beforeEach(() => {
  push.mockReset()
  toast.mockReset()
  salvar.mockReset()
  naoEncontrada.mockClear()
  comNormas()
})

describe("o documento retificado fora", () => {
  it("o tipo desconhecido não existe", () => {
    expect(() => abrir({ id: PROCESSO, tipo: "xyz" })).toThrow("NEXT_NOT_FOUND")
  })

  it("antes da v1, diz que o documento feito fora entra como versão 0", async () => {
    comDocumento(0)
    comRevisoes([])
    abrir()
    expect(
      await screen.findByText(/ainda não tem versão feita na plataforma. Antes da primeira versão/),
    ).toBeInTheDocument()
    expect(screen.queryByRole("region", { name: "Arquivo retificado" })).not.toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Voltar ao Processo" })).toHaveAttribute(
      "href",
      `/processos/detalhe?id=${PROCESSO}`,
    )
  })

  it("com o documento ainda na versão anterior e a lista nova, a revisão que ficou para trás não volta a conferir", async () => {
    // Logo depois da confirmação a lista nova pode chegar antes do documento lido de novo.
    comDocumento(1)
    comRevisoes([revisao(2, { basedOnVersion: 1, appliedVersion: 2 }), revisao(1, { basedOnVersion: 1 })])
    const divisoes: string[] = []
    servidor.use(
      http.post(`${ROTA}/:revisao/segmentation`, ({ params }) => {
        divisoes.push(String(params.revisao))
        return HttpResponse.json(PROPOSTA)
      }),
    )
    abrir()

    const lista = await screen.findByRole("list", { name: "Revisões enviadas" })
    expect(within(lista).getByRole("listitem", { name: "Revisão 2" })).toHaveTextContent("Virou a v2")
    expect(within(lista).getByRole("listitem", { name: "Revisão 1" })).toHaveTextContent("Enviada sobre a v1")
    expect(screen.getByText(/vira a v3 como retificação/)).toBeInTheDocument()
    expect(screen.queryByRole("region", { name: "Conferência da divisão" })).not.toBeInTheDocument()
    expect(divisoes).toEqual([])
  })

  it("mostra cada revisão com a situação dela e baixa o arquivo", async () => {
    comDocumento(2)
    comRevisoes([
      revisao(1, { appliedVersion: 2, appliedBy: "Bruno Lima", appliedAt: "2026-12-17T11:00:00Z" }),
      revisao(3, { textAvailable: false, basedOnVersion: 2 }),
      revisao(4, { basedOnVersion: 1 }),
    ])
    servidor.use(
      http.get(`${ROTA}/1/file`, () =>
        HttpResponse.text("%PDF-1.7", {
          headers: { "Content-Type": "application/pdf", "Content-Disposition": 'attachment; filename="etp.pdf"' },
        }),
      ),
    )
    abrir()

    const lista = await screen.findByRole("list", { name: "Revisões enviadas" })
    expect(within(lista).getByRole("listitem", { name: "Revisão 1" })).toHaveTextContent("Virou a v2")
    expect(within(lista).getByRole("listitem", { name: "Revisão 1" })).toHaveTextContent("confirmada por Bruno Lima")
    expect(within(lista).getByRole("listitem", { name: "Revisão 3" })).toHaveTextContent("Sem texto para dividir")
    expect(within(lista).getByRole("listitem", { name: "Revisão 4" })).toHaveTextContent("Enviada sobre a v1")
    // Nenhuma a conferir: a conferência não aparece.
    expect(screen.queryByRole("region", { name: "Conferência da divisão" })).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole("button", { name: "Baixar ETP r1.pdf, revisão 1" }))
    await waitFor(() => expect(salvar).toHaveBeenCalledWith(expect.any(Blob), "etp.pdf"))
  })

  it("a recusa do download vai ao aviso", async () => {
    comDocumento(1)
    comRevisoes([revisao(1, { textAvailable: false })])
    servidor.use(
      http.get(`${ROTA}/1/file`, () => HttpResponse.json({ detail: "Documento retificado fora não encontrado." }, { status: 404 })),
    )
    abrir()
    await userEvent.click(await screen.findByRole("button", { name: "Baixar ETP r1.pdf, revisão 1" }))
    await waitFor(() => expect(toast).toHaveBeenCalledWith("Documento retificado fora não encontrado."))
    expect(salvar).not.toHaveBeenCalled()
  })

  it("envia o arquivo, recusa o que não é PDF nem DOCX e mostra a recusa do servidor", async () => {
    comDocumento(1)
    let lista: Record<string, unknown>[] = []
    servidor.use(http.get(ROTA, () => HttpResponse.json(lista)))
    let envios = 0
    servidor.use(
      http.post(ROTA, () => {
        envios += 1
        if (envios === 1) {
          return HttpResponse.json({ detail: "O espaço dos documentos feitos fora está desligado para o órgão." }, { status: 400 })
        }
        lista = [revisao(1, { textAvailable: false })]
        return HttpResponse.json(lista[0], { status: 201 })
      }),
    )
    abrir()
    await screen.findByRole("region", { name: "Arquivo retificado" })
    // O campo some com o arquivo escolhido e volta quando ele é removido: cada escolha o procura de novo.
    const campo = () => document.querySelector<HTMLInputElement>('input[type="file"]') as HTMLInputElement

    fireEvent.change(campo(), { target: { files: [new File(["x"], "ETP.txt", { type: "text/plain" })] } })
    await mensagemDupla("O documento precisa ser PDF ou DOCX.")
    expect(screen.getByRole("button", { name: "Enviar Arquivo" })).toBeDisabled()

    await userEvent.click(screen.getByRole("button", { name: "Remover arquivo" }))
    fireEvent.change(campo(), { target: { files: [new File(["%PDF"], "ETP r1.pdf", { type: "application/pdf" })] } })
    await userEvent.click(await screen.findByRole("button", { name: "Enviar Arquivo" }))
    expect(await screen.findByText("O espaço dos documentos feitos fora está desligado para o órgão.")).toBeInTheDocument()

    await userEvent.click(screen.getByRole("button", { name: "Enviar Arquivo" }))
    await waitFor(() => expect(toast).toHaveBeenCalledWith("Arquivo guardado como a revisão 1. Confira a divisão abaixo."))
    expect(await screen.findByRole("listitem", { name: "Revisão 1" })).toHaveTextContent("Sem texto para dividir")
    expect(screen.queryByRole("button", { name: "Enviar Arquivo" })).not.toBeInTheDocument()
  })

  it("confere, compara e confirma a versão seguinte, que sai com os arquivos", async () => {
    comDocumento(1)
    comRevisoes([revisao(2), revisao(1, { basedOnVersion: 1, textAvailable: false })])
    comProposta()
    const comparacoes = comComparacao([COMPARACAO])
    let confirmacao: Record<string, unknown> = {}
    servidor.use(
      http.put(`${ROTA}/2/segmentation`, async ({ request }) => {
        confirmacao = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ ...documentoApi, processId: PROCESSO, currentVersion: 2 })
      }),
    )
    abrir()

    expect(await screen.findByRole("heading", { name: "Conferir a Divisão da Revisão 2" })).toBeInTheDocument()
    // A sugestão da IA é da versão 0; aqui não aparece.
    expect(screen.queryByRole("button", { name: /Sugerir com IA/ })).not.toBeInTheDocument()
    await userEvent.click(await screen.findByRole("button", { name: "Comparar com a v1" }))

    const comparacao = await screen.findByRole("region", { name: "Comparação e confirmação" })
    expect(comparacoes[0]).toEqual({
      choices: [
        { block: 1, destination: "SECTION", sectionCode: "1" },
        { block: 2, destination: "SECTION", sectionCode: "2" },
      ],
    })
    expect(within(comparacao).getByText("1 seção muda e 1 fica igual na v2.")).toBeInTheDocument()
    const prazo = within(comparacao).getByRole("listitem", { name: "Prazo" })
    expect(within(prazo).getByText("Mudada pelo arquivo")).toBeInTheDocument()
    expect(within(prazo).getByLabelText("Na v1")).toHaveTextContent("15 dias.")
    expect(within(prazo).getByLabelText("Na v2")).toHaveTextContent("5 dias úteis.")
    expect(within(comparacao).queryByRole("listitem", { name: "Descrição da Necessidade" })).not.toBeInTheDocument()

    // Sem a natureza, não confirma e diz o que falta.
    await userEvent.click(screen.getByRole("button", { name: "Confirmar a v2" }))
    await mensagemDupla("Diga se a retificação é erro material ou alteração substancial.")
    await userEvent.click(screen.getByRole("button", { name: /Retificação: Erro material/ }))
    await userEvent.click(screen.getByRole("button", { name: "Confirmar a v2" }))
    await mensagemDupla("Descreva o que está sendo retificado.")

    await userEvent.type(screen.getByLabelText("O que está sendo retificado"), "Prazo corrigido")
    expect(screen.getByText("1.485 caracteres restantes")).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Confirmar a v2" }))

    await waitFor(() => expect(push).toHaveBeenCalledWith(`/documentos/documento?processo=${PROCESSO}&tipo=etp&gerado=1`))
    expect(confirmacao).toEqual({
      choices: [
        { block: 1, destination: "SECTION", sectionCode: "1" },
        { block: 2, destination: "SECTION", sectionCode: "2" },
      ],
      rectificationKind: "MATERIAL_ERROR",
      rectificationDetail: "Prazo corrigido",
    })
    expect(toast).toHaveBeenCalledWith("A v2 do ETP foi gravada como retificação.")
  })

  it("o detalhe além do limite diz quanto sobra e não confirma", async () => {
    comDocumento(1)
    comRevisoes([revisao(2)])
    comProposta()
    comComparacao([COMPARACAO])
    abrir()
    await userEvent.click(await screen.findByRole("button", { name: "Comparar com a v1" }))
    await screen.findByRole("region", { name: "Comparação e confirmação" })
    await userEvent.click(screen.getByRole("button", { name: /Retificação: Alteração substancial/ }))
    fireEvent.change(screen.getByLabelText("O que está sendo retificado"), { target: { value: "x".repeat(1502) } })
    expect(screen.getByText("2 caracteres além do limite")).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Confirmar a v2" }))
    await mensagemDupla("O detalhe precisa ter no máximo 1.500 caracteres.")
    expect(push).not.toHaveBeenCalled()
  })

  it("o digitado volta ao comparar de novo depois de atualizar; descartar o apaga (decisão 150)", async () => {
    comDocumento(1)
    comRevisoes([revisao(2)])
    comProposta()
    comComparacao([COMPARACAO])
    abrir()
    await userEvent.click(await screen.findByRole("button", { name: "Comparar com a v1" }))
    await screen.findByRole("region", { name: "Comparação e confirmação" })
    await userEvent.click(screen.getByRole("button", { name: /Retificação: Alteração substancial/ }))
    await userEvent.type(screen.getByLabelText("O que está sendo retificado"), "Prazo corrigido")
    cleanup()

    abrir()
    await userEvent.click(await screen.findByRole("button", { name: "Comparar com a v1" }))
    await screen.findByRole("region", { name: "Comparação e confirmação" })
    await waitFor(() => expect(screen.getByLabelText("O que está sendo retificado")).toHaveValue("Prazo corrigido"))
    expect(screen.getByText("Recuperamos o que você digitou aqui e não salvou.")).toBeInTheDocument()
    // A natureza também voltou: confirmar não pede mais nada.
    expect(screen.queryByText("Diga se a retificação é erro material ou alteração substancial.")).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole("button", { name: "Descartar o recuperado" }))
    expect(screen.getByLabelText("O que está sendo retificado")).toHaveValue("")
    await userEvent.click(screen.getByRole("button", { name: "Confirmar a v2" }))
    await mensagemDupla("Diga se a retificação é erro material ou alteração substancial.")
    expect(window.sessionStorage.getItem(`geradocs:rascunho:retificacao-fora:${PROCESSO}:ETP:2`)).toBeNull()
  })

  it("o arquivo que não muda nada avisa e não oferece a confirmação", async () => {
    comDocumento(1)
    comRevisoes([revisao(2)])
    comProposta()
    comComparacao([{ ...COMPARACAO, fileChangesSomething: false, sections: [COMPARACAO.sections[0]] }])
    abrir()
    await userEvent.click(await screen.findByRole("button", { name: "Comparar com a v1" }))
    expect(
      await screen.findByText("O arquivo tem o mesmo texto da v1 nas seções que recebe: não há o que retificar."),
    ).toBeInTheDocument()
    expect(screen.getByText("0 seções mudam e 1 fica igual na v2.")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Confirmar a v2" })).not.toBeInTheDocument()
  })

  it("a alteração do rascunho pede a marcação, e a recusa por rascunho compara de novo", async () => {
    comDocumento(1)
    comRevisoes([revisao(2)])
    comProposta()
    const comRascunho = {
      ...COMPARACAO,
      sections: [
        ...COMPARACAO.sections,
        { sectionCode: "AH-1", title: "Garantia", status: "NEW_SECTION", versionText: null, newText: "5%." },
        { sectionCode: "3", title: "Foro", status: "DRAFT_CHANGE", versionText: "Vitória.", newText: null },
      ],
      draftChanges: [
        { sectionCode: "3", title: "Foro", replacedByFile: false },
        { sectionCode: "2", title: "Prazo", replacedByFile: true },
      ],
    }
    const comparacoes = comComparacao([comRascunho, { ...comRascunho, draftChanges: [comRascunho.draftChanges[0]] }])
    let confirmacoes = 0
    let corpo: Record<string, unknown> = {}
    servidor.use(
      http.put(`${ROTA}/2/segmentation`, async ({ request }) => {
        confirmacoes += 1
        corpo = (await request.json()) as Record<string, unknown>
        return HttpResponse.json(
          { status: 409, code: "DRAFT_HAS_CHANGES", detail: "O rascunho tem alteração que ainda não virou versão em: Foro." },
          { status: 409 },
        )
      }),
    )
    abrir()
    await userEvent.click(await screen.findByRole("button", { name: "Comparar com a v1" }))
    const regiao = await screen.findByRole("region", { name: "Comparação e confirmação" })
    expect(within(regiao).getByText("3 seções mudam e 1 fica igual na v2.")).toBeInTheDocument()
    const garantia = within(regiao).getByRole("listitem", { name: "Garantia" })
    expect(within(garantia).getByText("Seção nova")).toBeInTheDocument()
    expect(within(garantia).getByLabelText("Na v1")).toHaveTextContent("Não está nesta versão.")
    const foro = within(regiao).getByRole("listitem", { name: "Foro" })
    expect(within(foro).getByText("Alteração do rascunho")).toBeInTheDocument()
    expect(within(foro).getByLabelText("Na v2")).toHaveTextContent("Não está nesta versão.")
    expect(
      screen.getByText(/O rascunho tem alteração que ainda não virou versão em: Foro \(entra na versão\); Prazo \(o arquivo substitui\)\./),
    ).toBeInTheDocument()

    await userEvent.click(screen.getByRole("button", { name: /Retificação: Alteração substancial/ }))
    await userEvent.type(screen.getByLabelText("O que está sendo retificado"), "Garantia incluída")
    await userEvent.click(screen.getByRole("button", { name: "Confirmar a v2" }))
    await mensagemDupla("Marque que aceita como ficam as seções com alteração do rascunho.")
    expect(confirmacoes).toBe(0)

    await userEvent.click(screen.getByLabelText("Aceito como essas seções ficam na v2"))
    await userEvent.click(screen.getByRole("button", { name: "Confirmar a v2" }))
    await waitFor(() => expect(confirmacoes).toBe(1))
    expect(corpo.acceptDraftChanges).toBe(true)
    expect(corpo.rectificationKind).toBe("SUBSTANTIAL_CHANGE")
    // A recusa pede a comparação de agora: a lista nova recomeça a marcação.
    await waitFor(() => expect(comparacoes).toHaveLength(2))
    expect(await screen.findByText(/em: Foro \(entra na versão\)\./)).toBeInTheDocument()
    expect(screen.getByLabelText("Aceito como essas seções ficam na v2")).not.toBeChecked()
    expect(push).not.toHaveBeenCalled()
  })

  it("mudar um destino desfaz a comparação feita", async () => {
    comDocumento(1)
    comRevisoes([revisao(2)])
    comProposta()
    comComparacao([COMPARACAO])
    abrir()
    await userEvent.click(await screen.findByRole("button", { name: "Comparar com a v1" }))
    await screen.findByRole("region", { name: "Comparação e confirmação" })

    await userEvent.click(screen.getByRole("button", { name: "Destino de 2. PRAZO" }))
    await userEvent.click(screen.getByRole("option", { name: "Juntar a Descrição da Necessidade" }))

    await waitFor(() =>
      expect(screen.queryByRole("region", { name: "Comparação e confirmação" })).not.toBeInTheDocument(),
    )
  })

  it("as recusas da divisão e da comparação aparecem na tela", async () => {
    comDocumento(1)
    comRevisoes([revisao(2)])
    let divisoes = 0
    servidor.use(
      http.post(`${ROTA}/2/segmentation`, () => {
        divisoes += 1
        return divisoes === 1
          ? HttpResponse.json({ detail: "O processo está encerrado. Reabra-o para retificar o documento." }, { status: 400 })
          : HttpResponse.json(PROPOSTA)
      }),
      http.post(`${ROTA}/2/comparison`, () =>
        HttpResponse.json(
          { detail: "O arquivo foi enviado sobre a versão 1, e o documento já está na versão 2." },
          { status: 400 },
        ),
      ),
    )
    abrir()
    expect(
      await screen.findByText("O processo está encerrado. Reabra-o para retificar o documento."),
    ).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: /Tentar/ }))
    await userEvent.click(await screen.findByRole("button", { name: "Comparar com a v1" }))
    expect(
      await screen.findByText("O arquivo foi enviado sobre a versão 1, e o documento já está na versão 2."),
    ).toBeInTheDocument()
    expect(screen.queryByRole("region", { name: "Comparação e confirmação" })).not.toBeInTheDocument()
  })

  it("as falhas ao ler o documento e a lista oferecem tentar de novo", async () => {
    servidor.use(http.get(`${BASE}/documents/ETP`, () => HttpResponse.json({ detail: "Falhou o documento." }, { status: 500 })))
    comRevisoes([])
    abrir()
    expect(await screen.findByText("Falhou o documento.")).toBeInTheDocument()
  })

  it("a falha da lista aparece no lugar do envio", async () => {
    comDocumento(1)
    servidor.use(http.get(ROTA, () => HttpResponse.json({ detail: "Falhou a lista." }, { status: 500 })))
    abrir()
    expect(await screen.findByText("Falhou a lista.")).toBeInTheDocument()
  })
})

describe("o processo encerrado (decisão 183)", () => {
  const encerrado = (revisoes: () => Response) => {
    servidor.use(
      http.get(BASE, () =>
        HttpResponse.json({ ...processoApi, id: PROCESSO, status: "CLOSED", closedAt: "2026-12-20T12:00:00Z" }),
      ),
      http.get(`${BASE}/documents/ETP`, () => HttpResponse.json({ ...documentoApi, currentVersion: 1 })),
      http.get(ROTA, revisoes),
      http.get(`${ROTA}/1/file`, () => HttpResponse.arrayBuffer(new TextEncoder().encode("%PDF").buffer)),
    )
    consulta = new URLSearchParams({ id: PROCESSO, tipo: "etp" })
    renderizar(<RetificadoFora />)
    return screen.findByRole("link", { name: "Abrir o Processo" })
  }

  it("os arquivos já enviados seguem para baixar, sem enviar nem conferir outro", async () => {
    salvar.mockClear()
    expect(await encerrado(() => HttpResponse.json([revisao(1)]))).toHaveAttribute(
      "href",
      expect.stringContaining("#reabrir-processo"),
    )
    const enviadas = within(await screen.findByRole("list", { name: "Revisões enviadas" }))
    expect(enviadas.getByText("Revisão 1 · ETP r1.pdf")).toBeInTheDocument()
    expect(screen.getAllByRole("button")).toHaveLength(1)
    expect(screen.queryByText(/O arquivo é dividido nas seções/)).not.toBeInTheDocument()
    await userEvent.click(enviadas.getByRole("button", { name: "Baixar ETP r1.pdf, revisão 1" }))
    await waitFor(() => expect(salvar).toHaveBeenCalledWith(expect.anything(), "ETP r1.pdf"))
  })

  it("sem arquivo enviado, só o aviso", async () => {
    await encerrado(() => HttpResponse.json([]))
    expect(screen.queryByRole("button")).not.toBeInTheDocument()
    expect(screen.queryByRole("list", { name: "Revisões enviadas" })).not.toBeInTheDocument()
  })

  it("se a lista não chega, o aviso fica e a falha é dita", async () => {
    await encerrado(() => HttpResponse.json({ detail: "Falhou a lista." }, { status: 500 }))
    expect(screen.getByText("Falhou a lista.")).toBeInTheDocument()
  })
})
