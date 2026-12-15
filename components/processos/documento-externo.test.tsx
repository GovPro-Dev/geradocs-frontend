import { HttpResponse, http } from "msw"
import { beforeEach, describe, expect, it, vi } from "vitest"

import {
  AnexarDocumentoExterno,
  BaixarVersaoExterna,
  VersaoZero,
} from "@/components/processos/documento-externo"
import { urlDaApi } from "@/lib/teste/handlers"
import { fireEvent, renderizar, screen, userEvent, waitFor, within } from "@/lib/teste/renderizar"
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

  it("com uma anterior só, o botão fala no singular", () => {
    renderizar(<VersaoZero processoId={PROCESSO} revisoes={[revisao(2, { vigente: true }), revisao(1)]} />)
    expect(screen.getByRole("button", { name: "Ver 1 revisão anterior" })).toBeInTheDocument()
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
    renderizar(<AnexarDocumentoExterno processoId={PROCESSO} tipo="ETP" jaTemRevisao={false} onFechar={fechar} />)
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
    expect(anexar).toBeEnabled()
    await userEvent.click(anexar)

    await waitFor(() => expect(fechar).toHaveBeenCalled())
    expect(enviados).toEqual([{ arquivo: "etp.pdf", dados: { externalAuthor: "Maria", externalDatedOn: "2025-10-20" } }])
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
    renderizar(<AnexarDocumentoExterno processoId={PROCESSO} tipo="TR" jaTemRevisao onFechar={fechar} />)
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
      <AnexarDocumentoExterno processoId={PROCESSO} tipo="Edital" jaTemRevisao onFechar={fechar} />,
    )
    escolher(new File(["%PDF-1.7"], "edital.pdf"))
    await userEvent.click(screen.getByRole("button", { name: "Anexar" }))
    await waitFor(() => expect(toast).toHaveBeenCalledWith("Edital anexado como versão 0, revisão 2."))
    expect(dados).toBeNull()
    unmount()

    const cancelar = vi.fn()
    renderizar(<AnexarDocumentoExterno processoId={PROCESSO} tipo="Edital" jaTemRevisao onFechar={cancelar} />)
    await userEvent.click(screen.getByRole("button", { name: "Cancelar" }))
    expect(cancelar).toHaveBeenCalled()
  })
})
