import { HttpResponse, http } from "msw"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { AvisosDeNorma } from "@/components/documentos/avisos-de-norma"
import { documentoApi } from "@/lib/teste/fixtures-api"
import { urlDaApi } from "@/lib/teste/handlers"
import { renderizar, screen, userEvent, waitFor } from "@/lib/teste/renderizar"
import { servidor } from "@/lib/teste/servidor-msw"
import type { AvisoDeNorma, SecaoDocumento } from "@/lib/types"

const toast = vi.fn()
vi.mock("@/components/shared/providers", () => ({ useToast: () => toast }))

const PROCESSO = documentoApi.processId

const DA_LEI: AvisoDeNorma = {
  id: "a1",
  origem: "lei",
  norma: "Lei nº 14.133/2021",
  dispositivo: "art. 75, II",
  mudanca: "ALTERED",
  antes: "II - para contratação até R$ 50.000,00;",
  depois: "II - para contratação até R$ 60.000,00;",
  alteradaPor: "Lei nº 15.299, de 2026",
  vigenteDesde: "2026-01-09",
}

const DO_ORGAO: AvisoDeNorma = { id: "a2", origem: "orgao", norma: "Decreto nº 9.378, de 01/02/2023" }

const secao = (avisosDeNorma?: AvisoDeNorma[]): SecaoDocumento => ({
  id: "1",
  titulo: "Descrição da Necessidade",
  status: "Completo",
  obrigatoria: true,
  conteudo: "Com base no art. 75, II.",
  origem: "catalogo",
  ...(avisosDeNorma ? { avisosDeNorma } : {}),
})

beforeEach(() => toast.mockReset())

/**
 * O aviso de norma alterada na seção (ADR-100 do back-end): a frase com o
 * dispositivo, comparar as redações, retificar ou manter. Nada trava.
 */
describe("avisos de norma alterada", () => {
  it("diz o que mudou e compara as redações lado a lado", async () => {
    renderizar(<AvisosDeNorma processoId={PROCESSO} tipo="ETP" secao={secao([DA_LEI])} onRetificar={vi.fn()} />)

    expect(
      screen.getByText(
        "O art. 75, II, citado nesta seção, teve a redação alterada pela Lei nº 15.299, de 2026, vigente desde 09/01/2026.",
      ),
    ).toBeInTheDocument()
    expect(screen.queryByText("Redação Anterior")).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole("button", { name: "Comparar Redações" }))
    expect(screen.getByText("Redação Anterior")).toBeInTheDocument()
    expect(screen.getByText("II - para contratação até R$ 50.000,00;")).toBeInTheDocument()
    expect(screen.getByText("Redação Vigente")).toBeInTheDocument()
    expect(screen.getByText("II - para contratação até R$ 60.000,00;")).toBeInTheDocument()
  })

  it("incluído não tinha redação anterior, e revogado não tem a vigente", async () => {
    renderizar(
      <AvisosDeNorma
        processoId={PROCESSO}
        tipo="ETP"
        secao={secao([
          { ...DA_LEI, id: "i", mudanca: "INCLUDED", antes: undefined },
          {
            ...DA_LEI,
            id: "r",
            mudanca: "REVOKED",
            depois: "II - para contratação que envolva valores inferiores a (Revogado pela Lei nº 15.320, de 2026)",
            alteradaPor: "Lei nº 15.320, de 2026",
          },
          { ...DA_LEI, id: "s", mudanca: "ALTERED", depois: undefined, alteradaPor: undefined },
        ])}
        onRetificar={vi.fn()}
      />,
    )
    for (const botao of screen.getAllByRole("button", { name: "Comparar Redações" })) {
      await userEvent.click(botao)
    }
    expect(screen.getByText("Não existia.")).toBeInTheDocument()
    // Do revogado, a anotação do Planalto não aparece como redação vigente.
    expect(screen.getByText("Revogado pela Lei nº 15.320, de 2026.")).toBeInTheDocument()
    expect(screen.queryByText(/inferiores a \(Revogado/)).not.toBeInTheDocument()
    expect(screen.getByText("Revogado.")).toBeInTheDocument()
  })

  it("a norma do órgão revogada não tem o que comparar; retificar leva ao texto", async () => {
    const retificar = vi.fn()
    renderizar(<AvisosDeNorma processoId={PROCESSO} tipo="TR" secao={secao([DO_ORGAO])} onRetificar={retificar} />)

    expect(screen.getByText("O Decreto nº 9.378, de 01/02/2023, citado nesta seção, foi revogado.")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Comparar Redações" })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Retificar a Seção" }))
    expect(retificar).toHaveBeenCalledTimes(1)
  })

  it("manter registra a decisão no servidor e avisa", async () => {
    let rota = ""
    servidor.use(
      http.put(
        `${urlDaApi}/procurement-processes/:id/documents/:tipo/sections/:secao/regulation-notices/:aviso/kept`,
        ({ request }) => {
          rota = new URL(request.url).pathname
          return HttpResponse.json(documentoApi)
        },
      ),
    )
    renderizar(<AvisosDeNorma processoId={PROCESSO} tipo="ETP" secao={secao([DA_LEI])} onRetificar={vi.fn()} />)

    await userEvent.click(screen.getByRole("button", { name: "Manter Como Está" }))

    await waitFor(() => expect(rota).toMatch(/\/documents\/ETP\/sections\/1\/regulation-notices\/a1\/kept$/))
    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith("Seção mantida como está. A decisão ficou na trilha do processo."),
    )
  })

  it("a recusa do servidor aparece", async () => {
    servidor.use(
      http.put(
        `${urlDaApi}/procurement-processes/:id/documents/:tipo/sections/:secao/regulation-notices/:aviso/kept`,
        () => HttpResponse.json({ detail: "Documento concluído não muda e não tem aviso de norma para decidir." }, { status: 400 }),
      ),
    )
    renderizar(<AvisosDeNorma processoId={PROCESSO} tipo="ETP" secao={secao([DA_LEI])} onRetificar={vi.fn()} />)

    await userEvent.click(screen.getByRole("button", { name: "Manter Como Está" }))

    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith("Documento concluído não muda e não tem aviso de norma para decidir."),
    )
  })

  it("sem aviso, nada aparece", () => {
    const { container } = renderizar(
      <AvisosDeNorma processoId={PROCESSO} tipo="ETP" secao={secao()} onRetificar={vi.fn()} />,
    )
    expect(container).toBeEmptyDOMElement()
  })
})
