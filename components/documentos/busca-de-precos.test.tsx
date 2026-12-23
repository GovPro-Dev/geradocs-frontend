import { HttpResponse, http } from "msw";
import { StrictMode } from "react";
import { describe, expect, it } from "vitest";

import { BuscaDePrecos } from "@/components/documentos/busca-de-precos";
import { Providers } from "@/components/shared/providers";
import { problema } from "@/lib/teste/fixtures-api";
import { urlDaApi } from "@/lib/teste/handlers";
import { render, screen, userEvent, waitFor, within } from "@/lib/teste/renderizar";
import { servidor } from "@/lib/teste/servidor-msw";

/**
 * A busca de preços em base pública, dentro de Preços Coletados (§170).
 *
 * <p>O que se cobra: o servidor monta a cesta sem digitar preço; o código que tem preço vem primeiro; a
 * unidade diferente só entra com a declaração; a importação vai de 10 em 10; e a IA é ajuda que nunca
 * trava, nem quando o limite da entidade acaba.
 */
const PROCESSO = "3f2b1a00-1111-4222-8333-444455556666";
const CONSULTA = "c0c0c0c0-0000-4111-8222-333344445555";
const DO_ITEM = `${urlDaApi}/procurement-processes/:id/items/:item`;

const TONER = {
  id: "item-toner",
  description: "Toner para impressora",
  unit: "UNIDADE",
  total: 40,
  summable: true,
  byDepartment: [],
};
const PAPEL = { ...TONER, id: "item-papel", description: "Papel A4", unit: "RESMA", catalogCode: "461819" };

function comItens(...itens: object[]) {
  servidor.use(
    http.get(`${urlDaApi}/procurement-processes/:id/demand-consolidation`, () =>
      HttpResponse.json({ items: itens, incongruences: [] }),
    ),
    http.get(`${urlDaApi}/procurement-processes/:id/price-quotes`, () => HttpResponse.json([])),
  );
}

const SUGESTOES = [
  { kind: "MATERIAL", code: "484848", name: "TONER IMPRESSORA", description: "TONER", active: true, matched: 2, priceRecords: 130 },
  { kind: "MATERIAL", code: "111111", name: "CARTUCHO TONER", description: "CARTUCHO", active: true, matched: 2 },
  { kind: "MATERIAL", code: "222222", name: "TONER COPIADORA", description: "TONER", active: false, matched: 2, priceRecords: 0 },
];

/** As sugestões de código, guardando o texto de cada pedido. */
function comSugestoes(itens: object[] = SUGESTOES, catalogo = 347425) {
  const pedidos: string[] = [];
  servidor.use(
    http.get(`${DO_ITEM}/catalog-suggestions`, ({ request }) => {
      pedidos.push(new URL(request.url).searchParams.get("query") ?? "");
      return HttpResponse.json({ query: "x", items: itens, mirror: [{ kind: "MATERIAL", items: catalogo }] });
    }),
  );
  return pedidos;
}

const candidato = (registro: string, extras: Record<string, unknown> = {}) => ({
  base: "COMPRAS_GOV_PRICE_SEARCH",
  recordId: registro,
  purchaseId: `compra-${registro}`,
  itemNumber: 1,
  description: "TONER IMPRESSORA",
  detailedDescription: "TONER IMPRESSORA, COR: PRETO, REFERÊNCIA: CF258A",
  sourceUnit: "UNIDADE",
  sourcePrice: 300 + Number(registro),
  unitPrice: 300 + Number(registro),
  resultDate: "2026-11-10",
  buyerName: `PREFEITURA ${registro}`,
  buyerUf: "ES",
  marks: [],
  blockers: [],
  importable: true,
  alreadyImported: false,
  ...extras,
});

const busca = (candidatos: object[], extras: Record<string, unknown> = {}) => ({
  queryId: CONSULTA,
  item: { id: TONER.id, description: TONER.description, unit: TONER.unit },
  catalog: { kind: "MATERIAL", code: "484848", name: "TONER IMPRESSORA", fromItem: false, known: true },
  from: "2025-12-22",
  to: "2026-12-22",
  triageAvailable: false,
  sources: [
    { base: "COMPRAS_GOV_PRICE_SEARCH", state: "ANSWERED", fromCopy: false, totalAtSource: candidatos.length, read: candidatos.length, duplicates: 0, discarded: [], candidates: candidatos.length },
  ],
  page: 0,
  size: 500,
  totalCandidates: candidatos.length,
  candidates: candidatos,
  ...extras,
});

/** A rota da busca: responde o que o teste diz e guarda os filtros de cada pedido. */
function comBusca(resposta: () => object) {
  const pedidos: Record<string, string>[] = [];
  servidor.use(
    http.get(`${DO_ITEM}/public-prices`, ({ request }) => {
      pedidos.push(Object.fromEntries(new URL(request.url).searchParams));
      return HttpResponse.json(resposta());
    }),
  );
  return pedidos;
}

function renderizarBusca() {
  render(
    <Providers>
      <BuscaDePrecos processoId={PROCESSO} onFechar={() => {}} />
    </Providers>,
  );
}

async function escolherNo(campo: string, opcao: string) {
  await userEvent.click(await screen.findByRole("button", { name: campo }));
  await userEvent.click(await screen.findByRole("option", { name: opcao }));
}

/** Abre a busca do toner já com o código da sugestão e clica em Buscar. */
async function buscarOToner() {
  renderizarBusca();
  await userEvent.click(await screen.findByRole("button", { name: "Usar o Código 484848" }));
  await userEvent.click(screen.getByRole("button", { name: "Buscar" }));
}

const linhaDoPreco = async (preco: string) => {
  const linha = (await screen.findByText(preco)).closest("li");
  if (!linha) throw new Error(`"${preco}" não está em nenhuma linha`);
  return within(linha);
};

describe("escolha do código", () => {
  it("sem código no item, sugere os códigos com o uso de cada um, e o escolhido preenche código e tipo", async () => {
    comItens(TONER);
    const pedidos = comSugestoes();
    renderizarBusca();

    const sugestoes = within(await screen.findByRole("list", { name: "Sugestões de Código" }));
    const linhas = sugestoes.getAllByRole("listitem").map((linha) => linha.textContent);
    expect(linhas[0]).toContain("484848 · TONER IMPRESSORA");
    expect(linhas[0]).toContain("Material · 130 preços em 12 meses");
    expect(linhas[1]).toContain("Preços ainda não contados");
    expect(linhas[2]).toContain("222222 · TONER COPIADORA (inativo)");
    expect(linhas[2]).toContain("Nenhum preço em 12 meses");
    // Um item só: já vem escolhido, e a sugestão sai pela descrição dele.
    expect(pedidos).toEqual([""]);
    expect(screen.getByText("Informe o código do catálogo, ou escolha uma das sugestões.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Buscar" })).toBeDisabled();

    await userEvent.click(sugestoes.getByRole("button", { name: "Usar o Código 484848" }));

    expect(screen.getByRole("textbox", { name: "Código do Catálogo" })).toHaveValue("484848");
    expect(screen.getByRole("button", { name: "Tipo do Código" })).toHaveTextContent("Material");
    expect(screen.queryByRole("list", { name: "Sugestões de Código" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Buscar" })).toBeEnabled();
  });

  it("procura no catálogo pelo texto digitado, com o botão ou com Enter", async () => {
    comItens(TONER);
    const pedidos = comSugestoes();
    renderizarBusca();
    const campo = await screen.findByRole("textbox", { name: "Procurar no Catálogo" });

    await userEvent.type(campo, "toner cf258a");
    await userEvent.click(screen.getByRole("button", { name: "Procurar" }));
    await waitFor(() => expect(pedidos).toEqual(["", "toner cf258a"]));

    await userEvent.type(campo, " preto{Enter}");
    await waitFor(() => expect(pedidos).toEqual(["", "toner cf258a", "toner cf258a preto"]));
  });

  it("com código na demanda, a busca começa por ele e as sugestões só vêm a pedido", async () => {
    comItens(PAPEL);
    const pedidos = comSugestoes();
    renderizarBusca();

    await waitFor(() => expect(screen.getByRole("textbox", { name: "Código do Catálogo" })).toHaveValue("461819"));
    expect(screen.getByRole("button", { name: "Buscar" })).toBeEnabled();
    expect(pedidos).toEqual([]);

    await userEvent.click(screen.getByRole("button", { name: "Ver Sugestões de Código" }));

    expect(await screen.findByRole("list", { name: "Sugestões de Código" })).toBeInTheDocument();
    expect(pedidos).toEqual([""]);
  });

  it("com mais de um item, pede a escolha; trocar de item troca o código proposto", async () => {
    comItens(TONER, PAPEL);
    comSugestoes();
    renderizarBusca();

    expect(await screen.findByText("Escolha o item a pesquisar.")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Código do Catálogo" })).toBeDisabled();

    await escolherNo("Item Pesquisado", "Papel A4 · RESMA");
    expect(screen.getByRole("textbox", { name: "Código do Catálogo" })).toHaveValue("461819");

    await escolherNo("Item Pesquisado", "Toner para impressora · UNIDADE");
    expect(screen.getByRole("textbox", { name: "Código do Catálogo" })).toHaveValue("");
    expect(await screen.findByRole("list", { name: "Sugestões de Código" })).toBeInTheDocument();
  });

  it("o código digitado só aceita dígitos, até nove", async () => {
    comItens(PAPEL);
    renderizarBusca();
    const campo = await screen.findByRole("textbox", { name: "Código do Catálogo" });
    await waitFor(() => expect(campo).toHaveValue("461819"));

    await userEvent.clear(campo);
    await userEvent.type(campo, "27a71-0001234");

    expect(campo).toHaveValue("277100012");
  });

  it("diz quando o catálogo não foi carregado, quando nada casa e quando a sugestão falha", async () => {
    comItens(TONER);
    comSugestoes([], 0);
    renderizarBusca();
    expect(await screen.findByText(/O catálogo ainda não foi carregado nesta instalação/)).toBeInTheDocument();

    comSugestoes([]);
    await userEvent.type(screen.getByRole("textbox", { name: "Procurar no Catálogo" }), "xyz{Enter}");
    expect(await screen.findByText(/Nenhum código casa com este texto/)).toBeInTheDocument();

    servidor.use(
      http.get(`${DO_ITEM}/catalog-suggestions`, () => HttpResponse.json(problema(500, "Erro interno."), { status: 500 })),
    );
    await userEvent.type(screen.getByRole("textbox", { name: "Procurar no Catálogo" }), "w{Enter}");
    expect(await screen.findByText(/Não foi possível sugerir os códigos. Informe o código no campo acima./)).toBeInTheDocument();
  });

  it("avisa quando a base pública ainda está respondendo, sem esconder as sugestões", async () => {
    comItens(TONER);
    servidor.use(
      http.get(`${DO_ITEM}/catalog-suggestions`, () =>
        HttpResponse.json({
          query: "x",
          items: SUGESTOES,
          usagePending: true,
          mirror: [{ kind: "MATERIAL", items: 347425 }],
        }),
      ),
    );
    renderizarBusca();

    expect(await screen.findByText(/A base pública ainda está respondendo/)).toBeInTheDocument();
    expect(within(screen.getByRole("list", { name: "Sugestões de Código" })).getAllByRole("listitem").length).toBeGreaterThan(0);
  });

  it("mostra cinco sugestões e as demais a pedido", async () => {
    comItens(TONER);
    comSugestoes(
      Array.from({ length: 8 }, (_, indice) => ({
        kind: "MATERIAL",
        code: String(100 + indice),
        name: `TONER ${indice}`,
        description: "TONER",
        active: true,
        matched: 1,
      })),
    );
    renderizarBusca();

    const lista = await screen.findByRole("list", { name: "Sugestões de Código" });
    expect(within(lista).getAllByRole("listitem")).toHaveLength(5);

    await userEvent.click(screen.getByRole("button", { name: "Mostrar Todas (8)" }));

    expect(within(lista).getAllByRole("listitem")).toHaveLength(8);
    expect(screen.queryByRole("button", { name: /Mostrar Todas/ })).not.toBeInTheDocument();
  });

  it("sem itens na demanda, o botão diz por que não busca", async () => {
    comItens();
    renderizarBusca();

    expect(await screen.findByText("O processo ainda não tem itens na Demanda Consolidada.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Buscar" })).toBeDisabled();
  });
});

describe("busca", () => {
  it("manda o código, o tipo e os filtros escolhidos; doze meses vai sem datas", async () => {
    comItens(TONER);
    comSugestoes();
    const pedidos = comBusca(() => busca([candidato("1")]));
    renderizarBusca();
    await userEvent.click(await screen.findByRole("button", { name: "Usar o Código 484848" }));

    await userEvent.click(screen.getByRole("button", { name: "Buscar" }));
    await screen.findByRole("list", { name: "Preços Encontrados" });
    expect(pedidos[0]).toEqual({ catalogCode: "484848", catalogKind: "MATERIAL", size: "500" });

    await escolherNo("UF do Órgão Comprador", "ES");
    await escolherNo("Período", "Últimos 6 meses");
    await escolherNo("Esfera", "Municipal");
    await userEvent.click(screen.getByRole("button", { name: "Buscar" }));

    await waitFor(() => expect(pedidos).toHaveLength(2));
    expect(pedidos[1]).toMatchObject({ catalogCode: "484848", uf: "ES", sphere: "MUNICIPAL" });
    expect(pedidos[1]?.from).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(pedidos[1]?.to).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("mostra o preço, a unidade, o órgão, a data, a descrição e as marcas do servidor", async () => {
    comItens(TONER);
    comSugestoes();
    comBusca(() =>
      busca([
        candidato("1", { marks: ["QUANTITY_ONE", "HIGHEST_DISCOUNT"], supplierName: "FORNECEDOR DE TESTE", brand: "HP" }),
        candidato("2", { importable: false, blockers: ["PRICE_ABOVE_LIMIT"] }),
        candidato("3", { alreadyImported: true }),
      ]),
    );
    await buscarOToner();

    expect(await screen.findByText(/preços encontrados/)).toHaveTextContent(
      "Código 484848 · TONER IMPRESSORA · 3 preços encontrados.",
    );
    const primeira = await linhaDoPreco("R$ 301,00");
    expect(primeira.getByText("por UNIDADE")).toBeInTheDocument();
    expect(primeira.getByText("PREFEITURA 1 (ES) · resultado em 10/11/2026 · FORNECEDOR DE TESTE · marca HP")).toBeInTheDocument();
    expect(primeira.getByText("TONER IMPRESSORA, COR: PRETO, REFERÊNCIA: CF258A")).toBeInTheDocument();
    expect(primeira.getByText("Quantidade 1")).toBeInTheDocument();
    expect(primeira.getByText("Maior desconto")).toBeInTheDocument();
    expect(primeira.getByRole("checkbox")).toBeEnabled();

    const barrada = await linhaDoPreco("R$ 302,00");
    expect(barrada.getByText("Preço acima do que a pesquisa aceita")).toBeInTheDocument();
    expect(barrada.getByRole("checkbox")).toBeDisabled();
    const jaNaPesquisa = await linhaDoPreco("R$ 303,00");
    expect(jaNaPesquisa.getByText("Já está na pesquisa")).toBeInTheDocument();
    expect(jaNaPesquisa.getByRole("checkbox")).toBeDisabled();
  });

  it("a fonte fora do ar mostra a frase do servidor, e não a lista nem o vazio", async () => {
    comItens(TONER);
    comSugestoes();
    comBusca(() =>
      busca([], {
        queryId: undefined,
        sources: [
          { base: "COMPRAS_GOV_PRICE_SEARCH", state: "UNAVAILABLE", reason: "TIMEOUT", message: "A base não respondeu a tempo. Registre o preço à mão ou tente mais tarde.", fromCopy: false, totalAtSource: 0, read: 0, duplicates: 0, discarded: [], candidates: 0 },
        ],
      }),
    );
    await buscarOToner();

    expect(await screen.findByText("A base não respondeu a tempo. Registre o preço à mão ou tente mais tarde.")).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Preços Encontrados" })).not.toBeInTheDocument();
    expect(screen.queryByText(/Nenhum preço para este código/)).not.toBeInTheDocument();
    // A tela não afirma zero sobre o que a base não respondeu.
    expect(screen.queryByText(/0 preços encontrados/)).not.toBeInTheDocument();
  });

  it("a leitura pela metade avisa e ainda mostra o que veio; sem frase do servidor, a tela tem a dela", async () => {
    comItens(TONER);
    comSugestoes();
    comBusca(() =>
      busca([candidato("1")], {
        sources: [
          { base: "COMPRAS_GOV_PRICE_SEARCH", state: "PARTIAL", fromCopy: false, totalAtSource: 9000, read: 6000, duplicates: 0, discarded: [], candidates: 1 },
          { base: "COMPRAS_GOV_PRICE_SEARCH", state: "UNAVAILABLE", fromCopy: false, totalAtSource: 0, read: 0, duplicates: 0, discarded: [], candidates: 0 },
        ],
      }),
    );
    await buscarOToner();

    expect(await screen.findByText("A base respondeu só uma parte da consulta.")).toBeInTheDocument();
    expect(screen.getByText("A base pública não respondeu. O preço digitado segue funcionando.")).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Preços Encontrados" })).toBeInTheDocument();
  });

  it("sem preço para o código, diz o que trocar", async () => {
    comItens(TONER);
    comSugestoes();
    comBusca(() => busca([]));
    await buscarOToner();

    expect(await screen.findByText("Nenhum preço para este código com estes filtros. Troque o código, o período ou a UF.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Importar/ })).not.toBeInTheDocument();
  });

  it("a recusa do servidor aparece com a frase dele", async () => {
    comItens(TONER);
    comSugestoes();
    servidor.use(
      http.get(`${DO_ITEM}/public-prices`, () =>
        HttpResponse.json(problema(400, "Informe se o código é de material ou de serviço."), { status: 400 }),
      ),
    );
    await buscarOToner();

    expect(
      await screen.findByText("Não foi possível buscar os preços. Informe se o código é de material ou de serviço."),
    ).toBeInTheDocument();
  });

  it("com mais candidatos do que a tela traz, diz quantos há e como restringir; mostra 50 por vez", async () => {
    comItens(TONER);
    comSugestoes();
    comBusca(() =>
      busca(
        Array.from({ length: 120 }, (_, indice) => candidato(String(indice + 1))),
        { totalCandidates: 1234 },
      ),
    );
    await buscarOToner();

    const lista = await screen.findByRole("list", { name: "Preços Encontrados" });
    expect(within(lista).getAllByRole("listitem")).toHaveLength(50);
    expect(screen.getByText(/1\.234 preços encontrados\. A tela traz os 120 mais recentes: restrinja por UF, esfera ou período\./)).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Mostrar Mais 50" }));
    expect(within(lista).getAllByRole("listitem")).toHaveLength(100);
    await userEvent.click(screen.getByRole("button", { name: "Mostrar Mais 20" }));
    expect(within(lista).getAllByRole("listitem")).toHaveLength(120);
    expect(screen.queryByRole("button", { name: /Mostrar Mais/ })).not.toBeInTheDocument();
  });
});

describe("importação", () => {
  /** A rota de importar: guarda os corpos e recusa os registros dados. */
  function comImportacao(recusados: Record<string, string> = {}) {
    const corpos: { queryId: string; candidates: { recordId: string; unitEquivalenceDeclared: boolean }[] }[] = [];
    servidor.use(
      http.post(`${DO_ITEM}/public-prices/import`, async ({ request }) => {
        const corpo = (await request.json()) as (typeof corpos)[number];
        corpos.push(corpo);
        return HttpResponse.json({
          imported: corpo.candidates.filter((c) => !(c.recordId in recusados)).map((c) => ({ id: c.recordId })),
          refused: corpo.candidates
            .filter((c) => c.recordId in recusados)
            .map((c) => ({ recordId: c.recordId, reason: "RESULT_CANCELLED", message: recusados[c.recordId] })),
        });
      }),
    );
    return corpos;
  }

  it("monta a cesta sem digitar preço: marca todos, importa de 10 em 10 e conta o resultado", async () => {
    comItens(TONER);
    comSugestoes();
    const doze = Array.from({ length: 12 }, (_, indice) => candidato(String(indice + 1)));
    const buscas = comBusca(() => busca(doze));
    const corpos = comImportacao({ "7": "O resultado foi cancelado em 01/12/2026: item deserto." });
    await buscarOToner();

    expect(await screen.findByText("Marque os preços que entram na pesquisa.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Importar 0 Preços" })).toBeDisabled();

    await userEvent.click(screen.getByRole("checkbox", { name: "Marcar todos os preços à vista" }));
    await userEvent.click(screen.getByRole("button", { name: "Importar 12 Preços" }));

    const resumo = await screen.findAllByText("11 preços importados. 1 recusado.");
    expect(resumo.length).toBeGreaterThan(0);
    expect(screen.getByText(/O resultado foi cancelado em 01\/12\/2026: item deserto\./)).toHaveTextContent("Registro 7:");
    expect(corpos.map((corpo) => corpo.candidates.length)).toEqual([10, 2]);
    expect(corpos.flatMap((corpo) => corpo.candidates).every((c) => !c.unitEquivalenceDeclared)).toBe(true);
    expect(corpos.every((corpo) => corpo.queryId === CONSULTA)).toBe(true);
    // A busca é relida para marcar o que já entrou, e a escolha é desfeita.
    await waitFor(() => expect(buscas).toHaveLength(2));
    expect(screen.getByRole("button", { name: "Importar 0 Preços" })).toBeDisabled();
  });

  it("marca e desmarca um a um; um preço só muda o texto do botão", async () => {
    comItens(TONER);
    comSugestoes();
    comBusca(() => busca([candidato("1"), candidato("2")]));
    await buscarOToner();

    const primeira = await linhaDoPreco("R$ 301,00");
    await userEvent.click(primeira.getByRole("checkbox"));
    expect(screen.getByRole("button", { name: "Importar 1 Preço" })).toBeEnabled();
    expect(screen.getByRole("checkbox", { name: "Marcar todos os preços à vista" })).not.toBeChecked();

    await userEvent.click((await linhaDoPreco("R$ 302,00")).getByRole("checkbox"));
    expect(screen.getByRole("checkbox", { name: "Marcar todos os preços à vista" })).toBeChecked();

    await userEvent.click(screen.getByRole("checkbox", { name: "Marcar todos os preços à vista" }));
    expect(screen.getByRole("button", { name: "Importar 0 Preços" })).toBeDisabled();
    await userEvent.click(primeira.getByRole("checkbox"));
    await userEvent.click(primeira.getByRole("checkbox"));
    expect(screen.getByRole("button", { name: "Importar 0 Preços" })).toBeDisabled();
  });

  it("a unidade diferente da do item só entra com a declaração, que vai só para quem precisa", async () => {
    comItens(TONER);
    comSugestoes();
    comBusca(() =>
      busca([
        candidato("1"),
        candidato("2", { sourceUnit: "CAIXA", marks: ["UNIT_DIFFERS_FROM_ITEM"] }),
      ]),
    );
    const corpos = comImportacao();
    await buscarOToner();

    await userEvent.click(await screen.findByRole("checkbox", { name: "Marcar todos os preços à vista" }));

    expect(screen.getByText("Declare a equivalência das unidades para importar.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Importar 2 Preços" })).toBeDisabled();
    expect(
      screen.getByText("Declaro que a unidade da fonte (CAIXA) equivale à unidade do item (UNIDADE). A plataforma não converte o preço."),
    ).toBeInTheDocument();

    await userEvent.click(screen.getByRole("checkbox", { name: "Declarar a equivalência das unidades" }));
    await userEvent.click(screen.getByRole("button", { name: "Importar 2 Preços" }));

    await waitFor(() => expect(corpos).toHaveLength(1));
    expect(corpos[0]?.candidates).toEqual([
      { recordId: "1", unitEquivalenceDeclared: false },
      { recordId: "2", unitEquivalenceDeclared: true },
    ]);
  });

  it("a importação que para no meio diz quantos entraram e por que parou", async () => {
    comItens(TONER);
    comSugestoes();
    comBusca(() => busca(Array.from({ length: 12 }, (_, indice) => candidato(String(indice + 1)))));
    let pedidos = 0;
    servidor.use(
      http.post(`${DO_ITEM}/public-prices/import`, async ({ request }) => {
        pedidos += 1;
        if (pedidos === 2) {
          return HttpResponse.json(problema(400, "A busca venceu. Busque de novo para importar."), { status: 400 });
        }
        const corpo = (await request.json()) as { candidates: { recordId: string }[] };
        return HttpResponse.json({ imported: corpo.candidates.map((c) => ({ id: c.recordId })), refused: [] });
      }),
    );
    await buscarOToner();

    await userEvent.click(await screen.findByRole("checkbox", { name: "Marcar todos os preços à vista" }));
    await userEvent.click(screen.getByRole("button", { name: "Importar 12 Preços" }));

    const resumo = await screen.findAllByText(
      "10 preços importados. A importação parou: A busca venceu. Busque de novo para importar.",
    );
    expect(resumo.length).toBeGreaterThan(0);
  });

  it("sem consulta guardada não há o que importar: o botão manda buscar de novo", async () => {
    comItens(TONER);
    comSugestoes();
    comBusca(() => busca([candidato("1")], { queryId: undefined }));
    await buscarOToner();

    expect(await screen.findByText("Busque de novo para importar.")).toBeInTheDocument();
    await userEvent.click((await linhaDoPreco("R$ 301,00")).getByRole("checkbox"));
    expect(screen.getByRole("button", { name: "Importar 1 Preço" })).toBeDisabled();
  });
});

describe("marcas da IA", () => {
  /** A rota da triagem: responde o que o teste diz a cada pedido e guarda os registros pedidos. */
  function comTriagem(resposta: (registros: string[]) => object) {
    const pedidos: string[][] = [];
    servidor.use(
      http.post(`${DO_ITEM}/public-prices/triage`, async ({ request }) => {
        const corpo = (await request.json()) as { queryId: string; recordIds: string[] };
        pedidos.push(corpo.recordIds);
        return HttpResponse.json(resposta(corpo.recordIds));
      }),
    );
    return pedidos;
  }

  it("pede as marcas do que está à vista e sem marca, e mostra o veredito, o motivo e a nota", async () => {
    comItens(TONER);
    comSugestoes();
    comBusca(() =>
      busca(
        [
          candidato("1", { triage: { verdict: "COMPATIBLE", reason: "SAME_OBJECT" } }),
          candidato("2"),
          candidato("3"),
          candidato("4"),
        ],
        { triageAvailable: true },
      ),
    );
    const pedidos = comTriagem(() => ({
      state: "DONE",
      verdicts: [
        { recordId: "2", verdict: "INCOMPATIBLE", reason: "KIT_OR_BUNDLE", note: "É um kit com cilindro." },
        { recordId: "3", verdict: "DOUBTFUL", reason: "COMPATIBLE_PRODUCT" },
      ],
    }));
    await buscarOToner();

    expect((await linhaDoPreco("R$ 301,00")).getByText("IA: compatível")).toBeInTheDocument();
    const kit = await linhaDoPreco("R$ 302,00");
    expect(await kit.findByText("IA: incompatível, kit ou conjunto")).toBeInTheDocument();
    expect(kit.getByText("IA: É um kit com cilindro.")).toBeInTheDocument();
    // A marca não impede: quem decide é o servidor.
    expect(kit.getByRole("checkbox")).toBeEnabled();
    expect((await linhaDoPreco("R$ 303,00")).getByText("IA: duvidoso, similar, e não o original")).toBeInTheDocument();
    // O que a IA não soube avaliar fica sem marca e não é pedido de novo.
    expect((await linhaDoPreco("R$ 304,00")).queryByText(/^IA:/)).not.toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText("A IA está marcando os candidatos...")).not.toBeInTheDocument());
    expect(pedidos).toEqual([["2", "3", "4"]]);
  });

  it("no modo estrito do React a triagem termina: a frase some e as marcas aparecem", async () => {
    // O modo estrito monta, desmonta e monta de novo: o pedido que saiu na primeira montagem tem de chegar.
    comItens(TONER);
    comSugestoes();
    comBusca(() => busca([candidato("1"), candidato("2")], { triageAvailable: true }));
    const pedidos = comTriagem(() => ({
      state: "DONE",
      verdicts: [{ recordId: "1", verdict: "COMPATIBLE", reason: "SAME_OBJECT" }],
    }));
    render(
      <StrictMode>
        <Providers>
          <BuscaDePrecos processoId={PROCESSO} onFechar={() => {}} />
        </Providers>
      </StrictMode>,
    );
    await userEvent.click(await screen.findByRole("button", { name: "Usar o Código 484848" }));
    await userEvent.click(screen.getByRole("button", { name: "Buscar" }));

    expect(await (await linhaDoPreco("R$ 301,00")).findByText("IA: compatível")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText("A IA está marcando os candidatos...")).not.toBeInTheDocument());
    expect(pedidos).toEqual([["1", "2"]]);
  });

  it("com o limite de IA esgotado, a busca segue sem as marcas: diz a frase, não pede de novo e importa", async () => {
    comItens(TONER);
    comSugestoes();
    comBusca(() => busca([candidato("1"), candidato("2")], { triageAvailable: true }));
    const pedidos = comTriagem(() => ({
      state: "BUDGET_EXHAUSTED",
      message: "O limite mensal de IA da entidade acabou. A busca segue sem as marcas.",
      verdicts: [],
    }));
    const corpos: unknown[] = [];
    servidor.use(
      http.post(`${DO_ITEM}/public-prices/import`, async ({ request }) => {
        corpos.push(await request.json());
        return HttpResponse.json({ imported: [{ id: "1" }, { id: "2" }], refused: [] });
      }),
    );
    await buscarOToner();

    expect(await screen.findByText("O limite mensal de IA da entidade acabou. A busca segue sem as marcas.")).toBeInTheDocument();
    expect(screen.queryByText(/^IA: (compatível|duvidoso|incompatível)/)).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("checkbox", { name: "Marcar todos os preços à vista" }));
    await userEvent.click(screen.getByRole("button", { name: "Importar 2 Preços" }));

    expect((await screen.findAllByText("2 preços importados.")).length).toBeGreaterThan(0);
    expect(corpos).toHaveLength(1);
    expect(pedidos).toHaveLength(1);
  });

  it("a IA que falha, com ou sem frase do servidor, não trava a busca", async () => {
    comItens(TONER);
    comSugestoes();
    comBusca(() => busca([candidato("1")], { triageAvailable: true }));
    comTriagem(() => ({ state: "FAILED", verdicts: [] }));
    await buscarOToner();

    expect(await screen.findByText("A IA não respondeu agora. A busca segue sem as marcas.")).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Preços Encontrados" })).toBeInTheDocument();

    servidor.use(
      http.post(`${DO_ITEM}/public-prices/triage`, () => HttpResponse.json(problema(500, "Erro interno."), { status: 500 })),
    );
    await userEvent.click(screen.getByRole("button", { name: "Buscar" }));

    expect(await screen.findByText("A IA não respondeu agora. A busca segue sem as marcas.")).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Preços Encontrados" })).toBeInTheDocument();
  });

  it("com a triagem indisponível, a tela não chama a IA", async () => {
    comItens(TONER);
    comSugestoes();
    comBusca(() => busca([candidato("1")]));
    const pedidos = comTriagem(() => ({ state: "DONE", verdicts: [] }));
    await buscarOToner();

    await screen.findByRole("list", { name: "Preços Encontrados" });
    expect(pedidos).toEqual([]);
    expect(screen.queryByText(/A IA/)).not.toBeInTheDocument();
  });

  it("os candidatos que entram com Mostrar Mais vão à IA no lote seguinte", async () => {
    comItens(TONER);
    comSugestoes();
    comBusca(() =>
      busca(
        Array.from({ length: 60 }, (_, indice) => candidato(String(indice + 1))),
        { triageAvailable: true },
      ),
    );
    const pedidos = comTriagem((registros) => ({
      state: "DONE",
      verdicts: registros.map((recordId) => ({ recordId, verdict: "COMPATIBLE", reason: "SAME_OBJECT" })),
    }));
    await buscarOToner();

    await waitFor(() => expect(pedidos).toHaveLength(1));
    expect(pedidos[0]).toHaveLength(50);
    await waitFor(() => expect(screen.getAllByText("IA: compatível")).toHaveLength(50));

    await userEvent.click(screen.getByRole("button", { name: "Mostrar Mais 10" }));

    await waitFor(() => expect(pedidos).toHaveLength(2));
    expect(pedidos[1]).toEqual(Array.from({ length: 10 }, (_, indice) => String(indice + 51)));
    await waitFor(() => expect(screen.getAllByText("IA: compatível")).toHaveLength(60));
  });
});
