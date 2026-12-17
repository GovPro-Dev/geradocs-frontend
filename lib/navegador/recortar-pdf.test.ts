import { PDFDocument, StandardFonts } from "pdf-lib"
import { describe, expect, it } from "vitest"

import { abrirPdf, PdfQueNaoAbre, temCifra } from "@/lib/navegador/recortar-pdf"
import { PDF_PROTEGIDO } from "@/lib/teste/pdf-protegido"

/** O recorte no navegador (ADR-128 do back-end), com o pdf-lib de verdade. */

/** Um PDF de `paginas` páginas; a página i tem largura 100 + i, para ser reconhecida no recorte. */
async function pdfCom(paginas: number, anexo = 0): Promise<Uint8Array<ArrayBuffer>> {
  const documento = await PDFDocument.create()
  const fonte = await documento.embedFont(StandardFonts.Helvetica)
  for (let i = 1; i <= paginas; i++) {
    documento.addPage([100 + i, 300]).drawText(`Página ${i}`, { x: 10, y: 150, size: 10, font: fonte })
  }
  // O anexo fica no catálogo, fora das páginas: o recorte não o leva. Bytes que
  // não se comprimem, para o anexo pesar no arquivo como uma imagem pesaria.
  if (anexo > 0) await documento.attach(semPadrao(anexo), "anexo.bin", { mimeType: "application/octet-stream" })
  return new Uint8Array(await documento.save())
}

function semPadrao(tamanho: number): Uint8Array {
  const bytes = new Uint8Array(tamanho)
  let semente = 12345
  for (let i = 0; i < tamanho; i++) {
    semente = (Math.imul(semente, 1103515245) + 12345) >>> 0
    bytes[i] = semente >>> 24
  }
  return bytes
}

const comoArquivo = (conteudo: Uint8Array<ArrayBuffer>) => new Blob([conteudo], { type: "application/pdf" })

async function larguras(conteudo: Uint8Array<ArrayBuffer>): Promise<number[]> {
  const documento = await PDFDocument.load(conteudo)
  return documento.getPages().map((pagina) => pagina.getWidth())
}


const protegido = () => Uint8Array.from(atob(PDF_PROTEGIDO), (c) => c.charCodeAt(0))

describe("abrirPdf", () => {
  it("conta as páginas e recorta o intervalo, só com as páginas dele", async () => {
    const pdf = await abrirPdf(comoArquivo(await pdfCom(12)))
    expect(pdf.paginas).toBe(12)
    const recorte = await pdf.recortar(4, 7)
    expect(new TextDecoder().decode(recorte.subarray(0, 5))).toBe("%PDF-")
    expect(await larguras(recorte)).toEqual([104, 105, 106, 107])
    expect(await larguras(await pdf.recortar(12, 12))).toEqual([112])
    expect(await larguras(await pdf.recortar(1, 12))).toHaveLength(12)
  })

  it("o recorte não leva o que está fora das páginas", async () => {
    const inteiro = await pdfCom(6, 3 * 1024 * 1024)
    expect(inteiro.length).toBeGreaterThan(3 * 1024 * 1024)
    const recorte = await (await abrirPdf(comoArquivo(inteiro))).recortar(2, 3)
    expect(recorte.length).toBeLessThan(20 * 1024)
  })

  it("recusa o PDF protegido sem tentar abri-lo", async () => {
    expect(temCifra(protegido())).toBe(true)
    const recusa = abrirPdf(comoArquivo(protegido()))
    await expect(recusa).rejects.toBeInstanceOf(PdfQueNaoAbre)
    await expect(recusa).rejects.toMatchObject({
      motivo: "protegido",
      message: "O PDF é protegido e não pode ser recortado aqui. Baixe a peça no GPI e anexe-a.",
    })
  })

  it("recusa o que não abre como PDF e o PDF sem páginas", async () => {
    const ilegivel = {
      motivo: "ilegivel",
      message: "Não foi possível abrir o PDF aqui. Baixe a peça no GPI e anexe-a.",
    }
    await expect(abrirPdf(new Blob(["não é PDF"]))).rejects.toMatchObject(ilegivel)
    await expect(abrirPdf(new Blob(["%PDF-1.4\n%%EOF\n"]))).rejects.toMatchObject(ilegivel)
    const vazio = new Uint8Array(await (await PDFDocument.create()).save({ addDefaultPage: false }))
    await expect(abrirPdf(comoArquivo(vazio))).rejects.toMatchObject(ilegivel)
  })
})

describe("temCifra", () => {
  const com = (tamanho: number, onde: number) => {
    const conteudo = new Uint8Array(tamanho).fill(32)
    conteudo.set(new TextEncoder().encode("/Encrypt 9 0 R"), onde)
    return conteudo
  }

  it("acha a cifra no fim, no começo (PDF linearizado) e não no meio de um arquivo grande", () => {
    const tresMb = 3 * 1024 * 1024
    expect(temCifra(com(tresMb, tresMb - 100))).toBe(true)
    expect(temCifra(com(tresMb, 50))).toBe(true)
    expect(temCifra(com(tresMb, 1536 * 1024))).toBe(false)
    expect(temCifra(com(2000, 900))).toBe(true)
    expect(temCifra(new Uint8Array(2000))).toBe(false)
  })
})
