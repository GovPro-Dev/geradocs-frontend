import { HttpResponse, http } from "msw"
import { describe, expect, it, vi } from "vitest"

import { PainelDotacao, textoDaDotacao, textoDaDotacaoSemValor } from "@/components/documentos/painel-dotacao"
import { urlDaApi } from "@/lib/teste/handlers"
import { renderizar, screen, userEvent } from "@/lib/teste/renderizar"
import { servidor } from "@/lib/teste/servidor-msw"
import { comOrcamentoSigiloso, comValorDaContratacao } from "@/lib/teste/valor-da-contratacao"
import { secoesPorTipoBase } from "@/lib/documentos"
import type { DotacaoOrcamentaria } from "@/lib/api/procurement-client"

/**
 * A dotação na seção que a pede — três seções, três documentos.
 *
 * <p>O crédito é declarado uma vez no processo. Aqui se cobra que ele apareça
 * onde a lei o exige, que o total seja confrontado com o valor estimado — que é
 * o que "adequação" significa — e que o TR receba também a previsão no PCA, que
 * é a outra metade da alínea 'j'.
 */
const PROCESSO = "3f2b1a00-1111-4222-8333-444455556666"

const daApi = {
  id: "b1c2d3e4-0000-4111-8222-333344445555",
  budgetUnit: "02.01 - Secretaria Municipal de Educação",
  workProgram: "12.361.0004.2.045",
  expenseNature: "3.3.90.30.00 - Material de Consumo",
  resourceSource: "1.500.1001 - Recursos Ordinários",
  ledgerCode: "1245",
  fiscalYear: 2026,
  amount: 850000,
  registeredAt: "2026-08-28T12:00:00Z",
}

function comDotacoes(dotacoes: unknown[]) {
  servidor.use(
    http.get(`${urlDaApi}/procurement-processes/:id/budget-appropriations`, () =>
      HttpResponse.json(dotacoes),
    ),
  )
}

function comPca(previsto: boolean, noPlano = previsto) {
  servidor.use(
    http.get(`${urlDaApi}/procurement-processes/:id/pca`, () =>
      HttpResponse.json({
        plan: {
          year: 2026,
          sourceFileName: "pca-2026.csv",
          importedAt: "2026-08-22T12:00:00-03:00",
          indexedItems: 247,
        },
        exerciseYear: 2026,
        foreseen: previsto,
        citable: true,
        citation: "A contratação está prevista no PCA 2026, item 12.",
        findings: [
          {
            demand: "Papel A4",
            foreseen: previsto,
            kind: previsto ? "TERMS" : undefined,
            code: previsto ? "2026-0142" : undefined,
            inPlan: noPlano,
          },
        ],
      }),
    ),
  )
}

const secaoDe = (tipo: "TR" | "Edital" | "Contrato", titulo: string) => {
  const secao = secoesPorTipoBase[tipo].find((s) => s.titulo === titulo)
  if (!secao) throw new Error(`${tipo} não tem a seção ${titulo}`)
  return secao
}

function renderizarPainel(
  tipo: "TR" | "Edital" | "Contrato",
  titulo: string,
  setRascunho = vi.fn(),
) {
  renderizar(
    <PainelDotacao
      secao={secaoDe(tipo, titulo)}
      processoId={PROCESSO}
      rascunho=""
      setRascunho={setRascunho}
      gerando={false}
      onGerarComIa={vi.fn()}
      comPrevisaoNoPca={tipo === "TR"}
    />,
  )
  return setRascunho
}

describe("painel de dotação", () => {
  it.each([
    ["Edital" as const, "Da Dotação Orçamentária"],
    ["Contrato" as const, "Da Dotação Orçamentária"],
    ["TR" as const, "Adequação Orçamentária"],
  ])("%s: o mesmo crédito aparece na seção que o exige", async (tipo, titulo) => {
    comDotacoes([daApi])
    comPca(true)
    renderizarPainel(tipo, titulo)

    expect(await screen.findByText("12.361.0004.2.045")).toBeInTheDocument()
    // O campo do texto tem o nome da seção, e não só o exemplo de dentro.
    expect(screen.getByRole("textbox", { name: titulo })).toBeInTheDocument()
    expect(screen.getByText("3.3.90.30.00 - Material de Consumo")).toBeInTheDocument()
  })

  it("sem crédito declarado, a seção diz que a ausência é causa de nulidade", async () => {
    comDotacoes([])
    renderizarPainel("Edital", "Da Dotação Orçamentária")

    expect(await screen.findByText(/Art. 150, Lei 14.133\/21/)).toBeInTheDocument()
    // Sem crédito não há rascunho a montar: o parágrafo afirma de onde sai o
    // dinheiro.
    expect(
      screen.queryByRole("button", { name: "Preencher com dados do processo" }),
    ).not.toBeInTheDocument()
  })

  it("o crédito é confrontado com o valor estimado do processo", async () => {
    comDotacoes([daApi])
    renderizarPainel("Contrato", "Da Dotação Orçamentária")

    // A fixture do processo estima R$ 485.000,00, e o crédito declarado é maior.
    expect(await screen.findByText("A despesa está coberta")).toBeInTheDocument()
  })

  it("créditos insuficientes aparecem como diferença, e não em silêncio", async () => {
    comDotacoes([{ ...daApi, amount: 1000 }])
    renderizarPainel("Contrato", "Da Dotação Orçamentária")

    expect(await screen.findByText(/Faltam R\$/)).toBeInTheDocument()
  })

  it("só o TR mostra a previsão no PCA — é a outra metade da alínea 'j'", async () => {
    comDotacoes([daApi])
    comPca(true)
    renderizarPainel("TR", "Adequação Orçamentária")

    expect(await screen.findByText(/Previsão no PCA 2026/)).toBeInTheDocument()
    expect(screen.getByText("A contratação consta do plano")).toBeInTheDocument()
  })

  it("o que só o servidor informou não aparece como constante do plano", async () => {
    comDotacoes([daApi])
    comPca(true, false)
    renderizarPainel("TR", "Adequação Orçamentária")

    expect(await screen.findByText("Previsão informada por você, não conferida no plano")).toBeInTheDocument()
    expect(screen.queryByText("A contratação consta do plano")).not.toBeInTheDocument()
  })

  it("demanda sem previsão no PCA aparece como pendência da seção", async () => {
    comDotacoes([daApi])
    comPca(false)
    renderizarPainel("TR", "Adequação Orçamentária")

    expect(
      await screen.findByText("Há demanda sem previsão: justifique na seção"),
    ).toBeInTheDocument()
  })

  it("o Edital não consulta o PCA: o Art. 150 pede só o crédito", async () => {
    comDotacoes([daApi])
    renderizarPainel("Edital", "Da Dotação Orçamentária")

    await screen.findByText("12.361.0004.2.045")
    expect(screen.queryByText(/Previsão no PCA/)).not.toBeInTheDocument()
  })

  it("o rascunho sai dos créditos e cita o artigo da cláusula", async () => {
    comDotacoes([daApi])
    const setRascunho = renderizarPainel("Contrato", "Da Dotação Orçamentária")

    await userEvent.click(
      await screen.findByRole("button", { name: "Preencher com dados do processo" }),
    )

    const texto = setRascunho.mock.calls[0]?.[0] as string
    expect(texto).toContain("Art. 92, VIII")
    expect(texto).toContain("12.361.0004.2.045")
  })
})

describe("o parágrafo montado dos créditos", () => {
  const credito: DotacaoOrcamentaria = {
    id: "b1",
    unidadeOrcamentaria: "02.01 - Educação",
    programaDeTrabalho: "12.361.0004.2.045",
    naturezaDaDespesa: "3.3.90.30.00",
    fonteDeRecurso: "1.500.1001",
    ficha: "1245",
    exercicio: 2026,
    valor: "850.000,00",
    declaradaEm: "2026-08-28T12:00:00Z",
  }

  it("quando os créditos não cobrem a despesa, deixa a lacuna em colchetes", () => {
    const texto = textoDaDotacao([credito], 850000, 1250000)

    // Afirmar adequação que os números não sustentam seria a plataforma
    // assinando no lugar de quem responde pelo processo.
    expect(texto).toContain("[Justificar a diferença de R$ 400.000,00")
    expect(texto).toContain("Art. 150")
    // Os créditos em tabela (§100), com a coluna da ficha porque ele a tem.
    expect(texto).toContain(
      "Unidade orçamentária | Programa de trabalho | Natureza da despesa | Fonte | Ficha | Exercício | Valor\n"
        + "02.01 - Educação | 12.361.0004.2.045 | 3.3.90.30.00 | 1.500.1001 | 1245 | 2026 | R$ 850.000,00",
    )
    // Um crédito só não ganha linha de total: seria o mesmo número repetido.
    expect(texto).not.toContain("Total |")
  })

  it("com dois créditos, a tabela fecha com o total", () => {
    const texto = textoDaDotacao([credito, { ...credito, id: "d2", valor: "400.000,00" }], 1250000, 1250000)

    expect(texto).toContain("Total |  |  |  |  |  | R$ 1.250.000,00")
  })

  it("cobertos, o parágrafo afirma a suficiência — e o TR ganha a previsão no PCA", () => {
    const semFicha = { ...credito, ficha: undefined }
    expect(textoDaDotacao([semFicha], 1250000, 1250000)).toContain(
      "suportam integralmente a despesa",
    )
    expect(textoDaDotacao([semFicha], 1250000, 1250000)).not.toContain("Ficha")

    const comPrevisao = textoDaDotacao([credito], 1250000, 1250000, "Consta do PCA 2026, item 12.")
    expect(comPrevisao).toContain("Consta do PCA 2026, item 12.")
  })
})

describe("o valor único e o orçamento sigiloso na dotação (§175)", () => {
  const abrir = (tipo: "TR" | "Edital" | "Contrato", titulo: string) => {
    const gravar = vi.fn()
    renderizar(
      <PainelDotacao
        secao={secaoDe(tipo, titulo)}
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
  const tituloDe = (tipo: "TR" | "Edital" | "Contrato") =>
    secoesPorTipoBase[tipo].find((s) => s.painel === "dotacao")!.titulo

  it("confronta o crédito com o valor da contratação, e não com o declarado", async () => {
    comDotacoes([daApi])
    comValorDaContratacao(900000, "PRICE_RESEARCH")
    abrir("TR", tituloDe("TR"))
    expect(await screen.findByText(/Faltam R\$\s50\.000,00/)).toBeInTheDocument()
    expect(screen.queryByText(/Valor preliminar/)).not.toBeInTheDocument()
  })

  it("diz que o valor da pesquisa é preliminar enquanto a Cotação não é concluída (§199)", async () => {
    comDotacoes([daApi])
    comValorDaContratacao(900000, "PRICE_RESEARCH", { preliminary: true })
    abrir("TR", tituloDe("TR"))
    expect(await screen.findByText("Valor preliminar: falta concluir a Cotação com estes preços.")).toBeInTheDocument()
  })

  it("com sigilo, o edital identifica o crédito sem montante e sem o valor estimado", async () => {
    comDotacoes([daApi])
    comValorDaContratacao(900000, "PRICE_RESEARCH")
    comOrcamentoSigiloso()
    const gravar = abrir("Edital", tituloDe("Edital"))
    await userEvent.click(await screen.findByRole("button", { name: "Preencher com dados do processo" }))
    const texto = gravar.mock.calls[0]![0] as string
    expect(texto).toContain("12.361.0004.2.045")
    expect(texto).toContain("1245")
    expect(texto).toContain("art. 24")
    expect(texto).not.toContain("R$")
  })

  it("com sigilo, a minuta do contrato, que vai anexa ao edital, também sai sem o montante", async () => {
    comDotacoes([daApi])
    comOrcamentoSigiloso()
    const gravar = abrir("Contrato", tituloDe("Contrato"))
    await userEvent.click(await screen.findByRole("button", { name: "Preencher com dados do processo" }))
    expect(gravar.mock.calls[0]![0]).not.toContain("R$")
    expect(gravar.mock.calls[0]![0]).toContain("12.361.0004.2.045")
  })

  it("o texto sem valor dispensa a coluna da ficha que ninguém informou e leva a previsão no PCA", () => {
    const credito = {
      id: "1",
      unidadeOrcamentaria: "02.01",
      programaDeTrabalho: "12.361",
      naturezaDaDespesa: "3.3.90.30",
      fonteDeRecurso: "1.500",
      exercicio: 2026,
      valor: "850.000,00",
    } as DotacaoOrcamentaria
    const texto = textoDaDotacaoSemValor([credito, { ...credito, id: "2", ficha: "9" }], "Previsto no PCA.")
    expect(texto).toContain("Ficha")
    expect(texto).toContain("Previsto no PCA.")
    expect(textoDaDotacaoSemValor([credito])).not.toContain("Ficha")
  })
})
