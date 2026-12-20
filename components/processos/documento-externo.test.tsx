import { HttpResponse, http } from "msw"
import { beforeEach, describe, expect, it, vi } from "vitest"

import {
  AnexarDocumentoExterno,
  BaixarVersaoExterna,
  chaveDoDocumentoExterno,
  VersaoZero,
} from "@/components/processos/documento-externo"
import { urlDaApi } from "@/lib/teste/handlers"
import { cleanup, fireEvent, renderizar, screen, userEvent, waitFor, within } from "@/lib/teste/renderizar"
import { servidor } from "@/lib/teste/servidor-msw"
import type { VersaoExterna } from "@/lib/types"

/**
 * O documento feito fora, a versão 0 (ADR-105 do back-end): o resumo da
 * revisão vigente com as anteriores, o download autenticado e o envio pelo
 * cartão do documento.
 */
const toast = vi.fn()
vi.mock("@/components/shared/providers", async (original) => ({
  ...(await original<typeof import("@/components/shared/providers")>()),
  useToast: () => toast,
}))

const PROCESSO = "3f2b1a00-1111-4222-8333-444455556666"
const ENTIDADE = "615aa89a-215e-4591-add9-0264c0b4639e"
const criou = vi.fn(() => "blob:externo")
const revogou = vi.fn()

beforeEach(() => {
  toast.mockReset()
  criou.mockClear()
  revogou.mockClear()
  Object.assign(URL, { createObjectURL: criou, revokeObjectURL: revogou })
})

function revisao(numero: number, extra: Partial<VersaoExterna> = {}): VersaoExterna {
  return {
    tipo: "ETP",
    revisao: numero,
    vigente: false,
    nomeDoArquivo: `etp-r${numero}.pdf`,
    formato: "PDF",
    tamanho: 182_431,
    sha256: "a".repeat(64),
    temTexto: true,
    anexadoPor: "Ana Souza",
    anexadoEm: "2026-12-13T01:30:00Z",
    ...extra,
  }
}

describe("a versão 0 no cartão", () => {
  it("mostra a revisão vigente com a etiqueta, o tamanho, quem anexou e quem elaborou", () => {
    renderizar(
      <VersaoZero
        processoId={PROCESSO}
        revisoes={[revisao(1, { vigente: true, autor: "Maria da Silva", datadoEm: "2025-10-20" })]}
      />,
    )
    expect(screen.getByText("Origem Externa")).toBeInTheDocument()
    expect(screen.getByText("Versão 0 · revisão 1")).toBeInTheDocument()
    expect(screen.getByText("etp-r1.pdf")).toBeInTheDocument()
    expect(screen.getByText(/PDF · 178 KB · anexado por Ana Souza em/)).toBeInTheDocument()
    expect(screen.getByText("Elaborado por Maria da Silva, datado de 20/10/2025")).toBeInTheDocument()
    expect(screen.queryByText(/não tem texto selecionável/)).toBeNull()
    expect(screen.queryByRole("button", { name: /revis(ão|ões) anterior/ })).toBeNull()
  })

  it("só com a data, a frase começa por ela; sem os dois, não há frase", () => {
    const { unmount } = renderizar(
      <VersaoZero processoId={PROCESSO} revisoes={[revisao(1, { vigente: true, datadoEm: "2025-10-20" })]} />,
    )
    expect(screen.getByText("Datado de 20/10/2025")).toBeInTheDocument()
    unmount()
    renderizar(<VersaoZero processoId={PROCESSO} revisoes={[revisao(1, { vigente: true })]} />)
    expect(screen.queryByText(/Elaborado por|Datado de/)).toBeNull()
  })

  it("avisa quando o arquivo não tem texto, como o PDF digitalizado", () => {
    renderizar(<VersaoZero processoId={PROCESSO} revisoes={[revisao(1, { vigente: true, temTexto: false })]} />)
    expect(screen.getByText(/não tem texto selecionável, como um PDF digitalizado/)).toBeInTheDocument()
  })

  it("as revisões anteriores ficam recolhidas e se abrem, cada uma baixável", async () => {
    renderizar(
      <VersaoZero
        processoId={PROCESSO}
        revisoes={[revisao(3, { vigente: true }), revisao(2), revisao(1)]}
      />,
    )
    expect(screen.getByText("Versão 0 · revisão 3")).toBeInTheDocument()
    const alternar = screen.getByRole("button", { name: "Ver 2 revisões anteriores" })
    expect(alternar).toHaveAttribute("aria-expanded", "false")
    expect(screen.queryByText(/Revisão 2 · etp-r2.pdf/)).toBeNull()

    await userEvent.click(alternar)
    expect(screen.getByRole("button", { name: "Ocultar revisões anteriores" })).toHaveAttribute("aria-expanded", "true")
    expect(screen.getByText(/Revisão 2 · etp-r2.pdf/)).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Baixar etp-r1.pdf, revisão 1" })).toBeInTheDocument()

    await userEvent.click(screen.getByRole("button", { name: "Ocultar revisões anteriores" }))
    expect(screen.queryByText(/Revisão 2 · etp-r2.pdf/)).toBeNull()
  })

  it("a revisão anexada depois, como anterior, diz isso no histórico (ADR-140 do back-end)", async () => {
    renderizar(
      <VersaoZero
        processoId={PROCESSO}
        revisoes={[revisao(3, { anexadaComoAnterior: true }), revisao(2, { vigente: true }), revisao(1)]}
      />,
    )
    // A anexada como anterior não vira a vigente, mesmo sendo a de número maior.
    expect(screen.getByText("Versão 0 · revisão 2")).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Ver 2 revisões anteriores" }))
    expect(screen.getByText(/Revisão 3 · etp-r3.pdf · .* · anexada depois, como anterior/)).toBeInTheDocument()
    expect(screen.getByText(/Revisão 1 · etp-r1.pdf/).textContent).not.toMatch(/como anterior/)
  })

  it("a revisão anterior mostra a data do documento quando foi informada", async () => {
    renderizar(
      <VersaoZero
        processoId={PROCESSO}
        revisoes={[
          revisao(3, { anexadaComoAnterior: true, datadoEm: "2025-01-05" }),
          revisao(2, { vigente: true }),
          revisao(1, { datadoEm: "2025-02-10" }),
        ]}
      />,
    )
    await userEvent.click(screen.getByRole("button", { name: "Ver 2 revisões anteriores" }))
    expect(screen.getByText(/Revisão 1 · etp-r1.pdf · .*/).textContent).toMatch(/ · datado de 10\/02\/2025$/)
    expect(screen.getByText(/Revisão 3 · etp-r3.pdf · .*/).textContent).toMatch(
      / · datado de 05\/01\/2025 · anexada depois, como anterior$/,
    )
  })

  it("sem a data do documento, a linha da revisão anterior não fala em data", async () => {
    renderizar(<VersaoZero processoId={PROCESSO} revisoes={[revisao(2, { vigente: true }), revisao(1)]} />)
    await userEvent.click(screen.getByRole("button", { name: "Ver 1 revisão anterior" }))
    expect(screen.getByText(/Revisão 1 · etp-r1.pdf/).textContent).not.toMatch(/datado de/)
  })

  it("com uma anterior só, o botão fala no singular", () => {
    renderizar(<VersaoZero processoId={PROCESSO} revisoes={[revisao(2, { vigente: true }), revisao(1)]} />)
    expect(screen.getByRole("button", { name: "Ver 1 revisão anterior" })).toBeInTheDocument()
  })

  it("com o processo aberto e texto no arquivo, leva à conferência da divisão; depois dela, diz quem conferiu", () => {
    const { unmount } = renderizar(
      <VersaoZero processoId={PROCESSO} podeDividir revisoes={[revisao(1, { vigente: true })]} />,
    )
    expect(screen.getByRole("link", { name: "Dividir em Seções" })).toHaveAttribute(
      "href",
      `/processos/conferir-divisao?id=${PROCESSO}&tipo=etp`,
    )
    expect(screen.queryByText(/Divisão em seções conferida/)).not.toBeInTheDocument()
    unmount()

    renderizar(
      <VersaoZero
        processoId={PROCESSO}
        podeDividir
        revisoes={[
          revisao(1, { vigente: true, divisaoConferidaPor: "Ana Souza", divisaoConferidaEm: "2026-12-14T15:00:00Z" }),
        ]}
      />,
    )
    expect(screen.getByText("Divisão em seções conferida por Ana Souza em 14/12/2026 às 12:00.")).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Conferir a Divisão de Novo" })).toBeInTheDocument()
  })

  it("sem texto no arquivo ou fora do caso, não há link para dividir; a conferência registrada segue visível", () => {
    const { unmount } = renderizar(
      <VersaoZero processoId={PROCESSO} podeDividir revisoes={[revisao(1, { vigente: true, temTexto: false })]} />,
    )
    expect(screen.queryByRole("link", { name: /Divis/ })).not.toBeInTheDocument()
    unmount()

    renderizar(
      <VersaoZero
        processoId={PROCESSO}
        revisoes={[
          revisao(1, { vigente: true, divisaoConferidaPor: "Ana Souza", divisaoConferidaEm: "2026-12-14T15:00:00Z" }),
        ]}
      />,
    )
    expect(screen.queryByRole("link", { name: /Divis/ })).not.toBeInTheDocument()
    expect(screen.getByText(/Divisão em seções conferida por Ana Souza/)).toBeInTheDocument()
  })

  it("sem a marca de vigente, a mais nova faz o papel; sem revisão, nada aparece", () => {
    const { container, unmount } = renderizar(<VersaoZero processoId={PROCESSO} revisoes={[revisao(2), revisao(1)]} />)
    expect(screen.getByText("Versão 0 · revisão 2")).toBeInTheDocument()
    unmount()
    expect(container).toBeEmptyDOMElement()
    const vazio = renderizar(<VersaoZero processoId={PROCESSO} revisoes={[]} />)
    expect(vazio.container).toBeEmptyDOMElement()
  })
})

describe("o número da peça na capa (ADR-109 do back-end)", () => {
  function respondeCom(corpos: unknown[], resposta?: Response) {
    servidor.use(
      http.put(
        `${urlDaApi}/procurement-processes/:id/documents/ETP/external-versions/2/piece-number`,
        async ({ request }) => {
          const corpo = (await request.json()) as { pieceNumber: string | null }
          corpos.push(corpo)
          return (
            resposta ??
            HttpResponse.json({
              documentType: "ETP",
              revision: 2,
              current: true,
              fileName: "etp.pdf",
              mediaType: "application/pdf",
              byteSize: 8,
              sha256: "a".repeat(64),
              textAvailable: true,
              attachedBy: "Ana Souza",
              attachedAt: "2026-12-13T01:30:00Z",
              pieceNumber: corpo.pieceNumber,
            })
          )
        },
      ),
    )
  }

  it("mostra a peça; com o processo encerrado, não deixa corrigir", () => {
    renderizar(<VersaoZero processoId={PROCESSO} revisoes={[revisao(2, { peca: "000016" })]} />)
    expect(screen.getByText("Peça nº")).toHaveTextContent("Peça nº 000016")
    expect(screen.queryByRole("button", { name: "Corrigir" })).not.toBeInTheDocument()
  })

  it("sem peça e sem poder corrigir, não diz nada", () => {
    renderizar(<VersaoZero processoId={PROCESSO} revisoes={[revisao(2)]} />)
    expect(screen.queryByText(/peça/i)).not.toBeInTheDocument()
  })

  it("informa a peça sem os espaços das pontas, e a recusa longa trava o salvar", async () => {
    const corpos: unknown[] = []
    respondeCom(corpos)
    renderizar(<VersaoZero processoId={PROCESSO} revisoes={[revisao(2)]} podeCorrigirPeca />)
    expect(screen.getByText("Sem número da peça.")).toBeInTheDocument()

    await userEvent.click(screen.getByRole("button", { name: "Informar Nº da Peça" }))
    fireEvent.change(screen.getByLabelText("Nº da Peça"), { target: { value: "9".repeat(41) } })
    expect(screen.getByText("O número da peça precisa ter no máximo 40 caracteres.")).toBeInTheDocument()
    const salvar = screen.getByRole("button", { name: "Salvar" })
    expect(salvar).toBeDisabled()
    expect(document.getElementById(salvar.getAttribute("aria-describedby") as string)).toHaveTextContent(
      "O número da peça precisa ter no máximo 40 caracteres.",
    )

    fireEvent.change(screen.getByLabelText("Nº da Peça"), { target: { value: " 17 " } })
    await userEvent.click(screen.getByRole("button", { name: "Salvar" }))

    await waitFor(() => expect(screen.queryByLabelText("Nº da Peça")).not.toBeInTheDocument())
    expect(corpos).toEqual([{ pieceNumber: "17" }])
  })

  it("corrigir começa do número atual; em branco apaga; cancelar não envia", async () => {
    const corpos: unknown[] = []
    respondeCom(corpos)
    renderizar(<VersaoZero processoId={PROCESSO} revisoes={[revisao(2, { peca: "16" })]} podeCorrigirPeca />)

    await userEvent.click(screen.getByRole("button", { name: "Corrigir" }))
    expect(screen.getByLabelText("Nº da Peça")).toHaveValue("16")
    await userEvent.click(screen.getByRole("button", { name: "Cancelar" }))
    expect(corpos).toEqual([])

    await userEvent.click(screen.getByRole("button", { name: "Corrigir" }))
    fireEvent.change(screen.getByLabelText("Nº da Peça"), { target: { value: "" } })
    await userEvent.click(screen.getByRole("button", { name: "Salvar" }))
    await waitFor(() => expect(corpos).toEqual([{ pieceNumber: null }]))
    await waitFor(() => expect(screen.queryByLabelText("Nº da Peça")).not.toBeInTheDocument())
    expect(window.sessionStorage.getItem(`geradocs:rascunho:peca:${PROCESSO}:ETP:2`)).toBeNull()
  })

  it("o número digitado e não salvo volta com o campo aberto; cancelar o tira da aba (decisão 150)", async () => {
    renderizar(<VersaoZero processoId={PROCESSO} revisoes={[revisao(2, { peca: "16" })]} podeCorrigirPeca />)
    await userEvent.click(screen.getByRole("button", { name: "Corrigir" }))
    await userEvent.type(screen.getByLabelText("Nº da Peça"), "7")
    cleanup()

    renderizar(<VersaoZero processoId={PROCESSO} revisoes={[revisao(2, { peca: "16" })]} podeCorrigirPeca />)
    await waitFor(() => expect(screen.getByLabelText("Nº da Peça")).toHaveValue("167"))
    expect(screen.getByText("Recuperamos o que você digitou aqui e não salvou.")).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Cancelar" }))
    expect(window.sessionStorage.getItem(`geradocs:rascunho:peca:${PROCESSO}:ETP:2`)).toBeNull()
  })

  it("a recusa do servidor aparece ali mesmo, e o campo continua aberto", async () => {
    respondeCom(
      [],
      HttpResponse.json(
        { detail: "O processo está encerrado. Reabra-o para corrigir o número da peça." },
        { status: 400 },
      ),
    )
    renderizar(<VersaoZero processoId={PROCESSO} revisoes={[revisao(2, { peca: "16" })]} podeCorrigirPeca />)
    await userEvent.click(screen.getByRole("button", { name: "Corrigir" }))
    await userEvent.click(screen.getByRole("button", { name: "Salvar" }))

    expect(
      await screen.findByText("O processo está encerrado. Reabra-o para corrigir o número da peça."),
    ).toBeInTheDocument()
    expect(screen.getByLabelText("Nº da Peça")).toBeInTheDocument()
  })
})

describe("baixar a revisão", () => {
  it("busca pela rota autenticada da revisão, salva com o nome do servidor e libera a memória", async () => {
    let pedido = ""
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/documents/:tipo/external-versions/:rev/file`, ({ request }) => {
        pedido = new URL(request.url).pathname
        return HttpResponse.text("%PDF-1.7", {
          headers: { "Content-Type": "application/pdf", "Content-Disposition": "attachment; filename=\"etp.pdf\"" },
        })
      }),
    )
    renderizar(<BaixarVersaoExterna processoId={PROCESSO} versao={revisao(2, { tipo: "TR" })} />)
    await userEvent.click(screen.getByRole("button", { name: "Baixar etp-r2.pdf, revisão 2" }))

    await waitFor(() => expect(revogou).toHaveBeenCalledWith("blob:externo"))
    expect(pedido).toBe(`/api/v1/procurement-processes/${PROCESSO}/documents/TR/external-versions/2/file`)
    expect(screen.getByRole("button", { name: /Baixar etp-r2.pdf/ })).toHaveTextContent("Baixar")
  })

  it("a recusa vai ao aviso e não deixa o botão preso", async () => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/documents/:tipo/external-versions/:rev/file`, () =>
        HttpResponse.json({ detail: "Documento feito fora não encontrado." }, { status: 404 }),
      ),
    )
    renderizar(<BaixarVersaoExterna processoId={PROCESSO} versao={revisao(9)} />)
    await userEvent.click(screen.getByRole("button", { name: /Baixar etp-r9.pdf/ }))

    await waitFor(() => expect(toast).toHaveBeenCalledWith("Documento feito fora não encontrado."))
    expect(screen.getByRole("button", { name: /Baixar etp-r9.pdf/ })).toBeEnabled()
  })
})

function escolher(arquivo: File) {
  const campo = document.querySelector<HTMLInputElement>('input[type="file"]')
  if (!campo) throw new Error("sem campo de arquivo")
  fireEvent.change(campo, { target: { files: [arquivo] } })
}

describe("anexar pelo cartão", () => {
  it("o botão só libera com arquivo válido; envia, avisa a revisão e fecha", async () => {
    const enviados: Array<{ arquivo: string; dados: unknown }> = []
    servidor.use(
      http.post(`${urlDaApi}/procurement-processes/:id/documents/ETP/external-versions`, async ({ request }) => {
        const corpo = await request.formData()
        const dados = corpo.get("dados") as Blob | null
        enviados.push({
          arquivo: (corpo.get("file") as File).name,
          dados: dados ? JSON.parse(await dados.text()) : null,
        })
        return HttpResponse.json(
          {
            documentType: "ETP",
            revision: 1,
            current: true,
            fileName: "etp.pdf",
            mediaType: "application/pdf",
            byteSize: 8,
            sha256: "a".repeat(64),
            textAvailable: true,
            attachedBy: "Ana Souza",
            attachedAt: "2026-12-13T01:30:00Z",
          },
          { status: 201 },
        )
      }),
    )
    const fechar = vi.fn()
    renderizar(<AnexarDocumentoExterno processoId={PROCESSO} entidadeId={ENTIDADE} tipo="ETP" jaTemRevisao={false} onFechar={fechar} />)
    const regiao = screen.getByRole("region", { name: "Anexar ETP feito fora" })
    expect(within(regiao).getByText(/fica guardado como chegou, como versão 0/)).toBeInTheDocument()
    const anexar = within(regiao).getByRole("button", { name: "Anexar" })
    expect(anexar).toBeDisabled()

    escolher(new File(["texto"], "etp.txt"))
    expect(screen.getByText("O documento precisa ser PDF ou DOCX.")).toBeInTheDocument()
    expect(anexar).toBeDisabled()
    await userEvent.click(screen.getByRole("button", { name: "Remover arquivo" }))

    escolher(new File(["%PDF-1.7"], "etp.pdf", { type: "application/pdf" }))
    fireEvent.change(screen.getByLabelText("Quem Elaborou"), { target: { value: " Maria " } })
    fireEvent.change(screen.getByLabelText("Data do Documento"), { target: { value: "2025-10-20" } })
    // O número da peça longo demais trava o envio, com a mesma regra do servidor.
    fireEvent.change(screen.getByLabelText("Nº da Peça"), { target: { value: "9".repeat(41) } })
    expect(screen.getByText("O número da peça precisa ter no máximo 40 caracteres.")).toBeInTheDocument()
    expect(anexar).toBeDisabled()
    fireEvent.change(screen.getByLabelText("Nº da Peça"), { target: { value: " 000016 " } })
    expect(anexar).toBeEnabled()
    await userEvent.click(anexar)

    await waitFor(() => expect(fechar).toHaveBeenCalled())
    expect(enviados).toEqual([
      {
        arquivo: "etp.pdf",
        dados: { externalAuthor: "Maria", externalDatedOn: "2025-10-20", pieceNumber: "000016" },
      },
    ])
    expect(toast).toHaveBeenCalledWith("ETP anexado como versão 0, revisão 1.")
  })

  it("a recusa do servidor aparece ali mesmo, e o painel continua aberto", async () => {
    servidor.use(
      http.post(`${urlDaApi}/procurement-processes/:id/documents/TR/external-versions`, () =>
        HttpResponse.json(
          { detail: "TR já tem versão feita na plataforma. O documento feito fora entra como versão 0, antes da primeira versão." },
          { status: 400 },
        ),
      ),
    )
    const fechar = vi.fn()
    renderizar(<AnexarDocumentoExterno processoId={PROCESSO} entidadeId={ENTIDADE} tipo="TR" jaTemRevisao onFechar={fechar} />)
    expect(screen.getByText(/vira a revisão seguinte da versão 0/)).toBeInTheDocument()
    escolher(new File(["%PDF-1.7"], "tr.pdf"))
    await userEvent.click(screen.getByRole("button", { name: "Anexar" }))

    expect(await screen.findByText(/TR já tem versão feita na plataforma/)).toBeInTheDocument()
    expect(fechar).not.toHaveBeenCalled()
    expect(toast).not.toHaveBeenCalled()
  })

  it("sem dados opcionais, só o arquivo vai; cancelar fecha sem enviar", async () => {
    let dados: unknown = "não chamado"
    servidor.use(
      http.post(`${urlDaApi}/procurement-processes/:id/documents/EDITAL/external-versions`, async ({ request }) => {
        dados = (await request.formData()).get("dados")
        return HttpResponse.json(
          {
            documentType: "EDITAL",
            revision: 2,
            current: true,
            fileName: "edital.pdf",
            mediaType: "application/pdf",
            byteSize: 8,
            sha256: "a".repeat(64),
            textAvailable: true,
            attachedBy: "Ana Souza",
            attachedAt: "2026-12-13T01:30:00Z",
          },
          { status: 201 },
        )
      }),
    )
    const fechar = vi.fn()
    const { unmount } = renderizar(
      <AnexarDocumentoExterno processoId={PROCESSO} entidadeId={ENTIDADE} tipo="Edital" jaTemRevisao onFechar={fechar} />,
    )
    escolher(new File(["%PDF-1.7"], "edital.pdf"))
    await userEvent.click(screen.getByRole("button", { name: "Anexar" }))
    await waitFor(() => expect(toast).toHaveBeenCalledWith("Edital anexado como versão 0, revisão 2."))
    expect(dados).toBeNull()
    unmount()

    const cancelar = vi.fn()
    renderizar(<AnexarDocumentoExterno processoId={PROCESSO} entidadeId={ENTIDADE} tipo="Edital" jaTemRevisao onFechar={cancelar} />)
    await userEvent.click(screen.getByRole("button", { name: "Cancelar" }))
    expect(cancelar).toHaveBeenCalled()
  })

  it("autor, data e peça digitados voltam depois de atualizar, e o arquivo é pedido de novo (decisão 150)", async () => {
    renderizar(<AnexarDocumentoExterno processoId={PROCESSO} entidadeId={ENTIDADE} tipo="ETP" jaTemRevisao={false} onFechar={vi.fn()} />)
    escolher(new File(["%PDF-1.7"], "etp.pdf", { type: "application/pdf" }))
    fireEvent.change(screen.getByLabelText("Quem Elaborou"), { target: { value: "Maria" } })
    fireEvent.change(screen.getByLabelText("Nº da Peça"), { target: { value: "000016" } })
    cleanup()

    const fechar = vi.fn()
    renderizar(<AnexarDocumentoExterno processoId={PROCESSO} entidadeId={ENTIDADE} tipo="ETP" jaTemRevisao={false} onFechar={fechar} />)
    expect(await screen.findByText("O arquivo não fica guardado: escolha-o de novo.")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Anexar" })).toBeDisabled()
    escolher(new File(["%PDF-1.7"], "etp.pdf", { type: "application/pdf" }))
    expect(screen.getByLabelText("Quem Elaborou")).toHaveValue("Maria")
    expect(screen.getByLabelText("Nº da Peça")).toHaveValue("000016")
    expect(screen.getByRole("button", { name: "Anexar" })).toBeEnabled()
    await userEvent.click(screen.getByRole("button", { name: "Cancelar" }))
    expect(fechar).toHaveBeenCalled()
    expect(window.sessionStorage.getItem(`geradocs:rascunho:externo:${PROCESSO}:ETP`)).toBeNull()
  })
})

describe("a versão anterior pelo cartão (ADR-140 do back-end)", () => {
  function respondeAnterior(tipo: string, enviados: unknown[]) {
    servidor.use(
      http.post(`${urlDaApi}/procurement-processes/:id/documents/${tipo}/external-versions`, async ({ request }) => {
        const dados = (await request.formData()).get("dados") as Blob | null
        enviados.push(dados ? JSON.parse(await dados.text()) : null)
        return HttpResponse.json(
          {
            documentType: tipo,
            revision: 3,
            current: false,
            attachedAsPrevious: true,
            fileName: "antiga.pdf",
            mediaType: "application/pdf",
            byteSize: 8,
            sha256: "a".repeat(64),
            textAvailable: true,
            attachedBy: "Ana Souza",
            attachedAt: "2026-12-13T01:30:00Z",
          },
          { status: 201 },
        )
      }),
    )
  }

  it("diz que a vigente não muda, envia a marca de anterior e avisa o histórico", async () => {
    const enviados: unknown[] = []
    respondeAnterior("TR", enviados)
    const fechar = vi.fn()
    renderizar(
      <AnexarDocumentoExterno processoId={PROCESSO} entidadeId={ENTIDADE} tipo="TR" jaTemRevisao anterior onFechar={fechar} />,
    )
    const regiao = screen.getByRole("region", { name: "Anexar versão anterior do TR" })
    expect(
      within(regiao).getByText(/entra no histórico, antes da vigente. A vigente, a versão do processo e a divisão conferida não mudam/),
    ).toBeInTheDocument()
    expect(within(regiao).queryByText(/vira a revisão seguinte/)).toBeNull()
    escolher(new File(["%PDF-1.7"], "antiga.pdf", { type: "application/pdf" }))
    fireEvent.change(screen.getByLabelText("Data do Documento"), { target: { value: "2025-03-02" } })
    await userEvent.click(within(regiao).getByRole("button", { name: "Anexar" }))

    await waitFor(() => expect(fechar).toHaveBeenCalled())
    expect(enviados).toEqual([
      { externalAuthor: null, externalDatedOn: "2025-03-02", pieceNumber: null, previous: true },
    ])
    expect(toast).toHaveBeenCalledWith("Versão anterior do TR anexada ao histórico, revisão 3.")
  })

  it("sem dados, a marca de anterior vai assim mesmo; a Cotação leva o artigo dela", async () => {
    const enviados: unknown[] = []
    respondeAnterior("COTACAO", enviados)
    renderizar(
      <AnexarDocumentoExterno processoId={PROCESSO} entidadeId={ENTIDADE} tipo="Cotação" jaTemRevisao anterior onFechar={vi.fn()} />,
    )
    expect(screen.getByRole("region", { name: "Anexar versão anterior da Cotação" })).toBeInTheDocument()
    escolher(new File(["%PDF-1.7"], "antiga.pdf", { type: "application/pdf" }))
    await userEvent.click(screen.getByRole("button", { name: "Anexar" }))
    await waitFor(() => expect(toast).toHaveBeenCalledWith("Versão anterior da Cotação anexada ao histórico, revisão 3."))
    expect(enviados).toEqual([{ externalAuthor: null, externalDatedOn: null, pieceNumber: null, previous: true }])
  })

  it("o rascunho da anterior tem chave própria e não se mistura com o da revisão nova", async () => {
    expect(chaveDoDocumentoExterno(PROCESSO, "TR")).toBe(`externo:${PROCESSO}:TR`)
    expect(chaveDoDocumentoExterno(PROCESSO, "TR", true)).toBe(`externo:${PROCESSO}:TR:anterior`)
    renderizar(
      <AnexarDocumentoExterno processoId={PROCESSO} entidadeId={ENTIDADE} tipo="TR" jaTemRevisao anterior onFechar={vi.fn()} />,
    )
    escolher(new File(["%PDF-1.7"], "antiga.pdf", { type: "application/pdf" }))
    fireEvent.change(screen.getByLabelText("Quem Elaborou"), { target: { value: "Maria" } })
    await waitFor(() =>
      expect(window.sessionStorage.getItem(`geradocs:rascunho:externo:${PROCESSO}:TR:anterior`)).toContain("Maria"),
    )
    expect(window.sessionStorage.getItem(`geradocs:rascunho:externo:${PROCESSO}:TR`)).toBeNull()
    cleanup()
    // A revisão nova abre limpa; a anterior volta com o que foi digitado.
    renderizar(<AnexarDocumentoExterno processoId={PROCESSO} entidadeId={ENTIDADE} tipo="TR" jaTemRevisao onFechar={vi.fn()} />)
    expect(screen.queryByText("O arquivo não fica guardado: escolha-o de novo.")).toBeNull()
    escolher(new File(["%PDF-1.7"], "nova.pdf", { type: "application/pdf" }))
    expect(screen.getByLabelText("Quem Elaborou")).toHaveValue("")
    cleanup()
    renderizar(
      <AnexarDocumentoExterno processoId={PROCESSO} entidadeId={ENTIDADE} tipo="TR" jaTemRevisao anterior onFechar={vi.fn()} />,
    )
    expect(await screen.findByText("O arquivo não fica guardado: escolha-o de novo.")).toBeInTheDocument()
    escolher(new File(["%PDF-1.7"], "antiga.pdf", { type: "application/pdf" }))
    expect(screen.getByLabelText("Quem Elaborou")).toHaveValue("Maria")
    window.sessionStorage.clear()
  })
})

/** O espaço do órgão no painel (ADR-106 do back-end): avisa e barra antes do envio. */
const MB = 1024 * 1024

function comEspaco(limitBytes: number, usedBytes: number) {
  servidor.use(
    http.get(`${urlDaApi}/organizations/${ENTIDADE}/external-storage`, () =>
      HttpResponse.json({
        limitBytes,
        usedBytes,
        remainingBytes: Math.max(0, limitBytes - usedBytes),
        defined: true,
      }),
    ),
  )
}

/** Um PDF que diz ter o tamanho pedido, sem ocupar a memória do teste. */
function pdfDe(bytes: number, nome = "etp.pdf") {
  const arquivo = new File(["%PDF-1.7"], nome, { type: "application/pdf" })
  Object.defineProperty(arquivo, "size", { value: bytes })
  return arquivo
}

function painel() {
  return renderizar(
    <AnexarDocumentoExterno processoId={PROCESSO} entidadeId={ENTIDADE} tipo="ETP" jaTemRevisao={false} onFechar={vi.fn()} />,
  )
}

describe("o espaço do órgão no painel de anexar", () => {
  it("mostra quanto resta, e o arquivo que cabe exatamente libera o botão", async () => {
    comEspaco(2 * MB, 0.5 * MB)
    painel()

    expect(await screen.findByText("Espaço do órgão para documentos de fora: 1,5 MB livres de 2 MB.")).toBeInTheDocument()
    escolher(pdfDe(1.5 * MB))
    expect(screen.getByRole("button", { name: "Anexar" })).toBeEnabled()
    expect(screen.queryByText(/não cabe/)).not.toBeInTheDocument()
  })

  it("o arquivo que não cabe é barrado antes do envio, com a recusa do servidor", async () => {
    comEspaco(2 * MB, 0.5 * MB)
    const post = vi.fn()
    servidor.use(http.post(`${urlDaApi}/procurement-processes/:id/documents/ETP/external-versions`, () => post()))
    painel()
    await screen.findByText(/livres de 2 MB/)

    escolher(pdfDe(1.5 * MB + 1))
    expect(
      screen.getByText(
        "O arquivo não cabe no espaço dos documentos feitos fora do órgão: restam 1,5 MB de 2 MB. Fale com o administrador da plataforma para ampliar o limite.",
      ),
    ).toBeInTheDocument()
    const anexar = screen.getByRole("button", { name: "Anexar" })
    expect(anexar).toBeDisabled()
    await userEvent.click(anexar)
    expect(post).not.toHaveBeenCalled()
  })

  it("o arquivo já recusado por outra regra não ganha também o aviso do espaço", async () => {
    comEspaco(MB, MB)
    painel()
    await screen.findByText(/esgotado/)

    escolher(pdfDe(21 * MB))
    expect(screen.getByText("O documento precisa ter no máximo 20 MB.")).toBeInTheDocument()
    expect(screen.queryByText(/chegaram ao limite/)).not.toBeInTheDocument()
  })

  it("espaço esgotado e envio desligado dizem o que fazer", async () => {
    comEspaco(100 * MB, 120 * MB)
    const { unmount } = painel()
    expect(
      await screen.findByText("Espaço do órgão para documentos de fora esgotado: o limite é de 100 MB."),
    ).toBeInTheDocument()
    escolher(pdfDe(1))
    expect(screen.getByText(/chegaram ao limite de 100 MB/)).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Anexar" })).toBeDisabled()
    unmount()

    comEspaco(0, 0)
    painel()
    expect(await screen.findByText("Envio de documentos de fora desligado para o órgão.")).toBeInTheDocument()
    escolher(pdfDe(1))
    expect(screen.getByText(/está desligado para o órgão. Fale com o administrador/)).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Anexar" })).toBeDisabled()
  })

  it("sem a leitura do espaço, não mostra nem barra nada: o servidor decide", async () => {
    let lido = false
    servidor.use(
      http.get(`${urlDaApi}/organizations/${ENTIDADE}/external-storage`, () => {
        lido = true
        return HttpResponse.json({ detail: "Falhou." }, { status: 500 })
      }),
    )
    painel()
    await waitFor(() => expect(lido).toBe(true))

    escolher(pdfDe(20 * MB))
    expect(screen.getByRole("button", { name: "Anexar" })).toBeEnabled()
    expect(screen.queryByText(/Espaço do órgão/)).not.toBeInTheDocument()
  })

  it("a recusa por espaço do servidor aparece uma vez só, e trocar o arquivo a apaga", async () => {
    // O espaço lido ainda cabia; outra pessoa enviou antes e o servidor recusou.
    const recusa =
      "O arquivo não cabe no espaço dos documentos feitos fora do órgão: restam 1 MB de 2 MB. Fale com o administrador da plataforma para ampliar o limite."
    let leituras = 0
    servidor.use(
      http.get(`${urlDaApi}/organizations/${ENTIDADE}/external-storage`, () => {
        leituras += 1
        const usado = leituras === 1 ? 0 : MB
        return HttpResponse.json({ limitBytes: 2 * MB, usedBytes: usado, remainingBytes: 2 * MB - usado, defined: true })
      }),
      http.post(`${urlDaApi}/procurement-processes/:id/documents/ETP/external-versions`, () =>
        HttpResponse.json({ detail: recusa }, { status: 400 }),
      ),
    )
    painel()
    await screen.findByText(/2 MB livres de 2 MB/)
    escolher(pdfDe(1.5 * MB))
    await userEvent.click(screen.getByRole("button", { name: "Anexar" }))

    // Relido o espaço, a tela também saberia recusar: a mensagem não se repete.
    expect(await screen.findByText(/1 MB livres de 2 MB/)).toBeInTheDocument()
    expect(screen.getAllByText(recusa)).toHaveLength(1)
    expect(screen.getByRole("button", { name: "Anexar" })).toBeDisabled()

    await userEvent.click(screen.getByRole("button", { name: "Remover arquivo" }))
    escolher(pdfDe(MB))
    expect(screen.queryByText(recusa)).not.toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Anexar" })).toBeEnabled()
  })
})
