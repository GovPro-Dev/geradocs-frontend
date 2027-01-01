import type { QueryClient } from "@tanstack/react-query"
import { HttpResponse, http } from "msw"
import { describe, expect, it, vi } from "vitest"

import { PainelDaSecao, memoriaDoValor } from "@/components/documentos/paineis"
import { chaves } from "@/lib/api/hooks"
import { consultarPrecoDeReferencia } from "@/lib/api/procurement-client"
import { secoesPorTipoBase } from "@/lib/documentos"
import { metodoCitado } from "@/lib/dominio/estimativa"
import { chaveDoItem, PENDENCIA_DO_ITEM } from "@/lib/dominio/pesquisa-de-precos"
import { TEXTO_DO_ORCAMENTO_SIGILOSO } from "@/lib/dominio/orcamento-sigiloso"
import { partesDoTexto } from "@/lib/dominio/tabela"
import { SEM_VALOR } from "@/lib/format"
import { comEstimativaQueGrava } from "@/lib/teste/estimativa"
import { urlDaApi } from "@/lib/teste/handlers"
import { formulariosComTextoPorSalvar } from "@/lib/navegador/rascunho-local"
import { processoApi } from "@/lib/teste/fixtures-api"
import {
  comPrecoDeReferencia,
  itemDaReferenciaApi,
  referenciaApi,
  referenciaSemMetodoApi,
} from "@/lib/teste/preco-de-referencia"
import { cleanup, clienteDeConsultas, renderizar, renderizarCom, screen, userEvent } from "@/lib/teste/renderizar"
import { servidor } from "@/lib/teste/servidor-msw"
import { comOrcamentoSigiloso } from "@/lib/teste/valor-da-contratacao"
import type { SecaoDocumento } from "@/lib/types"

/**
 * Os painéis de quantidade e de valor do ETP.
 *
 * <p>Eram três campos com números fixos do protótipo — 150,00 × R$ 3.233,33 =
 * R$ 484.999,50 — iguais em toda contratação, que ninguém salvava e que não
 * vinham do processo. O que estes testes cobram é o oposto: os números vêm dos
 * itens que as secretarias pediram, e o que a seção guarda é a memória de
 * cálculo escrita a partir deles.
 */
const PROCESSO = "3f2b1a00-1111-4222-8333-444455556666"

const toast = vi.fn()
vi.mock("@/components/shared/providers", async (original) => ({
  ...(await original<typeof import("@/components/shared/providers")>()),
  useToast: () => toast,
}))

const secao = (titulo: string, painel: "necessidade" | "quantidades" | "valor"): SecaoDocumento => ({
  id: "4",
  titulo,
  fundamentoLegal: "Art. 18, § 1º, Lei 14.133/21",
  hint: "",
  obrigatoria: true,
  origem: "catalogo",
  status: "Não iniciado",
  conteudo: "",
  painel,
})

/** @param cotados o que se cota, quando a solução escolhida compra outra coisa */
function comConsolidacao(itens: unknown[], cotados?: unknown[]) {
  servidor.use(
    http.get(`${urlDaApi}/procurement-processes/:id/demand-consolidation`, () =>
      HttpResponse.json({ items: itens, incongruences: [], ...(cotados ? { pricedItems: cotados } : {}) }),
    ),
  )
}

function comDfds(dfds: unknown[]) {
  servidor.use(
    http.get(`${urlDaApi}/procurement-processes/:id/dfds`, () => HttpResponse.json(dfds)),
  )
  // A demanda consolidada sai dos mesmos DFDs, um item por descrição, e sem outra solução é o que se cota (§181).
  const consolidados = new Map<string, { total: number }>()
  for (const d of dfds as { departmentName: string; items: { description: string; unit: string; quantity: number }[] }[]) {
    for (const i of d.items) {
      const id = chaveDoItem(i.description)
      const total = (consolidados.get(id)?.total ?? 0) + i.quantity
      const item = { id, description: i.description, unit: i.unit, total, summable: true, byDepartment: [] }
      consolidados.set(id, item)
    }
  }
  comConsolidacao([...consolidados.values()])
}

const dfd = (fileName: string, departmentName: string, items: unknown[]) => ({
  id: "d-1",
  fileName,
  departmentId: "02753761-6201-45f7-a9d9-2a1abf6d4f3c",
  departmentName,
  submittedAt: "2026-03-10T12:00:00Z",
  items,
  file: null,
})

const TITULOS = {
  necessidade: "Descrição da Necessidade",
  quantidades: "Estimativa das Quantidades",
  valor: "Estimativa do Valor",
} as const

/** @param queryClient o cliente com o cache que o teste semeou; sem ele, um cliente novo */
function renderizarPainel(qual: "necessidade" | "quantidades" | "valor", queryClient?: QueryClient) {
  const setRascunho = vi.fn()
  const gerar = vi.fn()
  const painel = (
    <PainelDaSecao
      secao={secao(TITULOS[qual], qual)}
      processoId={PROCESSO}
      rascunho=""
      setRascunho={setRascunho}
      gerando={false}
      onGerarComIa={gerar}
    />
  )
  const { unmount } = queryClient ? renderizarCom(queryClient, painel) : renderizar(painel)
  return { setRascunho, gerar, unmount }
}

describe("painel de quantidades", () => {
  it("mostra o que cada secretaria pediu e o total, e não um número inventado", async () => {
    comConsolidacao([
      {
        description: "Papel A4",
        unit: "RESMA",
        total: 1500,
        summable: true,
        byDepartment: [
          { departmentName: "Educação", quantity: 1200, unit: "RESMA" },
          { departmentName: "Saúde", quantity: 300, unit: "RESMA" },
        ],
      },
    ])
    renderizarPainel("quantidades")

    expect(await screen.findByText("Papel A4")).toBeInTheDocument()
    expect(screen.getByText(/Educação: 1\.200,00/)).toBeInTheDocument()
    expect(screen.getByText("1.500,00")).toBeInTheDocument()
    expect(screen.getByText("Resma (RESMA)")).toBeInTheDocument()
  })

  it("com CATMAT/CATSER informado, a memória ganha a coluna do código", async () => {
    comConsolidacao([
      {
        description: "Papel A4",
        unit: "RESMA",
        total: 150,
        summable: true,
        catalogCode: "461777",
        byDepartment: [
          { departmentName: "Educação", quantity: 100, unit: "RESMA" },
          { departmentName: "Saúde", quantity: 50, unit: "RESMA" },
        ],
      },
      {
        description: "Caneta",
        unit: "UN",
        total: 10,
        summable: false,
        byDepartment: [
          { departmentName: "Educação", quantity: 5, unit: "UN" },
          { departmentName: "Saúde", quantity: 5, unit: "CX" },
        ],
      },
    ])
    const { setRascunho } = renderizarPainel("quantidades")

    // O código aparece também na tabela do painel, sob o nome do item.
    expect(await screen.findByText("Código do catálogo 461777")).toBeInTheDocument()
    await userEvent.click(await screen.findByRole("button", { name: "Preencher com dados do processo" }))

    const texto = setRascunho.mock.calls[0]?.[0] as string
    expect(partesDoTexto(texto)).toContainEqual({
      tipo: "tabela",
      linhas: [
        ["Item", "CATMAT/CATSER", "Secretaria", "Quantidade", "Unidade"],
        ["Papel A4", "461777", "Educação", "100,00", "RESMA"],
        ["Papel A4", "461777", "Saúde", "50,00", "RESMA"],
        ["Total de Papel A4", "", "", "150,00", "RESMA"],
        ["Caneta", "", "Educação", "5,00", "UN"],
        ["Caneta", "", "Saúde", "5,00", "CX"],
        ["Total de Caneta", "", "não somável: as secretarias usaram unidades diferentes", "", ""],
      ],
    })
  })

  it("unidades divergentes não viram um total somado", async () => {
    comConsolidacao([
      {
        description: "Papel A4",
        unit: "RESMA",
        total: 0,
        summable: false,
        byDepartment: [
          { departmentName: "Educação", quantity: 1200, unit: "RESMA" },
          { departmentName: "Saúde", quantity: 30, unit: "CX" },
        ],
      },
    ])
    renderizarPainel("quantidades")

    // Mostrar um total ali seria a plataforma afirmando um número que ninguém
    // pode usar.
    expect(await screen.findByText("Papel A4")).toBeInTheDocument()
    expect(screen.getByText(SEM_VALOR)).toBeInTheDocument()
  })

  const consolidado = (id: string, description: string, unit: string, total: number) => ({
    id, description, unit, total, summable: true, byDepartment: [{ departmentName: "Educação", quantity: total, unit }],
  })
  const PAGINA = { ...consolidado("i1", "Página impressa", "Página", 100000), byDepartment: [] }

  it("a memória das quantidades traz tudo o que se compra na solução escolhida (decisão 181)", async () => {
    const papel = consolidado("p1", "Papel A4", "RESMA", 500)
    const caneta = { ...consolidado("c1", "Caneta", "UN", 9), summable: false }
    comConsolidacao([consolidado("t1", "Toner preto", "UN", 40), papel, caneta], [papel, caneta, PAGINA])
    const solucao = (selected: boolean, name: string) => ({ id: name, name, description: "x", selected, items: [
      { id: "i1", description: "Página impressa", unit: "Página", quantity: 100000, calculation: "40 × 2.500 = 100.000",
        warnings: [], assumptions: [], replaces: [{ itemId: "t1", description: "Toner preto", total: 40, unit: "UN" }] },
    ] })
    servidor.use(http.get(`${urlDaApi}/procurement-processes/:id/market-alternatives`, () =>
      HttpResponse.json([solucao(false, "Compra"), solucao(true, "Outsourcing")])))
    const { setRascunho } = renderizarPainel("quantidades")
    expect(await screen.findByText("Na solução escolhida (Outsourcing), cota-se: Papel A4, 500,00 Resma (RESMA);"
      + " Caneta, quantidade não somável; Página impressa, 100.000,00 Página.")).toBeInTheDocument()
    await userEvent.click(await screen.findByRole("button", { name: "Preencher com dados do processo" }))
    const texto = setRascunho.mock.calls[0]?.[0] as string
    expect(texto).toContain("Toner preto")
    expect(texto).toContain("Na solução escolhida (Outsourcing), as quantidades a contratar são:")
    // O papel que ninguém substitui continua na compra: a lista do que se contrata não pode omiti-lo.
    expect(partesDoTexto(texto)).toContainEqual({
      tipo: "tabela",
      linhas: [
        ["Item", "Quantidade", "Unidade", "No lugar de", "Conta"],
        ["Papel A4", "500,00", "RESMA", "", ""],
        ["Caneta", "não somável", "", "", ""],
        ["Página impressa", "100.000,00", "Página", "Toner preto", "40 × 2.500 = 100.000"],
      ],
    })
  })

  it("sem conseguir ler a solução escolhida, diz o erro e não oferece a memória (decisão 181)", async () => {
    comConsolidacao([consolidado("t1", "Toner preto", "UN", 40)], [PAGINA])
    servidor.use(http.get(`${urlDaApi}/procurement-processes/:id/market-alternatives`, () => new HttpResponse(null, { status: 500 })))
    renderizarPainel("quantidades")
    expect(await screen.findByText(/Não foi possível carregar a solução escolhida/)).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Preencher com dados do processo" })).not.toBeInTheDocument()
  })

  it("com a solução em releitura, a memória espera a resposta (decisão 181)", async () => {
    comConsolidacao([consolidado("t1", "Toner preto", "UN", 40)])
    let responder = () => {}
    const espera = new Promise<void>((fim) => (responder = fim))
    servidor.use(http.get(`${urlDaApi}/procurement-processes/:id/market-alternatives`, async () => {
      await espera
      return HttpResponse.json([])
    }))
    const queryClient = clienteDeConsultas()
    queryClient.setQueryData(chaves.alternativasMercado(PROCESSO), [])
    renderizarPainel("quantidades", queryClient)
    expect(await screen.findByText("Toner preto")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Preencher com dados do processo" })).not.toBeInTheDocument()
    responder()
    expect(await screen.findByRole("button", { name: "Preencher com dados do processo" })).toBeInTheDocument()
  })

  it("escreve a memória de cálculo a partir dos DFDs, dizendo de onde veio cada quantidade", async () => {
    comConsolidacao([
      {
        description: "Papel A4",
        unit: "RESMA",
        total: 1500,
        summable: true,
        byDepartment: [{ departmentName: "Educação", quantity: 1500, unit: "RESMA" }],
      },
    ])
    const { setRascunho } = renderizarPainel("quantidades")

    await userEvent.click(await screen.findByRole("button", { name: "Preencher com dados do processo" }))

    const texto = setRascunho.mock.calls[0]?.[0] as string
    // Em tabela (§100), que a prévia, o PDF e o DOCX desenham como tabela.
    expect(partesDoTexto(texto)).toContainEqual({
      tipo: "tabela",
      linhas: [
        ["Item", "Secretaria", "Quantidade", "Unidade"],
        ["Papel A4", "Educação", "1.500,00", "RESMA"],
      ],
    })
    // O critério é de quem conduz o processo: fica marcado, e não inventado.
    expect(texto).toContain("[Descrever o critério")
  })

  it("sem item informado, aponta onde informá-lo em vez de mostrar tabela vazia", async () => {
    comConsolidacao([])
    renderizarPainel("quantidades")

    expect(await screen.findByText(/Nenhum item nos DFDs/)).toBeInTheDocument()
  })
})

describe("painel de valor", () => {
  const papel = {
    description: "Papel A4",
    unit: "RESMA",
    quantity: 100,
    specification: null,
    unitPrice: 25,
  }

  it("soma os itens precificados e compara com o valor declarado no processo", async () => {
    comDfds([dfd("DFD 003/2026", "Educação", [papel])])
    renderizarPainel("valor")

    // 100 × 25 = 2.500; o processo do fixture declarou 485.000.
    expect(await screen.findByText(/R\$ 2\.500,00/)).toBeInTheDocument()
    expect(screen.getByText(/R\$ 485\.000,00/)).toBeInTheDocument()
    // A diferença é dita: escondê-la deixaria a estimativa se contradizer.
    expect(screen.getByText(/Diferença de/)).toBeInTheDocument()
  })

  describe("as fontes que a Cotação usou (§199.4)", () => {
    const AS_DUAS =
      "Painel de Preços do Governo Federal (Compras.gov.br); "
      + "Contratações similares da Administração Pública, em execução ou concluídas no último ano"

    function comPrecosColetados(...tipos: { source: string; sourceKind: string }[]) {
      servidor.use(
        http.get(`${urlDaApi}/procurement-processes/:id/price-quotes`, () =>
          HttpResponse.json(tipos.map((tipo, i) => ({
            id: `c-${i}`, itemId: "i-1", item: "Papel A4", unit: "RESMA", unitPrice: 20, collectedAt: "2026-12-30",
            registeredAt: "2026-12-30T12:00:00Z", file: null, ...tipo,
          }))),
        ),
      )
    }
    const daPesquisa = [
      { source: "Contratações similares (PNCP) - compra 1/2026, item 7", sourceKind: "SIMILAR_CONTRACT" },
      { source: "Painel de Preços do Governo Federal (Compras.gov.br) - CATMAT 1", sourceKind: "OFFICIAL_SYSTEM" },
    ]

    it("concluída a Cotação, elas chegam sozinhas, com os dois incisos na memória", async () => {
      comDfds([dfd("DFD 003/2026", "Educação", [papel])])
      comPrecoDeReferencia(referenciaApi())
      comPrecosColetados(...daPesquisa)
      const gravadas = comEstimativaQueGrava()
      const { setRascunho } = renderizarPainel("valor")

      await userEvent.click(await screen.findByRole("button", { name: "Preencher com dados do processo" }))
      expect(gravadas).toEqual([expect.objectContaining({ source: AS_DUAS })])
      expect(setRascunho.mock.calls[0]?.[0]).toContain(
        `Fonte de pesquisa de preços: ${AS_DUAS} (Art. 23, § 1º, I e II, Lei 14.133/21).`,
      )
      // A escolha fica na lista, e não no campo de digitar.
      expect(screen.queryByRole("textbox", { name: /informe qual/ })).not.toBeInTheDocument()
    })

    it("com a Cotação por concluir, só oferece as duas na lista", async () => {
      comDfds([dfd("DFD 003/2026", "Educação", [papel])])
      comPrecoDeReferencia(referenciaApi({ preliminary: true }))
      comPrecosColetados(...daPesquisa)
      const gravadas = comEstimativaQueGrava()
      renderizarPainel("valor")

      await screen.findByText(/falta concluir a Cotação/)
      await userEvent.click(await screen.findByRole("button", { name: /Fonte de pesquisa de preços/ }))
      expect(gravadas).toEqual([])
      await userEvent.click(await screen.findByRole("option", { name: `${AS_DUAS} (Art. 23, § 1º, I e II, Lei 14.133/21)` }))
      await vi.waitFor(() => expect(gravadas).toEqual([expect.objectContaining({ source: AS_DUAS })]))
    })

    it("a fonte já declarada no processo não é trocada", async () => {
      comDfds([dfd("DFD 003/2026", "Educação", [papel])])
      comPrecoDeReferencia(referenciaApi())
      comPrecosColetados(...daPesquisa)
      const gravadas = comEstimativaQueGrava({ priceResearchSource: "Consórcio intermunicipal" })
      renderizarPainel("valor")

      const campo = await screen.findByRole("textbox", { name: /informe qual/ })
      await vi.waitFor(() => expect(campo).toHaveValue("Consórcio intermunicipal"))
      await new Promise((fim) => setTimeout(fim, 100))
      expect(gravadas).toEqual([])
    })
  })

  it("com o valor declarado igual ao total, não fala em diferença (§199.4)", async () => {
    comDfds([dfd("DFD 003/2026", "Educação", [{ ...papel, unitPrice: 4850 }])])
    renderizarPainel("valor")

    expect(await screen.findByText("Igual ao total dos itens")).toBeInTheDocument()
    expect(screen.queryByText(/Diferença de/)).not.toBeInTheDocument()
  })

  it("com a Cotação por concluir, o total apurado na pesquisa é preliminar; o dos DFDs, não (§199)", async () => {
    comDfds([dfd("DFD 003/2026", "Educação", [papel])])
    comPrecoDeReferencia(referenciaApi({ preliminary: true }))
    renderizarPainel("valor")
    expect(await screen.findByText("Valor preliminar: falta concluir a Cotação com estes preços.")).toBeInTheDocument()
    cleanup()

    comPrecoDeReferencia(referenciaApi({ preliminary: true, items: [], total: 0, complete: false }))
    renderizarPainel("valor")
    expect(await screen.findByText(/R\$ 2\.500,00/)).toBeInTheDocument()
    expect(screen.queryByText(/Valor preliminar/)).not.toBeInTheDocument()
  })

  it("item sem preço vira pendência, e não zero", async () => {
    comDfds([
      dfd("DFD 003/2026", "Educação", [
        papel,
        { description: "Caneta", unit: "UN", quantity: 50, specification: null, unitPrice: null },
      ]),
    ])
    renderizarPainel("valor")

    // Zero é um preço; "ninguém estimou" é outra coisa, e some do total.
    expect(await screen.findByText(/Sem preço unitário/)).toBeInTheDocument()
    expect(screen.getByText(/Caneta/)).toBeInTheDocument()
    expect(screen.getByText(/1 de 2 itens com preço informado/)).toBeInTheDocument()
  })

  it("a memória de cálculo sai dos itens, com a fonte escolhida e a diferença marcada", async () => {
    comDfds([dfd("DFD 003/2026", "Educação", [papel])])
    const gravadas = comEstimativaQueGrava()
    const { setRascunho } = renderizarPainel("valor")

    await screen.findByText(/R\$ 2\.500,00/)
    // Sem a fonte não há rascunho: o parágrafo afirma de onde saiu o preço.
    expect(screen.queryByRole("button", { name: "Preencher com dados do processo" })).not.toBeInTheDocument()
    expect(screen.getByText(/Escolha a fonte para escrever a memória/)).toBeInTheDocument()

    await userEvent.click(screen.getByRole("button", { name: /Fonte de pesquisa de preços/ }))
    await userEvent.click(await screen.findByRole("option", { name: /Painel de Preços/ }))
    // A escolha grava no processo na hora — antes ela só existia na aba.
    await userEvent.click(await screen.findByRole("button", { name: "Preencher com dados do processo" }))
    expect(gravadas).toEqual([
      { method: null, source: "Painel de Preços do Governo Federal (Compras.gov.br)" },
    ])

    const texto = setRascunho.mock.calls[0]?.[0] as string
    expect(texto).toContain("Papel A4")
    // O fundamento vai junto: é o que o controle procura.
    expect(texto).toContain("Painel de Preços")
    expect(texto).toContain("Art. 23, § 1º, I, Lei 14.133/21")
    expect(texto).toContain("[Justificar a diferença")
  })

  it("a fonte vem do processo, e não do texto da seção", async () => {
    comDfds([dfd("DFD 003/2026", "Secretaria de Educação", [papel])])
    comEstimativaQueGrava({
      priceEstimationMethod: "MEDIAN",
      priceResearchSource: "Base nacional de notas fiscais eletrônicas",
    })
    renderizarPainel("valor")

    // O defeito que isto corrige: a memória escrita à mão não tinha a linha da
    // fonte, e a escolha sumia ao salvar e recarregar.
    const campo = await screen.findByRole("button", { name: "Fonte de pesquisa de preços" })
    expect(campo).toHaveTextContent("Base nacional de notas fiscais eletrônicas")
    expect(campo).toHaveTextContent("Art. 23, § 1º, V, Lei 14.133/21")
    expect(screen.getByRole("button", { name: "Forma de Cálculo" })).toHaveTextContent(
      "Mediana dos preços obtidos",
    )
  })

  it("a escolha antiga, que vivia só no texto, vai para o processo", async () => {
    comDfds([dfd("DFD 003/2026", "Secretaria de Educação", [papel])])
    const gravadas = comEstimativaQueGrava()
    renderizar(
      <PainelDaSecao
        secao={secao(TITULOS.valor, "valor")}
        processoId={PROCESSO}
        rascunho={"Texto.\n\nFonte de pesquisa de preços: Cotação do consórcio intermunicipal."}
        setRascunho={vi.fn()}
        gerando={false}
        onGerarComIa={vi.fn()}
      />,
    )

    // Fonte fora da lista volta no campo livre: contratação municipal tem
    // exceção, e recusá-la seria transformar orientação em obstáculo.
    expect(await screen.findByDisplayValue("Cotação do consórcio intermunicipal")).toBeInTheDocument()
    expect(gravadas).toEqual([{ method: null, source: "Cotação do consórcio intermunicipal" }])
  })

  it("a memória que ficou para trás da estimativa é posta em dia sem perder o resto", async () => {
    comDfds([dfd("DFD 003/2026", "Secretaria de Educação", [papel])])
    comEstimativaQueGrava({ priceResearchSource: "Painel de Preços do Governo Federal (Compras.gov.br)" })
    const setRascunho = vi.fn()
    renderizar(
      <PainelDaSecao
        secao={secao(TITULOS.valor, "valor")}
        processoId={PROCESSO}
        rascunho="Memória escrita à mão."
        setRascunho={setRascunho}
        gerando={false}
        onGerarComIa={vi.fn()}
      />,
    )

    expect(await screen.findByText(/não cita a fonte/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Incluir na Memória" }))

    expect(setRascunho).toHaveBeenCalledWith(
      "Memória escrita à mão.\nFonte de pesquisa de preços: Painel de Preços do Governo Federal"
        + " (Compras.gov.br) (Art. 23, § 1º, I, Lei 14.133/21).",
    )
  })

  it("a fonte digitada à mão grava quando a pessoa para de digitar", async () => {
    comDfds([dfd("DFD 003/2026", "Secretaria de Educação", [papel])])
    const gravadas = comEstimativaQueGrava()
    renderizarPainel("valor")

    await userEvent.click(await screen.findByRole("button", { name: /Fonte de pesquisa de preços/ }))
    await userEvent.click(await screen.findByRole("option", { name: /Outra/ }))
    await userEvent.type(screen.getByRole("textbox", { name: /informe qual/ }), "Consórcio")

    await vi.waitFor(() => expect(gravadas).toEqual([{ method: null, source: "Consórcio" }]), {
      timeout: 2000,
    })
  })

  /** Escolhe "Outra (informar)" e devolve o campo da fonte digitada. */
  async function campoDaFonteLivre() {
    await userEvent.click(await screen.findByRole("button", { name: /Fonte de pesquisa de preços/ }))
    await userEvent.click(await screen.findByRole("option", { name: /Outra/ }))
    return screen.getByRole("textbox", { name: /informe qual/ })
  }

  it("a fonte digitada grava ao sair do campo, sem esperar, e uma vez só", async () => {
    comDfds([dfd("DFD 003/2026", "Secretaria de Educação", [papel])])
    const gravadas = comEstimativaQueGrava()
    renderizarPainel("valor")

    await userEvent.type(await campoDaFonteLivre(), "Consórcio")
    await userEvent.tab()

    // Antes dos 0,8 s da espera: quem grava é a saída do campo.
    await vi.waitFor(() => expect(gravadas).toEqual([{ method: null, source: "Consórcio" }]), {
      timeout: 600,
    })
    await new Promise((fim) => setTimeout(fim, 1000))
    expect(gravadas).toHaveLength(1)
  })

  it("sair da seção no meio da espera grava a fonte digitada", async () => {
    comDfds([dfd("DFD 003/2026", "Secretaria de Educação", [papel])])
    const gravadas = comEstimativaQueGrava()
    const { unmount } = renderizarPainel("valor")

    await userEvent.type(await campoDaFonteLivre(), "Consórcio")
    // O editor troca de seção pelo atalho: o campo some sem perder o foco antes.
    unmount()

    await vi.waitFor(() => expect(gravadas).toEqual([{ method: null, source: "Consórcio" }]), {
      timeout: 600,
    })
  })

  it("com a fonte digitada por gravar, fechar a aba pede confirmação", async () => {
    comDfds([dfd("DFD 003/2026", "Secretaria de Educação", [papel])])
    const gravadas = comEstimativaQueGrava()
    renderizarPainel("valor")
    expect(formulariosComTextoPorSalvar()).toBe(0)

    await userEvent.type(await campoDaFonteLivre(), "Consórcio")
    expect(formulariosComTextoPorSalvar()).toBe(1)

    await vi.waitFor(() => expect(gravadas).toHaveLength(1), { timeout: 2000 })
    await vi.waitFor(() => expect(formulariosComTextoPorSalvar()).toBe(0))
  })

  it("a resposta de uma gravação não apaga o que foi digitado depois", async () => {
    comDfds([dfd("DFD 003/2026", "Secretaria de Educação", [papel])])
    const gravadas: Array<Record<string, unknown>> = []
    let estimativa: Record<string, unknown> = {}
    let liberar: () => void = () => {}
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id`, () => HttpResponse.json({ ...processoApi, ...estimativa })),
      http.put(`${urlDaApi}/procurement-processes/:id/price-estimation`, async ({ request }) => {
        const corpo = (await request.json()) as { method: string | null; source: string | null }
        gravadas.push(corpo)
        // A primeira resposta demora: a pessoa continua digitando enquanto isso.
        if (gravadas.length === 1) await new Promise<void>((fim) => (liberar = fim))
        estimativa = { priceEstimationMethod: corpo.method, priceResearchSource: corpo.source }
        return HttpResponse.json({ ...processoApi, ...estimativa })
      }),
    )
    renderizarPainel("valor")

    const campo = await campoDaFonteLivre()
    await userEvent.type(campo, "Consórcio")
    await userEvent.tab()
    await vi.waitFor(() => expect(gravadas).toHaveLength(1))
    await userEvent.type(campo, " intermunicipal")
    liberar()

    await vi.waitFor(
      () =>
        expect(gravadas).toEqual([
          { method: null, source: "Consórcio" },
          { method: null, source: "Consórcio intermunicipal" },
        ]),
      { timeout: 2000 },
    )
    expect(campo).toHaveValue("Consórcio intermunicipal")
  })

  it("a resposta que chega logo depois de um espaço no fim não o apaga", async () => {
    comDfds([dfd("DFD 003/2026", "Secretaria de Educação", [papel])])
    const gravadas: Array<Record<string, unknown>> = []
    let estimativa: Record<string, unknown> = {}
    let liberar: () => void = () => {}
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id`, () => HttpResponse.json({ ...processoApi, ...estimativa })),
      http.put(`${urlDaApi}/procurement-processes/:id/price-estimation`, async ({ request }) => {
        const corpo = (await request.json()) as { method: string | null; source: string | null }
        gravadas.push(corpo)
        if (gravadas.length === 1) await new Promise<void>((fim) => (liberar = fim))
        estimativa = { priceEstimationMethod: corpo.method, priceResearchSource: corpo.source }
        return HttpResponse.json({ ...processoApi, ...estimativa })
      }),
    )
    renderizarPainel("valor")

    const campo = await campoDaFonteLivre()
    await userEvent.type(campo, "Consórcio F")
    await userEvent.tab()
    await vi.waitFor(() => expect(gravadas).toHaveLength(1))
    // Aparado, "Consórcio F " é igual ao gravado: a resposta chega bem aí.
    await userEvent.type(campo, " ")
    liberar()
    await vi.waitFor(() => expect(screen.queryByText(/Salvando/)).not.toBeInTheDocument())
    await new Promise((fim) => setTimeout(fim, 50))
    await userEvent.type(campo, "intermunicipal")

    expect(campo).toHaveValue("Consórcio F intermunicipal")
    await vi.waitFor(() => expect(gravadas.at(-1)).toEqual({ method: null, source: "Consórcio F intermunicipal" }), {
      timeout: 2000,
    })
  })

  it("apagar a fonte digitada e trocar a forma de cálculo mantém a fonte gravada e o campo vazio", async () => {
    comDfds([dfd("DFD 003/2026", "Secretaria de Educação", [papel])])
    const gravadas = comEstimativaQueGrava({ priceResearchSource: "Consórcio intermunicipal" })
    renderizarPainel("valor")

    const campo = await screen.findByRole("textbox", { name: /informe qual/ })
    await vi.waitFor(() => expect(campo).toHaveValue("Consórcio intermunicipal"))
    await userEvent.clear(campo)
    await userEvent.click(screen.getByRole("button", { name: "Forma de Cálculo" }))
    await userEvent.click(await screen.findByRole("option", { name: "Mediana dos preços obtidos" }))

    await vi.waitFor(() => expect(gravadas).toEqual([{ method: "MEDIAN", source: "Consórcio intermunicipal" }]))
    expect(screen.getByRole("textbox", { name: /informe qual/ })).toHaveValue("")
  })

  it("trocar a forma de cálculo logo depois de digitar a fonte não a desfaz", async () => {
    comDfds([dfd("DFD 003/2026", "Secretaria de Educação", [papel])])
    const gravadas = comEstimativaQueGrava()
    renderizarPainel("valor")

    await userEvent.type(await campoDaFonteLivre(), "Consórcio")
    await userEvent.click(screen.getByRole("button", { name: "Forma de Cálculo" }))
    await userEvent.click(await screen.findByRole("option", { name: "Mediana dos preços obtidos" }))

    // Uma de cada vez, e a segunda parte do que a primeira gravou.
    await vi.waitFor(() =>
      expect(gravadas).toEqual([
        { method: null, source: "Consórcio" },
        { method: "MEDIAN", source: "Consórcio" },
      ]),
    )
    expect(screen.getByRole("textbox", { name: /informe qual/ })).toHaveValue("Consórcio")
  })

  it("a fonte digitada gravada pode ser apagada e escrita de novo sem escolher Outra outra vez", async () => {
    comDfds([dfd("DFD 003/2026", "Secretaria de Educação", [papel])])
    const gravadas = comEstimativaQueGrava({ priceResearchSource: "Consórcio intermunicipal" })
    renderizarPainel("valor")

    const campo = await screen.findByRole("textbox", { name: /informe qual/ })
    await vi.waitFor(() => expect(campo).toHaveValue("Consórcio intermunicipal"))
    await userEvent.clear(campo)
    // Vazio não grava: a fonte anterior fica no processo até chegar a nova.
    expect(screen.getByRole("textbox", { name: /informe qual/ })).toBe(campo)
    await userEvent.type(campo, "Tabela estadual")
    await userEvent.tab()

    await vi.waitFor(() => expect(gravadas).toEqual([{ method: null, source: "Tabela estadual" }]))
  })

  /** As opções da lista aberta da forma de cálculo, na ordem em que aparecem. */
  const opcoesDaForma = async () =>
    (await screen.findAllByRole("option")).map((opcao) => opcao.textContent)

  it("declarada, a forma de cálculo só troca entre média, mediana e menor preço, e a fonte fica", async () => {
    comDfds([dfd("DFD 003/2026", "Secretaria de Educação", [papel])])
    const gravadas = comEstimativaQueGrava({
      priceEstimationMethod: "MEDIAN",
      priceResearchSource: "Base nacional de notas fiscais eletrônicas",
    })
    renderizarPainel("valor")

    const campo = await screen.findByRole("button", { name: "Forma de Cálculo" })
    expect(campo).toHaveTextContent("Mediana dos preços obtidos")
    await userEvent.click(campo)
    // Não há volta a "nenhuma": a opção "Média (padrão)" saiu, e a média não é assumida (§166).
    expect(await opcoesDaForma()).toEqual([
      "Média dos preços obtidos",
      "Mediana dos preços obtidos",
      "Menor dos preços obtidos",
    ])
    await userEvent.click(screen.getByRole("option", { name: "Menor dos preços obtidos" }))

    await vi.waitFor(() =>
      expect(gravadas).toEqual([{ method: "LOWEST", source: "Base nacional de notas fiscais eletrônicas" }]),
    )
    await vi.waitFor(() => expect(campo).toHaveTextContent("Menor dos preços obtidos"))
  })

  it("sem forma declarada, o campo pede a escolha e não oferece média padrão", async () => {
    comDfds([dfd("DFD 003/2026", "Secretaria de Educação", [papel])])
    const gravadas = comEstimativaQueGrava()
    renderizarPainel("valor")

    const campo = await screen.findByRole("button", { name: "Forma de Cálculo" })
    expect(campo).toHaveTextContent("Selecione a forma de cálculo...")
    await userEvent.click(campo)
    expect(await opcoesDaForma()).toEqual([
      "Selecione a forma de cálculo...",
      "Média dos preços obtidos",
      "Mediana dos preços obtidos",
      "Menor dos preços obtidos",
    ])

    // Escolher o convite não grava nada: não declarar não é uma forma de cálculo.
    await userEvent.click(screen.getByRole("option", { name: "Selecione a forma de cálculo..." }))
    await userEvent.click(campo)
    await userEvent.click(await screen.findByRole("option", { name: "Média dos preços obtidos" }))
    await vi.waitFor(() => expect(gravadas).toEqual([{ method: "MEAN", source: null }]))

    // Declarada, o convite sai da lista: a média só vale porque alguém a escolheu.
    await vi.waitFor(() => expect(campo).toHaveTextContent("Média dos preços obtidos"))
    await userEvent.click(campo)
    expect(await opcoesDaForma()).toEqual([
      "Média dos preços obtidos",
      "Mediana dos preços obtidos",
      "Menor dos preços obtidos",
    ])
  })

  it("recusada, a fonte digitada avisa e continua segurando a saída", async () => {
    comDfds([dfd("DFD 003/2026", "Secretaria de Educação", [papel])])
    comEstimativaQueGrava()
    servidor.use(
      http.put(`${urlDaApi}/procurement-processes/:id/price-estimation`, () =>
        HttpResponse.json({ title: "Inválida", status: 400, detail: "A fonte é longa demais." }, { status: 400 }),
      ),
    )
    renderizarPainel("valor")

    const campo = await campoDaFonteLivre()
    await userEvent.type(campo, "Consórcio")
    await userEvent.tab()

    await vi.waitFor(() => expect(toast).toHaveBeenCalledWith("A fonte é longa demais."))
    expect(campo).toHaveValue("Consórcio")
    expect(formulariosComTextoPorSalvar()).toBe(1)
  })

  it("o exemplo da memória de cálculo usa o vocabulário da Cotação: preço desconsiderado, com o motivo", async () => {
    comDfds([])
    renderizarPainel("valor")

    const memoria = await screen.findByRole("textbox", { name: /Memória de Cálculo/ })
    expect(memoria).toHaveAttribute(
      "placeholder",
      "Ex: Valor de referência apurado pela mediana de 5 preços coletados no PNCP entre 01/06 e 15/06, desconsiderado 1 preço, com o motivo...",
    )
    expect(memoria.getAttribute("placeholder")).not.toMatch(/descartado|excessivamente/)
  })

  it("sem item nenhum, não oferece uma estimativa que não existe", async () => {
    comDfds([])
    renderizarPainel("valor")

    expect(await screen.findByText(/Nenhum item nos DFDs/)).toBeInTheDocument()
  })
})

describe("painel da necessidade", () => {
  const papel = {
    description: "Papel A4",
    unit: "RESMA",
    quantity: 100,
    specification: null,
    unitPrice: null,
  }

  it("escreve o rascunho com o objeto, as secretarias e os itens", async () => {
    comDfds([dfd("DFD 003/2026", "Secretaria de Educação", [papel])])
    const { setRascunho } = renderizarPainel("necessidade")

    await userEvent.click(await screen.findByRole("button", { name: "Preencher com dados do processo" }))

    const texto = setRascunho.mock.calls[0]?.[0] as string
    expect(texto).toContain("Secretaria de Educação")
    expect(texto).toContain("Papel A4")
    // O problema é juízo de quem conduz o processo, e fica marcado como tal:
    // escrevê-lo por inferência seria a plataforma assinando no lugar dela.
    expect(texto).toContain("[Descrever o problema")
  })

  it("sem DFD registrado, não oferece um rascunho que não teria base", async () => {
    comDfds([])
    renderizarPainel("necessidade")

    await screen.findByLabelText(/Descrição da Necessidade/)
    expect(screen.queryByRole("button", { name: /rascunho/ })).not.toBeInTheDocument()
  })
})

describe("rascunho e IA convivem", () => {
  const papel = {
    description: "Papel A4",
    unit: "RESMA",
    quantity: 100,
    specification: null,
    unitPrice: 25,
  }

  it("os dois botões ficam lado a lado, e o da IA não some depois do rascunho", async () => {
    comDfds([dfd("DFD 003/2026", "Secretaria de Educação", [papel])])
    renderizarPainel("necessidade")

    // Um rascunho não substitui a IA: um serve a quem não usa o modelo, o
    // outro a quem usa — e o modelo parte do que já está escrito.
    await screen.findByRole("button", { name: "Preencher com dados do processo" })
    expect(screen.getByRole("button", { name: /Gerar com IA/ })).toBeInTheDocument()

    await userEvent.click(screen.getByRole("button", { name: "Preencher com dados do processo" }))
    expect(screen.getByRole("button", { name: /Gerar com IA/ })).toBeInTheDocument()
  })

  it("o painel de valor também oferece os dois", async () => {
    comDfds([dfd("DFD 003/2026", "Secretaria de Educação", [papel])])
    renderizarPainel("valor")

    comEstimativaQueGrava()
    await userEvent.click(await screen.findByRole("button", { name: /Fonte de pesquisa de preços/ }))
    await userEvent.click(await screen.findByRole("option", { name: /Painel de Preços/ }))

    expect(await screen.findByRole("button", { name: "Preencher com dados do processo" })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: /Gerar com IA/ })).toBeInTheDocument()
  })
})

/**
 * O painel acompanha a matéria da seção, e não o documento.
 *
 * <p>O TR estima o valor pelos mesmos preços unitários do inciso VI do ETP, e a
 * Cotação apura o preço de referência com a mesma memória de cálculo. Enquanto
 * o painel existia só no ETP, essas seções obrigavam a redigitar à mão número
 * que a plataforma já tinha — e número digitado duas vezes diverge.
 */
describe("o mesmo painel em outros documentos", () => {
  const papel = {
    description: "Papel A4",
    unit: "RESMA",
    quantity: 100,
    specification: null,
    unitPrice: 25,
  }

  const secaoDe = (tipo: "TR", titulo: string) => {
    const encontrada = secoesPorTipoBase[tipo].find((s) => s.titulo === titulo)
    if (!encontrada) throw new Error(`${tipo} não tem a seção ${titulo}`)
    return encontrada
  }

  it.each([
    ["TR" as const, "Estimativa do Valor da Contratação", "Art. 6º, XXIII, 'i', Lei 14.133/21"],
  ])("%s: o valor sai dos itens do processo, com a fonte da lei", async (tipo, titulo, fundamento) => {
    comDfds([dfd("DFD 003/2026", "Secretaria de Educação", [papel])])
    const alvo = secaoDe(tipo, titulo)
    expect(alvo.painel).toBe("valor")
    expect(alvo.fundamentoLegal).toBe(fundamento)

    renderizar(
      <PainelDaSecao
        secao={alvo}
        processoId={PROCESSO}
        rascunho=""
        setRascunho={vi.fn()}
        gerando={false}
        onGerarComIa={vi.fn()}
      />,
    )

    // Quem dá o título é o cabeçalho do editor: no TR e na Cotação o painel não
    // pode anunciar o do ETP.
    expect(screen.queryByText(TITULOS.valor)).not.toBeInTheDocument()
    expect(
      await screen.findByRole("button", { name: "Fonte de pesquisa de preços" }),
    ).toBeInTheDocument()
  })

  it("o TR define o objeto com as quantidades consolidadas dos DFDs", async () => {
    comDfds([dfd("DFD 003/2026", "Secretaria de Educação", [papel])])
    const alvo = secaoDe("TR", "Definição do Objeto")
    expect(alvo.painel).toBe("quantidades")

    renderizar(
      <PainelDaSecao
        secao={alvo}
        processoId={PROCESSO}
        rascunho=""
        setRascunho={vi.fn()}
        gerando={false}
        onGerarComIa={vi.fn()}
      />,
    )

    // O título é do cabeçalho do editor (decisão 212); o painel não anuncia o do ETP.
    expect(await screen.findByRole("textbox", { name: /Memória de Cálculo/ })).toBeInTheDocument()
    expect(screen.queryByText(TITULOS.quantidades)).not.toBeInTheDocument()
  })
})

/**
 * A estimativa de valor passa a sair da pesquisa de preços.
 *
 * <p>Antes somava sempre o `unitPrice` do DFD — que o Decreto 10.947/2022,
 * Art. 8º, IV chama de preliminar e obtido por procedimento simplificado, e que
 * serve ao PCA. O valor da contratação é o do Art. 23 e vem da pesquisa (§74).
 */
describe("o valor apurado na pesquisa", () => {
  const papelPesquisado = {
    description: "Papel A4",
    unit: "RESMA",
    quantity: 100,
    specification: null,
    unitPrice: 25,
  }

  const caneta = {
    description: "Caneta esferográfica azul",
    unit: "UN",
    quantity: 50,
    specification: null,
    unitPrice: 2.4,
  }

  const FONTE = "Painel de Preços do Governo Federal (Compras.gov.br)"

  /** O segundo DFD do processo: o auxiliar `dfd` devolve sempre o mesmo identificador. */
  const outroDfd = (fileName: string, departmentName: string, items: unknown[]) => ({
    ...dfd(fileName, departmentName, items),
    id: "d-2",
  })

  /** A caneta como o servidor a devolve enquanto ninguém coletou preço para ela. */
  const canetaSemPreco = () =>
    itemDaReferenciaApi({
      itemId: "item-caneta",
      description: "Caneta esferográfica azul",
      unit: "UN",
      quantity: 50,
      quotes: 0,
      considered: 0,
      series: null,
      unitPrice: null,
      subtotal: null,
      pending: "NO_PRICES",
    })

  /**
   * O cabo como o servidor o apura: 1.250,50 m a R$ 4,85 são R$ 6.064,925, arredondados
   * para R$ 6.064,93. É o caso em que a conta refeita na tela erra por um centavo.
   */
  const caboApurado = () =>
    itemDaReferenciaApi({
      itemId: "item-cabo",
      description: "Cabo flexível 2,5 mm²",
      unit: "M",
      quantity: 1250.5,
      series: {
        count: 3,
        lowest: 4.6,
        highest: 5.1,
        mean: 4.85,
        median: 4.85,
        variationPercent: 10.9,
        shortSeries: false,
        deviatingQuoteIds: [],
      },
      unitPrice: 4.85,
      subtotal: 6064.93,
    })

  /** As linhas da tabela que a memória escreveu. */
  function linhasDaTabela(texto: string) {
    const tabela = partesDoTexto(texto).find((parte) => parte.tipo === "tabela")
    return tabela?.tipo === "tabela" ? tabela.linhas : []
  }

  /** Escreve a memória pelo botão do painel e devolve o texto que foi para a seção. */
  async function memoriaEscrita(setRascunho: ReturnType<typeof vi.fn>) {
    await userEvent.click(await screen.findByRole("button", { name: "Preencher com dados do processo" }))
    return setRascunho.mock.calls[0]?.[0] as string
  }

  it("prefere o preço da pesquisa ao preliminar do DFD", async () => {
    comDfds([dfd("DFD 003/2026", "Secretaria de Educação", [papelPesquisado])])
    comEstimativaQueGrava({ priceEstimationMethod: "MEAN" })
    comPrecoDeReferencia(referenciaApi())
    renderizarPainel("valor")

    // O servidor apurou R$ 30,00 por resma, na média de três preços: R$ 3.000,00,
    // e não os R$ 2.500,00 do preço preliminar.
    expect(await screen.findByText("R$ 3.000,00")).toBeInTheDocument()
    expect(
      screen.getByText("1 de 1 item com preço apurado na pesquisa (média dos preços obtidos)"),
    ).toBeInTheDocument()
    expect(screen.queryByText(/preço preliminar/)).not.toBeInTheDocument()
    expect(screen.queryByText(/Declare abaixo a forma de cálculo\./)).not.toBeInTheDocument()
  })

  it("o total é o que o servidor calculou, e não uma conta refeita na tela", async () => {
    comDfds([
      dfd("DFD 011/2026", "Secretaria de Obras", [
        { description: "Cabo flexível 2,5 mm²", unit: "M", quantity: 1250.5, specification: null, unitPrice: 4.5 },
      ]),
    ])
    comEstimativaQueGrava({ priceEstimationMethod: "MEAN" })
    comPrecoDeReferencia(referenciaApi({ items: [caboApurado()], total: 6064.93 }))
    renderizarPainel("valor")

    // 1.250,50 m a R$ 4,85 são R$ 6.064,925, que o servidor arredonda para
    // R$ 6.064,93. Multiplicando aqui, em ponto flutuante, a tela mostraria R$ 6.064,92.
    expect(await screen.findByText("R$ 6.064,93")).toBeInTheDocument()
    expect(screen.queryByText("R$ 6.064,92")).not.toBeInTheDocument()
  })

  it("item apurado e item só com preço preliminar: soma o total do servidor com a preliminar do outro", async () => {
    comDfds([dfd("DFD 003/2026", "Secretaria de Educação", [papelPesquisado, caneta])])
    comEstimativaQueGrava({ priceEstimationMethod: "MEAN" })
    comPrecoDeReferencia(
      referenciaApi({ items: [itemDaReferenciaApi(), canetaSemPreco()], total: 3000, complete: false }),
    )
    renderizarPainel("valor")

    // R$ 3.000,00 do papel, do servidor, mais 50 canetas a R$ 2,40 da preliminar.
    expect(await screen.findByText("R$ 3.120,00")).toBeInTheDocument()
    expect(
      screen.getByText("1 de 2 itens com preço apurado na pesquisa (média dos preços obtidos)"),
    ).toBeInTheDocument()
    expect(
      screen.getByText("1 item(ns) com o preço preliminar do DFD, sem preço apurado na Cotação."),
    ).toBeInTheDocument()
    // A caneta não tem preço coletado: é contada, e não entra em lista nenhuma.
    expect(screen.queryByText(/Com preço coletado na Cotação/)).not.toBeInTheDocument()
    expect(screen.queryByText(/^Caneta esferográfica azul:/)).not.toBeInTheDocument()
  })

  it("com preços coletados e sem forma de cálculo, fica na preliminar e pede a declaração", async () => {
    comDfds([dfd("DFD 003/2026", "Secretaria de Educação", [papelPesquisado])])
    comPrecoDeReferencia(referenciaSemMetodoApi())
    renderizarPainel("valor")

    // Nenhuma média é assumida: os três preços coletados ainda não viram preço apurado.
    expect(await screen.findByText("R$ 2.500,00")).toBeInTheDocument()
    expect(
      screen.getByText(
        "Há preços coletados na Cotação. Declare a forma de cálculo abaixo para usá-los na estimativa.",
      ),
    ).toBeInTheDocument()
    expect(screen.getByText("1 de 1 item com preço informado")).toBeInTheDocument()
    expect(screen.queryByText(/com preço apurado na pesquisa/)).not.toBeInTheDocument()
    // E a tela não diz que não houve pesquisa: houve, falta declarar a forma.
    expect(screen.queryByText(/sem pesquisa na Cotação/)).not.toBeInTheDocument()
  })

  it("preço de item que saiu da demanda não entra no total nem cobra a forma de cálculo", async () => {
    comDfds([dfd("DFD 003/2026", "Secretaria de Educação", [papelPesquisado])])
    comPrecoDeReferencia(
      referenciaSemMetodoApi({
        items: [
          itemDaReferenciaApi({
            quotes: 0,
            considered: 0,
            series: null,
            unitPrice: null,
            subtotal: null,
            pending: "NO_PRICES",
          }),
          // O grampeador tem três preços coletados e não está mais em DFD nenhum.
          itemDaReferenciaApi({
            itemId: "item-grampeador",
            description: "Grampeador de mesa",
            unit: "UN",
            quantity: null,
            unitPrice: null,
            subtotal: null,
            pending: "NOT_IN_DEMAND",
          }),
        ],
      }),
    )
    renderizarPainel("valor")

    expect(await screen.findByText("R$ 2.500,00")).toBeInTheDocument()
    expect(screen.getByText("1 de 1 item com preço informado")).toBeInTheDocument()
    // Declarar a forma não traria esses preços para a estimativa: a tela não pede.
    expect(screen.queryByText(/Declare abaixo a forma de cálculo\./)).not.toBeInTheDocument()
    expect(
      screen.getByText("Total com o preço preliminar dos DFDs, sem preço apurado na Cotação."),
    ).toBeInTheDocument()
    // O grampeador saiu da demanda: os preços dele não viram pendência da estimativa.
    expect(screen.queryByText(/Grampeador de mesa/)).not.toBeInTheDocument()
  })

  it("sem pesquisa, usa a preliminar e diz que ela é preliminar", async () => {
    comDfds([dfd("DFD 003/2026", "Secretaria de Educação", [papelPesquisado])])
    comEstimativaQueGrava({ priceEstimationMethod: "MEAN" })
    comPrecoDeReferencia(
      referenciaApi({
        items: [
          itemDaReferenciaApi({
            quotes: 0,
            considered: 0,
            series: null,
            unitPrice: null,
            subtotal: null,
            pending: "NO_PRICES",
          }),
        ],
        total: 0,
        complete: false,
      }),
    )
    renderizarPainel("valor")

    expect(await screen.findByText("R$ 2.500,00")).toBeInTheDocument()
    expect(
      screen.getByText("Total com o preço preliminar dos DFDs, sem preço apurado na Cotação."),
    ).toBeInTheDocument()
    expect(screen.getByText("1 de 1 item com preço informado")).toBeInTheDocument()
    expect(screen.queryByText(/Declare abaixo a forma de cálculo\./)).not.toBeInTheDocument()
    // Sem preço coletado, o item é só contado.
    expect(screen.queryByText(/Com preço coletado na Cotação/)).not.toBeInTheDocument()
  })

  it("o mesmo item em dois DFDs, com caixa e espaços diferentes, entra uma vez só", async () => {
    comDfds([
      dfd("DFD 003/2026", "Secretaria de Educação", [papelPesquisado]),
      outroDfd("DFD 004/2026", "Secretaria de Saúde", [
        { description: "papel  a4", unit: "RESMA", quantity: 50, specification: null, unitPrice: 26 },
      ]),
    ])
    comEstimativaQueGrava({ priceEstimationMethod: "MEAN" })
    comPrecoDeReferencia(
      referenciaApi({ items: [itemDaReferenciaApi({ quantity: 150, subtotal: 4500 })], total: 4500 }),
    )
    renderizarPainel("valor")

    // O servidor consolidou as 150 resmas num item só. A linha da Saúde não entra
    // de novo, nem pelo total do servidor nem pela preliminar dela (R$ 1.300,00).
    expect(await screen.findByText("R$ 4.500,00")).toBeInTheDocument()
    // A contagem é a da capa do processo: duas secretarias pedindo o mesmo item são um item.
    expect(
      screen.getByText("1 de 1 item com preço apurado na pesquisa (média dos preços obtidos)"),
    ).toBeInTheDocument()
    expect(screen.queryByText(/preço preliminar/)).not.toBeInTheDocument()
  })

  it("sem preço apurado, o mesmo item em dois DFDs é um item, e a soma segue a preliminar de cada DFD", async () => {
    comDfds([
      dfd("DFD 003/2026", "Secretaria de Educação", [papelPesquisado, caneta]),
      outroDfd("DFD 004/2026", "Secretaria de Saúde", [
        { description: "papel  a4", unit: "RESMA", quantity: 50, specification: null, unitPrice: 26 },
      ]),
    ])
    renderizarPainel("valor")

    // 100 resmas a R$ 25,00, 50 a R$ 26,00 e 50 canetas a R$ 2,40: a soma não muda.
    expect(await screen.findByText("R$ 3.920,00")).toBeInTheDocument()
    expect(screen.getByText("2 de 2 itens com preço informado")).toBeInTheDocument()
  })

  it("item com preço em um DFD e sem preço em outro conta uma vez, e a tela diz de qual secretaria falta", async () => {
    comDfds([
      dfd("DFD 003/2026", "Secretaria de Educação", [papelPesquisado]),
      outroDfd("DFD 004/2026", "Secretaria de Saúde", [
        { description: "Papel A4", unit: "RESMA", quantity: 50, specification: null, unitPrice: null },
        { description: "Caneta esferográfica azul", unit: "UN", quantity: 20, specification: null, unitPrice: null },
      ]),
    ])
    renderizarPainel("valor")

    // O papel entra no total pelo preço que a Educação estimou; a caneta não tem preço em DFD nenhum.
    expect(await screen.findByText("R$ 2.500,00")).toBeInTheDocument()
    expect(screen.getByText("1 de 2 itens com preço informado")).toBeInTheDocument()
    expect(
      screen.getByText("Sem preço unitário: Papel A4 (Secretaria de Saúde), Caneta esferográfica azul."),
    ).toBeInTheDocument()
  })

  it("item que as secretarias pediram em unidades diferentes entra pela preliminar de cada DFD", async () => {
    comDfds([
      dfd("DFD 003/2026", "Secretaria de Educação", [papelPesquisado, caneta]),
      outroDfd("DFD 004/2026", "Secretaria de Saúde", [
        { description: "Papel A4", unit: "CX", quantity: 30, specification: null, unitPrice: 250 },
      ]),
    ])
    comEstimativaQueGrava({ priceEstimationMethod: "MEAN" })
    comPrecoDeReferencia(
      referenciaApi({
        items: [
          // Resma e caixa não somam: o servidor não apura preço para o papel.
          itemDaReferenciaApi({ quantity: 130, unitPrice: null, subtotal: null, pending: "NOT_SUMMABLE" }),
          itemDaReferenciaApi({
            itemId: "item-caneta",
            description: "Caneta esferográfica azul",
            unit: "UN",
            quantity: 50,
            series: {
              count: 3,
              lowest: 2.2,
              highest: 3,
              mean: 2.6,
              median: 2.6,
              variationPercent: 36.4,
              shortSeries: false,
              deviatingQuoteIds: [],
            },
            unitPrice: 2.6,
            subtotal: 130,
          }),
        ],
        total: 130,
        complete: false,
      }),
    )
    renderizarPainel("valor")

    // R$ 130,00 das canetas, do servidor, mais o papel pela preliminar de cada
    // secretaria: 100 resmas a R$ 25,00 e 30 caixas a R$ 250,00.
    expect(await screen.findByText("R$ 10.130,00")).toBeInTheDocument()
    // Papel e caneta: dois itens consolidados, e não três linhas de DFD.
    expect(
      screen.getByText("1 de 2 itens com preço apurado na pesquisa (média dos preços obtidos)"),
    ).toBeInTheDocument()
    expect(
      screen.getByText("1 item(ns) com o preço preliminar do DFD, sem preço apurado na Cotação."),
    ).toBeInTheDocument()
    // O papel tem três preços coletados: a tela diz o que falta nele, e não que faltou pesquisa.
    expect(screen.getByText("Com preço coletado na Cotação e sem preço apurado:")).toBeInTheDocument()
    expect(screen.getByText(`Papel A4: ${PENDENCIA_DO_ITEM["nao-somavel"]}`)).toBeInTheDocument()
    expect(screen.queryByText(/sem pesquisa/i)).not.toBeInTheDocument()
  })

  it("item com preço coletado e sem preço apurado aparece com o motivo, e o item sem coleta só é contado", async () => {
    const pasta = { description: "Pasta suspensa", unit: "UN", quantity: 200, specification: null, unitPrice: 3.1 }
    comDfds([dfd("DFD 003/2026", "Secretaria de Educação", [papelPesquisado, caneta, pasta])])
    comEstimativaQueGrava({ priceEstimationMethod: "MEAN" })
    comPrecoDeReferencia(
      referenciaApi({
        items: [
          // Os três preços do papel vieram por caixa, e o item é pedido em resma.
          itemDaReferenciaApi({ unitPrice: null, subtotal: null, pending: "UNIT_MISMATCH" }),
          canetaSemPreco(),
          // Os dois preços da pasta foram desconsiderados: nenhum entra no cálculo.
          itemDaReferenciaApi({
            itemId: "item-pasta",
            description: "Pasta suspensa",
            unit: "UN",
            quantity: 200,
            quotes: 2,
            considered: 0,
            series: null,
            unitPrice: null,
            subtotal: null,
            pending: "NO_PRICES",
          }),
        ],
        total: 0,
        complete: false,
      }),
    )
    renderizarPainel("valor")

    // 100 × R$ 25,00 + 50 × R$ 2,40 + 200 × R$ 3,10, tudo pela preliminar.
    expect(await screen.findByText("R$ 3.240,00")).toBeInTheDocument()
    expect(screen.getByText("3 de 3 itens com preço informado")).toBeInTheDocument()
    expect(
      screen.getByText("Total com o preço preliminar dos DFDs, sem preço apurado na Cotação."),
    ).toBeInTheDocument()
    expect(screen.getByText(`Papel A4: ${PENDENCIA_DO_ITEM["unidade-diferente"]}`)).toBeInTheDocument()
    expect(screen.getByText(`Pasta suspensa: ${PENDENCIA_DO_ITEM["sem-precos"]}`)).toBeInTheDocument()
    // Ninguém coletou preço para a caneta: ela não entra na lista.
    expect(screen.queryByText(/^Caneta esferográfica azul:/)).not.toBeInTheDocument()
    // Houve pesquisa do papel e da pasta: nenhum texto diz o contrário.
    expect(screen.queryByText(/sem pesquisa/i)).not.toBeInTheDocument()
  })

  it("sem forma de cálculo, a lista traz só o que declarar a forma não resolve", async () => {
    comDfds([
      dfd("DFD 003/2026", "Secretaria de Educação", [papelPesquisado, caneta]),
      outroDfd("DFD 004/2026", "Secretaria de Saúde", [
        { ...caneta, unit: "CX", quantity: 4, unitPrice: 110 },
      ]),
    ])
    comPrecoDeReferencia(
      referenciaSemMetodoApi({
        items: [
          itemDaReferenciaApi({ unitPrice: null, subtotal: null, pending: "NO_METHOD" }),
          // Unidade e caixa não somam: declarar a forma não dá preço apurado à caneta.
          itemDaReferenciaApi({
            itemId: "item-caneta",
            description: "Caneta esferográfica azul",
            unit: "UN",
            quantity: 54,
            unitPrice: null,
            subtotal: null,
            pending: "NOT_SUMMABLE",
          }),
        ],
      }),
    )
    renderizarPainel("valor")

    expect(
      await screen.findByText(
        "Há preços coletados na Cotação. Declare a forma de cálculo abaixo para usá-los na estimativa.",
      ),
    ).toBeInTheDocument()
    expect(
      screen.getByText(`Caneta esferográfica azul: ${PENDENCIA_DO_ITEM["nao-somavel"]}`),
    ).toBeInTheDocument()
    // O aviso acima já pede a forma de cálculo: a lista não a repete para o papel.
    expect(screen.queryByText(/^Papel A4:/)).not.toBeInTheDocument()
    expect(screen.queryByText(/sem pesquisa/i)).not.toBeInTheDocument()
  })

  /** A consulta responde com erro, com o detalhe que o servidor da API mandou. */
  function comErroEm(rota: "price-reference" | "dfds", detalhe: string) {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/${rota}`, () =>
        HttpResponse.json({ title: "Erro interno", status: 500, detail: detalhe }, { status: 500 }),
      ),
    )
  }

  it("com a consulta do preço de referência em erro, mostra o erro e a preliminar, sem afirmar nada da pesquisa", async () => {
    comDfds([dfd("DFD 003/2026", "Secretaria de Educação", [papelPesquisado])])
    comEstimativaQueGrava({ priceEstimationMethod: "MEAN", priceResearchSource: FONTE })
    comErroEm("price-reference", "O cálculo do preço de referência falhou.")
    renderizarPainel("valor")

    // A frase é a do painel da Cotação, com o que o servidor disse.
    expect(
      await screen.findByText(
        "Não foi possível calcular o preço de referência. O cálculo do preço de referência falhou.",
      ),
    ).toBeInTheDocument()
    expect(screen.getByText("R$ 2.500,00")).toBeInTheDocument()
    expect(screen.getByText("1 de 1 item com preço informado")).toBeInTheDocument()
    expect(screen.getByText("Total com o preço preliminar dos DFDs.")).toBeInTheDocument()
    // A tela não sabe se há pesquisa: não diz que não há, nem que falta preço apurado.
    expect(screen.queryByText(/sem pesquisa/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/sem preço apurado/)).not.toBeInTheDocument()
    expect(screen.queryByText(/com preço apurado na pesquisa/)).not.toBeInTheDocument()
    // A memória escreveria "estimativa preliminar do DFD" de um preço que a pesquisa pode ter apurado.
    expect(screen.queryByRole("button", { name: "Preencher com dados do processo" })).not.toBeInTheDocument()
    expect(
      screen.getByText("A memória a partir dos itens depende do preço de referência. Recarregue a página."),
    ).toBeInTheDocument()
  })

  it("o erro do preço de referência sem mensagem fica só na frase", async () => {
    comDfds([dfd("DFD 003/2026", "Secretaria de Educação", [papelPesquisado])])
    comErroEm("price-reference", "")
    renderizarPainel("valor")

    expect(await screen.findByText("Não foi possível calcular o preço de referência.")).toBeInTheDocument()
  })

  it("com a consulta dos DFDs em erro, mostra o erro, e não que o processo não tem itens", async () => {
    comErroEm("dfds", "Os DFDs do processo não puderam ser lidos.")
    comPrecoDeReferencia(referenciaApi())
    renderizarPainel("valor")

    expect(
      await screen.findByText(
        "Não foi possível carregar os itens dos DFDs. Os DFDs do processo não puderam ser lidos.",
      ),
    ).toBeInTheDocument()
    expect(screen.queryByText(/Nenhum item nos DFDs/)).not.toBeInTheDocument()
    expect(screen.queryByText("Total dos itens precificados")).not.toBeInTheDocument()
  })

  it("enquanto o preço de referência carrega, não mostra total nem oferece escrever a memória", async () => {
    comDfds([dfd("DFD 003/2026", "Secretaria de Educação", [papelPesquisado])])
    comEstimativaQueGrava({ priceEstimationMethod: "MEAN", priceResearchSource: FONTE })
    let liberar: () => void = () => {}
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/price-reference`, async () => {
        await new Promise<void>((fim) => (liberar = fim))
        return HttpResponse.json(referenciaApi())
      }),
    )
    renderizarPainel("valor")

    // O processo e os DFDs já chegaram: só o preço de referência ainda não.
    expect(await screen.findByRole("button", { name: "Fonte de pesquisa de preços" })).toHaveTextContent(
      "Painel de Preços",
    )
    await new Promise((fim) => setTimeout(fim, 50))
    expect(screen.getByText("Somando os itens precificados...")).toBeInTheDocument()
    // Os R$ 2.500,00 da preliminar seriam um número provisório, e a memória o gravaria no documento.
    expect(screen.queryByText("R$ 2.500,00")).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Preencher com dados do processo" })).not.toBeInTheDocument()

    liberar()
    expect(await screen.findByText("R$ 3.000,00")).toBeInTheDocument()
    expect(await screen.findByRole("button", { name: "Preencher com dados do processo" })).toBeInTheDocument()
  })

  it("com o preço de referência em cache e a releitura em voo, não oferece escrever a memória com o número antigo", async () => {
    comDfds([dfd("DFD 003/2026", "Secretaria de Educação", [papelPesquisado])])
    comEstimativaQueGrava({ priceEstimationMethod: "MEAN", priceResearchSource: FONTE })
    // O que ficou da visita anterior a esta seção: três preços, média de R$ 30,00, R$ 3.000,00.
    comPrecoDeReferencia(referenciaApi())
    const queryClient = clienteDeConsultas()
    queryClient.setQueryData(chaves.precoDeReferencia(PROCESSO), await consultarPrecoDeReferencia(PROCESSO))
    // Depois disso um preço foi desconsiderado na Cotação: o servidor passa a devolver R$ 2.800,00.
    let liberar: () => void = () => {}
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/price-reference`, async () => {
        await new Promise<void>((fim) => (liberar = fim))
        return HttpResponse.json(
          referenciaApi({
            items: [itemDaReferenciaApi({ considered: 2, unitPrice: 28, subtotal: 2800 })],
            total: 2800,
          }),
        )
      }),
    )
    const { setRascunho } = renderizarPainel("valor", queryClient)

    // O total em cache aparece na hora, com o processo e os DFDs já lidos.
    expect(await screen.findByText("R$ 3.000,00")).toBeInTheDocument()
    expect(await screen.findByRole("button", { name: "Fonte de pesquisa de preços" })).toHaveTextContent(
      "Painel de Preços",
    )
    await new Promise((fim) => setTimeout(fim, 50))
    // A memória gravaria os R$ 3.000,00 no documento, e o total passaria a R$ 2.800,00 sem aviso.
    expect(screen.getByText("R$ 3.000,00")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Preencher com dados do processo" })).not.toBeInTheDocument()

    liberar()
    expect(await screen.findByText("R$ 2.800,00")).toBeInTheDocument()
    await userEvent.click(await screen.findByRole("button", { name: "Preencher com dados do processo" }))
    const memoria = setRascunho.mock.calls[0]?.[0] as string
    expect(memoria).toContain("2.800,00")
    expect(memoria).not.toContain("3.000,00")
  })

  it("enquanto o processo carrega, não mostra R$ 0,00 como o valor declarado no processo", async () => {
    comDfds([dfd("DFD 003/2026", "Secretaria de Educação", [papelPesquisado])])
    comPrecoDeReferencia(referenciaApi())
    let liberar: () => void = () => {}
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id`, async () => {
        await new Promise<void>((fim) => (liberar = fim))
        return HttpResponse.json(processoApi)
      }),
    )
    renderizarPainel("valor")

    // Os DFDs e o preço de referência já chegaram: só o processo ainda não.
    await new Promise((fim) => setTimeout(fim, 50))
    expect(screen.getByText("Somando os itens precificados...")).toBeInTheDocument()
    expect(screen.queryByText("Valor declarado no processo")).not.toBeInTheDocument()
    expect(screen.queryByText("R$ 0,00")).not.toBeInTheDocument()

    liberar()
    expect(await screen.findByText("R$ 485.000,00")).toBeInTheDocument()
    expect(screen.getByText("R$ 3.000,00")).toBeInTheDocument()
  })

  it("item apurado sem preço preliminar no DFD entra pelo servidor, e não vira pendência", async () => {
    comDfds([dfd("DFD 003/2026", "Secretaria de Educação", [{ ...papelPesquisado, unitPrice: null }])])
    comEstimativaQueGrava({ priceEstimationMethod: "MEAN" })
    comPrecoDeReferencia(referenciaApi())
    renderizarPainel("valor")

    expect(await screen.findByText("R$ 3.000,00")).toBeInTheDocument()
    expect(
      screen.getByText("1 de 1 item com preço apurado na pesquisa (média dos preços obtidos)"),
    ).toBeInTheDocument()
    expect(screen.queryByText(/Sem preço unitário/)).not.toBeInTheDocument()
  })

  it("o rótulo da forma de cálculo é o do cálculo que o servidor devolveu", async () => {
    comDfds([dfd("DFD 003/2026", "Secretaria de Educação", [papelPesquisado])])
    // O processo em tela ainda não sabe da forma declarada em outra sessão; o preço já veio pela mediana.
    comEstimativaQueGrava({ priceResearchSource: FONTE })
    comPrecoDeReferencia(
      referenciaApi({
        method: "MEDIAN",
        items: [itemDaReferenciaApi({ unitPrice: 31.5, subtotal: 3150 })],
        total: 3150,
      }),
    )
    const { setRascunho } = renderizarPainel("valor")

    expect(await screen.findByText("R$ 3.150,00")).toBeInTheDocument()
    expect(
      screen.getByText("1 de 1 item com preço apurado na pesquisa (mediana dos preços obtidos)"),
    ).toBeInTheDocument()
    expect(screen.queryByText(/Declare abaixo a forma de cálculo\./)).not.toBeInTheDocument()

    // A memória não chama de preliminar um preço que a pesquisa apurou.
    const texto = await memoriaEscrita(setRascunho)
    expect(linhasDaTabela(texto)[1]).toEqual([
      "Papel A4",
      "100,00",
      "RESMA",
      "R$ 31,50",
      "mediana dos preços obtidos de 3 preço(s) considerado(s)",
      "R$ 3.150,00",
    ])
    expect(texto).not.toContain("estimativa preliminar do DFD")
    expect(texto).not.toContain("[Declarar a forma de cálculo")
  })

  it("com a forma de cálculo que esta versão da tela não conhece, usa os números do servidor, sem rótulo e sem pedir a declaração", async () => {
    // Servidor da API mais novo: a forma está declarada no processo, e a tela não sabe o nome dela.
    comDfds([dfd("DFD 003/2026", "Secretaria de Educação", [papelPesquisado])])
    comEstimativaQueGrava({ priceEstimationMethod: "TRIMMED_MEAN", priceResearchSource: FONTE })
    comPrecoDeReferencia(referenciaApi({ method: "TRIMMED_MEAN" }))
    const { setRascunho } = renderizarPainel("valor")

    // O total é o apurado, R$ 3.000,00, e não os R$ 2.500,00 da preliminar.
    expect(await screen.findByText("R$ 3.000,00")).toBeInTheDocument()
    expect(screen.getByText("1 de 1 item com preço apurado na pesquisa")).toBeInTheDocument()
    expect(screen.queryByText(/Declare abaixo a forma de cálculo\./)).not.toBeInTheDocument()
    expect(screen.queryByText(/preço preliminar/)).not.toBeInTheDocument()

    // A memória escreve a origem pelos preços considerados, e não como preliminar do DFD.
    const texto = await memoriaEscrita(setRascunho)
    expect(linhasDaTabela(texto)[1]).toEqual([
      "Papel A4",
      "100,00",
      "RESMA",
      "R$ 30,00",
      "preço apurado de 3 preço(s) considerado(s)",
      "R$ 3.000,00",
    ])
    expect(texto).toContain("preços unitários apurados na pesquisa de preços")
    expect(texto).not.toContain("estimativa preliminar do DFD")
    expect(texto).not.toContain("[Declarar a forma de cálculo")
  })

  it("a memória diz de onde veio cada preço", async () => {
    comDfds([dfd("DFD 003/2026", "Secretaria de Educação", [papelPesquisado, caneta])])
    comEstimativaQueGrava({ priceEstimationMethod: "MEAN", priceResearchSource: FONTE })
    comPrecoDeReferencia(
      referenciaApi({ items: [itemDaReferenciaApi(), canetaSemPreco()], total: 3000, complete: false }),
    )
    const { setRascunho } = renderizarPainel("valor")

    const texto = await memoriaEscrita(setRascunho)
    // Apresentar preço pesquisado e preço preliminar como a mesma coisa faria a
    // memória afirmar uma pesquisa que não houve. A origem vai na linha do item,
    // dentro da tabela, com a frase do método que a estimativa relê.
    expect(linhasDaTabela(texto)).toEqual([
      ["Item", "Quantidade", "Unidade", "Preço unitário", "Origem do preço", "Valor total"],
      [
        "Papel A4",
        "100,00",
        "RESMA",
        "R$ 30,00",
        "média dos preços obtidos de 3 preço(s) considerado(s)",
        "R$ 3.000,00",
      ],
      ["Caneta esferográfica azul", "50,00", "UN", "R$ 2,40", "estimativa preliminar do DFD", "R$ 120,00"],
      ["Total", "", "", "", "", "R$ 3.120,00"],
    ])
    expect(texto).toContain("Valor total estimado: R$ 3.120,00.")
    expect(metodoCitado(texto)).toBe("media")
    expect(texto).toContain("[Concluir a pesquisa de preços dos itens ainda apoiados na estimativa preliminar")
    expect(texto).not.toContain("[Declarar a forma de cálculo")
  })

  it("a solução escolhida troca o item do DFD pelo dela, no total e na memória (decisão 181)", async () => {
    comDfds([dfd("DFD 003/2026", "Secretaria de Educação", [papelPesquisado, caneta])])
    const cotado = (id: string, description: string, unit: string, total: number) => ({
      id, description, unit, total, summable: true, byDepartment: [],
    })
    comConsolidacao(
      [cotado("p", "Papel A4", "RESMA", 100), cotado("c", "Caneta esferográfica azul", "UN", 50)],
      [cotado("p", "Papel A4", "RESMA", 100), { ...cotado("i1", "Página impressa", "Página", 100000), catalogCode: "27502" }],
    )
    comEstimativaQueGrava({ priceEstimationMethod: "MEAN", priceResearchSource: FONTE })
    const pagina = itemDaReferenciaApi({ itemId: "i1", description: "Página impressa", unit: "Página", quantity: 100000,
      unitPrice: 0.08, subtotal: 8000 })
    comPrecoDeReferencia(referenciaApi({ items: [itemDaReferenciaApi(), pagina], total: 11000 }))
    const { setRascunho } = renderizarPainel("valor")

    expect(await screen.findByText("2 de 2 itens com preço apurado na pesquisa (média dos preços obtidos)")).toBeInTheDocument()
    const texto = await memoriaEscrita(setRascunho)
    expect(texto).toContain("aplicados às quantidades dos Documentos de Formalização de Demanda e da solução escolhida:")
    expect(texto).toContain("Valor total estimado: R$ 11.000,00.")
    expect(texto).toContain("Página impressa")
    expect(texto).toContain("27502")
    expect(texto).not.toContain("Caneta")
  })

  it("o item da solução ainda sem preço é o que falta, e o do DFD não é cobrado (decisão 181)", async () => {
    comDfds([dfd("DFD 003/2026", "Secretaria de Educação", [caneta])])
    const cotado = (id: string, description: string) => ({ id, description, unit: "UN", total: 5, summable: true, byDepartment: [] })
    comConsolidacao([cotado("c", "Caneta esferográfica azul")], [cotado("i1", "Página impressa")])
    comPrecoDeReferencia(referenciaApi({ items: [], total: 0, complete: false }))
    renderizarPainel("valor")
    expect(await screen.findByText("Sem preço unitário: Página impressa.")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Preencher com dados do processo" })).not.toBeInTheDocument()
  })

  it("o item da solução que os DFDs também pedem entra com a quantidade que se compra (decisão 181)", async () => {
    comDfds([dfd("DFD 003/2026", "Secretaria de Educação", [caneta,
      { description: "Página impressa", unit: "Página", quantity: 5000, specification: null, unitPrice: 0.1 }])])
    const cotado = (id: string, description: string, total: number) => ({
      id, description, unit: "Página", total, summable: true, byDepartment: [],
    })
    comConsolidacao(
      [cotado("c", "Caneta esferográfica azul", 50), cotado("i1", "Página impressa", 5000)],
      [cotado("i1", "Página impressa", 100000)],
    )
    comPrecoDeReferencia(referenciaApi({ items: [], total: 0, complete: false }))
    renderizarPainel("valor")
    // O preço preliminar do DFD era das 5.000 páginas pedidas, e não das 100.000 que se compram.
    expect(await screen.findByText("Sem preço unitário: Página impressa.")).toBeInTheDocument()
    expect(screen.getByText("0 de 1 item com preço informado")).toBeInTheDocument()
  })

  it("sem saber o que se cota, a tela diz o erro e não oferece a memória (decisão 181)", async () => {
    comDfds([dfd("DFD 003/2026", "Secretaria de Educação", [papelPesquisado])])
    comPrecoDeReferencia(referenciaApi())
    servidor.use(http.get(`${urlDaApi}/procurement-processes/:id/demand-consolidation`, () => new HttpResponse(null, { status: 500 })))
    renderizarPainel("valor")
    expect(await screen.findByText(/Não foi possível carregar os itens dos DFDs/, undefined, { timeout: 5000 })).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Preencher com dados do processo" })).not.toBeInTheDocument()
  })

  it("com todos os itens apurados, a memória diz que o valor saiu da pesquisa", async () => {
    comDfds([dfd("DFD 003/2026", "Secretaria de Educação", [papelPesquisado])])
    comEstimativaQueGrava({ priceEstimationMethod: "MEAN", priceResearchSource: FONTE })
    comPrecoDeReferencia(referenciaApi())
    const { setRascunho } = renderizarPainel("valor")

    const texto = await memoriaEscrita(setRascunho)
    expect(texto).toContain("preços unitários apurados na pesquisa de preços")
    expect(texto).toContain("Valor total estimado: R$ 3.000,00.")
    expect(texto).not.toContain("[Concluir a pesquisa de preços")
    expect(texto).not.toContain("[Declarar a forma de cálculo")
  })

  it("sem forma de cálculo, a memória fica na preliminar e pede a declaração, sem assumir a média", async () => {
    comDfds([dfd("DFD 003/2026", "Secretaria de Educação", [papelPesquisado])])
    comEstimativaQueGrava({ priceResearchSource: FONTE })
    comPrecoDeReferencia(referenciaSemMetodoApi())
    const { setRascunho } = renderizarPainel("valor")

    const texto = await memoriaEscrita(setRascunho)
    expect(linhasDaTabela(texto)).toEqual([
      ["Item", "Quantidade", "Unidade", "Preço unitário", "Origem do preço", "Valor total"],
      ["Papel A4", "100,00", "RESMA", "R$ 25,00", "estimativa preliminar do DFD", "R$ 2.500,00"],
      ["Total", "", "", "", "", "R$ 2.500,00"],
    ])
    expect(texto).toContain("[Declarar a forma de cálculo da estimativa (média, mediana ou menor preço)")
    // A frase do método é a que a estimativa relê e grava como escolha do processo:
    // sem declaração, a memória não a escreve nem cita média nenhuma (§166).
    expect(metodoCitado(texto)).toBeNull()
    expect(texto.toLowerCase()).not.toContain("média simples")
    expect(texto).not.toContain("preços unitários apurados na pesquisa")
  })

  it("na memória, o valor total do item apurado é o do servidor", async () => {
    comDfds([
      dfd("DFD 011/2026", "Secretaria de Obras", [
        { description: "Cabo flexível 2,5 mm²", unit: "M", quantity: 1250.5, specification: null, unitPrice: 4.5 },
      ]),
    ])
    comEstimativaQueGrava({ priceEstimationMethod: "MEAN", priceResearchSource: FONTE })
    comPrecoDeReferencia(referenciaApi({ items: [caboApurado()], total: 6064.93 }))
    const { setRascunho } = renderizarPainel("valor")

    // A linha e o total fecham no centavo, com o mesmo número da Cotação.
    expect(linhasDaTabela(await memoriaEscrita(setRascunho)).slice(1)).toEqual([
      [
        "Cabo flexível 2,5 mm²",
        "1.250,50",
        "M",
        "R$ 4,85",
        "média dos preços obtidos de 3 preço(s) considerado(s)",
        "R$ 6.064,93",
      ],
      ["Total", "", "", "", "", "R$ 6.064,93"],
    ])
  })

  it("na memória, o item apurado que duas secretarias pediram é uma linha, com a quantidade consolidada", async () => {
    comDfds([
      dfd("DFD 003/2026", "Secretaria de Educação", [papelPesquisado, caneta]),
      outroDfd("DFD 004/2026", "Secretaria de Saúde", [
        { description: "papel  a4", unit: "RESMA", quantity: 50, specification: null, unitPrice: 26, catalogCode: "461777" },
        { ...caneta, quantity: 20, unitPrice: 2.5 },
      ]),
    ])
    comEstimativaQueGrava({ priceEstimationMethod: "MEAN", priceResearchSource: FONTE })
    comPrecoDeReferencia(
      referenciaApi({
        items: [itemDaReferenciaApi({ quantity: 150, subtotal: 4500 }), canetaSemPreco()],
        total: 4500,
        complete: false,
      }),
    )
    const { setRascunho } = renderizarPainel("valor")

    // O papel sai como o servidor o consolidou: 150 resmas, R$ 4.500,00, com o
    // código que a Saúde informou. A caneta, ainda na preliminar, segue uma linha
    // por DFD, porque cada secretaria estimou um preço.
    expect(linhasDaTabela(await memoriaEscrita(setRascunho))).toEqual([
      ["Item", "CATMAT/CATSER", "Quantidade", "Unidade", "Preço unitário", "Origem do preço", "Valor total"],
      [
        "Papel A4",
        "461777",
        "150,00",
        "RESMA",
        "R$ 30,00",
        "média dos preços obtidos de 3 preço(s) considerado(s)",
        "R$ 4.500,00",
      ],
      ["Caneta esferográfica azul", "", "50,00", "UN", "R$ 2,40", "estimativa preliminar do DFD", "R$ 120,00"],
      ["Caneta esferográfica azul", "", "20,00", "UN", "R$ 2,50", "estimativa preliminar do DFD", "R$ 50,00"],
      ["Total", "", "", "", "", "", "R$ 4.670,00"],
    ])
  })
})

describe("a memória do valor", () => {
  const papel = { descricao: "Papel A4", unidade: "RESMA", quantidade: "100,00", valorUnitario: "25,00" }

  it("com a forma declarada, cita o método e quantos preços foram considerados", () => {
    const texto = memoriaDoValor(
      [{ ...papel, precoApurado: 31.5, subtotalApurado: 3150, precosColetados: 4 }],
      3150,
      0,
      "Painel de Preços",
      "mediana",
    )

    expect(texto).toContain("mediana dos preços obtidos de 4 preço(s) considerado(s)")
    expect(texto).toContain("preços unitários apurados na pesquisa de preços")
    expect(metodoCitado(texto)).toBe("mediana")
    // Desconsiderado não entra na conta: a memória fala dos considerados, e não dos coletados.
    expect(texto).not.toContain("coletado(s)")
    expect(texto).not.toContain("[Declarar a forma de cálculo")
  })

  it("com preço apurado e sem o nome da forma, a origem são os preços considerados", () => {
    // A forma declarada que a tela não sabe nomear: o preço é o da pesquisa, e não o preliminar do DFD.
    const texto = memoriaDoValor(
      [{ ...papel, precoApurado: 31.5, subtotalApurado: 3150, precosColetados: 4 }],
      3150,
      0,
      "Painel de Preços",
      null,
    )

    expect(texto).toContain("preço apurado de 4 preço(s) considerado(s)")
    expect(texto).not.toContain("estimativa preliminar do DFD")
    expect(texto).not.toContain("[Declarar a forma de cálculo")
    expect(metodoCitado(texto)).toBeNull()
  })

  it("com preços coletados e sem forma declarada, deixa o colchete e não cita média nenhuma", () => {
    const texto = memoriaDoValor([papel], 2500, 0, "Painel de Preços", null, true)

    expect(texto).toContain(
      "[Declarar a forma de cálculo da estimativa (média, mediana ou menor preço) para usar os preços"
        + " coletados na pesquisa: até lá, o valor acima é o da estimativa preliminar do DFD.]",
    )
    expect(texto).toContain("estimativa preliminar do DFD")
    expect(texto.toLowerCase()).not.toContain("média simples")
    expect(texto).not.toContain("referência provisória")
    expect(metodoCitado(texto)).toBeNull()
  })

  it("sem pesquisa, continua escrita sobre a estimativa preliminar do DFD", () => {
    const texto = memoriaDoValor([papel], 2500, 3000, "Painel de Preços do Governo Federal (Compras.gov.br)")

    expect(texto.split("\n")[0]).toBe(
      "O valor estimado da contratação resulta dos preços unitários referenciais aplicados às "
        + "quantidades consolidadas dos Documentos de Formalização de Demanda:",
    )
    const tabela = partesDoTexto(texto).find((parte) => parte.tipo === "tabela")
    expect(tabela?.tipo === "tabela" && tabela.linhas).toEqual([
      ["Item", "Quantidade", "Unidade", "Preço unitário", "Origem do preço", "Valor total"],
      ["Papel A4", "100,00", "RESMA", "R$ 25,00", "estimativa preliminar do DFD", "R$ 2.500,00"],
      ["Total", "", "", "", "", "R$ 2.500,00"],
    ])
    expect(texto).toContain("Valor total estimado: R$ 2.500,00.")
    expect(texto).toContain("[Concluir a pesquisa de preços dos itens ainda apoiados na estimativa preliminar")
    expect(texto).toContain(
      "Fonte de pesquisa de preços: Painel de Preços do Governo Federal (Compras.gov.br)"
        + " (Art. 23, § 1º, I, Lei 14.133/21).",
    )
    expect(texto).toContain("O valor declarado no processo é de R$ 3.000,00.")
    // Sem preço coletado não há forma de cálculo a declarar.
    expect(texto).not.toContain("[Declarar a forma de cálculo")
    expect(metodoCitado(texto)).toBeNull()
  })

  it("o valor total do item apurado é o que o servidor calculou", () => {
    const texto = memoriaDoValor(
      [
        {
          descricao: "Cabo flexível 2,5 mm²",
          unidade: "M",
          quantidade: "1.250,50",
          valorUnitario: "4,50",
          precoApurado: 4.85,
          subtotalApurado: 6064.93,
          precosColetados: 3,
        },
      ],
      6064.93,
      0,
      "Painel de Preços",
      "media",
    )

    // 1.250,50 x R$ 4,85 multiplicados aqui dariam R$ 6.064,92.
    expect(texto).toContain("R$ 6.064,93")
    expect(texto).not.toContain("R$ 6.064,92")
  })

  it("termina pedindo os documentos de suporte e o registro dos preços desconsiderados, com o motivo", () => {
    const texto = memoriaDoValor([papel], 2500, 0, "Painel de Preços")

    // O vocabulário é o da Cotação: o preço é desconsiderado, com o motivo (§166).
    expect(texto.split("\n").at(-1)).toBe(
      "[Anexar os documentos de suporte da pesquisa de preços e registrar os preços desconsiderados,"
        + " com o motivo.]",
    )
    expect(texto).not.toContain("descartados")
    expect(texto).not.toContain("excessividade")
  })
})

describe("a memória do valor com CATMAT/CATSER", () => {
  it("abre a coluna do código só quando algum item o tem", () => {
    const comCodigo = memoriaDoValor(
      [
        { descricao: "Papel A4", unidade: "RESMA", quantidade: "10", valorUnitario: "25,00", codigoCatalogo: "461777" },
        { descricao: "Caneta", unidade: "UN", quantidade: "5", valorUnitario: "2,00" },
      ],
      260,
      0,
      "Painel de Preços",
    )
    const tabela = partesDoTexto(comCodigo).find((parte) => parte.tipo === "tabela")
    expect(tabela?.tipo === "tabela" && tabela.linhas.map((linha) => linha[1])).toEqual([
      "CATMAT/CATSER",
      "461777",
      "",
      "",
    ])

    const semCodigo = memoriaDoValor(
      [{ descricao: "Caneta", unidade: "UN", quantidade: "5", valorUnitario: "2,00" }],
      10,
      0,
      "Painel de Preços",
    )
    expect(semCodigo).not.toContain("CATMAT")
  })
})

describe("o painel de valor com o orçamento sigiloso (§175)", () => {
  const abrir = (tipo: "TR" | "ETP") => {
    const gravar = vi.fn()
    comConsolidacao([])
    renderizar(
      <PainelDaSecao
        secao={secao("Estimativas do Valor", "valor")}
        processoId={PROCESSO}
        rascunho=""
        setRascunho={gravar}
        gerando={false}
        onGerarComIa={vi.fn()}
        tipo={tipo}
      />,
    )
    return gravar
  }

  it("no TR, o preenchimento cita o art. 24 no lugar da memória", async () => {
    comOrcamentoSigiloso()
    const gravar = abrir("TR")
    await userEvent.click(await screen.findByRole("button", { name: "Preencher com dados do processo" }))
    expect(gravar).toHaveBeenCalledWith(TEXTO_DO_ORCAMENTO_SIGILOSO)
  })

  it("no ETP, que fica nos autos, nada muda", async () => {
    comOrcamentoSigiloso()
    abrir("ETP")
    expect(await screen.findByText(/Memória de Cálculo/)).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Preencher com dados do processo" })).not.toBeInTheDocument()
  })
})
