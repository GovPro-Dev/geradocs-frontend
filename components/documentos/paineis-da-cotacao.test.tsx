import type { QueryClient } from "@tanstack/react-query";
import { HttpResponse, http } from "msw";
import { describe, expect, it, vi } from "vitest";

import { NavegacaoDaPesquisa } from "@/components/documentos/atalhos-da-pesquisa";
import {
  PainelDaAnaliseCritica,
  PainelDasColetas,
  PainelDasFontes,
  PainelDoPrecoDeReferencia,
} from "@/components/documentos/paineis-da-cotacao";
import { Providers } from "@/components/shared/providers";
import { chaves } from "@/lib/api/hooks";
import { consultarPrecoDeReferencia } from "@/lib/api/procurement-client";
import { secoesPorTipoBase } from "@/lib/documentos";
import {
  achadoApi,
  comConferenciaDaPesquisa,
  comConferenciaDaPesquisaEmErro,
  conferenciaApi,
  conferenciaComAchadosApi,
  normaQueValeApi,
} from "@/lib/teste/conferencia-da-pesquisa";
import { comEstimativaQueGrava } from "@/lib/teste/estimativa";
import { problema, processoApi } from "@/lib/teste/fixtures-api";
import { urlDaApi } from "@/lib/teste/handlers";
import {
  comPrecoDeReferencia,
  itemDaReferenciaApi,
  referenciaApi,
  referenciaSemMetodoApi,
} from "@/lib/teste/preco-de-referencia";
import {
  cleanup,
  clienteDeConsultas,
  fireEvent,
  render,
  renderizar,
  renderizarCom,
  screen,
  userEvent,
  waitFor,
  within,
} from "@/lib/teste/renderizar";
import { comPedidosDeCotacao, enviadoApi, pedidoApi, ROTA_DOS_PEDIDOS } from "@/lib/teste/pesquisa-direta";
import { servidor } from "@/lib/teste/servidor-msw";

/**
 * As quatro seções da Cotação que dependem da pesquisa de preços.
 *
 * <p>A pesquisa é uma só — a série coletada —, e as quatro leem dela. O que se
 * cobra aqui é isso e a fronteira do Art. 6º, § 3º: a plataforma aponta o preço
 * que destoa e <b>não o descarta</b>, porque o critério precisa ser fundamentado
 * e descrito por quem responde pelos autos.
 *
 * <p>Desde a decisão 166, o tipo da fonte, o preço desconsiderado e o preço de
 * referência vêm do servidor da API: a tela mostra o que ele mandou, sem deduzir
 * o inciso do texto da fonte e sem refazer a conta do total.
 */
const PROCESSO = "3f2b1a00-1111-4222-8333-444455556666";

const PAINEL = "Painel de Preços do Governo Federal (Compras.gov.br)";
const SIMILARES = "Contratações similares da Administração Pública, em execução ou concluídas no último ano";
const MIDIA = "Pesquisa publicada em mídia especializada ou em sítio eletrônico especializado";
const FORNECEDORES = "Pesquisa direta com no mínimo três fornecedores, mediante solicitação formal";
const NOTAS = "Base nacional de notas fiscais eletrônicas";

/** O tipo que o servidor da API dá a cada fonte (ADR-145 do back-end); a que ele não reconhece é OTHER. */
const TIPO_NO_SERVIDOR: Record<string, string> = {
  [PAINEL]: "OFFICIAL_SYSTEM",
  [SIMILARES]: "SIMILAR_CONTRACT",
  [MIDIA]: "PUBLISHED_REFERENCE",
  [FORNECEDORES]: "DIRECT_SUPPLIER",
  [NOTAS]: "INVOICE_BASE",
};

/**
 * A frase do servidor da API para toda alteração de preço em processo encerrado. É também a da
 * tela quando o processo reabre.
 */
const PROCESSO_ENCERRADO = "O processo está encerrado. Reabra-o para alterar a pesquisa de preços.";

/** O link do aviso do encerrado, só quando o processo reabre: leva aonde fica "Reabrir Processo". */
const ABRIR_O_PROCESSO = "Abrir o Processo";

/** As duas etiquetas do total: completo e parcial, pelo completo que o servidor da API mandou. */
const VALOR_COMPLETO = "Embasa a estimativa do ETP e do TR";
const VALOR_PARCIAL = "Parcial: há item da demanda sem preço de referência";

/** A frase da demanda sem itens, a mesma dos painéis de quantidades e de valor. */
const SEM_ITENS_NA_DEMANDA = "Nenhum item nos DFDs. Cadastre na Demanda Consolidada.";

const FONTES_CONSULTADAS = "Fornecedores e Fontes Consultadas";
const PRECOS_COLETADOS = "Preços Coletados";
const ANALISE_CRITICA = "Análise Crítica dos Preços Obtidos";
const PRECO_DE_REFERENCIA = "Metodologia e Preço de Referência";

type ColetaApi = Record<string, unknown> & { id: string };

const coleta = (item: string, fonte: string, preco: number, extras: Record<string, unknown> = {}): ColetaApi => ({
  id: `${item}-${fonte}-${preco}`,
  itemId: `item-${item.toLowerCase().replaceAll(" ", "-")}`,
  item,
  unit: "RESMA",
  source: fonte,
  sourceKind: TIPO_NO_SERVIDOR[fonte] ?? "OTHER",
  unitPrice: preco,
  collectedAt: "2026-08-20T14:30:00Z",
  registeredAt: "2026-08-28T12:00:00Z",
  disregardedAt: null,
  disregardedReason: null,
  ...extras,
});

/** O preço que o servidor tirou do cálculo, com o motivo. */
const desconsiderado = (motivo: string) => ({
  disregardedAt: "2026-12-18T13:00:00Z",
  disregardedReason: motivo,
});

const PAPEL_NA_DEMANDA = {
  id: "item-papel-a4",
  description: "Papel A4",
  unit: "RESMA",
  total: 100,
  summable: true,
  byDepartment: [],
};

function comColetas(coletas: unknown[]) {
  servidor.use(http.get(`${urlDaApi}/procurement-processes/:id/price-quotes`, () => HttpResponse.json(coletas)));
}

/** @param cotados o que se cota, quando a solução escolhida compra outra coisa (§181) */
function comConsolidacao(itens: unknown[], cotados: unknown[] = itens) {
  servidor.use(
    http.get(`${urlDaApi}/procurement-processes/:id/demand-consolidation`, () =>
      HttpResponse.json({ items: itens, pricedItems: cotados, incongruences: [] }),
    ),
  );
}

/**
 * A série do Papel A4 como o servidor da API a devolve (decisão 166): a tela mostra estes números e
 * estas marcas, sem refazer a conta. O padrão são três preços, R$ 24,00, R$ 25,00 e R$ 26,00.
 */
const serieApi = (extras: Record<string, unknown> = {}) => ({
  count: 3,
  lowest: 24,
  highest: 26,
  mean: 25,
  median: 25,
  variationPercent: 8.3,
  shortSeries: false,
  deviatingQuoteIds: [],
  ...extras,
});

/** O preço de referência só com o Papel A4 e a série que o teste diz; `null` é o item sem preço considerado. */
const referenciaDoPapel = (serie: Record<string, unknown> | null, extras: Record<string, unknown> = {}) =>
  referenciaApi({ items: [itemDaReferenciaApi({ series: serie === null ? null : serieApi(serie), ...extras })] });

/** Uma consulta que só responde quando o teste libera. */
function presa(rota: string, resposta: object) {
  let liberar: () => void = () => {};
  const porta = new Promise<void>((fim) => (liberar = fim));
  servidor.use(
    http.get(`${urlDaApi}/procurement-processes/:id/${rota}`, async () => {
      await porta;
      return HttpResponse.json(resposta);
    }),
  );
  return () => liberar();
}

/** Uma consulta do processo que responde erro, com a mensagem do servidor. */
function comErroEm(rota: string, mensagem = "Erro interno.") {
  servidor.use(
    http.get(`${urlDaApi}/procurement-processes/:id/${rota}`, () =>
      HttpResponse.json(problema(500, mensagem), { status: 500 }),
    ),
  );
}

/**
 * A pesquisa que guarda o que foi desconsiderado: a leitura seguinte devolve o
 * preço fora do cálculo, ou de volta a ele.
 *
 * @returns os pedidos de desconsiderar e de reconsiderar, na ordem
 */
function comPesquisaQueDesconsidera(coletas: ColetaApi[]) {
  let atuais = coletas;
  const pedidos: Array<{ metodo: "PUT" | "DELETE"; coletaId: string; corpo: unknown }> = [];
  const trocar = (coletaId: string, mudanca: Record<string, unknown>) => {
    atuais = atuais.map((c) => (c.id === coletaId ? { ...c, ...mudanca } : c));
    return HttpResponse.json(atuais.find((c) => c.id === coletaId));
  };
  servidor.use(
    http.get(`${urlDaApi}/procurement-processes/:id/price-quotes`, () => HttpResponse.json(atuais)),
    http.put(
      `${urlDaApi}/procurement-processes/:id/price-quotes/:coletaId/disregard`,
      async ({ params, request }) => {
        const corpo = (await request.json()) as { reason: string };
        pedidos.push({ metodo: "PUT", coletaId: String(params.coletaId), corpo });
        return trocar(String(params.coletaId), desconsiderado(corpo.reason));
      },
    ),
    http.delete(`${urlDaApi}/procurement-processes/:id/price-quotes/:coletaId/disregard`, ({ params }) => {
      pedidos.push({ metodo: "DELETE", coletaId: String(params.coletaId), corpo: null });
      return trocar(String(params.coletaId), { disregardedAt: null, disregardedReason: null });
    }),
  );
  return pedidos;
}

/**
 * O processo encerrado, como o servidor da API o devolve. Sem `extras` é o encerrado pelo servidor
 * da prefeitura, que reabre; com a decisão da autoridade que encerra, ele não reabre.
 */
function comProcessoEncerrado(extras: Record<string, unknown> = {}) {
  servidor.use(
    http.get(`${urlDaApi}/procurement-processes/:id`, () =>
      HttpResponse.json({
        ...processoApi,
        status: "CLOSED",
        closedAt: "2026-12-18T18:00:00-03:00",
        closureNote: "Contratação concluída.",
        ...extras,
      }),
    ),
  );
}

/** O registro vigente da decisão da autoridade, como o servidor da API o manda no processo. */
const decisaoDaAutoridade = (outcome: "ARCHIVED" | "REVOKED" | "ANNULLED" | "SANITATION") => ({
  authorityDecision: { outcome, recordedAt: "2026-12-18T17:30:00Z" },
});

/** O processo novo aberto a partir do encerrado (ADR-126 do back-end). */
const PROCESSO_NOVO = {
  restartedInto: {
    processId: "3f2b1a00-1111-4222-8333-000000000011",
    processNumber: "PROC-2026-000011",
    externalProtocolNumber: null,
  },
};

const secao = (titulo: string) => {
  const encontrada = secoesPorTipoBase["Cotação"].find((s) => s.titulo === titulo);
  if (!encontrada) throw new Error(`Cotação não tem a seção ${titulo}`);
  return encontrada;
};

/** @param queryClient o cliente com o cache que o teste semeou; sem ele, um cliente novo */
function renderizarPainel(
  Painel: typeof PainelDasFontes,
  titulo: string,
  rascunho = "",
  setRascunho = vi.fn(),
  queryClient?: QueryClient,
) {
  const painel = (
    <Painel
      secao={secao(titulo)}
      processoId={PROCESSO}
      rascunho={rascunho}
      setRascunho={setRascunho}
      gerando={false}
      onGerarComIa={vi.fn()}
    />
  );
  if (queryClient) renderizarCom(queryClient, painel);
  else renderizar(painel);
  return setRascunho;
}

/** Com o provedor real da aplicação, para o aviso de sucesso e o de recusa aparecerem na tela. */
function renderizarComAvisos(Painel: typeof PainelDasFontes, titulo: string) {
  render(
    <Providers>
      <Painel
        secao={secao(titulo)}
        processoId={PROCESSO}
        rascunho=""
        setRascunho={vi.fn()}
        gerando={false}
        onGerarComIa={vi.fn()}
      />
    </Providers>,
  );
}

/** A linha da lista em que um texto aparece: a de uma fonte ou a de um preço coletado. */
async function linhaDe(texto: string) {
  const linha = (await screen.findByText(texto)).closest("li");
  if (!linha) throw new Error(`"${texto}" não está em nenhuma linha da lista`);
  return within(linha);
}

/** Abre Mais Opções, no topo dos Preços Coletados, e escolhe o registro à mão. */
async function abrirORegistro() {
  await userEvent.click(await screen.findByRole("button", { name: "Mais Opções" }));
  await userEvent.click(screen.getByRole("menuitem", { name: /^Registrar Preço/ }));
}

type OndeProcurar = Pick<ReturnType<typeof within>, "getByRole" | "queryByRole">;

/** O menu de opções da linha do preço. */
const menuDaLinha = (onde: OndeProcurar = screen) => onde.getByRole("button", { name: /^Opções/ });

/** Abre o menu da linha e escolhe a ação. */
async function escolherNaLinha(acao: string, onde: OndeProcurar = screen) {
  await userEvent.click(menuDaLinha(onde));
  await userEvent.click(onde.getByRole("menuitem", { name: new RegExp(`^${acao}`) }));
}

/** As ações que a linha oferece, lidas no menu dela. */
async function acoesDaLinha(onde: ReturnType<typeof within>) {
  await userEvent.click(menuDaLinha(onde));
  const acoes = onde.getAllByRole("menuitem").map((item: HTMLElement) => item.firstElementChild?.textContent);
  await userEvent.keyboard("{Escape}");
  return acoes;
}

/** O texto de cada célula da linha de um item, na ordem das colunas. */
async function celulasDaLinha(item: RegExp) {
  const linha = await screen.findByRole("row", { name: item });
  return within(linha)
    .getAllByRole("cell")
    .map((celula) => celula.textContent);
}

describe("fornecedores e fontes consultadas", () => {
  it("os pedidos de cotação enviados entram no texto das fontes (§174)", async () => {
    comColetas([coleta("Papel A4", PAINEL, 24)]);
    comPedidosDeCotacao([
      enviadoApi({ status: "NO_ANSWER", outcome: { kind: "NO_ANSWER", on: "2026-12-22" } }),
      pedidoApi({ id: "pedido-2", number: 2, supplierName: "Beta Papéis" }),
    ]);
    const setRascunho = renderizarPainel(PainelDasFontes, FONTES_CONSULTADAS);

    await userEvent.click(await screen.findByRole("button", { name: "Preencher com dados do processo" }));

    const texto = setRascunho.mock.calls.at(-1)?.[0] as string;
    expect(texto).toContain("Pedido nº 1, Alfa Papéis Ltda. Enviado em 21/12/2026 por e-mail do órgão");
    expect(texto).toContain("Consultados que não enviaram proposta: Alfa Papéis Ltda.");
    // O pedido só gerado não foi feito a ninguém: fica fora do texto.
    expect(texto).not.toContain("Beta Papéis");
  });

  it("sem preço coletado a pesquisa direta já aparece, e sem os pedidos o texto não é oferecido (§174)", async () => {
    comColetas([]);
    comPedidosDeCotacao([pedidoApi()]);
    renderizarPainel(PainelDasFontes, FONTES_CONSULTADAS);
    const quadro = await screen.findByRole("region", { name: "Pesquisa Direta com Fornecedores" });
    expect(await within(quadro).findByText("Nº 1 · Alfa Papéis Ltda")).toBeInTheDocument();
    cleanup();

    comColetas([coleta("Papel A4", PAINEL, 24)]);
    servidor.use(http.get(ROTA_DOS_PEDIDOS, () => new HttpResponse(null, { status: 400 })));
    renderizarPainel(PainelDasFontes, FONTES_CONSULTADAS);
    expect(await screen.findByText(PAINEL)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Preencher com dados do processo" })).not.toBeInTheDocument();
  });

  it("lista as fontes efetivamente usadas, com quantos preços vieram de cada", async () => {
    comColetas([coleta("Papel A4", PAINEL, 24), coleta("Papel A4", PAINEL, 25), coleta("Caneta", NOTAS, 1.8)]);
    renderizarPainel(PainelDasFontes, FONTES_CONSULTADAS);

    expect(await screen.findByText(PAINEL)).toBeInTheDocument();
    expect(screen.getByText("2 preço(s)")).toBeInTheDocument();
    expect(screen.getAllByText(/Parâmetro prioritário/)).toHaveLength(1);
  });

  it("com as cinco espécies de fonte, só as dos incisos I e II são parâmetro prioritário", async () => {
    // Regressão: a tela procurava "§ 1º, I" no fundamento da fonte, o que casava também com
    // os incisos II, III e IV, e quase toda fonte da lista saía como prioritária.
    comColetas([
      coleta("Papel A4", PAINEL, 24.1),
      coleta("Papel A4", SIMILARES, 24.5),
      coleta("Papel A4", MIDIA, 25.9),
      coleta("Papel A4", FORNECEDORES, 26.4),
      coleta("Papel A4", NOTAS, 23.8),
    ]);
    renderizarPainel(PainelDasFontes, FONTES_CONSULTADAS);

    expect((await linhaDe(PAINEL)).getByText("Parâmetro prioritário · Art. 23, § 1º, I")).toBeInTheDocument();
    expect((await linhaDe(SIMILARES)).getByText("Parâmetro prioritário · Art. 23, § 1º, II")).toBeInTheDocument();
    expect((await linhaDe(MIDIA)).getByText("Art. 23, § 1º, III")).toBeInTheDocument();
    expect((await linhaDe(FORNECEDORES)).getByText("Art. 23, § 1º, IV")).toBeInTheDocument();
    expect((await linhaDe(NOTAS)).getByText("Art. 23, § 1º, V")).toBeInTheDocument();
    expect(screen.getAllByText(/Parâmetro prioritário/)).toHaveLength(2);
    expect(screen.queryByText("Outra fonte")).not.toBeInTheDocument();
  });

  it("a fonte com o código do catálogo no nome é prioritária pelo tipo, e não 'Outra fonte'", async () => {
    // O rótulo não é o da lista da lei: quem diz o inciso é o tipo que o servidor classificou.
    const comCatmat = "Painel de Preços / Compras.gov.br - CATMAT 641052";
    comColetas([coleta("Papel A4", comCatmat, 24.1, { sourceKind: "OFFICIAL_SYSTEM" })]);
    renderizarPainel(PainelDasFontes, FONTES_CONSULTADAS);

    expect((await linhaDe(comCatmat)).getByText("Parâmetro prioritário · Art. 23, § 1º, I")).toBeInTheDocument();
    expect(screen.queryByText("Outra fonte")).not.toBeInTheDocument();
    expect(screen.queryByText(/Nenhum preço de sistema oficial ou contratação similar \(Art\. 23, § 1º, I e II, Lei 14\.133\/21\)\./)).not.toBeInTheDocument();
  });

  it.each([
    ["ausente, como no servidor anterior", undefined],
    ["nulo", null],
  ])("com o tipo %s, a fonte é 'Outra fonte': a tela não deduz o inciso do texto", async (_caso, sourceKind) => {
    comColetas([coleta("Papel A4", PAINEL, 24.1, { sourceKind })]);
    renderizarPainel(PainelDasFontes, FONTES_CONSULTADAS);

    expect((await linhaDe(PAINEL)).getByText("Outra fonte")).toBeInTheDocument();
    expect(screen.queryByText(/Parâmetro prioritário/)).not.toBeInTheDocument();
  });

  it("a fonte que não é nenhum dos parâmetros da lei é 'Outra fonte'", async () => {
    const livre = "Consulta ao catálogo do fabricante";
    comColetas([coleta("Papel A4", livre, 24.1), coleta("Papel A4", PAINEL, 24.5)]);
    renderizarPainel(PainelDasFontes, FONTES_CONSULTADAS);

    expect((await linhaDe(livre)).getByText("Outra fonte")).toBeInTheDocument();
    expect(screen.getAllByText(/Parâmetro prioritário/)).toHaveLength(1);
  });

  it("sem a conferência do servidor, só com fornecedor e mídia pede a justificativa citando o Art. 23, § 1º, da Lei", async () => {
    comConferenciaDaPesquisaEmErro();
    comColetas([coleta("Papel A4", FORNECEDORES, 24), coleta("Papel A4", MIDIA, 25)]);
    renderizarPainel(PainelDasFontes, FONTES_CONSULTADAS);

    expect(
      await screen.findByText(/Nenhum preço de sistema oficial ou contratação similar \(Art\. 23, § 1º, I e II, Lei 14\.133\/21\)\./),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Parâmetro prioritário/)).not.toBeInTheDocument();
    expect(screen.queryByText(/IN SEGES/)).not.toBeInTheDocument();
  });

  it("com uma fonte prioritária na pesquisa, o aviso da justificativa não aparece", async () => {
    comColetas([
      coleta("Papel A4", FORNECEDORES, 24),
      coleta("Papel A4", MIDIA, 25),
      coleta("Papel A4", SIMILARES, 24.5),
    ]);
    renderizarPainel(PainelDasFontes, FONTES_CONSULTADAS);

    expect(await screen.findByText(SIMILARES)).toBeInTheDocument();
    expect(screen.queryByText(/Nenhum preço de sistema oficial ou contratação similar \(Art\. 23, § 1º, I e II, Lei 14\.133\/21\)\./)).not.toBeInTheDocument();
  });

  it("sem coleta, manda registrar em vez de pedir uma lista digitada à parte", async () => {
    comColetas([]);
    renderizarPainel(PainelDasFontes, FONTES_CONSULTADAS);

    expect(await screen.findByText(/Nenhum preço coletado/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Preencher com dados do processo" })).not.toBeInTheDocument();
  });

  it("com a consulta dos preços em erro, diz o erro e não afirma que não há preço coletado", async () => {
    comErroEm("price-quotes", "O banco de dados não respondeu.");
    renderizarPainel(PainelDasFontes, FONTES_CONSULTADAS, "Texto já escrito.");

    expect(
      await screen.findByText("Não foi possível listar os preços coletados. O banco de dados não respondeu."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Nenhum preço coletado/)).not.toBeInTheDocument();
    // O texto da seção e o caminho da IA seguem na tela; só o preenchimento com os preços sai.
    expect(screen.getByRole("textbox", { name: FONTES_CONSULTADAS })).toHaveValue("Texto já escrito.");
    expect(screen.getByRole("button", { name: "Gerar com IA" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Preencher com dados do processo" })).not.toBeInTheDocument();
  });

  it("o rascunho cita o artigo e as fontes", async () => {
    comColetas([coleta("Papel A4", PAINEL, 24, { supplier: "Papelaria Central" })]);
    const setRascunho = renderizarPainel(PainelDasFontes, FONTES_CONSULTADAS);

    await userEvent.click(await screen.findByRole("button", { name: "Preencher com dados do processo" }));

    const texto = setRascunho.mock.calls[0]?.[0] as string;
    expect(texto).toContain("Art. 23, § 1º");
    expect(texto).toContain(PAINEL);
    // Com fonte prioritária, o texto não pede a justificativa de não tê-la usado.
    expect(texto).not.toContain("justificar por que não foram utilizados");
  });

  it("sem a conferência do servidor e sem fonte prioritária, o rascunho deixa a justificativa entre colchetes", async () => {
    comConferenciaDaPesquisaEmErro();
    comColetas([coleta("Papel A4", FORNECEDORES, 24), coleta("Papel A4", MIDIA, 25)]);
    const setRascunho = renderizarPainel(PainelDasFontes, FONTES_CONSULTADAS);

    await userEvent.click(await screen.findByRole("button", { name: "Preencher com dados do processo" }));

    const texto = setRascunho.mock.calls[0]?.[0] as string;
    expect(texto).toContain(FORNECEDORES);
    expect(texto).toContain("justificar por que não foram utilizados.]");
  });
});

describe("preços coletados", () => {
  it("agrupa por item e marca a série curta que o servidor apontou", async () => {
    comColetas([coleta("Papel A4", PAINEL, 24), coleta("Papel A4", MIDIA, 25)]);
    comPrecoDeReferencia(
      referenciaDoPapel(
        { count: 2, highest: 25, mean: 24.5, median: 24.5, variationPercent: 4.2, shortSeries: true },
        { quotes: 2, considered: 2 },
      ),
    );
    renderizarPainel(PainelDasColetas, PRECOS_COLETADOS);

    expect(await screen.findByText("Papel A4")).toBeInTheDocument();
    expect(await screen.findByText("Menos de três preços: justifique")).toBeInTheDocument();
  });

  // A norma do órgão pode pedir dois preços ou cinco: a etiqueta cobra o mesmo que a conferência (§199.4).
  it.each([
    { minimo: 2, texto: "Menos de dois preços: justifique", quantas: 1, justificado: false },
    { minimo: 5, texto: "Menos de cinco preços: justifique", quantas: 2, justificado: false },
    { minimo: 5, texto: "Menos de cinco preços: justifique", quantas: 1, justificado: true },
  ])("a série curta é a da norma do órgão: $minimo preços, justificada: $justificado", async ({ minimo, texto, quantas, justificado }) => {
    // O papel tem dois preços e a caneta, um: a caneta sempre leva a etiqueta e prova que a conferência chegou.
    comColetas([coleta("Papel A4", PAINEL, 24), coleta("Papel A4", MIDIA, 25), coleta("Caneta", PAINEL, 2)]);
    comPrecoDeReferencia(
      referenciaApi({
        items: [
          itemDaReferenciaApi({
            quotes: 2,
            considered: 2,
            series: serieApi({ count: 2, highest: 25, mean: 24.5, median: 24.5, variationPercent: 4.2, shortSeries: true }),
          }),
          itemDaReferenciaApi({
            itemId: "item-caneta",
            description: "Caneta",
            quotes: 1,
            considered: 1,
            series: serieApi({ count: 1, lowest: 2, highest: 2, mean: 2, median: 2, variationPercent: 0, shortSeries: true }),
          }),
        ],
      }),
    );
    const norma = normaQueValeApi();
    const justificativa = { text: "Só dois atendem.", at: "2026-12-30T12:00:00Z" };
    comConferenciaDaPesquisa(
      conferenciaApi({
        norm: { ...norma, parameters: { ...norma.parameters, minimumPrices: minimo } },
        findings: justificado ? [achadoApi({ open: false, justification: justificativa })] : [],
      }),
    );
    renderizarPainel(PainelDasColetas, PRECOS_COLETADOS);

    expect(await screen.findAllByText(texto)).toHaveLength(quantas);
    expect(screen.queryByText("Menos de três preços: justifique")).not.toBeInTheDocument();
  });

  it("marca o preço que o servidor apontou como destoante, sem tirá-lo da série", async () => {
    comColetas([
      coleta("Papel A4", PAINEL, 24),
      coleta("Papel A4", MIDIA, 25),
      coleta("Papel A4", FORNECEDORES, 90, { id: "caro" }),
    ]);
    comPrecoDeReferencia(
      referenciaDoPapel({ highest: 90, mean: 46.33, variationPercent: 275, deviatingQuoteIds: ["caro"] }),
    );
    renderizarPainel(PainelDasColetas, PRECOS_COLETADOS);

    expect(await (await linhaDe("R$ 90,00")).findByText("Destoa da mediana, examine")).toBeInTheDocument();
    // Só o apontado é marcado, e ele continua na lista: descartar exige critério descrito (Art. 6º, § 3º).
    expect(screen.getAllByText("Destoa da mediana, examine")).toHaveLength(1);
    expect(screen.queryByText("Menos de três preços: justifique")).not.toBeInTheDocument();
  });

  it("em 25% exatos da mediana o servidor não aponta destoante, e a tela não marca", async () => {
    // Regressão: a tela fazia a conta em ponto flutuante, e (1,50 - 1,20) / 1,20 dava 0,25000000000000006,
    // acima do limite. O servidor, em decimal exato, não marca.
    comColetas([
      coleta("Papel A4", PAINEL, 1.2),
      coleta("Papel A4", MIDIA, 1.2),
      coleta("Papel A4", FORNECEDORES, 1.5),
      coleta("Caneta", PAINEL, 2),
    ]);
    comPrecoDeReferencia(
      referenciaApi({
        items: [
          itemDaReferenciaApi({
            series: serieApi({ lowest: 1.2, highest: 1.5, mean: 1.3, median: 1.2, variationPercent: 25 }),
          }),
          itemDaReferenciaApi({
            itemId: "item-caneta",
            description: "Caneta",
            quotes: 1,
            considered: 1,
            series: serieApi({ count: 1, lowest: 2, highest: 2, mean: 2, median: 2, variationPercent: 0, shortSeries: true }),
          }),
        ],
      }),
    );
    renderizarPainel(PainelDasColetas, PRECOS_COLETADOS);

    // A série curta da caneta prova que o cálculo do servidor já chegou à tela.
    expect(await screen.findByText("Menos de três preços: justifique")).toBeInTheDocument();
    expect(screen.getByText("R$ 1,50")).toBeInTheDocument();
    expect(screen.queryByText("Destoa da mediana, examine")).not.toBeInTheDocument();
  });

  it("enquanto o cálculo carrega, a lista aparece sem as marcas de série curta e de destoante", async () => {
    comColetas([coleta("Papel A4", PAINEL, 24), coleta("Papel A4", FORNECEDORES, 90, { id: "caro" })]);
    const liberar = presa(
      "price-reference",
      referenciaDoPapel(
        { count: 2, highest: 90, mean: 57, median: 57, variationPercent: 275, shortSeries: true, deviatingQuoteIds: ["caro"] },
        { quotes: 2, considered: 2 },
      ),
    );
    renderizarPainel(PainelDasColetas, PRECOS_COLETADOS);

    expect(await screen.findByText("R$ 90,00")).toBeInTheDocument();
    expect(screen.queryByText("Menos de três preços: justifique")).not.toBeInTheDocument();
    expect(screen.queryByText("Destoa da mediana, examine")).not.toBeInTheDocument();
    expect(screen.queryByText(/Não foi possível conferir/)).not.toBeInTheDocument();

    liberar();
    expect(await screen.findByText("Menos de três preços: justifique")).toBeInTheDocument();
    expect(screen.getByText("Destoa da mediana, examine")).toBeInTheDocument();
  });

  it("com o cálculo em erro, diz que não pôde conferir a série curta e os destoantes", async () => {
    comColetas([coleta("Papel A4", PAINEL, 24)]);
    comErroEm("price-reference");
    renderizarPainel(PainelDasColetas, PRECOS_COLETADOS);

    expect(
      await screen.findByText("Não foi possível conferir a série curta e os preços destoantes. Erro interno."),
    ).toBeInTheDocument();
    // A pesquisa segue na tela e segue alterável: só as marcas faltam.
    expect(screen.getByText("R$ 24,00")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Mais Opções" })).toBeEnabled();
    expect(screen.queryByText("Menos de três preços: justifique")).not.toBeInTheDocument();
  });

  it("sem preço coletado, o erro do cálculo não aparece: não há marca a conferir", async () => {
    comColetas([]);
    comErroEm("price-reference");
    renderizarPainel(PainelDasColetas, PRECOS_COLETADOS);

    expect(await screen.findByText("Nenhum preço coletado.")).toBeInTheDocument();
    expect(screen.queryByText(/Não foi possível conferir/)).not.toBeInTheDocument();
  });

  it("registra um preço com fonte, data e hora", async () => {
    comColetas([]);
    comConsolidacao([PAPEL_NA_DEMANDA]);
    let enviado: Record<string, unknown> | null = null;
    servidor.use(
      http.post(`${urlDaApi}/procurement-processes/:id/price-quotes`, async ({ request }) => {
        enviado = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json(coleta("Papel A4", PAINEL, 24), { status: 201 });
      }),
    );
    renderizarPainel(PainelDasColetas, PRECOS_COLETADOS);

    await abrirORegistro();

    const registrar = screen.getByRole("button", { name: "Registrar Preço" });
    expect(registrar).toBeDisabled();

    await userEvent.click(await screen.findByRole("button", { name: "Item Pesquisado" }));
    await userEvent.click(await screen.findByRole("option", { name: "Papel A4 · RESMA" }));
    await userEvent.click(screen.getByRole("button", { name: "Fonte Consultada" }));
    await userEvent.click(await screen.findByRole("option", { name: /Painel de Preços/ }));
    await userEvent.type(screen.getByLabelText(/Preço Obtido/), "2490");
    await userEvent.click(screen.getByRole("button", { name: "Registrar Preço" }));

    await waitFor(() => expect(enviado).not.toBeNull());
    expect(enviado!.item).toBe("Papel A4");
    expect(enviado!.itemId).toBe("item-papel-a4");
    expect(enviado!.unitPrice).toBe(2490);
    // A hora vai junto: o Art. 5º, III a exige para mídia e sítio eletrônico.
    expect(String(enviado!.collectedAt)).toMatch(/T\d{2}:\d{2}/);
    expect(window.sessionStorage.getItem(`geradocs:rascunho:coleta:${PROCESSO}:nova`)).toBeNull();
  });

  it("o campo do CNPJ ou CPF orienta a pesquisa direta, sem afirmar exigência que a tela não cobra", async () => {
    comColetas([]);
    comConsolidacao([PAPEL_NA_DEMANDA]);
    renderizarPainel(PainelDasColetas, PRECOS_COLETADOS);

    await abrirORegistro();

    expect(await screen.findByText("Informe na pesquisa direta com fornecedores.")).toBeInTheDocument();
    // O campo é opcional na tela, e a exigência é de norma federal que o município pode não seguir.
    expect(screen.queryByText(/Exigido/)).not.toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "CNPJ ou CPF" })).not.toBeRequired();
  });

  it("o preço digitado volta com o formulário aberto; a hora sugerida não vira rascunho (decisão 150)", async () => {
    comColetas([]);
    comConsolidacao([PAPEL_NA_DEMANDA]);
    renderizarPainel(PainelDasColetas, PRECOS_COLETADOS);
    await abrirORegistro();
    // Aberto e sem nada digitado, nada fica na aba, mesmo com a hora já sugerida.
    expect(window.sessionStorage.getItem(`geradocs:rascunho:coleta:${PROCESSO}:nova`)).toBeNull();
    await userEvent.type(screen.getByLabelText(/Preço Obtido/), "2490");
    cleanup();

    renderizarPainel(PainelDasColetas, PRECOS_COLETADOS);
    await waitFor(() => expect(screen.getByLabelText(/Preço Obtido/)).toHaveValue("2.490"));
    expect(screen.getByText("Recuperamos o que você não salvou.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(window.sessionStorage.getItem(`geradocs:rascunho:coleta:${PROCESSO}:nova`)).toBeNull();
    expect(screen.queryByLabelText(/Preço Obtido/)).not.toBeInTheDocument();
  });

  it("a correção digitada volta na linha certa", async () => {
    const papel = coleta("Papel A4", PAINEL, 24);
    comColetas([coleta("Caneta", PAINEL, 2), papel]);
    renderizarPainel(PainelDasColetas, PRECOS_COLETADOS);
    await escolherNaLinha("Corrigir", await linhaDe("R$ 24,00"));
    await userEvent.type(screen.getByLabelText("Observação"), "frete incluído");
    cleanup();

    renderizarPainel(PainelDasColetas, PRECOS_COLETADOS);
    await waitFor(() => expect(screen.getByLabelText("Observação")).toHaveValue("frete incluído"));
    expect(screen.getByLabelText(/Item Pesquisado/)).toHaveValue("Papel A4");
    expect(window.sessionStorage.getItem(`geradocs:rascunho:coleta:${PROCESSO}:${papel.id}`)).not.toBeNull();
  });

  it("retirar um preço pede confirmação", async () => {
    comColetas([coleta("Papel A4", PAINEL, 24)]);
    let removida = "";
    servidor.use(
      http.post(`${urlDaApi}/procurement-processes/:id/price-quotes/:coletaId/removal`, ({ params }) => {
        removida = String(params.coletaId);
        return new HttpResponse(null, { status: 204 });
      }),
    );
    renderizarPainel(PainelDasColetas, PRECOS_COLETADOS);

    const linha = await linhaDe("R$ 24,00");
    await escolherNaLinha("Retirar", linha);
    expect(screen.getByText("Retirar da pesquisa?")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(removida).toBe("");

    await escolherNaLinha("Retirar", linha);
    await userEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    await waitFor(() => expect(removida).not.toBe(""));
  });

  it("corrige um preço no mesmo registro", async () => {
    comColetas([coleta("Papel A4", PAINEL, 24)]);
    let corpo: Record<string, unknown> | null = null;
    servidor.use(
      http.put(`${urlDaApi}/procurement-processes/:id/price-quotes/:coletaId`, async ({ request }) => {
        corpo = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json(coleta("Papel A4", PAINEL, 25));
      }),
    );
    renderizarPainel(PainelDasColetas, PRECOS_COLETADOS);

    await screen.findByRole("button", { name: /^Opções/ });
    await escolherNaLinha("Corrigir");
    // Correção usa campo livre para o item: a coleta já existe e o texto dela é
    // o que precisa ser ajustado.
    const item = screen.getByLabelText(/Item Pesquisado/);
    expect(item).toHaveValue("Papel A4");
    await userEvent.click(screen.getByRole("button", { name: "Salvar Correção" }));

    await waitFor(() => expect(corpo).not.toBeNull());
    expect(corpo!.item).toBe("Papel A4");
  });

  it("a dica da data e hora da coleta não afirma exigência que a tela não cobra", async () => {
    comColetas([]);
    comConsolidacao([PAPEL_NA_DEMANDA]);
    renderizarPainel(PainelDasColetas, PRECOS_COLETADOS);

    await abrirORegistro();

    expect(await screen.findByText("A hora importa para mídia e sítio eletrônico.")).toBeInTheDocument();
    expect(screen.queryByText(/Hora exigida/)).not.toBeInTheDocument();
  });

  it("quando a consulta falha, a seção diz isso", async () => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/price-quotes`, () =>
        HttpResponse.json({ detail: "erro" }, { status: 500 }),
      ),
    );
    renderizarPainel(PainelDasColetas, PRECOS_COLETADOS);

    expect(await screen.findByText("Não foi possível listar os preços coletados.")).toBeInTheDocument();
  });

  it("sem coleta, explica de onde saem as outras seções", async () => {
    comColetas([]);
    renderizarPainel(PainelDasColetas, PRECOS_COLETADOS);

    expect(await screen.findByText(/Nenhum preço coletado\./)).toBeInTheDocument();
  });
});

describe("corrigir o preço sem unidade ou em unidade diferente da do item", () => {
  /** A correção que o servidor recebe: o corpo do PUT, para conferir a unidade enviada. */
  function comCorrecaoQueGrava() {
    const corpos: Array<Record<string, unknown>> = [];
    servidor.use(
      http.put(`${urlDaApi}/procurement-processes/:id/price-quotes/:coletaId`, async ({ request }) => {
        corpos.push((await request.json()) as Record<string, unknown>);
        return HttpResponse.json(coleta("Papel A4", PAINEL, 24));
      }),
    );
    return corpos;
  }

  async function abrirACorrecao() {
    renderizarPainel(PainelDasColetas, PRECOS_COLETADOS);
    await screen.findByRole("button", { name: /^Opções/ });
    await escolherNaLinha("Corrigir");
  }

  it("preço em outra unidade: avisa a troca, e salvar manda a unidade vazia, para o servidor gravar a do item", async () => {
    comColetas([coleta("Papel A4", PAINEL, 240, { unit: "CX" })]);
    comConsolidacao([PAPEL_NA_DEMANDA]);
    const corpos = comCorrecaoQueGrava();
    await abrirACorrecao();

    expect(
      await screen.findByText(
        "Este preço foi registrado por CX. O item está em RESMA. Ao salvar, o preço passa a valer por RESMA: confira o valor.",
      ),
    ).toBeInTheDocument();
    // Nada é convertido sozinho: o valor fica como estava, para a pessoa conferir.
    expect(screen.getByLabelText(/Preço Obtido/)).toHaveValue("240,00");
    // Nada trava: a correção segue disponível.
    expect(screen.getByRole("button", { name: "Salvar Correção" })).toBeEnabled();

    await userEvent.click(screen.getByRole("button", { name: "Salvar Correção" }));

    await waitFor(() => expect(corpos).toHaveLength(1));
    expect(corpos[0]!.unit).toBe("");
    expect(corpos[0]!.unitPrice).toBe(240);
    expect(corpos[0]!.itemId).toBe("item-papel-a4");
  });

  it("preço sem unidade registrada, caso da coleta antiga: avisa, e salvar manda a unidade vazia", async () => {
    comColetas([coleta("Papel A4", PAINEL, 24, { unit: null })]);
    comConsolidacao([PAPEL_NA_DEMANDA]);
    const corpos = comCorrecaoQueGrava();
    await abrirACorrecao();

    expect(
      await screen.findByText(
        "Este preço não tem unidade registrada. Ao salvar, passa a valer por RESMA: confira o valor.",
      ),
    ).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Salvar Correção" }));

    await waitFor(() => expect(corpos).toHaveLength(1));
    expect(corpos[0]!.unit).toBe("");
  });

  it("preço na unidade do item: sem aviso, e a correção reenvia a unidade que o preço tem", async () => {
    // A comparação é a do servidor: caixa e espaço não fazem outra unidade.
    comColetas([coleta("Papel A4", PAINEL, 24, { unit: "resma" })]);
    comConsolidacao([PAPEL_NA_DEMANDA]);
    const corpos = comCorrecaoQueGrava();
    await abrirACorrecao();

    // Com a demanda lida, o campo do item já não diz que está carregando.
    await waitFor(() =>
      expect(screen.getByLabelText(/Item Pesquisado/)).not.toHaveAttribute("placeholder", expect.stringMatching(/Carregando/)),
    );
    expect(screen.queryByText(/passa a valer por/)).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Salvar Correção" }));

    await waitFor(() => expect(corpos).toHaveLength(1));
    expect(corpos[0]!.unit).toBe("resma");
  });

  /** As secretarias pediram o papel em unidades diferentes: a quantidade não soma, e o item do processo fica sem unidade. */
  const PAPEL_NAO_SOMAVEL = { ...PAPEL_NA_DEMANDA, unit: "CX", summable: false };

  it.each([
    ["em outra unidade", "UN", "UN"],
    ["sem unidade registrada", null, ""],
  ])(
    "item não somável na demanda, preço %s: sem aviso, e a correção reenvia a unidade que o preço tem",
    async (_caso, unidadeDoPreco, enviada) => {
      // Regressão: a tela avisava "passa a valer por CX" e mandava a unidade vazia. O item do processo não
      // tem unidade nesse caso, e o servidor gravava o preço sem unidade, apagando a que ele tinha.
      comColetas([coleta("Papel A4", PAINEL, 24, { unit: unidadeDoPreco })]);
      comConsolidacao([PAPEL_NAO_SOMAVEL]);
      const corpos = comCorrecaoQueGrava();
      await abrirACorrecao();

      await waitFor(() =>
        expect(screen.getByLabelText(/Item Pesquisado/)).not.toHaveAttribute(
          "placeholder",
          expect.stringMatching(/Carregando/),
        ),
      );
      expect(screen.queryByText(/passa a valer por/)).not.toBeInTheDocument();

      await userEvent.click(screen.getByRole("button", { name: "Salvar Correção" }));

      await waitFor(() => expect(corpos).toHaveLength(1));
      expect(corpos[0]!.unit).toBe(enviada);
    },
  );

  it("preço de item fora da demanda: sem aviso, e a correção reenvia a unidade que o preço tem", async () => {
    comColetas([coleta("Grampeador", PAINEL, 35, { unit: "CX" })]);
    comConsolidacao([PAPEL_NA_DEMANDA]);
    const corpos = comCorrecaoQueGrava();
    await abrirACorrecao();

    await waitFor(() =>
      expect(screen.getByLabelText(/Item Pesquisado/)).not.toHaveAttribute("placeholder", expect.stringMatching(/Carregando/)),
    );
    expect(screen.queryByText(/passa a valer por/)).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Salvar Correção" }));

    await waitFor(() => expect(corpos).toHaveLength(1));
    expect(corpos[0]!.unit).toBe("CX");
  });
});

describe("desconsiderar um preço no cálculo", () => {
  const BARATO = "5d1f7a10-0000-4000-8000-000000000024";
  const MEDIO = "5d1f7a10-0000-4000-8000-000000000025";
  const CARO = "5d1f7a10-0000-4000-8000-000000000090";
  const MOTIVO = "Preço muito acima dos demais, de fornecedor sem estoque.";

  /** Três preços de papel; o de R$ 90,00 destoa dos outros dois. */
  const serie = () => [
    coleta("Papel A4", PAINEL, 24, { id: BARATO }),
    coleta("Papel A4", MIDIA, 25, { id: MEDIO }),
    coleta("Papel A4", FORNECEDORES, 90, { id: CARO }),
  ];

  it("abre o campo do motivo, e sem motivo o botão fica travado dizendo o que falta", async () => {
    const pedidos = comPesquisaQueDesconsidera(serie());
    renderizarPainel(PainelDasColetas, PRECOS_COLETADOS);

    const linha = await linhaDe("R$ 90,00");
    await escolherNaLinha("Desconsiderar", linha);

    const motivo = linha.getByRole("textbox", { name: "Motivo de Desconsiderar" });
    const gravar = linha.getByRole("button", { name: "Desconsiderar Preço" });
    expect(gravar).toBeDisabled();
    expect(gravar).toHaveAccessibleDescription("Informe o motivo de desconsiderar o preço.");
    // O que falta fica escrito na tela, e não só para o leitor de tela.
    expect(linha.getByText("Informe o motivo de desconsiderar o preço.")).not.toHaveClass("sr-only");

    // Só espaços não é motivo.
    await userEvent.type(motivo, "   ");
    expect(gravar).toBeDisabled();

    await userEvent.type(motivo, "Preço inexequível.");
    expect(gravar).toBeEnabled();
    expect(gravar).toHaveAccessibleDescription("Tudo certo para gravar.");
    expect(linha.queryByText("Informe o motivo de desconsiderar o preço.")).not.toBeInTheDocument();
    expect(pedidos).toEqual([]);
  });

  it("com o motivo, grava sem os espaços das pontas, avisa e fecha o campo", async () => {
    const pedidos = comPesquisaQueDesconsidera(serie());
    renderizarComAvisos(PainelDasColetas, PRECOS_COLETADOS);

    const linha = await linhaDe("R$ 90,00");
    await escolherNaLinha("Desconsiderar", linha);
    await userEvent.type(linha.getByRole("textbox", { name: "Motivo de Desconsiderar" }), `  ${MOTIVO}  `);
    await userEvent.click(linha.getByRole("button", { name: "Desconsiderar Preço" }));

    await waitFor(() => expect(pedidos).toEqual([{ metodo: "PUT", coletaId: CARO, corpo: { reason: MOTIVO } }]));
    expect(await screen.findByText("Preço desconsiderado no cálculo.")).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByRole("textbox", { name: "Motivo de Desconsiderar" })).not.toBeInTheDocument(),
    );
    // O preço continua na pesquisa, riscado, marcado e com o motivo.
    expect(await linha.findByText("Desconsiderado no cálculo")).toBeInTheDocument();
    expect(linha.getByText("R$ 90,00")).toHaveClass("line-through");
    expect(linha.getByText(`Motivo: ${MOTIVO}`)).toBeInTheDocument();
    expect(screen.getByText("3 preço(s) obtido(s) em 1 item(ns).")).toBeInTheDocument();
  });

  it("o motivo para em 1.000 caracteres, o limite do servidor", async () => {
    comColetas(serie());
    renderizarPainel(PainelDasColetas, PRECOS_COLETADOS);
    const longo = "Preço inexequível, muito abaixo dos demais e sem comprovação de custo. ".repeat(16);
    expect(longo.length).toBeGreaterThan(1000);

    const linha = await linhaDe("R$ 90,00");
    await escolherNaLinha("Desconsiderar", linha);
    const motivo = linha.getByRole("textbox", { name: "Motivo de Desconsiderar" });
    await userEvent.click(motivo);
    await userEvent.paste(longo);

    expect(motivo).toHaveValue(longo.slice(0, 1000));
  });

  it("a recusa do servidor aparece para a pessoa, e o motivo digitado não se perde", async () => {
    comColetas(serie());
    // O processo foi encerrado por outra pessoa com esta tela aberta: o servidor recusa com 400, como as
    // demais recusas de processo encerrado.
    servidor.use(
      http.put(`${urlDaApi}/procurement-processes/:id/price-quotes/:coletaId/disregard`, () =>
        HttpResponse.json(problema(400, PROCESSO_ENCERRADO, "BUSINESS_RULE_VIOLATION"), { status: 400 }),
      ),
    );
    renderizarComAvisos(PainelDasColetas, PRECOS_COLETADOS);

    const linha = await linhaDe("R$ 90,00");
    await escolherNaLinha("Desconsiderar", linha);
    await userEvent.type(linha.getByRole("textbox", { name: "Motivo de Desconsiderar" }), MOTIVO);
    await userEvent.click(linha.getByRole("button", { name: "Desconsiderar Preço" }));

    expect(await screen.findByText(PROCESSO_ENCERRADO)).toBeInTheDocument();
    expect(linha.getByRole("textbox", { name: "Motivo de Desconsiderar" })).toHaveValue(MOTIVO);
    expect(linha.queryByText("Desconsiderado no cálculo")).not.toBeInTheDocument();
  });

  it("cancelar fecha o campo sem gravar", async () => {
    const pedidos = comPesquisaQueDesconsidera(serie());
    renderizarPainel(PainelDasColetas, PRECOS_COLETADOS);

    const linha = await linhaDe("R$ 90,00");
    await escolherNaLinha("Desconsiderar", linha);
    await userEvent.type(linha.getByRole("textbox", { name: "Motivo de Desconsiderar" }), MOTIVO);
    await userEvent.click(linha.getByRole("button", { name: "Cancelar" }));

    expect(linha.queryByRole("textbox", { name: "Motivo de Desconsiderar" })).not.toBeInTheDocument();
    expect(await acoesDaLinha(linha)).toContain("Desconsiderar");
    expect(linha.queryByText("Desconsiderado no cálculo")).not.toBeInTheDocument();
    expect(pedidos).toEqual([]);
  });

  it("pelo teclado, o foco vai ao campo do motivo ao abrir e volta ao botão da linha ao cancelar", async () => {
    // Regressão: abrir o motivo desmontava o botão focado, e o foco caía no corpo da página.
    comColetas(serie());
    renderizarPainel(PainelDasColetas, PRECOS_COLETADOS);

    const linha = await linhaDe("R$ 90,00");
    menuDaLinha(linha).focus();
    await userEvent.keyboard("{Enter}");
    // O menu abre na primeira opção, Corrigir; a seta leva a Desconsiderar.
    await userEvent.keyboard("{ArrowDown}{Enter}");

    expect(linha.getByRole("textbox", { name: "Motivo de Desconsiderar" })).toHaveFocus();

    // Do campo, a tabulação passa por "Desconsiderar Preço", travado sem motivo, e chega a "Cancelar".
    await userEvent.tab();
    expect(linha.getByRole("button", { name: "Cancelar" })).toHaveFocus();
    await userEvent.keyboard("{Enter}");

    expect(menuDaLinha(linha)).toHaveFocus();
  });

  it("depois de gravar o motivo, o foco volta ao menu da linha, que passa a oferecer Reconsiderar", async () => {
    comPesquisaQueDesconsidera(serie());
    renderizarComAvisos(PainelDasColetas, PRECOS_COLETADOS);

    const linha = await linhaDe("R$ 90,00");
    await escolherNaLinha("Desconsiderar", linha);
    await userEvent.type(linha.getByRole("textbox", { name: "Motivo de Desconsiderar" }), MOTIVO);
    await userEvent.tab();
    await userEvent.keyboard("{Enter}");

    await waitFor(() => expect(menuDaLinha(linha)).toHaveFocus());
    expect(await acoesDaLinha(linha)).toContain("Reconsiderar");
  });

  it("o preço desconsiderado mostra o motivo, sai do exame e pode voltar ao cálculo", async () => {
    const pedidos = comPesquisaQueDesconsidera([
      ...serie().slice(0, 2),
      coleta("Papel A4", SIMILARES, 26),
      coleta("Papel A4", FORNECEDORES, 90, { id: CARO, ...desconsiderado(MOTIVO) }),
    ]);
    // Fora do cálculo, o servidor conta três preços e não aponta destoante; de volta, conta quatro e aponta.
    comPrecoDeReferencia(() =>
      pedidos.length === 0
        ? referenciaDoPapel({}, { quotes: 4 })
        : referenciaDoPapel(
            { count: 4, highest: 90, mean: 41.25, median: 25.5, variationPercent: 275, deviatingQuoteIds: [CARO] },
            { quotes: 4, considered: 4 },
          ),
    );
    renderizarComAvisos(PainelDasColetas, PRECOS_COLETADOS);

    const linha = await linhaDe("R$ 90,00");
    expect(linha.getByText("Desconsiderado no cálculo")).toBeInTheDocument();
    expect(linha.getByText(`Motivo: ${MOTIVO}`)).toBeInTheDocument();
    // R$ 90,00 destoaria de 24, 25 e 26: fora do cálculo, não é apontado para exame.
    expect(screen.queryByText("Destoa da mediana, examine")).not.toBeInTheDocument();
    expect(await acoesDaLinha(linha)).not.toContain("Desconsiderar");
    // A série conta os três considerados, e a pesquisa, os quatro coletados.
    expect(screen.queryByText("Menos de três preços: justifique")).not.toBeInTheDocument();
    expect(screen.getByText("4 preço(s) obtido(s) em 1 item(ns).")).toBeInTheDocument();

    await escolherNaLinha("Reconsiderar", linha);

    await waitFor(() => expect(pedidos).toEqual([{ metodo: "DELETE", coletaId: CARO, corpo: null }]));
    expect(await screen.findByText("Preço de volta ao cálculo.")).toBeInTheDocument();
    // De volta ao cálculo, o preço volta a ser apontado para exame.
    expect(await linha.findByText("Destoa da mediana, examine")).toBeInTheDocument();
    expect(linha.queryByText("Desconsiderado no cálculo")).not.toBeInTheDocument();
    expect(await acoesDaLinha(linha)).toContain("Desconsiderar");
  });

  it("o preço desconsiderado não conta para os três preços da série", async () => {
    comColetas([...serie().slice(0, 2), coleta("Papel A4", FORNECEDORES, 90, { id: CARO, ...desconsiderado(MOTIVO) })]);
    comPrecoDeReferencia(
      referenciaDoPapel(
        { count: 2, highest: 25, mean: 24.5, median: 24.5, variationPercent: 4.2, shortSeries: true },
        { considered: 2 },
      ),
    );
    renderizarPainel(PainelDasColetas, PRECOS_COLETADOS);

    expect(await screen.findByText("Menos de três preços: justifique")).toBeInTheDocument();
  });
});

/** A origem que o servidor da API manda no preço importado de base pública (ADR-153 do back-end). */
const origem = (extras: Record<string, unknown> = {}) => ({
  origin: {
    base: "COMPRAS_GOV_PRICE_SEARCH",
    recordId: "9869147",
    purchaseId: "93020805900262025",
    buyerName: "CAMARA MUNICIPAL DE POA - SP",
    buyerUf: "SP",
    buyerCity: "POÁ",
    purchaseDate: "2026-10-20",
    resultDate: "2026-10-21",
    sourceUnit: "EMB/500/FL",
    publicLink: "https://pncp.gov.br/app/editais/49910813000108/2025/10",
    checkStatus: "CONFIRMED",
    verified: true,
    priceMatchesOrigin: true,
    ...extras,
  },
});

/** Uma data AAAA-MM-DD a tantos meses de hoje: o prazo de um ano conta do dia em que o teste roda. */
function mesesAtras(meses: number) {
  const dia = new Date();
  dia.setMonth(dia.getMonth() - meses);
  return dia.toISOString().slice(0, 10);
}

describe("preço importado de base pública", () => {
  const IMPORTADO = "Painel de Preços do Governo Federal (Compras.gov.br) - CATMAT 461819 - compra 93020805900262025, item 30";

  it("a linha mostra a base, o órgão, a data do resultado, o link da compra e que foi conferida", async () => {
    comColetas([coleta("Papel A4", IMPORTADO, 19.3, { sourceKind: "OFFICIAL_SYSTEM", ...origem() })]);
    renderizarPainel(PainelDasColetas, PRECOS_COLETADOS);

    const linha = await linhaDe("R$ 19,30");
    expect(
      linha.getByText("Compras.gov.br · CAMARA MUNICIPAL DE POA - SP (SP) · resultado em 21/10/2026"),
    ).toBeInTheDocument();
    const link = linha.getByRole("link", { name: "Ver a compra (abre em outra aba)" });
    expect(link).toHaveAttribute("href", "https://pncp.gov.br/app/editais/49910813000108/2025/10");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(linha.getByText("Conferida")).toBeInTheDocument();
    expect(linha.queryByText("Não conferida")).not.toBeInTheDocument();
    expect(linha.queryByText("Preço alterado depois da importação")).not.toBeInTheDocument();
  });

  it("não é corrigido: a linha tem Desconsiderar e Retirar, e a do preço digitado segue com Corrigir", async () => {
    comColetas([
      coleta("Papel A4", IMPORTADO, 19.3, { sourceKind: "OFFICIAL_SYSTEM", ...origem() }),
      coleta("Papel A4", MIDIA, 25),
    ]);
    renderizarPainel(PainelDasColetas, PRECOS_COLETADOS);

    const importada = await linhaDe("R$ 19,30");
    expect(await acoesDaLinha(importada)).toEqual(["Desconsiderar", "Retirar"]);

    const digitada = await linhaDe("R$ 25,00");
    expect(await acoesDaLinha(digitada)).toEqual(["Corrigir", "Desconsiderar", "Retirar"]);
    expect(digitada.queryByText(/resultado em/)).not.toBeInTheDocument();
    expect(digitada.queryByRole("link", { name: /Ver a compra/ })).not.toBeInTheDocument();
    expect(digitada.queryByText("Conferida")).not.toBeInTheDocument();
  });

  it.each([
    ["UNAVAILABLE", "Não conferida"],
    ["NOT_FOUND", "Não conferida"],
    ["CANCELLED", "Resultado cancelado na fonte"],
  ])("com a conferência %s, a etiqueta é '%s'", async (checkStatus, etiqueta) => {
    comColetas([
      coleta("Papel A4", IMPORTADO, 19.3, {
        sourceKind: "OFFICIAL_SYSTEM",
        ...origem({ checkStatus, verified: false }),
      }),
    ]);
    renderizarPainel(PainelDasColetas, PRECOS_COLETADOS);

    const linha = await linhaDe("R$ 19,30");
    expect(linha.getByText(etiqueta)).toBeInTheDocument();
    expect(linha.queryByText("Conferida")).not.toBeInTheDocument();
  });

  it.each([
    ["UNAVAILABLE", true],
    ["NOT_FOUND", true],
    ["CANCELLED", false],
  ])("com a conferência %s, Reconferir aparece: %s", async (checkStatus, aparece) => {
    comColetas([
      coleta("Papel A4", IMPORTADO, 19.3, {
        sourceKind: "OFFICIAL_SYSTEM",
        ...origem({ checkStatus, verified: false }),
      }),
    ]);
    renderizarPainel(PainelDasColetas, PRECOS_COLETADOS);

    const linha = await linhaDe("R$ 19,30");
    expect(linha.queryAllByRole("button", { name: "Reconferir" })).toHaveLength(aparece ? 1 : 0);
  });

  it.each([
    [{ checkStatus: "CANCELLED", resultStatus: "Compra revogada" }, "Compra revogada", false],
    [{ checkStatus: "CANCELLED", resultStatus: "Item fracassado" }, "Item fracassado", false],
    // A compra suspensa pode voltar a valer.
    [{ checkStatus: "CANCELLED", resultStatus: "Compra suspensa" }, "Compra suspensa", true],
    [
      { checkStatus: "CONFIRMED", marks: ["SITUATION_NOT_CHECKED"] },
      "Resultado confirmado. Reconfira se a compra ainda vale.",
      true,
    ],
  ])("a situação da compra na linha: %o (decisão 183)", async (extras, texto, reconfere) => {
    comColetas([
      coleta("Papel A4", IMPORTADO, 19.3, { sourceKind: "OFFICIAL_SYSTEM", ...origem({ verified: false, ...extras }) }),
    ]);
    renderizarPainel(PainelDasColetas, PRECOS_COLETADOS);

    const linha = await linhaDe("R$ 19,30");
    expect(linha.getByText(texto)).toBeInTheDocument();
    expect(linha.queryByText("Resultado cancelado na fonte")).not.toBeInTheDocument();
    expect(linha.queryAllByRole("button", { name: "Reconferir" })).toHaveLength(reconfere ? 1 : 0);
  });

  it("o preço conferido e o digitado não têm Reconferir", async () => {
    comColetas([
      coleta("Papel A4", IMPORTADO, 19.3, { sourceKind: "OFFICIAL_SYSTEM", ...origem() }),
      coleta("Papel A4", MIDIA, 25),
    ]);
    renderizarPainel(PainelDasColetas, PRECOS_COLETADOS);

    expect((await linhaDe("R$ 19,30")).queryByRole("button", { name: "Reconferir" })).not.toBeInTheDocument();
    expect((await linhaDe("R$ 25,00")).queryByRole("button", { name: "Reconferir" })).not.toBeInTheDocument();
  });

  it("Reconferir refaz a conferência no servidor e a linha passa a dizer o que ele respondeu", async () => {
    let conferida = false;
    const pedidos: string[] = [];
    const importada = () =>
      coleta("Papel A4", IMPORTADO, 19.3, {
        id: "coleta-importada",
        sourceKind: "OFFICIAL_SYSTEM",
        ...origem(conferida ? {} : { checkStatus: "UNAVAILABLE", verified: false }),
      });
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/price-quotes`, () => HttpResponse.json([importada()])),
      http.put(`${urlDaApi}/procurement-processes/:id/price-quotes/:coletaId/origin-check`, ({ params }) => {
        pedidos.push(String(params.coletaId));
        conferida = true;
        return HttpResponse.json(importada());
      }),
    );
    renderizarComAvisos(PainelDasColetas, PRECOS_COLETADOS);

    const linha = await linhaDe("R$ 19,30");
    expect(linha.getByText("Não conferida")).toBeInTheDocument();
    await userEvent.click(linha.getByRole("button", { name: "Reconferir" }));

    expect(await screen.findByText("Conferência refeita.")).toBeInTheDocument();
    await waitFor(async () => expect((await linhaDe("R$ 19,30")).getByText("Conferida")).toBeInTheDocument());
    expect((await linhaDe("R$ 19,30")).queryByRole("button", { name: "Reconferir" })).not.toBeInTheDocument();
    expect(pedidos).toEqual(["coleta-importada"]);
  });

  it("a reconferência recusada mostra a frase do servidor", async () => {
    comColetas([
      coleta("Papel A4", IMPORTADO, 19.3, {
        sourceKind: "OFFICIAL_SYSTEM",
        ...origem({ checkStatus: "UNAVAILABLE", verified: false }),
      }),
    ]);
    servidor.use(
      http.put(`${urlDaApi}/procurement-processes/:id/price-quotes/:coletaId/origin-check`, () =>
        HttpResponse.json(problema(400, PROCESSO_ENCERRADO), { status: 400 }),
      ),
    );
    renderizarComAvisos(PainelDasColetas, PRECOS_COLETADOS);

    await userEvent.click((await linhaDe("R$ 19,30")).getByRole("button", { name: "Reconferir" }));

    expect(await screen.findByText(PROCESSO_ENCERRADO)).toBeInTheDocument();
  });

  it("avisa quando o preço gravado deixou de ser o do registro copiado", async () => {
    comColetas([
      coleta("Papel A4", IMPORTADO, 18, { sourceKind: "OFFICIAL_SYSTEM", ...origem({ priceMatchesOrigin: false }) }),
    ]);
    renderizarPainel(PainelDasColetas, PRECOS_COLETADOS);

    expect((await linhaDe("R$ 18,00")).getByText("Preço alterado depois da importação")).toBeInTheDocument();
  });

  it("sem órgão e sem link que a tela possa abrir, mostra a base e a data, sem link", async () => {
    comColetas([
      coleta("Papel A4", IMPORTADO, 19.3, {
        sourceKind: "OFFICIAL_SYSTEM",
        ...origem({ buyerName: null, buyerUf: null, publicLink: "javascript:alert(1)" }),
      }),
    ]);
    renderizarPainel(PainelDasColetas, PRECOS_COLETADOS);

    const linha = await linhaDe("R$ 19,30");
    expect(linha.getByText("Compras.gov.br · resultado em 21/10/2026")).toBeInTheDocument();
    expect(linha.queryByRole("link")).not.toBeInTheDocument();
  });

  it("o preço que veio da busca por texto mostra o PNCP como base, com o link da compra", async () => {
    comColetas([
      coleta("Papel A4", "Contratações similares (PNCP) - compra 49910813000108-1-000010/2025, item 30", 19.3, {
        sourceKind: "SIMILAR_CONTRACT",
        ...origem({ base: "PNCP_INDEX", recordId: "49910813000108-1-000010/2025#30#1", purchaseId: null }),
      }),
    ]);
    renderizarPainel(PainelDasColetas, PRECOS_COLETADOS);

    const linha = await linhaDe("R$ 19,30");
    expect(linha.getByText("PNCP · CAMARA MUNICIPAL DE POA - SP (SP) · resultado em 21/10/2026")).toBeInTheDocument();
    expect(linha.getByRole("link", { name: "Ver a compra (abre em outra aba)" })).toHaveAttribute(
      "href",
      "https://pncp.gov.br/app/editais/49910813000108/2025/10",
    );
    expect(linha.getByText("Conferida")).toBeInTheDocument();
  });

  it("a base que a tela ainda não conhece aparece como 'Base pública'", async () => {
    comColetas([
      coleta("Papel A4", IMPORTADO, 19.3, { sourceKind: "OFFICIAL_SYSTEM", ...origem({ base: "PNCP_CONTRACTS" }) }),
    ]);
    renderizarPainel(PainelDasColetas, PRECOS_COLETADOS);

    expect(
      (await linhaDe("R$ 19,30")).getByText("Base pública · CAMARA MUNICIPAL DE POA - SP (SP) · resultado em 21/10/2026"),
    ).toBeInTheDocument();
  });

  it("o preço de compra com Ata em vigor na importação não é marcado como antigo (§182)", async () => {
    comColetas([
      coleta("Papel A4", IMPORTADO, 19.3, {
        sourceKind: "SIMILAR_CONTRACT",
        ...origem({ resultDate: mesesAtras(14), marks: ["REGISTRY_IN_FORCE"] }),
      }),
    ]);
    renderizarPainel(PainelDasColetas, PRECOS_COLETADOS);

    const linha = await linhaDe("R$ 19,30");
    expect(linha.getByText("Ata em vigor na importação")).toBeInTheDocument();
    expect(linha.queryByText("Resultado há mais de um ano")).not.toBeInTheDocument();
  });

  it("o prazo de um ano conta da data do resultado, e não do dia da importação", async () => {
    const hoje = new Date().toISOString();
    comColetas([
      coleta("Papel A4", IMPORTADO, 19.3, {
        sourceKind: "OFFICIAL_SYSTEM",
        collectedAt: hoje,
        ...origem({ resultDate: mesesAtras(13) }),
      }),
      coleta("Papel A4", IMPORTADO, 21.5, {
        sourceKind: "OFFICIAL_SYSTEM",
        collectedAt: hoje,
        ...origem({ recordId: "13537192", resultDate: mesesAtras(11) }),
      }),
      coleta("Papel A4", MIDIA, 25, { collectedAt: `${mesesAtras(13)}T12:00:00Z` }),
    ]);
    renderizarPainel(PainelDasColetas, PRECOS_COLETADOS);

    expect((await linhaDe("R$ 19,30")).getByText("Resultado há mais de um ano")).toBeInTheDocument();
    const recente = await linhaDe("R$ 21,50");
    expect(recente.queryByText("Resultado há mais de um ano")).not.toBeInTheDocument();
    expect(recente.queryByText("Coletado há mais de um ano")).not.toBeInTheDocument();
    // O preço digitado segue com a data da coleta e a frase de antes.
    expect((await linhaDe("R$ 25,00")).getByText("Coletado há mais de um ano")).toBeInTheDocument();
  });

  it("desconsiderado, sai do cálculo com o motivo e a origem continua na linha", async () => {
    comColetas([
      coleta("Papel A4", IMPORTADO, 19.3, {
        sourceKind: "OFFICIAL_SYSTEM",
        ...origem(),
        ...desconsiderado("Compra de outro porte."),
      }),
    ]);
    renderizarPainel(PainelDasColetas, PRECOS_COLETADOS);

    const linha = await linhaDe("R$ 19,30");
    expect(linha.getByText("Desconsiderado no cálculo")).toBeInTheDocument();
    expect(linha.getByText("Motivo: Compra de outro porte.")).toBeInTheDocument();
    expect(linha.getByText("Conferida")).toBeInTheDocument();
    expect(linha.getByRole("link", { name: /Ver a compra/ })).toBeInTheDocument();
    expect(await acoesDaLinha(linha)).toEqual(["Reconsiderar", "Retirar"]);
  });

  it("com o processo encerrado a origem segue à vista, sem botão de alterar", async () => {
    comProcessoEncerrado();
    comColetas([coleta("Papel A4", IMPORTADO, 19.3, { sourceKind: "OFFICIAL_SYSTEM", ...origem() })]);
    renderizarPainel(PainelDasColetas, PRECOS_COLETADOS);

    const linha = await linhaDe("R$ 19,30");
    expect(linha.getByText("Conferida")).toBeInTheDocument();
    expect(linha.getByRole("link", { name: /Ver a compra/ })).toBeInTheDocument();
    for (const botao of [/^Opções/, "Corrigir", "Desconsiderar", "Reconsiderar", /Retirar/]) {
      expect(linha.queryByRole("button", { name: botao })).not.toBeInTheDocument();
    }
  });
});

describe("busca de preços em base pública", () => {
  it("Buscar Preços abre a busca ao lado de Mais Opções, e Fechar a tira da tela", async () => {
    comColetas([]);
    comConsolidacao([PAPEL_NA_DEMANDA]);
    renderizarPainel(PainelDasColetas, PRECOS_COLETADOS);

    await userEvent.click(await screen.findByRole("button", { name: "Buscar Preços" }));

    const busca = within(screen.getByRole("region", { name: "Buscar Preços em Base Pública" }));
    expect(busca.getByRole("button", { name: "Buscar" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Buscar Preços" })).not.toBeInTheDocument();
    // O preço digitado segue ao alcance com a busca aberta.
    expect(screen.getByRole("button", { name: "Mais Opções" })).toBeInTheDocument();

    await userEvent.click(busca.getByRole("button", { name: "Fechar" }));

    expect(screen.queryByRole("region", { name: "Buscar Preços em Base Pública" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Buscar Preços" })).toBeInTheDocument();
  });

  it("com o processo encerrado não há busca nem Reconferir", async () => {
    comProcessoEncerrado();
    comColetas([
      coleta("Papel A4", "Compras.gov.br", 19.3, {
        sourceKind: "OFFICIAL_SYSTEM",
        ...origem({ checkStatus: "UNAVAILABLE", verified: false }),
      }),
    ]);
    renderizarPainel(PainelDasColetas, PRECOS_COLETADOS);

    const linha = await linhaDe("R$ 19,30");
    await screen.findByText(/O processo está encerrado/);
    expect(screen.queryByRole("button", { name: "Buscar Preços" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Registrar Preço" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Mais Opções" })).not.toBeInTheDocument();
    expect(linha.queryByRole("button", { name: "Reconferir" })).not.toBeInTheDocument();
  });
});

describe("preços coletados com o processo encerrado", () => {
  it("a pesquisa só é lida: somem os botões de alterar, e baixar o documento continua", async () => {
    comProcessoEncerrado();
    comColetas([
      coleta("Papel A4", PAINEL, 24, {
        file: { fileName: "painel-de-precos.png", mediaType: "image/png", byteSize: 2048, sha256: "a".repeat(64) },
      }),
      coleta("Papel A4", MIDIA, 25),
      coleta("Papel A4", FORNECEDORES, 90, desconsiderado("Preço muito acima dos demais.")),
    ]);
    renderizarPainel(PainelDasColetas, PRECOS_COLETADOS);

    expect(await screen.findByText(PROCESSO_ENCERRADO)).toBeInTheDocument();
    const comDocumento = await linhaDe("R$ 24,00");
    expect(comDocumento.getByRole("button", { name: "Baixar" })).toBeEnabled();
    // O que foi registrado continua à vista, com o motivo do preço desconsiderado.
    expect(screen.getAllByText("Sem documento de suporte")).toHaveLength(2);
    expect(screen.getByText("Motivo: Preço muito acima dos demais.")).toBeInTheDocument();

    for (const botao of [
      "Registrar Preço",
      "Mais Opções",
      /^Opções/,
      "Corrigir",
      "Desconsiderar",
      "Reconsiderar",
      /Retirar/,
      /Anexar comprovante/,
      /Substituir/,
    ]) {
      expect(screen.queryByRole("button", { name: botao })).not.toBeInTheDocument();
    }
    expect(screen.queryByLabelText(/Documento de suporte de/)).not.toBeInTheDocument();
  });

  it("o preço digitado e não gravado não reabre o formulário", async () => {
    comColetas([]);
    comConsolidacao([PAPEL_NA_DEMANDA]);
    renderizarPainel(PainelDasColetas, PRECOS_COLETADOS);
    await abrirORegistro();
    await userEvent.type(screen.getByLabelText(/Preço Obtido/), "2490");
    cleanup();

    comProcessoEncerrado();
    renderizarPainel(PainelDasColetas, PRECOS_COLETADOS);

    expect(await screen.findByText(PROCESSO_ENCERRADO)).toBeInTheDocument();
    expect(screen.queryByLabelText(/Preço Obtido/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Registrar Preço" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Mais Opções" })).not.toBeInTheDocument();
    // Sem o formulário na tela, o vazio é dito: o rascunho na aba não o esconde.
    expect(screen.getByText("Nenhum preço coletado.")).toBeInTheDocument();
  });
});

describe("o aviso do processo encerrado na pesquisa de preços", () => {
  const DESFAZER_O_REGISTRO = "Se o registro foi engano, desfaça-o em Decisão da Autoridade.";

  it("encerrado sem decisão da autoridade, manda reabrir e leva à página do processo, onde se reabre", async () => {
    comProcessoEncerrado();
    comColetas([coleta("Papel A4", PAINEL, 24)]);
    renderizarPainel(PainelDasColetas, PRECOS_COLETADOS);

    expect(await screen.findByText(PROCESSO_ENCERRADO)).toBeInTheDocument();
    // A âncora vem depois da consulta: a capa rola até o cartão "Reabrir Processo", que fica perto do fim.
    expect(screen.getByRole("link", { name: ABRIR_O_PROCESSO })).toHaveAttribute(
      "href",
      `/processos/detalhe?id=${PROCESSO}#reabrir-processo`,
    );
  });

  it("o retorno para saneamento não encerra: encerrado depois dele, o processo reabre", async () => {
    comProcessoEncerrado(decisaoDaAutoridade("SANITATION"));
    comColetas([coleta("Papel A4", PAINEL, 24)]);
    renderizarPainel(PainelDasColetas, PRECOS_COLETADOS);

    expect(await screen.findByText(PROCESSO_ENCERRADO)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: ABRIR_O_PROCESSO })).toBeInTheDocument();
  });

  it.each([
    ["ARCHIVED", "arquivado"],
    ["REVOKED", "revogado"],
    ["ANNULLED", "anulado"],
  ] as const)(
    "encerrado por decisão da autoridade (%s), não manda reabrir: o processo não reabre",
    async (desfecho, rotulo) => {
      // Regressão: o aviso dizia sempre "Reabra-o", e o processo decidido pela autoridade não é reaberto.
      comProcessoEncerrado(decisaoDaAutoridade(desfecho));
      comColetas([coleta("Papel A4", PAINEL, 24)]);
      renderizarPainel(PainelDasColetas, PRECOS_COLETADOS);

      expect(
        await screen.findByText(
          `O processo foi ${rotulo} por decisão da autoridade e não é reaberto. ${DESFAZER_O_REGISTRO}`,
        ),
      ).toBeInTheDocument();
      expect(screen.queryByText(/Reabra-o/)).not.toBeInTheDocument();
      expect(screen.queryByRole("link", { name: ABRIR_O_PROCESSO })).not.toBeInTheDocument();
      // A pesquisa segue só para leitura.
      expect(screen.getByText("R$ 24,00")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Registrar Preço" })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Mais Opções" })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Corrigir" })).not.toBeInTheDocument();
    },
  );

  it("decidido pela autoridade e com processo novo aberto a partir dele, aponta o processo novo", async () => {
    comProcessoEncerrado({ ...decisaoDaAutoridade("ARCHIVED"), ...PROCESSO_NOVO });
    comColetas([coleta("Papel A4", PAINEL, 24)]);
    renderizarPainel(PainelDasColetas, PRECOS_COLETADOS);

    expect(
      await screen.findByText(
        "O processo foi arquivado por decisão da autoridade e não é reaberto."
          + " O processo novo PROC-2026-000011 segue a partir dele.",
      ),
    ).toBeInTheDocument();
    // Com o processo novo aberto o registro não se desfaz mais: o aviso não oferece esse caminho.
    expect(screen.queryByText(new RegExp(DESFAZER_O_REGISTRO))).not.toBeInTheDocument();
    expect(screen.queryByText(/Reabra-o/)).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: ABRIR_O_PROCESSO })).not.toBeInTheDocument();
  });

  it("com o processo em andamento, não há aviso nem link", async () => {
    comColetas([coleta("Papel A4", PAINEL, 24)]);
    renderizarPainel(PainelDasColetas, PRECOS_COLETADOS);

    expect(await screen.findByRole("button", { name: "Mais Opções" })).toBeInTheDocument();
    expect(screen.queryByText(/O processo está encerrado/)).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: ABRIR_O_PROCESSO })).not.toBeInTheDocument();
  });
});

describe("registrar preço sem item na demanda consolidada", () => {
  it("o formulário diz onde cadastrar os itens e leva ao processo, em vez de um campo morto", async () => {
    comColetas([]);
    comConsolidacao([]);
    renderizarPainel(PainelDasColetas, PRECOS_COLETADOS);

    await abrirORegistro();

    expect(await screen.findByText(/O processo ainda não tem itens\./)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Abrir a Demanda Consolidada" })).toHaveAttribute(
      "href",
      `/processos/detalhe?id=${PROCESSO}#demanda`,
    );
    expect(screen.queryByLabelText(/Item Pesquisado/)).not.toBeInTheDocument();
    const registrar = screen.getByRole("button", { name: "Registrar Preço" });
    expect(registrar).toBeDisabled();
    expect(registrar).toHaveAccessibleDescription("O processo ainda não tem itens na Demanda Consolidada.");
  });

  it("com item na demanda, o aviso não aparece e o item é escolhido da lista", async () => {
    comColetas([]);
    comConsolidacao([PAPEL_NA_DEMANDA]);
    renderizarPainel(PainelDasColetas, PRECOS_COLETADOS);

    await abrirORegistro();

    expect(await screen.findByRole("button", { name: "Item Pesquisado" })).toBeInTheDocument();
    expect(screen.queryByText(/O processo ainda não tem itens/)).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Abrir a Demanda Consolidada" })).not.toBeInTheDocument();
  });

  it("quando a consulta dos itens falha, a tela não afirma que o processo está sem itens", async () => {
    comColetas([]);
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/demand-consolidation`, () =>
        HttpResponse.json(problema(500, "Erro interno."), { status: 500 }),
      ),
    );
    renderizarPainel(PainelDasColetas, PRECOS_COLETADOS);

    await abrirORegistro();

    expect(await screen.findByPlaceholderText("Não foi possível carregar os itens do processo.")).toBeDisabled();
    expect(screen.queryByText(/O processo ainda não tem itens/)).not.toBeInTheDocument();
    // O botão travado diz a causa real, e não pede uma escolha que o campo desabilitado não deixa fazer.
    const registrar = screen.getByRole("button", { name: "Registrar Preço" });
    expect(registrar).toBeDisabled();
    expect(registrar).toHaveAccessibleDescription(
      "Não foi possível carregar os itens do processo. Recarregue a página.",
    );
    expect(screen.queryByText("Informe a que item este preço se refere.")).not.toBeInTheDocument();
  });

  it("enquanto os itens carregam, o botão travado diz que está carregando", async () => {
    comColetas([]);
    const liberar = presa("demand-consolidation", { items: [PAPEL_NA_DEMANDA], incongruences: [] });
    renderizarPainel(PainelDasColetas, PRECOS_COLETADOS);

    await abrirORegistro();

    const registrar = screen.getByRole("button", { name: "Registrar Preço" });
    expect(registrar).toBeDisabled();
    expect(registrar).toHaveAccessibleDescription("Carregando os itens do processo...");

    liberar();
    // Com os itens lidos, o que falta é a escolha.
    await waitFor(() => expect(registrar).toHaveAccessibleDescription("Informe a que item este preço se refere."));
  });
});

describe("análise crítica", () => {
  it("mostra menor, média, mediana e maior por item", async () => {
    comColetas([
      coleta("Papel A4", PAINEL, 20),
      coleta("Papel A4", MIDIA, 30),
      coleta("Papel A4", FORNECEDORES, 40),
    ]);
    comPrecoDeReferencia(referenciaApi());
    renderizarPainel(PainelDaAnaliseCritica, ANALISE_CRITICA);

    expect(await screen.findByText("R$ 20,00")).toBeInTheDocument();
    expect(screen.getAllByText("R$ 30,00")).toHaveLength(2);
    expect(screen.getByText("R$ 40,00")).toBeInTheDocument();
  });

  it("sem a conferência do servidor, diz que não descarta preço sozinha: manter ou desconsiderar é de quem responde pelos autos", async () => {
    comConferenciaDaPesquisaEmErro();
    comColetas([
      coleta("Papel A4", PAINEL, 24),
      coleta("Papel A4", MIDIA, 25),
      coleta("Papel A4", FORNECEDORES, 90, { id: "caro" }),
    ]);
    comPrecoDeReferencia(
      referenciaDoPapel({ highest: 90, mean: 46.33, variationPercent: 275, deviatingQuoteIds: ["caro"] }),
    );
    renderizarPainel(PainelDaAnaliseCritica, ANALISE_CRITICA);

    const aviso = await screen.findByText(/Há preços que destoam da mediana/);
    expect(aviso).toHaveTextContent(
      "Justifique aqui ou desconsidere em Preços Coletados.",
    );
  });

  it("o preço desconsiderado sai da estatística e é contado à parte", async () => {
    comColetas([
      coleta("Papel A4", PAINEL, 28),
      coleta("Papel A4", MIDIA, 30),
      coleta("Papel A4", SIMILARES, 32),
      coleta("Papel A4", FORNECEDORES, 300, desconsiderado("Proposta para a caixa com dez resmas.")),
    ]);
    comPrecoDeReferencia(
      referenciaDoPapel({ lowest: 28, highest: 32, mean: 30, median: 30, variationPercent: 14.3 }, { quotes: 4 }),
    );
    renderizarPainel(PainelDaAnaliseCritica, ANALISE_CRITICA);

    const celulas = await celulasDaLinha(/Papel A4/);
    // Considerados, menor, média, mediana e maior: os R$ 300,00 não entram em nenhum.
    expect(celulas.slice(1)).toEqual(["3", "R$ 28,00", "R$ 30,00", "R$ 30,00", "R$ 32,00", "-"]);
    expect(screen.getByText("1 desconsiderado(s)")).toBeInTheDocument();
    expect(screen.queryByText(/Há preços que destoam da mediana/)).not.toBeInTheDocument();
  });

  it("item com todos os preços desconsiderados fica sem estatística, e não com zeros", async () => {
    comConferenciaDaPesquisaEmErro();
    comColetas([coleta("Caneta", FORNECEDORES, 2, desconsiderado("Proposta vencida."))]);
    // Sem preço considerado o servidor não manda série.
    comPrecoDeReferencia(
      referenciaApi({
        items: [
          itemDaReferenciaApi({
            itemId: "item-caneta",
            description: "Caneta",
            quotes: 1,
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
    );
    renderizarPainel(PainelDaAnaliseCritica, ANALISE_CRITICA);

    expect((await celulasDaLinha(/Caneta/)).slice(1)).toEqual(["0", "-", "-", "-", "-", "-"]);
    expect(screen.queryByText("R$ 0,00")).not.toBeInTheDocument();
    // Nenhum preço considerado também é menos de três.
    expect(screen.getByText(/Item com menos de três preços/)).toBeInTheDocument();
  });

  it("sem a conferência do servidor, avisa da série curta e escreve a análise", async () => {
    comConferenciaDaPesquisaEmErro();
    comColetas([coleta("Papel A4", PAINEL, 24)]);
    comPrecoDeReferencia(
      referenciaDoPapel(
        { count: 1, highest: 24, mean: 24, median: 24, variationPercent: 0, shortSeries: true },
        { quotes: 1, considered: 1 },
      ),
    );
    const setRascunho = renderizarPainel(PainelDaAnaliseCritica, ANALISE_CRITICA);

    expect(await screen.findByText(/Item com menos de três preços/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Preencher com dados do processo" }));
    const texto = setRascunho.mock.calls[0]?.[0] as string;
    expect(texto).toContain("na forma do Art. 23 da Lei nº 14.133/2021");
    expect(texto).toContain("Papel A4 | 1 | R$ 24,00 | R$ 24,00 | R$ 24,00 | R$ 24,00 | ");
    expect(texto).toContain("Papel A4: [Justificar a apuração sobre conjunto de menos de três preços");
  });

  it("a média é a do servidor: R$ 10,00 e R$ 10,01 dão R$ 10,01 na análise, no texto e na seção 5", async () => {
    // Regressão: a tela somava em ponto flutuante, (10 + 10,01) / 2 dava 10,004999..., e a análise dizia
    // R$ 10,00 onde a seção 5, o ETP, o TR e a capa diziam R$ 10,01.
    comColetas([coleta("Papel A4", PAINEL, 10), coleta("Papel A4", MIDIA, 10.01)]);
    comEstimativaQueGrava({ priceEstimationMethod: "MEAN" });
    comPrecoDeReferencia(
      referenciaApi({
        items: [
          itemDaReferenciaApi({
            quotes: 2,
            considered: 2,
            series: serieApi({
              count: 2,
              lowest: 10,
              highest: 10.01,
              mean: 10.01,
              median: 10.01,
              variationPercent: 0.1,
              shortSeries: true,
            }),
            unitPrice: 10.01,
            subtotal: 1001,
          }),
        ],
        total: 1001,
      }),
    );
    const setRascunho = renderizarPainel(PainelDaAnaliseCritica, ANALISE_CRITICA);

    // Considerados, menor, média, mediana e maior.
    expect((await celulasDaLinha(/Papel A4/)).slice(1)).toEqual([
      "2",
      "R$ 10,00",
      "R$ 10,01",
      "R$ 10,01",
      "R$ 10,01",
      "-",
    ]);
    await userEvent.click(screen.getByRole("button", { name: "Preencher com dados do processo" }));
    expect(setRascunho.mock.calls[0]?.[0]).toContain(
      "Papel A4 | 2 | R$ 10,00 | R$ 10,01 | R$ 10,01 | R$ 10,01 | 0,1%",
    );
    cleanup();

    renderizarPainel(PainelDoPrecoDeReferencia, PRECO_DE_REFERENCIA);

    // Item, preço apurado, quantidade e total: o mesmo R$ 10,01.
    expect((await celulasDaLinha(/Papel A4/)).slice(1)).toEqual(["R$ 10,01", "100,00", "R$ 1.001,00"]);
  });

  it("o total é preliminar enquanto a Cotação não é concluída com estes preços (§199)", async () => {
    const calculo = referenciaDoPapel({ lowest: 10, highest: 10, mean: 10, median: 10 });
    comPrecoDeReferencia({ ...calculo, preliminary: true });
    renderizarPainel(PainelDoPrecoDeReferencia, PRECO_DE_REFERENCIA);
    expect(
      await screen.findByText("Valor preliminar: falta concluir a Cotação com estes preços."),
    ).toBeInTheDocument();
    cleanup();

    comPrecoDeReferencia(calculo);
    renderizarPainel(PainelDoPrecoDeReferencia, PRECO_DE_REFERENCIA);
    expect(await screen.findByText(/Preço de referência total/)).toBeInTheDocument();
    expect(screen.queryByText(/Valor preliminar/)).not.toBeInTheDocument();
  });

  it("a variação é a do servidor: de R$ 20,00 a R$ 20,15 são 0,8%, e não os 0,7% da conta da tela", async () => {
    comColetas([coleta("Papel A4", PAINEL, 20), coleta("Papel A4", MIDIA, 20.15), coleta("Papel A4", NOTAS, 20.1)]);
    comPrecoDeReferencia(
      referenciaDoPapel({ lowest: 20, highest: 20.15, mean: 20.08, median: 20.1, variationPercent: 0.8 }),
    );
    const setRascunho = renderizarPainel(PainelDaAnaliseCritica, ANALISE_CRITICA);

    await userEvent.click(await screen.findByRole("button", { name: "Preencher com dados do processo" }));
    expect(setRascunho.mock.calls[0]?.[0]).toContain(
      "Papel A4 | 3 | R$ 20,00 | R$ 20,15 | R$ 20,08 | R$ 20,10 | 0,8%",
    );
  });

  it("em 25% exatos da mediana não há destoante: nem o aviso, nem a lacuna de critério no texto", async () => {
    comColetas([coleta("Papel A4", PAINEL, 1.2), coleta("Papel A4", MIDIA, 1.2), coleta("Papel A4", FORNECEDORES, 1.5)]);
    comPrecoDeReferencia(
      referenciaDoPapel({ lowest: 1.2, highest: 1.5, mean: 1.3, median: 1.2, variationPercent: 25 }),
    );
    const setRascunho = renderizarPainel(PainelDaAnaliseCritica, ANALISE_CRITICA);

    expect((await celulasDaLinha(/Papel A4/)).slice(1)).toEqual([
      "3",
      "R$ 1,20",
      "R$ 1,30",
      "R$ 1,20",
      "R$ 1,50",
      "-",
    ]);
    expect(screen.queryByText(/Há preços que destoam da mediana/)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Preencher com dados do processo" }));
    expect(setRascunho.mock.calls[0]?.[0]).not.toContain("destoam da mediana");
  });

  it("o item que saiu da demanda também tem a série do servidor", async () => {
    comColetas([coleta("Grampeador", PAINEL, 30), coleta("Grampeador", MIDIA, 34), coleta("Grampeador", NOTAS, 38)]);
    comPrecoDeReferencia(
      referenciaApi({
        items: [
          itemDaReferenciaApi({
            itemId: "item-grampeador",
            description: "Grampeador",
            quantity: null,
            series: serieApi({ lowest: 30, highest: 38, mean: 34, median: 34, variationPercent: 26.7 }),
            unitPrice: null,
            subtotal: null,
            pending: "NOT_IN_DEMAND",
          }),
        ],
        total: 0,
        complete: false,
      }),
    );
    renderizarPainel(PainelDaAnaliseCritica, ANALISE_CRITICA);

    expect((await celulasDaLinha(/Grampeador/)).slice(1)).toEqual([
      "3",
      "R$ 30,00",
      "R$ 34,00",
      "R$ 34,00",
      "R$ 38,00",
      "-",
    ]);
  });

  it("enquanto o cálculo carrega, não mostra número nem oferece escrever a análise", async () => {
    comColetas([coleta("Papel A4", PAINEL, 24)]);
    const liberar = presa("price-reference", referenciaApi());
    renderizarPainel(PainelDaAnaliseCritica, ANALISE_CRITICA, "Texto já escrito.");

    expect(await screen.findByText("Calculando o preço de referência...")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Preencher com dados do processo" })).not.toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: ANALISE_CRITICA })).toHaveValue("Texto já escrito.");

    liberar();
    expect(await screen.findByRole("button", { name: "Preencher com dados do processo" })).toBeInTheDocument();
    expect(screen.getByText("R$ 20,00")).toBeInTheDocument();
  });

  it("com o cálculo em erro, diz o erro no lugar da tabela, e o texto e a IA seguem", async () => {
    comColetas([coleta("Papel A4", PAINEL, 24)]);
    comErroEm("price-reference", "O cálculo do preço de referência falhou.");
    renderizarPainel(PainelDaAnaliseCritica, ANALISE_CRITICA, "Texto já escrito.");

    expect(
      await screen.findByText("Não foi possível calcular o preço de referência. O cálculo do preço de referência falhou."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.queryByText(/Item com menos de três preços/)).not.toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: ANALISE_CRITICA })).toHaveValue("Texto já escrito.");
    expect(screen.getByRole("button", { name: "Gerar com IA" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Preencher com dados do processo" })).not.toBeInTheDocument();
  });

  it("com a consulta dos preços em erro, diz o erro e não afirma que não há preço coletado", async () => {
    comErroEm("price-quotes", "O banco de dados não respondeu.");
    renderizarPainel(PainelDaAnaliseCritica, ANALISE_CRITICA, "Texto já escrito.");

    expect(
      await screen.findByText("Não foi possível listar os preços coletados. O banco de dados não respondeu."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Nenhum preço coletado/)).not.toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: ANALISE_CRITICA })).toHaveValue("Texto já escrito.");
    expect(screen.getByRole("button", { name: "Gerar com IA" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Preencher com dados do processo" })).not.toBeInTheDocument();
  });

  it("com o cálculo em cache e a releitura em voo, não oferece escrever a análise com os números antigos", async () => {
    comColetas([coleta("Papel A4", PAINEL, 20), coleta("Papel A4", MIDIA, 30), coleta("Papel A4", FORNECEDORES, 40)]);
    // O que ficou da visita anterior: menor R$ 20,00, média R$ 30,00, maior R$ 40,00.
    comPrecoDeReferencia(referenciaApi());
    const queryClient = clienteDeConsultas();
    queryClient.setQueryData(chaves.precoDeReferencia(PROCESSO), await consultarPrecoDeReferencia(PROCESSO));
    // Depois disso o preço de R$ 40,00 foi corrigido para R$ 36,00.
    const liberar = presa(
      "price-reference",
      referenciaDoPapel({ lowest: 20, highest: 36, mean: 28.67, median: 30, variationPercent: 80 }),
    );
    const setRascunho = renderizarPainel(PainelDaAnaliseCritica, ANALISE_CRITICA, "", vi.fn(), queryClient);

    expect(await screen.findByText("R$ 40,00")).toBeInTheDocument();
    await new Promise((fim) => setTimeout(fim, 50));
    expect(screen.queryByRole("button", { name: "Preencher com dados do processo" })).not.toBeInTheDocument();

    liberar();
    expect(await screen.findByText("R$ 36,00")).toBeInTheDocument();
    await userEvent.click(await screen.findByRole("button", { name: "Preencher com dados do processo" }));
    const texto = setRascunho.mock.calls[0]?.[0] as string;
    expect(texto).toContain("R$ 28,67");
    expect(texto).not.toContain("R$ 40,00");
  });

  it("sem coleta, manda registrar", async () => {
    comColetas([]);
    renderizarPainel(PainelDaAnaliseCritica, ANALISE_CRITICA);

    expect(await screen.findByText(/Nenhum preço coletado/)).toBeInTheDocument();
  });
});

describe("metodologia e preço de referência", () => {
  /**
   * Três preços (46,00, 49,90 e 51,00): a média é 48,9666..., que o servidor arredonda para
   * 48,97 antes de multiplicar. A conta sem arredondar daria R$ 97.933,33.
   */
  const CANETA = itemDaReferenciaApi({
    itemId: "item-caneta",
    description: "Caneta esferográfica azul, caixa com 50",
    unit: "CX",
    quantity: 2000,
    series: {
      count: 3,
      lowest: 46,
      highest: 51,
      mean: 48.97,
      median: 49.9,
      variationPercent: 10.9,
      shortSeries: false,
      deviatingQuoteIds: [],
    },
    unitPrice: 48.97,
    subtotal: 97940,
  });

  /**
   * 12,5 m³ a R$ 131,45 são R$ 1.643,125: o servidor arredonda o meio centavo para cima, e a
   * mesma multiplicação em ponto flutuante na tela daria R$ 1.643,12.
   */
  const AREIA = itemDaReferenciaApi({
    itemId: "item-areia",
    description: "Areia média lavada",
    unit: "M3",
    quantity: 12.5,
    series: {
      count: 3,
      lowest: 128,
      highest: 135.9,
      mean: 131.45,
      median: 130.45,
      variationPercent: 6.2,
      shortSeries: false,
      deviatingQuoteIds: [],
    },
    unitPrice: 131.45,
    subtotal: 1643.13,
  });

  it("com a forma declarada, mostra o preço, a quantidade, o subtotal e o total que o servidor calculou", async () => {
    comEstimativaQueGrava({ priceEstimationMethod: "MEAN" });
    comPrecoDeReferencia(referenciaApi({ items: [CANETA, AREIA], total: 99583.13 }));
    renderizarPainel(PainelDoPrecoDeReferencia, PRECO_DE_REFERENCIA);

    expect(await celulasDaLinha(/Caneta esferográfica azul/)).toEqual([
      "Caneta esferográfica azul, caixa com 50",
      "R$ 48,97",
      "2.000,00",
      "R$ 97.940,00",
    ]);
    expect(await celulasDaLinha(/Areia média lavada/)).toEqual([
      "Areia média lavada",
      "R$ 131,45",
      "12,50",
      "R$ 1.643,13",
    ]);
    const total = screen.getByText(/Preço de referência total/);
    expect(total).toHaveTextContent("R$ 99.583,13");
    expect(total).toHaveTextContent("Média dos preços obtidos");
    expect(screen.getByText("Embasa a estimativa do ETP e do TR")).toBeInTheDocument();
    // A tela não refaz a conta do servidor.
    expect(screen.queryByText("R$ 97.933,33")).not.toBeInTheDocument();
    expect(screen.queryByText("R$ 1.643,12")).not.toBeInTheDocument();
  });

  it("o total é o campo que o servidor mandou: a tela não soma as linhas", async () => {
    // Um centavo acima da soma das linhas, de propósito: só o total da resposta chega a este número.
    comEstimativaQueGrava({ priceEstimationMethod: "MEAN" });
    comPrecoDeReferencia(referenciaApi({ items: [CANETA, AREIA], total: 99583.14 }));
    renderizarPainel(PainelDoPrecoDeReferencia, PRECO_DE_REFERENCIA);

    expect(await screen.findByText(/Preço de referência total/)).toHaveTextContent("R$ 99.583,14");
  });

  it.each([
    ["MEDIAN", "Mediana dos preços obtidos"],
    ["LOWEST", "Menor dos preços obtidos"],
  ])("o total diz a forma de cálculo que o servidor aplicou (%s)", async (method, rotulo) => {
    comEstimativaQueGrava({ priceEstimationMethod: method });
    comPrecoDeReferencia(referenciaApi({ method }));
    renderizarPainel(PainelDoPrecoDeReferencia, PRECO_DE_REFERENCIA);

    expect(await screen.findByText(/Preço de referência total/)).toHaveTextContent(rotulo);
  });

  it("com a forma de cálculo que esta versão da tela não conhece, mostra os números do servidor, sem rótulo e sem pedir a declaração", async () => {
    // Servidor da API mais novo: a forma está declarada no processo, e a tela não sabe o nome dela.
    comEstimativaQueGrava({ priceEstimationMethod: "TRIMMED_MEAN" });
    comPrecoDeReferencia(referenciaApi({ method: "TRIMMED_MEAN" }));
    const setRascunho = renderizarPainel(PainelDoPrecoDeReferencia, PRECO_DE_REFERENCIA);

    expect(await celulasDaLinha(/Papel A4/)).toEqual(["Papel A4", "R$ 30,00", "100,00", "R$ 3.000,00"]);
    const total = screen.getByText(/Preço de referência total/);
    expect(total).toHaveTextContent("R$ 3.000,00");
    expect(total).not.toHaveTextContent(/dos preços obtidos/);
    expect(screen.getByText(VALOR_COMPLETO)).toBeInTheDocument();
    // A forma já está declarada: a tela não a pede de novo, nem mostra as três formas no lugar do preço.
    expect(screen.queryByText(/Declare abaixo a forma de cálculo\./)).not.toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: "Mediana" })).not.toBeInTheDocument();

    // A memória sai com os números do servidor, sem pedir a declaração e sem nomear a forma.
    await userEvent.click(await screen.findByRole("button", { name: "Preencher com dados do processo" }));
    const texto = setRascunho.mock.calls[0]?.[0] as string;
    expect(texto).toContain("Os preços de referência foram apurados pela forma de cálculo declarada no processo");
    expect(texto).toContain("Preço de referência total da contratação: R$ 3.000,00.");
    expect(texto).not.toContain("[Declarar a forma de cálculo");
  });

  it("sem forma declarada, mostra as três formas, pede a declaração e não mostra total nenhum", async () => {
    comPrecoDeReferencia(
      referenciaSemMetodoApi({ items: [{ ...CANETA, unitPrice: null, subtotal: null, pending: "NO_METHOD" }] }),
    );
    renderizarPainel(PainelDoPrecoDeReferencia, PRECO_DE_REFERENCIA);

    expect(
      await screen.findByText("Declare abaixo a forma de cálculo."),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("columnheader").map((coluna) => coluna.textContent)).toEqual([
      "Item",
      "Considerados",
      "Média",
      "Mediana",
      "Menor Preço",
    ]);
    expect(await celulasDaLinha(/Caneta esferográfica azul/)).toEqual([
      "Caneta esferográfica azul, caixa com 50",
      "3",
      "R$ 48,97",
      "R$ 49,90",
      "R$ 46,00",
    ]);
    // Nenhuma média é assumida: sem a forma de cálculo não há total, nem o zero que o servidor manda.
    expect(screen.queryByText(/Preço de referência total/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Embasa a estimativa do ETP e do TR/)).not.toBeInTheDocument();
    expect(screen.queryByText("R$ 97.940,00")).not.toBeInTheDocument();
    expect(screen.queryByText("R$ 0,00")).not.toBeInTheDocument();
  });

  it("declarar a forma de cálculo aqui grava no processo e refaz a consulta ao servidor", async () => {
    const gravadas = comEstimativaQueGrava({}, { documents: ["COTACAO", "ETP", "TR"] });
    // O servidor apura pela forma gravada no processo: a resposta muda depois da gravação.
    const peloMenor = referenciaApi({
      method: "LOWEST",
      items: [itemDaReferenciaApi({ unitPrice: 20, subtotal: 2000 })],
      total: 2000,
    });
    comPrecoDeReferencia(() => (gravadas.at(-1)?.method === "LOWEST" ? peloMenor : referenciaSemMetodoApi()));
    renderizarPainel(PainelDoPrecoDeReferencia, PRECO_DE_REFERENCIA);

    expect(await screen.findByText(/Declare abaixo a forma de cálculo\./)).toBeInTheDocument();
    // A escolha vale para os três documentos, e a tela diz isso.
    expect(await screen.findByText(/Vale para Cotação, ETP e TR/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Forma de Cálculo" }));
    await userEvent.click(await screen.findByRole("option", { name: /Menor dos preços/ }));

    // Menor = 20; em 100 resmas, R$ 2.000,00: na linha do item e no total.
    expect(await screen.findAllByText("R$ 2.000,00")).toHaveLength(2);
    expect(await celulasDaLinha(/Papel A4/)).toEqual(["Papel A4", "R$ 20,00", "100,00", "R$ 2.000,00"]);
    expect(screen.getByText(/Preço de referência total/)).toHaveTextContent("Menor dos preços obtidos");
    expect(screen.queryByText(/Declare abaixo a forma de cálculo\./)).not.toBeInTheDocument();
    expect(gravadas).toEqual([{ method: "LOWEST", source: null }]);
  });

  /*
    Cada linha: a pendência, o rótulo na tela, o que mais o servidor manda no item, a quantidade que a
    tela mostra e a etiqueta do total. O completo é o do servidor (ADR-145 do back-end): cai com item da
    demanda sem subtotal, e não cai com o item que saiu da demanda.
  */
  it.each([
    ["NO_PRICES", "sem preço considerado", { considered: 0, series: null }, "2.000,00", VALOR_PARCIAL],
    // As secretarias pediram 60 caixas e 50 unidades: o servidor manda a soma assim mesmo (110), e a tela não a mostra.
    ["NOT_SUMMABLE", "quantidade não somável na demanda consolidada", { quantity: 110 }, "-", VALOR_PARCIAL],
    ["UNIT_MISMATCH", "preço sem unidade ou em unidade diferente da do item", {}, "2.000,00", VALOR_PARCIAL],
    ["NOT_IN_DEMAND", "fora do que se cota", { quantity: null }, "-", VALOR_COMPLETO],
  ])(
    "o item com a pendência %s diz '%s' e fica sem preço e sem subtotal",
    async (pending, rotulo, extras, quantidade, etiqueta) => {
      comConsolidacao([PAPEL_NA_DEMANDA]);
      comEstimativaQueGrava({ priceEstimationMethod: "MEAN" });
      comPrecoDeReferencia(
        referenciaApi({
          items: [itemDaReferenciaApi(), { ...CANETA, unitPrice: null, subtotal: null, pending, ...extras }],
          total: 3000,
          complete: etiqueta === VALOR_COMPLETO,
        }),
      );
      renderizarPainel(PainelDoPrecoDeReferencia, PRECO_DE_REFERENCIA);

      const linha = within(await screen.findByRole("row", { name: /Caneta esferográfica azul/ }));
      expect(linha.getByText(rotulo)).toBeInTheDocument();
      const celulas = linha.getAllByRole("cell").map((celula) => celula.textContent);
      expect(celulas.slice(1)).toEqual(["-", quantidade, "-"]);
      // O item sem pendência segue com o que o servidor apurou, e o total é o dele.
      expect(await celulasDaLinha(/Papel A4/)).toEqual(["Papel A4", "R$ 30,00", "100,00", "R$ 3.000,00"]);
      expect(screen.getByText(/Preço de referência total/)).toHaveTextContent("R$ 3.000,00");
      expect(screen.getByText(etiqueta)).toBeInTheDocument();
      // A soma de unidades diferentes não é quantidade de nada: não aparece em lugar nenhum.
      expect(screen.queryByText("110,00")).not.toBeInTheDocument();
    },
  );

  it("a pendência que esta versão da tela não conhece tem rótulo, e o item fica sem preço e sem subtotal", async () => {
    // Servidor da API mais novo que a tela: o item vem com uma pendência que ela ainda não sabe nomear.
    comEstimativaQueGrava({ priceEstimationMethod: "MEAN" });
    comPrecoDeReferencia(
      referenciaApi({
        items: [itemDaReferenciaApi(), { ...CANETA, unitPrice: null, subtotal: null, pending: "PRICE_EXPIRED" }],
        total: 3000,
        complete: false,
      }),
    );
    renderizarPainel(PainelDoPrecoDeReferencia, PRECO_DE_REFERENCIA);

    const linha = within(await screen.findByRole("row", { name: /Caneta esferográfica azul/ }));
    expect(linha.getByText("Pendência na pesquisa de preços")).toBeInTheDocument();
    expect(
      linha
        .getAllByRole("cell")
        .map((celula) => celula.textContent)
        .slice(1),
    ).toEqual(["-", "2.000,00", "-"]);
    expect(screen.getByText(VALOR_PARCIAL)).toBeInTheDocument();
  });

  it("incompleto por item da demanda sem preço, o total sai como parcial", async () => {
    comEstimativaQueGrava({ priceEstimationMethod: "MEAN" });
    comPrecoDeReferencia(
      referenciaApi({
        items: [
          itemDaReferenciaApi(),
          { ...CANETA, considered: 0, series: null, unitPrice: null, subtotal: null, pending: "NO_PRICES" },
        ],
        total: 3000,
        complete: false,
      }),
    );
    renderizarPainel(PainelDoPrecoDeReferencia, PRECO_DE_REFERENCIA);

    expect(await screen.findByText(VALOR_PARCIAL)).toBeInTheDocument();
    expect(screen.queryByText(/Embasa a estimativa do ETP e do TR/)).not.toBeInTheDocument();
  });

  it("com divergência na demanda e todo item apurado, o servidor manda completo e a tela mostra o total sem 'Parcial'", async () => {
    // As secretarias divergem na especificação da caneta e no prazo da areia. Isso não impede a soma: todo
    // item da demanda tem subtotal, e o servidor da API manda complete=true (ADR-145 do back-end).
    comEstimativaQueGrava({ priceEstimationMethod: "MEAN" });
    comPrecoDeReferencia(referenciaApi({ items: [CANETA, AREIA], total: 99583.13, complete: true }));
    renderizarPainel(PainelDoPrecoDeReferencia, PRECO_DE_REFERENCIA);

    expect(await screen.findByText(/Preço de referência total/)).toHaveTextContent("R$ 99.583,13");
    expect(screen.getByText(VALOR_COMPLETO)).toBeInTheDocument();
    expect(screen.queryByText(/Parcial/)).not.toBeInTheDocument();
    expect(screen.queryByText(/pendência por resolver/)).not.toBeInTheDocument();
  });

  it("o parcial tem uma frase só: a que diz que há item da demanda sem preço de referência", async () => {
    // A frase "a demanda consolidada tem pendência por resolver" saiu: o incompleto do servidor é sempre
    // item da demanda sem subtotal, aqui a areia, pedida em m³ por uma secretaria e em tonelada por outra.
    comEstimativaQueGrava({ priceEstimationMethod: "MEAN" });
    comPrecoDeReferencia(
      referenciaApi({
        items: [CANETA, { ...AREIA, quantity: 30.5, unitPrice: null, subtotal: null, pending: "NOT_SUMMABLE" }],
        total: 97940,
        complete: false,
      }),
    );
    renderizarPainel(PainelDoPrecoDeReferencia, PRECO_DE_REFERENCIA);

    expect(await screen.findByText(/Preço de referência total/)).toHaveTextContent("R$ 97.940,00");
    expect(screen.getAllByText(/Parcial/)).toHaveLength(1);
    expect(screen.getByText(VALOR_PARCIAL)).toBeInTheDocument();
    expect(screen.queryByText(/pendência por resolver/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Embasa a estimativa do ETP e do TR/)).not.toBeInTheDocument();
  });

  it("sem item na demanda e com preço de item que saiu dela, diz onde cadastrar e não mostra total nem 'Parcial'", async () => {
    // Regressão: a demanda vazia saía com "Preço de referência total R$ 0,00" e uma etiqueta de parcial.
    comEstimativaQueGrava({ priceEstimationMethod: "MEAN" });
    comPrecoDeReferencia(
      referenciaApi({
        items: [{ ...CANETA, quantity: null, unitPrice: null, subtotal: null, pending: "NOT_IN_DEMAND" }],
        total: 0,
        complete: false,
      }),
    );
    renderizarPainel(PainelDoPrecoDeReferencia, PRECO_DE_REFERENCIA);

    expect(await screen.findByText(SEM_ITENS_NA_DEMANDA)).toBeInTheDocument();
    expect(screen.queryByText(/Preço de referência total/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Parcial/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Embasa a estimativa do ETP e do TR/)).not.toBeInTheDocument();
    expect(screen.queryByText("R$ 0,00")).not.toBeInTheDocument();
    // Há preço coletado, do item que saiu da demanda: a tela não manda registrar mais um.
    expect(screen.queryByText(/Nenhum preço coletado/)).not.toBeInTheDocument();
    // A memória só teria o total zero: o preenchimento não é oferecido.
    expect(screen.queryByRole("button", { name: "Preencher com dados do processo" })).not.toBeInTheDocument();
  });

  it("sem item na demanda e sem forma declarada, diz onde cadastrar em vez de pedir a declaração", async () => {
    comPrecoDeReferencia(
      referenciaSemMetodoApi({
        items: [{ ...CANETA, quantity: null, unitPrice: null, subtotal: null, pending: "NOT_IN_DEMAND" }],
      }),
    );
    renderizarPainel(PainelDoPrecoDeReferencia, PRECO_DE_REFERENCIA);

    expect(await screen.findByText(SEM_ITENS_NA_DEMANDA)).toBeInTheDocument();
    expect(screen.queryByText(/Declare abaixo a forma de cálculo\./)).not.toBeInTheDocument();
    expect(screen.queryByText(/Preço de referência total/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Parcial/)).not.toBeInTheDocument();
  });

  describe("com o item do DFD substituído na solução escolhida (decisão 181)", () => {
    const TONER = itemDaReferenciaApi({ itemId: "t1", description: "Toner preto", unit: "UN", quantity: null,
      unitPrice: null, subtotal: null, pending: "NOT_IN_DEMAND" });
    const PAGINA = itemDaReferenciaApi({ itemId: "i1", description: "Página impressa", unit: "Página" });
    const naDemanda = (id: string, description: string) => ({ ...PAPEL_NA_DEMANDA, id, description });
    const SUBSTITUIDO = "substituído na solução escolhida";
    const PREENCHER = { name: "Preencher com dados do processo" };

    it("a tela o identifica, e a memória não o traz nem manda incluí-lo na demanda", async () => {
      comConsolidacao([naDemanda("t1", "Toner preto")], [naDemanda("i1", "Página impressa")]);
      comEstimativaQueGrava({ priceEstimationMethod: "MEAN" });
      comPrecoDeReferencia(referenciaApi({ items: [PAGINA, TONER] }));
      const setRascunho = renderizarPainel(PainelDoPrecoDeReferencia, PRECO_DE_REFERENCIA);

      expect((await celulasDaLinha(/Toner preto/))[0]).toContain(SUBSTITUIDO);
      expect(screen.queryByText(/fora da demanda consolidada/)).not.toBeInTheDocument();
      await userEvent.click(await screen.findByRole("button", PREENCHER));
      const memoria = setRascunho.mock.calls[0]?.[0] as string;
      expect(memoria).toContain("Página impressa");
      expect(memoria).not.toContain("Toner preto");
      expect(memoria).not.toContain("Incluir este item na Demanda Consolidada");
    });

    it("sem forma de cálculo declarada, a tela também o identifica", async () => {
      comConsolidacao([naDemanda("t1", "Toner preto")], [naDemanda("i1", "Página impressa")]);
      comPrecoDeReferencia(referenciaSemMetodoApi({ items: [PAGINA, TONER] }));
      renderizarPainel(PainelDoPrecoDeReferencia, PRECO_DE_REFERENCIA);
      expect((await celulasDaLinha(/Toner preto/))[0]).toContain(SUBSTITUIDO);
    });

    it("só com preço do item substituído, não há memória a escrever", async () => {
      comConsolidacao([naDemanda("t1", "Toner preto")], [naDemanda("i1", "Página impressa")]);
      comEstimativaQueGrava({ priceEstimationMethod: "MEAN" });
      const semPreco = { ...PAGINA, quotes: 0, considered: 0, series: null, unitPrice: null, subtotal: null, pending: "NO_PRICES" };
      comPrecoDeReferencia(referenciaApi({ items: [semPreco, TONER], total: 0, complete: false }));
      renderizarPainel(PainelDoPrecoDeReferencia, PRECO_DE_REFERENCIA);
      expect((await celulasDaLinha(/Toner preto/))[0]).toContain(SUBSTITUIDO);
      expect(screen.queryByRole("button", PREENCHER)).not.toBeInTheDocument();
    });

    it("sem conseguir ler a demanda, diz o erro e não escreve o que pode ser falso", async () => {
      comErroEm("demand-consolidation");
      comEstimativaQueGrava({ priceEstimationMethod: "MEAN" });
      comPrecoDeReferencia(referenciaApi({ items: [PAGINA, TONER] }));
      renderizarPainel(PainelDoPrecoDeReferencia, PRECO_DE_REFERENCIA);
      expect(await screen.findByText("Não foi possível conferir os itens fora do cálculo. Erro interno.")).toBeInTheDocument();
      expect((await celulasDaLinha(/Toner preto/))[0]).toBe("Toner pretofora do que se cota");
      expect(screen.queryByText(/fora da demanda/i)).not.toBeInTheDocument();
      expect(screen.queryByRole("button", PREENCHER)).not.toBeInTheDocument();
    });

    it("o item que saiu da compra não é mandado para a demanda", async () => {
      // A página era da solução de antes: não está nos DFDs nem no que se cota.
      comConsolidacao([naDemanda("t1", "Toner preto")]);
      comEstimativaQueGrava({ priceEstimationMethod: "MEAN" });
      comPrecoDeReferencia(referenciaApi({ items: [
        { ...TONER, quantity: 40, unitPrice: 30, subtotal: 1200, pending: null },
        { ...PAGINA, quantity: null, unitPrice: null, subtotal: null, pending: "NOT_IN_DEMAND" },
      ] }));
      const setRascunho = renderizarPainel(PainelDoPrecoDeReferencia, PRECO_DE_REFERENCIA);

      expect((await celulasDaLinha(/Página impressa/))[0]).toBe("Página impressafora do que se cota");
      expect(screen.queryByText(/fora da demanda/i)).not.toBeInTheDocument();
      await userEvent.click(await screen.findByRole("button", PREENCHER));
      const memoria = setRascunho.mock.calls[0]?.[0] as string;
      expect(memoria).toContain("Página impressa: [Conferir se este item ainda se compra: ele não está entre os itens que se cotam.]");
      expect(memoria).not.toContain("Incluir este item na Demanda Consolidada");
    });

  });

  it("quando o cálculo falha, a seção diz isso, com o que o servidor disse, e não mostra valor", async () => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/price-reference`, () =>
        HttpResponse.json(problema(500, "O cálculo do preço de referência falhou."), { status: 500 }),
      ),
    );
    renderizarPainel(PainelDoPrecoDeReferencia, PRECO_DE_REFERENCIA);

    // A mesma frase do painel de valor e da capa do processo, com a mensagem do erro em seguida.
    expect(
      await screen.findByText(
        "Não foi possível calcular o preço de referência. O cálculo do preço de referência falhou.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Preço de referência total/)).not.toBeInTheDocument();
  });

  it("com o cálculo em erro, o resto da seção segue: o texto é editável, a forma se declara e a IA fica na tela", async () => {
    // Regressão: a seção inteira sumia, e quem já tinha texto não o via nem o editava até a consulta voltar.
    comEstimativaQueGrava({});
    comErroEm("price-reference");
    const setRascunho = renderizarPainel(PainelDoPrecoDeReferencia, PRECO_DE_REFERENCIA, "Memória já escrita.");

    expect(await screen.findByText("Não foi possível calcular o preço de referência. Erro interno.")).toBeInTheDocument();
    const texto = screen.getByRole("textbox", { name: PRECO_DE_REFERENCIA });
    expect(texto).toHaveValue("Memória já escrita.");
    await userEvent.type(texto, "!");
    expect(setRascunho).toHaveBeenLastCalledWith("Memória já escrita.!");
    expect(await screen.findByRole("button", { name: "Forma de Cálculo" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Gerar com IA" })).toBeInTheDocument();
    // A memória escreve os números do cálculo: sem eles, não é oferecida.
    expect(screen.queryByRole("button", { name: "Preencher com dados do processo" })).not.toBeInTheDocument();
  });

  it("com o cálculo em cache e a releitura em voo, não oferece escrever a memória com o número antigo", async () => {
    comEstimativaQueGrava({ priceEstimationMethod: "MEAN" });
    // O que ficou da visita anterior a esta seção: média de R$ 30,00 em 100 resmas, R$ 3.000,00.
    comPrecoDeReferencia(referenciaApi());
    const queryClient = clienteDeConsultas();
    queryClient.setQueryData(chaves.precoDeReferencia(PROCESSO), await consultarPrecoDeReferencia(PROCESSO));
    // Depois disso um preço foi desconsiderado em Preços Coletados: o servidor passa a devolver R$ 2.800,00.
    const liberar = presa(
      "price-reference",
      referenciaApi({ items: [itemDaReferenciaApi({ considered: 2, unitPrice: 28, subtotal: 2800 })], total: 2800 }),
    );
    const setRascunho = renderizarPainel(PainelDoPrecoDeReferencia, PRECO_DE_REFERENCIA, "", vi.fn(), queryClient);

    expect(await screen.findByText(/Preço de referência total/)).toHaveTextContent("R$ 3.000,00");
    await new Promise((fim) => setTimeout(fim, 50));
    expect(screen.queryByRole("button", { name: "Preencher com dados do processo" })).not.toBeInTheDocument();

    liberar();
    await waitFor(() => expect(screen.getByText(/Preço de referência total/)).toHaveTextContent("R$ 2.800,00"));
    await userEvent.click(await screen.findByRole("button", { name: "Preencher com dados do processo" }));
    const memoria = setRascunho.mock.calls[0]?.[0] as string;
    expect(memoria).toContain("2.800,00");
    expect(memoria).not.toContain("3.000,00");
  });

  describe("sem forma de cálculo declarada", () => {
    const SEM_FORMA = "Sem a forma de cálculo não há preço de referência.";
    const DECLARE_ABAIXO = "Declare abaixo a forma de cálculo.";

    it("processo encerrado que reabre: o aviso do encerrado fica no lugar do pedido, com o caminho de reabrir", async () => {
      // Regressão: a seção mandava declarar "abaixo", e com o processo encerrado não há campo abaixo.
      comProcessoEncerrado();
      comPrecoDeReferencia(referenciaSemMetodoApi());
      renderizarPainel(PainelDoPrecoDeReferencia, PRECO_DE_REFERENCIA);

      expect(
        await screen.findByText("O processo está encerrado. Reabra-o para declarar a forma de cálculo."),
      ).toBeInTheDocument();
      expect(screen.getByRole("link", { name: ABRIR_O_PROCESSO })).toHaveAttribute(
        "href",
        `/processos/detalhe?id=${PROCESSO}#reabrir-processo`,
      );
      expect(screen.queryByText(DECLARE_ABAIXO)).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Forma de Cálculo" })).not.toBeInTheDocument();
      // As três formas seguem à vista.
      expect((await celulasDaLinha(/Papel A4/)).slice(1)).toEqual(["3", "R$ 30,00", "R$ 30,00", "R$ 20,00"]);
    });

    it("processo encerrado por decisão da autoridade: o aviso não manda reabrir", async () => {
      comProcessoEncerrado(decisaoDaAutoridade("ARCHIVED"));
      comPrecoDeReferencia(referenciaSemMetodoApi());
      renderizarPainel(PainelDoPrecoDeReferencia, PRECO_DE_REFERENCIA);

      expect(
        await screen.findByText(
          "O processo foi arquivado por decisão da autoridade e não é reaberto."
            + " Se o registro foi engano, desfaça-o em Decisão da Autoridade.",
        ),
      ).toBeInTheDocument();
      expect(screen.queryByRole("link", { name: ABRIR_O_PROCESSO })).not.toBeInTheDocument();
      expect(screen.queryByText(DECLARE_ABAIXO)).not.toBeInTheDocument();
      expect(screen.queryByText(/Reabra-o/)).not.toBeInTheDocument();
    });

    it("quando o processo não pôde ser lido, diz o que falta sem apontar um campo que não está na tela", async () => {
      servidor.use(
        http.get(`${urlDaApi}/procurement-processes/:id`, () =>
          HttpResponse.json(problema(500, "Erro interno."), { status: 500 }),
        ),
      );
      comPrecoDeReferencia(referenciaSemMetodoApi());
      renderizarPainel(PainelDoPrecoDeReferencia, PRECO_DE_REFERENCIA);

      expect(await screen.findByText(SEM_FORMA)).toBeInTheDocument();
      expect(screen.queryByText(DECLARE_ABAIXO)).not.toBeInTheDocument();
    });

    it("só com preço de item que saiu da demanda, não pede a forma: declarar não apuraria nada", async () => {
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
            itemDaReferenciaApi({
              itemId: "item-grampeador",
              description: "Grampeador",
              quantity: null,
              unitPrice: null,
              subtotal: null,
              pending: "NOT_IN_DEMAND",
            }),
          ],
        }),
      );
      renderizarPainel(PainelDoPrecoDeReferencia, PRECO_DE_REFERENCIA);

      // As três formas do item pesquisado aparecem, sem o pedido.
      expect((await celulasDaLinha(/Grampeador/)).slice(1)).toEqual(["3", "R$ 30,00", "R$ 30,00", "R$ 20,00"]);
      expect(await screen.findByRole("button", { name: "Forma de Cálculo" })).toBeInTheDocument();
      expect(screen.queryByText(DECLARE_ABAIXO)).not.toBeInTheDocument();
      expect(screen.queryByText(SEM_FORMA)).not.toBeInTheDocument();
    });

    it("com todos os preços do item desconsiderados, não pede a forma: declarar não apuraria nada", async () => {
      comPrecoDeReferencia(
        referenciaSemMetodoApi({
          items: [
            itemDaReferenciaApi({
              quotes: 2,
              considered: 0,
              series: null,
              unitPrice: null,
              subtotal: null,
              pending: "NO_PRICES",
            }),
          ],
        }),
      );
      renderizarPainel(PainelDoPrecoDeReferencia, PRECO_DE_REFERENCIA);

      expect((await celulasDaLinha(/Papel A4/)).slice(1)).toEqual(["0", "-", "-", "-"]);
      expect(await screen.findByRole("button", { name: "Forma de Cálculo" })).toBeInTheDocument();
      expect(screen.queryByText(DECLARE_ABAIXO)).not.toBeInTheDocument();
      expect(screen.queryByText(SEM_FORMA)).not.toBeInTheDocument();
    });
  });

  it("o erro do cálculo sem mensagem fica só na frase", async () => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/price-reference`, () =>
        HttpResponse.json(problema(500, ""), { status: 500 }),
      ),
    );
    renderizarPainel(PainelDoPrecoDeReferencia, PRECO_DE_REFERENCIA);

    expect(await screen.findByText("Não foi possível calcular o preço de referência.")).toBeInTheDocument();
  });

  it("o método antigo, que vivia só no texto da seção, vai para o processo", async () => {
    comPrecoDeReferencia(referenciaSemMetodoApi());
    const gravadas = comEstimativaQueGrava();
    renderizarPainel(
      PainelDoPrecoDeReferencia,
      PRECO_DE_REFERENCIA,
      "Adotou-se como método de apuração a mediana dos preços obtidos, na forma do Art. 6º.",
    );

    const campo = await screen.findByRole("button", { name: "Forma de Cálculo" });
    await waitFor(() => expect(campo).toHaveTextContent("Mediana dos preços obtidos"));
    expect(gravadas).toEqual([{ method: "MEDIAN", source: null }]);
  });

  it("com documento já gerado, avisa que a troca pede retificação antes de gravar", async () => {
    comPrecoDeReferencia(referenciaApi());
    servidor.use(
      http.get(`${urlDaApi}/generated-documents`, () =>
        HttpResponse.json([
          {
            processId: processoApi.id,
            processNumber: processoApi.processNumber,
            processObject: processoApi.objectDescription,
            documentType: "ETP",
            documentVersion: 1,
            generatedAt: "2026-10-01T10:00:00-03:00",
            files: [],
          },
        ]),
      ),
    );
    const gravadas = comEstimativaQueGrava({ priceEstimationMethod: "MEAN" });
    renderizarPainel(PainelDoPrecoDeReferencia, PRECO_DE_REFERENCIA);

    await userEvent.click(await screen.findByRole("button", { name: "Forma de Cálculo" }));
    await userEvent.click(await screen.findByRole("option", { name: /Mediana dos preços/ }));

    expect(await screen.findByText(/ETP já foi gerado/)).toBeInTheDocument();
    expect(gravadas).toEqual([]);

    await userEvent.click(screen.getByRole("button", { name: "Manter a Atual" }));
    expect(screen.queryByText(/ETP já foi gerado/)).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Forma de Cálculo" }));
    await userEvent.click(await screen.findByRole("option", { name: /Mediana dos preços/ }));
    await userEvent.click(await screen.findByRole("button", { name: "Trocar a Forma de Cálculo" }));

    await waitFor(() => expect(gravadas).toEqual([{ method: "MEDIAN", source: null }]));
  });

  it("a memória que cita outro método é posta em dia", async () => {
    comPrecoDeReferencia(referenciaApi({ method: "MEDIAN" }));
    comEstimativaQueGrava({ priceEstimationMethod: "MEDIAN" });
    const setRascunho = renderizarPainel(
      PainelDoPrecoDeReferencia,
      PRECO_DE_REFERENCIA,
      "Adotou-se como método de apuração a média dos preços obtidos, na forma do Art. 6º.",
    );

    expect(await screen.findByText(/cita outra forma de cálculo/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Atualizar a Memória" }));

    expect(setRascunho).toHaveBeenCalledWith(
      "Adotou-se como método de apuração a mediana dos preços obtidos, na forma do Art. 6º.",
    );
  });

  it("'Preencher com dados do processo' escreve a memória com os números do servidor", async () => {
    comEstimativaQueGrava({ priceEstimationMethod: "MEAN" });
    comPrecoDeReferencia(referenciaApi({ items: [CANETA, AREIA], total: 99583.13 }));
    const setRascunho = renderizarPainel(PainelDoPrecoDeReferencia, PRECO_DE_REFERENCIA);

    await userEvent.click(await screen.findByRole("button", { name: "Preencher com dados do processo" }));

    const texto = setRascunho.mock.calls[0]?.[0] as string;
    expect(texto).toContain("Adotou-se como método de apuração a média dos preços obtidos");
    for (const numero of ["R$ 48,97", "2.000", "R$ 97.940,00", "R$ 131,45", "12,5", "R$ 1.643,13"]) {
      expect(texto).toContain(numero);
    }
    expect(texto).toContain("Preço de referência total da contratação: R$ 99.583,13.");
    // Nem a média sem arredondar, nem a multiplicação refeita na tela.
    expect(texto).not.toContain("97.933,33");
    expect(texto).not.toContain("1.643,12");
    // A IN SEGES 65/2021 é federal e o município pode não a ter adotado (§146).
    expect(texto).not.toContain("IN SEGES");
  });

  it("sem forma declarada, a memória escrita não declara método nem total", async () => {
    comPrecoDeReferencia(
      referenciaSemMetodoApi({ items: [{ ...CANETA, unitPrice: null, subtotal: null, pending: "NO_METHOD" }] }),
    );
    const setRascunho = renderizarPainel(PainelDoPrecoDeReferencia, PRECO_DE_REFERENCIA);

    await userEvent.click(await screen.findByRole("button", { name: "Preencher com dados do processo" }));

    const texto = setRascunho.mock.calls[0]?.[0] as string;
    expect(texto).not.toContain("IN SEGES");
    // Processo sem forma de cálculo declarada: o texto não a declara (§138).
    expect(texto).not.toContain("Adotou-se");
    expect(texto).toContain("[Declarar a forma de cálculo da estimativa");
    // As três formas vão ao texto como o servidor as mandou.
    for (const numero of ["R$ 48,97", "R$ 49,90", "R$ 46,00"]) {
      expect(texto).toContain(numero);
    }
    expect(texto).not.toContain("Preço de referência total");
  });

  it("sem item na demanda e sem preço nenhum, diz onde cadastrar os itens e não inventa preço de referência", async () => {
    // O servidor da API devolve a referência vazia. Mandar registrar preço seria um caminho sem saída:
    // sem item na demanda não há a que ligar o preço.
    renderizarPainel(PainelDoPrecoDeReferencia, PRECO_DE_REFERENCIA);

    expect(await screen.findByText(SEM_ITENS_NA_DEMANDA)).toBeInTheDocument();
    expect(screen.queryByText(/Nenhum preço coletado/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Preço de referência total/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Parcial/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Preencher com dados do processo" })).not.toBeInTheDocument();
  });

  it("com itens na demanda e nenhum preço coletado, manda registrar em vez de mostrar total zero", async () => {
    comEstimativaQueGrava({ priceEstimationMethod: "MEAN" });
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
    );
    renderizarPainel(PainelDoPrecoDeReferencia, PRECO_DE_REFERENCIA);

    expect(await screen.findByText(/Nenhum preço coletado/)).toBeInTheDocument();
    expect(screen.queryByText(/Preço de referência total/)).not.toBeInTheDocument();
    expect(screen.queryByText("R$ 0,00")).not.toBeInTheDocument();
  });
});

describe("o campo do texto da seção", () => {
  it.each([
    [FONTES_CONSULTADAS, PainelDasFontes],
    [PRECOS_COLETADOS, PainelDasColetas],
    [ANALISE_CRITICA, PainelDaAnaliseCritica],
    [PRECO_DE_REFERENCIA, PainelDoPrecoDeReferencia],
  ] as const)("%s: o campo do texto tem o nome da seção", async (titulo, Painel) => {
    comColetas([]);
    renderizarPainel(Painel, titulo, "Texto da seção.");

    expect(await screen.findByRole("textbox", { name: titulo })).toHaveValue("Texto da seção.");
  });
});

describe("a conferência da pesquisa nas seções (§172)", () => {
  const FONTE_PRIORITARIA = achadoApi({
    rule: "PRIORITY_SOURCES",
    legalBasis: "IN 65/2021, art. 5º, § 1º",
    message: "Nenhum preço veio de sistema oficial ou de contratação similar. Busque nessas fontes ou justifique.",
  });
  const JUSTIFICADO = {
    open: false,
    justification: { text: "Só dois fornecedores atendem a região", author: "Servidor de Teste", at: "2026-12-22T15:00:00Z" },
  };

  /** Guarda o corpo de cada gravação e responde com a conferência que o teste diz. */
  function comGravacao(rota: "justifications" | "union-transfer", resposta: object) {
    const corpos: unknown[] = [];
    servidor.use(
      http.put(`${urlDaApi}/procurement-processes/:id/price-research/${rota}`, async ({ request }) => {
        corpos.push(await request.json());
        return HttpResponse.json(resposta);
      }),
    );
    return corpos;
  }

  it("fontes: o item sem fonte prioritária pede a justificativa, que é gravada na hora", async () => {
    comColetas([coleta("Papel A4", FORNECEDORES, 24), coleta("Papel A4", MIDIA, 25)]);
    comConferenciaDaPesquisa(conferenciaComAchadosApi([FONTE_PRIORITARIA]));
    const corpos = comGravacao(
      "justifications",
      conferenciaApi({ findings: [{ ...FONTE_PRIORITARIA, ...JUSTIFICADO }] }),
    );
    renderizarComAvisos(PainelDasFontes, FONTES_CONSULTADAS);

    expect(await screen.findByText(/Papel A4: Nenhum preço veio de sistema oficial/)).toHaveTextContent(
      "(IN 65/2021, art. 5º, § 1º)",
    );
    // O aviso genérico de antes da conferência não aparece junto.
    expect(screen.queryByText(/Nenhum preço de sistema oficial ou contratação similar \(Art\. 23, § 1º, I e II, Lei 14\.133\/21\)\./)).not.toBeInTheDocument();
    const salvar = screen.getByRole("button", { name: "Salvar Justificativa" });
    expect(salvar).toBeDisabled();
    expect(salvar).toHaveAccessibleDescription("Escreva a justificativa para salvar.");

    await userEvent.type(screen.getByRole("textbox", { name: "Justificativa" }), "  Só dois fornecedores atendem a região ");
    await userEvent.click(salvar);

    expect(await screen.findByText("Justificativa salva.")).toBeInTheDocument();
    expect(corpos).toEqual([
      { rule: "PRIORITY_SOURCES", itemId: "item-papel-a4", text: "Só dois fornecedores atendem a região" },
    ]);
    expect(await screen.findByText(/Justificado por Servidor de Teste em/)).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Justificativa" })).toHaveValue("Só dois fornecedores atendem a região");
    expect(screen.getByRole("button", { name: "Salvar Justificativa" })).toHaveAccessibleDescription(
      "A justificativa já está salva.",
    );
  });

  it("fontes: retirar a justificativa manda o texto vazio, e a escolha dos fornecedores vai sem item", async () => {
    comColetas([coleta("Papel A4", FORNECEDORES, 24)]);
    const escolha = achadoApi({
      rule: "SUPPLIER_CHOICE",
      element: "VIII",
      legalBasis: "IN 65/2021, art. 3º, VIII",
      itemId: null,
      item: null,
      message: "Justifique a escolha dos fornecedores consultados na pesquisa direta.",
      ...JUSTIFICADO,
    });
    comConferenciaDaPesquisa(conferenciaApi({ findings: [escolha] }));
    const corpos = comGravacao(
      "justifications",
      conferenciaComAchadosApi([{ ...escolha, open: true, justification: null }]),
    );
    renderizarComAvisos(PainelDasFontes, FONTES_CONSULTADAS);

    expect(await screen.findByText(/^Justifique a escolha dos fornecedores/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Retirar" }));

    expect(await screen.findByText("Justificativa retirada.")).toBeInTheDocument();
    expect(corpos).toEqual([{ rule: "SUPPLIER_CHOICE", text: "" }]);
    await waitFor(() => expect(screen.queryByRole("button", { name: "Retirar" })).not.toBeInTheDocument());
    expect(screen.getByRole("textbox", { name: "Justificativa" })).toHaveValue("");
  });

  it("fontes: a justificativa longa demais não é enviada, e a recusa do servidor aparece", async () => {
    comColetas([coleta("Papel A4", FORNECEDORES, 24)]);
    comConferenciaDaPesquisa(conferenciaComAchadosApi([FONTE_PRIORITARIA]));
    servidor.use(
      http.put(`${urlDaApi}/procurement-processes/:id/price-research/justifications`, () =>
        HttpResponse.json(problema(400, "A pesquisa não pede esta justificativa agora."), { status: 400 }),
      ),
    );
    renderizarComAvisos(PainelDasFontes, FONTES_CONSULTADAS);

    const campo = await screen.findByRole("textbox", { name: "Justificativa" });
    fireEvent.change(campo, { target: { value: "a".repeat(2001) } });
    const salvar = screen.getByRole("button", { name: "Salvar Justificativa" });
    expect(salvar).toBeDisabled();
    expect(salvar).toHaveAccessibleDescription("A justificativa passa de 2.000 caracteres.");

    fireEvent.change(campo, { target: { value: "Motivo" } });
    await userEvent.click(salvar);
    expect(await screen.findByText("A pesquisa não pede esta justificativa agora.")).toBeInTheDocument();
  });

  it("fontes: o rascunho leva a norma do processo e a justificativa gravada, sem o colchete genérico", async () => {
    comColetas([coleta("Papel A4", FORNECEDORES, 24), coleta("Caneta", MIDIA, 2)]);
    comConferenciaDaPesquisa(
      conferenciaComAchadosApi([
        { ...FONTE_PRIORITARIA, ...JUSTIFICADO },
        { ...FONTE_PRIORITARIA, itemId: "item-caneta", item: "Caneta" },
      ]),
    );
    const setRascunho = renderizarPainel(PainelDasFontes, FONTES_CONSULTADAS);

    await userEvent.click(await screen.findByRole("button", { name: "Preencher com dados do processo" }));

    const texto = setRascunho.mock.calls[0]?.[0] as string;
    expect(texto).toContain(
      "Papel A4: os parâmetros dos incisos I e II do Art. 23, § 1º, não foram utilizados."
        + " Justificativa: Só dois fornecedores atendem a região.",
    );
    expect(texto).toContain("Caneta: [Justificar por que os parâmetros dos incisos I e II do Art. 23, § 1º");
    expect(texto).not.toContain("[Se o regulamento de pesquisa de preços do órgão");
  });

  it.each([
    ["fontes", PainelDasFontes, FONTES_CONSULTADAS, FONTE_PRIORITARIA],
    ["análise crítica", PainelDaAnaliseCritica, ANALISE_CRITICA, achadoApi()],
  ] as const)(
    "%s: o rascunho pedido logo depois de salvar já leva a justificativa recém-gravada",
    async (_secao, Painel, titulo, achado) => {
      // Regressão da homologação: o painel só lia a conferência dentro do clique. Sem lê-la ao desenhar, a
      // gravação não redesenhava o painel, e o texto saía com o colchete da conferência de antes.
      comColetas([coleta("Papel A4", FORNECEDORES, 24), coleta("Papel A4", MIDIA, 25)]);
      comPrecoDeReferencia(
        referenciaDoPapel({ count: 2, highest: 25, mean: 24.5, median: 24.5, shortSeries: true }, { quotes: 2, considered: 2 }),
      );
      comConferenciaDaPesquisa(conferenciaComAchadosApi([achado]));
      comGravacao("justifications", conferenciaApi({ findings: [{ ...achado, ...JUSTIFICADO }] }));
      const setRascunho = vi.fn();
      render(
        <Providers>
          <Painel
            secao={secao(titulo)}
            processoId={PROCESSO}
            rascunho=""
            setRascunho={setRascunho}
            gerando={false}
            onGerarComIa={vi.fn()}
          />
        </Providers>,
      );

      await userEvent.type(await screen.findByRole("textbox", { name: "Justificativa" }), "Só dois fornecedores atendem a região");
      await userEvent.click(screen.getByRole("button", { name: "Salvar Justificativa" }));
      await screen.findByText(/Justificado por Servidor de Teste em/);
      await userEvent.click(screen.getByRole("button", { name: "Preencher com dados do processo" }));

      const texto = setRascunho.mock.calls[0]?.[0] as string;
      expect(texto).toContain("Justificativa: Só dois fornecedores atendem a região.");
      expect(texto).not.toContain("[Justificar");
    },
  );

  it("fontes: com o processo encerrado a justificativa só é lida", async () => {
    comProcessoEncerrado();
    comColetas([coleta("Papel A4", FORNECEDORES, 24)]);
    comConferenciaDaPesquisa(
      conferenciaComAchadosApi([{ ...FONTE_PRIORITARIA, ...JUSTIFICADO }, { ...FONTE_PRIORITARIA, itemId: "item-caneta", item: "Caneta" }]),
    );
    renderizarPainel(PainelDasFontes, FONTES_CONSULTADAS);

    expect(await screen.findByText("Só dois fornecedores atendem a região")).toBeInTheDocument();
    expect(screen.getByText("Sem justificativa gravada.")).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "Justificativa" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Salvar Justificativa" })).not.toBeInTheDocument();
  });

  it("preços coletados: o que impede a versão final aparece com a base legal", async () => {
    comColetas([coleta("Papel A4", FORNECEDORES, 24)]);
    comConferenciaDaPesquisa(
      conferenciaComAchadosApi([
        achadoApi({
          rule: "NO_SUPPORT_DOCUMENT",
          level: "BLOCK",
          element: "VII",
          legalBasis: "IN 65/2021, art. 3º, VII",
          message: "1 preço sem documento de suporte: anexe o comprovante ou desconsidere o preço.",
        }),
      ]),
    );
    renderizarPainel(PainelDasColetas, PRECOS_COLETADOS);

    expect(await screen.findByText(/Papel A4: 1 preço sem documento de suporte/)).toHaveTextContent(
      "(IN 65/2021, art. 3º, VII)",
    );
    // O que trava não tem campo de justificativa: corrige-se o dado.
    expect(screen.queryByRole("textbox", { name: "Justificativa" })).not.toBeInTheDocument();
  });

  it("análise crítica: mostra o coeficiente de variação e os achados no lugar dos avisos de antes", async () => {
    comColetas([coleta("Papel A4", PAINEL, 24), coleta("Papel A4", MIDIA, 25)]);
    comPrecoDeReferencia(
      referenciaDoPapel(
        { count: 2, highest: 25, mean: 24.5, median: 24.5, shortSeries: true, coefficientOfVariation: 47.1 },
        { quotes: 2, considered: 2 },
      ),
    );
    comConferenciaDaPesquisa(
      conferenciaComAchadosApi([
        achadoApi(),
        achadoApi({
          rule: "HIGH_VARIATION",
          level: "WARN",
          element: "V",
          legalBasis: "IN 65/2021, art. 6º",
          message: "Coeficiente de variação de 47,1%, acima de 25%: a mediana representa melhor a série.",
          open: false,
        }),
      ]),
    );
    renderizarPainel(PainelDaAnaliseCritica, ANALISE_CRITICA);

    expect((await celulasDaLinha(/Papel A4/)).at(-1)).toBe("47,1%");
    expect(screen.getByRole("columnheader", { name: "Coef. de Variação" })).toBeInTheDocument();
    expect(await screen.findByText(/Papel A4: 2 preços considerados; a norma pede ao menos 3/)).toBeInTheDocument();
    expect(screen.getByText(/Papel A4: Coeficiente de variação de 47,1%/)).toBeInTheDocument();
    expect(screen.getAllByRole("textbox", { name: "Justificativa" })).toHaveLength(1);
    expect(screen.queryByText(/Item com menos de três preços/)).not.toBeInTheDocument();
  });

  describe("os atalhos do item com menos de três preços (§199)", () => {
    const BUSCAR = "Buscar em Todo o País";
    const PEDIR = "Pedir a Fornecedores";

    function renderizarAnalise(achados: object[], navegacao: { onIr: () => void } | null) {
      comColetas([coleta("Papel A4", PAINEL, 24), coleta("Papel A4", MIDIA, 25)]);
      comPrecoDeReferencia(referenciaDoPapel({ count: 2, shortSeries: true }, { quotes: 2, considered: 2 }));
      comConferenciaDaPesquisa(conferenciaComAchadosApi(achados));
      renderizar(
        <NavegacaoDaPesquisa value={navegacao && { destino: null, ...navegacao }}>
          <PainelDaAnaliseCritica
            secao={secao(ANALISE_CRITICA)}
            processoId={PROCESSO}
            rascunho=""
            setRascunho={vi.fn()}
            gerando={false}
            onGerarComIa={vi.fn()}
          />
        </NavegacaoDaPesquisa>,
      );
    }

    it("levam à busca com o item e ao pedido, e só neste aviso", async () => {
      const onIr = vi.fn();
      renderizarAnalise(
        [achadoApi(), achadoApi({ rule: "DEVIATING_KEPT", message: "1 preço a mais de 25% da mediana." })],
        { onIr },
      );
      const grupo = within(await screen.findByRole("group", { name: "Mais preços para Papel A4" }));

      await userEvent.click(grupo.getByRole("button", { name: BUSCAR }));
      await userEvent.click(grupo.getByRole("button", { name: PEDIR }));

      expect(onIr.mock.calls).toEqual([[{ para: "busca", itemId: "item-papel-a4" }], [{ para: "pedido" }]]);
      expect(screen.getAllByRole("button", { name: BUSCAR })).toHaveLength(1);
      // A justificativa continua valendo.
      expect(screen.getAllByRole("textbox", { name: "Justificativa" })).toHaveLength(2);
    });

    it("não aparecem com o processo encerrado, nem fora do editor", async () => {
      comProcessoEncerrado();
      renderizarAnalise([achadoApi()], { onIr: vi.fn() });
      expect(await screen.findByText("Sem justificativa gravada.")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: BUSCAR })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: PEDIR })).not.toBeInTheDocument();
      cleanup();

      servidor.resetHandlers();
      renderizarAnalise([achadoApi()], null);
      expect(await screen.findByRole("textbox", { name: "Justificativa" })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: BUSCAR })).not.toBeInTheDocument();
    });
  });

  it("análise crítica: o rascunho sai com a justificativa gravada, o aviso de dispersão e a linha De acordo", async () => {
    comColetas([
      coleta("Papel A4", PAINEL, 24),
      coleta("Papel A4", FORNECEDORES, 90, { id: "caro" }),
    ]);
    comPrecoDeReferencia(
      referenciaDoPapel(
        {
          count: 2,
          highest: 90,
          mean: 57,
          median: 57,
          variationPercent: 275,
          shortSeries: true,
          deviatingQuoteIds: ["caro"],
          coefficientOfVariation: 81.9,
        },
        { quotes: 2, considered: 2 },
      ),
    );
    comConferenciaDaPesquisa(
      conferenciaApi({
        approvalLine: true,
        findings: [
          achadoApi(JUSTIFICADO),
          achadoApi({
            rule: "DEVIATING_KEPT",
            legalBasis: "IN 65/2021, art. 6º, § 3º",
            message: "1 preço a mais de 25% da mediana segue no cálculo. Desconsidere-o com o motivo ou justifique.",
            open: false,
            justification: { text: "Marca de referência do órgão.", author: null, at: "2026-12-22T15:00:00Z" },
          }),
          achadoApi({
            rule: "HIGH_VARIATION",
            level: "WARN",
            element: "V",
            message: "Coeficiente de variação de 81,9%, acima de 25%: a mediana representa melhor a série.",
            open: false,
          }),
        ],
      }),
    );
    const setRascunho = renderizarPainel(PainelDaAnaliseCritica, ANALISE_CRITICA);

    expect(await screen.findByText(/Justificado em/)).toBeInTheDocument();
    await userEvent.click(await screen.findByRole("button", { name: "Preencher com dados do processo" }));

    const texto = setRascunho.mock.calls[0]?.[0] as string;
    expect(texto).toContain("Variação | Coef. de Variação");
    expect(texto).toContain("| 275,0% | 81,9%");
    expect(texto).toContain(
      "Papel A4: apuração sobre menos preços que o mínimo da norma. Justificativa: Só dois fornecedores atendem a região.",
    );
    expect(texto).toContain("Mantidos na série. Justificativa: Marca de referência do órgão.");
    expect(texto).toContain("Papel A4: Coeficiente de variação de 81,9%, acima de 25%");
    expect(texto).toContain("De acordo com a pesquisa com menos de 3 preços, pela justificativa acima (IN SEGES/ME nº 65/2021).");
    expect(texto).toContain("Autoridade competente: ____");
    expect(texto).not.toContain("[Justificar");
    expect(texto).not.toContain("[Descrever");
  });

  it("preço de referência: diz a norma do processo, grava a resposta do recurso da União e sugere a forma de cálculo", async () => {
    comColetas([coleta("Papel A4", PAINEL, 24)]);
    comPrecoDeReferencia(referenciaApi());
    comConferenciaDaPesquisa(conferenciaApi({ suggestedMethod: "MEDIAN" }));
    const corpos = comGravacao(
      "union-transfer",
      conferenciaApi({
        unionVoluntaryTransfer: true,
        norm: normaQueValeApi({ reason: "UNION_TRANSFER" }),
        suggestedMethod: "MEDIAN",
      }),
    );
    renderizarPainel(PainelDoPrecoDeReferencia, PRECO_DE_REFERENCIA);

    expect(await screen.findByText("IN SEGES/ME nº 65/2021")).toBeInTheDocument();
    expect(screen.getByText(/mínimo de 3 preços por item · contratação similar de até 12 meses/)).toBeInTheDocument();
    expect(screen.getByText("O órgão ainda não escolheu a norma: vale a Instrução Normativa 65.")).toBeInTheDocument();
    expect(screen.getByText(/Forma de cálculo sugerida pela dispersão dos preços/)).toHaveTextContent(
      "Mediana dos preços obtidos",
    );
    const sim = screen.getByRole("button", { name: "Sim" });
    expect(sim).toHaveAccessibleDescription("Sem resposta, vale a norma do órgão.");

    await userEvent.click(sim);

    expect(await screen.findByText("Respondido: sim.")).toBeInTheDocument();
    expect(screen.getByText(/O processo usa recurso da União por transferência voluntária: vale a Instrução Normativa 65/)).toBeInTheDocument();
    // Marcar de novo a resposta atual volta a "não respondido".
    await userEvent.click(screen.getByRole("button", { name: "Sim" }));
    await waitFor(() => expect(corpos).toEqual([{ unionVoluntaryTransfer: true }, { unionVoluntaryTransfer: null }]));
  });

  it("preço de referência: responder 'não' é gravado, e a recusa do servidor aparece", async () => {
    comColetas([coleta("Papel A4", PAINEL, 24)]);
    comPrecoDeReferencia(referenciaApi());
    comConferenciaDaPesquisa(conferenciaApi({ unionVoluntaryTransfer: false }));
    servidor.use(
      http.put(`${urlDaApi}/procurement-processes/:id/price-research/union-transfer`, () =>
        HttpResponse.json(problema(400, PROCESSO_ENCERRADO), { status: 400 }),
      ),
    );
    renderizarComAvisos(PainelDoPrecoDeReferencia, PRECO_DE_REFERENCIA);

    expect(await screen.findByText("Respondido: não.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Sim" }));

    expect(await screen.findByText(PROCESSO_ENCERRADO)).toBeInTheDocument();
  });

  it("preço de referência: com o processo encerrado a pergunta fica travada, dizendo por quê", async () => {
    comProcessoEncerrado();
    comColetas([coleta("Papel A4", PAINEL, 24)]);
    comPrecoDeReferencia(referenciaApi());
    renderizarPainel(PainelDoPrecoDeReferencia, PRECO_DE_REFERENCIA);

    const sim = await screen.findByRole("button", { name: "Sim" });
    await waitFor(() => expect(sim).toBeDisabled());
    expect(sim).toHaveAccessibleDescription("Processo encerrado.");
    expect(screen.getByRole("button", { name: "Não" })).toBeDisabled();
    expect(screen.queryByText(/Forma de cálculo sugerida/)).not.toBeInTheDocument();
  });

  it("preço de referência: mostra o teto do painel e o achado de regra que a tela ainda não conhece", async () => {
    comColetas([coleta("Papel A4", PAINEL, 24)]);
    comPrecoDeReferencia(referenciaApi());
    comConferenciaDaPesquisa(
      conferenciaComAchadosApi([
        achadoApi({
          rule: "PANEL_ABOVE_MEDIAN",
          level: "BLOCK",
          element: "V",
          legalBasis: "IN 65/2021, art. 6º, § 6º",
          message: "Só há preço de painel: o preço apurado (R$ 110,00) não pode passar da mediana (R$ 100,00).",
        }),
        achadoApi({ rule: "REGRA_NOVA", level: "NIVEL_NOVO", message: "Regra que só o servidor conhece." }),
      ]),
    );
    renderizarPainel(PainelDoPrecoDeReferencia, PRECO_DE_REFERENCIA);

    expect(await screen.findByText(/Papel A4: Só há preço de painel/)).toBeInTheDocument();
    expect(screen.getByText(/Papel A4: Regra que só o servidor conhece\./)).toBeInTheDocument();
  });

  describe("o índice de atualização dos preços (§173)", () => {
    const ATUALIZACAO = {
      update: {
        index: "IPCA_E",
        indexLabel: "IPCA-E",
        baseMonth: "2026-03",
        targetMonth: "2026-11",
        baseIndex: 7400.12,
        targetIndex: 7583.73,
        factor: 1.024812,
        updatedPrice: 24.6,
      },
    };
    const comIndice = (indice: string, rotulo: string, extras: Record<string, unknown> = {}) =>
      referenciaApi({
        updateIndex: indice,
        updateIndexLabel: rotulo,
        updateEligible: 2,
        updateUnavailable: 0,
        ...extras,
      });
    const DISPENSA = achadoApi({
      rule: "PRICE_UPDATE_OFF",
      legalBasis: "Lei 14.133/2021, art. 23, § 1º, I e II; IN 65/2021, art. 5º, I e II",
      itemId: null,
      item: null,
      message:
        "2 preços de base pública de mês anterior ao da pesquisa, sem atualização pelo índice: justifique, ou escolha"
        + " o índice de atualização.",
    });

    function comTrocaDoIndice(resposta: object) {
      const corpos: unknown[] = [];
      servidor.use(
        http.put(`${urlDaApi}/procurement-processes/:id/price-estimation/update-index`, async ({ request }) => {
          corpos.push(await request.json());
          return HttpResponse.json(resposta);
        }),
      );
      return corpos;
    }

    it("mostra o índice que vale e quantos preços ele alcança, e a troca grava e refaz o cálculo", async () => {
      comColetas([coleta("Papel A4", PAINEL, 24, { ...origem(), ...ATUALIZACAO })]);
      comPrecoDeReferencia(comIndice("IPCA_E", "IPCA-E"));
      const corpos = comTrocaDoIndice(comIndice("INPC", "INPC", { total: 3100 }));
      renderizarPainel(PainelDoPrecoDeReferencia, PRECO_DE_REFERENCIA);

      const campo = await screen.findByRole("button", { name: "Índice de atualização dos preços" });
      expect(campo).toHaveTextContent("IPCA-E (padrão)");
      expect(screen.getByText(/2 preços de base pública são de mês anterior ao da pesquisa\./)).toBeInTheDocument();
      expect(screen.getByText(/O valor atualizado é o que entra no cálculo \(Art\. 23, § 1º, I e II, Lei 14\.133\/21\)\./)).toBeInTheDocument();

      await userEvent.click(campo);
      await userEvent.click(screen.getByRole("option", { name: "INPC" }));

      await waitFor(() => expect(corpos).toEqual([{ index: "INPC" }]));
      await waitFor(() =>
        expect(screen.getByRole("button", { name: "Índice de atualização dos preços" })).toHaveTextContent("INPC"),
      );
      expect(await screen.findByText("R$ 3.100,00")).toBeInTheDocument();
    });

    it("escolher o índice que já vale não grava nada", async () => {
      comColetas([coleta("Papel A4", PAINEL, 24)]);
      comPrecoDeReferencia(comIndice("IPCA_E", "IPCA-E", { updateEligible: 1 }));
      const corpos = comTrocaDoIndice(comIndice("IPCA_E", "IPCA-E"));
      renderizarPainel(PainelDoPrecoDeReferencia, PRECO_DE_REFERENCIA);

      const campo = await screen.findByRole("button", { name: "Índice de atualização dos preços" });
      expect(screen.getByText(/1 preço de base pública é de mês anterior ao da pesquisa\./)).toBeInTheDocument();
      await userEvent.click(campo);
      await userEvent.click(screen.getByRole("option", { name: "IPCA-E (padrão)" }));

      expect(corpos).toEqual([]);
    });

    it("a recusa do servidor aparece, e o índice fica o de antes", async () => {
      comColetas([coleta("Papel A4", PAINEL, 24)]);
      comPrecoDeReferencia(comIndice("IPCA_E", "IPCA-E"));
      servidor.use(
        http.put(`${urlDaApi}/procurement-processes/:id/price-estimation/update-index`, () =>
          HttpResponse.json(problema(400, PROCESSO_ENCERRADO), { status: 400 }),
        ),
      );
      renderizarComAvisos(PainelDoPrecoDeReferencia, PRECO_DE_REFERENCIA);

      await userEvent.click(await screen.findByRole("button", { name: "Índice de atualização dos preços" }));
      await userEvent.click(screen.getByRole("option", { name: "Sem atualização" }));

      expect(await screen.findByText(PROCESSO_ENCERRADO)).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Índice de atualização dos preços" })).toHaveTextContent(
        "IPCA-E (padrão)",
      );
    });

    it("sem preço de mês anterior ao da pesquisa, o campo não aparece: a escolha não mudaria número nenhum", async () => {
      comColetas([coleta("Papel A4", PAINEL, 24)]);
      comPrecoDeReferencia(comIndice("IPCA_E", "IPCA-E", { updateEligible: 0 }));
      renderizarPainel(PainelDoPrecoDeReferencia, PRECO_DE_REFERENCIA);

      expect(await screen.findByText(/Preço de referência total/)).toBeInTheDocument();
      expect(screen.queryByText("Índice de Atualização")).not.toBeInTheDocument();
    });

    it("com o processo encerrado, ou com índice que a tela não conhece, o índice só é lido", async () => {
      comProcessoEncerrado();
      comColetas([coleta("Papel A4", PAINEL, 24)]);
      comPrecoDeReferencia(comIndice("INPC", "INPC"));
      renderizarPainel(PainelDoPrecoDeReferencia, PRECO_DE_REFERENCIA);

      expect(await screen.findByText("Índice de Atualização")).toBeInTheDocument();
      await waitFor(() =>
        expect(screen.queryByRole("button", { name: "Índice de atualização dos preços" })).not.toBeInTheDocument(),
      );
      expect(screen.getByText("INPC")).toBeInTheDocument();
    });

    it("o índice que esta versão da tela não conhece aparece pelo nome do servidor, sem campo de troca", async () => {
      comColetas([coleta("Papel A4", PAINEL, 24)]);
      comPrecoDeReferencia(comIndice("IGP_M", "IGP-M"));
      renderizarPainel(PainelDoPrecoDeReferencia, PRECO_DE_REFERENCIA);

      expect(await screen.findByText("IGP-M")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Índice de atualização dos preços" })).not.toBeInTheDocument();
    });

    it("a dispensa da atualização pede a justificativa na seção, e ela é gravada sem item", async () => {
      comColetas([coleta("Papel A4", PAINEL, 24)]);
      comPrecoDeReferencia(comIndice("NONE", "sem atualização"));
      comConferenciaDaPesquisa(conferenciaComAchadosApi([DISPENSA]));
      const corpos = comGravacao("justifications", conferenciaApi({ findings: [{ ...DISPENSA, ...JUSTIFICADO }] }));
      renderizarPainel(PainelDoPrecoDeReferencia, PRECO_DE_REFERENCIA);

      expect(await screen.findByText(/sem atualização pelo índice: justifique/)).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Índice de atualização dos preços" })).toHaveTextContent(
        "Sem atualização",
      );
      // Com a atualização dispensada, a frase não promete valor atualizado.
      expect(screen.getByText(/Sem atualização, valem como vieram da fonte\./)).toBeInTheDocument();
      expect(screen.queryByText(/O valor atualizado é o que entra no cálculo/)).not.toBeInTheDocument();
      await userEvent.type(screen.getByRole("textbox", { name: "Justificativa" }), "Preços de ata vigente");
      await userEvent.click(screen.getByRole("button", { name: "Salvar Justificativa" }));

      await waitFor(() =>
        expect(corpos).toEqual([{ rule: "PRICE_UPDATE_OFF", text: "Preços de ata vigente" }]),
      );
    });

    it("'Preencher com dados do processo' escreve a memória da atualização de cada preço", async () => {
      comEstimativaQueGrava({ priceEstimationMethod: "MEAN" });
      comColetas([coleta("Papel A4", PAINEL, 24, { ...origem(), ...ATUALIZACAO }), coleta("Papel A4", FORNECEDORES, 26)]);
      comPrecoDeReferencia(comIndice("IPCA_E", "IPCA-E"));
      const setRascunho = renderizarPainel(PainelDoPrecoDeReferencia, PRECO_DE_REFERENCIA);
      await screen.findByRole("button", { name: "Índice de atualização dos preços" });

      await userEvent.click(await screen.findByRole("button", { name: "Preencher com dados do processo" }));

      const texto = setRascunho.mock.calls[0]?.[0] as string;
      expect(texto).toContain("foram atualizados pelo IPCA-E (IBGE)");
      expect(texto).toContain("03/2026 (7.400,12)");
      expect(texto).toContain("11/2026 (7.583,73)");
      expect(texto).toContain("1,024812");
      expect(texto).toContain("R$ 24,60");
    });

    it("preços coletados: o preço atualizado mostra o índice, os meses, o valor e o fator", async () => {
      comColetas([coleta("Papel A4", PAINEL, 24, { ...origem(), ...ATUALIZACAO }), coleta("Papel A4", FORNECEDORES, 26)]);
      comPrecoDeReferencia(comIndice("IPCA_E", "IPCA-E"));
      renderizarPainel(PainelDasColetas, PRECOS_COLETADOS);

      expect(
        await screen.findByText("Atualizado pelo IPCA-E de 03/2026 a 11/2026: R$ 24,60 (fator 1,024812)"),
      ).toBeInTheDocument();
      expect(screen.getAllByText(/Atualizado pelo/)).toHaveLength(1);
    });
  });

  it("preço de referência: sem a conferência, a seção diz que não pôde conferir e segue", async () => {
    comColetas([coleta("Papel A4", PAINEL, 24)]);
    comPrecoDeReferencia(referenciaApi());
    comConferenciaDaPesquisaEmErro();
    renderizarPainel(PainelDoPrecoDeReferencia, PRECO_DE_REFERENCIA);

    expect(
      await screen.findByText("Não foi possível conferir a pesquisa de preços agora. Ela é conferida ao gerar."),
    ).toBeInTheDocument();
    expect(screen.getByText(/Preço de referência total/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Sim" })).not.toBeInTheDocument();
  });
});

/** As fontes complementares (§176; ADR-161 do back-end): tabela, sítio, mídia, BPS e o teto da CMED. */
describe("fontes complementares", () => {
  const TABELA = "Tabela de referência aprovada pelo Poder Executivo federal";
  const escolher = async (campo: string, opcao: RegExp | string) => {
    await userEvent.click(await screen.findByRole("button", { name: campo }));
    await userEvent.click(await screen.findByRole("option", { name: opcao }));
  };
  const registrar = () => screen.getByRole("button", { name: "Registrar Preço" });

  /** Abre o registro com o item, a fonte e o preço, e guarda o que for enviado. */
  async function abrirRegistro(fonte: RegExp, preco: string) {
    const enviados: Record<string, unknown>[] = [];
    comColetas([]);
    comConsolidacao([PAPEL_NA_DEMANDA]);
    servidor.use(
      http.post(`${urlDaApi}/procurement-processes/:id/price-quotes`, async ({ request }) => {
        enviados.push((await request.json()) as Record<string, unknown>);
        return HttpResponse.json(coleta("Papel A4", TABELA, 24), { status: 201 });
      }),
    );
    renderizarPainel(PainelDasColetas, PRECOS_COLETADOS);
    await abrirORegistro();
    await screen.findByRole("button", { name: "Item Pesquisado" });
    await escolher("Item Pesquisado", "Papel A4 · RESMA");
    await escolher("Fonte Consultada", fonte);
    await userEvent.type(screen.getByLabelText(/Preço Obtido/), preco);
    return enviados;
  }

  it("SINAPI pede código, UF, mês e encargos, um de cada vez, e envia a fonte", async () => {
    const enviados = await abrirRegistro(/Tabela de referência/, "31,57");

    expect(registrar()).toBeDisabled();
    expect(registrar()).toHaveAccessibleDescription("Diga de que tabela, sítio ou publicação é o preço.");
    await escolher("Tabela", "SINAPI");
    expect(registrar()).toHaveAccessibleDescription("Informe o código da composição ou do insumo.");
    await userEvent.type(screen.getByLabelText("Código na Tabela"), "88309");
    await escolher("Estado da Tabela", "ES");
    await userEvent.type(screen.getByLabelText("Mês de Referência"), "102026");
    expect(screen.getByLabelText("Mês de Referência")).toHaveValue("10/2026");
    expect(registrar()).toHaveAccessibleDescription("Informe o regime dos encargos sociais.");
    await escolher("Encargos Sociais", "Sem desoneração");
    await userEvent.click(registrar());

    await waitFor(() => expect(enviados).toHaveLength(1));
    expect(enviados[0]).toMatchObject({
      unitPrice: 31.57,
      reference: { kind: "SINAPI", code: "88309", uf: "ES", month: "2026-10", charges: "WITHOUT_RELIEF", title: null, url: null },
    });
  });

  it("a outra tabela federal pede nome e mês, sem encargos", async () => {
    const enviados = await abrirRegistro(/Tabela de referência/, "10");
    await escolher("Tabela", "Outra tabela federal");
    expect(screen.queryByRole("button", { name: "Encargos Sociais" })).not.toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("Nome da Tabela"), "Tabela SUS");
    await userEvent.type(screen.getByLabelText("Mês de Referência"), "102026");
    await userEvent.click(registrar());
    await waitFor(() => expect(enviados).toHaveLength(1));
    expect(enviados[0]).toMatchObject({ reference: { kind: "FEDERAL_TABLE", title: "Tabela SUS", month: "2026-10", charges: null } });
  });

  it("o sítio pede o endereço, e o preço por fração de centavo vai inteiro", async () => {
    const enviados = await abrirRegistro(/mídia especializada/, "0,0749");
    await escolher("Onde o Preço Foi Visto", "Sítio eletrônico");
    expect(screen.getByLabelText("Nome do Sítio")).toBeInTheDocument();
    expect(registrar()).toHaveAccessibleDescription(/Informe o endereço completo da página/);
    await userEvent.type(screen.getByLabelText("Endereço da Página"), "www.loja.com.br/papel");
    await userEvent.click(registrar());
    await waitFor(() => expect(enviados).toHaveLength(1));
    expect(enviados[0]).toMatchObject({ unitPrice: 0.0749, reference: { kind: "WEBSITE", url: "https://www.loja.com.br/papel" } });
  });

  it("trocar de fonte recomeça os campos, e a fonte que não é publicada vai sem eles", async () => {
    const enviados = await abrirRegistro(/mídia especializada/, "24");
    await escolher("Onde o Preço Foi Visto", "Mídia especializada");
    await userEvent.type(screen.getByLabelText("Nome da Publicação"), "Guia");
    await escolher("Fonte Consultada", /Tabela de referência/);
    expect(screen.getByRole("button", { name: "Tabela" })).toHaveTextContent("Selecione...");
    await escolher("Fonte Consultada", /Painel de Preços/);
    expect(screen.queryByRole("button", { name: "Tabela" })).not.toBeInTheDocument();
    await userEvent.click(registrar());
    await waitFor(() => expect(enviados).toHaveLength(1));
    expect(enviados[0]).toMatchObject({ source: PAINEL, reference: null });
  });

  it("o que foi digitado na fonte volta depois de atualizar a página", async () => {
    await abrirRegistro(/mídia especializada/, "24");
    await escolher("Onde o Preço Foi Visto", "Mídia especializada");
    await userEvent.type(screen.getByLabelText("Nome da Publicação"), "Guia");
    cleanup();

    renderizarPainel(PainelDasColetas, PRECOS_COLETADOS);
    await waitFor(() => expect(screen.getByLabelText("Nome da Publicação")).toHaveValue("Guia"));
  });

  it("o rascunho guardado antes do registro guiado ainda abre", async () => {
    comColetas([]);
    comConsolidacao([PAPEL_NA_DEMANDA]);
    window.sessionStorage.setItem(
      `geradocs:rascunho:coleta:${PROCESSO}:nova`,
      JSON.stringify({
        base: "{}",
        valores: { itemId: "item-papel-a4", item: "Papel A4", unidade: "RESMA", fonte: MIDIA, valorUnitario: "24,00", coletadoEm: "" },
      }),
    );
    renderizarPainel(PainelDasColetas, PRECOS_COLETADOS);
    await waitFor(() => expect(screen.getByLabelText(/Preço Obtido/)).toHaveValue("24,00"));
    expect(screen.getByRole("button", { name: "Onde o Preço Foi Visto" })).toHaveTextContent("Selecione...");
  });

  /** Guarda o corpo da correção de uma coleta. */
  function comCorrecao() {
    const enviados: Record<string, unknown>[] = [];
    servidor.use(
      http.put(`${urlDaApi}/procurement-processes/:id/price-quotes/:coleta`, async ({ request }) => {
        enviados.push((await request.json()) as Record<string, unknown>);
        return HttpResponse.json(coleta("Papel A4", TABELA, 24));
      }),
    );
    return enviados;
  }

  it("a correção reabre a fonte publicada com os campos, e a linha mostra a hora do acesso e o endereço", async () => {
    comConsolidacao([PAPEL_NA_DEMANDA]);
    comColetas([
      coleta("Papel A4", "Sítio eletrônico: loja.com.br", 24, {
        sourceKind: "PUBLISHED_REFERENCE",
        reference: { kind: "WEBSITE", url: "https://loja.com.br/p" },
      }),
    ]);
    const enviados = comCorrecao();
    renderizarPainel(PainelDasColetas, PRECOS_COLETADOS);

    const linha = await linhaDe("Sítio eletrônico: loja.com.br");
    expect(linha.getByText(/20\/08\/2026 às 11:30/)).toBeInTheDocument();
    expect(linha.getByRole("link", { name: /Abrir a página da fonte/ })).toHaveAttribute("href", "https://loja.com.br/p");

    await escolherNaLinha("Corrigir", linha);
    expect(screen.getByRole("button", { name: "Fonte Consultada" })).toHaveTextContent("mídia especializada");
    expect(screen.getByLabelText("Endereço da Página")).toHaveValue("https://loja.com.br/p");
    await userEvent.type(screen.getByLabelText("Observação"), "frete incluído");
    await userEvent.click(screen.getByRole("button", { name: "Salvar Correção" }));
    await waitFor(() => expect(enviados).toHaveLength(1));
    expect(enviados[0]).toMatchObject({ note: "frete incluído", reference: { kind: "WEBSITE", url: "https://loja.com.br/p" } });
  });

  it("a coleta antiga sem a fonte identificada pode ser corrigida sem ela; começada, precisa ser completa", async () => {
    comConsolidacao([PAPEL_NA_DEMANDA]);
    comColetas([coleta("Papel A4", TABELA, 24, { sourceKind: "PUBLISHED_REFERENCE" })]);
    const enviados = comCorrecao();
    renderizarPainel(PainelDasColetas, PRECOS_COLETADOS);
    await screen.findByRole("button", { name: /^Opções/ });
    await escolherNaLinha("Corrigir");

    const salvar = screen.getByRole("button", { name: "Salvar Correção" });
    await waitFor(() => expect(salvar).toBeEnabled());
    await escolher("Tabela", "SICRO");
    expect(salvar).toBeDisabled();
    cleanup();
    window.sessionStorage.clear();

    renderizarPainel(PainelDasColetas, PRECOS_COLETADOS);
    await screen.findByRole("button", { name: /^Opções/ });
    await escolherNaLinha("Corrigir");
    await userEvent.click(await screen.findByRole("button", { name: "Salvar Correção" }));
    await waitFor(() => expect(enviados).toHaveLength(1));
    expect(enviados[0]).toMatchObject({ source: TABELA, reference: null });
  });

  it("o preço do Banco de Preços em Saúde mostra as quatro casas, a data da compra e o registro na fonte", async () => {
    comColetas([
      coleta("Papel A4", "Banco de Preços em Saúde", 0.0749, {
        sourceKind: "OFFICIAL_SYSTEM",
        ...origem({ base: "HEALTH_PRICE_BANK", purchaseId: null, publicLink: "https://apidadosabertos.saude.gov.br/x" }),
      }),
    ]);
    renderizarPainel(PainelDasColetas, PRECOS_COLETADOS);
    const linha = await linhaDe("R$ 0,0749");
    expect(linha.getByText(/Banco de Preços em Saúde · CAMARA MUNICIPAL DE POA - SP \(SP\) · compra em 21\/10\/2026/)).toBeInTheDocument();
    expect(linha.getByRole("link", { name: "Ver o registro (abre em outra aba)" })).toBeInTheDocument();
  });

  it("os avisos das coletas aparecem em Preços Coletados", async () => {
    comColetas([coleta("Papel A4", TABELA, 24)]);
    comConferenciaDaPesquisa(
      conferenciaApi({
        findings: ["REFERENCE_NOT_IDENTIFIED", "PUBLISHED_REFERENCE_OLD", "POSSIBLE_SAME_PURCHASE"].map((rule) =>
          achadoApi({ rule, level: "WARN", open: false, message: `Aviso ${rule}.` }),
        ),
      }),
    );
    renderizarPainel(PainelDasColetas, PRECOS_COLETADOS);
    for (const regra of ["REFERENCE_NOT_IDENTIFIED", "PUBLISHED_REFERENCE_OLD", "POSSIBLE_SAME_PURCHASE"]) {
      expect(await screen.findByText(new RegExp(`Aviso ${regra}`))).toBeInTheDocument();
    }
  });
});

describe("o teto da CMED no preço de referência", () => {
  const TETO = {
    itemId: "item-papel-a4",
    registration: "1023501230011",
    presentation: "Losartana 50 mg, 30 comprimidos",
    packagePrice: 2.5,
    unitsPerPackage: 30,
    unitCeiling: 0.0833,
    listDate: "2026-12-10",
  };
  const quadro = async () => within(await screen.findByRole("region", { name: "Teto da CMED" }));

  /** As gravações do teto, com o que o servidor devolve depois de cada uma. */
  function comTeto(metodo: "put" | "delete", resposta: () => Response) {
    const pedidos: { item: string; corpo: unknown }[] = [];
    servidor.use(
      http[metodo](
        `${urlDaApi}/procurement-processes/:id/price-research/items/:item/medicine-ceiling`,
        async ({ request, params }) => {
          pedidos.push({ item: String(params.item), corpo: metodo === "put" ? await request.json() : null });
          return resposta();
        },
      ),
    );
    return pedidos;
  }

  function abrir() {
    comColetas([coleta("Papel A4", PAINEL, 24)]);
    comPrecoDeReferencia(referenciaApi());
    renderizarComAvisos(PainelDoPrecoDeReferencia, PRECO_DE_REFERENCIA);
  }

  it("informa o teto com a embalagem da lista, e ele aparece por unidade", async () => {
    comConferenciaDaPesquisa(conferenciaApi());
    const pedidos = comTeto("put", () => HttpResponse.json(conferenciaApi({ ceilings: [TETO] })));
    abrir();
    const teto = await quadro();
    expect(teto.getByRole("link", { name: "Abrir a lista oficial" })).toHaveAttribute("href", expect.stringContaining("anvisa"));
    await userEvent.click(await teto.findByRole("button", { name: "Informar Teto" }));

    // Com um item só, ele já vem escolhido.
    expect(teto.getByRole("button", { name: "Medicamento" })).toHaveTextContent("Papel A4");
    const salvar = teto.getByRole("button", { name: "Salvar Teto" });
    expect(salvar).toHaveAccessibleDescription("Copie da lista o produto e a apresentação.");
    await userEvent.type(teto.getByLabelText("Produto e Apresentação"), "Losartana 50 mg, 30 comprimidos");
    await userEvent.type(teto.getByLabelText("Preço Máximo da Embalagem"), "2,50");
    await userEvent.type(teto.getByLabelText("Unidades na Embalagem"), "30 cp");
    await userEvent.type(teto.getByLabelText("Data da Lista"), "10122");
    expect(salvar).toHaveAccessibleDescription("Data incompleta. Use dd/mm/aaaa.");
    await userEvent.type(teto.getByLabelText("Data da Lista"), "026");
    await userEvent.type(teto.getByLabelText("Registro na Anvisa"), "1.0235.0123.001-1");
    await userEvent.click(salvar);

    expect(await teto.findByText("R$ 0,0833 por unidade: R$ 2,50 a embalagem com 30, lista de 10/12/2026")).toBeInTheDocument();
    expect(teto.getByText("Losartana 50 mg, 30 comprimidos · registro 1023501230011")).toBeInTheDocument();
    expect(await screen.findByText("Teto da CMED salvo.")).toBeInTheDocument();
    expect(pedidos).toEqual([
      {
        item: "item-papel-a4",
        corpo: {
          registration: "1.0235.0123.001-1",
          presentation: "Losartana 50 mg, 30 comprimidos",
          packagePrice: 2.5,
          unitsPerPackage: 30,
          listDate: "2026-12-10",
        },
      },
    ]);
    // O único item já tem teto: não há outro a informar.
    expect(teto.queryByRole("button", { name: "Informar Teto" })).not.toBeInTheDocument();
  });

  it("com mais de um item, escolhe-se o medicamento; Cancelar fecha sem gravar", async () => {
    comConferenciaDaPesquisa(conferenciaApi());
    comColetas([]);
    comPrecoDeReferencia(
      referenciaApi({
        items: [
          itemDaReferenciaApi(),
          itemDaReferenciaApi({ itemId: "item-losartana", description: "Losartana", unit: "COMPRIMIDO" }),
          itemDaReferenciaApi({ itemId: "item-sem-unidade", description: "Dipirona", unit: null }),
          itemDaReferenciaApi({ itemId: "item-fora", description: "Caneta", pending: "NOT_IN_DEMAND" }),
        ],
      }),
    );
    renderizarComAvisos(PainelDoPrecoDeReferencia, PRECO_DE_REFERENCIA);
    const teto = await quadro();
    await userEvent.click(await teto.findByRole("button", { name: "Informar Teto" }));
    expect(teto.getByRole("button", { name: "Salvar Teto" })).toHaveAccessibleDescription("Escolha o medicamento.");
    await userEvent.click(teto.getByRole("button", { name: "Medicamento" }));
    // O item que saiu da demanda não recebe teto.
    expect(teto.getAllByRole("option").map((opcao) => opcao.textContent)).toEqual([
      "Papel A4 · RESMA",
      "Losartana · COMPRIMIDO",
      "Dipirona",
    ]);
    await userEvent.click(await teto.findByRole("option", { name: "Losartana · COMPRIMIDO" }));
    expect(teto.getByRole("button", { name: "Medicamento" })).toHaveTextContent("Losartana");
    await userEvent.click(teto.getByRole("button", { name: "Cancelar" }));
    expect(teto.queryByRole("button", { name: "Salvar Teto" })).not.toBeInTheDocument();
  });

  it("o teto do item substituído na solução escolhida diz isso, e não que ele está fora da demanda (decisão 181)", async () => {
    comConferenciaDaPesquisa(conferenciaApi({ ceilings: [{ ...TETO, itemId: "t1" }] }));
    comColetas([]);
    comConsolidacao([{ ...PAPEL_NA_DEMANDA, id: "t1" }], [{ ...PAPEL_NA_DEMANDA, id: "item-papel-a4" }]);
    comPrecoDeReferencia(referenciaApi({ items: [itemDaReferenciaApi(), itemDaReferenciaApi({ itemId: "t1", pending: "NOT_IN_DEMAND" })] }));
    renderizarComAvisos(PainelDoPrecoDeReferencia, PRECO_DE_REFERENCIA);
    expect(await (await quadro()).findByText(/Item substituído na solução escolhida/)).toBeInTheDocument();
    expect(screen.queryByText(/Item fora da demanda/)).not.toBeInTheDocument();
  });

  it("o teto do item que saiu com a troca de solução não diz que ele está fora da demanda", async () => {
    comConferenciaDaPesquisa(conferenciaApi({ ceilings: [{ ...TETO, itemId: "i1" }] }));
    comColetas([]);
    comConsolidacao([PAPEL_NA_DEMANDA]);
    abrir();
    expect(await (await quadro()).findByText("Item fora do que se cota")).toBeInTheDocument();
    expect(screen.queryByText(/fora da demanda/i)).not.toBeInTheDocument();
  });

  it("corrige com o que está gravado e retira com confirmação", async () => {
    comConferenciaDaPesquisa(conferenciaApi({ ceilings: [{ ...TETO, registration: undefined }] }));
    const gravados = comTeto("put", () => HttpResponse.json(conferenciaApi({ ceilings: [{ ...TETO, unitsPerPackage: 60, unitCeiling: 0.0417 }] })));
    const retirados = comTeto("delete", () => HttpResponse.json(conferenciaApi()));
    abrir();
    const teto = await quadro();
    await teto.findByText("Papel A4");
    await userEvent.click(teto.getByRole("button", { name: "Corrigir" }));
    expect(teto.getByLabelText("Medicamento")).toBeDisabled();
    expect(teto.getByLabelText("Preço Máximo da Embalagem")).toHaveValue("2,50");
    await userEvent.clear(teto.getByLabelText("Unidades na Embalagem"));
    await userEvent.type(teto.getByLabelText("Unidades na Embalagem"), "60");
    await userEvent.click(teto.getByRole("button", { name: "Salvar Teto" }));
    expect(await teto.findByText(/R\$ 0,0417 por unidade/)).toBeInTheDocument();
    expect(gravados).toHaveLength(1);

    await userEvent.click(teto.getByRole("button", { name: "Retirar" }));
    await userEvent.click(teto.getByRole("button", { name: "Cancelar" }));
    expect(retirados).toHaveLength(0);
    await userEvent.click(teto.getByRole("button", { name: "Retirar" }));
    await userEvent.click(teto.getByRole("button", { name: "Confirmar" }));
    expect(await screen.findByText("Teto retirado.")).toBeInTheDocument();
    expect(teto.queryByRole("list", { name: "Tetos da CMED" })).not.toBeInTheDocument();
    expect(retirados).toEqual([{ item: "item-papel-a4", corpo: null }]);
  });

  it("a recusa do servidor aparece, e o formulário fica aberto com o que foi digitado", async () => {
    comConferenciaDaPesquisa(conferenciaApi({ ceilings: [TETO] }));
    const recusa = () =>
      HttpResponse.json(problema(400, "A data da lista da CMED não pode estar no futuro.", "BUSINESS_RULE_VIOLATION"), { status: 400 });
    comTeto("put", recusa);
    comTeto("delete", recusa);
    abrir();
    const teto = await quadro();
    await teto.findByText("Papel A4");
    await userEvent.click(teto.getByRole("button", { name: "Retirar" }));
    await userEvent.click(teto.getByRole("button", { name: "Confirmar" }));
    expect(await screen.findByText("A data da lista da CMED não pode estar no futuro.")).toBeInTheDocument();
    await userEvent.click(teto.getByRole("button", { name: "Cancelar" }));
    await userEvent.click(teto.getByRole("button", { name: "Corrigir" }));
    await userEvent.click(teto.getByRole("button", { name: "Salvar Teto" }));
    await waitFor(() => expect(teto.getByRole("button", { name: "Salvar Teto" })).toBeEnabled());
    expect(teto.getByLabelText("Produto e Apresentação")).toHaveValue("Losartana 50 mg, 30 comprimidos");
  });

  it("acima do teto pede a justificativa junto do quadro", async () => {
    const achado = achadoApi({
      rule: "ABOVE_CMED_CEILING",
      legalBasis: "Lei 10.742/2003; Resolução CMED 3/2011",
      message: "O preço apurado (R$ 0,09) passa do teto da CMED (R$ 0,0833 por unidade, lista de 10/12/2026): reveja os preços ou justifique.",
    });
    comConferenciaDaPesquisa(conferenciaComAchadosApi([achado], { ceilings: [TETO] }));
    abrir();
    expect(await screen.findByText(/passa do teto da CMED/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Salvar Justificativa" })).toBeInTheDocument();
  });

  it("o teto que não se compara avisa junto do quadro, sem pedir justificativa (decisão 183)", async () => {
    const achado = achadoApi({
      rule: "CEILING_NOT_COMPARED",
      level: "WARN",
      open: false,
      itemId: "item-papel-a4",
      message: "O preço não foi comparado com o teto da CMED: o item é pedido por CX. Confira a unidade.",
    });
    comConferenciaDaPesquisa(conferenciaComAchadosApi([achado], { ceilings: [{ ...TETO, compared: false }] }));
    abrir();
    expect(await screen.findByText(/não foi comparado com o teto da CMED/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Salvar Justificativa" })).not.toBeInTheDocument();
  });

  it("encerrado, mostra o que foi gravado sem botões; sem teto, o quadro não aparece", async () => {
    comProcessoEncerrado();
    comConsolidacao([PAPEL_NA_DEMANDA]);
    comConferenciaDaPesquisa(conferenciaApi({ ceilings: [{ ...TETO, itemId: "saiu-da-demanda" }] }));
    abrir();
    const teto = await quadro();
    expect(await teto.findByText("Item fora do que se cota")).toBeInTheDocument();
    await waitFor(() => expect(teto.queryByRole("button")).not.toBeInTheDocument());
    cleanup();

    comConferenciaDaPesquisa(conferenciaApi());
    abrir();
    expect(await screen.findByText(/Norma da pesquisa/)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("region", { name: "Teto da CMED" })).not.toBeInTheDocument());
  });
});

describe("pesquisa com muitos itens (§218)", () => {
  const NOMES = ["Papel A4", "Caneta", "Lápis", "Borracha", "Grampo"];
  const consolidado = (descricao: string) => ({ ...PAPEL_NA_DEMANDA, id: `id-${descricao}`, description: descricao });
  const pronto = (descricao: string, extras: Record<string, unknown> = {}) =>
    itemDaReferenciaApi({ itemId: `id-${descricao}`, description: descricao, ...extras });
  const tresPrecos = (descricao: string) =>
    [20, 30, 40].map((valor) =>
      coleta(descricao, PAINEL, valor, { id: `${descricao}-${valor}`, itemId: `id-${descricao}` }),
    );

  /** Cinco itens: Lápis está curto, Grampo não tem preço, e os outros estão prontos. */
  function comCincoItens() {
    comColetas([
      ...tresPrecos("Papel A4"),
      ...tresPrecos("Caneta"),
      coleta("Lápis", PAINEL, 2, { id: "lapis-2", itemId: "id-Lápis" }),
      ...tresPrecos("Borracha"),
    ]);
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/demand-consolidation`, () =>
        HttpResponse.json({ items: NOMES.map(consolidado), pricedItems: NOMES.map(consolidado), incongruences: [] }),
      ),
    );
    comPrecoDeReferencia(
      referenciaApi({
        items: [
          pronto("Papel A4"),
          pronto("Caneta"),
          pronto("Lápis", {
            quotes: 1,
            considered: 1,
            series: serieApi({ count: 1, lowest: 2, highest: 2, mean: 2, median: 2, variationPercent: 0, shortSeries: true }),
          }),
          pronto("Borracha"),
          pronto("Grampo", { quotes: 0, considered: 0, series: null, unitPrice: null, subtotal: null, pending: "NO_PRICES" }),
        ],
      }),
    );
  }
  const titulos = async () =>
    within(await screen.findByRole("list", { name: "Itens da pesquisa" }))
      .getAllByRole("heading", { level: 4 })
      .map((titulo) => titulo.textContent);

  it("cada item é uma linha com a situação, os pendentes primeiro, e o preço só aparece ao abrir", async () => {
    comCincoItens();
    renderizarPainel(PainelDasColetas, PRECOS_COLETADOS);

    await waitFor(async () => expect(await titulos()).toEqual(["Lápis", "Grampo", "Borracha", "Caneta", "Papel A4"]));
    expect(screen.getByText("Menos de três preços: justifique")).toBeInTheDocument();
    expect(screen.getByText("Sem preço")).toBeInTheDocument();
    expect(screen.getAllByText("Pronto")).toHaveLength(3);
    expect(screen.getByText(/2 de 5 itens pendentes\./)).toBeInTheDocument();
    expect(screen.queryByText("R$ 20,00")).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Caneta" }));
    const caneta = within(screen.getByRole("group", { name: "Preços de Caneta" }));
    expect(caneta.getByText("R$ 20,00")).toBeInTheDocument();
    expect(caneta.getAllByRole("button", { name: /^Opções/ })).toHaveLength(3);
  });

  it("abrir o item sem preço já busca pelo texto dele, sem pedir o item", async () => {
    comCincoItens();
    const buscas: string[] = [];
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/items/:item/similar-purchases`, ({ request, params }) => {
        buscas.push(`${String(params.item)}:${new URL(request.url).searchParams.get("query")}`);
        return HttpResponse.json(problema(500, "Sem resposta."), { status: 500 });
      }),
    );
    renderizarPainel(PainelDasColetas, PRECOS_COLETADOS);

    await userEvent.click(await screen.findByRole("button", { name: "Grampo" }));
    const grampo = within(screen.getByRole("group", { name: "Preços de Grampo" }));
    expect(await grampo.findByRole("region", { name: "Buscar Preços em Base Pública" })).toBeInTheDocument();
    await waitFor(() => expect(buscas).toEqual(["id-Grampo:Grampo"]));
    expect(grampo.queryByRole("button", { name: "Item Pesquisado" })).not.toBeInTheDocument();

    await userEvent.click(grampo.getByRole("button", { name: "Fechar" }));
    expect(grampo.getByRole("button", { name: "Buscar Preços de Grampo" })).toBeInTheDocument();
  });

  it("o achado de um item fica dentro da linha dele; o do processo segue à vista", async () => {
    comCincoItens();
    comConferenciaDaPesquisa(
      conferenciaApi({
        findings: [
          achadoApi({ rule: "NO_SUPPORT_DOCUMENT", level: "WARN", itemId: "id-Caneta", item: "Caneta", message: "Falta o anexo." }),
          achadoApi({ rule: "NO_SUPPORT_DOCUMENT", level: "WARN", itemId: null, item: null, message: "Aviso do processo." }),
        ],
      }),
    );
    renderizarPainel(PainelDasColetas, PRECOS_COLETADOS);

    expect(await screen.findByText(/Aviso do processo\./)).toBeInTheDocument();
    expect(await screen.findByText("Conferir")).toBeInTheDocument();
    expect(screen.queryByText(/Falta o anexo\./)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Caneta" }));
    expect(screen.getByText(/Falta o anexo\./)).toBeInTheDocument();
  });

  it("a correção em rascunho abre a linha do item", async () => {
    comCincoItens();
    renderizarPainel(PainelDasColetas, PRECOS_COLETADOS);
    await userEvent.click(await screen.findByRole("button", { name: "Lápis" }));
    await escolherNaLinha("Corrigir", within(screen.getByRole("group", { name: "Preços de Lápis" })));
    await userEvent.type(screen.getByLabelText("Observação"), "frete incluído");
    cleanup();

    renderizarPainel(PainelDasColetas, PRECOS_COLETADOS);
    await waitFor(() => expect(screen.getByLabelText("Observação")).toHaveValue("frete incluído"));
    expect(screen.getByRole("button", { name: "Lápis" })).toHaveAttribute("aria-expanded", "true");
  });

  it("na análise crítica, com mais de três itens apontados, cada um abre ao clicar, com os em aberto primeiro", async () => {
    comCincoItens();
    comConferenciaDaPesquisa(
      conferenciaComAchadosApi(
        NOMES.slice(0, 4).map((nome, i) =>
          achadoApi({
            itemId: `id-${nome}`,
            item: nome,
            message: `Falta preço de ${nome}.`,
            ...(i === 0 ? { open: false, justification: { text: "Só dois atendem.", at: "2026-12-30T12:00:00Z" } } : {}),
          }),
        ),
      ),
    );
    renderizarPainel(PainelDaAnaliseCritica, "Análise Crítica dos Preços Obtidos");

    const lista = within(await screen.findByRole("list", { name: "Itens a conferir" }));
    expect(lista.getAllByRole("heading", { level: 4 }).map((t) => t.textContent)).toEqual(
      ["Caneta", "Lápis", "Borracha", "Papel A4"],
    );
    expect(lista.getAllByText("Pendente")).toHaveLength(3);
    expect(lista.getByText("Justificado")).toBeInTheDocument();
    expect(lista.queryByRole("textbox", { name: "Justificativa" })).not.toBeInTheDocument();
    await userEvent.click(lista.getByRole("button", { name: "Papel A4" }));
    expect(lista.getByRole("textbox", { name: "Justificativa" })).toHaveValue("Só dois atendem.");
  });

  it("a tabela longa mostra dez itens, com os pendentes primeiro, e Ver Todos traz o resto", async () => {
    const nomes = Array.from({ length: 12 }, (_, i) => `Item ${i + 1}`);
    comColetas(nomes.flatMap(tresPrecos));
    comPrecoDeReferencia(
      referenciaApi({
        items: nomes.map((nome, i) =>
          pronto(nome, i === 11 ? { unitPrice: null, subtotal: null, pending: "UNIT_MISMATCH" } : {}),
        ),
      }),
    );
    renderizarPainel(PainelDoPrecoDeReferencia, PRECO_DE_REFERENCIA);

    const linhas = () => screen.getAllByRole("row").slice(1).map((linha) => linha.firstElementChild?.textContent);
    await screen.findByText("Mostrando 10 de 12.");
    expect(linhas()).toHaveLength(10);
    expect(linhas()[0]).toContain("Item 12");
    await userEvent.click(screen.getByRole("button", { name: "Ver Todos" }));
    expect(linhas()).toHaveLength(12);
  });
});
