import { HttpResponse, http } from "msw"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { NormasDoOrgao } from "@/components/normas/normas-do-orgao"
import { sessaoServidor } from "@/lib/teste/fixtures-api"
import { urlDaApi } from "@/lib/teste/handlers"
import { cleanup, renderizar, screen, userEvent, waitFor } from "@/lib/teste/renderizar"
import { servidor } from "@/lib/teste/servidor-msw"

const toast = vi.fn()
vi.mock("@/components/shared/providers", async (original) => ({
  ...(await original<typeof import("@/components/shared/providers")>()),
  useToast: () => toast,
}))

beforeEach(() => {
  toast.mockReset()
  // A seção nasce recolhida (§220): a âncora a abre.
  window.history.replaceState(null, "", "/configuracoes/orgao#normas")
})

/**
 * Normas do Órgão (ADR-043 do back-end).
 *
 * <p>Todo servidor consulta e baixa; só o coordenador cadastra e altera. E o
 * PDF digitalizado precisa ser apontado, porque a IA não o lê.
 */
const decreto = {
  id: "0b4f1c2e-1111-4222-8333-444455556666",
  kind: "DECREE",
  kindLabel: "Decreto",
  number: "10.210",
  publishedOn: "2025-03-05",
  title: "Regulamenta a Lei nº 14.133/2021 no âmbito do Município",
  notes: null,
  status: "IN_FORCE",
  revokedAt: null,
  revocationNote: null,
  currentFile: {
    version: 2,
    fileName: "decreto-10210.pdf",
    mediaType: "application/pdf",
    byteSize: 204_800,
    sha256: "a".repeat(64),
    textAvailable: true,
    textCharacters: 12_000,
    uploadedAt: "2026-10-13T12:00:00Z",
    current: true,
  },
  createdAt: "2026-10-13T12:00:00Z",
  updatedAt: "2026-10-13T12:00:00Z",
  version: 3,
}

function comPerfil(perfil: "SERVIDOR" | "COORDENADOR") {
  servidor.use(
    http.get(`${urlDaApi}/me`, () =>
      HttpResponse.json({ ...sessaoServidor, user: { ...sessaoServidor.user, profileAccess: perfil } }),
    ),
  )
}

function comNormas(normas: unknown[]) {
  servidor.use(http.get(`${urlDaApi}/regulations`, () => HttpResponse.json(normas)))
}

const abrirAcoes = async () => userEvent.click(await screen.findByRole("button", { name: /^Ações de Decreto nº 10.210/ }))

describe("normas do órgão", () => {
  it("o servidor vê a norma e baixa, mas não cadastra nem altera", async () => {
    comPerfil("SERVIDOR")
    comNormas([decreto])
    renderizar(<NormasDoOrgao />)

    expect(await screen.findByRole("heading", { name: "Decreto nº 10.210, de 05/03/2025" })).toBeInTheDocument()
    expect(screen.getByText("Vigente")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Baixar decreto-10210.pdf" })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: /Versões anteriores \(1\)/ })).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: /Nova Norma/ })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: /^Ações de/ })).not.toBeInTheDocument()
  })

  it("o coordenador tem o cadastro e as ações sobre cada norma", async () => {
    comPerfil("COORDENADOR")
    comNormas([decreto])
    renderizar(<NormasDoOrgao />)

    await abrirAcoes()
    expect(screen.getByRole("button", { name: "Revogar" })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Editar dados" })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Trocar arquivo" })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: /Nova Norma/ })).toBeInTheDocument()
  })

  it("aponta o PDF digitalizado, que a IA não vai conseguir ler", async () => {
    comPerfil("COORDENADOR")
    comNormas([{ ...decreto, currentFile: { ...decreto.currentFile, textAvailable: false, textCharacters: 0 } }])
    renderizar(<NormasDoOrgao />)

    expect(await screen.findByText(/Arquivo sem texto legível: a IA não consegue ler\./)).toBeInTheDocument()
    expect(screen.getByText(/Envie uma versão com texto/)).toBeInTheDocument()
  })

  it("a revogada continua listada, com a observação", async () => {
    comPerfil("SERVIDOR")
    comNormas([
      { ...decreto, status: "REVOKED", revokedAt: "2026-10-10T12:00:00Z", revocationNote: "Revogada pelo Decreto 11.002/2026" },
    ])
    renderizar(<NormasDoOrgao />)

    expect(await screen.findByText("Revogada")).toBeInTheDocument()
    expect(screen.getByText(/Revogada pelo Decreto 11.002\/2026/)).toBeInTheDocument()
    expect(screen.getByText(/0 vigentes/)).toBeInTheDocument()
  })

  it("sem norma, diz a quem cabe cadastrar", async () => {
    comPerfil("SERVIDOR")
    comNormas([])
    renderizar(<NormasDoOrgao />)

    expect(await screen.findByText(/Quem cadastra é o coordenador do órgão/)).toBeInTheDocument()
  })

  it("o cadastro não envia sem ementa nem arquivo, e diz o que falta", async () => {
    comPerfil("COORDENADOR")
    comNormas([])
    renderizar(<NormasDoOrgao />)

    await userEvent.click(await screen.findByRole("button", { name: /Nova Norma/ }))
    await userEvent.click(screen.getByRole("button", { name: "Cadastrar Norma" }))

    expect(screen.getByText("Informe a ementa ou o assunto da norma.")).toBeInTheDocument()
    expect(screen.getByText(/Anexe o arquivo da norma/)).toBeInTheDocument()
  })

  it("a norma nova pode substituir uma vigente: a substituída vai junto, e a revogada não aparece (ADR-100)", async () => {
    comPerfil("COORDENADOR")
    const revogada = { ...decreto, id: "0b4f1c2e-2222-4222-8333-444455556666", number: "8.000", status: "REVOKED" }
    comNormas([decreto, revogada])
    let dados: Record<string, unknown> | undefined
    servidor.use(
      http.post(`${urlDaApi}/regulations`, async ({ request }) => {
        dados = JSON.parse(await ((await request.formData()).get("dados") as Blob).text())
        return HttpResponse.json({ ...decreto, number: "11.002" }, { status: 201 })
      }),
    )
    renderizar(<NormasDoOrgao />)

    await userEvent.click(await screen.findByRole("button", { name: /Nova Norma/ }))
    await userEvent.type(screen.getByPlaceholderText("Ex.: 10.210/2025"), "11.002")
    await userEvent.type(screen.getByPlaceholderText(/Regulamenta a Lei nº 14.133\/2021 no âmbito/), "Novo regulamento")
    await userEvent.upload(
      screen.getByLabelText(/Clique para selecionar a norma/),
      new File(["Art. 1º"], "decreto.txt", { type: "text/plain" }),
    )
    expect(screen.queryByText(/A substituída é revogada, e os documentos que a citam recebem aviso\./)).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Norma que esta substitui" }))
    expect(screen.queryByRole("option", { name: /Decreto nº 8.000/ })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole("option", { name: "Decreto nº 10.210, de 05/03/2025" }))
    expect(
      screen.getByText("A substituída é revogada, e os documentos que a citam recebem aviso."),
    ).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Cadastrar Norma" }))

    await waitFor(() => expect(toast).toHaveBeenCalledWith("Norma cadastrada. A norma substituída foi revogada."))
    expect(dados).toMatchObject({ number: "11.002", replaces: decreto.id })
  })

  it("sem norma vigente, o cadastro não oferece o que substituir; Nenhuma não manda substituição", async () => {
    comPerfil("COORDENADOR")
    comNormas([])
    renderizar(<NormasDoOrgao />)
    await userEvent.click(await screen.findByRole("button", { name: /Nova Norma/ }))
    expect(screen.queryByRole("button", { name: "Norma que esta substitui" })).not.toBeInTheDocument()
  })

  it("na jurisprudência, o número se escreve como o tribunal escreve", async () => {
    comPerfil("COORDENADOR")
    comNormas([])
    renderizar(<NormasDoOrgao />)

    await userEvent.click(await screen.findByRole("button", { name: /Nova Norma/ }))
    expect(screen.queryByText(/Como o tribunal escreve/)).not.toBeInTheDocument()
    expect(screen.getByPlaceholderText("Ex.: 10.210/2025")).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Espécie da norma" }))
    await userEvent.click(screen.getByRole("option", { name: "Jurisprudência" }))

    expect(screen.getByText("Como o tribunal escreve; é assim que a norma é citada.")).toBeInTheDocument()
    expect(screen.getByPlaceholderText("Ex.: Acórdão 1.234/2024-TCU-Plenário")).toBeInTheDocument()
  })

  it("cadastrar a Lei 14.133 avisa que ela já vem com a plataforma, sem impedir", async () => {
    comPerfil("COORDENADOR")
    comNormas([])
    renderizar(<NormasDoOrgao />)

    await userEvent.click(await screen.findByRole("button", { name: /Nova Norma/ }))
    await userEvent.type(screen.getByPlaceholderText("Ex.: 10.210/2025"), "14.133/2021")
    expect(screen.queryByText(/já vem com a plataforma/)).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Espécie da norma" }))
    await userEvent.click(screen.getByRole("option", { name: "Lei" }))

    expect(
      screen.getByText("A Lei nº 14.133/2021 já vem com a plataforma: não precisa cadastrá-la."),
    ).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Cadastrar Norma" })).toBeEnabled()
  })

  it("ao lado da contagem, a dica diz que a Lei 14.133 já está no sistema, com ou sem norma cadastrada (§163)", async () => {
    comPerfil("COORDENADOR")
    comNormas([decreto])
    renderizar(<NormasDoOrgao />)
    // A contagem do acervo é só das normas do órgão.
    expect(await screen.findByText(/1 norma · 1 vigente/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Lei 14.133 já incluída" }))
    expect(await screen.findByRole("article", { name: "Lei nº 14.133, de 1º de abril de 2021" })).toBeInTheDocument()
    cleanup()

    comNormas([])
    renderizar(<NormasDoOrgao />)
    expect(await screen.findByText(/Nenhuma norma própria cadastrada/)).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Lei 14.133 já incluída" })).toBeInTheDocument()
  })

  it("as revogadas ficam atrás de um clique, contadas; a com texto não salvo já volta à vista (§163)", async () => {
    comPerfil("COORDENADOR")
    const revogada = {
      ...decreto,
      id: "0b4f1c2e-2222-4222-8333-444455556666",
      number: "8.000",
      status: "REVOKED",
      revokedAt: "2026-10-10T12:00:00Z",
    }
    comNormas([decreto, revogada])
    renderizar(<NormasDoOrgao />)
    const mostrar = await screen.findByRole("button", { name: "Mostrar 1 revogada" })
    expect(screen.queryByRole("heading", { name: /8\.000/ })).not.toBeInTheDocument()
    await userEvent.click(mostrar)
    expect(screen.getByRole("heading", { name: /8\.000/ })).toBeInTheDocument()

    await userEvent.click(screen.getByRole("button", { name: /^Ações de Decreto nº 8.000/ }))
    expect(screen.getByRole("button", { name: "Desfazer revogação" })).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Excluir" }))
    await userEvent.type(screen.getByRole("textbox", { name: "Motivo da exclusão" }), "Cadastro repetido")
    cleanup()

    renderizar(<NormasDoOrgao />)
    await waitFor(() =>
      expect(screen.getByRole("textbox", { name: "Motivo da exclusão" })).toHaveValue("Cadastro repetido"),
    )
    await userEvent.click(screen.getByRole("button", { name: "Cancelar" }))
    await userEvent.click(screen.getByRole("button", { name: "Ocultar 1 revogada" }))
    expect(screen.queryByRole("heading", { name: /8\.000/ })).not.toBeInTheDocument()
  })

  it("o acórdão aparece no acervo citado pelo número", async () => {
    comPerfil("SERVIDOR")
    comNormas([
      { ...decreto, kind: "JURISPRUDENCE", kindLabel: "Jurisprudência", number: "Acórdão 1.234/2024-TCU-Plenário", publishedOn: "2024-06-19" },
    ])
    renderizar(<NormasDoOrgao />)

    expect(await screen.findByRole("heading", { name: "Acórdão 1.234/2024-TCU-Plenário, de 19/06/2024" })).toBeInTheDocument()
  })

  it("a norma digitada e não cadastrada volta com o formulário aberto; cancelar a tira da aba (decisão 150)", async () => {
    comPerfil("COORDENADOR")
    comNormas([])
    renderizar(<NormasDoOrgao />)
    await userEvent.click(await screen.findByRole("button", { name: /Nova Norma/ }))
    await userEvent.type(screen.getByRole("textbox", { name: /Ementa ou assunto/ }), "Regulamenta a dispensa")
    cleanup()

    renderizar(<NormasDoOrgao />)
    await waitFor(() =>
      expect(screen.getByRole("textbox", { name: /Ementa ou assunto/ })).toHaveValue("Regulamenta a dispensa"),
    )
    expect(screen.getByText("Recuperamos o que você não salvou.")).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Cancelar" }))
    expect(window.sessionStorage.getItem("geradocs:rascunho:norma-nova")).toBeNull()
  })

  it("o servidor sem cadastro não vê o formulário reaberto pelo rascunho", async () => {
    window.sessionStorage.setItem(
      "geradocs:rascunho:norma-nova",
      JSON.stringify({ base: "{}", valores: { dados: {}, substitui: "" } }),
    )
    comPerfil("SERVIDOR")
    comNormas([decreto])
    renderizar(<NormasDoOrgao />)
    expect(await screen.findByText(decreto.title)).toBeInTheDocument()
    expect(screen.queryByRole("textbox", { name: /Ementa ou assunto/ })).not.toBeInTheDocument()
  })

  it("a correção e a observação da revogação voltam no painel certo (decisão 150)", async () => {
    comPerfil("COORDENADOR")
    comNormas([decreto])
    renderizar(<NormasDoOrgao />)
    await abrirAcoes()
    await userEvent.click(screen.getByRole("button", { name: "Editar dados" }))
    const ementa = screen.getByRole("textbox", { name: /Ementa ou assunto/ })
    await userEvent.clear(ementa)
    await userEvent.type(ementa, "Ementa corrigida")
    cleanup()

    renderizar(<NormasDoOrgao />)
    await waitFor(() =>
      expect(screen.getByRole("textbox", { name: /Ementa ou assunto/ })).toHaveValue("Ementa corrigida"),
    )
    // Cancelar a correção a tira da aba; a revogação tem o rascunho dela.
    await userEvent.click(screen.getByRole("button", { name: "Cancelar" }))
    expect(window.sessionStorage.getItem(`geradocs:rascunho:norma:${decreto.id}:corrigir`)).toBeNull()
    await abrirAcoes()
    await userEvent.click(screen.getByRole("button", { name: "Revogar" }))
    await userEvent.type(screen.getByRole("textbox", { name: "Motivo da revogação" }), "Revogada pelo Decreto 11.002")
    cleanup()

    renderizar(<NormasDoOrgao />)
    await waitFor(() =>
      expect(screen.getByPlaceholderText(/revogada pelo Decreto/)).toHaveValue("Revogada pelo Decreto 11.002"),
    )
    await userEvent.click(screen.getByRole("button", { name: "Cancelar" }))
    expect(window.sessionStorage.getItem(`geradocs:rascunho:norma:${decreto.id}:revogar`)).toBeNull()
  })

  it("excluir exige justificativa e lembra que norma que deixou de valer se revoga", async () => {
    comPerfil("COORDENADOR")
    comNormas([decreto])
    renderizar(<NormasDoOrgao />)

    await abrirAcoes()
    await userEvent.click(screen.getByRole("button", { name: "Excluir" }))
    expect(screen.getByText(/revogue/)).toBeInTheDocument()
    expect(screen.getByRole("textbox", { name: "Motivo da exclusão" })).toHaveValue("")
    await userEvent.click(screen.getByRole("button", { name: "Excluir Norma" }))
    expect(screen.getByText("Explique o motivo em ao menos 10 caracteres.")).toBeInTheDocument()
  })
})
