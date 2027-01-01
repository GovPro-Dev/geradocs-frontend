import { HttpResponse, http } from "msw"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { EtapaFinal } from "@/components/documentos/etapa-final"
import {
  achadoApi,
  comConferenciaDaPesquisa,
  comConferenciaDaPesquisaEmErro,
  conferenciaApi,
  conferenciaComAchadosApi,
  elementosApi,
} from "@/lib/teste/conferencia-da-pesquisa"
import { urlDaApi } from "@/lib/teste/handlers"
import { cleanup, renderizar, screen, userEvent, waitFor, within } from "@/lib/teste/renderizar"
import { servidor } from "@/lib/teste/servidor-msw"
import type { SecaoDocumento } from "@/lib/types"

/**
 * A etapa final do documento.
 *
 * <p>Estes blocos moravam dentro da última seção da lei — no ETP, o inciso XIII.
 * O que estes testes cobram é o que faz dela uma etapa: ela fala do documento
 * inteiro, e a geração só acontece com as indispensáveis resolvidas (§69).
 */
const PROCESSO = "3f2b1a00-1111-4222-8333-444455556666"

const secao = (
  id: string,
  obrigatoria: boolean,
  status: SecaoDocumento["status"],
  conteudo = "",
  justificativaDispensa?: string,
): SecaoDocumento => ({
  id,
  titulo: `Seção ${id}`,
  fundamentoLegal: `Art. 18, § 1º, ${id}, Lei 14.133/21`,
  hint: "",
  obrigatoria,
  origem: "catalogo",
  status,
  conteudo,
  ...(justificativaDispensa ? { justificativaDispensa } : {}),
})

function renderizarEtapa(
  secoes: SecaoDocumento[],
  jaGerado = false,
  versao: { alterado?: boolean; retificacaoExigida?: boolean } = {},
  tipo: "ETP" | "Contrato" | "Cotação" = "ETP",
) {
  const gerar = vi.fn()
  const visualizar = vi.fn()
  renderizar(
    <EtapaFinal
      processoId={PROCESSO}
      tipo={tipo}
      secoes={secoes}
      jaGerado={jaGerado}
      versaoAtual={jaGerado ? 2 : 0}
      alteradoDesdeAVersao={versao.alterado ?? true}
      retificacaoExigida={versao.retificacaoExigida ?? false}
      pendente={false}
      onGerar={gerar}
      onVisualizar={visualizar}
    />,
  )
  return { gerar, visualizar }
}

describe("etapa final do documento", () => {
  it("com obrigatória pendente, não gera — e diz qual falta", async () => {
    renderizarEtapa([
      secao("1", true, "Completo", "Necessidade descrita."),
      secao("13", true, "Não iniciado"),
    ])

    const gerar = await screen.findByRole("button", { name: /Finalizar e Gerar/ })
    expect(gerar).toBeDisabled()
    expect(screen.getByText(/Para gerar, falta preencher/).parentElement).toHaveTextContent(
      "Para gerar, falta preencher: Seção 13.",
    )
    // Guarda-corpo nº 7: motivo desenhado e não anunciado só existe para quem
    // enxerga a tela.
    const descrito = gerar.getAttribute("aria-describedby")
    expect(document.getElementById(descrito as string)).toHaveTextContent("Faltam seções obrigatórias: Seção 13.")
  })

  it("com as indispensáveis resolvidas, gera", async () => {
    const { gerar } = renderizarEtapa([
      secao("1", true, "Completo", "Necessidade descrita."),
      secao("13", true, "Completo", "Posicionamento."),
    ])

    await userEvent.click(await screen.findByRole("button", { name: /Finalizar e Gerar/ }))

    expect(gerar).toHaveBeenCalledWith(false, {})
  })

  it("dispensável em branco sem justificativa é apontada, e não trava", async () => {
    renderizarEtapa([
      secao("1", true, "Completo", "Necessidade descrita."),
      secao("3", false, "Não iniciado"),
      secao("13", true, "Completo", "Posicionamento."),
    ])

    // Sumir sem registro é o que o Art. 18, § 2º não aceita, mas travar aqui
    // transformaria orientação em obstáculo.
    expect((await screen.findByText(/em branco e sem dispensa/)).parentElement).toHaveTextContent(
      "Ficam fora do documento, em branco e sem dispensa: Seção 3. Se não se aplicam, dispense-as com justificativa (Art. 18, § 2º).",
    )
    // O botão espera a situação da versão 0 (ADR-109 do back-end) e então libera.
    await vi.waitFor(() => expect(screen.getByRole("button", { name: /Finalizar e Gerar/ })).toBeEnabled())
  })

  it("obrigatória pendente e dispensável em branco vão num aviso só, junto do botão", async () => {
    renderizarEtapa([
      secao("1", true, "Não iniciado"),
      secao("3", false, "Não iniciado"),
      { ...secao("3.1", false, "Não iniciado"), titulo: "Convenção Coletiva", origem: "servidor", secaoPai: "3" },
    ])

    const aviso = (await screen.findByText(/Para gerar, falta preencher/)).closest("ul")!
    const itens = within(aviso).getAllByRole("listitem")
    expect(itens.map((item) => item.textContent)).toEqual([
      "Para gerar, falta preencher: Seção 1.",
      "Ficam fora do documento, em branco e sem dispensa: Seção 3. Se não se aplicam, dispense-as com justificativa (Art. 18, § 2º).",
      "Acrescentadas em branco, também ficam fora: Convenção Coletiva. Preencha ou exclua.",
    ])
    // Um só: nem o aviso de cima, nem a etiqueta de opcionais omitidas.
    expect(screen.getAllByText(/Para gerar, falta preencher/)).toHaveLength(1)
    expect(screen.queryByText(/serão omitidas/)).not.toBeInTheDocument()
    expect(screen.queryByText(/Seções obrigatórias pendentes/)).not.toBeInTheDocument()
  })

  it("a acrescentada em branco não é mandada dispensar, que o servidor recusa", async () => {
    renderizarEtapa([
      secao("1", true, "Completo", "Necessidade."),
      { ...secao("1+1", false, "Não iniciado"), titulo: "Palavrinhas", origem: "servidor" },
    ])

    expect(await screen.findByText(/Acrescentadas em branco/)).toBeInTheDocument()
    expect(screen.queryByText(/dispense-as/)).not.toBeInTheDocument()
  })

  it("fora do ETP, a dispensa não cita o Art. 18, § 2º, que é do ETP", async () => {
    renderizarEtapa(
      [secao("PC01", true, "Completo", "Objeto."), secao("PC04", false, "Não iniciado")],
      false,
      {},
      "Contrato",
    )

    expect((await screen.findByText(/em branco e sem dispensa/)).parentElement).toHaveTextContent(
      "Ficam fora do documento, em branco e sem dispensa: Seção PC04. Se não se aplicam, dispense-as com justificativa.",
    )
  })

  it("com tudo resolvido, não há aviso", async () => {
    renderizarEtapa([secao("1", true, "Completo", "Necessidade."), secao("3", false, "Completo", "", "Não se aplica.")])

    const botao = await screen.findByRole("button", { name: /Finalizar e Gerar/ })
    await vi.waitFor(() => expect(botao).toBeEnabled())
    expect(screen.queryByText(/falta preencher|ficam fora|também ficam fora/i)).not.toBeInTheDocument()
  })

  /*
    A versão nova de um documento já gerado diz como entra no histórico. Antes,
    "Regerar" no editor não perguntava nada, e "Retificar" na capa perguntava
    tudo mas não deixava mudar o texto (§93).
  */
  it("já gerado, a versão nova não sai sem dizer se é regeração ou retificação", async () => {
    const { gerar } = renderizarEtapa([secao("1", true, "Completo", "Necessidade descrita.")], true)

    const botao = await screen.findByRole("button", { name: /Gerar v3/ })
    expect(botao).toBeDisabled()
    const descrito = botao.getAttribute("aria-describedby")
    expect(document.getElementById(descrito as string)).toHaveTextContent(/regeração ou retificação/)

    await userEvent.click(screen.getByText("Regeração"))
    await userEvent.click(screen.getByRole("button", { name: /Regerar ETP/ }))
    expect(gerar).toHaveBeenCalledWith(true, {}, undefined)
  })

  it("retificar exige a natureza e o que foi corrigido, e entrega os dois", async () => {
    const { gerar } = renderizarEtapa([secao("1", true, "Completo", "Necessidade descrita.")], true)

    await userEvent.click(await screen.findByText("Retificação: Alteração substancial"))
    // Sem dizer o quê, "alteração substancial" deixa a pergunta seguinte em aberto.
    const botao = screen.getByRole("button", { name: /Retificar e Gerar v3/ })
    expect(botao).toBeDisabled()

    await userEvent.type(screen.getByLabelText("O que está sendo retificado"), "  Prazo de entrega alterado.  ")
    await userEvent.click(botao)

    expect(gerar).toHaveBeenCalledWith(true, {}, {
      motivo: "alteracao_substancial",
      detalhe: "Prazo de entrega alterado.",
    })
  })

  it("a natureza e o detalhe voltam depois de atualizar; o CPF não; gerar a versão deixa o rascunho para trás (decisão 150)", async () => {
    renderizarEtapa([secao("1", true, "Completo", "Necessidade descrita.")], true)
    await userEvent.click(await screen.findByText("Retificação: Alteração substancial"))
    await userEvent.type(screen.getByLabelText("O que está sendo retificado"), "Prazo de entrega alterado.")
    await userEvent.click(screen.getByRole("button", { name: /Pessoa Externa/ }))
    await userEvent.type(screen.getByPlaceholderText("Ex.: José Pereira"), "José Pereira")
    await userEvent.type(screen.getByRole("textbox", { name: "CPF de quem elaborou" }), "52998224725")
    const guardado = window.sessionStorage.getItem(`geradocs:rascunho:etapa-final:${PROCESSO}:ETP:2`)
    expect(guardado).toContain("Prazo de entrega alterado.")
    expect(guardado).not.toContain("52998224725")
    cleanup()

    const { gerar } = renderizarEtapa([secao("1", true, "Completo", "Necessidade descrita.")], true)
    await waitFor(() => expect(screen.getByLabelText("O que está sendo retificado")).toHaveValue("Prazo de entrega alterado."))
    expect(screen.getByText("Recuperamos o que você não salvou.")).toBeInTheDocument()
    expect(screen.getByPlaceholderText("Ex.: José Pereira")).toHaveValue("José Pereira")
    expect(screen.getByRole("textbox", { name: "CPF de quem elaborou" })).toHaveValue("")
    await userEvent.type(screen.getByRole("textbox", { name: "CPF de quem elaborou" }), "52998224725")
    await userEvent.click(screen.getByRole("button", { name: /Retificar e Gerar v3/ }))
    expect(gerar).toHaveBeenCalledWith(
      true,
      { responsavel: { nome: "José Pereira", cpf: "52998224725" } },
      { motivo: "alteracao_substancial", detalhe: "Prazo de entrega alterado." },
    )
  })

  it("os apontamentos abertos avisam sem travar, e o detalhe da retificação vem pronto (ADR-114)", async () => {
    const apontamento = (id: string, status: string) => ({
      finding: {
        id, manifestationId: "m-1", position: 1, summary: "s", excerpt: "e", sourceRevision: 1, targetDocument: "ETP",
        conditionsProgress: false, origin: "MANUAL", status, statusLabel: status, version: 0,
        recordedBy: "Ana", recordedAt: "2026-12-15T13:30:00Z",
      },
      manifestation: "Parecer",
      readingCorrections: [],
    })
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/documents/ETP/findings`, () =>
        HttpResponse.json({
          findings: [apontamento("a-1", "OPEN"), apontamento("a-2", "OPEN"), apontamento("a-3", "ATTENDED")],
          rectificationDetail: "Atendimento ao Parecer jurídico nº 9/2026, item 3",
        }),
      ),
    )
    const { gerar } = renderizarEtapa([secao("1", true, "Completo", "Necessidade descrita.")], true)

    expect(await screen.findByText(/2 apontamentos das manifestações seguem abertos/)).toBeInTheDocument()
    expect(screen.getByText(/Não impedem gerar: atenda nas seções ou registre a solução\./)).toBeInTheDocument()

    // Regeração não leva detalhe; a retificação traz o pronto, que o servidor pode mudar.
    await userEvent.click(screen.getByText("Regeração"))
    await userEvent.click(screen.getByText("Retificação: Alteração substancial"))
    const detalhe = screen.getByLabelText("O que está sendo retificado")
    expect(detalhe).toHaveValue("Atendimento ao Parecer jurídico nº 9/2026, item 3")
    // Apagado, fica apagado: o pronto não volta a cada tecla.
    await userEvent.clear(detalhe)
    expect(detalhe).toHaveValue("")
    await userEvent.type(detalhe, "Escrito à mão.")
    await userEvent.click(screen.getByText("Retificação: Erro material"))
    expect(detalhe).toHaveValue("Escrito à mão.")

    await userEvent.click(screen.getByRole("button", { name: /Retificar e Gerar v3/ }))
    expect(gerar).toHaveBeenCalledWith(true, {}, { motivo: "erro_material", detalhe: "Escrito à mão." })
  })

  it("os avisos do texto e os de coerência aparecem sem travar a geração (ADR-115)", async () => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/documents/ETP/warnings`, () =>
        HttpResponse.json({
          warnings: [
            {
              key: "1:INTERNAL_PENDING:a", kind: "INTERNAL_PENDING", kindLabel: "Pendência interna", pending: true,
              sectionCode: "1", sectionTitle: "Seção 1", start: 0, end: 8, subject: "verificar",
              sentence: "Verificar com o setor.",
            },
          ],
          coherence: [
            {
              id: "c-1", datum: "MODALITY", datumLabel: "modalidade", oldText: "Pregão Eletrônico",
              newText: "Concorrência", sectionCode: "1", sectionTitle: "Seção 1",
              sentence: "Adota-se o pregão eletrônico.", source: "PROCESS_DATA", createdAt: "2026-12-16T10:00:00Z",
            },
          ],
        }),
      ),
    )
    const { gerar } = renderizarEtapa([secao("1", true, "Completo", "Necessidade descrita.")])

    expect(await screen.findByRole("heading", { name: "O Que Conferir no Documento (2)" })).toBeInTheDocument()
    expect(screen.queryByRole("heading", { name: /Avisos d/ })).not.toBeInTheDocument()
    expect(screen.getByText(/Modalidade mudou nos dados do processo/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: /Gerar/ }))
    expect(gerar).toHaveBeenCalled()
  })

  it("os avisos da pesquisa de preços aparecem com os outros e não travam a geração (§199)", async () => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/documents/ETP/warnings`, () =>
        HttpResponse.json({
          warnings: [],
          coherence: [],
          research: [
            {
              code: "RESEARCH_EXPIRED",
              message: "A pesquisa de preços foi concluída em 02/01/2026, e a norma do órgão dá 6 meses de validade.",
              legalBasis: "Decreto nº 10/2024",
            },
          ],
        }),
      ),
    )
    const { gerar } = renderizarEtapa([secao("1", true, "Completo", "Necessidade descrita.")])
    expect(await screen.findByText(/A pesquisa de preços foi concluída em 02\/01\/2026/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: /Gerar/ }))
    expect(gerar).toHaveBeenCalled()
  })

  it("a seção escrita com preços antigos avisa na conclusão e não trava a geração (§199)", async () => {
    const { gerar } = renderizarEtapa([
      { ...secao("1", true, "Completo", "Preços."), precosDesatualizados: true },
    ])
    expect(await screen.findByRole("region", { name: "Seções com preços antigos" })).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: /Gerar/ }))
    expect(gerar).toHaveBeenCalled()
  })

  it("se os avisos não carregam, diz e a geração segue", async () => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/documents/ETP/warnings`, () =>
        HttpResponse.json({ title: "Erro", status: 500, detail: "Falhou." }, { status: 500 }),
      ),
    )
    renderizarEtapa([secao("1", true, "Completo", "Necessidade descrita.")])
    expect(await screen.findByText(/Não foi possível ler os avisos do texto/)).toBeInTheDocument()
    expect(screen.getByRole("button", { name: /Gerar/ })).toBeEnabled()
  })

  it("um apontamento aberto só fala no singular; sem detalhe pronto, o campo fica vazio", async () => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/documents/ETP/findings`, () =>
        HttpResponse.json({
          findings: [
            {
              finding: {
                id: "a-1", manifestationId: "m-1", position: 1, summary: "s", excerpt: "e", sourceRevision: 1,
                targetDocument: "ETP", conditionsProgress: false, origin: "MANUAL", status: "OPEN",
                statusLabel: "Aberto", version: 0, recordedBy: "Ana", recordedAt: "2026-12-15T13:30:00Z",
              },
              manifestation: "Parecer",
              readingCorrections: [],
            },
          ],
        }),
      ),
    )
    renderizarEtapa([secao("1", true, "Completo", "Necessidade descrita.")], true)
    expect(await screen.findByText(/1 apontamento das manifestações segue aberto/)).toBeInTheDocument()
    await userEvent.click(screen.getByText("Retificação: Alteração substancial"))
    expect(screen.getByLabelText("O que está sendo retificado")).toHaveValue("")
  })

  it("os pontos herdados do processo antigo avisam sem travar, também sem apontamento do documento (ADR-126)", async () => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/documents/ETP/findings`, () =>
        HttpResponse.json({ findings: [], inheritedOpen: 2 }),
      ),
    )
    const { gerar } = renderizarEtapa([secao("1", true, "Completo", "Necessidade descrita.")])
    const aviso = await screen.findByText("2 pontos de atenção herdados seguem abertos")
    expect(aviso.tagName).toBe("STRONG")
    expect(screen.getByText(/nas Orientações herdadas do processo antigo\. Não impedem gerar/)).toBeInTheDocument()
    expect(screen.queryByText(/apontamentos? das manifestações/)).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: /Gerar/ }))
    expect(gerar).toHaveBeenCalled()
  })

  it("um ponto herdado aberto fala no singular", async () => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/documents/ETP/findings`, () =>
        HttpResponse.json({ findings: [], inheritedOpen: 1 }),
      ),
    )
    renderizarEtapa([secao("1", true, "Completo", "Necessidade descrita.")])
    expect(await screen.findByText("1 ponto de atenção herdado segue aberto")).toBeInTheDocument()
  })

  it("sem ponto herdado aberto, nada se diz deles", async () => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/documents/ETP/findings`, () =>
        HttpResponse.json({ findings: [], inheritedOpen: 0 }),
      ),
    )
    renderizarEtapa([secao("1", true, "Completo", "Necessidade descrita.")])
    await screen.findByRole("button", { name: /Gerar/ })
    expect(screen.queryByText(/herdad/)).not.toBeInTheDocument()
  })

  it("com as seções iguais às da versão gerada, avisa que a nova sairia com o mesmo texto", async () => {
    renderizarEtapa([secao("1", true, "Completo", "Necessidade descrita.")], true, { alterado: false })

    expect(await screen.findByText(/Sem edições desde a v2/)).toBeInTheDocument()
  })

  it("com o modelo trocado depois de gerar, só admite retificação", async () => {
    renderizarEtapa([secao("1", true, "Completo", "Necessidade descrita.")], true, {
      retificacaoExigida: true,
    })

    expect(await screen.findByText(/só pode ser concluída como retificação/)).toBeInTheDocument()
    expect(screen.queryByText("Regeração")).not.toBeInTheDocument()
    expect(screen.getByText("Retificação: Erro material")).toBeInTheDocument()
  })

  it("com o Objeto da Demanda em branco, diz que vale a descrição e leva à capa (§97)", async () => {
    const editarCapa = vi.fn()
    const abertura = {
      titulo: "ESTUDO TÉCNICO PRELIMINAR",
      introducao: "O presente documento caracteriza a primeira etapa.",
      processo: "PROC-2026-000006",
      objeto: "Aquisição de materiais",
      objetoDaDescricao: true,
    }
    const { rerender } = renderizar(
      <EtapaFinal
        processoId={PROCESSO}
        tipo="ETP"
        secoes={[secao("1", true, "Completo", "Necessidade descrita.")]}
        jaGerado={false}
        abertura={abertura}
        onEditarCapa={editarCapa}
        pendente={false}
        onGerar={vi.fn()}
        onVisualizar={vi.fn()}
      />,
    )

    expect(await screen.findByText(/Objeto da Demanda em branco/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Preencher na capa" }))
    expect(editarCapa).toHaveBeenCalled()

    // Preenchido na capa, o aviso some: o objeto é o da demanda.
    rerender(
      <EtapaFinal
        processoId={PROCESSO}
        tipo="ETP"
        secoes={[secao("1", true, "Completo", "Necessidade descrita.")]}
        jaGerado={false}
        abertura={{ ...abertura, objetoDaDescricao: false }}
        onEditarCapa={editarCapa}
        pendente={false}
        onGerar={vi.fn()}
        onVisualizar={vi.fn()}
      />,
    )
    expect(screen.queryByText(/Objeto da Demanda em branco/)).not.toBeInTheDocument()
  })

  it("já gerado, o caminho de ver o documento leva ao acervo", async () => {
    const { visualizar } = renderizarEtapa(
      [secao("1", true, "Completo", "Necessidade descrita.")],
      true,
    )

    await userEvent.click(await screen.findByRole("button", { name: /Visualizar Documento/ }))

    expect(visualizar).toHaveBeenCalled()
  })
})

/**
 * Responsável pela elaboração e o ato normativo (ADR-044 do back-end).
 *
 * <p>Por padrão é quem conclui; informar outra pessoa exige nome e CPF válidos.
 * No ETP vem a portaria; no Edital, o decreto.
 */
describe("etapa final: a v1 diante da versão 0 feita fora (ADR-109 do back-end)", () => {
  const completas = [secao("1", true, "Completo", "Necessidade."), secao("13", true, "Completo", "Posição.")]

  function comVersaoZero(bloqueio: string | null = null) {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/documents/:tipo/version-zero`, () =>
        HttpResponse.json({
          revision: 2,
          pieceNumber: "17",
          choiceRequired: true,
          incorporationBlockedReason: bloqueio,
          differences: bloqueio ? ["Seção 1"] : [],
          errataAvailable: true,
          pagesAvailable: true,
        }),
      ),
    )
  }

  it("pergunta incorporação ou retificação, e o botão espera a escolha", async () => {
    comVersaoZero()
    const { gerar } = renderizarEtapa(completas)

    expect(await screen.findByText("Versão 1 (v1)")).toBeInTheDocument()
    expect(screen.getByText(/O ETP tem versão 0 feita fora \(revisão 2\)/)).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: /Regeração/ })).not.toBeInTheDocument()
    const botao = screen.getByRole("button", { name: "Finalizar e Gerar ETP" })
    expect(botao).toBeDisabled()
    expect(document.getElementById(botao.getAttribute("aria-describedby") as string)).toHaveTextContent(
      "Diga se a v1 é incorporação ou retificação.",
    )

    await userEvent.click(screen.getByRole("button", { name: /Incorporação/ }))
    await userEvent.click(screen.getByRole("button", { name: "Incorporar e Gerar ETP" }))

    expect(gerar).toHaveBeenCalledWith(false, {}, undefined, true)
  })

  it("a retificação da v1 pede o que foi corrigido e vai sem incorporação", async () => {
    comVersaoZero()
    const { gerar } = renderizarEtapa(completas)

    await userEvent.click(await screen.findByRole("button", { name: /Retificação: Erro material/ }))
    const botao = screen.getByRole("button", { name: "Retificar e Gerar ETP" })
    expect(botao).toBeDisabled()
    await userEvent.type(screen.getByLabelText("O que está sendo retificado"), "Prazo corrigido.")
    await userEvent.click(botao)

    expect(gerar).toHaveBeenCalledWith(false, {}, { motivo: "erro_material", detalhe: "Prazo corrigido." }, false)
  })

  it("com outro texto, a incorporação fica travada e o motivo do servidor aparece", async () => {
    comVersaoZero("A v1 não tem o mesmo texto da versão 0 em: Seção 1. Conclua como retificação.")
    const { gerar } = renderizarEtapa(completas)

    expect(
      await screen.findByText("A v1 não tem o mesmo texto da versão 0 em: Seção 1. Conclua como retificação."),
    ).toBeInTheDocument()
    const incorporacao = screen.getByRole("button", { name: /Incorporação/ })
    expect(incorporacao).toBeDisabled()
    await userEvent.click(incorporacao)
    expect(screen.getByRole("button", { name: "Finalizar e Gerar ETP" })).toBeDisabled()
    expect(gerar).not.toHaveBeenCalled()
  })

  it("enquanto a situação da versão 0 não chega, o botão espera", async () => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/documents/:tipo/version-zero`, async () => {
        await new Promise(() => undefined)
        return HttpResponse.json({})
      }),
    )
    renderizarEtapa(completas)
    expect(await screen.findByRole("button", { name: "Finalizar e Gerar ETP" })).toBeDisabled()
  })

  it("se a situação falha, gera como antes: quem decide é o servidor", async () => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/documents/:tipo/version-zero`, () =>
        HttpResponse.json({ detail: "Falhou." }, { status: 500 }),
      ),
    )
    const { gerar } = renderizarEtapa(completas)
    const botao = await screen.findByRole("button", { name: "Finalizar e Gerar ETP" })
    await vi.waitFor(() => expect(botao).toBeEnabled())
    await userEvent.click(botao)
    expect(gerar).toHaveBeenCalledWith(false, {})
  })

  it("depois da v1, não pergunta pela versão 0", async () => {
    let perguntou = false
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/documents/:tipo/version-zero`, () => {
        perguntou = true
        return HttpResponse.json({})
      }),
    )
    renderizarEtapa(completas, true)
    expect(await screen.findByText("Nova Versão (v3)")).toBeInTheDocument()
    expect(perguntou).toBe(false)
  })
})

describe("etapa final: quem elaborou", () => {
  const prontas = [secao("1", true, "Completo", "Necessidade descrita.")]

  function renderizarDo(tipo: "ETP" | "TR" | "Edital") {
    const gerar = vi.fn()
    renderizar(
      <EtapaFinal
        processoId={PROCESSO}
        tipo={tipo}
        secoes={prontas}
        jaGerado={false}
        pendente={false}
        onGerar={gerar}
        onVisualizar={vi.fn()}
      />,
    )
    return gerar
  }

  it("por padrão é quem conclui, e mostra o nome e o CPF mascarado como vão sair", async () => {
    renderizarDo("TR")

    expect(await screen.findByDisplayValue("Maria Costa Andrade")).toBeDisabled()
    expect(screen.getByDisplayValue("***.333.333-**")).toBeDisabled()
    // Fora do ETP e do Edital não há ato a citar.
    expect(screen.queryByRole("button", { name: "Portaria" })).not.toBeInTheDocument()
  })

  it("outra pessoa precisa de nome e CPF válidos antes de gerar", async () => {
    const gerar = renderizarDo("TR")

    await userEvent.click(await screen.findByRole("button", { name: /Pessoa Externa/ }))
    await userEvent.type(screen.getByPlaceholderText("Ex.: José Pereira"), "José Pereira")
    await userEvent.type(screen.getByRole("textbox", { name: "CPF de quem elaborou" }), "12345678900")
    await userEvent.click(screen.getByRole("button", { name: /Finalizar e Gerar/ }))
    expect(screen.getByText("Informe um CPF válido.")).toBeInTheDocument()
    expect(gerar).not.toHaveBeenCalled()

    await userEvent.clear(screen.getByRole("textbox", { name: "CPF de quem elaborou" }))
    await userEvent.type(screen.getByRole("textbox", { name: "CPF de quem elaborou" }), "52998224725")
    await userEvent.click(screen.getByRole("button", { name: /Finalizar e Gerar/ }))
    expect(gerar).toHaveBeenCalledWith(false, { responsavel: { nome: "José Pereira", cpf: "52998224725" } })
  })

  it("no ETP, a portaria é digitada quando não está no acervo", async () => {
    const gerar = renderizarDo("ETP")

    await userEvent.click(await screen.findByRole("button", { name: "Portaria" }))
    await userEvent.click(await screen.findByRole("option", { name: /Digitar portaria/ }))
    await userEvent.type(screen.getByRole("textbox", { name: "Portaria digitada" }), "Portaria nº 77/2026")
    await userEvent.click(screen.getByRole("button", { name: /Finalizar e Gerar/ }))

    expect(gerar).toHaveBeenCalledWith(false, { ato: { citacao: "Portaria nº 77/2026" } })
  })

  it("no Edital, o decreto vem do acervo de normas", async () => {
    servidor.use(
      http.get(`${urlDaApi}/regulations`, () =>
        HttpResponse.json([
          {
            id: "n-dec",
            kind: "DECREE",
            kindLabel: "Decreto",
            number: "10.210",
            publishedOn: "2025-03-05",
            title: "Regulamenta a Lei 14.133/21",
            status: "IN_FORCE",
            currentFile: {
              version: 1,
              fileName: "d.pdf",
              mediaType: "application/pdf",
              byteSize: 1,
              sha256: "a".repeat(64),
              textAvailable: true,
              textCharacters: 1,
              uploadedAt: "2026-10-01T00:00:00Z",
              current: true,
            },
            updatedAt: "2026-10-01T00:00:00Z",
            version: 0,
          },
          {
            id: "n-acordao",
            kind: "JURISPRUDENCE",
            kindLabel: "Jurisprudência",
            number: "Acórdão 1.234/2024-TCU-Plenário",
            publishedOn: "2024-06-19",
            title: "Pesquisa de preços",
            status: "IN_FORCE",
            currentFile: {
              version: 1,
              fileName: "a.pdf",
              mediaType: "application/pdf",
              byteSize: 1,
              sha256: "b".repeat(64),
              textAvailable: true,
              textCharacters: 1,
              uploadedAt: "2026-10-01T00:00:00Z",
              current: true,
            },
            updatedAt: "2026-10-01T00:00:00Z",
            version: 0,
          },
        ]),
      ),
    )
    const gerar = renderizarDo("Edital")

    await userEvent.click(await screen.findByRole("button", { name: "Decreto" }))
    await screen.findByRole("option", { name: "Decreto nº 10.210, de 05/03/2025: Regulamenta a Lei 14.133/21" })
    // Acórdão orienta, mas não é o decreto do órgão (ADR-097 do back-end).
    expect(screen.queryByRole("option", { name: /Acórdão 1.234\/2024/ })).not.toBeInTheDocument()
    await userEvent.click(
      screen.getByRole("option", { name: "Decreto nº 10.210, de 05/03/2025: Regulamenta a Lei 14.133/21" }),
    )
    await userEvent.click(screen.getByRole("button", { name: /Finalizar e Gerar/ }))

    expect(gerar).toHaveBeenCalledWith(false, { ato: { normaId: "n-dec" } })
  })

  it("outro servidor do órgão é escolhido na lista, e vai pelo id", async () => {
    servidor.use(
      http.get(`${urlDaApi}/staff`, () =>
        HttpResponse.json([
          { id: "u-ana", name: "Ana Souza", jobTitle: "Analista", registrationNumber: "0042", cpf: "***.533.447-**" },
          { id: "u-jose", name: "José Pereira", cpf: "***.982.247-**" },
        ]),
      ),
    )
    const gerar = renderizarDo("TR")

    await userEvent.click(await screen.findByRole("button", { name: /Servidor do Órgão/ }))
    // Sem escolher, não gera — e diz o que falta.
    await userEvent.click(screen.getByRole("button", { name: /Finalizar e Gerar/ }))
    expect(await screen.findByText("Escolha o servidor que elaborou.")).toBeInTheDocument()
    expect(gerar).not.toHaveBeenCalled()

    expect(await screen.findByRole("option", { name: /Ana Souza/ })).toHaveTextContent("Analista · Matrícula 0042")
    await userEvent.type(screen.getByRole("textbox", { name: "Buscar servidor do órgão" }), "jose")
    expect(screen.queryByRole("option", { name: /Ana Souza/ })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole("option", { name: /José Pereira/ }))

    // Escolhido, aparece como vai sair no documento.
    expect(screen.getByDisplayValue("José Pereira")).toBeDisabled()
    expect(screen.getByDisplayValue("***.982.247-**")).toBeDisabled()
    await userEvent.click(screen.getByRole("button", { name: /Finalizar e Gerar/ }))
    expect(gerar).toHaveBeenCalledWith(false, { responsavel: { servidorId: "u-jose" } })

    // Trocar volta à lista.
    await userEvent.click(screen.getByRole("button", { name: "Trocar Servidor" }))
    expect(screen.getByRole("textbox", { name: "Buscar servidor do órgão" })).toBeInTheDocument()
  })

  it("busca sem resultado diz isso, e órgão sem colegas aponta a pessoa externa", async () => {
    servidor.use(http.get(`${urlDaApi}/staff`, () => HttpResponse.json([])))
    renderizarDo("TR")

    await userEvent.click(await screen.findByRole("button", { name: /Servidor do Órgão/ }))
    expect(await screen.findByText(/Nenhum outro servidor com CPF cadastrado\./)).toBeInTheDocument()
    await userEvent.type(screen.getByRole("textbox", { name: "Buscar servidor do órgão" }), "Carlos")
    expect(screen.getByText("Nenhum servidor encontrado com essa busca.")).toBeInTheDocument()
  })

  it("a falha ao carregar os servidores oferece tentar de novo", async () => {
    servidor.use(http.get(`${urlDaApi}/staff`, () => HttpResponse.json({}, { status: 500 })))
    renderizarDo("TR")

    await userEvent.click(await screen.findByRole("button", { name: /Servidor do Órgão/ }))
    expect(await screen.findByText("Não foi possível carregar os servidores.")).toBeInTheDocument()
    servidor.use(http.get(`${urlDaApi}/staff`, () => HttpResponse.json([])))
    await userEvent.click(screen.getByRole("button", { name: "Tentar Novamente" }))
    expect(await screen.findByText(/Nenhum outro servidor com CPF cadastrado\./)).toBeInTheDocument()
  })

  it("mostra quem ficou salvo na última versão gerada", async () => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/documents/:tipo/versions`, () =>
        HttpResponse.json([
          {
            version: 2,
            note: "Regeração",
            generatedAt: "2026-10-10T12:00:00Z",
            contentHash: "a".repeat(64),
            preparedBy: { name: "Ana Souza", cpf: "***.533.447-**" },
            legalActCitation: null,
            body: [],
          },
        ]),
      ),
    )
    renderizarDo("TR")

    expect(await screen.findByText(/Na versão 2 gerada/)).toHaveTextContent("Na versão 2 gerada: Ana Souza · CPF ***.533.447-**")
  })
})

describe("o retificado fora (ADR-117 do back-end)", () => {
  it("depois da primeira versão, leva à tela que recebe o arquivo retificado fora", async () => {
    renderizarEtapa([secao("1", true, "Completo", "Necessidade descrita.")], true)
    expect(await screen.findByRole("link", { name: "Envie o arquivo" })).toHaveAttribute(
      "href",
      `/processos/retificado-fora?id=${PROCESSO}&tipo=etp`,
    )
    expect(screen.getByText(/e ele vira a v3 depois da conferência/)).toBeInTheDocument()
  })

  it("antes da primeira versão, não aparece", async () => {
    renderizarEtapa([secao("1", true, "Completo", "Necessidade descrita.")])
    await screen.findByRole("button", { name: /Finalizar e Gerar/ })
    expect(screen.queryByRole("link", { name: "Envie o arquivo" })).not.toBeInTheDocument()
  })
})

describe("etapa final da Cotação: a conferência da pesquisa de preços (§172)", () => {
  const completas = [secao("1", true, "Completo", "Fontes."), secao("5", true, "Completo", "Preço de referência.")]
  const SEM_METODO = achadoApi({
    rule: "NO_METHOD",
    level: "BLOCK",
    element: "V",
    itemId: null,
    item: null,
    message: "Declare a forma de cálculo da estimativa: média, mediana ou menor preço.",
  })

  // A Cotação pergunta pelo ato normativo da designação, e a lista vem das normas do órgão.
  beforeEach(() => servidor.use(http.get(`${urlDaApi}/regulations`, () => HttpResponse.json([]))))

  function comVersaoZeroVigente() {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/documents/:tipo/version-zero`, () =>
        HttpResponse.json({
          revision: 1,
          pieceNumber: "9",
          choiceRequired: false,
          incorporationBlockedReason: null,
          differences: [],
          errataAvailable: true,
          pagesAvailable: true,
        }),
      ),
    )
  }

  it("com a pesquisa conferida, mostra os oito elementos e gera", async () => {
    const { gerar } = renderizarEtapa(completas, false, {}, "Cotação")

    const quadro = within(await screen.findByRole("region", { name: "Conferência da Pesquisa de Preços" }))
    expect(quadro.getByText(/IN SEGES\/ME nº 65\/2021 · mínimo de 3 preços por item/)).toBeInTheDocument()
    expect(quadro.getAllByRole("listitem")).toHaveLength(8)
    expect(quadro.getAllByText("Conferido")).toHaveLength(7)
    // O elemento VIII só existe com pesquisa direta com fornecedores.
    expect(quadro.getByText("VIII. Escolha dos fornecedores na pesquisa direta").closest("li")).toHaveTextContent(
      "Não se aplica",
    )
    expect(quadro.queryByText(/Para gerar a versão final/)).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole("button", { name: "Finalizar e Gerar Cotação" }))
    expect(gerar).toHaveBeenCalledWith(false, {})
  })

  it("com pendência, o botão trava e diz o que falta, na tela e para o leitor de tela", async () => {
    comConferenciaDaPesquisa(
      conferenciaComAchadosApi([SEM_METODO, achadoApi()], { elements: elementosApi(["V", "VI"]), approvalLine: true }),
    )
    const { gerar } = renderizarEtapa(completas, false, {}, "Cotação")

    const quadro = within(await screen.findByRole("region", { name: "Conferência da Pesquisa de Preços" }))
    expect(quadro.getAllByText("Pendente")).toHaveLength(2)
    expect(quadro.getByText("V. Método estatístico").closest("li")).toHaveTextContent("Pendente")
    const pendencias = quadro.getByText("Para gerar a versão final, resolva nas seções da Cotação:").parentElement
    expect(pendencias).toHaveTextContent("Declare a forma de cálculo da estimativa: média, mediana ou menor preço.")
    expect(pendencias).toHaveTextContent("Papel A4: 2 preços considerados; a norma pede ao menos 3.")
    expect(quadro.getByText(/Item abaixo do mínimo pede aprovação da autoridade: a Análise Crítica sai com a linha "De acordo" para assinar\./)).toBeInTheDocument()

    const botao = screen.getByRole("button", { name: "Finalizar e Gerar Cotação" })
    expect(botao).toBeDisabled()
    expect(botao).toHaveAccessibleDescription(
      "Falta resolver a Conferência da Pesquisa de Preços.",
    )
    await userEvent.click(botao)
    expect(gerar).not.toHaveBeenCalled()
  })

  it("a seção obrigatória em branco é dita antes da pendência da pesquisa", async () => {
    comConferenciaDaPesquisa(conferenciaComAchadosApi([SEM_METODO]))
    renderizarEtapa([secao("1", true, "Não iniciado")], false, {}, "Cotação")

    await screen.findByRole("region", { name: "Conferência da Pesquisa de Preços" })
    expect(screen.getByRole("button", { name: "Finalizar e Gerar Cotação" })).toHaveAccessibleDescription(
      "Faltam seções obrigatórias: Seção 1.",
    )
  })

  it("a versão nova da Cotação também espera a pesquisa conferida", async () => {
    comConferenciaDaPesquisa(conferenciaComAchadosApi([SEM_METODO]))
    renderizarEtapa(completas, true, {}, "Cotação")

    await screen.findByRole("region", { name: "Conferência da Pesquisa de Preços" })
    await userEvent.click(screen.getByText("Regeração"))
    const botao = screen.getByRole("button", { name: /Regerar Cotação/ })
    expect(botao).toBeDisabled()
    expect(botao).toHaveAccessibleDescription(
      "Falta resolver a Conferência da Pesquisa de Preços.",
    )
  })

  it("a Cotação feita fora não passa pela conferência: os preços dela não estão na plataforma", async () => {
    comVersaoZeroVigente()
    comConferenciaDaPesquisa(conferenciaComAchadosApi([SEM_METODO]))
    renderizarEtapa(completas, false, {}, "Cotação")

    await vi.waitFor(() => expect(screen.getByRole("button", { name: "Finalizar e Gerar Cotação" })).toBeEnabled())
    expect(screen.queryByRole("region", { name: "Conferência da Pesquisa de Preços" })).not.toBeInTheDocument()
  })

  it("sem a conferência, avisa e deixa gerar: quem confere é o servidor", async () => {
    comConferenciaDaPesquisaEmErro()
    const { gerar } = renderizarEtapa(completas, false, {}, "Cotação")

    expect(
      await screen.findByText("Não foi possível conferir a pesquisa de preços agora. Ela é conferida ao gerar."),
    ).toBeInTheDocument()
    await vi.waitFor(() => expect(screen.getByRole("button", { name: "Finalizar e Gerar Cotação" })).toBeEnabled())
    await userEvent.click(screen.getByRole("button", { name: "Finalizar e Gerar Cotação" }))
    expect(gerar).toHaveBeenCalledWith(false, {})
  })

  it("os outros documentos não consultam a conferência nem mostram o quadro", async () => {
    let consultas = 0
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/price-research/compliance`, () => {
        consultas += 1
        return HttpResponse.json(conferenciaApi())
      }),
    )
    renderizarEtapa(completas)

    await vi.waitFor(() => expect(screen.getByRole("button", { name: /Finalizar e Gerar/ })).toBeEnabled())
    expect(screen.queryByRole("region", { name: "Conferência da Pesquisa de Preços" })).not.toBeInTheDocument()
    expect(consultas).toBe(0)
  })
})

describe("o anexo dos comprovantes na prévia da Cotação (§173)", () => {
  const ANEXO = {
    id: "ANEXO_COMPROVANTES",
    titulo: "Anexo: Comprovantes dos Preços",
    texto: "Item: Papel A4\n1. PNCP: R$ 24,00, resultado de 20/10/2026.",
    dispensada: false,
    numero: "",
  }
  const etapa = (anexos?: (typeof ANEXO)[]) => (
    <EtapaFinal
      processoId={PROCESSO}
      tipo="Cotação"
      secoes={[secao("1", true, "Completo", "Objeto da pesquisa.")]}
      jaGerado={false}
      {...(anexos ? { anexos } : {})}
      pendente={false}
      onGerar={vi.fn()}
      onVisualizar={vi.fn()}
    />
  )

  it("o anexo que o servidor acrescenta sai depois da última seção, sem número antes do título", async () => {
    renderizar(etapa([ANEXO]))

    const titulo = await screen.findByText("Anexo: Comprovantes dos Preços")
    expect(screen.getByText(/1\. PNCP: R\$ 24,00, resultado de 20\/10\/2026\./)).toBeInTheDocument()
    // O código do bloco não é número de seção: não aparece na tela.
    expect(screen.queryByText(/ANEXO_COMPROVANTES/)).not.toBeInTheDocument()
    const secaoDoTexto = screen.getByText("Objeto da pesquisa.")
    expect(secaoDoTexto.compareDocumentPosition(titulo) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it("o anexo da pesquisa direta vem antes do dos comprovantes (§174)", async () => {
    renderizar(etapa([{ ...ANEXO, id: "ANEXO_PESQUISA_DIRETA", titulo: "Anexo: Pesquisa Direta com Fornecedores", texto: "Pedido nº 1." }, ANEXO]))

    const direta = await screen.findByText("Anexo: Pesquisa Direta com Fornecedores")
    const comprovantes = screen.getByText("Anexo: Comprovantes dos Preços")
    expect(direta.compareDocumentPosition(comprovantes) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.queryByText(/ANEXO_PESQUISA_DIRETA/)).not.toBeInTheDocument()
  })

  it("sem anexo, a prévia é só a das seções", async () => {
    renderizar(etapa())

    expect(await screen.findByText("Objeto da pesquisa.")).toBeInTheDocument()
    expect(screen.queryByText("Anexo: Comprovantes dos Preços")).not.toBeInTheDocument()
  })
})

describe("a minuta da Ata na etapa final do Edital (§199)", () => {
  it("no registro de preços, a dica aparece e a geração segue", async () => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/contracting-contexts`, () =>
        HttpResponse.json({
          catalogVersion: "2026-11",
          contexts: [
            { code: "REGISTRO_DE_PRECOS", title: "Registro de preços", description: "", confirmed: true, topics: [] },
          ],
        }),
      ),
    )
    renderizar(
      <EtapaFinal
        processoId={PROCESSO}
        tipo="Edital"
        secoes={[secao("1", true, "Completo", "Objeto.")]}
        jaGerado={false}
        pendente={false}
        onGerar={vi.fn()}
        onVisualizar={vi.fn()}
      />,
    )
    expect(await screen.findByText(/anexe à parte a minuta da Ata/)).toBeInTheDocument()
    await vi.waitFor(() => expect(screen.getByRole("button", { name: /Finalizar e Gerar/ })).toBeEnabled())
  })
})
