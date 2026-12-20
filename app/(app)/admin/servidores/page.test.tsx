import { HttpResponse, http } from "msw"
import { describe, expect, it } from "vitest"

import AdminServidores from "@/app/(app)/admin/servidores/page"
import { urlDaApi } from "@/lib/teste/handlers"
import { cleanup, renderizar, screen, userEvent, waitFor, porTextoInteiro } from "@/lib/teste/renderizar"
import { servidor } from "@/lib/teste/servidor-msw"
import { PERFIL_ACESSO_LABEL } from "@/lib/types"

/**
 * Cadastro de servidores pelo administrador da plataforma.
 *
 * O caso que originou estes testes: cadastrar gravava o servidor e **não
 * mostrava a senha**. O banner era montado dentro do painel de cadastro, e o
 * mesmo `onSuccess` que o preenchia fechava o painel — ele nascia desmontado. O
 * cadastro ficava no banco sem que ninguém pudesse acessá-lo.
 */
const ENTIDADE = "1b7c8e10-2d3f-4a5b-8c9d-0e1f2a3b4c5d"
const SORTEADA = "aBcD3fGh4JkLmN5p"

const servidora = {
  id: "9f1c1c62-0f1a-4a6e-9a53-2a9f4b7f1a01",
  name: "Maria Costa Andrade",
  cpf: "***.***.***-35",
  email: "maria.costa@ecoporanga.es.gov.br",
  jobTitle: "Servidora de Compras",
  registrationNumber: "MAT-4471",
  appointmentDecree: "Decreto 1.234/2026",
  profileAccess: "SERVIDOR" as const,
  status: "ACTIVE" as const,
  memberships: [{ organizationId: ENTIDADE, departmentId: null, active: true }],
  lastAccessAt: "2026-08-20T14:30:00-03:00",
  version: 5,
}

function comCadastro(usuarios: unknown[] = [servidora]) {
  servidor.use(
    http.get(`${urlDaApi}/organizations`, () =>
      HttpResponse.json([
        {
          id: ENTIDADE,
          name: "Prefeitura Municipal de Ecoporanga",
          unit: "Administração Central",
          status: "ACTIVE",
          version: 1,
        },
      ]),
    ),
    http.get(`${urlDaApi}/organizations/:id/departments`, () => HttpResponse.json([])),
    http.get(`${urlDaApi}/users`, () => HttpResponse.json(usuarios)),
    // Sem foto: a listagem cai para as iniciais.
    http.get(`${urlDaApi}/users/:id/avatar`, () => new HttpResponse(null, { status: 404 })),
  )
}

async function preencherCadastro() {
  await userEvent.click(screen.getByRole("button", { name: /Novo Servidor/ }))
  await userEvent.type(screen.getByLabelText(/Nome Completo/), "Maria Costa Andrade")
  await userEvent.type(screen.getByLabelText(/^CPF/), "11144477735")
  await userEvent.type(screen.getByLabelText(/E-mail/), "maria.costa@ecoporanga.es.gov.br")
  // O Dropdown do DS não é `<select>`: abre uma listbox de botões. E a lista de
  // entidades chega do servidor — escolher antes dela seria escolher de um
  // seletor que só tem "Selecione a entidade...".
  await userEvent.click(screen.getByRole("button", { name: /^Entidade/ }))
  await userEvent.click(
    await screen.findByRole("option", { name: "Prefeitura Municipal de Ecoporanga" }),
  )
}

describe("cadastro de servidores", () => {
  it("a senha sorteada continua na tela depois que o painel de cadastro fecha", async () => {
    comCadastro([])
    servidor.use(
      http.post(`${urlDaApi}/users`, () =>
        HttpResponse.json({ ...servidora, provisionalPassword: SORTEADA }),
      ),
    )
    renderizar(<AdminServidores />)
    await screen.findByText(/Nenhum servidor cadastrado/)

    await preencherCadastro()
    await userEvent.click(screen.getByRole("button", { name: "Cadastrar" }))

    // O painel fecha — e é justamente aí que a senha precisa sobreviver.
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Cadastrar" })).not.toBeInTheDocument(),
    )
    expect(screen.getByText(porTextoInteiro(SORTEADA))).toBeInTheDocument()
    expect(screen.getByText(/Credenciais de Primeiro Acesso/)).toBeInTheDocument()
    expect(window.sessionStorage.getItem("geradocs:rascunho:servidor-novo:admin")).toBeNull()
  })

  it("o cadastro digitado volta aberto depois de atualizar, sem o CPF; fechar pelo botão o tira da aba (decisão 150)", async () => {
    comCadastro([])
    renderizar(<AdminServidores />)
    await screen.findByText(/Nenhum servidor cadastrado/)
    await preencherCadastro()
    const guardado = window.sessionStorage.getItem("geradocs:rascunho:servidor-novo:admin")
    expect(guardado).toContain("Maria Costa Andrade")
    expect(guardado).not.toContain("111")
    cleanup()

    renderizar(<AdminServidores />)
    await waitFor(() => expect(screen.getByLabelText(/Nome Completo/)).toHaveValue("Maria Costa Andrade"))
    expect(screen.getByLabelText(/^CPF/)).toHaveValue("")
    expect((screen.getByLabelText(/E-mail/) as HTMLInputElement).value).toMatch(/^maria\.costa@/)
    expect(screen.getByText("Recuperamos o que você digitou aqui e não salvou.")).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: /Novo Servidor/ }))
    expect(screen.queryByLabelText(/Nome Completo/)).not.toBeInTheDocument()
    expect(window.sessionStorage.getItem("geradocs:rascunho:servidor-novo:admin")).toBeNull()
  })

  it("a chave de acesso vem junto da senha, e não mascarada", async () => {
    comCadastro([])
    servidor.use(
      http.post(`${urlDaApi}/users`, () =>
        HttpResponse.json({ ...servidora, provisionalPassword: SORTEADA }),
      ),
    )
    renderizar(<AdminServidores />)
    await screen.findByText(/Nenhum servidor cadastrado/)

    await preencherCadastro()
    await userEvent.click(screen.getByRole("button", { name: "Cadastrar" }))

    // O servidor devolve o CPF mascarado de propósito; a chave entregue tem de
    // ser o número que a pessoa vai digitar no login.
    expect(await screen.findByText("111.444.777-35")).toBeInTheDocument()
  })

  it("cadastro sem a senha na resposta avisa em vez de dar tudo certo", async () => {
    comCadastro([])
    servidor.use(http.post(`${urlDaApi}/users`, () => HttpResponse.json(servidora)))
    renderizar(<AdminServidores />)
    await screen.findByText(/Nenhum servidor cadastrado/)

    await preencherCadastro()
    await userEvent.click(screen.getByRole("button", { name: "Cadastrar" }))

    // O cadastro já foi gravado no servidor, mas sem senha não há acesso a
    // entregar: a tela não pode mostrar credenciais que não existem.
    await waitFor(() => expect(screen.queryByText(porTextoInteiro(SORTEADA))).not.toBeInTheDocument())
    expect(screen.queryByText(/Credenciais de Primeiro Acesso/)).not.toBeInTheDocument()
    // E o painel continua aberto, porque o cadastro não foi concluído com êxito.
    expect(screen.getByRole("button", { name: "Cadastrar" })).toBeInTheDocument()
  })
})

describe("ficha do servidor", () => {
  it("abre pela listagem e mostra o cadastro de quem foi escolhido", async () => {
    comCadastro()
    renderizar(<AdminServidores />)

    await userEvent.click(await screen.findByRole("button", { name: /^Maria Costa Andrade/ }))
    // A busca da listagem tem nome: o placeholder some ao digitar.
    expect(screen.getByRole("textbox", { name: "Buscar por nome ou matrícula" })).toBeInTheDocument()

    expect(await screen.findByText("Decreto 1.234/2026")).toBeInTheDocument()
    expect(screen.getByText("maria.costa@ecoporanga.es.gov.br")).toBeInTheDocument()
    // A matrícula aparece na linha da tabela e na ficha: o e-mail e o decreto
    // só existem aqui.
    expect(screen.getByRole("button", { name: /Redefinir senha/ })).toBeInTheDocument()
  })

  it("o CPF só aparece inteiro quando alguém pede, e o pedido vai ao servidor", async () => {
    comCadastro()
    let pediu = 0
    servidor.use(
      http.get(`${urlDaApi}/users/:id/cpf`, () => {
        pediu += 1
        return HttpResponse.json({ cpf: "11144477735" })
      }),
    )
    renderizar(<AdminServidores />)
    await userEvent.click(await screen.findByRole("button", { name: /^Maria Costa Andrade/ }))

    // Abrir a ficha não revela nada: o número inteiro nem chega à tela antes do
    // pedido, e cada pedido vira uma linha de auditoria (ADR-023).
    expect(pediu).toBe(0)
    expect(screen.getAllByText("***.***.***-35").length).toBeGreaterThan(0)

    await userEvent.click(screen.getByRole("button", { name: /Ver o CPF completo de Maria/ }))

    expect(await screen.findByText("111.444.777-35")).toBeInTheDocument()
    expect(pediu).toBe(1)
  })

  it("o botão do CPF tem os dois estados, e ocultar não repete o pedido", async () => {
    comCadastro()
    let pediu = 0
    servidor.use(
      http.get(`${urlDaApi}/users/:id/cpf`, () => {
        pediu += 1
        return HttpResponse.json({ cpf: "11144477735" })
      }),
    )
    renderizar(<AdminServidores />)
    await userEvent.click(await screen.findByRole("button", { name: /^Maria Costa Andrade/ }))

    await userEvent.click(screen.getByRole("button", { name: /Ver o CPF completo de Maria/ }))
    await screen.findByText("111.444.777-35")

    const ocultar = screen.getByRole("button", { name: /Ocultar o CPF de Maria/ })
    expect(ocultar).toHaveAttribute("aria-pressed", "true")
    await userEvent.click(ocultar)

    expect(screen.queryByText("111.444.777-35")).not.toBeInTheDocument()
    const verDeNovo = screen.getByRole("button", { name: /Ver o CPF completo de Maria/ })
    expect(verDeNovo).toHaveAttribute("aria-pressed", "false")

    // Mostrar de novo reaproveita o que já foi revelado: uma revelação, uma
    // linha na trilha.
    await userEvent.click(verDeNovo)
    expect(await screen.findByText("111.444.777-35")).toBeInTheDocument()
    expect(pediu).toBe(1)
  })

  it("fechar a ficha volta a mascarar o CPF", async () => {
    comCadastro()
    servidor.use(
      http.get(`${urlDaApi}/users/:id/cpf`, () => HttpResponse.json({ cpf: "11144477735" })),
    )
    renderizar(<AdminServidores />)
    await userEvent.click(await screen.findByRole("button", { name: /^Maria Costa Andrade/ }))
    await userEvent.click(screen.getByRole("button", { name: /Ver o CPF completo de Maria/ }))
    await screen.findByText("111.444.777-35")

    await userEvent.click(screen.getByRole("button", { name: "Fechar ficha do servidor" }))
    await userEvent.click(screen.getByRole("button", { name: /^Maria Costa Andrade/ }))

    // O número não fica guardado na aplicação depois que a ficha fecha.
    expect(await screen.findByRole("button", { name: /Ver o CPF completo de Maria/ })).toBeInTheDocument()
    expect(screen.queryByText("111.444.777-35")).not.toBeInTheDocument()
  })

  it("recusa do servidor ao revelar o CPF não inventa número nenhum", async () => {
    comCadastro()
    servidor.use(
      http.get(`${urlDaApi}/users/:id/cpf`, () =>
        HttpResponse.json(
          { detail: "Acesso negado.", status: 403 },
          { status: 403, headers: { "Content-Type": "application/problem+json" } },
        ),
      ),
    )
    renderizar(<AdminServidores />)
    await userEvent.click(await screen.findByRole("button", { name: /^Maria Costa Andrade/ }))

    await userEvent.click(screen.getByRole("button", { name: /Ver o CPF completo de Maria/ }))

    await waitFor(() =>
      expect(screen.getByRole("button", { name: /Ver o CPF completo de Maria/ })).toBeEnabled(),
    )
    expect(screen.queryByText("111.444.777-35")).not.toBeInTheDocument()
  })

  it("redefinir senha pede confirmação antes de derrubar o acesso", async () => {
    comCadastro()
    let pediu = false
    servidor.use(
      http.post(`${urlDaApi}/users/:id/password-reset`, () => {
        pediu = true
        return HttpResponse.json({ provisionalPassword: SORTEADA })
      }),
      http.get(`${urlDaApi}/users/:id/cpf`, () => HttpResponse.json({ cpf: "11144477735" })),
    )
    renderizar(<AdminServidores />)
    await userEvent.click(await screen.findByRole("button", { name: /^Maria Costa Andrade/ }))

    await userEvent.click(screen.getByRole("button", { name: /Redefinir senha/ }))

    // A senha atual dela deixa de valer e as sessões caem: não é clique único.
    expect(pediu).toBe(false)
    expect(screen.getByText(/deixa de valer/)).toBeInTheDocument()

    await userEvent.click(screen.getByRole("button", { name: "Redefinir senha" }))

    expect(await screen.findByText(porTextoInteiro(SORTEADA))).toBeInTheDocument()
    expect(screen.getByText(/Senha Redefinida/)).toBeInTheDocument()
    // A chave que acompanha a senha precisa ser digitável no login.
    expect(await screen.findByText("111.444.777-35")).toBeInTheDocument()
  })

  it("se o CPF não vier, a senha ainda aparece — perdê-la seria pior", async () => {
    comCadastro()
    servidor.use(
      http.post(`${urlDaApi}/users/:id/password-reset`, () =>
        HttpResponse.json({ provisionalPassword: SORTEADA }),
      ),
      http.get(`${urlDaApi}/users/:id/cpf`, () => HttpResponse.error()),
    )
    renderizar(<AdminServidores />)
    await userEvent.click(await screen.findByRole("button", { name: /^Maria Costa Andrade/ }))
    await userEvent.click(screen.getByRole("button", { name: /Redefinir senha/ }))
    await userEvent.click(screen.getByRole("button", { name: "Redefinir senha" }))

    // A senha só existe fora do hash neste instante: escondê-la porque o CPF
    // falhou trocaria um problema pequeno por um irreversível.
    expect(await screen.findByText(porTextoInteiro(SORTEADA))).toBeInTheDocument()
    expect(screen.getAllByText("***.***.***-35").length).toBeGreaterThan(0)
  })

  it("desistir da redefinição não mexe em senha nenhuma", async () => {
    comCadastro()
    let pediu = false
    servidor.use(
      http.post(`${urlDaApi}/users/:id/password-reset`, () => {
        pediu = true
        return HttpResponse.json({ provisionalPassword: SORTEADA })
      }),
    )
    renderizar(<AdminServidores />)
    await userEvent.click(await screen.findByRole("button", { name: /^Maria Costa Andrade/ }))
    await userEvent.click(screen.getByRole("button", { name: /Redefinir senha/ }))

    await userEvent.click(screen.getByRole("button", { name: "Cancelar" }))

    expect(pediu).toBe(false)
    expect(screen.queryByText(/deixa de valer/)).not.toBeInTheDocument()
  })

  it("clicar em qualquer ponto da linha abre a ficha, e não só o nome", async () => {
    comCadastro()
    renderizar(<AdminServidores />)
    await screen.findByRole("button", { name: /^Maria Costa Andrade/ })

    // A matrícula fica na outra ponta da linha: se ela abre a ficha, a linha
    // inteira abre.
    await userEvent.click(screen.getByText("MAT-4471"))

    expect(await screen.findByText("Decreto 1.234/2026")).toBeInTheDocument()
  })

  /**
   * Desativar tira o acesso, mas não apaga a conta. A lixeira que ficava aqui
   * fazia o admin achar que excluía; o botão agora diz o que faz.
   */
  it("o botão de desativar diz o que faz, e não parece exclusão", async () => {
    comCadastro()
    renderizar(<AdminServidores />)

    const botao = await screen.findByRole("button", { name: /Desativar Maria/ })

    expect(botao).toHaveTextContent(/^Desativar$/)
    expect(screen.queryByRole("button", { name: /Excluir|Remover/ })).not.toBeInTheDocument()
  })

  it("desativar não abre a ficha de quem acabou de ser desativado", async () => {
    comCadastro()
    servidor.use(
      http.post(`${urlDaApi}/users/:id/deactivate`, () => new HttpResponse(null, { status: 204 })),
    )
    renderizar(<AdminServidores />)
    await screen.findByRole("button", { name: /^Maria Costa Andrade/ })

    await userEvent.click(screen.getByRole("button", { name: /Desativar Maria/ }))

    await waitFor(() =>
      expect(screen.queryByText("Decreto 1.234/2026")).not.toBeInTheDocument(),
    )
  })

  it("o nome continua sendo um controle de verdade, para quem usa teclado", async () => {
    comCadastro()
    renderizar(<AdminServidores />)
    const nome = await screen.findByRole("button", { name: /^Maria Costa Andrade/ })

    nome.focus()
    await userEvent.keyboard("{Enter}")

    // `<tr>` não recebe foco: sem este botão, a ficha seria inalcançável pelo
    // teclado.
    expect(await screen.findByText("Decreto 1.234/2026")).toBeInTheDocument()
  })

  it("fecha e volta à listagem", async () => {
    comCadastro()
    renderizar(<AdminServidores />)
    await userEvent.click(await screen.findByRole("button", { name: /^Maria Costa Andrade/ }))
    await screen.findByText("Decreto 1.234/2026")

    await userEvent.click(screen.getByRole("button", { name: "Fechar ficha do servidor" }))

    expect(screen.queryByText("Decreto 1.234/2026")).not.toBeInTheDocument()
  })
})

describe("o administrador geral não se cadastra nem se lista aqui", () => {
  /**
   * O administrador geral nasce com o banco: o sistema cria a conta ao
   * inicializar. Oferecer o perfil no formulário prometia um segundo
   * administrador que não deve existir, e listá-lo entre os servidores das
   * entidades punha um botão de desativar na única conta que administra a
   * plataforma.
   */
  const administrador = {
    ...servidora,
    id: "0a0b0c0d-0e0f-4a1b-8c2d-3e4f5a6b7c8d",
    name: "Ana Paula Ribeiro",
    profileAccess: "ADMIN_GERAL" as const,
    memberships: [],
  }

  it("o perfil de administrador geral não é oferecido no cadastro", async () => {
    comCadastro([])
    renderizar(<AdminServidores />)
    await screen.findByText(/Nenhum servidor cadastrado/)

    await userEvent.click(screen.getByRole("button", { name: /Novo Servidor/ }))
    await userEvent.click(screen.getByRole("button", { name: /Perfil de acesso/ }))

    expect(screen.getByRole("option", { name: PERFIL_ACESSO_LABEL.servidor })).toBeInTheDocument()
    expect(screen.getByRole("option", { name: PERFIL_ACESSO_LABEL.coordenador })).toBeInTheDocument()
    expect(
      screen.queryByRole("option", { name: PERFIL_ACESSO_LABEL.admin_geral }),
    ).not.toBeInTheDocument()
  })

  it("a entidade é obrigatória: sem ela o cadastro não sai", async () => {
    comCadastro([])
    renderizar(<AdminServidores />)
    await screen.findByText(/Nenhum servidor cadastrado/)

    await userEvent.click(screen.getByRole("button", { name: /Novo Servidor/ }))
    await userEvent.type(screen.getByLabelText(/Nome Completo/), "Maria Costa Andrade")
    await userEvent.type(screen.getByLabelText(/^CPF/), "11144477735")
    await userEvent.type(screen.getByLabelText(/E-mail/), "maria.costa@ecoporanga.es.gov.br")

    // Todo servidor pertence a uma entidade — é dela que sai a lotação.
    expect(screen.getByRole("button", { name: "Cadastrar" })).toBeDisabled()
  })

  it("o administrador geral não aparece na lista de servidores", async () => {
    comCadastro([servidora, administrador])
    renderizar(<AdminServidores />)

    expect(await screen.findByText("Maria Costa Andrade")).toBeInTheDocument()
    expect(screen.queryByText("Ana Paula Ribeiro")).not.toBeInTheDocument()
  })

  it("só o administrador geral cadastrado deixa a lista vazia, e não em branco", async () => {
    comCadastro([administrador])
    renderizar(<AdminServidores />)

    expect(await screen.findByText(/Nenhum servidor cadastrado/)).toBeInTheDocument()
  })
})

describe("desativar servidor", () => {
  /**
   * Servidor com processo em andamento não é desativado — a regra vive no
   * servidor (`DeactivateUserUseCase`), porque é lá que estão os processos. A
   * tela não adivinha quantos são: ela repete o motivo que veio de lá, em vez
   * de dizer "não foi possível" e deixar a pessoa sem saber o que fazer.
   */
  it("a recusa do servidor aparece na tela com o motivo", async () => {
    comCadastro()
    servidor.use(
      http.get(`${urlDaApi}/users/:id`, () => HttpResponse.json(servidora)),
      http.post(`${urlDaApi}/users/:id/deactivate`, () =>
        HttpResponse.json(
          {
            detail:
              "O usuário responde por 2 processo(s) em andamento e não pode ser desativado. Encerre-os ou transfira a responsabilidade antes.",
            code: "BUSINESS_RULE_VIOLATION",
          },
          { status: 400 },
        ),
      ),
    )
    renderizar(<AdminServidores />)

    await userEvent.click(await screen.findByRole("button", { name: /Desativar Maria/ }))

    expect(await screen.findByText(/2 processo\(s\) em andamento/)).toBeInTheDocument()
    // E quem foi recusado continua na lista: nada sumiu da tela por otimismo.
    expect(screen.getByText("Maria Costa Andrade")).toBeInTheDocument()
  })

  it("servidor de entidade que não está na listagem mostra um traço, e não o identificador", async () => {
    comCadastro([{ ...servidora, memberships: [{ organizationId: "0f0e0d0c-0b0a-4998-8877-665544332211", departmentId: null, active: true }] }])
    renderizar(<AdminServidores />)

    await screen.findByText("Maria Costa Andrade")

    // Era o UUID cru que aparecia aqui quando a entidade saía da listagem.
    expect(screen.queryByText("0f0e0d0c-0b0a-4998-8877-665544332211")).not.toBeInTheDocument()
  })
})
