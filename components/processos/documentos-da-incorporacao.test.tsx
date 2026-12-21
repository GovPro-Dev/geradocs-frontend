import { afterEach, describe, expect, it } from "vitest"

import { PendenciaDaIncorporacao } from "@/components/processos/documentos-da-incorporacao"
import { guardarPendencias, lerPendencias } from "@/lib/navegador/pendencias-da-incorporacao"
import { act, renderizar, screen, userEvent } from "@/lib/teste/renderizar"

/**
 * O aviso do que não subiu na incorporação (§154): fica no cartão do documento
 * e nos DFDs até os arquivos aparecerem no processo ou a pessoa dispensar.
 */
const PROCESSO = "3f2b1a00-1111-4222-8333-444455556666"

afterEach(() => window.sessionStorage.clear())

describe("o aviso do que não subiu na incorporação", () => {
  it("sem pendência, não mostra nada", () => {
    const { container } = renderizar(<PendenciaDaIncorporacao processoId={PROCESSO} chave="TR" noProcesso={[]} />)
    expect(container).toBeEmptyDOMElement()
  })

  it("lista o que falta com o motivo e diz onde anexar; o que já está no processo sai da lista", () => {
    guardarPendencias(PROCESSO, {
      TR: { nomes: ["tr-v2.pdf", "tr-v3.pdf"], motivo: "O espaço do órgão acabou." },
      ETP: { nomes: ["etp.pdf"] },
    })
    const { unmount } = renderizar(<PendenciaDaIncorporacao processoId={PROCESSO} chave="TR" noProcesso={["tr-v1.pdf"]} />)
    expect(
      screen.getByText("Não subiram na incorporação: tr-v2.pdf, tr-v3.pdf. Motivo: O espaço do órgão acabou."),
    ).toBeInTheDocument()
    expect(screen.getByText(/Anexe cada um aqui, na ordem em que aparecem/)).toBeInTheDocument()
    unmount()

    // A v2 já subiu pelo cartão: só a v3 continua, no singular.
    const outro = renderizar(
      <PendenciaDaIncorporacao processoId={PROCESSO} chave="TR" noProcesso={["tr-v1.pdf", "tr-v2.pdf"]} />,
    )
    expect(screen.getByText("Não subiu na incorporação: tr-v3.pdf. Motivo: O espaço do órgão acabou.")).toBeInTheDocument()
    outro.unmount()

    // Sem motivo, a frase termina no nome; com tudo no processo, o aviso some.
    renderizar(<PendenciaDaIncorporacao processoId={PROCESSO} chave="ETP" noProcesso={[]} />)
    expect(screen.getByText("Não subiu na incorporação: etp.pdf.")).toBeInTheDocument()
    const ultimo = renderizar(<PendenciaDaIncorporacao processoId={PROCESSO} chave="ETP" noProcesso={["etp.pdf"]} />)
    expect(ultimo.container).toBeEmptyDOMElement()
  })

  it("nos DFDs, manda registrar cada um", () => {
    guardarPendencias(PROCESSO, { DFD: { nomes: ["dfd-saude.pdf"] } })
    renderizar(<PendenciaDaIncorporacao processoId={PROCESSO} chave="DFD" noProcesso={[]} />)
    expect(screen.getByText("Não subiu na incorporação: dfd-saude.pdf.")).toBeInTheDocument()
    expect(screen.getByText(/Registre cada um em Registrar DFD/)).toBeInTheDocument()
  })

  it("dispensar tira só o aviso daquele documento, e o aviso acompanha a aba", async () => {
    renderizar(<PendenciaDaIncorporacao processoId={PROCESSO} chave="TR" noProcesso={[]} />)
    expect(screen.queryByText(/na incorporação/)).toBeNull()
    act(() => guardarPendencias(PROCESSO, { TR: { nomes: ["tr-v2.pdf"] }, DFD: { nomes: ["dfd.pdf"] } }))
    expect(screen.getByText("Não subiu na incorporação: tr-v2.pdf.")).toBeInTheDocument()

    await userEvent.click(screen.getByRole("button", { name: "Dispensar Aviso" }))
    expect(screen.queryByText(/na incorporação/)).toBeNull()
    expect(lerPendencias(PROCESSO)).toEqual({ DFD: { nomes: ["dfd.pdf"] } })
  })
})
