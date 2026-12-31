import { HttpResponse, http } from "msw"
import { describe, expect, it, vi } from "vitest"

import { ConferenciaDaDivisao } from "@/components/processos/conferencia-da-divisao"
import { documentoApi } from "@/lib/teste/fixtures-api"
import { urlDaApi } from "@/lib/teste/handlers"
import { renderizar, screen, userEvent, waitFor, within } from "@/lib/teste/renderizar"
import { servidor } from "@/lib/teste/servidor-msw"
import type { PropostaDeDivisao, SecaoDeDestino, TrechoProposto } from "@/lib/types"

/**
 * A sugestão da IA na conferência da divisão (ADR-110 do back-end): mostra o
 * que iria e o que a máscara tira, pede a ciência, e a sugestão só preenche a
 * tela. Desfazer volta tudo; nada é gravado antes de confirmar.
 */
const PROCESSO = "3f2b1a00-1111-4222-8333-444455556666"
const ROTA = `${urlDaApi}/procurement-processes/${PROCESSO}/documents/ETP/external-versions/1/segmentation`

const SECOES: SecaoDeDestino[] = [
  { codigo: "1", titulo: "Descrição da Necessidade", ancora: true, escrita: false },
  { codigo: "4", titulo: "Estimativa das Quantidades", ancora: true, escrita: false },
]

function proposta(partes: Array<Omit<TrechoProposto, "inicio" | "fim"> & { texto: string }>): PropostaDeDivisao {
  let posicao = 0
  const trechos = partes.map(({ texto, ...trecho }) => {
    const inicio = posicao
    posicao += texto.length
    return { ...trecho, inicio, fim: posicao }
  })
  return {
    tipo: "ETP",
    revisao: 1,
    estrutura: "Estudo Técnico Preliminar",
    texto: partes.map((p) => p.texto).join(""),
    trechos,
    secoes: SECOES,
    avisos: [],
  }
}

// Preâmbulo 0-60 com três linhas (cortes possíveis em 21 e 39), bloco achado e um sem seção.
const PREAMBULO = "PREFEITURA MUNICIPAL\nContato: a@b.com.br\nA merenda acabou.\n"
const PADRAO = proposta([
  { tipo: "sem-lugar", bloco: 0, motivo: "preambulo", texto: PREAMBULO },
  { tipo: "secao", bloco: 1, titulo: "1. DESCRIÇÃO DA NECESSIDADE", secao: "1", texto: "1. DESCRIÇÃO DA NECESSIDADE\nTexto.\n" },
  { tipo: "sem-lugar", bloco: 2, titulo: "9. DAS QUANTIDADES", motivo: "sem-secao", texto: "9. DAS QUANTIDADES\n100 kits." },
])
const CORTE_DO_CONTATO = PREAMBULO.indexOf("Contato")
const CORTE_DA_MERENDA = PREAMBULO.indexOf("A merenda")

const PREVIA = {
  revision: 1,
  calls: 1,
  maxCalls: 3,
  maxCallLength: 60000,
  blocks: [
    { block: 0, start: 0, end: PREAMBULO.length, length: 1234, detections: [{ kind: "EMAIL", value: "a@b.com.br" }] },
    { block: 2, heading: "9. DAS QUANTIDADES", start: 90, end: 118, length: 1, detections: [] },
  ],
  leftOut: [],
}

const SUGESTOES = {
  revision: 1,
  suggestions: [
    { block: 0, destination: "OUT", reason: "Cabeçalho do órgão." },
    { block: 0, start: CORTE_DO_CONTATO, destination: "OUT", reason: "Contato de quem assina." },
    { block: 0, start: CORTE_DA_MERENDA, destination: "SECTION", sectionCode: "1", reason: "Fala da necessidade." },
    { block: 2, destination: "SECTION", sectionCode: "4", reason: "Fala das quantidades." },
  ],
  sent: [0, 2],
  leftOut: [],
  truncated: [],
  unplaced: [],
}

function comIa(disponivel = true) {
  servidor.use(http.get(`${urlDaApi}/ai/status`, () => HttpResponse.json({ available: disponivel })))
}

function comPrevia(previa: object = PREVIA) {
  servidor.use(http.post(`${ROTA}/ai/preview`, () => HttpResponse.json(previa)))
}

function comSugestoes(resposta: () => Response = () => HttpResponse.json(SUGESTOES)) {
  const corpos: unknown[] = []
  servidor.use(
    http.post(`${ROTA}/ai/suggestions`, async ({ request }) => {
      corpos.push(await request.json())
      return resposta()
    }),
  )
  return corpos
}

function montar(extra: { codigoDoModelo?: string } = {}) {
  const onConfirmada = vi.fn()
  renderizar(
    <ConferenciaDaDivisao processoId={PROCESSO} proposta={PADRAO} onConfirmada={onConfirmada} onRecarregar={vi.fn()} {...extra} />,
  )
  return { onConfirmada }
}

function botaoSugerir() {
  return screen.getByRole("button", { name: "Sugerir com IA" })
}

async function abrirEEnviar() {
  await waitFor(() => expect(botaoSugerir()).toBeEnabled())
  await userEvent.click(botaoSugerir())
  await userEvent.click(await screen.findByRole("checkbox", { name: /Estou ciente/ }))
  await userEvent.click(screen.getByRole("button", { name: "Enviar à IA" }))
}

function destinoDe(rotulo: string) {
  return within(screen.getByRole("listitem", { name: rotulo })).getByRole("button", { name: `Destino de ${rotulo}` })
}

describe("sugestão da IA na divisão", () => {
  it("sem IA na instalação, o botão fica desligado e diz por quê; a conferência segue à mão (ADR-029)", async () => {
    montar()
    expect(botaoSugerir()).toBeDisabled()
    expect(await screen.findByText(/Nenhum modelo de IA configurado nesta instalação/)).toBeInTheDocument()
    expect(botaoSugerir()).toHaveAccessibleDescription(/Escolha os destinos à mão/)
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
    expect(botaoSugerir()).toBeDisabled()
  })

  it("mostra o que iria, com os dados mascarados, e só envia com a ciência e ao menos um trecho", async () => {
    comIa()
    comPrevia()
    const corpos = comSugestoes()
    montar({ codigoDoModelo: "ETP-AGU" })

    await waitFor(() => expect(botaoSugerir()).toBeEnabled())
    expect(screen.getByText(/A IA sugere o destino só do texto que ficou sem lugar/)).toBeInTheDocument()
    await userEvent.click(botaoSugerir())

    const enviarPreambulo = await screen.findByRole("checkbox", { name: "Enviar Texto antes do primeiro título" })
    expect(enviarPreambulo).toBeChecked()
    expect(screen.getByText("1.234 caracteres")).toBeInTheDocument()
    expect(screen.getByText("1 caractere")).toBeInTheDocument()
    const dados = screen.getByRole("list", { name: "Dados pessoais em Texto antes do primeiro título" })
    expect(dados).toHaveTextContent("E-mail: a@b.com.br")
    expect(screen.queryByRole("list", { name: "Dados pessoais em 9. DAS QUANTIDADES" })).not.toBeInTheDocument()
    expect(screen.getByText(/nomes de pessoas não são reconhecidos e vão como estão/)).toBeInTheDocument()

    const enviar = screen.getByRole("button", { name: "Enviar à IA" })
    expect(enviar).toBeDisabled()
    expect(enviar).toHaveAccessibleDescription("Marque a ciência do envio.")

    // Tirar todos trava; devolver um destrava a regra do trecho.
    await userEvent.click(enviarPreambulo)
    await userEvent.click(screen.getByRole("checkbox", { name: "Enviar 9. DAS QUANTIDADES" }))
    expect(enviar).toHaveAccessibleDescription("Marque ao menos um trecho.")
    await userEvent.click(enviarPreambulo)
    await userEvent.click(screen.getByRole("checkbox", { name: /Estou ciente/ }))
    expect(enviar).toBeEnabled()
    expect(enviar).toHaveAccessibleDescription("")

    await userEvent.click(enviar)
    await screen.findByText("A IA sugeriu 4 destinos. Confira cada um antes de confirmar.")
    expect(corpos).toEqual([{ modelCode: "ETP-AGU", excludedBlocks: [2], acknowledged: true }])
    // O painel fecha: o botão volta para um novo pedido.
    expect(botaoSugerir()).toBeInTheDocument()
  })

  it("a sugestão preenche a tela com o selo e o motivo, corta o preâmbulo e vai na confirmação com o começo de cada parte", async () => {
    comIa()
    comPrevia()
    comSugestoes()
    const confirmacoes: unknown[] = []
    servidor.use(
      http.put(ROTA, async ({ request }) => {
        confirmacoes.push(await request.json())
        return HttpResponse.json(documentoApi)
      }),
    )
    const { onConfirmada } = montar()
    await abrirEEnviar()

    const parte1 = await screen.findByRole("listitem", { name: "Texto antes do primeiro título (parte 1)" })
    expect(within(parte1).getByText("Sugerido pela IA")).toBeInTheDocument()
    expect(within(parte1).getByText("IA: Cabeçalho do órgão.")).toBeInTheDocument()
    expect(within(parte1).queryByRole("button", { name: "Juntar com a Parte de Cima" })).not.toBeInTheDocument()

    const parte3 = screen.getByRole("listitem", { name: "Texto antes do primeiro título (parte 3)" })
    expect(within(parte3).getByLabelText(/Texto original/)).toHaveTextContent("A merenda acabou.")
    expect(destinoDe("Texto antes do primeiro título (parte 3)")).toHaveTextContent("Juntar a Descrição da Necessidade")
    expect(destinoDe("9. DAS QUANTIDADES")).toHaveTextContent("Juntar a Estimativa das Quantidades")
    expect(screen.getByText("5 blocos")).toBeInTheDocument()

    await userEvent.click(screen.getByRole("button", { name: "Confirmar Divisão" }))
    await waitFor(() => expect(onConfirmada).toHaveBeenCalled())
    expect(confirmacoes).toEqual([
      {
        replaceExisting: false,
        choices: [
          { block: 0, destination: "OUT" },
          { block: 0, start: CORTE_DO_CONTATO, destination: "OUT" },
          { block: 0, start: CORTE_DA_MERENDA, destination: "SECTION", sectionCode: "1" },
          { block: 1, destination: "SECTION", sectionCode: "1" },
          { block: 2, destination: "SECTION", sectionCode: "4" },
        ],
      },
    ])
  })

  it("trocar o destino tira o selo; juntar com a parte de cima desfaz o corte; desfazer volta tudo como estava", async () => {
    comIa()
    comPrevia()
    comSugestoes()
    montar()
    expect(destinoDe("9. DAS QUANTIDADES")).toHaveTextContent("Selecione...")
    await abrirEEnviar()

    const quantidades = await screen.findByRole("listitem", { name: "9. DAS QUANTIDADES" })
    expect(within(quantidades).getByText("Sugerido pela IA")).toBeInTheDocument()
    await userEvent.click(destinoDe("9. DAS QUANTIDADES"))
    await userEvent.click(await screen.findByRole("option", { name: 'Criar seção "9. DAS QUANTIDADES"' }))
    expect(within(quantidades).queryByText("Sugerido pela IA")).not.toBeInTheDocument()
    expect(within(quantidades).queryByText(/^IA:/)).not.toBeInTheDocument()

    const parte2 = screen.getByRole("listitem", { name: "Texto antes do primeiro título (parte 2)" })
    await userEvent.click(within(parte2).getByRole("button", { name: "Juntar com a Parte de Cima" }))
    // A parte 2 voltou para a 1; a da merenda agora é a 2, ainda com a sugestão dela.
    const novaParte1 = screen.getByRole("listitem", { name: "Texto antes do primeiro título (parte 1)" })
    expect(within(novaParte1).getByLabelText(/Texto original/)).toHaveTextContent("PREFEITURA MUNICIPAL Contato: a@b.com.br")
    expect(screen.getByRole("listitem", { name: "Texto antes do primeiro título (parte 2)" })).toHaveTextContent(
      "IA: Fala da necessidade.",
    )

    // Juntar a última parte tira o último corte: o preâmbulo volta inteiro.
    await userEvent.click(
      within(screen.getByRole("listitem", { name: "Texto antes do primeiro título (parte 2)" })).getByRole("button", {
        name: "Juntar com a Parte de Cima",
      }),
    )
    expect(screen.getByRole("listitem", { name: "Texto antes do primeiro título" })).toBeInTheDocument()

    await userEvent.click(screen.getByRole("button", { name: "Desfazer Sugestões da IA" }))
    expect(screen.queryByText("Sugerido pela IA")).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Desfazer Sugestões da IA" })).not.toBeInTheDocument()
    expect(destinoDe("9. DAS QUANTIDADES")).toHaveTextContent("Selecione...")
    expect(destinoDe("Texto antes do primeiro título")).toHaveTextContent("Fora do documento, só no registro")
  })

  it("um segundo pedido desfaz para o estado de antes do primeiro", async () => {
    comIa()
    comPrevia()
    comSugestoes()
    montar()
    await abrirEEnviar()
    await screen.findByText("A IA sugeriu 4 destinos. Confira cada um antes de confirmar.")
    comSugestoes(() =>
      HttpResponse.json({
        ...SUGESTOES,
        suggestions: [{ block: 2, destination: "SECTION", sectionCode: "1", reason: "Outra leitura." }],
      }),
    )
    await abrirEEnviar()
    await screen.findByText("A IA sugeriu 1 destino. Confira cada um antes de confirmar.")
    // O preâmbulo segue cortado pela primeira sugestão: a segunda não falou dele.
    expect(screen.getByRole("listitem", { name: "Texto antes do primeiro título (parte 3)" })).toBeInTheDocument()

    await userEvent.click(screen.getByRole("button", { name: "Desfazer Sugestões da IA" }))
    expect(destinoDe("9. DAS QUANTIDADES")).toHaveTextContent("Selecione...")
    expect(screen.getByRole("listitem", { name: "Texto antes do primeiro título" })).toBeInTheDocument()
  })

  it("enquanto prepara e enquanto a IA lê, diz que espera e não deixa pedir de novo", async () => {
    comIa()
    let soltarPrevia: () => void = () => undefined
    const previa = new Promise<void>((resolve) => {
      soltarPrevia = resolve
    })
    let soltarEnvio: () => void = () => undefined
    const envio = new Promise<void>((resolve) => {
      soltarEnvio = resolve
    })
    servidor.use(
      http.post(`${ROTA}/ai/preview`, async () => {
        await previa
        return HttpResponse.json(PREVIA)
      }),
      http.post(`${ROTA}/ai/suggestions`, async () => {
        await envio
        return HttpResponse.json(SUGESTOES)
      }),
    )
    montar()
    await waitFor(() => expect(botaoSugerir()).toBeEnabled())
    await userEvent.click(botaoSugerir())
    expect(await screen.findByText("Separando o texto sem lugar... aguarde.")).toBeInTheDocument()
    expect(botaoSugerir()).toBeDisabled()
    soltarPrevia()

    await userEvent.click(await screen.findByRole("checkbox", { name: /Estou ciente/ }))
    await userEvent.click(screen.getByRole("button", { name: "Enviar à IA" }))
    expect(await screen.findByRole("button", { name: "Pedindo a sugestão..." })).toBeDisabled()
    expect(screen.getByText("A IA está lendo o texto... aguarde.")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Cancelar" })).toBeDisabled()
    soltarEnvio()
    expect(await screen.findByText("A IA sugeriu 4 destinos. Confira cada um antes de confirmar.")).toBeInTheDocument()
  })

  it("avisa o que não coube no envio e o que foi só em parte, no singular e no plural", async () => {
    comIa()
    comPrevia({ ...PREVIA, calls: 3, leftOut: [2] })
    comSugestoes(() =>
      HttpResponse.json({ ...SUGESTOES, suggestions: [], sent: [0], leftOut: [2], truncated: [0] }),
    )
    montar()
    await waitFor(() => expect(botaoSugerir()).toBeEnabled())
    await userEvent.click(botaoSugerir())
    expect(await screen.findByText(/O texto passa de 3 chamadas de 60.000 caracteres\. 1 trecho não vai e fica sem sugestão\./)).toBeInTheDocument()
    expect(screen.getByText(/· não cabe no envio/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole("checkbox", { name: /Estou ciente/ }))
    await userEvent.click(screen.getByRole("button", { name: "Enviar à IA" }))
    expect(
      await screen.findByText(
        "A IA não achou destino seguro para o texto sem lugar. Escolha à mão. 1 trecho não coube no envio e segue sem sugestão. 1 trecho foi só em parte, por ser maior que uma chamada.",
      ),
    ).toBeInTheDocument()
  })

  it("o trecho que a IA não pôde colocar fica sem destino, diz por quê e trava a confirmação até a escolha", async () => {
    comIa()
    comPrevia()
    comSugestoes(() =>
      HttpResponse.json({
        ...SUGESTOES,
        suggestions: [SUGESTOES.suggestions[0], SUGESTOES.suggestions[3]],
        unplaced: [{ block: 0, start: CORTE_DA_MERENDA, cause: "HAS_CONTENT" }],
      }),
    )
    montar()
    await waitFor(() => expect(botaoSugerir()).toBeEnabled())
    await userEvent.click(botaoSugerir())
    await userEvent.click(await screen.findByRole("checkbox", { name: /Estou ciente/ }))
    await userEvent.click(screen.getByRole("button", { name: "Enviar à IA" }))
    const aviso = "A IA sugeriu deixar fora, mas o trecho tem conteúdo. Escolha o destino."
    expect(await screen.findByText(aviso)).toBeInTheDocument()
    expect(screen.getByText("1 bloco sem destino")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Confirmar Divisão" })).toBeDisabled()

    await userEvent.click(screen.getByRole("button", { name: "Destino de Texto antes do primeiro título (parte 2)" }))
    await userEvent.click(screen.getByRole("option", { name: /Fora do documento/ }))
    expect(screen.queryByText(aviso)).not.toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Confirmar Divisão" })).toBeEnabled()
  })

  it("no plural", async () => {
    comIa()
    comPrevia({ ...PREVIA, leftOut: [0, 2] })
    comSugestoes(() =>
      HttpResponse.json({ ...SUGESTOES, suggestions: [SUGESTOES.suggestions[3]], sent: [], leftOut: [0, 2], truncated: [0, 2] }),
    )
    montar()
    await waitFor(() => expect(botaoSugerir()).toBeEnabled())
    await userEvent.click(botaoSugerir())
    expect(await screen.findByText(/2 trechos não vão e ficam sem sugestão\./)).toBeInTheDocument()
    await userEvent.click(screen.getByRole("checkbox", { name: /Estou ciente/ }))
    await userEvent.click(screen.getByRole("button", { name: "Enviar à IA" }))
    expect(
      await screen.findByText(
        "A IA sugeriu 1 destino. Confira cada um antes de confirmar. 2 trechos não couberam no envio e segue sem sugestão. 2 trechos foram só em parte, por ser maior que uma chamada.",
      ),
    ).toBeInTheDocument()
  })

  it("sem texto sem lugar, diz que não há o que pedir; cancelar fecha sem enviar", async () => {
    comIa()
    comPrevia({ ...PREVIA, calls: 0, blocks: [] })
    montar()
    await waitFor(() => expect(botaoSugerir()).toBeEnabled())
    await userEvent.click(botaoSugerir())
    expect(await screen.findByText("Todo o texto já tem lugar. Não há o que pedir à IA.")).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Fechar" }))

    comPrevia()
    const corpos = comSugestoes()
    await userEvent.click(botaoSugerir())
    await userEvent.click(await screen.findByRole("button", { name: "Cancelar" }))
    expect(botaoSugerir()).toBeInTheDocument()
    expect(corpos).toEqual([])
  })

  it("os erros da prévia e do envio aparecem; o limite do plano fica com o aviso próprio", async () => {
    comIa()
    servidor.use(
      http.post(`${ROTA}/ai/preview`, () =>
        HttpResponse.json({ detail: "A divisão desta revisão já foi conferida." }, { status: 409 }),
      ),
    )
    montar()
    await waitFor(() => expect(botaoSugerir()).toBeEnabled())
    await userEvent.click(botaoSugerir())
    expect(await screen.findByText("A divisão desta revisão já foi conferida.")).toBeInTheDocument()

    comPrevia()
    comSugestoes(() => HttpResponse.json({ detail: "A IA não respondeu a tempo." }, { status: 503 }))
    await userEvent.click(botaoSugerir())
    await userEvent.click(await screen.findByRole("checkbox", { name: /Estou ciente/ }))
    await userEvent.click(screen.getByRole("button", { name: "Enviar à IA" }))
    expect(await screen.findByText("A IA não respondeu a tempo.")).toBeInTheDocument()
    // O painel segue aberto para tentar de novo.
    expect(screen.getByRole("button", { name: "Enviar à IA" })).toBeEnabled()

    comSugestoes(() =>
      HttpResponse.json({ code: "AI_BUDGET_EXHAUSTED", detail: "O limite acabou." }, { status: 402 }),
    )
    await userEvent.click(screen.getByRole("button", { name: "Enviar à IA" }))
    await waitFor(() => expect(screen.queryByText("A IA não respondeu a tempo.")).not.toBeInTheDocument())
    expect(screen.queryByText("O limite acabou.", { selector: "[role=alert], .text-danger" })).not.toBeInTheDocument()
  })

  it("o erro da confirmação some ao aplicar ou desfazer a sugestão e ao juntar partes", async () => {
    comIa()
    comPrevia()
    comSugestoes()
    servidor.use(http.put(ROTA, () => HttpResponse.json({ detail: "O corte 21 não cai no começo de uma linha." }, { status: 422 })))
    montar()
    await abrirEEnviar()
    await userEvent.click(await screen.findByRole("button", { name: "Confirmar Divisão" }))
    expect(await screen.findByText("O corte 21 não cai no começo de uma linha.")).toBeInTheDocument()
    await userEvent.click(
      within(screen.getByRole("listitem", { name: "Texto antes do primeiro título (parte 2)" })).getByRole("button", {
        name: "Juntar com a Parte de Cima",
      }),
    )
    expect(screen.queryByText("O corte 21 não cai no começo de uma linha.")).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole("button", { name: "Confirmar Divisão" }))
    expect(await screen.findByText("O corte 21 não cai no começo de uma linha.")).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Desfazer Sugestões da IA" }))
    expect(screen.queryByText("O corte 21 não cai no começo de uma linha.")).not.toBeInTheDocument()

    // Desfeita a sugestão, o bloco 9 volta sem destino: a escolha à mão destrava a confirmação.
    await userEvent.click(destinoDe("9. DAS QUANTIDADES"))
    await userEvent.click(await screen.findByRole("option", { name: "Juntar a Estimativa das Quantidades" }))
    await userEvent.click(screen.getByRole("button", { name: "Confirmar Divisão" }))
    expect(await screen.findByText("O corte 21 não cai no começo de uma linha.")).toBeInTheDocument()
    await abrirEEnviar()
    await screen.findByText("A IA sugeriu 4 destinos. Confira cada um antes de confirmar.")
    expect(screen.queryByText("O corte 21 não cai no começo de uma linha.")).not.toBeInTheDocument()
  })
})
