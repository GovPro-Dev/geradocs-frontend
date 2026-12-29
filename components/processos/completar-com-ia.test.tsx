import { HttpResponse, http } from "msw"
import { describe, expect, it, vi } from "vitest"

import { CompletarComIa } from "@/components/processos/completar-com-ia"
import type { CampoLido, FonteDaIa } from "@/lib/dominio"
import { urlDaApi } from "@/lib/teste/handlers"
import { renderizar, screen, userEvent, waitFor, within } from "@/lib/teste/renderizar"
import { servidor } from "@/lib/teste/servidor-msw"

/**
 * "Completar com IA" nos Dados do Processo da incorporação (§161): mostra os
 * arquivos na ordem em que vão, o que fica de fora e o que a máscara troca,
 * pede a ciência e só então envia. O resultado vai à tela pelo onSugestoes.
 */
const PREVIA = `${urlDaApi}/external-readings/ai-completion/preview`
const ENVIO = `${urlDaApi}/external-readings/ai-completion`
const LEITURA = "0b1e5f8a-2c3d-4e5f-8a9b-0c1d2e3f4a5b"

const FONTES: FonteDaIa[] = [
  { lista: "Tipo", tipo: "TR", revisao: 1, vigente: true, nome: "tr.pdf", texto: "TERMO DE REFERÊNCIA" },
  { lista: "DFD", nome: "dfd.pdf", texto: "DFD" },
]

const DOCUMENTOS = [
  { origin: "TR, revisão 1 (vigente)", sending: "FULL", characters: 1 },
  { origin: "DFD «dfd.pdf»", sending: "CUT", characters: 60000 },
  { origin: "Parecer «parecer.pdf»", sending: "LEFT_OUT", characters: 0 },
  { origin: "ETP, revisão 1 (anterior)", sending: "PREVIOUS", characters: 0 },
  { origin: "Edital, revisão 1 (vigente)", sending: "NO_TEXT", characters: 0 },
]

const RESPOSTA = {
  documents: DOCUMENTOS,
  characters: 60001,
  masked: [
    { marker: "[CPF]", count: 2 },
    { marker: "[OUTRO]", count: 1 },
  ],
  suggestions: [],
  missing: [],
  conflicts: [],
  warnings: [],
}

function comIa(disponivel = true) {
  servidor.use(http.get(`${urlDaApi}/ai/status`, () => HttpResponse.json({ available: disponivel })))
}

function comPrevia(resposta: object = RESPOSTA) {
  servidor.use(http.post(PREVIA, () => HttpResponse.json(resposta)))
}

function montar(extra: { fontes?: FonteDaIa[]; campos?: CampoLido[]; lendo?: number } = {}) {
  const onSugestoes = vi.fn()
  renderizar(
    <CompletarComIa
      fontes={extra.fontes ?? FONTES}
      campos={extra.campos ?? ["secretaria", "valorRef"]}
      leitura={LEITURA}
      lendo={extra.lendo ?? 0}
      onSugestoes={onSugestoes}
    />,
  )
  return { onSugestoes }
}

function botao() {
  return screen.getByRole("button", { name: "Completar com IA" })
}

describe("CompletarComIa", () => {
  it("sem IA na instalação, o botão fica desligado e diz por quê", async () => {
    comIa(false)
    montar()
    expect(await screen.findByText(/Nenhum modelo de IA configurado nesta instalação/)).toBeInTheDocument()
    expect(botao()).toBeDisabled()
    expect(botao()).toHaveAccessibleDescription(/Preencha os campos à mão/)
  })

  it("enquanto verifica, diz que verifica; sem teto da entidade, diz que não está liberada", async () => {
    let responder: () => void = () => undefined
    const espera = new Promise<void>((resolve) => {
      responder = resolve
    })
    servidor.use(
      http.get(`${urlDaApi}/ai/status`, async () => {
        await espera
        return HttpResponse.json({ available: true })
      }),
      http.get(`${urlDaApi}/organizations/:id/ai-budget`, () =>
        HttpResponse.json({ spentAmount: 0, defined: false, available: false }),
      ),
    )
    montar()
    expect(screen.getByText("Verificando a IA...")).toBeInTheDocument()
    responder()
    expect(await screen.findByText(/A IA não está liberada para esta entidade/)).toBeInTheDocument()
    expect(botao()).toBeDisabled()
  })

  it("espera a leitura, pede um vigente com texto e ao menos um campo vazio", async () => {
    comIa()
    montar({ lendo: 2 })
    expect(await screen.findByText("Espere terminar a leitura dos documentos.")).toBeInTheDocument()
    expect(botao()).toBeDisabled()
  })

  it("sem vigente com texto, o botão fica desligado", async () => {
    comIa()
    montar({ fontes: [{ lista: "Tipo", tipo: "TR", revisao: 1, vigente: false, nome: "a", texto: "TR" }] })
    expect(await screen.findByText("Nenhum documento vigente com texto para a IA ler.")).toBeInTheDocument()
    expect(botao()).toBeDisabled()
  })

  it("com todos os campos preenchidos, diz que a IA só completa os vazios", async () => {
    comIa()
    montar({ campos: [] })
    expect(await screen.findByText(/Todos os campos estão preenchidos/)).toBeInTheDocument()
    expect(botao()).toBeDisabled()
  })

  it("onde os documentos divergem, a pessoa escolhe; o documento sigiloso é avisado antes e depois do envio", async () => {
    comIa()
    const warnings = [{ kind: "CONFIDENTIAL_BUDGET", origin: "TR, revisão 1 (vigente)", excerpt: "orçamento sigiloso, art. 24" }]
    comPrevia({ ...RESPOSTA, warnings })
    servidor.use(
      http.post(ENVIO, () =>
        HttpResponse.json({
          ...RESPOSTA,
          readingId: LEITURA,
          missing: ["DEPARTMENT", "ESTIMATED_VALUE"],
          conflicts: [
            {
              field: "ESTIMATED_VALUE",
              options: [
                { value: "10.00", origin: "TR", excerpt: "R$ 10,00" },
                { value: "12.00", origin: "ETP", excerpt: "R$ 12,00" },
              ],
            },
          ],
          warnings,
        }),
      ),
    )
    montar()
    await waitFor(() => expect(botao()).toBeEnabled())
    await userEvent.click(botao())
    const sigilo = /TR, revisão 1 \(vigente\) diz que o orçamento é sigiloso: “orçamento sigiloso, art\. 24”/
    expect(await screen.findByText(sigilo)).toBeInTheDocument()
    await userEvent.click(screen.getByRole("checkbox", { name: /Estou ciente/ }))
    await userEvent.click(screen.getByRole("button", { name: "Enviar à IA" }))
    expect(await screen.findByText(/Os documentos divergem em: Valor de Referência Estimado\./)).toBeInTheDocument()
    expect(screen.getByText(/Ficaram sem sugestão: Secretaria Requisitante\./)).toBeInTheDocument()
    expect(screen.getByText(sigilo)).toBeInTheDocument()
  })

  it("a prévia mostra cada arquivo e o envio dele, a máscara e os campos, e só envia com a ciência", async () => {
    comIa()
    comPrevia()
    let corpo: Record<string, unknown> | null = null
    servidor.use(
      http.post(ENVIO, async ({ request }) => {
        corpo = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({
          ...RESPOSTA,
          readingId: LEITURA,
          suggestions: [
            { field: "ESTIMATED_VALUE", value: "15456.5", display: "R$ 15.456,50", origin: "TR", excerpt: "R$ 15.456,50" },
          ],
          missing: ["DEPARTMENT"],
        })
      }),
    )
    const { onSugestoes } = montar()
    await waitFor(() => expect(botao()).toBeEnabled())
    expect(screen.getByText(/A IA lê os documentos anexados/)).toBeInTheDocument()
    await userEvent.click(botao())

    const lista = await screen.findByRole("list", { name: "Documentos do envio" })
    const itens = within(lista).getAllByRole("listitem")
    expect(itens.map((item) => item.textContent)).toEqual([
      "TR, revisão 1 (vigente)1 caractere",
      "DFD «dfd.pdf»60.000 caracteres · vai até onde cabe",
      "Parecer «parecer.pdf»Não cabe no envio",
      "ETP, revisão 1 (anterior)Revisão anterior: não vai",
      "Edital, revisão 1 (vigente)Sem texto: não vai",
    ])
    expect(screen.getByText(/60\.001 caracteres no envio\. Trocados por marcadores: CPF 2, \[OUTRO\] 1\./)).toBeInTheDocument()
    expect(screen.getByText(/O texto passa do limite de um envio/)).toBeInTheDocument()
    expect(screen.getByText("Secretaria Requisitante")).toBeInTheDocument()
    expect(screen.getByText("Valor de Referência Estimado")).toBeInTheDocument()

    const enviar = screen.getByRole("button", { name: "Enviar à IA" })
    expect(enviar).toBeDisabled()
    expect(enviar).toHaveAccessibleDescription("Marque a ciência do envio.")
    await userEvent.click(screen.getByRole("checkbox", { name: /Estou ciente/ }))
    expect(enviar).toBeEnabled()
    await userEvent.click(enviar)

    await waitFor(() => expect(onSugestoes).toHaveBeenCalledTimes(1))
    expect(corpo).toMatchObject({ acknowledged: true, readingId: LEITURA, fields: ["DEPARTMENT", "ESTIMATED_VALUE"] })
    expect(onSugestoes.mock.calls[0]?.[0]).toMatchObject({
      leitura: LEITURA,
      sugestoes: [{ campo: "valorRef", valor: "15456.5" }],
      faltaram: ["secretaria"],
    })
    expect(await screen.findByRole("status")).toHaveTextContent(
      "A IA sugeriu 1 de 2 campos vazios. Confira cada um com a origem e o trecho. Ficaram sem sugestão: Secretaria Requisitante.",
    )
    expect(screen.queryByRole("list", { name: "Documentos do envio" })).not.toBeInTheDocument()
  })

  it("sem máscara e com tudo cabendo, diz que nada foi trocado; sem nada que vá, não envia; cancelar fecha", async () => {
    comIa()
    comPrevia({
      ...RESPOSTA,
      documents: [{ origin: "TR, revisão 1 (vigente)", sending: "NO_TEXT", characters: 0 }],
      characters: 0,
      masked: [],
    })
    montar()
    await waitFor(() => expect(botao()).toBeEnabled())
    await userEvent.click(botao())
    expect(await screen.findByText(/Nenhum dado pessoal reconhecido/)).toBeInTheDocument()
    expect(screen.queryByText(/O texto passa do limite/)).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole("checkbox", { name: /Estou ciente/ }))
    const enviar = screen.getByRole("button", { name: "Enviar à IA" })
    expect(enviar).toBeDisabled()
    expect(enviar).toHaveAccessibleDescription("Nenhum documento vai no envio.")
    await userEvent.click(screen.getByRole("button", { name: "Cancelar" }))
    expect(botao()).toBeEnabled()
  })

  it("o erro da prévia aparece; o do envio também, mas o limite do plano fica com o aviso próprio", async () => {
    comIa()
    servidor.use(http.post(PREVIA, () => HttpResponse.json({ detail: "Texto demais para a prévia." }, { status: 400 })))
    montar()
    await waitFor(() => expect(botao()).toBeEnabled())
    await userEvent.click(botao())
    expect(await screen.findByText("Texto demais para a prévia.")).toBeInTheDocument()

    comPrevia()
    servidor.use(http.post(ENVIO, () => HttpResponse.json({ detail: "A IA não respondeu a tempo." }, { status: 503 })))
    await userEvent.click(botao())
    await userEvent.click(await screen.findByRole("checkbox", { name: /Estou ciente/ }))
    await userEvent.click(screen.getByRole("button", { name: "Enviar à IA" }))
    expect(await screen.findByText("A IA não respondeu a tempo.")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Enviar à IA" })).toBeEnabled()

    servidor.use(
      http.post(ENVIO, () => HttpResponse.json({ code: "AI_BUDGET_EXHAUSTED", detail: "O limite acabou." }, { status: 402 })),
    )
    await userEvent.click(screen.getByRole("button", { name: "Enviar à IA" }))
    await waitFor(() => expect(screen.queryByText("A IA não respondeu a tempo.")).not.toBeInTheDocument())
    expect(screen.queryByText("O limite acabou.", { selector: "[role=alert], .text-danger" })).not.toBeInTheDocument()
  })
})
