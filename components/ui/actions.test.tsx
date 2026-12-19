import { describe, expect, it, vi } from "vitest"

import { FileButton } from "@/components/ui"
import { renderizar, screen, userEvent } from "@/lib/teste/renderizar"

const planilha = () => new File(["ano;item"], "pca-2027.csv", { type: "text/csv" })

/**
 * O botão do kit que abre a janela de arquivos: o campo de arquivo nativo fica
 * escondido, e quem aparece é o botão igual aos outros da tela.
 */
describe("FileButton", () => {
  it("o clique no botão abre a janela do campo escondido", async () => {
    renderizar(
      <FileButton accept=".csv" ariaLabel="Planilha do PCA" onArquivo={() => {}}>
        Escolher planilha
      </FileButton>,
    )
    const campo = screen.getByLabelText<HTMLInputElement>("Planilha do PCA")
    const abrir = vi.spyOn(campo, "click")

    await userEvent.click(screen.getByRole("button", { name: "Escolher planilha" }))

    expect(abrir).toHaveBeenCalledTimes(1)
    expect(campo).toHaveAttribute("accept", ".csv")
    expect(campo).toHaveClass("hidden")
  })

  it("entrega o arquivo escolhido e zera o campo, para o mesmo arquivo poder vir de novo", async () => {
    const onArquivo = vi.fn()
    renderizar(
      <FileButton accept=".csv" ariaLabel="Planilha do PCA" onArquivo={onArquivo}>
        Escolher planilha
      </FileButton>,
    )
    const campo = screen.getByLabelText<HTMLInputElement>("Planilha do PCA")

    await userEvent.upload(campo, planilha())
    expect(campo.value).toBe("")
    await userEvent.upload(campo, planilha())

    expect(onArquivo).toHaveBeenCalledTimes(2)
    expect(onArquivo).toHaveBeenLastCalledWith(expect.objectContaining({ name: "pca-2027.csv" }))
  })

  it("cancelar a janela não entrega nada", async () => {
    const onArquivo = vi.fn()
    renderizar(
      <FileButton accept=".csv" ariaLabel="Planilha do PCA" onArquivo={onArquivo}>
        Escolher planilha
      </FileButton>,
    )

    await userEvent.upload(screen.getByLabelText("Planilha do PCA"), [])

    expect(onArquivo).not.toHaveBeenCalled()
  })

  it("desabilitado trava o botão e o campo, com o motivo descrito", async () => {
    const onArquivo = vi.fn()
    renderizar(
      <>
        <FileButton
          accept=".csv"
          ariaLabel="Planilha do PCA"
          onArquivo={onArquivo}
          disabled
          ariaDescribedBy="motivo"
          variant="primary"
          icon={null}
        >
          Enviando...
        </FileButton>
        <span id="motivo">A planilha anterior ainda está subindo.</span>
      </>,
    )
    const botao = screen.getByRole("button", { name: "Enviando..." })

    expect(botao).toBeDisabled()
    expect(botao).toHaveAccessibleDescription("A planilha anterior ainda está subindo.")
    expect(screen.getByLabelText("Planilha do PCA")).toBeDisabled()
    await userEvent.upload(screen.getByLabelText("Planilha do PCA"), planilha())
    expect(onArquivo).not.toHaveBeenCalled()
  })
})
