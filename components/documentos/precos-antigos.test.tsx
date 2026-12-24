import { describe, expect, it, vi } from "vitest"

import { PrecosAntigosDaSecao, SecoesComPrecosAntigos } from "@/components/documentos/precos-antigos"
import { SomenteLeitura } from "@/components/shared/somente-leitura"
import { renderizar, screen, userEvent } from "@/lib/teste/renderizar"
import type { SecaoDocumento } from "@/lib/types"

/** A seção da Cotação escrita antes de a pesquisa mudar (§188): avisa, leva à seção e nada trava. */
const secao = (id: string, titulo: string, precosDesatualizados?: true): SecaoDocumento => ({
  id,
  titulo,
  status: "Completo",
  obrigatoria: true,
  conteudo: "Texto.",
  origem: "catalogo",
  ...(precosDesatualizados ? { precosDesatualizados } : {}),
})

describe("seção escrita com preços antigos", () => {
  it("na seção, diz o que fazer; em dia, não mostra nada", () => {
    const { container, rerender } = renderizar(<PrecosAntigosDaSecao secao={secao("4", "Análise Crítica")} />)
    expect(container).toBeEmptyDOMElement()

    rerender(<PrecosAntigosDaSecao secao={secao("4", "Análise Crítica", true)} />)
    expect(
      screen.getByText(
        "A pesquisa de preços mudou desde que esta seção foi escrita. Preencha de novo ou confira o texto.",
      ),
    ).toBeInTheDocument()
  })

  it("na conclusão, lista só as seções com preços antigos, cada uma com o atalho", async () => {
    const ir = vi.fn()
    renderizar(
      <SecoesComPrecosAntigos
        secoes={[
          secao("3", "Preços Coletados", true),
          secao("4", "Análise Crítica"),
          secao("5", "Preço de Referência", true),
        ]}
        onIrParaSecao={ir}
      />,
    )
    expect(screen.getByRole("region", { name: "Seções com preços antigos" })).toHaveTextContent(
      "A pesquisa de preços mudou desde que estas seções foram escritas. Preencha de novo ou confira o texto.",
    )
    expect(screen.queryByRole("button", { name: /Análise Crítica/ })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Ir para a Seção: Preço de Referência" }))
    expect(ir).toHaveBeenCalledWith("5")
  })

  it("uma seção só fala no singular; nenhuma, nada aparece", () => {
    const { container, rerender } = renderizar(
      <SecoesComPrecosAntigos secoes={[secao("3", "Preços Coletados")]} onIrParaSecao={vi.fn()} />,
    )
    expect(container).toBeEmptyDOMElement()
    rerender(<SecoesComPrecosAntigos secoes={[secao("3", "Preços Coletados", true)]} />)
    expect(screen.getByRole("region")).toHaveTextContent(/desde que esta seção foi escrita/)
    // Sem para onde ir, o nome da seção fica escrito.
    expect(screen.getByText("Preços Coletados")).toBeInTheDocument()
    expect(screen.queryByRole("button")).not.toBeInTheDocument()
  })

  it("no processo só para leitura não pede o que ninguém pode fazer", () => {
    const { container } = renderizar(
      <SomenteLeitura value>
        <PrecosAntigosDaSecao secao={secao("4", "Análise Crítica", true)} />
        <SecoesComPrecosAntigos secoes={[secao("4", "Análise Crítica", true)]} />
      </SomenteLeitura>,
    )
    expect(container).toBeEmptyDOMElement()
  })
})
