import { HttpResponse, http } from "msw"
import { describe, expect, it } from "vitest"

import { RevisaoComIa } from "@/components/documentos/revisao-com-ia"
import { documentoApi } from "@/lib/teste/fixtures-api"
import { urlDaApi } from "@/lib/teste/handlers"
import { renderizar, screen, userEvent, waitFor } from "@/lib/teste/renderizar"
import { servidor } from "@/lib/teste/servidor-msw"
import type { SecaoDocumento } from "@/lib/types"

const PROCESSO = documentoApi.processId

const secao = (id: string, conteudo: string): SecaoDocumento => ({
  id,
  titulo: `Seção ${id}`,
  status: conteudo ? "Completo" : "Não iniciado",
  obrigatoria: true,
  conteudo,
  origem: "catalogo",
})

/** Responde à revisão com o texto do mapa; grava os pedidos e o que foi salvo. */
function comRevisao(respostas: Record<string, string | null>, espera?: Promise<void>) {
  const pedidos: { secao: string; corpo: unknown }[] = []
  const salvos: unknown[] = []
  servidor.use(
    http.get(`${urlDaApi}/ai/status`, () => HttpResponse.json({ available: true })),
    http.post(
      `${urlDaApi}/procurement-processes/:id/documents/:tipo/sections/:secao/generate`,
      async ({ request, params }) => {
        pedidos.push({ secao: String(params.secao), corpo: await request.json() })
        if (espera) await espera
        const texto = respostas[String(params.secao)]
        return texto == null
          ? HttpResponse.json({ detail: "A IA não está disponível." }, { status: 503 })
          : HttpResponse.json({ text: texto })
      },
    ),
    http.put(`${urlDaApi}/procurement-processes/:id/documents/:tipo/sections/:secao`, async ({ request }) => {
      salvos.push(await request.json())
      return HttpResponse.json(documentoApi)
    }),
  )
  return { pedidos, salvos }
}

/**
 * A revisão da IA na etapa final (§87): seção por seção, a sugestão marcada
 * sobre o texto, e nada gravado sem aceitar.
 */
describe("revisão com IA", () => {
  it("sem seção escrita, o botão diz por que não revisa", async () => {
    comRevisao({})
    renderizar(<RevisaoComIa processoId={PROCESSO} tipo="ETP" secoes={[secao("1", "")]} />)

    const botao = screen.getByRole("button", { name: "Revisar com IA" })
    expect(botao).toBeDisabled()
    await waitFor(() => expect(botao).toHaveAccessibleDescription("Nenhuma seção escrita."))
  })

  it("sem modelo de IA, o motivo aparece antes do clique", async () => {
    servidor.use(http.get(`${urlDaApi}/ai/status`, () => HttpResponse.json({ available: false })))
    renderizar(<RevisaoComIa processoId={PROCESSO} tipo="ETP" secoes={[secao("1", "Texto.")]} />)

    const botao = screen.getByRole("button", { name: "Revisar com IA" })
    expect(botao).toHaveAccessibleDescription("Verificando a IA...")
    await waitFor(() =>
      expect(botao).toHaveAccessibleDescription("Nenhum modelo de IA configurado nesta instalação."),
    )
    expect(botao).toBeDisabled()
  })

  it("a sugestão que mexe numa tabela vem com o aviso de conferir os números (§101)", async () => {
    comRevisao({
      "1": "Memória revista.\n\nItem | Total\nPapel | R$ 11,00",
      "2": "Texto revisto.\n\nA | B\n1 | 2",
    })
    renderizar(
      <RevisaoComIa
        processoId={PROCESSO}
        tipo="ETP"
        secoes={[secao("1", "Memória.\n\nItem | Total\nPapel | R$ 10,00"), secao("2", "Texto.\n\nA | B\n1 | 2")]}
      />,
    )

    await waitFor(() => expect(screen.getByRole("button", { name: "Revisar com IA" })).toBeEnabled())
    await userEvent.click(screen.getByRole("button", { name: "Revisar com IA" }))

    expect(await screen.findByRole("status")).toHaveTextContent("2 com sugestão")
    // Só a seção 1 teve o número da tabela mudado; a 2 manteve a tabela igual.
    expect(screen.getAllByText(/alterou ou tirou 1 tabela/)).toHaveLength(1)
  })

  it("revisa só as escritas, marca a sugestão e grava só ao aceitar", async () => {
    const { pedidos, salvos } = comRevisao({ "1": "Texto um revisado.", "2": "Texto  dois." })
    renderizar(
      <RevisaoComIa
        processoId={PROCESSO}
        tipo="ETP"
        secoes={[secao("1", "Texto um."), secao("2", "Texto dois."), secao("3", "  ")]}
      />,
    )

    await waitFor(() => expect(screen.getByRole("button", { name: "Revisar com IA" })).toBeEnabled())
    await userEvent.click(screen.getByRole("button", { name: "Revisar com IA" }))

    expect(await screen.findByRole("status")).toHaveTextContent("1 com sugestão · 1 sem alteração · 1 sem texto")
    // A seção vazia fica fora, e a tela diz qual é (teste de tela em produção, 10/12/2026).
    expect(screen.getByText(/Sem texto, e por isso fora da revisão: Seção 3\./)).toBeInTheDocument()
    expect(pedidos).toEqual([
      { secao: "1", corpo: { draft: "Texto um.", mode: "REVIEW" } },
      { secao: "2", corpo: { draft: "Texto dois.", mode: "REVIEW" } },
    ])
    expect(screen.getByRole("heading", { name: "Seção 1" })).toBeInTheDocument()
    expect(screen.getByText("revisado.", { exact: false, selector: "ins" })).toBeInTheDocument()
    expect(screen.getByText("um.", { exact: false, selector: "del" })).toBeInTheDocument()
    expect(salvos).toEqual([])
    // Sem documento incorporado, a sugestão não fala em consulta (§159).
    expect(screen.queryByText("Consultou:")).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole("button", { name: "Aceitar" }))

    await waitFor(() => expect(salvos).toEqual([expect.objectContaining({ content: "Texto um revisado." })]))
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Seção 1" })).not.toBeInTheDocument())
    expect(screen.getByRole("button", { name: "Revisar de Novo" })).toBeInTheDocument()
  })

  it("a sugestão diz os documentos incorporados que a IA consultou (§159)", async () => {
    servidor.use(
      http.get(`${urlDaApi}/ai/status`, () => HttpResponse.json({ available: true })),
      http.post(`${urlDaApi}/procurement-processes/:id/documents/:tipo/sections/:secao/generate`, () =>
        HttpResponse.json({
          text: "Texto revisto.",
          consultedDocuments: ["TR, revisão 2 (vigente), p. 3", "Parecer «Parecer 12/2025», p. 1"],
        }),
      ),
    )
    renderizar(<RevisaoComIa processoId={PROCESSO} tipo="ETP" secoes={[secao("1", "Texto.")]} />)

    await waitFor(() => expect(screen.getByRole("button", { name: "Revisar com IA" })).toBeEnabled())
    await userEvent.click(screen.getByRole("button", { name: "Revisar com IA" }))

    const consulta = await screen.findByText("Consultou:")
    expect(consulta.parentElement).toHaveTextContent(
      "Consultou: TR, revisão 2 (vigente), p. 3; Parecer «Parecer 12/2025», p. 1",
    )
  })

  it("descartar tira a sugestão sem gravar", async () => {
    const { salvos } = comRevisao({ "1": "Outro texto." })
    renderizar(<RevisaoComIa processoId={PROCESSO} tipo="ETP" secoes={[secao("1", "Texto.")]} />)

    await waitFor(() => expect(screen.getByRole("button", { name: "Revisar com IA" })).toBeEnabled())
    await userEvent.click(screen.getByRole("button", { name: "Revisar com IA" }))
    await userEvent.click(await screen.findByRole("button", { name: "Descartar" }))

    expect(screen.queryByRole("heading", { name: "Seção 1" })).not.toBeInTheDocument()
    expect(salvos).toEqual([])
  })

  it("a seção que falhou é dita, e as outras seguem", async () => {
    comRevisao({ "1": null, "2": "Texto dois." })
    renderizar(
      <RevisaoComIa processoId={PROCESSO} tipo="ETP" secoes={[secao("1", "Texto um."), secao("2", "Texto dois.")]} />,
    )

    await waitFor(() => expect(screen.getByRole("button", { name: "Revisar com IA" })).toBeEnabled())
    await userEvent.click(screen.getByRole("button", { name: "Revisar com IA" }))

    expect(await screen.findByText(/Não foi possível revisar: Seção 1\./)).toBeInTheDocument()
    expect(screen.getByRole("status")).toHaveTextContent("1 não revisada")
    expect(screen.getByRole("status")).toHaveTextContent("0 com sugestão · 1 sem alteração")
  })

  it("a seção de 36,3 mil caracteres, como a TS07 do TR de serviços, é revisada (§145)", async () => {
    const { pedidos } = comRevisao({ "1": "a".repeat(36_298) })
    renderizar(<RevisaoComIa processoId={PROCESSO} tipo="TR" secoes={[secao("1", "a".repeat(36_298))]} />)

    await waitFor(() => expect(screen.getByRole("button", { name: "Revisar com IA" })).toBeEnabled())
    await userEvent.click(screen.getByRole("button", { name: "Revisar com IA" }))

    await waitFor(() => expect(pedidos.map((p) => p.secao)).toEqual(["1"]))
    expect(screen.queryByText(/Revise à mão/)).not.toBeInTheDocument()
  })

  it("a seção maior que o limite da IA fica de fora, com o motivo, sem pedido ao servidor", async () => {
    // Exploratório em produção (02/12/2026): a seção da minuta escrita pela IA com 20,2 mil caracteres voltava
    // "Existem campos inválidos." na revisão.
    const { pedidos } = comRevisao({ "2": "Texto dois." })
    renderizar(
      <RevisaoComIa
        processoId={PROCESSO}
        tipo="TR"
        secoes={[secao("1", "a".repeat(40_001)), secao("2", "Texto dois.")]}
      />,
    )

    await waitFor(() => expect(screen.getByRole("button", { name: "Revisar com IA" })).toBeEnabled())
    await userEvent.click(screen.getByRole("button", { name: "Revisar com IA" }))

    expect(await screen.findByText(/Seção 1 tem 40\.001 caracteres\. Revise à mão/)).toBeInTheDocument()
    expect(screen.getByText(/a IA revisa seções de até 40\.000/)).toBeInTheDocument()
    expect(screen.queryByText(/Existem campos inválidos/)).not.toBeInTheDocument()
    expect(pedidos.map((p) => p.secao)).toEqual(["2"])
    expect(screen.getByRole("status")).toHaveTextContent("0 com sugestão · 1 sem alteração")
  })

  it("parar interrompe depois da seção em andamento", async () => {
    let liberar = () => {}
    const espera = new Promise<void>((resolve) => (liberar = resolve))
    const { pedidos } = comRevisao({ "1": "Texto um.", "2": "Texto dois." }, espera)
    renderizar(
      <RevisaoComIa processoId={PROCESSO} tipo="ETP" secoes={[secao("1", "Texto um."), secao("2", "Texto dois.")]} />,
    )

    await waitFor(() => expect(screen.getByRole("button", { name: "Revisar com IA" })).toBeEnabled())
    await userEvent.click(screen.getByRole("button", { name: "Revisar com IA" }))
    expect(await screen.findByText("Revisando 1 de 2: Seção 1")).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Parar" }))
    liberar()

    // O andamento também é um status: o resumo só fica quando ele sai.
    await waitFor(() => expect(screen.queryByText(/^Revisando/)).not.toBeInTheDocument())
    expect(screen.getByRole("status")).toHaveTextContent("0 com sugestão · 1 sem alteração")
    expect(pedidos).toHaveLength(1)
  })

  it("com o limite de IA do plano esgotado, a revisão para na hora e diz por quê (§109)", async () => {
    const pedidos: string[] = []
    servidor.use(
      http.get(`${urlDaApi}/ai/status`, () => HttpResponse.json({ available: true })),
      http.post(`${urlDaApi}/procurement-processes/:id/documents/:tipo/sections/:secao/generate`, ({ params }) => {
        pedidos.push(String(params.secao))
        return HttpResponse.json(
          { title: "Orçamento de IA indisponível", status: 402, detail: "O orçamento acabou.", code: "AI_BUDGET_EXHAUSTED" },
          { status: 402, headers: { "Content-Type": "application/problem+json" } },
        )
      }),
    )
    renderizar(
      <RevisaoComIa
        processoId={PROCESSO}
        tipo="ETP"
        secoes={[secao("1", "Texto um."), secao("2", "Texto dois."), secao("3", "Texto três.")]}
      />,
    )

    await waitFor(() => expect(screen.getByRole("button", { name: "Revisar com IA" })).toBeEnabled())
    await userEvent.click(screen.getByRole("button", { name: "Revisar com IA" }))

    expect(
      await screen.findByText(/Não foi possível revisar: Seção 1\. O limite de IA do plano contratado acabou/),
    ).toBeInTheDocument()
    // As outras seções seriam recusadas igual: nenhum pedido a mais.
    expect(pedidos).toEqual(["1"])
  })

  it("enquanto revisa, a IA aparece trabalhando nas cores da marca, com a seção da vez", async () => {
    let liberar = () => {}
    const espera = new Promise<void>((resolve) => (liberar = resolve))
    comRevisao({ "1": "Texto um." }, espera)
    renderizar(<RevisaoComIa processoId={PROCESSO} tipo="ETP" secoes={[secao("1", "Texto um.")]} />)

    await waitFor(() => expect(screen.getByRole("button", { name: "Revisar com IA" })).toBeEnabled())
    await userEvent.click(screen.getByRole("button", { name: "Revisar com IA" }))
    const status = await screen.findByRole("status")
    expect(status).toHaveTextContent("Revisando 1 de 1: Seção 1")
    expect(status).toHaveClass("ia-aura")
    expect(status.querySelector('[data-marca="carregando"]')).not.toBeNull()
    liberar()
    await waitFor(() => expect(screen.queryByText(/^Revisando/)).not.toBeInTheDocument())
  })
})
