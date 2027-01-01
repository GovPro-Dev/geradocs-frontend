import { HttpResponse, http } from "msw"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { TimbreDoOrgao as Timbre } from "@/components/configuracoes/timbre-do-orgao"
import { sessaoServidor } from "@/lib/teste/fixtures-api"
import { urlDaApi } from "@/lib/teste/handlers"
import { cleanup, fireEvent, renderizar, screen, userEvent, waitFor } from "@/lib/teste/renderizar"
import { servidor } from "@/lib/teste/servidor-msw"

/**
 * Timbragem do órgão — brasão, cabeçalho e rodapé (ADR-026).
 *
 * Antes de 25/08/2026 esta tela "salvava" tudo isso num objeto em memória: a
 * entidade configurava, recarregava e sumia — e nenhum documento saía com
 * aquilo. Agora vai ao servidor, e é o que sai impresso.
 *
 * Desde 26/08/2026 é uma rota só, e não duas abas de `/configuracoes`: brasão,
 * cabeçalho e rodapé saem na mesma folha, e a prévia mostra a folha inteira.
 */
beforeEach(() => {
  // A seção nasce recolhida (§220): a âncora a abre.
  window.history.replaceState(null, "", "/configuracoes/orgao#timbre")
  Object.assign(URL, {
    createObjectURL: vi.fn(() => "blob:brasao"),
    revokeObjectURL: vi.fn(),
  })
})

function comTimbre(timbre: {
  hasLogo?: boolean
  headerText?: string
  footerText?: string
  version?: number
}) {
  servidor.use(
    http.get(`${urlDaApi}/me`, () =>
      HttpResponse.json({
        ...sessaoServidor,
        user: { ...sessaoServidor.user, profileAccess: "COORDENADOR" },
      }),
    ),
    http.get(`${urlDaApi}/organizations/:id/letterhead`, () => HttpResponse.json(timbre)),
    http.get(`${urlDaApi}/organizations/:id/letterhead/logo`, () =>
      timbre.hasLogo
        ? HttpResponse.arrayBuffer(new Uint8Array([1, 2]).buffer, {
            headers: { "Content-Type": "image/png" },
          })
        : new HttpResponse(null, { status: 404 }),
    ),
  )
}

describe("timbre do órgão", () => {
  it("o cabeçalho e o rodapé vêm do servidor, não de um padrão inventado", async () => {
    comTimbre({ headerText: "PREFEITURA DE ECOPORANGA", footerText: "Rua Principal, 100" })
    renderizar(<Timbre />)

    expect(await screen.findByDisplayValue("PREFEITURA DE ECOPORANGA")).toBeInTheDocument()
    expect(screen.getByDisplayValue("Rua Principal, 100")).toBeInTheDocument()
  })

  it("salvar manda os textos ao servidor", async () => {
    comTimbre({ headerText: "Antigo", footerText: "" })
    let corpo: Record<string, unknown> = {}
    servidor.use(
      http.put(`${urlDaApi}/organizations/:id/letterhead`, async ({ request }) => {
        corpo = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ hasLogo: false, headerText: "Novo", footerText: "", version: 2 })
      }),
    )
    renderizar(<Timbre />)
    const campo = await screen.findByRole("textbox", { name: "Cabeçalho dos Documentos" })
    expect(campo).toHaveValue("Antigo")
    expect(screen.getByRole("textbox", { name: "Rodapé dos Documentos" })).toHaveValue("")

    // Sem mudança, não há o que salvar, e o botão diz isso (§163).
    const salvar = screen.getByRole("button", { name: /Salvar Cabeçalho e Rodapé/ })
    expect(salvar).toBeDisabled()
    expect(salvar).toHaveAccessibleDescription("Nada mudou desde o último salvamento.")

    await userEvent.clear(campo)
    await userEvent.type(campo, "{{{{processso}")
    expect(salvar).toHaveAccessibleDescription("Corrija o cabeçalho ou o rodapé para salvar.")
    await userEvent.clear(campo)
    await userEvent.type(campo, "Novo")
    expect(salvar).toBeEnabled()
    await userEvent.click(screen.getByRole("button", { name: /Salvar Cabeçalho e Rodapé/ }))

    await waitFor(() => expect(corpo.headerText).toBe("Novo"))
    await waitFor(() =>
      expect(Object.keys(window.sessionStorage).filter((chave) => chave.includes("rascunho:timbre"))).toEqual([]),
    )
  })

  it("o cabeçalho digitado e não salvo volta depois de atualizar; descartar volta ao salvo (decisão 150)", async () => {
    comTimbre({ headerText: "Antigo", footerText: "Rua A", version: 1 })
    renderizar(<Timbre />)
    const campo = await screen.findByDisplayValue("Antigo")
    await userEvent.type(campo, " e revisado")
    cleanup()

    renderizar(<Timbre />)
    expect(await screen.findByDisplayValue("Antigo e revisado")).toBeInTheDocument()
    expect(screen.getByText("Recuperamos o que você digitou aqui e não salvou.")).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Descartar o recuperado" }))
    expect(screen.getByDisplayValue("Antigo")).toBeInTheDocument()
    expect(Object.keys(window.sessionStorage).filter((chave) => chave.includes("rascunho:timbre"))).toEqual([])
  })

  it("o brasão sobe ao servidor em vez de virar data URL na tela", async () => {
    comTimbre({ hasLogo: false })
    let enviou = false
    servidor.use(
      http.put(`${urlDaApi}/organizations/:id/letterhead/logo`, () => {
        enviou = true
        return HttpResponse.json({ hasLogo: true, headerText: "", footerText: "", version: 2 })
      }),
    )
    renderizar(<Timbre />)

    await userEvent.upload(
      await screen.findByLabelText(/Escolher o brasão/),
      new File([new Uint8Array([137, 80])], "brasao.png", { type: "image/png" }),
    )

    await waitFor(() => expect(enviou).toBe(true))
  })

  it("recusa brasão acima de 512 KB antes de gastar a subida", async () => {
    comTimbre({ hasLogo: false })
    let enviou = false
    servidor.use(
      http.put(`${urlDaApi}/organizations/:id/letterhead/logo`, () => {
        enviou = true
        return HttpResponse.json({ hasLogo: true, headerText: "", footerText: "", version: 2 })
      }),
    )
    renderizar(<Timbre />)

    await userEvent.upload(
      await screen.findByLabelText(/Escolher o brasão/),
      new File([new Uint8Array(512 * 1024 + 1)], "grande.png", { type: "image/png" }),
    )

    await waitFor(() => expect(enviou).toBe(false))
  })

  it("o brasão solto na área sobe; o que não é PNG nem JPEG é recusado antes da subida", async () => {
    comTimbre({ hasLogo: false })
    const enviados: string[] = []
    servidor.use(
      http.put(`${urlDaApi}/organizations/:id/letterhead/logo`, async ({ request }) => {
        const arquivo = (await request.formData()).get("file")
        enviados.push(arquivo instanceof File ? arquivo.name : "?")
        return HttpResponse.json({ hasLogo: true, headerText: "", footerText: "", version: 2 })
      }),
    )
    renderizar(<Timbre />)
    const area = (await screen.findByText("Clique para selecionar ou arraste o brasão")).closest("label")!
    expect(screen.getByText("PNG, JPG, JPEG")).toBeInTheDocument()

    fireEvent.drop(area, {
      dataTransfer: { files: [new File(["%PDF"], "brasao.pdf", { type: "application/pdf" })] },
    })
    fireEvent.drop(area, {
      dataTransfer: { files: [new File([new Uint8Array([137, 80])], "brasao.png", { type: "image/png" })] },
    })

    await waitFor(() => expect(enviados).toEqual(["brasao.png"]))
  })

  it("quem já tem brasão pode substituí-lo ou removê-lo", async () => {
    comTimbre({ hasLogo: true })
    renderizar(<Timbre />)

    expect(await screen.findByRole("button", { name: "Substituir" })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Substituir" })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Remover" })).toBeInTheDocument()
  })

  it("não há mais interruptor de 'documentos timbrados'", async () => {
    comTimbre({ hasLogo: true, headerText: "ENTIDADE" })
    renderizar(<Timbre />)

    await screen.findByRole("button", { name: "Substituir" })

    // Órgão sem timbre gera documento sem timbre: um interruptor que não
    // desligava nada era ele próprio configuração inventada.
    expect(screen.queryByText(/Documentos timbrados ativados/)).not.toBeInTheDocument()
  })

  it("a tela não pede mais para trocar de aba para ver o efeito do que se digita", async () => {
    comTimbre({ hasLogo: true, headerText: "PREFEITURA DE ECOPORANGA", footerText: "Rua Principal" })
    renderizar(<Timbre />)

    // Brasão, cabeçalho, rodapé e prévia convivem na mesma rota.
    expect(await screen.findByRole("button", { name: "Substituir" })).toBeInTheDocument()
    expect(screen.getByDisplayValue("PREFEITURA DE ECOPORANGA")).toBeInTheDocument()
    expect(screen.getByText("Pré-visualização do Documento")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Cabeçalho e Rodapé" })).not.toBeInTheDocument()
  })

  it("a prévia mostra o cabeçalho inteiro, e as variáveis ficam na dica (§163)", async () => {
    comTimbre({ headerText: "PREFEITURA MUNICIPAL DE {secretaria}", footerText: "" })
    renderizar(<Timbre />)

    expect(await screen.findByText("PREFEITURA MUNICIPAL DE Secretaria de Administração")).not.toHaveClass("truncate")
    expect(screen.queryByText("secretaria requisitante")).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Variáveis" }))
    expect(screen.getByText("{secretaria}")).toBeInTheDocument()
    expect(screen.getByText("secretaria requisitante")).toBeInTheDocument()
  })
})
