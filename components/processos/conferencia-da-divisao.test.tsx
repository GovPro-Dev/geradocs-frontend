import { HttpResponse, http } from "msw"
import { describe, expect, it, vi } from "vitest"

import { ConferenciaDaDivisao } from "@/components/processos/conferencia-da-divisao"
import { documentoApi } from "@/lib/teste/fixtures-api"
import { urlDaApi } from "@/lib/teste/handlers"
import { renderizar, screen, userEvent, within } from "@/lib/teste/renderizar"
import { servidor } from "@/lib/teste/servidor-msw"
import type { PropostaDeDivisao, SecaoDeDestino, TrechoProposto } from "@/lib/types"

/**
 * A conferência da divisão (ADR-108 do back-end): cada bloco do original ao
 * lado do destino, e a confirmação só segue com todo bloco decidido.
 */
const PROCESSO = "3f2b1a00-1111-4222-8333-444455556666"
const ROTA = `${urlDaApi}/procurement-processes/${PROCESSO}/documents/ETP/external-versions/1/segmentation`

const SECOES: SecaoDeDestino[] = [
  { codigo: "1", titulo: "Descrição da Necessidade", ancora: true, escrita: false },
  { codigo: "4", titulo: "Estimativa das Quantidades", ancora: true, escrita: false },
  { codigo: "AH-1", titulo: "Observações", ancora: false, escrita: true },
]

function proposta(
  partes: Array<Omit<TrechoProposto, "inicio" | "fim"> & { texto: string }>,
  secoes = SECOES,
): PropostaDeDivisao {
  let posicao = 0
  const trechos = partes.map(({ texto, ...trecho }) => {
    const inicio = posicao
    posicao += texto.length
    return { ...trecho, inicio, fim: posicao }
  })
  return { tipo: "ETP", revisao: 1, estrutura: "Estudo Técnico Preliminar", texto: partes.map((p) => p.texto).join(""), trechos, secoes, avisos: [] }
}

/** Preâmbulo, um bloco achado com carimbo no meio, um sem seção e um de título igual ao da seção avulsa. */
const PADRAO = proposta([
  { tipo: "sem-lugar", bloco: 0, motivo: "preambulo", texto: "PREFEITURA MUNICIPAL\n" },
  { tipo: "secao", bloco: 1, titulo: "1. DESCRIÇÃO DA NECESSIDADE", secao: "1", texto: "1. DESCRIÇÃO DA NECESSIDADE\nA merenda\n" },
  { tipo: "carimbo", bloco: 0, texto: "Assinado digitalmente\n" },
  { tipo: "secao", bloco: 1, titulo: "1. DESCRIÇÃO DA NECESSIDADE", secao: "1", texto: "acabou.\n" },
  { tipo: "sem-lugar", bloco: 2, titulo: "5. DO FORO", motivo: "sem-secao", texto: "5. DO FORO\nFica eleito o foro.\n" },
  { tipo: "sem-lugar", bloco: 3, titulo: "OBSERVAÇÕES", motivo: "empate", texto: "OBSERVAÇÕES\nNota final." },
])

function montar(p = PADRAO, extra: { codigoDoModelo?: string } = {}) {
  const onConfirmada = vi.fn()
  const onRecarregar = vi.fn()
  renderizar(
    <ConferenciaDaDivisao
      processoId={PROCESSO}
      proposta={p}
      onConfirmada={onConfirmada}
      onRecarregar={onRecarregar}
      {...extra}
    />,
  )
  return { onConfirmada, onRecarregar }
}

function confirmarBotao() {
  return screen.getByRole("button", { name: /Confirmar Divisão|Confirmando/ })
}

async function escolher(rotuloDoBotao: string, opcao: string) {
  await userEvent.click(screen.getByRole("button", { name: rotuloDoBotao }))
  await userEvent.click(await screen.findByRole("option", { name: opcao }))
}

function capturarConfirmacao(resposta: () => Response = () => HttpResponse.json(documentoApi)) {
  const corpos: unknown[] = []
  servidor.use(
    http.put(ROTA, async ({ request }) => {
      corpos.push(await request.json())
      return resposta()
    }),
  )
  return corpos
}

describe("conferência da divisão", () => {
  it("mostra cada bloco com o original, o motivo e o destino inicial", () => {
    montar()

    expect(screen.getByText("Estudo Técnico Preliminar")).toBeInTheDocument()
    expect(screen.getByText("4 blocos")).toBeInTheDocument()
    expect(screen.getByText("1 carimbo do GPI fora do texto")).toBeInTheDocument()
    expect(screen.getByText("1 bloco sem destino")).toBeInTheDocument()

    const preambulo = screen.getByRole("listitem", { name: "Texto antes do primeiro título" })
    expect(within(preambulo).getByText("PREFEITURA MUNICIPAL")).toBeInTheDocument()
    expect(within(preambulo).getByRole("button", { name: /Destino de/ })).toHaveTextContent(
      "Fora do documento, só no registro",
    )
    expect(within(preambulo).getByText("Fica no registro da versão 0, fora do rascunho.")).toBeInTheDocument()

    const achado = screen.getByRole("listitem", { name: "1. DESCRIÇÃO DA NECESSIDADE" })
    expect(within(achado).getByText("Achado em Descrição da Necessidade")).toBeInTheDocument()
    // O carimbo saiu, e a quebra em volta dele não se repete.
    expect(within(achado).getByLabelText("Texto original: 1. DESCRIÇÃO DA NECESSIDADE")).toHaveTextContent(
      "1. DESCRIÇÃO DA NECESSIDADE A merenda acabou.",
    )
    expect(within(achado).getByText("A seção leva o texto sem a linha do título.")).toBeInTheDocument()

    const foro = screen.getByRole("listitem", { name: "5. DO FORO" })
    expect(within(foro).getByText("Sem seção na estrutura")).toBeInTheDocument()
    expect(within(foro).getByRole("button", { name: "Destino de 5. DO FORO" })).toHaveTextContent("Selecione...")

    // O título igual ao da seção avulsa já começa nela.
    const observacoes = screen.getByRole("listitem", { name: "OBSERVAÇÕES" })
    expect(within(observacoes).getByText("Mais de uma seção possível")).toBeInTheDocument()
    expect(within(observacoes).getByRole("button", { name: "Destino de OBSERVAÇÕES" })).toHaveTextContent(
      "Juntar a Observações",
    )

    expect(screen.getByText('Falta decidir o destino do bloco "5. DO FORO".', { selector: ":not(.sr-only)" })).toBeInTheDocument()
    expect(confirmarBotao()).toBeDisabled()
    expect(confirmarBotao()).toHaveAccessibleDescription('Falta decidir o destino do bloco "5. DO FORO".')
  })

  it("as opções: fora só no preâmbulo, criar seção só com título, juntar a qualquer seção", async () => {
    montar()
    await userEvent.click(screen.getByRole("button", { name: "Destino de Texto antes do primeiro título" }))
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual([
      "Fora do documento, só no registro",
      "Juntar a Descrição da Necessidade",
      "Juntar a Estimativa das Quantidades",
      "Juntar a Observações",
    ])
    await userEvent.keyboard("{Escape}")
    await userEvent.click(screen.getByRole("button", { name: "Destino de 5. DO FORO" }))
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual([
      'Criar seção "5. DO FORO"',
      "Juntar a Descrição da Necessidade",
      "Juntar a Estimativa das Quantidades",
      "Juntar a Observações",
    ])
  })

  it("a seção nova entra depois da seção do bloco anterior, e a posição muda", async () => {
    montar()
    await escolher("Destino de 5. DO FORO", 'Criar seção "5. DO FORO"')

    const foro = screen.getByRole("listitem", { name: "5. DO FORO" })
    expect(within(foro).getByText("O título vira o nome da seção.")).toBeInTheDocument()
    const posicao = within(foro).getByRole("button", { name: "Posição da seção nova 5. DO FORO" })
    expect(posicao).toHaveTextContent("Descrição da Necessidade")
    await userEvent.click(posicao)
    // Só as seções da estrutura são posição; a avulsa não.
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual([
      "Descrição da Necessidade",
      "Estimativa das Quantidades",
    ])
    await userEvent.click(screen.getByRole("option", { name: "Estimativa das Quantidades" }))
    expect(posicao).toHaveTextContent("Estimativa das Quantidades")
    expect(screen.queryByText(/blocos? sem destino/)).not.toBeInTheDocument()
  })

  it("a seção já escrita pede para marcar a substituição, e a confirmação manda cada destino", async () => {
    const corpos = capturarConfirmacao()
    const { onConfirmada } = montar(PADRAO, { codigoDoModelo: "AGU-ETP" })
    await escolher("Destino de 5. DO FORO", "Juntar a Estimativa das Quantidades")
    expect(
      within(screen.getByRole("listitem", { name: "5. DO FORO" })).getByText("O título fica como subtítulo na seção."),
    ).toBeInTheDocument()

    expect(screen.getByText(/Esta seção já tem texto: Observações\./)).toBeInTheDocument()
    expect(confirmarBotao()).toBeDisabled()
    expect(confirmarBotao()).toHaveAccessibleDescription("Marque que quer substituir o texto atual.")

    await userEvent.click(screen.getByRole("checkbox", { name: "Substituir o texto atual" }))
    expect(confirmarBotao()).toBeEnabled()
    await userEvent.click(confirmarBotao())

    await vi.waitFor(() => expect(onConfirmada).toHaveBeenCalled())
    expect(corpos).toEqual([
      {
        modelCode: "AGU-ETP",
        replaceExisting: true,
        choices: [
          { block: 0, destination: "OUT" },
          { block: 1, destination: "SECTION", sectionCode: "1" },
          { block: 2, destination: "SECTION", sectionCode: "4" },
          { block: 3, destination: "SECTION", sectionCode: "AH-1" },
        ],
      },
    ])
  })

  it("sem seção escrita no destino, não há aviso e a substituição vai falsa", async () => {
    const corpos = capturarConfirmacao()
    const { onConfirmada } = montar()
    await escolher("Destino de OBSERVAÇÕES", "Juntar a Estimativa das Quantidades")
    await escolher("Destino de 5. DO FORO", 'Criar seção "5. DO FORO"')
    expect(screen.queryByText(/já tem texto/)).not.toBeInTheDocument()
    await userEvent.click(confirmarBotao())

    await vi.waitFor(() => expect(onConfirmada).toHaveBeenCalled())
    expect(corpos[0]).toMatchObject({
      replaceExisting: false,
      choices: expect.arrayContaining([{ block: 2, destination: "NEW_SECTION", anchorSectionCode: "1" }]),
    })
    expect(corpos[0]).not.toHaveProperty("modelCode")
  })

  it("enquanto confirma, o botão diz e trava", async () => {
    let soltar: () => void = () => undefined
    servidor.use(
      http.put(ROTA, () => new Promise<Response>((resolver) => (soltar = () => resolver(HttpResponse.json(documentoApi))))),
    )
    const { onConfirmada } = montar()
    await escolher("Destino de 5. DO FORO", 'Criar seção "5. DO FORO"')
    await userEvent.click(screen.getByRole("checkbox", { name: "Substituir o texto atual" }))
    await userEvent.click(confirmarBotao())

    expect(await screen.findByRole("button", { name: "Confirmando..." })).toBeDisabled()
    soltar()
    await vi.waitFor(() => expect(onConfirmada).toHaveBeenCalled())
  })

  it("a seção nova com o nome de uma que existe trava com a frase do servidor", async () => {
    montar()
    await escolher("Destino de 5. DO FORO", 'Criar seção "5. DO FORO"')
    await escolher("Destino de OBSERVAÇÕES", 'Criar seção "OBSERVAÇÕES"')
    expect(
      screen.getByText('O documento já tem a seção "Observações": junte o bloco a ela.', { selector: ":not(.sr-only)" }),
    ).toBeInTheDocument()
    expect(confirmarBotao()).toBeDisabled()
  })

  it("a recusa do servidor aparece e some ao mudar um destino", async () => {
    capturarConfirmacao(() =>
      HttpResponse.json({ status: 400, detail: "A seção 9 não existe neste documento." }, { status: 400 }),
    )
    const { onRecarregar, onConfirmada } = montar()
    await escolher("Destino de 5. DO FORO", "Juntar a Descrição da Necessidade")
    await userEvent.click(screen.getByRole("checkbox", { name: "Substituir o texto atual" }))
    await userEvent.click(confirmarBotao())

    expect(await screen.findByText("A seção 9 não existe neste documento.")).toBeInTheDocument()
    expect(onRecarregar).not.toHaveBeenCalled()
    expect(onConfirmada).not.toHaveBeenCalled()

    await escolher("Destino de 5. DO FORO", 'Criar seção "5. DO FORO"')
    expect(screen.queryByText("A seção 9 não existe neste documento.")).not.toBeInTheDocument()

    await userEvent.click(confirmarBotao())
    expect(await screen.findByText("A seção 9 não existe neste documento.")).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Posição da seção nova 5. DO FORO" }))
    await userEvent.click(screen.getByRole("option", { name: "Estimativa das Quantidades" }))
    expect(screen.queryByText("A seção 9 não existe neste documento.")).not.toBeInTheDocument()
  })

  it("se alguém escreveu nas seções depois da leitura, a proposta é lida de novo", async () => {
    capturarConfirmacao(() =>
      HttpResponse.json(
        { status: 409, code: "SECTIONS_ALREADY_WRITTEN", detail: "Estas seções já têm texto: Observações." },
        { status: 409 },
      ),
    )
    const { onRecarregar } = montar()
    await escolher("Destino de 5. DO FORO", 'Criar seção "5. DO FORO"')
    await userEvent.click(screen.getByRole("checkbox", { name: "Substituir o texto atual" }))
    await userEvent.click(confirmarBotao())

    await vi.waitFor(() => expect(onRecarregar).toHaveBeenCalled())
  })

  it("um bloco só, vários carimbos e várias seções escritas falam no plural certo", () => {
    const escritas = SECOES.map((s) => ({ ...s, escrita: true }))
    montar(
      proposta(
        [
          { tipo: "secao", bloco: 1, titulo: "1. NECESSIDADE", secao: "1", texto: "1. NECESSIDADE\nantes\n" },
          { tipo: "carimbo", bloco: 0, texto: "Pág. 1 000123/2026\n" },
          { tipo: "secao", bloco: 1, titulo: "1. NECESSIDADE", secao: "1", texto: "meio\n" },
          { tipo: "carimbo", bloco: 0, texto: "Pág. 2 000123/2026\n" },
          { tipo: "secao", bloco: 1, titulo: "1. NECESSIDADE", secao: "1", texto: "fim" },
        ],
        escritas,
      ),
    )
    expect(screen.getByText("1 bloco")).toBeInTheDocument()
    expect(screen.getByText("2 carimbos do GPI fora do texto")).toBeInTheDocument()
    expect(screen.getByText(/Esta seção já tem texto: Descrição da Necessidade\./)).toBeInTheDocument()
  })

  it("vários blocos sem destino e várias seções a substituir", async () => {
    const escritas = SECOES.map((s) => ({ ...s, escrita: true }))
    montar(
      proposta(
        [
          { tipo: "sem-lugar", bloco: 1, titulo: "A", motivo: "divergente", texto: "A\ntexto a\n" },
          { tipo: "sem-lugar", bloco: 2, titulo: "B", motivo: "secao-ocupada", texto: "B\ntexto b" },
        ],
        escritas,
      ),
    )
    expect(screen.getByText("2 blocos sem destino")).toBeInTheDocument()
    expect(screen.getByText("Fundamento e título apontam seções diferentes")).toBeInTheDocument()
    expect(screen.getByText("A seção já recebeu outro bloco")).toBeInTheDocument()
    await escolher("Destino de A", "Juntar a Descrição da Necessidade")
    await escolher("Destino de B", "Juntar a Estimativa das Quantidades")
    expect(
      screen.getByText(/Estas seções já têm texto: Descrição da Necessidade; Estimativa das Quantidades\./),
    ).toBeInTheDocument()
  })

  it("o preâmbulo pode ir para uma seção, e o bloco sem motivo não mostra etiqueta", async () => {
    montar(
      proposta([
        { tipo: "sem-lugar", bloco: 0, motivo: "preambulo", texto: "Abertura\n" },
        { tipo: "sem-lugar", bloco: 1, titulo: "X", texto: "X\ny" },
      ]),
    )
    await escolher("Destino de Texto antes do primeiro título", "Juntar a Descrição da Necessidade")
    const preambulo = screen.getByRole("listitem", { name: "Texto antes do primeiro título" })
    expect(within(preambulo).queryByText(/Fica no registro/)).not.toBeInTheDocument()
    expect(within(preambulo).queryByText(/título/i, { selector: "p" })).not.toBeInTheDocument()
    await escolher("Destino de Texto antes do primeiro título", "Fora do documento, só no registro")
    expect(within(preambulo).getByText("Fica no registro da versão 0, fora do rascunho.")).toBeInTheDocument()
    expect(within(screen.getByRole("listitem", { name: "X" })).queryByText(/Sem seção|Mais de uma/)).not.toBeInTheDocument()
  })

  it("sem seção da estrutura, criar seção não tem onde entrar e o bloco segue sem destino", async () => {
    montar(
      proposta([{ tipo: "sem-lugar", bloco: 1, titulo: "X", motivo: "sem-secao", texto: "X\ny" }], [SECOES[2]!]),
    )
    await escolher("Destino de X", 'Criar seção "X"')
    expect(screen.getByText("1 bloco sem destino")).toBeInTheDocument()
  })
})
