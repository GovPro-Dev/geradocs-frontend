import { HttpResponse, http } from "msw"
import { afterEach, describe, expect, it, vi } from "vitest"

import { urlDaApi } from "@/lib/teste/handlers"
import { servidor } from "@/lib/teste/servidor-msw"

/** A leitura do documento de fora sem guardar (ADR-142 do back-end), como a tela a pede e lê. */
async function cliente() {
  vi.resetModules()
  return import("@/lib/api/leitura-client")
}

afterEach(() => vi.resetModules())

const ROTA = `${urlDaApi}/external-readings`
const DEPARTAMENTO_ID = "8a7b6c5d-4e3f-4a2b-9c8d-7e6f5a4b3c2d"

const lidaApi = {
  fileName: "tr.pdf",
  format: "PDF",
  pageCount: 3,
  textAvailable: true,
  text: "TERMO DE REFERÊNCIA",
  recognizedType: "TR",
  documentDate: { value: "2026-03-23", page: 3, excerpt: "Teste/ES, 23 de março de 2026" },
  processNumber: { value: "6178/2025", page: 1, excerpt: "Processo nº 6178/2025" },
  description: { value: "Buffet para eventos", page: 1, excerpt: "OBJETO: Buffet para eventos" },
  demandObject: { value: "Contratação de buffet.", page: 2, excerpt: "Constitui objeto ... buffet." },
  department: { value: { id: DEPARTAMENTO_ID, name: "Secretaria Municipal de Saúde" }, page: 1, excerpt: "Requerente: SEMUS" },
  nature: { value: "SERVICES", page: 2, excerpt: "serviços" },
  estimatedValue: { value: 119803.78, page: 2, excerpt: "R$ 119.803,78" },
  legalBasis: { value: "Art. 74, I, Lei 14.133/21", page: 2, excerpt: "art. 74, I" },
  citedModality: { value: "SOLE_SOURCE", page: 2, excerpt: "inexigibilidade" },
}

describe("lerDocumento", () => {
  it("manda o arquivo na parte file e traz cada achado com a página e o trecho", async () => {
    let enviado: File | null = null
    servidor.use(
      http.post(ROTA, async ({ request }) => {
        enviado = (await request.formData()).get("file") as File
        return HttpResponse.json(lidaApi)
      }),
    )
    const { lerDocumento } = await cliente()
    const lida = await lerDocumento(new File(["%PDF-1.7"], "tr.pdf", { type: "application/pdf" }))

    expect(enviado).not.toBeNull()
    expect(enviado!.name).toBe("tr.pdf")
    expect(lida).toEqual({
      textoDisponivel: true,
      texto: "TERMO DE REFERÊNCIA",
      tipo: "TR",
      especie: null,
      data: { valor: "2026-03-23", pagina: 3, trecho: "Teste/ES, 23 de março de 2026" },
      numero: { valor: "6178/2025", pagina: 1, trecho: "Processo nº 6178/2025" },
      descricao: { valor: "Buffet para eventos", pagina: 1, trecho: "OBJETO: Buffet para eventos" },
      objetoDaDemanda: { valor: "Contratação de buffet.", pagina: 2, trecho: "Constitui objeto ... buffet." },
      secretaria: {
        valor: { id: DEPARTAMENTO_ID, nome: "Secretaria Municipal de Saúde" },
        pagina: 1,
        trecho: "Requerente: SEMUS",
      },
      natureza: { valor: "SERVICES", pagina: 2, trecho: "serviços" },
      valor: { valor: 119803.78, pagina: 2, trecho: "R$ 119.803,78" },
      fundamento: { valor: "Art. 74, I, Lei 14.133/21", pagina: 2, trecho: "art. 74, I" },
      modalidade: { valor: "Inexigibilidade", pagina: 2, trecho: "inexigibilidade" },
    })
  })

  it("no DOCX não há página; o PDF sem texto não acha nada; a espécie da peça vem traduzida", async () => {
    const { mapearLeitura } = await cliente()
    expect(
      mapearLeitura({
        fileName: "parecer.docx",
        format: "DOCX",
        textAvailable: true,
        text: "PARECER",
        pieceKind: "OPINION",
        documentDate: { value: "2026-02-10", excerpt: "10 de fevereiro de 2026" },
      }),
    ).toMatchObject({
      tipo: null,
      especie: "Parecer",
      data: { valor: "2026-02-10", pagina: null, trecho: "10 de fevereiro de 2026" },
      numero: null,
      modalidade: null,
    })
    expect(
      mapearLeitura({ fileName: "scan.pdf", format: "PDF", pageCount: 2, textAvailable: false, text: "" }),
    ).toMatchObject({ textoDisponivel: false, texto: "", tipo: null, especie: null, secretaria: null, valor: null })
  })

  it("cada título e cada espécie do servidor têm o rótulo da tela; o título desconhecido fica sem tipo", async () => {
    const { mapearLeitura } = await cliente()
    const base = { fileName: "x.pdf", format: "PDF", textAvailable: true, text: "" }
    const tipos = ["DFD", "COTACAO", "ETP", "MAPA", "TR", "EDITAL", "AVISO", "CONTRATO", "ATA"].map(
      (recognizedType) => mapearLeitura({ ...base, recognizedType }).tipo,
    )
    expect(tipos).toEqual(["DFD", "Cotação", "ETP", "Mapa", "TR", "Edital", "Aviso", "Contrato", null])
    const especies = (["OPINION", "ORDER", "CERTIFICATE", "PUBLICATION", "OTHER"] as const).map(
      (pieceKind) => mapearLeitura({ ...base, pieceKind }).especie,
    )
    expect(especies).toEqual(["Parecer", "Despacho", "Certidão", "Publicação", "Outra"])
    const modalidades = (
      [
        "ELECTRONIC_AUCTION",
        "COMPETITION",
        "CONTEST",
        "AUCTION",
        "COMPETITIVE_DIALOGUE",
        "DIRECT_AWARD_ARTICLE_75",
        "SOLE_SOURCE",
        "ACCREDITATION",
      ] as const
    ).map((value) => mapearLeitura({ ...base, citedModality: { value, excerpt: "" } }).modalidade?.valor)
    expect(modalidades).toEqual([
      "Pregão Eletrônico",
      "Concorrência",
      "Concurso",
      "Leilão",
      "Diálogo Competitivo",
      "Dispensa Art. 75",
      "Inexigibilidade",
      "Credenciamento",
    ])
  })

  it("o arquivo recusado volta o erro do servidor", async () => {
    servidor.use(
      http.post(ROTA, () =>
        HttpResponse.json(
          { title: "Arquivo recusado", status: 400, detail: "O documento precisa ser PDF ou DOCX." },
          { status: 400 },
        ),
      ),
    )
    const { lerDocumento } = await cliente()
    await expect(lerDocumento(new File(["x"], "foto.pdf"))).rejects.toThrow("O documento precisa ser PDF ou DOCX.")
  })
})
