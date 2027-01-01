import { HttpResponse, http } from "msw"
import { afterEach, describe, expect, it, vi } from "vitest"

import { urlDaApi } from "@/lib/teste/handlers"
import { servidor } from "@/lib/teste/servidor-msw"

async function carregarClienteLimpo() {
  vi.resetModules()
  return import("@/lib/api/access-client")
}

afterEach(() => vi.resetModules())

const organizacao = {
  id: "1b7c8e10-2d3f-4a5b-8c9d-0e1f2a3b4c5d",
  name: "Prefeitura Municipal de Ecoporanga",
  unit: "Administração Central",
  entityType: "CAMARA" as const,
  executiveAgency: false,
  maxUsers: 10,
  activeUsers: 3,
  status: "ACTIVE" as const,
  version: 3,
}

const SENHA_SORTEADA = "aBcD3fGh4JkLmN5p"

const usuarioApi = {
  id: "9f1c1c62-0f1a-4a6e-9a53-2a9f4b7f1a01",
  name: "Maria Costa Andrade",
  cpf: "33333333333",
  email: "maria.costa@ecoporanga.es.gov.br",
  jobTitle: "Servidora de Compras",
  registrationNumber: "MAT-4471",
  appointmentDecree: "Decreto 1.234/2026",
  profileAccess: "SERVIDOR" as const,
  status: "ACTIVE" as const,
  memberships: [
    {
      organizationId: organizacao.id,
      departmentId: null,
      active: true,
    },
  ],
  lastAccessAt: "2026-08-20T14:30:00-03:00",
  version: 5,
}

describe("listarEntidades", () => {
  it("mapeia a organização do backend para o tenant da interface", async () => {
    servidor.use(http.get(`${urlDaApi}/organizations`, () => HttpResponse.json([organizacao])))
    const { listarEntidades } = await carregarClienteLimpo()

    const [entidade] = await listarEntidades()

    expect(entidade?.nome).toBe("Prefeitura Municipal de Ecoporanga")
    expect(entidade?.id).toBe(organizacao.id)
    // O plano e quantos ocupam vaga: é o que habilita o cadastro na tela.
    expect(entidade?.limiteUsuarios).toBe(10)
    expect(entidade?.usuariosAtivos).toBe(3)
  })

  it("contagem nula — a da sessão — não vira zero", async () => {
    servidor.use(
      http.get(`${urlDaApi}/organizations`, () => HttpResponse.json([{ ...organizacao, activeUsers: null }])),
    )
    const { listarEntidades } = await carregarClienteLimpo()

    const [entidade] = await listarEntidades()

    // Zero diria "há vaga" sem saber; ausente deixa a decisão para a API.
    expect(entidade?.usuariosAtivos).toBeUndefined()
  })
})

const departamento = {
  id: "8a7b6c5d-4e3f-4a2b-9c8d-7e6f5a4b3c2d",
  organizationId: organizacao.id,
  name: "Secretaria de Administração",
  acronym: "SMA",
  active: true,
  version: 2,
}

describe("criarEntidade", () => {
  it("apara os nomes antes de enviar", async () => {
    let corpo: Record<string, unknown> = {}
    servidor.use(
      http.post(`${urlDaApi}/organizations`, async ({ request }) => {
        corpo = (await request.json()) as Record<string, unknown>
        return HttpResponse.json(organizacao)
      }),
    )
    const { criarEntidade } = await carregarClienteLimpo()

    const entidade = await criarEntidade({ nome: "  Prefeitura de Ecoporanga  ", tipo: "prefeitura", limiteUsuarios: 25 })

    expect(corpo.name).toBe("Prefeitura de Ecoporanga")
    expect(corpo.maxUsers).toBe(25)
    expect(entidade.nome).toBe(organizacao.name)
  })

  it("envia unidade nula quando ela não é informada", async () => {
    let corpo: Record<string, unknown> = {}
    servidor.use(
      http.post(`${urlDaApi}/organizations`, async ({ request }) => {
        corpo = (await request.json()) as Record<string, unknown>
        return HttpResponse.json(organizacao)
      }),
    )
    const { criarEntidade } = await carregarClienteLimpo()

    await criarEntidade({ nome: "Entidade", tipo: "camara", limiteUsuarios: 5 })

    // A unidade administrativa saiu do produto em 26/08/2026: o campo não é
    // pedido, não é exibido, e o cadastro não manda nada no lugar dele.
    expect(corpo).not.toHaveProperty("unit")
    expect(corpo.entityType).toBe("CAMARA")
  })
})

describe("listarEntidades", () => {
  it("esconde organização desativada", async () => {
    servidor.use(
      http.get(`${urlDaApi}/organizations`, () =>
        HttpResponse.json([organizacao, { ...organizacao, id: "outra", status: "INACTIVE" }]),
      ),
    )
    const { listarEntidades } = await carregarClienteLimpo()

    expect(await listarEntidades()).toHaveLength(1)
  })
})

describe("desativarEntidade", () => {
  it("lê a versão atual e a envia em If-Match", async () => {
    let ifMatch: string | null = null
    servidor.use(
      http.get(`${urlDaApi}/organizations/:id`, () => HttpResponse.json(organizacao)),
      http.post(`${urlDaApi}/organizations/:id/deactivate`, ({ request }) => {
        ifMatch = request.headers.get("If-Match")
        return new HttpResponse(null, { status: 204 })
      }),
    )
    const { desativarEntidade } = await carregarClienteLimpo()

    await desativarEntidade(organizacao.id)

    expect(ifMatch).toContain("3")
  })
})

describe("obterTenant", () => {
  it("junta a organização e as secretarias ativas", async () => {
    servidor.use(
      http.get(`${urlDaApi}/organizations/:id`, () => HttpResponse.json(organizacao)),
      http.get(`${urlDaApi}/organizations/:id/departments`, () =>
        HttpResponse.json([departamento, { ...departamento, id: "inativa", name: "Extinta", active: false }]),
      ),
    )
    const { obterTenant } = await carregarClienteLimpo()

    const tenant = await obterTenant(organizacao.id)

    // Secretaria extinta não pode continuar aparecendo como opção de lotação.
    expect(tenant.secretarias).toEqual([
      {
        id: departamento.id,
        nome: "Secretaria de Administração",
        sigla: "SMA",
        // Sem ficha no servidor anterior: tudo ausente (ADR-044).
        ficha: {
          email: null,
          endereco: null,
          ug: null,
          secretario: null,
          cpfDoSecretario: null,
          decretoDeNomeacao: null,
        },
      },
    ])
  })
})

const FICHA_VAZIA = { email: "", endereco: "", ug: "", secretario: "", decretoDeNomeacao: "" }

describe("criarDepartamento", () => {
  it("apara o nome e já leva a ficha, sem CPF quando não digitado", async () => {
    let corpo: { name?: string; acronym?: string; details?: Record<string, unknown> } = {}
    servidor.use(
      http.post(`${urlDaApi}/organizations/:id/departments`, async ({ request }) => {
        corpo = (await request.json()) as typeof corpo
        return HttpResponse.json(departamento)
      }),
    )
    const { criarDepartamento } = await carregarClienteLimpo()

    await criarDepartamento(organizacao.id, {
      nome: "  Secretaria de Educação  ",
      ficha: { ...FICHA_VAZIA, email: " sme@x.gov.br ", ug: "020101", secretario: "Ana Souza" },
    })

    expect(corpo.name).toBe("Secretaria de Educação")
    expect(corpo.acronym).toBe("")
    // Vazio vai como ausente, e o CPF não digitado nem aparece no corpo.
    expect(corpo.details).toEqual({
      institutionalEmail: "sme@x.gov.br",
      address: null,
      managementUnit: "020101",
      secretaryName: "Ana Souza",
      secretaryAppointment: null,
    })
  })

  it("aceita secretaria sem sigla", async () => {
    servidor.use(
      http.post(`${urlDaApi}/organizations/:id/departments`, () =>
        HttpResponse.json({ ...departamento, acronym: null }),
      ),
    )
    const { criarDepartamento } = await carregarClienteLimpo()

    const secretaria = await criarDepartamento(organizacao.id, { nome: "Secretaria de Saúde", ficha: FICHA_VAZIA })

    expect(secretaria.sigla).toBeUndefined()
  })
})

describe("atualizarDepartamento", () => {
  it("grava nome e ficha juntos, mantém a sigla e carrega a versão em If-Match", async () => {
    let corpo: { name?: string; acronym?: string; details?: Record<string, unknown> } = {}
    let ifMatch: string | null = null
    servidor.use(
      http.get(`${urlDaApi}/organizations/:id/departments`, () => HttpResponse.json([departamento])),
      http.patch(`${urlDaApi}/organizations/:id/departments/:dep`, async ({ request }) => {
        corpo = (await request.json()) as typeof corpo
        ifMatch = request.headers.get("If-Match")
        return HttpResponse.json({
          ...departamento,
          name: "Secretaria de Educação",
          details: { managementUnit: "020101", secretaryName: "Ana Souza", secretaryCpf: "***.982.247-**" },
        })
      }),
    )
    const { atualizarDepartamento } = await carregarClienteLimpo()

    const secretaria = await atualizarDepartamento(organizacao.id, departamento.id, {
      nome: "  Secretaria de Educação  ",
      ficha: {
        email: "adm@x.gov.br",
        endereco: " Rua Central, 10 ",
        ug: "020101",
        secretario: "Ana Souza",
        cpfDoSecretario: "529.982.247-25",
        decretoDeNomeacao: "Decreto 1/2025",
      },
    })

    expect(corpo.name).toBe("Secretaria de Educação")
    // A API troca o recurso inteiro: omitir a sigla a apagaria de passagem.
    expect(corpo.acronym).toBe(departamento.acronym)
    expect(corpo.details).toEqual({
      institutionalEmail: "adm@x.gov.br",
      address: "Rua Central, 10",
      managementUnit: "020101",
      secretaryName: "Ana Souza",
      secretaryCpf: "529.982.247-25",
      secretaryAppointment: "Decreto 1/2025",
    })
    expect(ifMatch).toContain("2")
    expect(secretaria.nome).toBe("Secretaria de Educação")
    expect(secretaria.ficha.cpfDoSecretario).toBe("***.982.247-**")
  })

  it("secretaria sem sigla segue sem sigla, e a ficha apagada vai toda como ausente", async () => {
    let corpo: { acronym?: string; details?: Record<string, unknown> } = {}
    servidor.use(
      http.get(`${urlDaApi}/organizations/:id/departments`, () =>
        HttpResponse.json([{ ...departamento, acronym: null }]),
      ),
      http.patch(`${urlDaApi}/organizations/:id/departments/:dep`, async ({ request }) => {
        corpo = (await request.json()) as typeof corpo
        return HttpResponse.json(departamento)
      }),
    )
    const { atualizarDepartamento } = await carregarClienteLimpo()

    await atualizarDepartamento(organizacao.id, departamento.id, { nome: departamento.name, ficha: FICHA_VAZIA })

    expect(corpo.acronym).toBe("")
    expect(corpo.details).toEqual({
      institutionalEmail: null,
      address: null,
      managementUnit: null,
      secretaryName: null,
      secretaryAppointment: null,
    })
  })

  it("recusa alterar secretaria que não está na organização", async () => {
    servidor.use(http.get(`${urlDaApi}/organizations/:id/departments`, () => HttpResponse.json([departamento])))
    const { atualizarDepartamento } = await carregarClienteLimpo()

    // O escopo é o que impede alcançar a secretaria de outro órgão por id.
    await expect(
      atualizarDepartamento(organizacao.id, "de-outra-entidade", { nome: "Secretaria de Educação", ficha: FICHA_VAZIA }),
    ).rejects.toThrow(/Secretaria não encontrada/i)
  })
})

describe("desativarDepartamento", () => {
  it("localiza a secretaria na lista para descobrir a versão", async () => {
    let ifMatch: string | null = null
    servidor.use(
      http.get(`${urlDaApi}/organizations/:id/departments`, () => HttpResponse.json([departamento])),
      http.post(`${urlDaApi}/organizations/:id/departments/:dep/deactivate`, ({ request }) => {
        ifMatch = request.headers.get("If-Match")
        return new HttpResponse(null, { status: 204 })
      }),
    )
    const { desativarDepartamento } = await carregarClienteLimpo()

    await desativarDepartamento(organizacao.id, departamento.id)

    expect(ifMatch).toContain("2")
  })

  it("recusa desativar secretaria que não está na organização", async () => {
    servidor.use(http.get(`${urlDaApi}/organizations/:id/departments`, () => HttpResponse.json([departamento])))
    const { desativarDepartamento } = await carregarClienteLimpo()

    await expect(desativarDepartamento(organizacao.id, "de-outra-entidade")).rejects.toThrow(
      /Secretaria não encontrada/i,
    )
  })
})

describe("listarUsuarios", () => {
  it("filtra por organização quando ela é informada", async () => {
    let recebida: URL | undefined
    servidor.use(
      http.get(`${urlDaApi}/users`, ({ request }) => {
        recebida = new URL(request.url)
        return HttpResponse.json([usuarioApi])
      }),
    )
    const { listarUsuarios } = await carregarClienteLimpo()

    await listarUsuarios(organizacao.id)

    // Sem o filtro, um coordenador veria servidores de outra entidade na tela
    // — o backend barra, mas a tela pediria o que não pode ver.
    expect(recebida?.searchParams.get("organizationId")).toBe(organizacao.id)
  })

  it("não envia filtro nenhum quando a organização é omitida", async () => {
    let recebida: URL | undefined
    servidor.use(
      http.get(`${urlDaApi}/users`, ({ request }) => {
        recebida = new URL(request.url)
        return HttpResponse.json([usuarioApi])
      }),
    )
    const { listarUsuarios } = await carregarClienteLimpo()

    await listarUsuarios()

    expect(recebida?.searchParams.has("organizationId")).toBe(false)
  })

  it("envia o termo de busca para o servidor", async () => {
    let recebida: URL | undefined
    servidor.use(
      http.get(`${urlDaApi}/users`, ({ request }) => {
        recebida = new URL(request.url)
        return HttpResponse.json([usuarioApi])
      }),
    )
    const { listarUsuarios } = await carregarClienteLimpo()

    await listarUsuarios(organizacao.id, "  mat-44  ")

    // Quem conhece a matrícula de quem não está na página é o servidor: filtrar
    // só o que já foi carregado esconderia justamente o servidor procurado.
    expect(recebida?.searchParams.get("search")).toBe("mat-44")
  })

  it("não envia busca em branco", async () => {
    let recebida: URL | undefined
    servidor.use(
      http.get(`${urlDaApi}/users`, ({ request }) => {
        recebida = new URL(request.url)
        return HttpResponse.json([usuarioApi])
      }),
    )
    const { listarUsuarios } = await carregarClienteLimpo()

    await listarUsuarios(organizacao.id, "   ")

    expect(recebida?.searchParams.has("search")).toBe(false)
  })

  it("traz matrícula e decreto de nomeação", async () => {
    servidor.use(http.get(`${urlDaApi}/users`, () => HttpResponse.json([usuarioApi])))
    const { listarUsuarios } = await carregarClienteLimpo()

    const [usuario] = await listarUsuarios()

    expect(usuario?.matricula).toBe("MAT-4471")
    expect(usuario?.decretoNomeacao).toBe("Decreto 1.234/2026")
  })

  it("trata matrícula ausente como ausente, e não como texto vazio", async () => {
    servidor.use(
      http.get(`${urlDaApi}/users`, () =>
        HttpResponse.json([{ ...usuarioApi, registrationNumber: null, appointmentDecree: null }]),
      ),
    )
    const { listarUsuarios } = await carregarClienteLimpo()

    const [usuario] = await listarUsuarios()

    // "" apareceria na tabela como célula vazia sem explicação; undefined deixa
    // a tela decidir o traço.
    expect(usuario?.matricula).toBeUndefined()
    expect(usuario?.decretoNomeacao).toBeUndefined()
  })

  it("mapeia perfil e papel de workflow para o vocabulário da interface", async () => {
    servidor.use(http.get(`${urlDaApi}/users`, () => HttpResponse.json([usuarioApi])))
    const { listarUsuarios } = await carregarClienteLimpo()

    const [usuario] = await listarUsuarios()

    expect(usuario?.perfilAcesso).toBe("servidor")
    expect(usuario?.entidadeId).toBe(organizacao.id)
    expect(usuario?.ativo).toBe(true)
  })
})

describe("criarUsuario", () => {
  it("não vincula o administrador geral a organização nenhuma", async () => {
    let corpo: Record<string, unknown> = {}
    servidor.use(
      http.post(`${urlDaApi}/users`, async ({ request }) => {
        corpo = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ ...usuarioApi, provisionalPassword: SENHA_SORTEADA })
      }),
    )
    const { criarUsuario } = await carregarClienteLimpo()

    await criarUsuario({
      nome: "Ana Paula Ribeiro",
      cpf: "11144477735",
      email: "ana@geradocs.local",
      cargo: "Administradora",
      perfilAcesso: "admin_geral",
      entidadeId: organizacao.id,
    })

    // O admin geral é global. Amarrá-lo a uma entidade o transformaria em
    // coordenador com nome de administrador.
    expect(corpo.organizationId).toBeNull()
    expect(corpo.departmentId).toBeNull()
    expect(corpo.profileAccess).toBe("ADMIN_GERAL")
  })

  it("envia matrícula e decreto quando informados, e nulo quando não", async () => {
    let corpo: Record<string, unknown> = {}
    servidor.use(
      http.post(`${urlDaApi}/users`, async ({ request }) => {
        corpo = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ ...usuarioApi, provisionalPassword: SENHA_SORTEADA })
      }),
    )
    const { criarUsuario } = await carregarClienteLimpo()
    const base = {
      nome: "Ana Paula Ribeiro",
      cpf: "11144477735",
      email: "ana@ecoporanga.es.gov.br",
      cargo: "Servidora",
      perfilAcesso: "servidor" as const,
      entidadeId: organizacao.id,
    }

    await criarUsuario({ ...base, matricula: "  mat-4471  ", decretoNomeacao: "Decreto 1/2026" })
    expect(corpo.registrationNumber).toBe("mat-4471")
    expect(corpo.appointmentDecree).toBe("Decreto 1/2026")

    // Campo em branco precisa virar nulo: "" gravado ocuparia a matrícula única
    // e impediria o próximo cadastro sem matrícula.
    await criarUsuario({ ...base, matricula: "   ", decretoNomeacao: "" })
    expect(corpo.registrationNumber).toBeNull()
    expect(corpo.appointmentDecree).toBeNull()

    await criarUsuario(base)
    expect(corpo.registrationNumber).toBeNull()
  })

  it("envia cargo nulo quando ele vem vazio", async () => {
    let corpo: Record<string, unknown> = {}
    servidor.use(
      http.post(`${urlDaApi}/users`, async ({ request }) => {
        corpo = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ ...usuarioApi, provisionalPassword: SENHA_SORTEADA })
      }),
    )
    const { criarUsuario } = await carregarClienteLimpo()

    await criarUsuario({
      nome: "Maria Costa Andrade",
      cpf: "33333333333",
      email: "maria@ecoporanga.es.gov.br",
      cargo: "   ",
      perfilAcesso: "servidor",
      entidadeId: organizacao.id,
    })

    expect(corpo.jobTitle).toBeNull()
  })

  it("vincula o coordenador ao departamento informado", async () => {
    let corpo: Record<string, unknown> = {}
    servidor.use(
      http.post(`${urlDaApi}/users`, async ({ request }) => {
        corpo = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ ...usuarioApi, provisionalPassword: SENHA_SORTEADA })
      }),
    )
    const { criarUsuario } = await carregarClienteLimpo()

    await criarUsuario({
      nome: "Carlos Ribeiro",
      cpf: "11144477735",
      email: "carlos@ecoporanga.es.gov.br",
      cargo: "Procurador",
      perfilAcesso: "coordenador",
      entidadeId: organizacao.id,
      departamentoId: departamento.id,
    })

    expect(corpo.departmentId).toBe(departamento.id)
    expect(corpo.organizationId).toBe(organizacao.id)
    expect(corpo.profileAccess).toBe("COORDENADOR")
  })

  it("fica com o primeiro motivo de cada campo e ignora item incompleto", async () => {
    servidor.use(
      http.post(`${urlDaApi}/users`, () =>
        HttpResponse.json(
          {
            title: "Erro de validação",
            status: 400,
            detail: "Existem campos inválidos.",
            code: "VALIDATION_ERROR",
            errors: [
              // Tamanho e formato falham juntos no mesmo campo: a tela mostra um.
              { field: "name", message: "O nome deve ter no máximo 200 caracteres." },
              { field: "name", message: "O nome deve conter apenas letras, espaços, apóstrofo, hífen e ponto." },
              { field: "email" },
              { message: "Sem campo." },
            ],
          },
          { status: 400, headers: { "Content-Type": "application/problem+json" } },
        ),
      ),
    )
    const { criarUsuario } = await carregarClienteLimpo()

    const erro = await criarUsuario({
      nome: "Ana",
      cpf: "11144477735",
      email: "ana@prefeitura.gov.br",
      cargo: "",
      perfilAcesso: "servidor",
      entidadeId: organizacao.id,
    }).catch((e: unknown) => e)

    expect((erro as { campos: Record<string, string> }).campos).toEqual({
      name: "O nome deve ter no máximo 200 caracteres.",
    })
    expect((erro as Error).message).toBe("O nome deve ter no máximo 200 caracteres.")
  })

  it("devolve o motivo de cada campo recusado na validação", async () => {
    servidor.use(
      http.post(`${urlDaApi}/users`, () =>
        HttpResponse.json(
          {
            title: "Erro de validação",
            status: 400,
            detail: "Existem campos inválidos.",
            code: "VALIDATION_ERROR",
            errors: [
              { field: "email", message: "Informe um e-mail válido." },
              { field: "registrationNumber", message: "A matrícula deve ter no máximo 40 caracteres." },
            ],
          },
          { status: 400, headers: { "Content-Type": "application/problem+json" } },
        ),
      ),
    )
    const { criarUsuario } = await carregarClienteLimpo()

    const erro = await criarUsuario({
      nome: "Ana Paula Ribeiro",
      cpf: "11144477735",
      email: "1.@gmail@hotmail.com",
      cargo: "",
      perfilAcesso: "servidor",
      entidadeId: organizacao.id,
    }).catch((e: unknown) => e)

    // A mensagem é o motivo de cada campo, e não o genérico do servidor.
    expect((erro as Error).message).toBe(
      "Informe um e-mail válido. A matrícula deve ter no máximo 40 caracteres.",
    )
    expect((erro as { campos: Record<string, string> }).campos).toEqual({
      email: "Informe um e-mail válido.",
      registrationNumber: "A matrícula deve ter no máximo 40 caracteres.",
    })
  })

  it("monta as iniciais do primeiro e do último nome", async () => {
    servidor.use(http.get(`${urlDaApi}/users`, () => HttpResponse.json([usuarioApi])))
    const { listarUsuarios } = await carregarClienteLimpo()

    const [usuario] = await listarUsuarios()

    expect(usuario?.iniciais).toBe("MA")
    expect(usuario?.primeiroNome).toBe("Maria")
  })

  it("aceita nome de uma palavra só", async () => {
    servidor.use(http.get(`${urlDaApi}/users`, () => HttpResponse.json([{ ...usuarioApi, name: "Madonna" }])))
    const { listarUsuarios } = await carregarClienteLimpo()

    const [usuario] = await listarUsuarios()

    // Uma inicial, não a mesma letra repetida. Este teste afirmava "MM" e
    // passava porque exercitava uma de três implementações divergentes da mesma
    // regra; a unificação em lib/dominio o corrigiu.
    expect(usuario?.iniciais).toBe("M")
  })

  it("cai para interrogação quando o nome vem vazio", async () => {
    servidor.use(http.get(`${urlDaApi}/users`, () => HttpResponse.json([{ ...usuarioApi, name: "  " }])))
    const { listarUsuarios } = await carregarClienteLimpo()

    const [usuario] = await listarUsuarios()

    // Avatar em branco é pior que avatar com "?": o segundo diz que falta dado.
    expect(usuario?.iniciais).toBe("?")
  })

  it("marca como inativo quem está pendente de ativação", async () => {
    servidor.use(
      http.get(`${urlDaApi}/users`, () => HttpResponse.json([{ ...usuarioApi, status: "PENDING_ACTIVATION" }])),
    )
    const { listarUsuarios } = await carregarClienteLimpo()

    const [usuario] = await listarUsuarios()

    expect(usuario?.ativo).toBe(false)
  })

  it("mapeia usuário cujo vínculo não tem papel de workflow", async () => {
    servidor.use(
      http.get(`${urlDaApi}/users`, () =>
        HttpResponse.json([
          { ...usuarioApi, memberships: [{ ...usuarioApi.memberships[0] }] },
        ]),
      ),
    )
    const { listarUsuarios } = await carregarClienteLimpo()

    const [usuario] = await listarUsuarios()

    // Papel de workflow virou opcional (ADR §26): vínculo sem papel é o caso
    // comum, e quem define o que a pessoa pode fazer é o perfil de acesso.
    expect(usuario?.perfilAcesso).toBe("servidor")
    expect(usuario?.entidadeId).toBe(organizacao.id)
  })

  it("ignora vínculo revogado ao descobrir a entidade", async () => {
    servidor.use(
      http.get(`${urlDaApi}/users`, () =>
        HttpResponse.json([
          { ...usuarioApi, memberships: [{ ...usuarioApi.memberships[0], active: false }] },
        ]),
      ),
    )
    const { listarUsuarios } = await carregarClienteLimpo()

    const [usuario] = await listarUsuarios()

    expect(usuario?.entidadeId).toBeNull()
  })

  it("trata cargo e último acesso ausentes", async () => {
    servidor.use(
      http.get(`${urlDaApi}/users`, () =>
        HttpResponse.json([{ ...usuarioApi, jobTitle: null, lastAccessAt: null }]),
      ),
    )
    const { listarUsuarios } = await carregarClienteLimpo()

    const [usuario] = await listarUsuarios()

    expect(usuario?.cargo).toBe("")
    expect(usuario?.ultimoAcesso).toBe("")
  })

  it("o cabeçalho sintético é só o nome da entidade", async () => {
    servidor.use(http.get(`${urlDaApi}/organizations`, () => HttpResponse.json([organizacao])))
    const { listarEntidades } = await carregarClienteLimpo()

    const [entidade] = await listarEntidades()

    // A segunda linha era a unidade administrativa, que saiu do produto.
    expect(entidade?.cabecalho).toBe("PREFEITURA MUNICIPAL DE ECOPORANGA")
  })
})

describe("transferirUsuario", () => {
  it("envia o comando confirmado e mapeia o servidor retornado", async () => {
    let corpo: Record<string, unknown> = {}
    servidor.use(
      http.post(`${urlDaApi}/users/:id/organization-transfer`, async ({ request }) => {
        corpo = (await request.json()) as Record<string, unknown>
        return HttpResponse.json(usuarioApi)
      }),
    )
    const { transferirUsuario } = await carregarClienteLimpo()

    const usuario = await transferirUsuario({
      userId: usuarioApi.id,
      sourceOrganizationId: organizacao.id,
      destinationOrganizationId: "2b7c8e10-2d3f-4a5b-8c9d-0e1f2a3b4c5d",
      reason: "  Movimentação funcional  ",
    })

    expect(corpo).toEqual({
      sourceOrganizationId: organizacao.id,
      destinationOrganizationId: "2b7c8e10-2d3f-4a5b-8c9d-0e1f2a3b4c5d",
      destinationDepartmentId: null,
      reason: "Movimentação funcional",
      confirmed: true,
    })
    expect(usuario.id).toBe(usuarioApi.id)
  })
})

describe("desativarUsuario", () => {
  it("lê a versão atual e a envia em If-Match", async () => {
    let ifMatch: string | null = null
    servidor.use(
      http.get(`${urlDaApi}/users/:id`, () => HttpResponse.json(usuarioApi)),
      http.post(`${urlDaApi}/users/:id/deactivate`, ({ request }) => {
        ifMatch = request.headers.get("If-Match")
        return new HttpResponse(null, { status: 204 })
      }),
    )
    const { desativarUsuario } = await carregarClienteLimpo()

    await desativarUsuario(usuarioApi.id)

    // Sem If-Match, desativar sobrescreveria uma edição concorrente sem aviso.
    expect(ifMatch).toContain("5")
  })

  it("recusa desativar quando a resposta não traz a versão", async () => {
    servidor.use(
      http.get(`${urlDaApi}/users/:id`, () => HttpResponse.json({ ...usuarioApi, version: undefined })),
    )
    const { desativarUsuario } = await carregarClienteLimpo()

    await expect(desativarUsuario(usuarioApi.id)).rejects.toThrow(/versão atual do usuário/i)
  })
})

describe("atualizarUsuario", () => {
  it("relê a versão e manda o If-Match — duas edições não se sobrescrevem em silêncio", async () => {
    let cabecalho: string | null = null
    servidor.use(
      http.get(`${urlDaApi}/users/${usuarioApi.id}`, () => HttpResponse.json(usuarioApi)),
      http.patch(`${urlDaApi}/users/${usuarioApi.id}`, ({ request }) => {
        cabecalho = request.headers.get("If-Match")
        return HttpResponse.json({ ...usuarioApi, name: "Maria Costa" })
      }),
    )
    const { atualizarUsuario } = await carregarClienteLimpo()

    const usuario = await atualizarUsuario({ id: usuarioApi.id, nome: "Maria Costa" })

    expect(cabecalho).toBe('"5"')
    expect(usuario.nome).toBe("Maria Costa")
  })

  it("reenvia o que não muda — um PATCH que omitisse o e-mail o apagaria", async () => {
    let corpo: Record<string, unknown> | undefined
    servidor.use(
      http.get(`${urlDaApi}/users/${usuarioApi.id}`, () => HttpResponse.json(usuarioApi)),
      http.patch(`${urlDaApi}/users/${usuarioApi.id}`, async ({ request }) => {
        corpo = (await request.json()) as Record<string, unknown>
        return HttpResponse.json(usuarioApi)
      }),
    )
    const { atualizarUsuario } = await carregarClienteLimpo()

    await atualizarUsuario({ id: usuarioApi.id, cargo: "Coordenadora" })

    expect(corpo).toMatchObject({
      name: usuarioApi.name,
      email: usuarioApi.email,
      jobTitle: "Coordenadora",
      registrationNumber: usuarioApi.registrationNumber,
      appointmentDecree: usuarioApi.appointmentDecree,
      profileAccess: "SERVIDOR",
      organizationId: organizacao.id,
    })
  })

  it("promover a admin geral tira a lotação, que não faz sentido para quem não tem órgão", async () => {
    let corpo: Record<string, unknown> | undefined
    servidor.use(
      http.get(`${urlDaApi}/users/${usuarioApi.id}`, () => HttpResponse.json(usuarioApi)),
      http.patch(`${urlDaApi}/users/${usuarioApi.id}`, async ({ request }) => {
        corpo = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ ...usuarioApi, profileAccess: "ADMIN_GERAL", memberships: [] })
      }),
    )
    const { atualizarUsuario } = await carregarClienteLimpo()

    await atualizarUsuario({ id: usuarioApi.id, perfilAcesso: "admin_geral" })

    expect(corpo).toMatchObject({
      profileAccess: "ADMIN_GERAL",
      organizationId: null,
      departmentId: null,
    })
  })

  it("sem versão no recurso, recusa antes de gravar", async () => {
    servidor.use(
      http.get(`${urlDaApi}/users/${usuarioApi.id}`, () =>
        HttpResponse.json({ ...usuarioApi, version: null }),
      ),
    )
    const { atualizarUsuario } = await carregarClienteLimpo()

    // Sem versão não há como pedir If-Match, e gravar sem ele é a colisão
    // silenciosa que o cabeçalho existe para evitar.
    await expect(atualizarUsuario({ id: usuarioApi.id, nome: "Maria" })).rejects.toThrow(
      /versão atual/,
    )
  })
})

describe("atualizarEntidade", () => {
  it("renomeia o órgão com a versão relida", async () => {
    let cabecalho: string | null = null
    let corpo: Record<string, unknown> | undefined
    servidor.use(
      http.get(`${urlDaApi}/organizations/${organizacao.id}`, () =>
        HttpResponse.json(organizacao),
      ),
      http.get(`${urlDaApi}/organizations/${organizacao.id}/departments`, () =>
        HttpResponse.json([]),
      ),
      http.patch(`${urlDaApi}/organizations/${organizacao.id}`, async ({ request }) => {
        cabecalho = request.headers.get("If-Match")
        corpo = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ ...organizacao, name: "Prefeitura de Ecoporanga" })
      }),
    )
    const { atualizarEntidade } = await carregarClienteLimpo()

    const tenant = await atualizarEntidade(organizacao.id, {
      nome: "  Prefeitura de Ecoporanga  ",
    })

    expect(cabecalho).toBe('"3"')
    // Unidade não veio no patch: é reenviada como está, e não apagada.
    // Tipo e agência executiva também: ausentes, o servidor os leria como
    // PREFEITURA e "não", e renomear uma câmara a transformaria em prefeitura.
    // O limite fica de fora — só o administrador o manda.
    expect(corpo).toEqual({
      name: "Prefeitura de Ecoporanga",
      unit: organizacao.unit,
      entityType: "CAMARA",
      executiveAgency: false,
    })
    expect(tenant.nome).toBe("Prefeitura de Ecoporanga")
  })

  it("muda o limite de usuários quando pedido, mantendo o resto", async () => {
    let corpo: Record<string, unknown> | undefined
    servidor.use(
      http.get(`${urlDaApi}/organizations/${organizacao.id}`, () =>
        HttpResponse.json({ ...organizacao, entityType: "AUTARQUIA", executiveAgency: true }),
      ),
      http.patch(`${urlDaApi}/organizations/${organizacao.id}`, async ({ request }) => {
        corpo = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ ...organizacao, maxUsers: 40 })
      }),
    )
    const { atualizarEntidade } = await carregarClienteLimpo()

    const tenant = await atualizarEntidade(organizacao.id, { limiteUsuarios: 40 })

    expect(corpo).toEqual({
      name: organizacao.name,
      unit: organizacao.unit,
      entityType: "AUTARQUIA",
      executiveAgency: true,
      maxUsers: 40,
    })
    expect(tenant.limiteUsuarios).toBe(40)
  })

  it("nome em branco não apaga o nome do órgão", async () => {
    let corpo: Record<string, unknown> | undefined
    servidor.use(
      http.get(`${urlDaApi}/organizations/${organizacao.id}`, () =>
        HttpResponse.json(organizacao),
      ),
      http.patch(`${urlDaApi}/organizations/${organizacao.id}`, async ({ request }) => {
        corpo = (await request.json()) as Record<string, unknown>
        return HttpResponse.json(organizacao)
      }),
    )
    const { atualizarEntidade } = await carregarClienteLimpo()

    await atualizarEntidade(organizacao.id, { nome: "   " })

    // A unidade que o servidor guarda é reenviada como está: nenhuma tela a
    // mostra, e apagá-la de passagem seria decidir por quem não foi perguntado.
    expect(corpo).toEqual({ name: organizacao.name, unit: organizacao.unit, entityType: "CAMARA", executiveAgency: false })
  })
})

describe("edição de cadastro incompleto", () => {
  it("campo que o servidor não tem vira null explícito, e não some do corpo", async () => {
    const semNada = {
      ...usuarioApi,
      jobTitle: null,
      registrationNumber: null,
      appointmentDecree: null,
      memberships: [],
    }
    let corpo: Record<string, unknown> | undefined
    servidor.use(
      http.get(`${urlDaApi}/users/${usuarioApi.id}`, () => HttpResponse.json(semNada)),
      http.patch(`${urlDaApi}/users/${usuarioApi.id}`, async ({ request }) => {
        corpo = (await request.json()) as Record<string, unknown>
        return HttpResponse.json(semNada)
      }),
    )
    const { atualizarUsuario } = await carregarClienteLimpo()

    await atualizarUsuario({ id: usuarioApi.id, nome: "Maria Costa" })

    // Omitir a chave e mandar `null` são coisas diferentes para o contrato: a
    // primeira deixaria o campo indefinido no PATCH que troca o recurso inteiro.
    expect(corpo).toMatchObject({
      jobTitle: null,
      registrationNumber: null,
      appointmentDecree: null,
      organizationId: null,
      departmentId: null,
    })
  })

  it("órgão sem unidade continua sem unidade depois de renomear", async () => {
    const semUnidade = { ...organizacao, unit: undefined }
    let corpo: Record<string, unknown> | undefined
    servidor.use(
      http.get(`${urlDaApi}/organizations/${organizacao.id}`, () =>
        HttpResponse.json(semUnidade),
      ),
      http.patch(`${urlDaApi}/organizations/${organizacao.id}`, async ({ request }) => {
        corpo = (await request.json()) as Record<string, unknown>
        return HttpResponse.json(semUnidade)
      }),
    )
    const { atualizarEntidade } = await carregarClienteLimpo()

    await atualizarEntidade(organizacao.id, { nome: "Prefeitura de Ecoporanga" })

    expect(corpo).toEqual({ name: "Prefeitura de Ecoporanga", unit: null, entityType: "CAMARA", executiveAgency: false })
  })
})

describe("senha provisória", () => {
  it("cadastro sem a senha na resposta diz o que fazer, em vez de devolver acesso inutilizável", async () => {
    servidor.use(
      http.get(`${urlDaApi}/organizations/${organizacao.id}`, () => HttpResponse.json(organizacao)),
      // Sem a senha não há como entregar o acesso — e o cadastro já foi gravado.
      http.post(`${urlDaApi}/users`, () => HttpResponse.json(usuarioApi)),
    )
    const { criarUsuario } = await carregarClienteLimpo()

    await expect(
      criarUsuario({
        nome: "Maria Costa",
        cpf: "111.444.777-35",
        email: "maria@x.gov.br",
        cargo: "Servidora",
        perfilAcesso: "servidor",
        entidadeId: organizacao.id,
      }),
    ).rejects.toThrow(/recuperação de senha/)
  })
})

describe("redefinirSenhaDeUsuario", () => {
  it("devolve a senha sorteada para ser entregue", async () => {
    let metodo = ""
    servidor.use(
      http.post(`${urlDaApi}/users/:id/password-reset`, ({ request }) => {
        metodo = request.method
        return HttpResponse.json({ provisionalPassword: SENHA_SORTEADA })
      }),
    )
    const { redefinirSenhaDeUsuario } = await carregarClienteLimpo()

    await expect(redefinirSenhaDeUsuario(usuarioApi.id)).resolves.toBe(SENHA_SORTEADA)
    expect(metodo).toBe("POST")
  })

  it("resposta sem a senha vira erro que diz o que fazer, e não silêncio", async () => {
    servidor.use(
      http.post(`${urlDaApi}/users/:id/password-reset`, () => HttpResponse.json({})),
    )
    const { redefinirSenhaDeUsuario } = await carregarClienteLimpo()

    // A senha já foi trocada no servidor a esta altura: fingir que nada
    // aconteceu deixaria a pessoa sem acesso e sem explicação.
    await expect(redefinirSenhaDeUsuario(usuarioApi.id)).rejects.toThrow(/A senha nova não apareceu\./)
  })
})

describe("revelarCpf", () => {
  it("devolve o número inteiro do servidor indicado", async () => {
    let caminho = ""
    servidor.use(
      http.get(`${urlDaApi}/users/:id/cpf`, ({ params }) => {
        caminho = String(params.id)
        return HttpResponse.json({ cpf: "11144477735" })
      }),
    )
    const { revelarCpf } = await carregarClienteLimpo()

    await expect(revelarCpf(usuarioApi.id)).resolves.toBe("11144477735")
    expect(caminho).toBe(usuarioApi.id)
  })

  it("resposta sem o CPF é dita, e não vira número em branco na tela", async () => {
    servidor.use(http.get(`${urlDaApi}/users/:id/cpf`, () => HttpResponse.json({})))
    const { revelarCpf } = await carregarClienteLimpo()

    await expect(revelarCpf(usuarioApi.id)).rejects.toThrow(/não devolveu o CPF/)
  })
})

describe("timbre do órgão", () => {
  const ORGAO = organizacao.id

  it("traz o timbre vigente, com a versão que o arquivo gerado registra", async () => {
    servidor.use(
      http.get(`${urlDaApi}/organizations/:id/letterhead`, () =>
        HttpResponse.json({
          hasLogo: true,
          headerText: "PREFEITURA DE ECOPORANGA",
          footerText: "Rua Principal, 100",
          version: 7,
        }),
      ),
    )
    const { obterTimbre } = await carregarClienteLimpo()

    expect(await obterTimbre(ORGAO)).toEqual({
      temBrasao: true,
      cabecalho: "PREFEITURA DE ECOPORANGA",
      rodape: "Rua Principal, 100",
      versao: 7,
    })
  })

  it("órgão sem timbre vem com os campos vazios, e não indefinidos", async () => {
    servidor.use(
      http.get(`${urlDaApi}/organizations/:id/letterhead`, () => HttpResponse.json({})),
    )
    const { obterTimbre } = await carregarClienteLimpo()

    // A tela põe estes valores em `<textarea>`: `undefined` faria o React
    // reclamar de campo não controlado.
    expect(await obterTimbre(ORGAO)).toEqual({
      temBrasao: false,
      cabecalho: "",
      rodape: "",
      versao: 1,
    })
  })

  it("salvar os textos manda cabeçalho e rodapé", async () => {
    let corpo: Record<string, unknown> = {}
    servidor.use(
      http.put(`${urlDaApi}/organizations/:id/letterhead`, async ({ request }) => {
        corpo = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ hasLogo: false, headerText: "A", footerText: "B", version: 2 })
      }),
    )
    const { salvarTextosDoTimbre } = await carregarClienteLimpo()

    const salvo = await salvarTextosDoTimbre(ORGAO, "A", "B")

    expect(corpo).toEqual({ headerText: "A", footerText: "B" })
    expect(salvo.versao).toBe(2)
  })

  it("o brasão sobe como arquivo, e remover preserva os textos", async () => {
    servidor.use(
      http.put(`${urlDaApi}/organizations/:id/letterhead/logo`, () =>
        HttpResponse.json({ hasLogo: true, headerText: "A", footerText: "B", version: 3 }),
      ),
      http.delete(`${urlDaApi}/organizations/:id/letterhead/logo`, () =>
        HttpResponse.json({ hasLogo: false, headerText: "A", footerText: "B", version: 4 }),
      ),
    )
    const { enviarBrasao, removerBrasao } = await carregarClienteLimpo()

    const comBrasao = await enviarBrasao(
      ORGAO,
      new File([new Uint8Array([137, 80])], "brasao.png", { type: "image/png" }),
    )
    expect(comBrasao.temBrasao).toBe(true)

    const sem = await removerBrasao(ORGAO)
    expect(sem.temBrasao).toBe(false)
    expect(sem.cabecalho).toBe("A")
  })

  it("órgão sem brasão devolve nulo, e a prévia cai para o texto", async () => {
    servidor.use(
      http.get(`${urlDaApi}/organizations/:id/letterhead/logo`, () =>
        new HttpResponse(null, { status: 404 }),
      ),
    )
    const { obterBrasao } = await carregarClienteLimpo()

    expect(await obterBrasao(ORGAO)).toBeNull()
  })
})

describe("listarServidoresDoOrgao", () => {
  it("traz os colegas com o CPF como o servidor manda — mascarado —, e cargo e matrícula ausentes como nulos", async () => {
    servidor.use(
      http.get(`${urlDaApi}/staff`, () =>
        HttpResponse.json([
          { id: "u-ana", name: "Ana Souza", jobTitle: "Analista", registrationNumber: "0042", cpf: "***.533.447-**" },
          { id: "u-jose", name: "José Pereira", cpf: "***.982.247-**" },
        ]),
      ),
    )
    const { listarServidoresDoOrgao } = await carregarClienteLimpo()

    expect(await listarServidoresDoOrgao()).toEqual([
      { id: "u-ana", nome: "Ana Souza", cargo: "Analista", matricula: "0042", cpf: "***.533.447-**" },
      { id: "u-jose", nome: "José Pereira", cargo: null, matricula: null, cpf: "***.982.247-**" },
    ])
  })
})
