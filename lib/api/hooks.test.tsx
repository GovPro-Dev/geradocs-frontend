import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, renderHook, waitFor } from "@testing-library/react"
import type { ReactNode } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import * as authoring from "@/lib/api/authoring-client"
import * as api from "@/lib/api/client"
import * as hooks from "@/lib/api/hooks"
import { chaves } from "@/lib/api/hooks"
import * as procurement from "@/lib/api/procurement-client"
import { registrarSalvamento } from "@/lib/navegador/salvar-antes-de-sair"

/**
 * Os hooks não são invólucro burro do TanStack Query.
 *
 * O que eles decidem é **o que fica velho quando algo muda** — e essa é uma
 * regra de produto, não de biblioteca. Citar o PCA grava texto no documento, e
 * por isso precisa invalidar as seções e o corpo; separar essas invalidações
 * deixaria a tela mostrando uma estrutura e o corpo de outra.
 *
 * Ficaram fora do gate de cobertura até 22/08/2026, sob a justificativa de que
 * "testá-los mediria o TanStack, não o produto". A justificativa envelheceu: as
 * escolhas de invalidação se acumularam e nenhuma estava verificada.
 */
vi.mock("@/lib/api/client", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/api/client")>()
  return Object.fromEntries(
    Object.keys(real).map((nome) => [nome, vi.fn()]),
  ) as unknown as typeof import("@/lib/api/client")
})

vi.mock("@/lib/api/authoring-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/authoring-client")>()),
  gerarRascunhoDaSecaoComFontes: vi.fn(),
  lerPropostaPendenteDaSecao: vi.fn(),
  rejeitarPropostaDeIa: vi.fn(),
}))

vi.mock("@/lib/api/procurement-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/procurement-client")>()),
  atualizarAlternativaDeMercado: vi.fn(),
  removerAlternativaDeMercado: vi.fn(),
}))

const PROCESSO = "3f2b1a00-1111-4222-8333-444455556666"
const ENTIDADE = "1b7c8e10-2d3f-4a5b-8c9d-0e1f2a3b4c5d"
const FICHA = { email: "", endereco: "", ug: "020101", secretario: "", decretoDeNomeacao: "" }

function ambiente() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } },
  })
  const invalidou = vi.spyOn(queryClient, "invalidateQueries")
  const gravou = vi.spyOn(queryClient, "setQueryData")
  const limpou = vi.spyOn(queryClient, "clear")
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  )
  return { queryClient, invalidou, gravou, limpou, wrapper }
}

/** As chaves que a mutação mandou recarregar, em texto comparável. */
function invalidadas(invalidou: { mock: { calls: unknown[][] } }) {
  return invalidou.mock.calls.map((chamada) =>
    JSON.stringify((chamada[0] as { queryKey?: unknown } | undefined)?.queryKey ?? null),
  )
}

/**
 * As mutações têm entradas e saídas diferentes; o teste só precisa de `mutate`.
 * Sem este apontamento, cada laço vira uma união que o compilador não aceita.
 */
type Mutacao = { mutate: (entrada: never) => void; isError: boolean }
type FuncaoDaApi = (...args: never[]) => unknown

const comoMutacao = (usar: () => unknown) => usar as () => Mutacao
const mockDaApi = (funcao: FuncaoDaApi) => vi.mocked(funcao) as unknown as ReturnType<typeof vi.fn>

const chave = (valor: unknown) => JSON.stringify(valor)

beforeEach(() => {
  vi.clearAllMocks()
})

afterEach(() => {
  vi.useRealTimers()
})

describe("consultas: cada uma pede ao servidor o que a sua chave promete", () => {
  const consultas: Array<[string, () => unknown, unknown, FuncaoDaApi]> = [
    ["useSessao", () => hooks.useSessao(), chaves.sessao, api.getSessao],
    ["useEstatisticas", () => hooks.useEstatisticas(), chaves.estatisticas, api.getEstatisticas],
    ["useProcessos", () => hooks.useProcessos(), chaves.processos({}), api.getProcessos],
    ["useProcesso", () => hooks.useProcesso(PROCESSO), chaves.processo(PROCESSO), api.getProcesso],
    // Uma consulta, duas leituras: `useSecoes` recorta as seções do mesmo
    // documento que `useDocumentoEmElaboracao` devolve inteiro (§80).
    [
      "useSecoes",
      () => hooks.useSecoes(PROCESSO, "ETP"),
      chaves.secoes(PROCESSO, "ETP"),
      api.getDocumento,
    ],
    [
      "useDocumentoEmElaboracao",
      () => hooks.useDocumentoEmElaboracao(PROCESSO, "ETP"),
      chaves.secoes(PROCESSO, "ETP"),
      api.getDocumento,
    ],
    ["useDocumentos", () => hooks.useDocumentos(), chaves.documentos, api.getDocumentos],
    [
      "useResumoDocumentos",
      () => hooks.useResumoDocumentos(),
      chaves.resumoDocumentos,
      api.getResumoDocumentos,
    ],
    [
      "useHistoricoVersoes",
      () => hooks.useHistoricoVersoes(PROCESSO, "ETP"),
      chaves.historicoVersoes(PROCESSO, "ETP"),
      api.getHistoricoVersoes,
    ],
    [
      "useCorpoDocumento",
      () => hooks.useCorpoDocumento(PROCESSO, "ETP"),
      ["corpo-documento", PROCESSO, "ETP"],
      api.getCorpoDocumento,
    ],
    [
      "useVersoesComTexto",
      () => hooks.useVersoesComTexto(PROCESSO, "ETP"),
      ["versoes-com-texto", PROCESSO, "ETP"],
      api.getVersoesComTexto,
    ],
    [
      "useConsolidacaoDaDemanda",
      () => hooks.useConsolidacaoDaDemanda(PROCESSO),
      ["consolidacao-demanda", PROCESSO],
      api.getConsolidacaoDaDemanda,
    ],
    [
      "useVersaoZero",
      () => hooks.useVersaoZero(PROCESSO, "ETP"),
      ["versao-zero", PROCESSO, "ETP"],
      api.situacaoDaVersaoZero,
    ],
    [
      "useComparacaoDeVersoes",
      () => hooks.useComparacaoDeVersoes(PROCESSO, "ETP", 1, 2),
      ["comparacao-versoes", PROCESSO, "ETP", 1, 2],
      api.compararVersoes,
    ],
    ["useEntidades", () => hooks.useEntidades(), chaves.entidades, api.getEntidades],
    [
      "useConfigTenant",
      () => hooks.useConfigTenant(ENTIDADE),
      chaves.tenant(ENTIDADE),
      api.getConfigTenant,
    ],
    ["useUsuarios", () => hooks.useUsuarios(ENTIDADE), chaves.usuarios(ENTIDADE, ""), api.getUsuarios],
    ["useAuditoria", () => hooks.useAuditoria(), chaves.auditoria({}), api.getAuditoria],
  ]

  it.each(consultas)("%s", async (_nome, usar, chaveEsperada, funcao) => {
    const { queryClient, wrapper } = ambiente()
    mockDaApi(funcao).mockResolvedValue("ok")

    renderHook(comoMutacao(usar), { wrapper })

    await waitFor(() => expect(funcao).toHaveBeenCalled())
    expect(queryClient.getQueryData(chaveEsperada as readonly unknown[])).toBe("ok")
  })
})

describe("consultas que só disparam quando têm o que perguntar", () => {
  const desligadas: Array<[string, () => unknown, FuncaoDaApi]> = [
    ["useProcesso sem id", () => hooks.useProcesso(""), api.getProcesso],
    ["useSecoes sem id", () => hooks.useSecoes("", "ETP"), api.getDocumento],
    ["useSecoes para documento ausente", () => hooks.useSecoes(PROCESSO, "Aviso", false), api.getDocumento],
    ["useCorpoDocumento sem id", () => hooks.useCorpoDocumento("", "ETP"), api.getCorpoDocumento],
    ["useVersoesComTexto sem id", () => hooks.useVersoesComTexto("", "ETP"), api.getVersoesComTexto],
    ["useHistoricoVersoes sem id", () => hooks.useHistoricoVersoes("", "ETP"), api.getHistoricoVersoes],
    [
      "useConsolidacaoDaDemanda sem id",
      () => hooks.useConsolidacaoDaDemanda(""),
      api.getConsolidacaoDaDemanda,
    ],
    [
      "useVersaoZero desligado depois da v1",
      () => hooks.useVersaoZero(PROCESSO, "ETP", false),
      api.situacaoDaVersaoZero,
    ],
    [
      "useComparacaoDeVersoes sem as duas versões",
      () => hooks.useComparacaoDeVersoes(PROCESSO, "ETP", 1, null),
      api.compararVersoes,
    ],
    [
      "usePrevisaoNoPca sem id",
      () => hooks.usePrevisaoNoPca(""),
      api.getVerificacaoPca,
    ],
  ]

  it.each(desligadas)("%s não chama o servidor", async (_nome, usar, funcao) => {
    const { wrapper } = ambiente()

    renderHook(comoMutacao(usar), { wrapper })

    // Pedir a comparação antes de escolher as duas versões traria um 400 a cada
    // abertura de painel — e o erro apareceria para quem não fez nada errado.
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(funcao).not.toHaveBeenCalled()
  })
})

describe("sessão", () => {
  it("entrar guarda a sessão e recarrega tudo no escopo do novo usuário", async () => {
    const { wrapper, gravou, invalidou } = ambiente()
    const sessao = { usuario: { id: "u1", perfilAcesso: "servidor" } }
    vi.mocked(api.login).mockResolvedValue(sessao as never)

    const { result } = renderHook(() => hooks.useLogin(), { wrapper })
    result.current.mutate({ identificador: "333", senha: "s" })

    await waitFor(() => expect(api.login).toHaveBeenCalledWith("333", "s"))
    await waitFor(() => expect(gravou).toHaveBeenCalledWith(chaves.sessao, sessao))
    // Sem invalidar tudo, a lista do usuário anterior continuaria na tela.
    expect(invalidou).toHaveBeenCalledWith()
  })

  it("sair zera a sessão e limpa o cache inteiro, e os rascunhos da aba", async () => {
    const { wrapper, gravou, limpou } = ambiente()
    vi.mocked(api.logout).mockResolvedValue(undefined)
    window.sessionStorage.setItem("geradocs:rascunho:nota:1", "{}")

    const { result } = renderHook(() => hooks.useLogout(), { wrapper })
    result.current.mutate()

    // Invalidar não bastaria: os dados do usuário anterior seguiriam em memória
    // até a próxima consulta responder.
    await waitFor(() => expect(limpou).toHaveBeenCalled())
    expect(gravou).toHaveBeenCalledWith(chaves.sessao, null)
    // O texto de um documento público não fica para quem usar a aba depois (decisão 150).
    expect(window.sessionStorage.getItem("geradocs:rascunho:nota:1")).toBeNull()
  })

  it("sair grava antes o texto por salvar, com a sessão ainda valendo (§163)", async () => {
    const { wrapper } = ambiente()
    const ordem: string[] = []
    vi.mocked(api.logout).mockImplementation(() => {
      ordem.push("saiu")
      return Promise.resolve()
    })
    const cancelar = registrarSalvamento(async () => {
      await Promise.resolve()
      ordem.push("gravou")
    })

    const { result } = renderHook(() => hooks.useLogout(), { wrapper })
    result.current.mutate()

    await waitFor(() => expect(ordem).toEqual(["gravou", "saiu"]))
    cancelar()
  })

  it("diz na hora se ainda há sessão, para quem grava ao fechar a tela", () => {
    const { wrapper, queryClient } = ambiente()
    const { result } = renderHook(() => hooks.useTemSessao(), { wrapper })
    expect(result.current()).toBe(false)
    queryClient.setQueryData(chaves.sessao, { usuario: {} })
    expect(result.current()).toBe(true)
    queryClient.setQueryData(chaves.sessao, null)
    expect(result.current()).toBe(false)
  })

  it("o perfil sai da sessão, e é indefinido enquanto ela não chega", async () => {
    const { wrapper } = ambiente()
    vi.mocked(api.getSessao).mockResolvedValue(undefined as never)

    const semSessao = renderHook(() => hooks.usePerfil(), { wrapper })
    expect(semSessao.result.current).toBeUndefined()

    const outro = ambiente()
    vi.mocked(api.getSessao).mockResolvedValue({
      usuario: { perfilAcesso: "coordenador" },
    } as never)
    const comSessao = renderHook(() => hooks.usePerfil(), { wrapper: outro.wrapper })
    await waitFor(() => expect(comSessao.result.current).toBe("coordenador"))
  })

  const doPerfil: Array<[string, () => { mutate: (v: never) => void }, never, FuncaoDaApi]> = [
    ["useRecuperarSenha", () => hooks.useRecuperarSenha(), "a@b.gov.br" as never, api.recuperarSenha],
    [
      "useRedefinirSenha",
      () => hooks.useRedefinirSenha(),
      { token: "t", senha: "s" } as never,
      api.resetarSenha,
    ],
  ]

  it.each(doPerfil)("%s repassa o que a tela informou", async (_nome, usar, entrada, funcao) => {
    const { wrapper } = ambiente()
    mockDaApi(funcao).mockResolvedValue(undefined)

    const { result } = renderHook(comoMutacao(usar), { wrapper })
    result.current.mutate(entrada)

    await waitFor(() => expect(funcao).toHaveBeenCalled())
  })

  it("trocar a própria senha grava a sessão nova sem recarregar tudo", async () => {
    const sessao = { usuario: { id: "u1", precisaTrocarSenha: false } }
    const { wrapper, gravou } = ambiente()
    vi.mocked(api.trocarPropriaSenha).mockResolvedValue(sessao as never)

    const { result } = renderHook(() => hooks.useTrocarPropriaSenha(), { wrapper })
    result.current.mutate({ atual: "a-que-veio", nova: "a-que-escolhi" })

    // Gravar em vez de invalidar: a resposta já traz o usuário sem o marcador,
    // e invalidar faria o aviso de senha provisória piscar de volta.
    await waitFor(() => expect(gravou).toHaveBeenCalledWith(chaves.sessao, sessao))
  })
})

describe("processo: o que fica velho quando ele muda", () => {
  it("criar recarrega a listagem e os indicadores", async () => {
    const { wrapper, invalidou } = ambiente()
    vi.mocked(api.criarProcesso).mockResolvedValue({ id: PROCESSO } as never)

    const { result } = renderHook(() => hooks.useCriarProcesso(), { wrapper })
    result.current.mutate({ objeto: "Papel" } as never)

    await waitFor(() => expect(invalidadas(invalidou)).toContain(chave(["processos"])))
    expect(invalidadas(invalidou)).toContain(chave(chaves.estatisticas))
  })

  it("editar grava o processo em cache e recarrega só a listagem", async () => {
    const { wrapper, invalidou, gravou } = ambiente()
    const processo = { id: PROCESSO }
    vi.mocked(api.atualizarProcesso).mockResolvedValue(processo as never)

    const { result } = renderHook(() => hooks.useAtualizarProcesso(), { wrapper })
    result.current.mutate({ id: PROCESSO, objeto: "Papel A4" })

    // Gravar em vez de invalidar evita a ida e volta que faria a tela piscar
    // com o valor antigo antes de mostrar o novo.
    await waitFor(() => expect(gravou).toHaveBeenCalledWith(chaves.processo(PROCESSO), processo))
    expect(invalidadas(invalidou)).toContain(chave(["processos"]))
  })

  it("encerrar e reabrir recarregam listagem, processo e indicadores", async () => {
    for (const [usar, entrada, funcao] of [
      [() => hooks.useEncerrarProcesso(), { processoId: PROCESSO }, api.encerrarProcesso],
      [
        () => hooks.useReabrirProcesso(),
        { processoId: PROCESSO, motivo: "Retificar o ETP." },
        api.reabrirProcesso,
      ],
    ] as const) {
      const { wrapper, invalidou } = ambiente()
      mockDaApi(funcao).mockResolvedValue({ id: PROCESSO })

      const { result } = renderHook(comoMutacao(usar), { wrapper })
      result.current.mutate(entrada as never)

      await waitFor(() =>
        expect(invalidadas(invalidou)).toContain(chave(chaves.processo(PROCESSO))),
      )
      expect(invalidadas(invalidou)).toContain(chave(["processos"]))
      expect(invalidadas(invalidou)).toContain(chave(chaves.estatisticas))
    }
  })

  it("reabrir grava em cache o processo que o servidor devolveu, e recarrega a trilha", async () => {
    const { wrapper, invalidou, gravou } = ambiente()
    const reaberto = { id: PROCESSO, status: "rascunho" }
    vi.mocked(api.reabrirProcesso).mockResolvedValue(reaberto as never)

    const { result } = renderHook(() => hooks.useReabrirProcesso(), { wrapper })
    result.current.mutate({ processoId: PROCESSO, motivo: "Retificar o ETP." })

    // Gravar além de invalidar: a capa, a Cotação e os documentos leem o encerramento desta
    // chave, e só invalidar deixaria o processo encerrado na tela até a nova consulta voltar.
    await waitFor(() => expect(gravou).toHaveBeenCalledWith(chaves.processo(PROCESSO), reaberto))
    expect(api.reabrirProcesso).toHaveBeenCalledWith(PROCESSO, "Retificar o ETP.")
    // A reabertura vira evento na trilha, com o motivo.
    expect(invalidadas(invalidou)).toContain(chave(chaves.trilha(PROCESSO)))
  })

  it("encerrar grava em cache o processo que o servidor devolveu, e recarrega a trilha", async () => {
    const { wrapper, invalidou, gravou } = ambiente()
    const encerrado = { id: PROCESSO, status: "concluido", encerradoEm: "2026-12-22T10:00:00-03:00" }
    vi.mocked(api.encerrarProcesso).mockResolvedValue(encerrado as never)

    const { result } = renderHook(() => hooks.useEncerrarProcesso(), { wrapper })
    result.current.mutate({ processoId: PROCESSO, justificativa: "Contratação cancelada." })

    // Gravar além de invalidar: só invalidar deixava "Encerrar Processo" habilitado na capa
    // entre a resposta do servidor e a nova consulta.
    await waitFor(() => expect(gravou).toHaveBeenCalledWith(chaves.processo(PROCESSO), encerrado))
    expect(api.encerrarProcesso).toHaveBeenCalledWith(PROCESSO, "Contratação cancelada.")
    // O encerramento vira evento na trilha, com a justificativa.
    expect(invalidadas(invalidou)).toContain(chave(chaves.trilha(PROCESSO)))
    expect(invalidadas(invalidou)).toContain(chave(chaves.processo(PROCESSO)))
  })

  it("encerrar sem justificativa manda string vazia, e não indefinido", async () => {
    const { wrapper } = ambiente()
    vi.mocked(api.encerrarProcesso).mockResolvedValue({ id: PROCESSO } as never)

    const { result } = renderHook(() => hooks.useEncerrarProcesso(), { wrapper })
    result.current.mutate({ processoId: PROCESSO })

    await waitFor(() => expect(api.encerrarProcesso).toHaveBeenCalledWith(PROCESSO, ""))
  })
})

describe("documento: seções, estrutura e geração", () => {
  it("salvar seção recarrega as seções do documento", async () => {
    const { wrapper, invalidou } = ambiente()
    vi.mocked(api.atualizarSecao).mockResolvedValue({ id: "1" } as never)

    const { result } = renderHook(() => hooks.useAtualizarSecao(PROCESSO, "ETP"), { wrapper })
    result.current.mutate({ secaoId: "1", conteudo: "texto" })

    await waitFor(() =>
      expect(invalidadas(invalidou)).toContain(chave(chaves.secoes(PROCESSO, "ETP"))),
    )
  })

  it("a seção salva entra já no cache, sem mexer nas outras: quem volta ao editor vê o que gravou (§163)", async () => {
    // Sem isto, sair e voltar mostrava o texto de antes, e sair de novo o
    // gravava por cima do novo.
    const { wrapper, queryClient } = ambiente()
    const documento = { versao: 0, secoes: [{ id: "1", conteudo: "antigo" }, { id: "2", conteudo: "outra" }] }
    queryClient.setQueryDefaults(chaves.secoes(PROCESSO, "ETP"), { gcTime: Infinity })
    queryClient.setQueryData(chaves.secoes(PROCESSO, "ETP"), documento)
    vi.mocked(api.atualizarSecao).mockResolvedValue({ id: "1", conteudo: "novo" } as never)

    const { result } = renderHook(() => hooks.useAtualizarSecao(PROCESSO, "ETP"), { wrapper })
    await result.current.mutateAsync({ secaoId: "1", conteudo: "novo" })

    expect(queryClient.getQueryData(chaves.secoes(PROCESSO, "ETP"))).toEqual({
      versao: 0,
      secoes: [{ id: "1", conteudo: "novo" }, { id: "2", conteudo: "outra" }],
    })
  })

  it("gerar o rascunho repassa a orientação e não recarrega o documento", async () => {
    const { wrapper, invalidou } = ambiente()
    vi.mocked(authoring.gerarRascunhoDaSecaoComFontes).mockResolvedValue({ content: "rascunho" } as never)

    const { result } = renderHook(() => hooks.useGerarRascunhoDaSecao(PROCESSO, "TR"), { wrapper })
    result.current.mutate({ secaoId: "1", rascunho: "texto anterior", orientacao: "Enfatizar lotes." })

    await waitFor(() =>
      expect(authoring.gerarRascunhoDaSecaoComFontes).toHaveBeenCalledWith(
        PROCESSO, "TR", "1", "texto anterior", "Enfatizar lotes.", "redigir",
      ),
    )
    expect(invalidadas(invalidou)).not.toContain(chave(chaves.secoes(PROCESSO, "TR")))
  })

  it("completar pede o modo de completar o texto escrito", async () => {
    const { wrapper } = ambiente()
    vi.mocked(authoring.gerarRascunhoDaSecaoComFontes).mockResolvedValue({ content: "completo" } as never)

    const { result } = renderHook(() => hooks.useGerarRascunhoDaSecao(PROCESSO, "ETP"), { wrapper })
    result.current.mutate({ secaoId: "4", rascunho: "texto do servidor", modo: "completar" })

    await waitFor(() =>
      expect(authoring.gerarRascunhoDaSecaoComFontes).toHaveBeenCalledWith(
        PROCESSO, "ETP", "4", "texto do servidor", undefined, "completar",
      ),
    )
  })

  it("salvar seção repassa processo e tipo, que a tela não precisa repetir", async () => {
    const { wrapper } = ambiente()
    vi.mocked(api.atualizarSecao).mockResolvedValue({ id: "1" } as never)

    const { result } = renderHook(() => hooks.useAtualizarSecao(PROCESSO, "ETP"), { wrapper })
    result.current.mutate({ secaoId: "2", conteudo: "texto", justificativaDispensa: "não se aplica" })

    await waitFor(() =>
      expect(api.atualizarSecao).toHaveBeenCalledWith({
        processoId: PROCESSO,
        tipo: "ETP",
        secaoId: "2",
        conteudo: "texto",
        justificativaDispensa: "não se aplica",
      }),
    )
  })

  it("acrescentar, renomear, excluir e reordenar invalidam as mesmas consultas", async () => {
    const acoes = ["acrescentar", "renomear", "excluir", "reordenar"] as const
    const entradas = [
      { titulo: "Memória de cálculo", ancora: "4", subtopico: true },
      { secaoId: "4.1", titulo: "Novo título" },
      "4.1",
      ["4.1", "4.2"],
    ]
    const funcoes = [
      api.acrescentarSecaoDoDocumento,
      api.renomearSecaoDoDocumento,
      api.excluirSecaoDoDocumento,
      api.reordenarSecoesDoDocumento,
    ] as const

    for (let i = 0; i < acoes.length; i += 1) {
      const { wrapper, invalidou } = ambiente()
      const funcao = funcoes[i]!
      mockDaApi(funcao).mockResolvedValue({})

      const { result } = renderHook(() => hooks.useEstruturaDoDocumento(PROCESSO, "ETP"), { wrapper })
      result.current[acoes[i]!].mutate(entradas[i] as never)

      // Separar as invalidações deixaria a tela mostrando uma estrutura e o
      // corpo de outra.
      await waitFor(() =>
        expect(invalidadas(invalidou)).toContain(chave(chaves.secoes(PROCESSO, "ETP"))),
      )
      expect(invalidadas(invalidou)).toContain(chave(["corpo-documento"]))
      expect(funcao).toHaveBeenCalled()
    }
  })

  it("gerar o documento recarrega tudo que depende dele", async () => {
    const { wrapper, invalidou } = ambiente()
    vi.mocked(api.gerarDocumento).mockResolvedValue({ id: "d1" } as never)

    const { result } = renderHook(() => hooks.useGerarDocumento(), { wrapper })
    result.current.mutate({ processoId: PROCESSO, tipo: "ETP" } as never)

    await waitFor(() => expect(invalidadas(invalidou)).toContain(chave(chaves.documentos)))
    // A geração muda o acervo, o resumo, os indicadores, a listagem, as seções,
    // as versões e o corpo. Esquecer um deixa uma tela contando outra história.
    for (const esperada of [
      chaves.resumoDocumentos,
      chaves.estatisticas,
      ["processos"],
      ["secoes"],
      ["versoes"],
      ["corpo-documento"],
      ["versoes-com-texto"],
      ["versao-zero"],
      chaves.processo(PROCESSO),
      // A geração preenche a versão que atendeu os apontamentos (ADR-114).
      chaves.apontamentosDosDocumentos(PROCESSO),
      chaves.manifestacoes(PROCESSO),
      ["manifestacao", PROCESSO],
    ]) {
      expect(invalidadas(invalidou)).toContain(chave(esperada))
    }
  })
})

describe("previsão no PCA", () => {
  it("marcar recarrega só a verificação", async () => {
    const { wrapper, invalidou } = ambiente()
    vi.mocked(api.declararPrevisaoNoPca).mockResolvedValue({} as never)

    const { result } = renderHook(() => hooks.usePrevisaoNoPca(PROCESSO), { wrapper })
    result.current.marcar.mutate({ demanda: "Papel A4", codigo: "2026-0142" })

    await waitFor(() =>
      expect(invalidadas(invalidou)).toContain(chave(["previsao-pca", PROCESSO])),
    )
    expect(invalidadas(invalidou)).not.toContain(chave(chaves.secoes(PROCESSO, "ETP")))
  })

  it("importar o plano recarrega os planos e as verificações que dependem deles", async () => {
    const { wrapper, invalidou } = ambiente()
    vi.mocked(api.getPlanosPca).mockResolvedValue([] as never)
    vi.mocked(api.importarPlanoPca).mockResolvedValue({ ano: 2026 } as never)

    const { result } = renderHook(() => hooks.usePlanosPca(), { wrapper })
    await waitFor(() => expect(api.getPlanosPca).toHaveBeenCalled())
    result.current.importar.mutate({
      ano: 2026,
      arquivo: new File(["1;Papel"], "pca.csv", { type: "text/csv" }),
    })

    await waitFor(() => expect(invalidadas(invalidou)).toContain(chave(["planos-pca"])))
    // Sem isto, a seção do inciso II continuaria dizendo "nenhum PCA anexado"
    // depois de a pessoa anexar um.
    expect(invalidadas(invalidou)).toContain(chave(["previsao-pca"]))
  })
})

describe("cadastros", () => {
  it("mexer em entidade recarrega a lista, e remover recarrega também os usuários", async () => {
    const criar = ambiente()
    vi.mocked(api.criarEntidade).mockResolvedValue({} as never)
    const nova = renderHook(() => hooks.useCriarEntidade(), { wrapper: criar.wrapper })
    nova.result.current.mutate({ nome: "Entidade" } as never)
    await waitFor(() =>
      expect(invalidadas(criar.invalidou)).toContain(chave(chaves.entidades)),
    )

    const remover = ambiente()
    vi.mocked(api.removerEntidade).mockResolvedValue(undefined as never)
    const saiu = renderHook(() => hooks.useRemoverEntidade(), { wrapper: remover.wrapper })
    saiu.result.current.mutate(ENTIDADE)
    // Os usuários da entidade removida saem junto; deixá-los em cache mostraria
    // gente de um órgão que não existe mais.
    await waitFor(() => expect(invalidadas(remover.invalidou)).toContain(chave(["usuarios"])))
    expect(invalidadas(remover.invalidou)).toContain(chave(chaves.entidades))
  })

  it("mexer em usuário recarrega usuários e entidades", async () => {
    for (const [usar, entrada, funcao] of [
      [() => hooks.useCriarUsuario(), { nome: "Maria" }, api.criarUsuario],
      [() => hooks.useAtualizarUsuario(), { id: "u1", nome: "Maria" }, api.atualizarUsuario],
      [() => hooks.useRemoverUsuario(), "u1", api.removerUsuario],
      [
        () => hooks.useTransferirUsuario(),
        { userId: "u1", sourceOrganizationId: ENTIDADE, destinationOrganizationId: "o2", reason: "Remanejamento" },
        api.transferirUsuario,
      ],
    ] as const) {
      const { wrapper, invalidou } = ambiente()
      mockDaApi(funcao).mockResolvedValue({})

      const { result } = renderHook(comoMutacao(usar), { wrapper })
      result.current.mutate(entrada as never)

      await waitFor(() => expect(invalidadas(invalidou)).toContain(chave(["usuarios"])))
      // A contagem de servidores aparece no cartão da entidade.
      expect(invalidadas(invalidou)).toContain(chave(chaves.entidades))
      // E a da entidade do coordenador decide se o botão de cadastro abre.
      expect(invalidadas(invalidou)).toContain(chave(["tenant"]))
    }
  })

  it("mudar o limite de usuários recarrega as entidades e a entidade alterada", async () => {
    const { wrapper, invalidou } = ambiente()
    vi.mocked(api.atualizarEntidade).mockResolvedValue({ id: ENTIDADE } as never)

    const { result } = renderHook(() => hooks.useAtualizarEntidade(), { wrapper })
    result.current.mutate({ id: ENTIDADE, limiteUsuarios: 12 })

    await waitFor(() => expect(invalidadas(invalidou)).toContain(chave(chaves.tenant(ENTIDADE))))
    expect(api.atualizarEntidade).toHaveBeenCalledWith(ENTIDADE, { limiteUsuarios: 12 })
    expect(invalidadas(invalidou)).toContain(chave(chaves.entidades))
  })

  it("salvar a configuração grava o tenant e recarrega a sessão", async () => {
    const { wrapper, invalidou, gravou } = ambiente()
    const tenant = { id: ENTIDADE }
    vi.mocked(api.atualizarConfigTenant).mockResolvedValue(tenant as never)

    const { result } = renderHook(() => hooks.useAtualizarConfigTenant(ENTIDADE), { wrapper })
    result.current.mutate({ timbrado: false })

    await waitFor(() => expect(gravou).toHaveBeenCalledWith(chaves.tenant(ENTIDADE), tenant))
    // A sessão carrega a entidade; sem recarregá-la, a sidebar seguiria com o
    // nome antigo.
    expect(invalidadas(invalidou)).toContain(chave(chaves.sessao))
    expect(invalidadas(invalidou)).toContain(chave(chaves.entidades))
  })

  it("secretaria sem entidade identificada recusa antes de chamar o servidor", async () => {
    for (const usar of [
      () => hooks.useCriarSecretaria(undefined),
      () => hooks.useAtualizarSecretaria(undefined),
      () => hooks.useRemoverSecretaria(undefined),
    ]) {
      const { wrapper } = ambiente()
      const { result } = renderHook(comoMutacao(usar), { wrapper })
      result.current.mutate("Secretaria de Compras" as never)

      // Mandar sem entidade criaria a secretaria no órgão errado, ou em
      // nenhum — e o erro só apareceria depois, na lista.
      await waitFor(() => expect(result.current.isError).toBe(true))
      expect(api.criarSecretaria).not.toHaveBeenCalled()
      expect(api.atualizarSecretaria).not.toHaveBeenCalled()
      expect(api.removerSecretaria).not.toHaveBeenCalled()
    }
  })

  it("secretaria com entidade recarrega a configuração daquele órgão", async () => {
    for (const [usar, entrada, funcao] of [
      [() => hooks.useCriarSecretaria(ENTIDADE), { nome: "Secretaria de Compras", ficha: FICHA }, api.criarSecretaria],
      [
        () => hooks.useAtualizarSecretaria(ENTIDADE),
        { id: "s1", nome: "Secretaria de Educação", ficha: FICHA },
        api.atualizarSecretaria,
      ],
      [() => hooks.useRemoverSecretaria(ENTIDADE), "s1", api.removerSecretaria],
    ] as const) {
      const { wrapper, invalidou } = ambiente()
      mockDaApi(funcao).mockResolvedValue({})

      const { result } = renderHook(comoMutacao(usar), { wrapper })
      result.current.mutate(entrada as never)

      await waitFor(() =>
        expect(invalidadas(invalidou)).toContain(chave(chaves.tenant(ENTIDADE))),
      )
    }
  })

  it("a busca de usuários espera a digitação parar", async () => {
    vi.useFakeTimers()
    const { wrapper } = ambiente()
    vi.mocked(api.getUsuarios).mockResolvedValue([] as never)

    const { rerender } = renderHook(({ busca }) => hooks.useUsuarios(ENTIDADE, busca), {
      wrapper,
      initialProps: { busca: "M" },
    })
    rerender({ busca: "MA" })
    rerender({ busca: "MAT-4471" })

    // Sem o adiamento, "MAT-4471" dispararia oito requisições e a última
    // resposta a chegar poderia não ser a do último termo.
    expect(api.getUsuarios).not.toHaveBeenCalledWith(ENTIDADE, "MAT-4471")
    await act(async () => {
      await vi.advanceTimersByTimeAsync(400)
    })
    expect(api.getUsuarios).toHaveBeenCalledWith(ENTIDADE, "MAT-4471")
  })
})

describe("propostas de IA (ADR-066) e alternativas de mercado", () => {
  it("a proposta pendente é lida da seção, sem guardar nada na memória", async () => {
    const { wrapper } = ambiente()
    vi.mocked(authoring.lerPropostaPendenteDaSecao).mockResolvedValue({ content: "Rascunho." } as never)

    const { result } = renderHook(() => hooks.usePropostaPendente(PROCESSO, "ETP", "4"), { wrapper })

    await waitFor(() => expect(result.current.data).toEqual({ content: "Rascunho." }))
    expect(authoring.lerPropostaPendenteDaSecao).toHaveBeenCalledWith(PROCESSO, "ETP", "4")
  })

  it("sem seção aberta, a pergunta nem é feita", async () => {
    const { wrapper } = ambiente()

    const { result } = renderHook(() => hooks.usePropostaPendente(PROCESSO, "ETP", null), { wrapper })

    expect(result.current.fetchStatus).toBe("idle")
    expect(authoring.lerPropostaPendenteDaSecao).not.toHaveBeenCalled()
  })

  it("limpar a proposta da seção grava 'nada pendente' na chave dela, para a resposta velha não voltar", () => {
    const { wrapper, gravou } = ambiente()

    const { result } = renderHook(() => hooks.useLimparPropostaPendente(PROCESSO, "ETP"), { wrapper })
    act(() => {
      result.current("4")
    })

    expect(gravou).toHaveBeenCalledWith(["proposta-pendente", PROCESSO, "ETP", "4"], null)
  })

  it("rejeitar manda a proposta e o motivo ao servidor", async () => {
    const { wrapper } = ambiente()
    vi.mocked(authoring.rejeitarPropostaDeIa).mockResolvedValue(undefined)

    const { result } = renderHook(() => hooks.useRejeitarPropostaDeIa(PROCESSO, "ETP"), { wrapper })
    result.current.mutate({ secaoId: "4", propostaId: "p-1", motivo: "Não reflete a necessidade." })

    await waitFor(() =>
      expect(authoring.rejeitarPropostaDeIa).toHaveBeenCalledWith(
        PROCESSO, "ETP", "4", "p-1", "Não reflete a necessidade.",
      ),
    )
  })

  it("atualizar uma alternativa de mercado recarrega a lista delas", async () => {
    const { wrapper, invalidou } = ambiente()
    vi.mocked(procurement.atualizarAlternativaDeMercado).mockResolvedValue({ id: "a-1" } as never)

    const { result } = renderHook(() => hooks.useAtualizarAlternativaDeMercado(PROCESSO), { wrapper })
    result.current.mutate({ id: "a-1", dados: { descricao: "Locação" } as never })

    await waitFor(() =>
      expect(invalidadas(invalidou)).toContain(chave(chaves.alternativasMercado(PROCESSO))),
    )
    expect(procurement.atualizarAlternativaDeMercado).toHaveBeenCalledWith(PROCESSO, "a-1", { descricao: "Locação" })
  })
})

describe("remover alternativa de mercado", () => {
  it("remover uma alternativa de mercado recarrega a lista delas", async () => {
    const { wrapper, invalidou } = ambiente()
    vi.mocked(procurement.removerAlternativaDeMercado).mockResolvedValue(undefined as never)

    const { result } = renderHook(() => hooks.useRemoverAlternativaDeMercado(PROCESSO), { wrapper })
    result.current.mutate("a-1")

    await waitFor(() =>
      expect(invalidadas(invalidou)).toContain(chave(chaves.alternativasMercado(PROCESSO))),
    )
    expect(procurement.removerAlternativaDeMercado).toHaveBeenCalledWith(PROCESSO, "a-1")
  })
})

describe("chaves", () => {
  it("entidade ausente vira “sessao” e “todos”, e não undefined na chave", () => {
    // `["tenant", undefined]` e `["tenant", "sessao"]` seriam caches diferentes
    // para a mesma coisa, e um deles nunca seria invalidado.
    expect(chaves.tenant()).toEqual(["tenant", "sessao"])
    expect(chaves.usuarios()).toEqual(["usuarios", "todos", ""])
    expect(chaves.usuarios(ENTIDADE, "maria")).toEqual(["usuarios", ENTIDADE, "maria"])
  })
})

describe("configuração do órgão: de quem é a entidade", () => {
  const DA_SESSAO = "1b7c8e10-2d3f-4a5b-8c9d-0e1f2a3b4c5d"

  it("sem id, consulta a entidade da sessão", async () => {
    const { wrapper } = ambiente()
    vi.mocked(api.getSessao).mockResolvedValue({
      usuario: { id: "u1" },
      entidade: { id: DA_SESSAO },
    } as never)
    vi.mocked(api.getConfigTenant).mockResolvedValue({ id: DA_SESSAO } as never)

    renderHook(() => hooks.useConfigTenant(), { wrapper })

    // O `enabled` exigia um id vindo da tela. As telas que dependem da
    // entidade da própria pessoa chamam sem id — e o seletor de secretaria
    // ficava vazio para sempre, sem erro nenhum aparecer.
    await waitFor(() => expect(api.getConfigTenant).toHaveBeenCalledWith(DA_SESSAO))
  })

  it("quem não tem entidade não pergunta nada", async () => {
    const { wrapper } = ambiente()
    vi.mocked(api.getSessao).mockResolvedValue({
      usuario: { id: "u1" },
      entidade: null,
    } as never)

    const { result } = renderHook(
      () => ({ sessao: hooks.useSessao(), tenant: hooks.useConfigTenant() }),
      { wrapper },
    )

    // Administrador geral não tem órgão: não há configuração a consultar até
    // que ele escolha uma.
    await waitFor(() => expect(result.current.sessao.isSuccess).toBe(true))
    expect(api.getConfigTenant).not.toHaveBeenCalled()
  })

  it("id explícito vence o da sessão", async () => {
    const { wrapper } = ambiente()
    vi.mocked(api.getSessao).mockResolvedValue({
      usuario: { id: "u1" },
      entidade: { id: DA_SESSAO },
    } as never)
    vi.mocked(api.getConfigTenant).mockResolvedValue({ id: "outra" } as never)

    renderHook(() => hooks.useConfigTenant("outra"), { wrapper })

    await waitFor(() => expect(api.getConfigTenant).toHaveBeenCalledWith("outra"))
  })

  it("salvar sem entidade identificada é recusado antes de sair da tela", async () => {
    const { wrapper } = ambiente()

    const { result } = renderHook(() => hooks.useAtualizarConfigTenant(undefined), { wrapper })
    result.current.mutate({ nome: "Entidade" })

    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(api.atualizarConfigTenant).not.toHaveBeenCalled()
  })
})

describe("modelo de estrutura (§85)", () => {
  it("a prévia só pergunta quando há minuta escolhida", async () => {
    const { wrapper } = ambiente()
    vi.mocked(api.getPreviaDaTroca).mockResolvedValue({ mantidas: [], reunidas: [], emBranco: [], semLugar: [], restauradas: [] })

    renderHook(() => hooks.usePreviaDaTroca(PROCESSO, "Edital", null), { wrapper })
    expect(api.getPreviaDaTroca).not.toHaveBeenCalled()

    const { result } = renderHook(() => hooks.usePreviaDaTroca(PROCESSO, "Edital", "AGU-EDITAL-TP"), { wrapper })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(api.getPreviaDaTroca).toHaveBeenCalledWith(PROCESSO, "Edital", "AGU-EDITAL-TP")
  })

  it("trocar grava o documento devolvido e recarrega a trilha", async () => {
    const { wrapper, gravou, invalidou } = ambiente()
    vi.mocked(api.trocarModelo).mockResolvedValue({ secoes: [] } as never)

    const { result } = renderHook(() => hooks.useTrocarModelo(PROCESSO, "Edital"), { wrapper })
    act(() => result.current.mutate("AGU-EDITAL-TP"))

    await waitFor(() =>
      expect(gravou).toHaveBeenCalledWith(chaves.secoes(PROCESSO, "Edital"), { secoes: [] }),
    )
    expect(api.trocarModelo).toHaveBeenCalledWith(PROCESSO, "Edital", "AGU-EDITAL-TP")
    expect(invalidadas(invalidou)).toContain(chave(chaves.trilha(PROCESSO)))
  })
})

describe("useDocumentosConcluidos: o critério das contagens do processo (ADR-139 do back-end)", () => {
  const documento = (concluido: boolean) => ({ concluido, secoes: [] })

  it("devolve os concluídos na ordem pedida, da mesma consulta das seções", async () => {
    const { wrapper, queryClient } = ambiente()
    mockDaApi(api.getDocumento).mockImplementation(async (_processo: string, tipo: string) => documento(tipo !== "TR"))
    const { result } = renderHook(() => hooks.useDocumentosConcluidos(PROCESSO, ["ETP", "TR", "Mapa"]), { wrapper })
    await waitFor(() => expect(result.current).toEqual(["ETP", "Mapa"]))
    expect(api.getDocumento).toHaveBeenCalledWith(PROCESSO, "TR")
    expect(queryClient.getQueryData(chaves.secoes(PROCESSO, "ETP"))).toEqual(documento(true))
  })

  it("enquanto algum documento não chega, não afirma nada", async () => {
    const { wrapper } = ambiente()
    mockDaApi(api.getDocumento).mockImplementation((_processo: string, tipo: string) =>
      tipo === "TR" ? new Promise(() => {}) : Promise.resolve(documento(true)),
    )
    const { result } = renderHook(() => hooks.useDocumentosConcluidos(PROCESSO, ["ETP", "TR"]), { wrapper })
    await waitFor(() => expect(api.getDocumento).toHaveBeenCalledTimes(2))
    expect(result.current).toBeUndefined()
  })

  it("se algum documento não pôde ser lido, não afirma nada", async () => {
    const { wrapper, queryClient } = ambiente()
    mockDaApi(api.getDocumento).mockImplementation(async (_processo: string, tipo: string) => {
      if (tipo === "TR") throw new Error("falhou")
      return documento(true)
    })
    const { result } = renderHook(() => hooks.useDocumentosConcluidos(PROCESSO, ["ETP", "TR"]), { wrapper })
    await waitFor(() => expect(queryClient.getQueryState(chaves.secoes(PROCESSO, "TR"))?.status).toBe("error"))
    expect(result.current).toBeUndefined()
  })

  it("sem processo, não pergunta nada", () => {
    const { wrapper } = ambiente()
    const { result } = renderHook(() => hooks.useDocumentosConcluidos("", ["ETP"]), { wrapper })
    expect(result.current).toBeUndefined()
    expect(api.getDocumento).not.toHaveBeenCalled()
  })

  it("sem documentos na barra, nenhum concluído", () => {
    const { wrapper } = ambiente()
    const { result } = renderHook(() => hooks.useDocumentosConcluidos(PROCESSO, []), { wrapper })
    expect(result.current).toEqual([])
  })
})
