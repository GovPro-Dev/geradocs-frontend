import { HttpResponse, http } from "msw"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { EspacoDeFora } from "@/components/admin/espaco-de-fora"
import { urlDaApi } from "@/lib/teste/handlers"
import { cleanup, fireEvent, renderizar, screen, userEvent, waitFor } from "@/lib/teste/renderizar"
import { servidor } from "@/lib/teste/servidor-msw"

/**
 * O teto dos documentos feitos fora na tela das entidades (ADR-106).
 *
 * <p>Sem teto definido vale o padrão de 100 MB: a tela diz que é o padrão, e
 * não mostra um traço. Zero desliga o envio, e o teto abaixo do ocupado deixa o
 * espaço cheio sem apagar nada.
 */
const avisos = vi.hoisted(() => vi.fn())
vi.mock("@/components/shared/providers", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/shared/providers")>()),
  useToast: () => avisos,
}))

beforeEach(() => avisos.mockClear())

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

const abrir = async () =>
  userEvent.click(
    await screen.findByRole("button", { name: "Definir o teto dos documentos de fora de Prefeitura de Teste" }),
  )
const campo = () => screen.getByRole("textbox", { name: "Teto dos documentos de fora de Prefeitura de Teste, em MB" })

describe("teto dos documentos de fora da entidade", () => {
  it("sem teto definido, mostra o padrão de 100 MB e o ocupado", async () => {
    renderizar(<EspacoDeFora entidadeId={ENTIDADE} nome="Prefeitura de Teste" />)

    expect(screen.getByText("Carregando...")).toBeInTheDocument()
    expect(await screen.findByText("100 MB")).toBeInTheDocument()
    expect(screen.getByText("ocupado 0 B")).toBeInTheDocument()
    expect(screen.getByText("Padrão")).toBeInTheDocument()
    expect(screen.queryByText("Cheio")).not.toBeInTheDocument()
    expect(screen.queryByText("Desligado")).not.toBeInTheDocument()
  })

  it("definido acima de mil megabytes, com separador de milhar e sem a marca de padrão", async () => {
    comEspaco(4096 * MB, 1536 * 1024, true)
    renderizar(<EspacoDeFora entidadeId={ENTIDADE} nome="Prefeitura de Teste" />)

    expect(await screen.findByText("4.096 MB")).toBeInTheDocument()
    expect(screen.getByText("ocupado 1,5 MB")).toBeInTheDocument()
    expect(screen.queryByText("Padrão")).not.toBeInTheDocument()
  })

  it("teto abaixo do ocupado aparece como cheio; teto zero, como desligado", async () => {
    comEspaco(10 * MB, 15 * MB, true)
    const { unmount } = renderizar(<EspacoDeFora entidadeId={ENTIDADE} nome="Prefeitura de Teste" />)
    expect(await screen.findByText("Cheio")).toBeInTheDocument()
    unmount()

    comEspaco(0, 0, true)
    renderizar(<EspacoDeFora entidadeId={ENTIDADE} nome="Prefeitura de Teste" />)
    expect(await screen.findByText("Desligado")).toBeInTheDocument()
    expect(screen.queryByText("Cheio")).not.toBeInTheDocument()
  })

  it("sem a leitura do espaço, diz que está indisponível", async () => {
    servidor.use(http.get(ROTA, () => HttpResponse.json({ detail: "Falhou." }, { status: 500 })))
    renderizar(<EspacoDeFora entidadeId={ENTIDADE} nome="Prefeitura de Teste" />)

    expect(await screen.findByText("Indisponível")).toBeInTheDocument()
  })

  it("define o teto: abre com o valor atual, manda os megabytes e avisa", async () => {
    let enviado: unknown
    servidor.use(
      http.put(ROTA, async ({ request }) => {
        enviado = await request.json()
        return HttpResponse.json({ limitBytes: 250 * MB, usedBytes: 0, remainingBytes: 250 * MB, defined: true })
      }),
    )
    renderizar(<EspacoDeFora entidadeId={ENTIDADE} nome="Prefeitura de Teste" />)

    await abrir()
    expect(campo()).toHaveValue("100")
    expect(screen.getByText("Em MB, de 0 a 4.096. Zero desliga o envio.")).toBeInTheDocument()
    await userEvent.clear(campo())
    await userEvent.type(campo(), "250")
    await userEvent.click(screen.getByRole("button", { name: "Salvar" }))

    await waitFor(() => expect(enviado).toEqual({ limitMegabytes: 250 }))
    await waitFor(() =>
      expect(avisos).toHaveBeenCalledWith("Teto dos documentos de fora de Prefeitura de Teste atualizado."),
    )
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument()
    expect(window.sessionStorage.getItem(`geradocs:rascunho:espaco-de-fora:${ENTIDADE}`)).toBeNull()
  })

  it("zero é aceito e vai com Enter", async () => {
    let enviado: unknown
    servidor.use(
      http.put(ROTA, async ({ request }) => {
        enviado = await request.json()
        return HttpResponse.json({ limitBytes: 0, usedBytes: 0, remainingBytes: 0, defined: true })
      }),
    )
    renderizar(<EspacoDeFora entidadeId={ENTIDADE} nome="Prefeitura de Teste" />)

    await abrir()
    await userEvent.clear(campo())
    await userEvent.type(campo(), "0{Enter}")

    await waitFor(() => expect(enviado).toEqual({ limitMegabytes: 0 }))
  })

  it("não salva vazio, fração, negativo nem acima de 4.096; diz o porquê", async () => {
    const put = vi.fn()
    servidor.use(http.put(ROTA, () => put()))
    renderizar(<EspacoDeFora entidadeId={ENTIDADE} nome="Prefeitura de Teste" />)

    await abrir()
    const salvar = screen.getByRole("button", { name: "Salvar" })
    for (const valor of ["", "1,5", "-1", "4097", "abc"]) {
      fireEvent.change(campo(), { target: { value: valor } })
      expect(salvar).toBeDisabled()
      if (valor !== "") {
        expect(screen.getByText("O teto vai de 0 a 4.096 MB, em megabytes inteiros.")).toBeInTheDocument()
      }
      fireEvent.keyDown(campo(), { key: "Enter" })
    }
    expect(put).not.toHaveBeenCalled()

    fireEvent.change(campo(), { target: { value: "4096" } })
    expect(salvar).toBeEnabled()
  })

  it("Esc e Cancelar fecham sem enviar", async () => {
    const put = vi.fn()
    servidor.use(http.put(ROTA, () => put()))
    renderizar(<EspacoDeFora entidadeId={ENTIDADE} nome="Prefeitura de Teste" />)

    await abrir()
    fireEvent.keyDown(campo(), { key: "Escape" })
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument()

    await abrir()
    await userEvent.click(screen.getByRole("button", { name: "Cancelar" }))
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument()
    expect(put).not.toHaveBeenCalled()
  })

  it("o teto digitado volta com o campo aberto depois de atualizar; Esc o tira da aba (decisão 150)", async () => {
    comEspaco(100 * MB, 0, false)
    renderizar(<EspacoDeFora entidadeId={ENTIDADE} nome="Prefeitura de Teste" />)
    await abrir()
    await userEvent.clear(campo())
    await userEvent.type(campo(), "250")
    cleanup()

    renderizar(<EspacoDeFora entidadeId={ENTIDADE} nome="Prefeitura de Teste" />)
    await waitFor(() => expect(campo()).toHaveValue("250"))
    expect(screen.getByText("Recuperado, ainda não salvo.")).toBeInTheDocument()
    fireEvent.keyDown(campo(), { key: "Escape" })
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument()
    expect(window.sessionStorage.getItem(`geradocs:rascunho:espaco-de-fora:${ENTIDADE}`)).toBeNull()
  })

  it("mostra o motivo do servidor quando a definição é recusada", async () => {
    servidor.use(http.put(ROTA, () => HttpResponse.json({ detail: "Acesso negado." }, { status: 403 })))
    renderizar(<EspacoDeFora entidadeId={ENTIDADE} nome="Prefeitura de Teste" />)

    await abrir()
    await userEvent.click(screen.getByRole("button", { name: "Salvar" }))

    await waitFor(() => expect(avisos).toHaveBeenCalledWith("Acesso negado."))
    expect(campo()).toBeInTheDocument()
  })
})
