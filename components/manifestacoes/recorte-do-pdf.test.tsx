import { PDFDocument } from "pdf-lib"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { RecorteDoPdf } from "@/components/manifestacoes/recorte-do-pdf"
import { abrirPdf, PdfQueNaoAbre, type PdfAberto } from "@/lib/navegador/recortar-pdf"
import { renderizar, screen, userEvent, waitFor } from "@/lib/teste/renderizar"

/**
 * O recorte do PDF no navegador (ADR-128 do back-end): a íntegra fica no
 * computador e só as páginas escolhidas sobem. O pdf-lib é o de verdade; só os
 * casos que um PDF de teste não produz (recorte acima de 20 MB, falha no meio
 * do recorte, espera visível) trocam o PDF aberto por um feito à mão.
 */
vi.mock("@/lib/navegador/recortar-pdf", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/navegador/recortar-pdf")>()
  return { ...real, abrirPdf: vi.fn(real.abrirPdf) }
})

const MB = 1024 * 1024
const onRecorte = vi.fn<(recorte: File | null) => void>()

beforeEach(() => {
  onRecorte.mockClear()
  vi.mocked(abrirPdf).mockClear()
})

/** Um PDF de `paginas` páginas, com a largura 100 + i na página i; `tamanho` finge um arquivo maior. */
async function pdf(paginas: number, tamanho?: number, nome = "integra.pdf"): Promise<File> {
  const documento = await PDFDocument.create()
  for (let i = 1; i <= paginas; i++) documento.addPage([100 + i, 300])
  const arquivo = new File([new Uint8Array(await documento.save())], nome, { type: "application/pdf" })
  if (tamanho !== undefined) Object.defineProperty(arquivo, "size", { value: tamanho })
  return arquivo
}

async function larguras(arquivo: File): Promise<number[]> {
  const documento = await PDFDocument.load(new Uint8Array(await arquivo.arrayBuffer()))
  return documento.getPages().map((pagina) => pagina.getWidth())
}

const ultimoRecorte = () => onRecorte.mock.calls.at(-1)?.[0]
const recortar = () => screen.getByRole("button", { name: /^Recort(ar|ando)/ })
const motivo = (botao: HTMLElement) => document.getElementById(botao.getAttribute("aria-describedby") ?? "")

async function intervalo(de: string, ate: string) {
  await userEvent.clear(screen.getByLabelText("Da Página"))
  if (de) await userEvent.type(screen.getByLabelText("Da Página"), de)
  await userEvent.clear(screen.getByLabelText("Até a Página"))
  if (ate) await userEvent.type(screen.getByLabelText("Até a Página"), ate)
}

describe("RecorteDoPdf", () => {
  it("até 20 MB, o recorte é opcional e leva só as páginas escolhidas", async () => {
    renderizar(<RecorteDoPdf arquivo={await pdf(12)} onRecorte={onRecorte} />)
    expect(screen.getByText(/Se o arquivo for a íntegra, recorte as páginas da manifestação/)).toBeInTheDocument()
    expect(screen.queryByText(/acima de 20 MB/)).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole("button", { name: "Recortar Páginas" }))
    expect(await screen.findByText("O PDF tem 12 páginas. Escolha as páginas da manifestação.")).toBeInTheDocument()
    expect(screen.queryByText(/Se o arquivo for a íntegra/)).not.toBeInTheDocument()
    expect(recortar()).toBeDisabled()
    expect(motivo(recortar())).toHaveTextContent("Informe a primeira e a última página da manifestação.")

    await intervalo("3", "x5")
    expect(screen.getByLabelText("Até a Página")).toHaveValue("5")
    expect(recortar()).toBeEnabled()
    expect(recortar()).not.toHaveAttribute("aria-describedby")
    await userEvent.click(recortar())

    expect(await screen.findByText(/Vai só o recorte: integra \(páginas 3 a 5\)\.pdf, /)).toBeInTheDocument()
    const recorte = ultimoRecorte()
    expect(recorte).toBeInstanceOf(File)
    expect(recorte?.name).toBe("integra (páginas 3 a 5).pdf")
    expect(recorte?.type).toBe("application/pdf")
    expect(await larguras(recorte as File)).toEqual([103, 104, 105])

    // Mudar o intervalo desfaz o recorte: nada sobe até recortar de novo.
    await userEvent.type(screen.getByLabelText("Da Página"), "0")
    expect(ultimoRecorte()).toBeNull()
    expect(screen.queryByText(/Vai só o recorte/)).not.toBeInTheDocument()
    expect(motivo(recortar())).toHaveTextContent("Informe um intervalo de páginas entre 1 e 12, da menor para a maior.")

    await intervalo("12", "12")
    await userEvent.click(recortar())
    expect(await screen.findByText(/Vai só o recorte: integra \(página 12\)\.pdf/)).toBeInTheDocument()
    expect(await larguras(ultimoRecorte() as File)).toEqual([112])

    // Enviar o arquivo inteiro fecha o recorte e o desfaz.
    await userEvent.click(screen.getByRole("button", { name: "Enviar o Arquivo Inteiro" }))
    expect(ultimoRecorte()).toBeNull()
    expect(screen.queryByText(/Vai só o recorte/)).not.toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Recortar Páginas" })).toBeInTheDocument()
    expect(screen.getByText(/Se o arquivo for a íntegra/)).toBeInTheDocument()
  })

  it("o intervalo fora do PDF não recorta", async () => {
    renderizar(<RecorteDoPdf arquivo={await pdf(1)} onRecorte={onRecorte} />)
    await userEvent.click(screen.getByRole("button", { name: "Recortar Páginas" }))
    expect(await screen.findByText("O PDF tem 1 página. Escolha as páginas da manifestação.")).toBeInTheDocument()
    for (const [de, ate] of [
      ["0", "1"],
      ["1", "2"],
      ["1", ""],
    ] as const) {
      await intervalo(de, ate)
      expect(recortar()).toBeDisabled()
    }
    await intervalo("1", "1")
    await userEvent.click(recortar())
    expect(await screen.findByText(/integra \(página 1\)\.pdf/)).toBeInTheDocument()
  })

  it("acima de 20 MB, o recorte é obrigatório e não há como enviar o arquivo inteiro", async () => {
    renderizar(<RecorteDoPdf arquivo={await pdf(4, 290 * MB)} onRecorte={onRecorte} />)
    expect(
      screen.getByText(
        "O arquivo tem 290,0 MB, acima de 20 MB. Recorte as páginas da manifestação: só elas sobem, e o arquivo inteiro fica no seu computador.",
      ),
    ).toBeInTheDocument()
    expect(screen.queryByText(/Se o arquivo for a íntegra/)).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole("button", { name: "Recortar Páginas" }))
    expect(await screen.findByText("O PDF tem 4 páginas. Escolha as páginas da manifestação.")).toBeInTheDocument()
    expect(screen.getByText(/acima de 20 MB\. Recorte as páginas/)).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Enviar o Arquivo Inteiro" })).not.toBeInTheDocument()

    await intervalo("2", "3")
    await userEvent.click(recortar())
    expect(await screen.findByText(/integra \(páginas 2 a 3\)\.pdf/)).toBeInTheDocument()
    expect(await larguras(ultimoRecorte() as File)).toEqual([102, 103])
  })

  it("acima de 500 MB, nem abre: a peça vem do GPI", async () => {
    renderizar(<RecorteDoPdf arquivo={await pdf(1, 500 * MB + 1)} onRecorte={onRecorte} />)
    expect(
      screen.getByText("O arquivo passa de 500 MB e não abre no navegador. Baixe a peça no GPI e anexe-a."),
    ).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Recortar Páginas" })).not.toBeInTheDocument()
    // Sem o aviso para recortar: o que resta é baixar a peça.
    expect(screen.queryByText(/acima de 20 MB/)).not.toBeInTheDocument()
    expect(screen.queryByText(/Se o arquivo for a íntegra/)).not.toBeInTheDocument()
    expect(abrirPdf).not.toHaveBeenCalled()
  })

  it("o PDF que não abre manda baixar a peça no GPI", async () => {
    const lixo = new File(["não é PDF"], "integra.pdf", { type: "application/pdf" })
    const { unmount } = renderizar(<RecorteDoPdf arquivo={lixo} onRecorte={onRecorte} />)
    await userEvent.click(screen.getByRole("button", { name: "Recortar Páginas" }))
    expect(
      await screen.findByText("Não foi possível abrir o PDF aqui. Baixe a peça no GPI e anexe-a."),
    ).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Recortar Páginas" })).not.toBeInTheDocument()
    unmount()

    vi.mocked(abrirPdf).mockRejectedValueOnce(new PdfQueNaoAbre("protegido"))
    const segundo = renderizar(<RecorteDoPdf arquivo={await pdf(2)} onRecorte={onRecorte} />)
    await userEvent.click(screen.getByRole("button", { name: "Recortar Páginas" }))
    expect(
      await screen.findByText("O PDF é protegido e não pode ser recortado aqui. Baixe a peça no GPI e anexe-a."),
    ).toBeInTheDocument()
    segundo.unmount()

    // Um erro que não é do PDF (o navegador sem memória, por exemplo) tem a mesma saída.
    vi.mocked(abrirPdf).mockRejectedValueOnce(new RangeError("Array buffer allocation failed"))
    renderizar(<RecorteDoPdf arquivo={await pdf(2)} onRecorte={onRecorte} />)
    await userEvent.click(screen.getByRole("button", { name: "Recortar Páginas" }))
    expect(
      await screen.findByText("Não foi possível abrir o PDF aqui. Baixe a peça no GPI e anexe-a."),
    ).toBeInTheDocument()
    expect(onRecorte).not.toHaveBeenCalled()
  })

  it("mostra a espera ao abrir e ao recortar, e recusa o recorte grande ou que falha", async () => {
    let abriu: (pdf: PdfAberto) => void = () => undefined
    vi.mocked(abrirPdf).mockImplementationOnce(() => new Promise((resolver) => (abriu = resolver)))
    let recortou: (bytes: Uint8Array<ArrayBuffer>) => void = () => undefined
    const recortarPaginas = vi
      .fn<PdfAberto["recortar"]>()
      .mockResolvedValueOnce(new Uint8Array(20 * MB + 1))
      .mockRejectedValueOnce(new Error("falhou"))
      .mockImplementationOnce(() => new Promise((resolver) => (recortou = resolver)))

    renderizar(<RecorteDoPdf arquivo={await pdf(3)} onRecorte={onRecorte} />)
    await userEvent.click(screen.getByRole("button", { name: "Recortar Páginas" }))
    expect(screen.getByRole("status")).toHaveTextContent("Abrindo o PDF... aguarde.")
    abriu({ paginas: 3, recortar: recortarPaginas })
    expect(await screen.findByText("O PDF tem 3 páginas. Escolha as páginas da manifestação.")).toBeInTheDocument()

    await intervalo("1", "3")
    await userEvent.click(recortar())
    expect(
      await screen.findByText("O recorte tem 20,0 MB, acima de 20 MB. Escolha menos páginas."),
    ).toBeInTheDocument()
    expect(onRecorte).not.toHaveBeenCalled()
    expect(recortarPaginas).toHaveBeenLastCalledWith(1, 3)

    // Mudar o intervalo tira o aviso.
    await intervalo("1", "2")
    expect(screen.queryByText(/O recorte tem/)).not.toBeInTheDocument()
    await userEvent.click(recortar())
    expect(
      await screen.findByText("Não foi possível recortar o PDF aqui. Baixe a peça no GPI e anexe-a."),
    ).toBeInTheDocument()
    expect(onRecorte).not.toHaveBeenCalledWith(expect.any(File))

    await intervalo("2", "2")
    await userEvent.click(recortar())
    expect(recortar()).toHaveTextContent("Recortando...")
    expect(recortar()).toBeDisabled()
    expect(screen.getByRole("button", { name: "Enviar o Arquivo Inteiro" })).toBeDisabled()
    recortou(new Uint8Array(await (await pdf(1)).arrayBuffer()))
    expect(await screen.findByText(/Vai só o recorte: integra \(página 2\)\.pdf/)).toBeInTheDocument()
    expect(recortar()).toHaveTextContent("Recortar")
    expect(recortar()).toBeEnabled()
    await waitFor(() => expect(ultimoRecorte()?.name).toBe("integra (página 2).pdf"))
  })
})
