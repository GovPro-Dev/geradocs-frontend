import { HttpResponse, http } from "msw"
import { describe, expect, it } from "vitest"

import { ErrataDoDocumento } from "@/components/documentos/errata-do-documento"
import { urlDaApi } from "@/lib/teste/handlers"
import { renderizar, screen, userEvent } from "@/lib/teste/renderizar"
import { servidor } from "@/lib/teste/servidor-msw"

/**
 * A errata é facultativa e comparativa: sem duas versões ela não existe, e o
 * recorte de cada linha vem do servidor.
 */
const padrao = { processoId: "3f2b1a00-1111-4222-8333-444455556666", tipo: "ETP" as const }

/**
 * O `Dropdown` do design system é um listbox próprio, não um `<select>`: abre
 * com clique no botão e escolhe com clique na opção.
 */
async function escolher(rotulo: string, versao: number) {
  await userEvent.click(await screen.findByRole("button", { name: rotulo }))
  await userEvent.click(
    await screen.findByRole("option", { name: new RegExp(`^v${versao} `) }),
  )
}

function versao(version: number, note: string) {
  return { version, note, generatedAt: "2026-08-22T12:00:00-03:00", contentHash: "a".repeat(64), body: [] }
}

function comVersoes(quantas: number) {
  servidor.use(
    http.get(`${urlDaApi}/procurement-processes/:id/documents/:tipo/versions`, () =>
      HttpResponse.json(
        Array.from({ length: quantas }, (_, i) => versao(quantas - i, i === quantas - 1 ? "Geração inicial" : "Regeração")),
      ),
    ),
  )
}

describe("errata do documento", () => {
  it("com uma versão só, explica que não há o que comparar", async () => {
    comVersoes(1)
    renderizar(<ErrataDoDocumento {...padrao} />)

    expect(await screen.findByText(/ainda tem só uma/i)).toBeInTheDocument()
  })

  it("não compara antes de escolher as duas versões", async () => {
    let pediu = false
    comVersoes(2)
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/documents/:tipo/versions/comparison`, () => {
        pediu = true
        return HttpResponse.json({ from: 1, to: 2, sections: [], errata: [] })
      }),
    )
    renderizar(<ErrataDoDocumento {...padrao} />)

    // Pedir antes traria um 400 a cada abertura do painel.
    expect(await screen.findByText(/Escolha as duas versões/i)).toBeInTheDocument()
    expect(pediu).toBe(false)
  })

  it.each([
    ["ANEXO_JUSTIFICATIVAS", "Anexo: Justificativas da Pesquisa"],
    ["ANEXO_COMPROVANTES", "Anexo: Comprovantes dos Preços"],
  ])("o anexo entra pelo nome, sem o código %s", async (sectionCode, title) => {
    comVersoes(2)
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/documents/:tipo/versions/comparison`, () =>
        HttpResponse.json({
          from: 1,
          to: 2,
          sections: [],
          errata: [{ sectionCode, title, ondeSeLe: "Texto de antes.", leiaSe: "Texto de agora." }],
        }),
      ),
    )
    renderizar(<ErrataDoDocumento {...padrao} />)
    await escolher("Versão de origem da errata", 1)
    await escolher("Versão de destino da errata", 2)

    expect(await screen.findByText(title)).toBeInTheDocument()
    expect(screen.queryByText(new RegExp(sectionCode))).not.toBeInTheDocument()
  })

  it("mostra onde se lê e leia-se do que o servidor recortou", async () => {
    comVersoes(2)
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/documents/:tipo/versions/comparison`, () =>
        HttpResponse.json({
          from: 1,
          to: 2,
          sections: [],
          errata: [
            {
              sectionCode: "4",
              title: "Prazo de Entrega",
              ondeSeLe: "O prazo de entrega será de 30 dias corridos.",
              leiaSe: "O prazo de entrega será de 45 dias corridos.",
            },
          ],
        }),
      ),
    )
    renderizar(<ErrataDoDocumento {...padrao} />)

    await escolher("Versão de origem da errata", 1)
    await escolher("Versão de destino da errata", 2)

    // O período inteiro, dos dois lados: é assim que a errata é publicada, e é
    // assim que quem confere encontra o trecho no documento.
    expect(await screen.findByText("O prazo de entrega será de 30 dias corridos.")).toBeInTheDocument()
    expect(screen.getByText("O prazo de entrega será de 45 dias corridos.")).toBeInTheDocument()
  })

  it("sem diferenças, diz que não há o que corrigir", async () => {
    comVersoes(2)
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/documents/:tipo/versions/comparison`, () =>
        HttpResponse.json({ from: 1, to: 2, sections: [], errata: [] }),
      ),
    )
    renderizar(<ErrataDoDocumento {...padrao} />)

    await escolher("Versão de origem da errata", 1)
    await escolher("Versão de destino da errata", 2)

    expect(await screen.findByText(/Sem diferenças entre as versões/i)).toBeInTheDocument()
  })

  it("seção acrescentada ou suprimida é dita, não deixada em branco", async () => {
    comVersoes(2)
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/documents/:tipo/versions/comparison`, () =>
        HttpResponse.json({
          from: 1,
          to: 2,
          sections: [],
          errata: [
            { sectionCode: "7", title: "Resultados", ondeSeLe: null, leiaSe: "Texto novo." },
            { sectionCode: "8", title: "Anexos", ondeSeLe: "Texto antigo.", leiaSe: null },
          ],
        }),
      ),
    )
    renderizar(<ErrataDoDocumento {...padrao} />)

    await escolher("Versão de origem da errata", 1)
    await escolher("Versão de destino da errata", 2)

    // Um traço sem explicação faria parecer erro de montagem da errata.
    expect(await screen.findByText(/seção acrescentada nesta versão/i)).toBeInTheDocument()
    expect(screen.getByText(/seção suprimida nesta versão/i)).toBeInTheDocument()
  })
})

describe("errata a partir da versão 0 feita fora (ADR-109 do back-end)", () => {
  function comVersaoZero(paginas: boolean) {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/documents/:tipo/version-zero`, () =>
        HttpResponse.json({
          revision: 2,
          pieceNumber: null,
          choiceRequired: false,
          incorporationBlockedReason: null,
          differences: [],
          errataAvailable: true,
          pagesAvailable: paginas,
        }),
      ),
    )
  }

  it("com a v1 só, a versão 0 conferida já dá o que comparar, e a errata cita peça e página", async () => {
    comVersoes(1)
    comVersaoZero(true)
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/documents/:tipo/versions/comparison`, ({ request }) => {
        const url = new URL(request.url)
        expect(url.searchParams.get("from")).toBe("0")
        return HttpResponse.json({
          from: 0,
          to: 1,
          sections: [],
          errata: [
            { sectionCode: "4", title: "Prazo", ondeSeLe: "30 dias.", leiaSe: "45 dias.", originalPage: 3 },
            { sectionCode: "AH-1", title: "Foro", leiaSe: "Vitória.", originalPage: null },
          ],
          originalRevision: 2,
          originalPieceNumber: "000016",
        })
      }),
    )
    renderizar(<ErrataDoDocumento {...padrao} />)

    await escolher("Versão de origem da errata", 0)
    await escolher("Versão de destino da errata", 1)

    expect(await screen.findByText(/Onde se lê, na versão 0 feita fora: revisão 2/)).toHaveTextContent(
      "Onde se lê, na versão 0 feita fora: revisão 2, peça nº 000016.",
    )
    expect(screen.getByText("página 3 do original")).toBeInTheDocument()
    expect(screen.getAllByText(/do original/)).toHaveLength(1)
  })

  it("sem página do original (DOCX, ou PDF sem página lida), a errata diz que cita a seção", async () => {
    comVersoes(1)
    comVersaoZero(false)
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/documents/:tipo/versions/comparison`, () =>
        HttpResponse.json({
          from: 0,
          to: 1,
          sections: [],
          errata: [{ sectionCode: "4", title: "Prazo", ondeSeLe: "30 dias.", leiaSe: "45 dias.", originalPage: null }],
          originalRevision: 2,
          originalPieceNumber: null,
        }),
      ),
    )
    renderizar(<ErrataDoDocumento {...padrao} />)

    await escolher("Versão de origem da errata", 0)
    await escolher("Versão de destino da errata", 1)

    expect(await screen.findByText(/Onde se lê, na versão 0 feita fora/)).toHaveTextContent(
      "Onde se lê, na versão 0 feita fora: revisão 2. Sem página do original: a errata cita a seção.",
    )
  })

  it("sem a divisão conferida, a versão 0 não é oferecida", async () => {
    comVersoes(2)
    renderizar(<ErrataDoDocumento {...padrao} />)

    await userEvent.click(await screen.findByRole("button", { name: "Versão de origem da errata" }))
    expect(await screen.findByRole("option", { name: /^v1 / })).toBeInTheDocument()
    expect(screen.queryByRole("option", { name: /^v0 / })).not.toBeInTheDocument()
  })
})
