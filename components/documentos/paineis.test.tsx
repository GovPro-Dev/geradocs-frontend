import { HttpResponse, http } from "msw"
import { describe, expect, it, vi } from "vitest"

import { PainelDaSecao, memoriaDoValor } from "@/components/documentos/paineis"
import { secoesPorTipoBase } from "@/lib/documentos"
import { metodoCitado } from "@/lib/dominio/estimativa"
import { partesDoTexto } from "@/lib/dominio/tabela"
import { SEM_VALOR } from "@/lib/format"
import { comEstimativaQueGrava } from "@/lib/teste/estimativa"
import { urlDaApi } from "@/lib/teste/handlers"
import { formulariosComTextoPorSalvar } from "@/lib/navegador/rascunho-local"
import { processoApi } from "@/lib/teste/fixtures-api"
import { renderizar, screen, userEvent } from "@/lib/teste/renderizar"
import { servidor } from "@/lib/teste/servidor-msw"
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

function comConsolidacao(itens: unknown[]) {
  servidor.use(
    http.get(`${urlDaApi}/procurement-processes/:id/demand-consolidation`, () =>
      HttpResponse.json({ items: itens, incongruences: [] }),
    ),
  )
}

function comDfds(dfds: unknown[]) {
  servidor.use(
    http.get(`${urlDaApi}/procurement-processes/:id/dfds`, () => HttpResponse.json(dfds)),
  )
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

function renderizarPainel(qual: "necessidade" | "quantidades" | "valor") {
  const setRascunho = vi.fn()
  const gerar = vi.fn()
  const { unmount } = renderizar(
    <PainelDaSecao
      secao={secao(TITULOS[qual], qual)}
      processoId={PROCESSO}
      rascunho=""
      setRascunho={setRascunho}
      gerando={false}
      onGerarComIa={gerar}
    />,
  )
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
    expect(await screen.findByText("CATMAT/CATSER 461777")).toBeInTheDocument()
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

  it("soma os itens precificados e compara com o valor declarado na abertura", async () => {
    comDfds([dfd("DFD 003/2026", "Educação", [papel])])
    renderizarPainel("valor")

    // 100 × 25 = 2.500; o processo do fixture declarou 485.000.
    expect(await screen.findByText(/R\$ 2\.500,00/)).toBeInTheDocument()
    expect(screen.getByText(/R\$ 485\.000,00/)).toBeInTheDocument()
    // A diferença é dita: escondê-la deixaria a estimativa se contradizer.
    expect(screen.getByText(/Diferença de/)).toBeInTheDocument()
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

  it("voltar à média (padrão) apaga só a forma de cálculo, e a fonte fica", async () => {
    comDfds([dfd("DFD 003/2026", "Secretaria de Educação", [papel])])
    const gravadas = comEstimativaQueGrava({
      priceEstimationMethod: "MEDIAN",
      priceResearchSource: "Base nacional de notas fiscais eletrônicas",
    })
    renderizarPainel("valor")

    await userEvent.click(await screen.findByRole("button", { name: "Forma de Cálculo" }))
    await userEvent.click(await screen.findByRole("option", { name: "Média (padrão)" }))

    await vi.waitFor(() =>
      expect(gravadas).toEqual([{ method: null, source: "Base nacional de notas fiscais eletrônicas" }]),
    )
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

    // O painel se rotula pela seção que o hospeda: no TR e na Cotação ele não
    // pode anunciar o inciso do ETP.
    expect(await screen.findByText(titulo)).toBeInTheDocument()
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

    expect(await screen.findByText("Definição do Objeto")).toBeInTheDocument()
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

  const coletaDe = (preco: number) => ({
    id: `c-${preco}`,
    item: "Papel A4",
    source: "Painel de Preços",
    unitPrice: preco,
    collectedAt: "2026-08-20T14:30:00Z",
    registeredAt: "2026-08-28T12:00:00Z",
  })

  function comColetas(coletas: unknown[]) {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/price-quotes`, () =>
        HttpResponse.json(coletas),
      ),
    )
  }

  it("prefere o preço da pesquisa ao preliminar do DFD", async () => {
    comDfds([dfd("DFD 003/2026", "Secretaria de Educação", [papelPesquisado])])
    comColetas([coletaDe(20), coletaDe(30), coletaDe(40)])
    renderizar(
      <PainelDaSecao
        secao={secao(TITULOS.valor, "valor")}
        processoId={PROCESSO}
        rascunho=""
        setRascunho={vi.fn()}
        gerando={false}
        onGerarComIa={vi.fn()}
      />,
    )

    // Média de 20, 30 e 40 = 30; × 100 resmas = 3.000,00 — e não os 2.500,00 do
    // preço preliminar.
    expect(await screen.findByText("R$ 3.000,00")).toBeInTheDocument()
    expect(screen.getByText(/com preço apurado na pesquisa/)).toBeInTheDocument()
  })

  it("sem pesquisa, usa a preliminar e diz que ela é preliminar", async () => {
    comDfds([dfd("DFD 003/2026", "Secretaria de Educação", [papelPesquisado])])
    comColetas([])
    renderizar(
      <PainelDaSecao
        secao={secao(TITULOS.valor, "valor")}
        processoId={PROCESSO}
        rascunho=""
        setRascunho={vi.fn()}
        gerando={false}
        onGerarComIa={vi.fn()}
      />,
    )

    expect(await screen.findByText("R$ 2.500,00")).toBeInTheDocument()
    expect(screen.getByText(/preço preliminar dos DFDs/)).toBeInTheDocument()
  })

  it("a memória diz de onde veio cada preço", async () => {
    comDfds([dfd("DFD 003/2026", "Secretaria de Educação", [papelPesquisado])])
    comColetas([coletaDe(20), coletaDe(30), coletaDe(40)])
    const setRascunho = vi.fn()
    renderizar(
      <PainelDaSecao
        secao={secao(TITULOS.valor, "valor")}
        processoId={PROCESSO}
        rascunho=""
        setRascunho={setRascunho}
        gerando={false}
        onGerarComIa={vi.fn()}
      />,
    )

    comEstimativaQueGrava()
    await userEvent.click(
      await screen.findByRole("button", { name: /Fonte de pesquisa de preços/ }),
    )
    await userEvent.click(await screen.findByRole("option", { name: /Painel de Preços/ }))
    await userEvent.click(await screen.findByRole("button", { name: "Preencher com dados do processo" }))

    const texto = setRascunho.mock.calls[0]?.[0] as string
    // Apresentar preço pesquisado e preço preliminar como a mesma coisa faria a
    // memória afirmar uma pesquisa que não houve.
    // Sem forma de cálculo declarada, a origem não usa a frase do método (§138).
    expect(texto).toContain("referência provisória: média simples de 3 preço(s) coletado(s)")
    expect(texto).toContain("preços unitários apurados na pesquisa de preços")
    // A origem vai na linha do item, dentro da tabela, e o método continua
    // legível para a estimativa: é dele que sai o aviso de memória desatualizada.
    const tabela = partesDoTexto(texto).find((parte) => parte.tipo === "tabela")
    expect(tabela?.tipo === "tabela" && tabela.linhas[0]).toEqual([
      "Item",
      "Quantidade",
      "Unidade",
      "Preço unitário",
      "Origem do preço",
      "Valor total",
    ])
    expect(tabela?.tipo === "tabela" && tabela.linhas.at(-1)?.[0]).toBe("Total")
    expect(metodoCitado(texto)).toBeNull()
    expect(texto).toContain("[Declarar a forma de cálculo da estimativa")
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
