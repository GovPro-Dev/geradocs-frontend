import { HttpResponse, http } from "msw"
import { afterEach, describe, expect, it, vi } from "vitest"

import { urlDaApi } from "@/lib/teste/handlers"
import { servidor } from "@/lib/teste/servidor-msw"

/** O despacho de sugestão de arquivamento (ADR-123 do back-end), como a tela o lê. */
async function cliente() {
  vi.resetModules()
  return import("@/lib/api/sugestao-de-arquivamento-client")
}

afterEach(() => vi.resetModules())

const PROCESSO = "3f2b1a00-1111-4222-8333-444455556666"
const ROTA = `${urlDaApi}/procurement-processes/${PROCESSO}/archive-suggestions`
const SHA_DO_PDF = "a".repeat(64)
const SHA_DO_DOCX = "b".repeat(64)

const sugestaoApi = {
  id: "1d2e3f00-4444-4555-8666-777788889999",
  version: 2,
  body: "Sugere-se o arquivamento do processo e a abertura de um novo.",
  openFindings: 3,
  createdBy: "Maria Costa",
  createdAt: "2026-12-17T13:45:00Z",
  // O servidor manda em ordem alfabética, e ainda manda o código de verificação.
  files: [
    {
      format: "DOCX",
      fileName: "PROC-2026-000007-SUGESTAO-ARQUIVAMENTO-v2.docx",
      byteSize: 4096,
      sha256: SHA_DO_DOCX,
      verificationCode: "ABCD-1234-EF00",
    },
    {
      format: "PDF",
      fileName: "PROC-2026-000007-SUGESTAO-ARQUIVAMENTO-v2.pdf",
      byteSize: 2048,
      sha256: SHA_DO_PDF,
      verificationCode: "ABCD-1234-EF00",
    },
  ],
}

describe("as versões da sugestão de arquivamento", () => {
  it("vêm no vocabulário da tela, com o PDF primeiro e sem o código de verificação (ADR-146 do back-end)", async () => {
    servidor.use(http.get(ROTA, () => HttpResponse.json([sugestaoApi])))
    const { listarSugestoesDeArquivamento } = await cliente()

    expect(await listarSugestoesDeArquivamento(PROCESSO)).toEqual([
      {
        id: sugestaoApi.id,
        versao: 2,
        texto: "Sugere-se o arquivamento do processo e a abertura de um novo.",
        vicios: 3,
        criadoPor: "Maria Costa",
        criadoEm: "2026-12-17T13:45:00Z",
        arquivos: [
          {
            formato: "PDF",
            nomeDoArquivo: "PROC-2026-000007-SUGESTAO-ARQUIVAMENTO-v2.pdf",
            tamanho: 2048,
            sha256: SHA_DO_PDF,
          },
          {
            formato: "DOCX",
            nomeDoArquivo: "PROC-2026-000007-SUGESTAO-ARQUIVAMENTO-v2.docx",
            tamanho: 4096,
            sha256: SHA_DO_DOCX,
          },
        ],
      },
    ])
  })

  it("confirmar manda o texto e a versão esperada, e a versão gravada vem sem o código de verificação", async () => {
    let corpo: unknown
    servidor.use(
      http.post(ROTA, async ({ request }) => {
        corpo = await request.json()
        return HttpResponse.json(sugestaoApi)
      }),
    )
    const { confirmarSugestaoDeArquivamento } = await cliente()

    const confirmada = await confirmarSugestaoDeArquivamento(PROCESSO, sugestaoApi.body, 1, false)

    expect(corpo).toEqual({ text: sugestaoApi.body, expectedVersion: 1, confidentialAcknowledged: false })
    expect(confirmada.versao).toBe(2)
    expect(confirmada.arquivos.map((arquivo) => Object.keys(arquivo).sort())).toEqual([
      ["formato", "nomeDoArquivo", "sha256", "tamanho"],
      ["formato", "nomeDoArquivo", "sha256", "tamanho"],
    ])
  })
})
