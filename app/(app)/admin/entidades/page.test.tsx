import { HttpResponse, http } from "msw"
import { describe, expect, it, vi } from "vitest"

import AdminEntidades from "@/app/(app)/admin/entidades/page"
import { sessaoAdmin } from "@/lib/teste/fixtures-api"
import { urlDaApi } from "@/lib/teste/handlers"
import { cleanup, renderizar, screen, userEvent, waitFor, within } from "@/lib/teste/renderizar"
import { servidor } from "@/lib/teste/servidor-msw"

// O toast vive no provider do layout, fora destas telas: confere-se o que foi
// mandado para ele.
const avisos = vi.hoisted(() => vi.fn())
vi.mock("@/components/shared/providers", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/shared/providers")>()),
  useToast: () => avisos,
}))

/**
 * Entidades clientes da plataforma.
 *
 * O que a tela deixou de fazer em 26/08/2026: chamar de "prefeitura" quem pode
 * ser câmara, autarquia ou consórcio; pedir a unidade administrativa, que não
 * aparecia em lugar nenhum do produto; exibir o identificador da entidade; e
 * desativar entidade que ainda tem servidor vinculado.
 */
const ENTIDADE = {
  id: "1b7c8e10-2d3f-4a5b-8c9d-0e1f2a3b4c5d",
  name: "Prefeitura Municipal de Ecoporanga",
  unit: "Administração Central",
  entityType: "PREFEITURA" as const,
  maxUsers: 10,
  activeUsers: 3,
  status: "ACTIVE" as const,
  version: 1,
}

function comEntidades(entidades = [ENTIDADE]) {
  servidor.use(
    http.get(`${urlDaApi}/me`, () => HttpResponse.json(sessaoAdmin)),
    http.get(`${urlDaApi}/organizations`, () => HttpResponse.json(entidades)),
    http.get(`${urlDaApi}/users`, () => HttpResponse.json([])),
  )
}

describe("cadastro de entidades", () => {
  it("o cadastro pede o nome e o tipo, e nada mais", async () => {
    comEntidades()
    renderizar(<AdminEntidades />)

    await userEvent.click(await screen.findByRole("button", { name: /Nova Entidade/ }))

    expect(screen.getByLabelText(/Nome da Entidade/)).toBeInTheDocument()
    expect(screen.getByRole("button", { name: /Tipo da entidade/ })).toBeInTheDocument()
    // Unidade, secretarias, timbre e PCA são configuração de quem opera a
    // entidade; pedi-los aqui seria pedir ao administrador que adivinhasse.
    expect(screen.queryByLabelText(/Unidade/)).not.toBeInTheDocument()
  })

  it("cadastrar manda o nome e o tipo, e nada além disso", async () => {
    comEntidades([])
    let corpo: Record<string, unknown> = {}
    servidor.use(
      http.post(`${urlDaApi}/organizations`, async ({ request }) => {
        corpo = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({
          ...ENTIDADE,
          name: "Câmara Municipal de Ecoporanga",
          entityType: "CAMARA",
          unit: null,
        })
      }),
    )
    renderizar(<AdminEntidades />)
    await screen.findByText(/Nenhuma entidade cadastrada/)

    await userEvent.click(screen.getByRole("button", { name: /Nova Entidade/ }))
    await userEvent.type(
      screen.getByLabelText(/Nome da Entidade/),
      "Câmara Municipal de Ecoporanga",
    )
    await userEvent.click(screen.getByRole("button", { name: /Tipo da entidade/ }))
    await userEvent.click(screen.getByRole("option", { name: "Câmara" }))
    await userEvent.type(screen.getByLabelText(/Limite de Usuários/), "15")
    await userEvent.click(screen.getByRole("button", { name: "Cadastrar" }))

    // Sem `entityType` o servidor grava PREFEITURA: a câmara cadastrada aqui
    // viraria prefeitura no banco, que é o erro que o vocabulário veio desfazer.
    await waitFor(() => expect(corpo.name).toBe("Câmara Municipal de Ecoporanga"))
    expect(corpo.entityType).toBe("CAMARA")
    expect(corpo.maxUsers).toBe(15)
    expect(corpo).not.toHaveProperty("unit")
  })

  it("o tipo gravado aparece na listagem", async () => {
    comEntidades([{ ...ENTIDADE, name: "Câmara Municipal de Vila Velha", entityType: "CAMARA" as unknown as "PREFEITURA" }])
    renderizar(<AdminEntidades />)

    expect(await screen.findByText("Câmara Municipal de Vila Velha")).toBeInTheDocument()
    expect(screen.getByText("Câmara")).toBeInTheDocument()
  })

  it("a tela não chama de prefeitura quem pode ser câmara ou autarquia", async () => {
    comEntidades()
    renderizar(<AdminEntidades />)

    expect(await screen.findByRole("heading", { name: "Entidades" })).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: /Nova Prefeitura/ })).not.toBeInTheDocument()
  })

  it("a listagem não exibe o identificador da entidade", async () => {
    comEntidades()
    renderizar(<AdminEntidades />)

    expect(await screen.findByText("Prefeitura Municipal de Ecoporanga")).toBeInTheDocument()
    // O UUID não é digitado em lugar nenhum do produto; ocupava a linha sem
    // servir a ninguém.
    expect(screen.queryByText(ENTIDADE.id)).not.toBeInTheDocument()
  })
})

describe("desativar entidade", () => {
  const servidora = {
    id: "9f1c1c62-0f1a-4a6e-9a53-2a9f4b7f1a01",
    name: "Maria Costa Andrade",
    cpf: "***.***.***-35",
    email: "maria.costa@ecoporanga.es.gov.br",
    jobTitle: "Servidora de Compras",
    registrationNumber: "MAT-4471",
    appointmentDecree: null,
    profileAccess: "SERVIDOR",
    status: "ACTIVE",
    memberships: [{ organizationId: ENTIDADE.id, departmentId: null, active: true }],
    lastAccessAt: "2026-08-20T14:30:00-03:00",
    version: 1,
  }

  const abrirDesativar = async () => {
    await userEvent.click(await screen.findByRole("button", { name: `Ações de ${ENTIDADE.name}` }))
    await userEvent.click(screen.getByRole("button", { name: "Desativar" }))
  }

  it("entidade com servidor vinculado não é desativada: diz quantos há e leva a Servidores", async () => {
    comEntidades()
    servidor.use(http.get(`${urlDaApi}/users`, () => HttpResponse.json([servidora])))
    renderizar(<AdminEntidades />)
    await abrirDesativar()

    // Desativá-la deixava os servidores apontando para uma entidade fora da
    // listagem, e os processos daquele órgão sem dono.
    expect(await screen.findByText(/Há 1 servidor vinculado\. Desative-os antes/)).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Abrir Servidores" })).toHaveAttribute("href", "/admin/servidores")
    expect(screen.queryByRole("button", { name: "Desativar" })).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole("button", { name: "Fechar" }))
    expect(screen.queryByText(/servidor vinculado/)).not.toBeInTheDocument()
  })

  it("com mais de um vinculado, conta no plural", async () => {
    comEntidades()
    servidor.use(http.get(`${urlDaApi}/users`, () => HttpResponse.json([servidora, { ...servidora, id: "outra" }])))
    renderizar(<AdminEntidades />)
    await abrirDesativar()

    expect(await screen.findByText(/Há 2 servidores vinculados\./)).toBeInTheDocument()
  })

  it("entidade sem ninguém vinculado só é desativada depois de confirmar", async () => {
    comEntidades()
    const desativadas: string[] = []
    servidor.use(
      http.get(`${urlDaApi}/organizations/:id`, () => HttpResponse.json(ENTIDADE)),
      http.post(`${urlDaApi}/organizations/:id/deactivate`, ({ params }) => {
        desativadas.push(String(params.id))
        return new HttpResponse(null, { status: 204 })
      }),
    )
    renderizar(<AdminEntidades />)

    await abrirDesativar()
    await userEvent.click(screen.getByRole("button", { name: "Manter" }))
    expect(desativadas).toEqual([])

    await abrirDesativar()
    await userEvent.click(screen.getByRole("button", { name: "Desativar" }))
    await waitFor(() => expect(desativadas).toEqual([ENTIDADE.id]))
    await waitFor(() => expect(avisos).toHaveBeenCalledWith("Prefeitura Municipal de Ecoporanga desativada."))
  })

  it("a recusa do servidor ao desativar aparece para quem tentou", async () => {
    comEntidades()
    servidor.use(
      http.get(`${urlDaApi}/organizations/:id`, () => HttpResponse.json(ENTIDADE)),
      http.post(`${urlDaApi}/organizations/:id/deactivate`, () =>
        HttpResponse.json({ detail: "A entidade tem usuários ativos." }, { status: 409 }),
      ),
    )
    renderizar(<AdminEntidades />)
    await abrirDesativar()
    await userEvent.click(screen.getByRole("button", { name: "Desativar" }))

    await waitFor(() => expect(avisos).toHaveBeenCalledWith("A entidade tem usuários ativos."))
  })

  it("só autarquia e fundação podem ser qualificadas como agência executiva", async () => {
    comEntidades([])
    let enviado: Record<string, unknown> | null = null
    servidor.use(
      http.post(`${urlDaApi}/organizations`, async ({ request }) => {
        enviado = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ ...ENTIDADE, id: "nova" }, { status: 201 })
      }),
    )
    renderizar(<AdminEntidades />)

    await userEvent.click(await screen.findByRole("button", { name: /Nova Entidade/ }))
    await userEvent.type(screen.getByLabelText(/Nome da Entidade/), "Instituto de Previdência")

    // Prefeitura não entra no Art. 75, § 2º de jeito nenhum, e o consórcio já
    // dobra pelo próprio tipo: perguntar ali seria oferecer escolha sem efeito.
    expect(
      screen.queryByLabelText("Qualificada como agência executiva"),
    ).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole("button", { name: "Tipo da entidade" }))
    await userEvent.click(await screen.findByRole("option", { name: /Autarquia/ }))
    await userEvent.click(screen.getByLabelText("Qualificada como agência executiva"))
    await userEvent.type(screen.getByLabelText(/Limite de Usuários/), "8")
    await userEvent.click(screen.getByRole("button", { name: "Cadastrar" }))

    await waitFor(() => expect(enviado).not.toBeNull())
    expect(enviado!.executiveAgency).toBe(true)
  })
})

/** O plano da entidade: quantos usuários ela pode ter ativos (ADR-060 do back-end). */
describe("limite de usuários da entidade", () => {
  it("o cadastro só habilita com o limite preenchido, de 1 a 999", async () => {
    comEntidades([])
    renderizar(<AdminEntidades />)

    await userEvent.click(await screen.findByRole("button", { name: /Nova Entidade/ }))
    await userEvent.type(screen.getByLabelText(/Nome da Entidade/), "Prefeitura de Vila Velha")
    const cadastrar = screen.getByRole("button", { name: "Cadastrar" })
    expect(cadastrar).toBeDisabled()

    const limite = screen.getByLabelText(/Limite de Usuários/)
    await userEvent.type(limite, "0")
    expect(screen.getByText("O limite deve estar entre 1 e 999.")).toBeInTheDocument()
    expect(cadastrar).toBeDisabled()

    // Só dígitos, e no máximo três: "1000" não chega a ser digitado.
    await userEvent.clear(limite)
    await userEvent.type(limite, "1a000")
    expect(limite).toHaveValue("100")
    expect(cadastrar).toBeEnabled()
  })

  it("cada entidade mostra quantos usuários ocupam vaga e o limite do plano", async () => {
    comEntidades([ENTIDADE, { ...ENTIDADE, id: "lotada", name: "Câmara Lotada", maxUsers: 3, activeUsers: 3 }])
    renderizar(<AdminEntidades />)

    expect(await screen.findByText("2 entidades")).toBeInTheDocument()
    const ficha = within(screen.getByRole("article", { name: ENTIDADE.name }))
    for (const dado of ["Usuários do plano", "Teto mensal de IA", "Aproveitamento da IA", "Documentos de fora"]) {
      expect(ficha.getByText(dado)).toBeInTheDocument()
    }
    expect(ficha.getByText("3 de 10")).toBeInTheDocument()
    expect(screen.getByText("3 de 3")).toBeInTheDocument()
    // Só a lotada leva a marca.
    expect(screen.getAllByText("Limite atingido")).toHaveLength(1)
  })

  it("Editar abre a ficha no lugar da linha, e Cancelar a devolve", async () => {
    comEntidades()
    renderizar(<AdminEntidades />)

    await userEvent.click(await screen.findByRole("button", { name: "Editar" }))
    expect(await screen.findByRole("form", { name: `Editar ${ENTIDADE.name}` })).toBeInTheDocument()
    expect(screen.queryByRole("article")).not.toBeInTheDocument()

    await userEvent.click(await screen.findByRole("button", { name: "Cancelar" }))
    expect(screen.getByRole("article", { name: ENTIDADE.name })).toBeInTheDocument()
  })

  it("a entidade digitada volta aberta depois de atualizar; fechar pelo botão a tira da aba (decisão 150)", async () => {
    comEntidades([])
    renderizar(<AdminEntidades />)
    await screen.findByText(/Nenhuma entidade cadastrada/)
    await userEvent.click(screen.getByRole("button", { name: /Nova Entidade/ }))
    await userEvent.type(screen.getByLabelText(/Nome da Entidade/), "Câmara Municipal")
    await userEvent.click(screen.getByRole("button", { name: /Tipo da entidade/ }))
    await userEvent.click(screen.getByRole("option", { name: "Câmara" }))
    cleanup()

    renderizar(<AdminEntidades />)
    await waitFor(() => expect(screen.getByLabelText(/Nome da Entidade/)).toHaveValue("Câmara Municipal"))
    expect(screen.getByRole("button", { name: /Tipo da entidade/ })).toHaveTextContent("Câmara")
    expect(screen.getByText("Recuperamos o que você digitou aqui e não salvou.")).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: /Nova Entidade/ }))
    expect(screen.queryByLabelText(/Nome da Entidade/)).not.toBeInTheDocument()
    expect(window.sessionStorage.getItem("geradocs:rascunho:entidade-nova")).toBeNull()
  })

  it("a edição digitada volta aberta depois de atualizar; cancelar a tira da aba", async () => {
    comEntidades()
    renderizar(<AdminEntidades />)
    await userEvent.click(await screen.findByRole("button", { name: "Editar" }))
    const limite = await screen.findByLabelText(/Limite de Usuários/)
    await userEvent.clear(limite)
    await userEvent.type(limite, "25")
    cleanup()

    renderizar(<AdminEntidades />)
    await waitFor(() => expect(screen.getByLabelText(/Limite de Usuários/)).toHaveValue("25"))
    expect(screen.getByText("Recuperamos o que você digitou aqui e não salvou.")).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Cancelar" }))
    expect(window.sessionStorage.getItem(`geradocs:rascunho:entidade:${ENTIDADE.id}`)).toBeNull()
  })
})
