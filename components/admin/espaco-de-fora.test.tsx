import { HttpResponse, http } from "msw"
import { describe, expect, it } from "vitest"

import { EspacoDeFora } from "@/components/admin/espaco-de-fora"
import { urlDaApi } from "@/lib/teste/handlers"
import { renderizar, screen } from "@/lib/teste/renderizar"
import { servidor } from "@/lib/teste/servidor-msw"

/**
 * O teto dos documentos feitos fora na tela das entidades (ADR-106).
 *
 * <p>Sem teto definido vale o padrão de 100 MB: a tela diz que é o padrão, e
 * não mostra um traço. Zero desliga o envio, e o teto abaixo do ocupado deixa o
 * espaço cheio sem apagar nada.
 */
const ENTIDADE = "615aa89a-215e-4591-add9-0264c0b4639e"
const MB = 1024 * 1024
const ROTA = `${urlDaApi}/organizations/${ENTIDADE}/external-storage`

function comEspaco(limitBytes: number, usedBytes: number, defined: boolean) {
  servidor.use(
    http.get(ROTA, () =>
      HttpResponse.json({ limitBytes, usedBytes, remainingBytes: Math.max(0, limitBytes - usedBytes), defined }),
    ),
  )
}

describe("teto dos documentos de fora da entidade", () => {
  it("sem teto definido, mostra o padrão de 100 MB e o ocupado", async () => {
    renderizar(<EspacoDeFora entidadeId={ENTIDADE} />)

    expect(screen.getByText("Carregando...")).toBeInTheDocument()
    expect(await screen.findByText("100 MB")).toBeInTheDocument()
    expect(screen.getByText("padrão · ocupado 0 B")).toBeInTheDocument()
    expect(screen.queryByText("Cheio")).not.toBeInTheDocument()
    expect(screen.queryByText("Desligado")).not.toBeInTheDocument()
  })

  it("definido acima de mil megabytes, com separador de milhar e sem a marca de padrão", async () => {
    comEspaco(4096 * MB, 1536 * 1024, true)
    renderizar(<EspacoDeFora entidadeId={ENTIDADE} />)

    expect(await screen.findByText("4.096 MB")).toBeInTheDocument()
    expect(screen.getByText("ocupado 1,5 MB")).toBeInTheDocument()
    expect(screen.queryByText(/padrão/)).not.toBeInTheDocument()
  })

  it("teto abaixo do ocupado aparece como cheio; teto zero, como desligado", async () => {
    comEspaco(10 * MB, 15 * MB, true)
    const { unmount } = renderizar(<EspacoDeFora entidadeId={ENTIDADE} />)
    expect(await screen.findByText("Cheio")).toBeInTheDocument()
    unmount()

    comEspaco(0, 0, true)
    renderizar(<EspacoDeFora entidadeId={ENTIDADE} />)
    expect(await screen.findByText("Desligado")).toBeInTheDocument()
    expect(screen.queryByText("Cheio")).not.toBeInTheDocument()
  })

  it("sem a leitura do espaço, diz que está indisponível", async () => {
    servidor.use(http.get(ROTA, () => HttpResponse.json({ detail: "Falhou." }, { status: 500 })))
    renderizar(<EspacoDeFora entidadeId={ENTIDADE} />)

    expect(await screen.findByText("Indisponível")).toBeInTheDocument()
  })
})
