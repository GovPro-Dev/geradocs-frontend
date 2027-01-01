import { HttpResponse, http } from "msw"
import type { ReactElement } from "react"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { AvisosDeCoerencia, AvisosDoTexto } from "@/components/documentos/avisos-do-texto"
import { AvisosDeNorma } from "@/components/documentos/avisos-de-norma"
import { CaminhosDaSecao } from "@/components/documentos/caminhos-da-secao"
import { CampoDaSecao } from "@/components/documentos/campo-da-secao"
import { DispensaDeSecao } from "@/components/documentos/dispensa-de-secao"
import { AvisoDaMemoria } from "@/components/documentos/estimativa-do-processo"
import { LeituraDoDocumento } from "@/components/documentos/etapa-final"
import { CampoDeJustificativa } from "@/components/documentos/justificativa-da-minuta"
import { MudancasNasOrigens } from "@/components/documentos/origens-da-secao"
import { PainelAlternativasMercado } from "@/components/documentos/painel-alternativas-mercado"
import { PainelDotacao } from "@/components/documentos/painel-dotacao"
import { PainelPca } from "@/components/documentos/painel-pca"
import { ConferenciaDoProcesso } from "@/components/processos/conferencia-do-processo"
import { ConciliacaoDeValores } from "@/components/processos/conciliacao-de-valores"
import { DfdsDoProcesso } from "@/components/processos/dfds-do-processo"
import { DotacoesDoProcesso } from "@/components/processos/dotacoes-do-processo"
import { ItensDaDemanda } from "@/components/processos/itens-da-demanda"
import { SomenteLeitura } from "@/components/shared/somente-leitura"
import { guardarPendencias } from "@/lib/navegador/pendencias-da-incorporacao"
import { comDivergencias, divergenciaApi } from "@/lib/teste/conferencia"
import { achadoApi, comConferenciaDaPesquisa, conferenciaComAchadosApi, elementosApi } from "@/lib/teste/conferencia-da-pesquisa"
import { processoApi } from "@/lib/teste/fixtures-api"
import { urlDaApi } from "@/lib/teste/handlers"
import { comPrecoDeReferencia, referenciaApi } from "@/lib/teste/preco-de-referencia"
import { origemDaSecao } from "@/lib/teste/reaproveitamento"
import { renderizar, screen, userEvent, waitFor, within } from "@/lib/teste/renderizar"
import { servidor } from "@/lib/teste/servidor-msw"
import type { SecaoDocumento } from "@/lib/types"

vi.mock("@/components/shared/providers", () => ({ useToast: () => vi.fn() }))

/**
 * O processo encerrado em leitura (decisão 183): o servidor da API recusa toda escrita, e a tela não oferece o que
 * ele recusaria. O que já foi informado segue à vista, e baixar continua.
 */
const PROCESSO = processoApi.id
const BASE = `${urlDaApi}/procurement-processes/:id`
const emLeitura = (ui: ReactElement) => renderizar(<SomenteLeitura value>{ui}</SomenteLeitura>)
const rotulos = () => screen.queryAllByRole("button").map((botao) => botao.getAttribute("aria-label") ?? botao.textContent)
const semCampo = () => expect(screen.queryByRole("textbox")).not.toBeInTheDocument()
const rascunho = (chave: string, valores: object) =>
  window.sessionStorage.setItem(`geradocs:rascunho:${chave}`, JSON.stringify({ base: "{}", valores }))

const secao = (muda: Partial<SecaoDocumento> = {}): SecaoDocumento => ({
  id: "4", titulo: "Seção", status: "Completo", obrigatoria: false, origem: "catalogo", conteudo: "O texto.", ...muda,
})
const PAPEL = { description: "Papel A4", unit: "RESMA", quantity: 100, specification: null, unitPrice: 25 }
const DFD = {
  id: "d-1", fileName: "DFD 003/2026", departmentId: "s-1", departmentName: "Secretaria de Educação",
  submittedAt: "2026-03-10T12:00:00Z", items: [PAPEL],
  file: { fileName: "dfd.pdf", mediaType: "application/pdf", byteSize: 2048, sha256: "a".repeat(64) },
}
const DOTACAO = {
  id: "b-1", budgetUnit: "02.01", workProgram: "12.361.0004.2.045", expenseNature: "3.3.90.30.00",
  resourceSource: "1.500.1001", ledgerCode: null, fiscalYear: 2026, amount: 850000, registeredAt: "2026-08-28T12:00:00Z",
}

beforeEach(() => {
  window.sessionStorage.clear()
  window.localStorage.clear()
  servidor.use(
    http.get(`${BASE}/dfds`, () => HttpResponse.json([DFD])),
    http.get(`${BASE}/budget-appropriations`, () => HttpResponse.json([DOTACAO])),
    http.get(`${BASE}/demand-consolidation`, () => HttpResponse.json({ items: [], pricedItems: [], incongruences: [] })),
  )
})

describe("a capa do processo encerrado", () => {
  it("os DFDs: só baixar e ver as versões, e o rascunho não abre formulário", async () => {
    guardarPendencias(PROCESSO, { DFD: { nomes: ["dfd-saude.pdf"] } })
    rascunho(`dfd-novo:${PROCESSO}`, { secretaria: "", identificacao: "DFD 9", dataPrevista: "", problema: "" })
    rascunho("dfd:d-1:problema", { texto: "Digitado." })
    rascunho("dfd:d-1:data", { data: "2026-12-30" })
    emLeitura(<DfdsDoProcesso processoId={PROCESSO} />)
    expect(await screen.findByText("DFD 003/2026")).toBeInTheDocument()
    semCampo()
    expect(rotulos()).toEqual([expect.stringMatching(/Baixar/), "Versões"])
    expect(screen.getByText("Não informada.")).toBeInTheDocument()
    expect(screen.getByText("Não subiu na incorporação: dfd-saude.pdf.")).toBeInTheDocument()
  })

  it("os itens e as dotações: a tabela, sem ação e sem formulário pelo rascunho", async () => {
    rascunho(`item-novo:${PROCESSO}`, {})
    rascunho(`dotacao-nova:${PROCESSO}`, {})
    rascunho("dotacao:b-1", {})
    emLeitura(
      <>
        <ItensDaDemanda processoId={PROCESSO} />
        <DotacoesDoProcesso processoId={PROCESSO} valorEstimado={1000000} />
      </>,
    )
    expect(await screen.findByText("Papel A4")).toBeInTheDocument()
    expect(await screen.findByText("12.361.0004.2.045")).toBeInTheDocument()
    semCampo()
    expect(rotulos()).toEqual([])
  })

  it("sem DFD, não manda registrar", async () => {
    servidor.use(http.get(`${BASE}/dfds`, () => HttpResponse.json([])))
    emLeitura(<ItensDaDemanda processoId={PROCESSO} />)
    expect(await screen.findByText("Nenhum item cadastrado.")).toBeInTheDocument()
  })

  it("os valores: a diferença aparece, sem adotar", async () => {
    comPrecoDeReferencia(referenciaApi())
    emLeitura(<ConciliacaoDeValores processoId={PROCESSO} valorDeclarado={1} />)
    expect(await screen.findByText(/O valor declarado difere/)).toBeInTheDocument()
    expect(rotulos()).toEqual(["Ver Composição"])
  })

  it("a conferência: diz o que cada documento traz, sem justificar", async () => {
    comDivergencias([divergenciaApi()])
    emLeitura(<ConferenciaDoProcesso processoId={PROCESSO} />)
    await userEvent.click(await screen.findByRole("button", { name: "Ver" }))
    expect(screen.queryByText(/Corrija o texto/)).not.toBeInTheDocument()
    expect(screen.getByText("Sem justificativa registrada.")).toBeInTheDocument()
    semCampo()
    expect(screen.queryByRole("button", { name: /Justificativa/ })).not.toBeInTheDocument()
  })
})

describe("o editor do processo encerrado", () => {
  it("o texto da seção vira leitura, com as tabelas desenhadas; em branco, diz isso", () => {
    const { unmount } = emLeitura(
      <CampoDaSecao texto={"O texto.\nItem | Total\nPapel | 10"} onChange={vi.fn()} rows={6} ariaLabel="Seção" />,
    )
    expect(screen.getByRole("region", { name: "Seção" })).toHaveTextContent("O texto.")
    expect(screen.getByRole("table")).toBeInTheDocument()
    semCampo()
    expect(rotulos()).toEqual([])
    unmount()
    emLeitura(<CampoDaSecao texto=" " onChange={vi.fn()} rows={6} ariaLabel="Seção" />)
    expect(screen.getByText("Seção sem texto.")).toBeInTheDocument()
  })

  it("fora da leitura, o campo e as tabelas seguem como eram", async () => {
    const mudar = vi.fn()
    renderizar(<CampoDaSecao texto="" onChange={mudar} rows={6} ariaLabel="Seção" placeholder="Preencha..." />)
    await userEvent.type(screen.getByRole("textbox", { name: "Seção" }), "a")
    expect(mudar).toHaveBeenCalledWith("a")
    expect(screen.getByRole("button", { name: "Inserir tabela" })).toBeInTheDocument()
  })

  it("a IA e o preenchimento somem", () => {
    servidor.use(http.get(`${urlDaApi}/ai/status`, () => HttpResponse.json({ available: true })))
    const { container } = emLeitura(<CaminhosDaSecao gerando={false} onGerarComIa={vi.fn()} texto="a" setTexto={vi.fn()} />)
    expect(container).toBeEmptyDOMElement()
  })

  it("a dispensa: a justificativa registrada fica à vista, e a que falta não é pedida", () => {
    const props = { processoId: PROCESSO, pendente: false, onDispensar: vi.fn(), onDesfazer: vi.fn() }
    const { container, unmount } = emLeitura(<DispensaDeSecao {...props} secao={secao({ conteudo: "" })} />)
    expect(container).toBeEmptyDOMElement()
    unmount()
    rascunho(`dispensa:${PROCESSO}:ETP:4`, { justificativa: "Outra" })
    emLeitura(<DispensaDeSecao {...props} secao={secao({ conteudo: "", justificativaDispensa: "Item único." })} />)
    expect(screen.getByText(/Item único\./)).toBeInTheDocument()
    semCampo()
    expect(rotulos()).toEqual([])
  })

  it("a justificativa salva é lida mesmo com rascunho na aba", () => {
    rascunho("j", { texto: "Digitado." })
    emLeitura(<CampoDeJustificativa chave="j" rotulo="Justificativa" salvo="A registrada." pendente={false} onSalvar={vi.fn()} />)
    expect(screen.getByText("A registrada.")).toBeInTheDocument()
    semCampo()
    expect(rotulos()).toEqual([])
  })

  it("os avisos do texto, de coerência, de norma e das origens informam, sem ação que grava", () => {
    const trecho = { codigo: "4", titulo: "Seção" }
    emLeitura(
      <>
        <AvisosDoTexto
          processoId={PROCESSO}
          tipo="ETP"
          avisos={[{ chave: "k", tipo: "PENDING", tipoRotulo: "Pendência", frase: "[a definir]", secao: trecho, vaiAoPainel: true } as never]}
        />
        <AvisosDeCoerencia
          processoId={PROCESSO}
          tipo="ETP"
          avisos={[{ id: "c", dadoRotulo: "modalidade", antes: "Pregão", depois: "Dispensa", frase: "por pregão", secao: trecho, origem: { tipo: "cadastro" } } as never]}
        />
        <AvisosDeNorma
          processoId={PROCESSO}
          tipo="ETP"
          onRetificar={vi.fn()}
          secao={secao({
            avisosDeNorma: [{ id: "n", origem: "lei", norma: "Lei 14.133/2021", dispositivo: "Art. 75, II", mudanca: "ALTERED", antes: "a", depois: "b" } as never],
          })}
        />
        <MudancasNasOrigens
          processoId={PROCESSO}
          tipo="TR"
          origens={[origemDaSecao({ texto: "Agora", textoTrazido: "Antes", mudou: true })]}
          onTrazer={vi.fn()}
        />
      </>,
    )
    expect(screen.getByText(/A origem mudou/)).toBeInTheDocument()
    expect(rotulos()).toEqual(["Comparar Redações", "Ver a Mudança"])
  })

  it("o aviso da memória não oferece mudar o texto", () => {
    const { container } = emLeitura(
      <AvisoDaMemoria rascunho="Memória." setRascunho={vi.fn()} estimativa={{ metodo: "media" }} comPesquisa />,
    )
    expect(container).toBeEmptyDOMElement()
  })

  it("o PCA e a dotação: o que foi conferido, sem informar item nem mandar declarar", async () => {
    rascunho(`pca:${PROCESSO}:Papel A4`, { codigo: "1", nota: "" })
    servidor.use(
      http.get(BASE, () => HttpResponse.json(processoApi)),
      http.get(`${BASE}/budget-appropriations`, () => HttpResponse.json([])),
      http.get(`${BASE}/pca`, () =>
        HttpResponse.json({ plan: null, exerciseYear: 2026, foreseen: false, citable: false, findings: [{ demand: "Papel A4", foreseen: false }] }),
      ),
    )
    const props = {
      secao: secao(), processoId: PROCESSO, rascunho: "O texto.", setRascunho: vi.fn(), gerando: false, onGerarComIa: vi.fn(),
    }
    emLeitura(
      <>
        <PainelPca {...props} />
        <PainelDotacao {...props} />
      </>,
    )
    expect(await screen.findByText("Não encontrado no plano.")).toBeInTheDocument()
    expect(await screen.findByText(/Nenhuma dotação declarada/)).toBeInTheDocument()
    expect(screen.getByText(/Nenhum PCA de 2026 anexado/)).toBeInTheDocument()
    semCampo()
    expect(rotulos()).toEqual([])
    expect(screen.queryByRole("link")).not.toBeInTheDocument()
  })

  it("as alternativas de mercado: a solução e o que se cota, sem ação", async () => {
    rascunho(`alternativas:${PROCESSO}`, { nome: "Locação" })
    rascunho("alternativa:a1", { nome: "Compra 2" })
    rascunho("itens-da-solucao:a1", { linhas: [] })
    const alternativa = (id: string, name: string, selected: boolean) => ({ id, name, description: name, selected, items: [] })
    servidor.use(
      http.get(BASE, () => HttpResponse.json({ ...processoApi, status: "CLOSED", closedAt: "2026-12-20T12:00:00Z" })),
      http.get(`${BASE}/market-alternatives`, () => HttpResponse.json([alternativa("a1", "Compra", true), alternativa("a2", "Locação", false)])),
      http.get(`${BASE}/alternative-sources`, () => HttpResponse.json([])),
    )
    emLeitura(<PainelAlternativasMercado processoId={PROCESSO} />)
    expect(await screen.findByText("Os itens dos DFDs.")).toBeInTheDocument()
    await waitFor(() => expect(rotulos()).toEqual([]))
    semCampo()
    expect(screen.queryByText(/Registre só soluções e fontes pesquisadas: elas embasam o rascunho da IA\./)).not.toBeInTheDocument()
  })

  it("a última etapa mostra o documento, sem gerar", async () => {
    const ver = vi.fn()
    const props = { processoId: PROCESSO, tipo: "ETP" as const, secoes: [secao()], onVisualizar: ver }
    const { unmount } = emLeitura(<LeituraDoDocumento {...props} jaGerado />)
    expect(screen.getByText("O texto.")).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Visualizar Documento" }))
    expect(ver).toHaveBeenCalledOnce()
    unmount()
    emLeitura(<LeituraDoDocumento {...props} jaGerado={false} />)
    expect(screen.queryByRole("button", { name: "Visualizar Documento" })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: /Gerar/ })).not.toBeInTheDocument()
  })

  it("a última etapa guarda o que só informa: os avisos do texto, a conferência da pesquisa e os anexos", async () => {
    comConferenciaDaPesquisa(
      conferenciaComAchadosApi([achadoApi({ rule: "NO_METHOD", itemId: null, item: null, message: "Falta a forma de cálculo." })], {
        elements: elementosApi(["V"]),
      }),
    )
    servidor.use(
      http.get(`${BASE}/documents/:tipo/warnings`, () =>
        HttpResponse.json({
          warnings: [{
            key: "4:INTERNAL_PENDING:a", kind: "INTERNAL_PENDING", kindLabel: "Pendência interna", pending: true,
            sectionCode: "4", sectionTitle: "Seção", start: 0, end: 8, subject: "verificar", sentence: "Verificar.",
          }],
          coherence: [],
        }),
      ),
    )
    const props = { processoId: PROCESSO, secoes: [secao()], jaGerado: false, onVisualizar: vi.fn() }
    const { unmount } = emLeitura(<LeituraDoDocumento {...props} tipo="Cotação" />)
    const pesquisa = within(await screen.findByRole("region", { name: "Conferência da Pesquisa de Preços" }))
    expect(pesquisa.getByText("Pendente")).toBeInTheDocument()
    expect(pesquisa.getByText("Falta a forma de cálculo.")).toBeInTheDocument()
    expect(pesquisa.queryByText(/resolva nas seções/)).not.toBeInTheDocument()
    expect(await screen.findByText(/O Que Conferir no Documento \(1\)/)).toBeInTheDocument()
    expect(rotulos()).toEqual([])
    unmount()

    emLeitura(<LeituraDoDocumento {...props} tipo="Edital" />)
    expect(await screen.findByText(/Fora do arquivo por ainda não ter versão gerada/)).toBeInTheDocument()
  })

  it("a última etapa diz quando a conferência e os avisos não chegam, sem falar em gerar", async () => {
    servidor.use(
      http.get(`${BASE}/price-research/compliance`, () => HttpResponse.json({}, { status: 500 })),
      http.get(`${BASE}/documents/:tipo/warnings`, () => HttpResponse.json({}, { status: 500 })),
    )
    emLeitura(
      <LeituraDoDocumento processoId={PROCESSO} tipo="Cotação" secoes={[secao()]} jaGerado={false} onVisualizar={vi.fn()} />,
    )
    expect(await screen.findByText("Não foi possível ler a conferência da pesquisa de preços. Recarregue a página.")).toBeInTheDocument()
    expect(await screen.findByText("Não foi possível ler os avisos do texto. Recarregue a página.")).toBeInTheDocument()
  })
})
