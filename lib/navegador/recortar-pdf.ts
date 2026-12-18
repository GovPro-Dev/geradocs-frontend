/**
 * Abre o PDF no navegador e recorta as páginas escolhidas (ADR-128 do
 * back-end). O pdf-lib copia cada página com os próprios recursos, como o
 * Splitter do PDFBox no servidor: o recorte leva só as imagens e fontes delas,
 * e o arquivo original não sai do computador.
 *
 * O pdf-lib vem por importação dinâmica: só quem abre o recorte o baixa.
 */

/** Por que o PDF não abre para recortar. */
export type MotivoDoPdfQueNaoAbre = "protegido" | "ilegivel"

export class PdfQueNaoAbre extends Error {
  constructor(readonly motivo: MotivoDoPdfQueNaoAbre) {
    super(
      motivo === "protegido"
        ? "O PDF é protegido e não pode ser recortado aqui. Baixe a peça no GPI e anexe-a."
        : "Não foi possível abrir o PDF aqui. Baixe a peça no GPI e anexe-a.",
    )
  }
}

/** O PDF aberto: quantas páginas tem e o recorte de um intervalo delas. */
export interface PdfAberto {
  paginas: number
  /** As páginas de `de` a `ate`, contadas de 1, num PDF novo. */
  recortar: (de: number, ate: number) => Promise<Uint8Array<ArrayBuffer>>
}

/** Quanto do começo e do fim do arquivo se olha atrás da cifra. */
const PONTAS = 1024 * 1024
const CIFRA = "/Encrypt"

/**
 * A cifra mora no dicionário do trailer ou do xref, no fim do arquivo, e também
 * no começo do PDF linearizado. O pdf-lib não decifra: o objeto cifrado nem
 * chega a ser lido, e o erro dele não diz por quê.
 */
export function temCifra(conteudo: Uint8Array): boolean {
  const ponta = (de: number, ate: number) => new TextDecoder("latin1").decode(conteudo.subarray(de, ate))
  return (
    ponta(0, Math.min(PONTAS, conteudo.length)).includes(CIFRA) ||
    ponta(Math.max(0, conteudo.length - PONTAS), conteudo.length).includes(CIFRA)
  )
}

export async function abrirPdf(arquivo: Blob): Promise<PdfAberto> {
  const conteudo = new Uint8Array(await arquivo.arrayBuffer())
  if (temCifra(conteudo)) throw new PdfQueNaoAbre("protegido")
  const { PDFDocument } = await import("pdf-lib")
  let origem: Awaited<ReturnType<typeof PDFDocument.load>>
  let paginas: number
  try {
    // O pdf-lib aceita um PDF sem catálogo e só falha ao contar as páginas.
    origem = await PDFDocument.load(conteudo, { updateMetadata: false })
    paginas = origem.getPageCount()
  } catch {
    throw new PdfQueNaoAbre("ilegivel")
  }
  if (paginas === 0) throw new PdfQueNaoAbre("ilegivel")
  return {
    paginas,
    recortar: async (de, ate) => {
      const recorte = await PDFDocument.create({ updateMetadata: false })
      const indices = Array.from({ length: ate - de + 1 }, (_, i) => de - 1 + i)
      for (const pagina of await recorte.copyPages(origem, indices)) recorte.addPage(pagina)
      return new Uint8Array(await recorte.save())
    },
  }
}
