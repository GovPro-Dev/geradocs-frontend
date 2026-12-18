import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { renderHook, waitFor } from "@testing-library/react"
import type { ReactNode } from "react"
import { describe, expect, it, vi } from "vitest"

import * as cliente from "@/lib/api/manifestacoes-client"
import {
  chaves,
  useAnexarManifestacao,
  useAtenderApontamento,
  useCorrigirApontamento,
  useConfirmarLeitura,
  useCorrigirManifestacao,
  useDetalheDaManifestacao,
  useExcluirApontamento,
  useExcluirManifestacao,
  useLerComIa,
  useManifestacoes,
  usePreviaDaLeitura,
  useReabrirApontamento,
  useRegistrarApontamento,
  useTextoDaManifestacao,
  useTranscreverManifestacao,
  useTrocarArquivoDaManifestacao,
} from "@/lib/api/hooks"
import type { ApontamentoInput, DadosDaManifestacao } from "@/lib/types"

/** As manifestações e os apontamentos (ADR-111 do back-end), pelos hooks da tela. */
vi.mock("@/lib/api/manifestacoes-client", () => ({
  listarManifestacoes: vi.fn(),
  anexarManifestacao: vi.fn(),
  detalharManifestacao: vi.fn(),
  lerTextoDaManifestacao: vi.fn(),
  corrigirManifestacao: vi.fn(),
  trocarArquivoDaManifestacao: vi.fn(),
  transcreverManifestacao: vi.fn(),
  excluirManifestacao: vi.fn(),
  baixarArquivoDaManifestacao: vi.fn(),
  registrarApontamento: vi.fn(),
  corrigirApontamento: vi.fn(),
  excluirApontamento: vi.fn(),
  atenderApontamento: vi.fn(),
  reabrirApontamento: vi.fn(),
  previaDaLeitura: vi.fn(),
  lerComIa: vi.fn(),
  confirmarLeitura: vi.fn(),
}))

const PROCESSO = "3f2b1a00-1111-4222-8333-444455556666"
const MANIFESTACAO = "7a1c2b00-2222-4333-8444-555566667777"
const APONTAMENTO = "9b3d4e00-3333-4444-8555-666677778888"

const DADOS: DadosDaManifestacao = {
  tipo: "LEGAL_OPINION",
  emissor: "Procuradoria",
  numeroDoEmissor: "",
  protocolo: "",
  emitidaEm: "",
  peca: "",
}

const INPUT: ApontamentoInput = {
  resumo: "Incluir a memória",
  trecho: "justificativa do quantitativo",
  pagina: null,
  documentoAlvo: null,
  secaoAlvo: null,
  condicionaSeguimento: false,
}

function ambiente() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } },
  })
  const invalidou = vi.spyOn(queryClient, "invalidateQueries")
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  )
  const invalidadas = () => invalidou.mock.calls.map((c) => JSON.stringify(c[0]?.queryKey))
  return { wrapper, invalidadas }
}

/** O que toda mudança numa manifestação aberta recarrega. */
const DA_MANIFESTACAO = [
  JSON.stringify(["manifestacoes", PROCESSO]),
  JSON.stringify(chaves.trilha(PROCESSO)),
  JSON.stringify(["manifestacao", PROCESSO, MANIFESTACAO]),
  JSON.stringify(["texto-da-manifestacao", PROCESSO, MANIFESTACAO]),
]

describe("as leituras", () => {
  it("a lista pede as manifestações do processo, sob a chave dele", async () => {
    const { wrapper } = ambiente()
    vi.mocked(cliente.listarManifestacoes).mockResolvedValue([])
    const { result } = renderHook(() => useManifestacoes(PROCESSO), { wrapper })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(cliente.listarManifestacoes).toHaveBeenCalledWith(PROCESSO)
    expect(chaves.manifestacoes(PROCESSO)).toEqual(["manifestacoes", PROCESSO])
  })

  it("o detalhe e o texto pedem a manifestação certa", async () => {
    const { wrapper } = ambiente()
    vi.mocked(cliente.detalharManifestacao).mockResolvedValue({} as never)
    vi.mocked(cliente.lerTextoDaManifestacao).mockResolvedValue({} as never)
    const detalhe = renderHook(() => useDetalheDaManifestacao(PROCESSO, MANIFESTACAO), { wrapper })
    const texto = renderHook(() => useTextoDaManifestacao(PROCESSO, MANIFESTACAO), { wrapper })
    await waitFor(() => expect(detalhe.result.current.isSuccess).toBe(true))
    await waitFor(() => expect(texto.result.current.isSuccess).toBe(true))
    expect(cliente.detalharManifestacao).toHaveBeenCalledWith(PROCESSO, MANIFESTACAO)
    expect(cliente.lerTextoDaManifestacao).toHaveBeenCalledWith(PROCESSO, MANIFESTACAO)
  })

  it("sem processo, sem manifestação ou desligado, não pergunta nada", () => {
    const { wrapper } = ambiente()
    vi.mocked(cliente.listarManifestacoes).mockClear()
    vi.mocked(cliente.detalharManifestacao).mockClear()
    vi.mocked(cliente.lerTextoDaManifestacao).mockClear()
    const lista = renderHook(() => useManifestacoes(""), { wrapper })
    const semProcesso = renderHook(() => useDetalheDaManifestacao("", MANIFESTACAO), { wrapper })
    const semManifestacao = renderHook(() => useDetalheDaManifestacao(PROCESSO, ""), { wrapper })
    const textoSemProcesso = renderHook(() => useTextoDaManifestacao("", MANIFESTACAO), { wrapper })
    const textoSemManifestacao = renderHook(() => useTextoDaManifestacao(PROCESSO, ""), { wrapper })
    const desligado = renderHook(() => useTextoDaManifestacao(PROCESSO, MANIFESTACAO, false), { wrapper })
    for (const r of [lista, semProcesso, semManifestacao, textoSemProcesso, textoSemManifestacao, desligado]) {
      expect(r.result.current.fetchStatus).toBe("idle")
    }
    expect(cliente.listarManifestacoes).not.toHaveBeenCalled()
    expect(cliente.detalharManifestacao).not.toHaveBeenCalled()
    expect(cliente.lerTextoDaManifestacao).not.toHaveBeenCalled()
  })
})

describe("as mudanças na manifestação", () => {
  it("anexar manda o arquivo e os dados, e recarrega a lista, a trilha e o espaço do órgão", async () => {
    const { wrapper, invalidadas } = ambiente()
    vi.mocked(cliente.anexarManifestacao).mockResolvedValue({ id: MANIFESTACAO } as never)
    const arquivo = new File(["%PDF"], "parecer.pdf")
    const { result } = renderHook(() => useAnexarManifestacao(PROCESSO), { wrapper })
    result.current.mutate({ arquivo, dados: DADOS })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(cliente.anexarManifestacao).toHaveBeenCalledWith(PROCESSO, arquivo, DADOS)
    expect(invalidadas()).toEqual(
      expect.arrayContaining([
        JSON.stringify(["manifestacoes", PROCESSO]),
        JSON.stringify(chaves.trilha(PROCESSO)),
        JSON.stringify(["espaco-externo"]),
      ]),
    )
    expect(invalidadas()).not.toContain(JSON.stringify(["manifestacao", PROCESSO, MANIFESTACAO]))
  })

  it("anexar recusado também recarrega a lista e o espaço, para a tela ler o estado real", async () => {
    const { wrapper, invalidadas } = ambiente()
    vi.mocked(cliente.anexarManifestacao).mockRejectedValue(new Error("Arquivo grande demais."))
    const { result } = renderHook(() => useAnexarManifestacao(PROCESSO), { wrapper })
    result.current.mutate({ arquivo: new File(["x"], "x.pdf"), dados: DADOS })
    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(invalidadas()).toEqual(
      expect.arrayContaining([JSON.stringify(["manifestacoes", PROCESSO]), JSON.stringify(["espaco-externo"])]),
    )
  })

  it("corrigir, transcrever e excluir mandam a versão lida e recarregam a manifestação", async () => {
    const { wrapper, invalidadas } = ambiente()
    vi.mocked(cliente.corrigirManifestacao).mockResolvedValue({} as never)
    vi.mocked(cliente.transcreverManifestacao).mockResolvedValue({} as never)
    vi.mocked(cliente.excluirManifestacao).mockResolvedValue({} as never)
    const corrigir = renderHook(() => useCorrigirManifestacao(PROCESSO, MANIFESTACAO), { wrapper })
    const transcrever = renderHook(() => useTranscreverManifestacao(PROCESSO, MANIFESTACAO), { wrapper })
    const excluir = renderHook(() => useExcluirManifestacao(PROCESSO, MANIFESTACAO), { wrapper })

    corrigir.result.current.mutate({ dados: DADOS, versao: 3 })
    transcrever.result.current.mutate({ transcricao: "o texto", versao: 4 })
    excluir.result.current.mutate({ motivo: "duplicada", versao: 5 })

    await waitFor(() => expect(excluir.result.current.isSuccess).toBe(true))
    await waitFor(() => expect(corrigir.result.current.isSuccess).toBe(true))
    await waitFor(() => expect(transcrever.result.current.isSuccess).toBe(true))
    expect(cliente.corrigirManifestacao).toHaveBeenCalledWith(PROCESSO, MANIFESTACAO, DADOS, 3)
    expect(cliente.transcreverManifestacao).toHaveBeenCalledWith(PROCESSO, MANIFESTACAO, "o texto", 4)
    expect(cliente.excluirManifestacao).toHaveBeenCalledWith(PROCESSO, MANIFESTACAO, "duplicada", 5)
    expect(invalidadas()).toEqual(expect.arrayContaining(DA_MANIFESTACAO))
  })

  it("trocar o arquivo recarrega a manifestação e o espaço do órgão, mesmo recusado", async () => {
    const { wrapper, invalidadas } = ambiente()
    vi.mocked(cliente.trocarArquivoDaManifestacao).mockResolvedValueOnce({} as never)
    const arquivo = new File(["PK"], "novo.docx")
    const { result } = renderHook(() => useTrocarArquivoDaManifestacao(PROCESSO, MANIFESTACAO), { wrapper })
    result.current.mutate({ arquivo, versao: 3 })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(cliente.trocarArquivoDaManifestacao).toHaveBeenCalledWith(PROCESSO, MANIFESTACAO, arquivo, 3)
    expect(invalidadas()).toEqual(expect.arrayContaining([...DA_MANIFESTACAO, JSON.stringify(["espaco-externo"])]))

    const recusado = ambiente()
    vi.mocked(cliente.trocarArquivoDaManifestacao).mockRejectedValueOnce(new Error("Versão velha."))
    const segundo = renderHook(() => useTrocarArquivoDaManifestacao(PROCESSO, MANIFESTACAO), {
      wrapper: recusado.wrapper,
    })
    segundo.result.current.mutate({ arquivo, versao: 2 })
    await waitFor(() => expect(segundo.result.current.isError).toBe(true))
    expect(recusado.invalidadas()).toEqual(
      expect.arrayContaining([...DA_MANIFESTACAO, JSON.stringify(["espaco-externo"])]),
    )
  })
})

describe("as mudanças no apontamento", () => {
  it("registrar, corrigir, excluir, atender e reabrir chamam o servidor e recarregam a manifestação", async () => {
    const { wrapper, invalidadas } = ambiente()
    for (const f of [
      cliente.registrarApontamento,
      cliente.corrigirApontamento,
      cliente.excluirApontamento,
      cliente.atenderApontamento,
      cliente.reabrirApontamento,
    ]) {
      vi.mocked(f).mockResolvedValue({} as never)
    }
    const atendimento = { forma: "DOCUMENT_ATTACHMENT" as const, nota: "", versaoQueAtendeu: null }
    const registrar = renderHook(() => useRegistrarApontamento(PROCESSO, MANIFESTACAO), { wrapper })
    const corrigir = renderHook(() => useCorrigirApontamento(PROCESSO, MANIFESTACAO), { wrapper })
    const excluir = renderHook(() => useExcluirApontamento(PROCESSO, MANIFESTACAO), { wrapper })
    const atender = renderHook(() => useAtenderApontamento(PROCESSO, MANIFESTACAO), { wrapper })
    const reabrir = renderHook(() => useReabrirApontamento(PROCESSO, MANIFESTACAO), { wrapper })

    registrar.result.current.mutate(INPUT)
    corrigir.result.current.mutate({ apontamentoId: APONTAMENTO, apontamento: INPUT, versao: 1 })
    excluir.result.current.mutate({ apontamentoId: APONTAMENTO, versao: 2 })
    atender.result.current.mutate({ apontamentoId: APONTAMENTO, atendimento, versao: 3 })
    reabrir.result.current.mutate({ apontamentoId: APONTAMENTO, versao: 4 })

    for (const r of [registrar, corrigir, excluir, atender, reabrir]) {
      await waitFor(() => expect(r.result.current.isSuccess).toBe(true))
    }
    expect(cliente.registrarApontamento).toHaveBeenCalledWith(PROCESSO, MANIFESTACAO, INPUT)
    expect(cliente.corrigirApontamento).toHaveBeenCalledWith(PROCESSO, APONTAMENTO, INPUT, 1)
    expect(cliente.excluirApontamento).toHaveBeenCalledWith(PROCESSO, APONTAMENTO, 2)
    expect(cliente.atenderApontamento).toHaveBeenCalledWith(PROCESSO, APONTAMENTO, atendimento, 3)
    expect(cliente.reabrirApontamento).toHaveBeenCalledWith(PROCESSO, APONTAMENTO, 4)
    expect(invalidadas()).toEqual(expect.arrayContaining(DA_MANIFESTACAO))
  })

  it("a recusa por versão velha também recarrega, para a tela ler a versão nova", async () => {
    const { wrapper, invalidadas } = ambiente()
    vi.mocked(cliente.atenderApontamento).mockRejectedValue(new Error("Outra pessoa mudou este apontamento."))
    const { result } = renderHook(() => useAtenderApontamento(PROCESSO, MANIFESTACAO), { wrapper })
    result.current.mutate({
      apontamentoId: APONTAMENTO,
      atendimento: { forma: "DOCUMENT_ATTACHMENT", nota: "", versaoQueAtendeu: null },
      versao: 0,
    })
    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(invalidadas()).toEqual(expect.arrayContaining(DA_MANIFESTACAO))
  })
})

describe("a leitura pela IA (ADR-112)", () => {
  it("a prévia não recarrega nada; ler recarrega só a trilha, onde fica a ciência", async () => {
    const { wrapper, invalidadas } = ambiente()
    vi.mocked(cliente.previaDaLeitura).mockResolvedValue({} as never)
    vi.mocked(cliente.lerComIa).mockResolvedValue({} as never)
    const previa = renderHook(() => usePreviaDaLeitura(PROCESSO, MANIFESTACAO), { wrapper })
    previa.result.current.mutate({ paginaInicial: 2, paginaFinal: null })
    await waitFor(() => expect(previa.result.current.isSuccess).toBe(true))
    expect(cliente.previaDaLeitura).toHaveBeenCalledWith(PROCESSO, MANIFESTACAO, { paginaInicial: 2, paginaFinal: null })
    expect(invalidadas()).toEqual([])

    const envio = { revisao: 1, tirados: [3], paginaInicial: null, paginaFinal: null, ciencia: true }
    const ler = renderHook(() => useLerComIa(PROCESSO, MANIFESTACAO), { wrapper })
    ler.result.current.mutate(envio)
    await waitFor(() => expect(ler.result.current.isSuccess).toBe(true))
    expect(cliente.lerComIa).toHaveBeenCalledWith(PROCESSO, MANIFESTACAO, envio)
    expect(invalidadas()).toEqual([JSON.stringify(chaves.trilha(PROCESSO))])
  })

  it("confirmar recarrega a lista, o detalhe, o texto e a trilha, também na recusa", async () => {
    const { wrapper, invalidadas } = ambiente()
    vi.mocked(cliente.confirmarLeitura).mockRejectedValue(new Error("Leia de novo."))
    const confirmacao = { revisao: 1, itens: [{ apontamento: INPUT, naHomologacao: false }], homologacao: null }
    const { result } = renderHook(() => useConfirmarLeitura(PROCESSO, MANIFESTACAO), { wrapper })
    result.current.mutate(confirmacao)
    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(cliente.confirmarLeitura).toHaveBeenCalledWith(PROCESSO, MANIFESTACAO, confirmacao)
    expect(invalidadas()).toEqual(expect.arrayContaining(DA_MANIFESTACAO))
  })
})
