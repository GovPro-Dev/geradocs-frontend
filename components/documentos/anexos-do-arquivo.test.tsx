import { HttpResponse, http } from "msw"
import { describe, expect, it } from "vitest"

import { AnexosDoArquivo, DicaDaMinutaDaAta } from "@/components/documentos/anexos-do-arquivo"
import { processoApi } from "@/lib/teste/fixtures-api"
import { urlDaApi } from "@/lib/teste/handlers"
import { SomenteLeitura } from "@/components/shared/somente-leitura"
import { renderizar, screen, waitFor } from "@/lib/teste/renderizar"
import { servidor } from "@/lib/teste/servidor-msw"

/**
 * O Edital sai com o TR e a minuta no próprio arquivo, e o anexo ainda não
 * gerado fica de fora sem travar a geração. Sem este aviso, a pessoa só
 * descobriria a falta abrindo o arquivo já publicado.
 */
function comProcesso(documents: string[], gerados: Array<{ documentType: string; documentVersion: number }>) {
  servidor.use(
    http.get(`${urlDaApi}/procurement-processes/:id`, () =>
      HttpResponse.json({ ...processoApi, documents }),
    ),
    http.get(`${urlDaApi}/generated-documents`, () =>
      HttpResponse.json(
        gerados.map((g) => ({
          processId: processoApi.id,
          processNumber: processoApi.processNumber,
          processObject: processoApi.objectDescription,
          documentType: g.documentType,
          documentVersion: g.documentVersion,
          generatedAt: "2026-10-01T10:00:00-03:00",
          files: [],
        })),
      ),
    ),
  )
}

describe("anexos do arquivo do Edital", () => {
  it("diz quais anexos entram, numerados, e qual fica de fora", async () => {
    comProcesso(["TR", "EDITAL", "CONTRATO"], [{ documentType: "TR", documentVersion: 2 }])
    renderizar(<AnexosDoArquivo processoId={processoApi.id} tipo="Edital" />)

    expect(await screen.findByText(/Anexo I: Termo de Referência \(v2\)/)).toBeInTheDocument()
    expect(screen.getByText("Minuta de Contrato")).toBeInTheDocument()
    expect(screen.getByText(/Fora do arquivo por ainda não ter versão gerada/)).toBeInTheDocument()
  })

  it("com os dois gerados, não há aviso de falta", async () => {
    comProcesso(
      ["TR", "EDITAL", "CONTRATO"],
      [
        { documentType: "TR", documentVersion: 1 },
        { documentType: "CONTRATO", documentVersion: 1 },
      ],
    )
    renderizar(<AnexosDoArquivo processoId={processoApi.id} tipo="Edital" />)

    expect(
      await screen.findByText(/Anexo I: Termo de Referência \(v1\) · Anexo II: Minuta de Contrato \(v1\)/),
    ).toBeInTheDocument()
    expect(screen.queryByText(/Ainda sem versão gerada/)).not.toBeInTheDocument()
  })

  it("com os dois faltando, avisa no plural e não promete anexo nenhum", async () => {
    comProcesso(["TR", "EDITAL", "CONTRATO"], [])
    renderizar(<AnexosDoArquivo processoId={processoApi.id} tipo="Edital" />)

    expect(await screen.findByText("Termo de Referência e Minuta de Contrato")).toBeInTheDocument()
    expect(screen.getByText(/não terem versão gerada/)).toBeInTheDocument()
    expect(screen.queryByText(/Anexos ao final/)).not.toBeInTheDocument()
  })
})

describe("a minuta da Ata no registro de preços (§188)", () => {
  const DICA = "Registro de preços: anexe à parte a minuta da Ata. A plataforma ainda não gera esse documento."

  function comRegistroDePrecos(confirmado: boolean) {
    let pedidos = 0
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/contracting-contexts`, () => {
        pedidos += 1
        return HttpResponse.json({
          catalogVersion: "1",
          contexts: [
            { code: "REGISTRO_DE_PRECOS", title: "Registro de preços", description: "", confirmed: confirmado, topics: [] },
          ],
          natures: [],
        })
      }),
    )
    return () => pedidos
  }

  it.each(["Edital", "Aviso"] as const)("com o contexto confirmado, lembra no %s", async (tipo) => {
    comRegistroDePrecos(true)
    renderizar(<DicaDaMinutaDaAta processoId={processoApi.id} tipo={tipo} />)
    expect(await screen.findByText(DICA)).toBeInTheDocument()
  })

  it("sem o contexto confirmado, não mostra nada", async () => {
    const pedidos = comRegistroDePrecos(false)
    renderizar(<DicaDaMinutaDaAta processoId={processoApi.id} tipo="Edital" />)
    await waitFor(() => expect(pedidos()).toBe(1))
    expect(screen.queryByText(DICA)).not.toBeInTheDocument()
  })

  it("nos outros documentos e no processo encerrado, nem pergunta", async () => {
    const pedidos = comRegistroDePrecos(true)
    renderizar(
      <>
        <DicaDaMinutaDaAta processoId={processoApi.id} tipo="TR" />
        <SomenteLeitura value>
          <DicaDaMinutaDaAta processoId={processoApi.id} tipo="Edital" />
        </SomenteLeitura>
      </>,
    )
    await new Promise((resolver) => setTimeout(resolver, 20))
    expect(pedidos()).toBe(0)
    expect(screen.queryByText(DICA)).not.toBeInTheDocument()
  })
})
