import { HttpResponse, http } from "msw";
import { StrictMode } from "react";
import { describe, expect, it, vi } from "vitest";

import { NavegacaoDaPesquisa } from "@/components/documentos/atalhos-da-pesquisa";
import { BuscaDePrecos } from "@/components/documentos/busca-de-precos";
import { Providers } from "@/components/shared/providers";
import { problema, processoApi } from "@/lib/teste/fixtures-api";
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

/** Mais Opções guarda o caminho, o tipo, os filtros e o município (§218). */
async function abrirMaisOpcoes() {
  await userEvent.click(await screen.findByRole("button", { name: /^Mais Opções/ }));
}

/** Troca a busca que já está na tela para a do código, que fica em Mais Opções. */
async function trocarParaOCodigo() {
  await abrirMaisOpcoes();
  await userEvent.click(screen.getByRole("button", { name: "Pelo Código do Catálogo" }));
}

async function renderizarPeloCodigo() {
  renderizarBusca();
  await trocarParaOCodigo();
}

async function escolherNo(campo: string, opcao: string) {
  await userEvent.click(await screen.findByRole("button", { name: campo }));
  await userEvent.click(await screen.findByRole("option", { name: opcao }));
}

/** Abre a busca do toner já com o código da sugestão e clica em Buscar. */
async function buscarOToner() {
  await renderizarPeloCodigo();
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
    await renderizarPeloCodigo();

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
    await renderizarPeloCodigo();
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
    await renderizarPeloCodigo();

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
    await renderizarPeloCodigo();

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
    await renderizarPeloCodigo();
    const campo = await screen.findByRole("textbox", { name: "Código do Catálogo" });
    await waitFor(() => expect(campo).toHaveValue("461819"));

    await userEvent.clear(campo);
    await userEvent.type(campo, "27a71-0001234");

    expect(campo).toHaveValue("277100012");
  });

  it("diz quando o catálogo não foi carregado, quando nada casa e quando a sugestão falha", async () => {
    comItens(TONER);
    comSugestoes([], 0);
    await renderizarPeloCodigo();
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
    await renderizarPeloCodigo();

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
    await renderizarPeloCodigo();

    const lista = await screen.findByRole("list", { name: "Sugestões de Código" });
    expect(within(lista).getAllByRole("listitem")).toHaveLength(5);

    await userEvent.click(screen.getByRole("button", { name: "Mostrar Todas (8)" }));

    expect(within(lista).getAllByRole("listitem")).toHaveLength(8);
    expect(screen.queryByRole("button", { name: /Mostrar Todas/ })).not.toBeInTheDocument();
  });

  it("sem itens na demanda, o botão diz por que não busca", async () => {
    comItens();
    await renderizarPeloCodigo();

    expect(await screen.findByText("O processo ainda não tem itens na Demanda Consolidada.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Buscar" })).toBeDisabled();
  });
});

describe("busca", () => {
  it("manda o código, o tipo e os filtros escolhidos; doze meses vai sem datas", async () => {
    comItens(TONER);
    comSugestoes();
    const pedidos = comBusca(() => busca([candidato("1")]));
    await renderizarPeloCodigo();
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

  it("vazia com UF, Buscar em Todo o País refaz a mesma busca sem a UF, e o atalho sai", async () => {
    comItens(TONER);
    comSugestoes();
    const respostas = [busca([]), busca([])];
    const pedidos = comBusca(() => respostas.shift() ?? busca([candidato("1")]));
    await renderizarPeloCodigo();
    await userEvent.click(await screen.findByRole("button", { name: "Usar o Código 484848" }));
    await escolherNo("UF do Órgão Comprador", "ES");
    await escolherNo("Esfera", "Municipal");
    await userEvent.click(screen.getByRole("button", { name: "Buscar" }));

    await userEvent.click(await screen.findByRole("button", { name: "Buscar em Todo o País" }));

    await waitFor(() => expect(pedidos).toHaveLength(2));
    expect(pedidos[0]).toMatchObject({ uf: "ES", sphere: "MUNICIPAL" });
    expect(pedidos[1]).toEqual({ catalogCode: "484848", catalogKind: "MATERIAL", sphere: "MUNICIPAL", size: "500" });
    expect(screen.getByRole("button", { name: "UF do Órgão Comprador" })).toHaveTextContent("Todo o país");
    expect(screen.getByRole("region", { name: "Buscar Preços em Base Pública" })).toHaveFocus();
    // Já no país todo e ainda vazia: o atalho não teria o que mudar.
    expect(await screen.findByText(/Nenhum preço para este código/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Buscar em Todo o País" })).not.toBeInTheDocument();
  });

  it("vazia na Cotação, Pedir a Fornecedores leva ao quadro do pedido; fora do editor o atalho não aparece", async () => {
    comItens(TONER);
    comSugestoes();
    comBusca(() => busca([]));
    const onIr = vi.fn();
    const { unmount } = render(
      <Providers>
        <NavegacaoDaPesquisa value={{ destino: null, onIr }}>
          <BuscaDePrecos processoId={PROCESSO} onFechar={() => {}} />
        </NavegacaoDaPesquisa>
      </Providers>,
    );
    await trocarParaOCodigo();
    await userEvent.click(await screen.findByRole("button", { name: "Usar o Código 484848" }));
    await userEvent.click(screen.getByRole("button", { name: "Buscar" }));
    await userEvent.click(await screen.findByRole("button", { name: "Pedir a Fornecedores" }));
    expect(onIr).toHaveBeenCalledWith({ para: "pedido" });
    unmount();

    await buscarOToner();
    expect(await screen.findByText(/Nenhum preço para este código/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Pedir a Fornecedores" })).not.toBeInTheDocument();
  });

  it("com a fonte fora do ar, ou com preço encontrado, não há atalho", async () => {
    comItens(TONER);
    comSugestoes();
    const fora = busca([], { sources: [{ base: "COMPRAS_GOV_PRICE_SEARCH", state: "UNAVAILABLE", message: "Sem resposta.", fromCopy: false, read: 0, duplicates: 0, discarded: [], candidates: 0 }] });
    const respostas = [fora];
    comBusca(() => respostas.shift() ?? busca([candidato("1")]));
    await renderizarPeloCodigo();
    await userEvent.click(await screen.findByRole("button", { name: "Usar o Código 484848" }));
    await escolherNo("UF do Órgão Comprador", "ES");
    await userEvent.click(screen.getByRole("button", { name: "Buscar" }));
    expect(await screen.findByText("Sem resposta.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Buscar em Todo o País" })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Buscar" }));
    await linhaDoPreco("R$ 301,00");
    expect(screen.queryByRole("button", { name: "Buscar em Todo o País" })).not.toBeInTheDocument();
  });

  it("aberta por um atalho, já vem com o item escolhido, no país todo e com o foco", async () => {
    comItens(TONER, PAPEL);
    render(
      <Providers>
        <BuscaDePrecos processoId={PROCESSO} itemInicial={PAPEL.id} onFechar={() => {}} />
      </Providers>,
    );
    const regiao = await screen.findByRole("region", { name: "Buscar Preços em Base Pública" });
    expect(regiao).toHaveFocus();
    await trocarParaOCodigo();
    await waitFor(() => expect(screen.getByRole("textbox", { name: "Código do Catálogo" })).toHaveValue("461819"));
    expect(screen.getByRole("button", { name: "Item Pesquisado" })).toHaveTextContent("Papel A4 · RESMA");
    expect(screen.getByRole("button", { name: "UF do Órgão Comprador" })).toHaveTextContent("Todo o país");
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
          candidato("5"),
        ],
        { triageAvailable: true },
      ),
    );
    const pedidos = comTriagem(() => ({
      state: "DONE",
      verdicts: [
        { recordId: "2", verdict: "INCOMPATIBLE", reason: "KIT_OR_BUNDLE", note: "É um kit com cilindro." },
        { recordId: "3", verdict: "DOUBTFUL", reason: "COMPATIBLE_PRODUCT" },
        {
          recordId: "4",
          verdict: "DOUBTFUL",
          reason: "INSUFFICIENT_DESCRIPTION",
          note: "A fonte não diz.",
          undetermined: true,
          missing: "rendimento em páginas",
          byRule: true,
        },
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
    const semDado = await linhaDoPreco("R$ 304,00");
    expect(semDado.getByText("Regra: falta dado para decidir")).toBeInTheDocument();
    expect(semDado.getByText("Regra: A fonte não diz.")).toBeInTheDocument();
    expect(semDado.getByText("Falta: rendimento em páginas")).toBeInTheDocument();
    // O que a IA não soube avaliar fica sem marca e não é pedido de novo.
    expect((await linhaDoPreco("R$ 305,00")).queryByText(/^(IA|Regra):/)).not.toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText("A IA está marcando os candidatos...")).not.toBeInTheDocument());
    expect(pedidos).toEqual([["2", "3", "4", "5"]]);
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
    await trocarParaOCodigo();
    await userEvent.click(await screen.findByRole("button", { name: "Usar o Código 484848" }));
    await userEvent.click(screen.getByRole("button", { name: "Buscar" }));

    expect(await (await linhaDoPreco("R$ 301,00")).findByText("IA: compatível")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText("A IA está marcando os candidatos...")).not.toBeInTheDocument());
    expect(pedidos).toEqual([["1", "2"]]);
  });

  it("com mais de um lote, um pedido só sai depois que o anterior responde, também no modo estrito", async () => {
    comItens(TONER);
    comSugestoes();
    comBusca(() => busca(Array.from({ length: 12 }, (_, i) => candidato(String(i + 1))), { triageAvailable: true }));
    let emCurso = 0;
    const pedidos: string[][] = [];
    servidor.use(
      http.post(`${DO_ITEM}/public-prices/triage`, async ({ request }) => {
        const { recordIds } = (await request.json()) as { recordIds: string[] };
        pedidos.push(recordIds);
        emCurso += 1;
        const ocupada = emCurso > 1;
        await new Promise((pronto) => setTimeout(pronto, ocupada ? 0 : 60));
        emCurso -= 1;
        return HttpResponse.json(
          ocupada
            ? { state: "BUSY", message: "A IA está ocupada. Peça a triagem de novo em instantes.", verdicts: [] }
            : { state: "DONE", verdicts: recordIds.map((recordId) => ({ recordId, verdict: "COMPATIBLE", reason: "SAME_OBJECT" })) },
        );
      }),
    );
    render(
      <StrictMode>
        <Providers>
          <BuscaDePrecos processoId={PROCESSO} onFechar={() => {}} />
        </Providers>
      </StrictMode>,
    );
    await trocarParaOCodigo();
    await userEvent.click(await screen.findByRole("button", { name: "Usar o Código 484848" }));
    await userEvent.click(screen.getByRole("button", { name: "Buscar" }));

    await waitFor(() => expect(screen.getAllByText("IA: compatível")).toHaveLength(12));
    expect(screen.queryByText(/A IA está ocupada/)).not.toBeInTheDocument();
    expect(pedidos.map((lote) => lote.length)).toEqual([10, 2]);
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

  it("os candidatos à vista vão à IA de 10 em 10, e os que entram com Mostrar Mais vão no lote seguinte", async () => {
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

    await waitFor(() => expect(screen.getAllByText("IA: compatível")).toHaveLength(50));
    expect(pedidos.map((lote) => lote.length)).toEqual([10, 10, 10, 10, 10]);
    expect(new Set(pedidos.flat()).size).toBe(50);

    await userEvent.click(screen.getByRole("button", { name: "Mostrar Mais 10" }));

    await waitFor(() => expect(pedidos).toHaveLength(6));
    expect(pedidos[5]).toEqual(Array.from({ length: 10 }, (_, indice) => String(indice + 51)));
    await waitFor(() => expect(screen.getAllByText("IA: compatível")).toHaveLength(60));
  });
});

/**
 * A busca por texto nas compras do PNCP (§171), na mesma tela.
 *
 * <p>O que se cobra: o texto começa pela descrição do item; vêm primeiro os que têm todas as palavras e os
 * mais próximos; a tela diz quando a busca afrouxou; a importação e a triagem recortam do índice, sem
 * consulta; e o município de referência é informado e trocado por quem está buscando, sem esperar ninguém.
 */
describe("busca por texto nas compras do PNCP", () => {
  const VITORIA = { code: 3205309, name: "Vitória", uf: "ES" };
  const VILA_VELHA = { code: 3205200, name: "Vila Velha", uf: "ES" };
  const REFERENCIA = `${urlDaApi}/price-search/reference-city`;

  const similar = (numero: number, extras: Record<string, unknown> = {}) => ({
    recordId: `27142058000126-1-000321/2026#${numero}#1`,
    controlNumber: "27142058000126-1-000321/2026",
    itemNumber: numero,
    publicLink: "https://pncp.gov.br/app/editais/27142058000126/2026/321",
    description: "TONER PARA IMPRESSORA LASER, PRETO",
    sourceUnit: "UNIDADE",
    quantity: 20,
    sourcePrice: 300 + numero,
    unitPrice: 300 + numero,
    purchaseDate: "2026-10-02",
    resultDate: "2026-11-10",
    supplierName: "FORNECEDOR DE TESTE",
    buyerName: `MUNICIPIO ${numero}`,
    buyerUf: "ES",
    buyerCity: "Vila Velha",
    catalogKind: "MATERIAL",
    proximity: "STATE",
    matchedTerms: 2,
    marks: [],
    blockers: [],
    importable: true,
    alreadyImported: false,
    ...extras,
  });

  const similares = (candidatos: object[], extras: Record<string, unknown> = {}) => ({
    item: { id: TONER.id, description: TONER.description, unit: TONER.unit },
    query: "Toner para impressora",
    terms: ["toner", "impressor"],
    termsRequired: 2,
    from: "2025-12-23",
    to: "2026-12-23",
    near: VITORIA,
    triageAvailable: false,
    index: { state: "READY", loadedThrough: "2026-12-21", lastLoadAt: "2026-12-23T03:25:00Z" },
    totalCandidates: candidatos.length,
    candidates: candidatos,
    ...extras,
  });

  /** A rota da busca por texto: responde o que o teste diz e guarda os filtros de cada pedido. */
  function comBuscaPorTexto(resposta: () => object) {
    const pedidos: Record<string, string>[] = [];
    servidor.use(
      http.get(`${DO_ITEM}/similar-purchases`, ({ request }) => {
        pedidos.push(Object.fromEntries(new URL(request.url).searchParams));
        return HttpResponse.json(resposta());
      }),
    );
    return pedidos;
  }

  /** O município de referência da entidade: o que está gravado e as trocas pedidas. */
  function comReferencia(inicial: object | null = VITORIA) {
    const estado = { atual: inicial, trocas: [] as number[] };
    servidor.use(
      http.get(REFERENCIA, () => HttpResponse.json(estado.atual ? { city: estado.atual } : {})),
      http.put(REFERENCIA, async ({ request }) => {
        const { cityCode } = (await request.json()) as { cityCode: number };
        estado.trocas.push(cityCode);
        estado.atual = cityCode === VILA_VELHA.code ? VILA_VELHA : VITORIA;
        return HttpResponse.json({ city: estado.atual });
      }),
    );
    return estado;
  }

  /** Abre a busca do toner no caminho do texto. */
  async function abrirPorTexto() {
    renderizarBusca();
    await abrirMaisOpcoes();
    return screen.findByRole("textbox", { name: "Texto da Busca" });
  }

  async function buscarPorTexto() {
    // Com um item só, a pesquisa começa sozinha.
    await abrirPorTexto();
  }

  it("o texto começa pela descrição do item, e o pedido leva o texto, o tipo e os filtros", async () => {
    comItens(TONER);
    comSugestoes();
    comReferencia();
    const pedidos = comBuscaPorTexto(() => similares([similar(1)]));
    const campo = await abrirPorTexto();

    expect(campo).toHaveValue("Toner para impressora");
    expect(screen.queryByRole("textbox", { name: "Código do Catálogo" })).not.toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Sugestões de Código" })).not.toBeInTheDocument();
    expect(screen.getByText(/Compras publicadas no PNCP, pelo texto/)).toBeInTheDocument();

    // Com um item só, a pesquisa sai sozinha, sem clicar em Buscar (§218).
    await waitFor(() => expect(pedidos).toHaveLength(1));
    expect(pedidos[0]).toEqual({ query: "Toner para impressora", size: "500" });

    await userEvent.clear(campo);
    await userEvent.type(campo, "  toner laser preto ");
    await escolherNo("Tipo do Item", "Material");
    await escolherNo("UF do Órgão Comprador", "ES");
    await escolherNo("Período", "Últimos 6 meses");
    await escolherNo("Esfera", "Municipal");
    await userEvent.click(screen.getByRole("button", { name: "Buscar" }));

    await waitFor(() => expect(pedidos).toHaveLength(2));
    expect(pedidos[1]).toMatchObject({ query: "toner laser preto", kind: "MATERIAL", uf: "ES", sphere: "MUNICIPAL" });
    expect(pedidos[1]?.from).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("o preço distante do estimado mostra o estimado; sem a marca, o número não aparece (decisão 183)", async () => {
    comItens(TONER);
    comSugestoes();
    comReferencia();
    comBuscaPorTexto(() =>
      similares([
        similar(1, { estimatedUnitPrice: 250, marks: ["PRICE_FAR_FROM_ESTIMATE"] }),
        similar(2, { estimatedUnitPrice: 90 }),
      ]),
    );
    await buscarPorTexto();

    expect(await screen.findByText("Preço distante do estimado na compra")).toBeInTheDocument();
    expect(screen.getAllByText(/estimado na compra: R\$/)).toHaveLength(1);
    expect(screen.getByText(/estimado na compra: R\$\s250,00/)).toBeInTheDocument();
  });

  it("sem texto vale a descrição do item no servidor; Enter no campo também busca", async () => {
    comItens(TONER);
    comSugestoes();
    comReferencia();
    const pedidos = comBuscaPorTexto(() => similares([]));
    const campo = await abrirPorTexto();

    await waitFor(() => expect(pedidos).toHaveLength(1));

    await userEvent.clear(campo);
    await userEvent.type(campo, "{Enter}");
    await waitFor(() => expect(pedidos).toHaveLength(2));
    expect(pedidos[1]).toEqual({ size: "500" });

    await userEvent.type(campo, "cartucho{Enter}");
    await waitFor(() => expect(pedidos).toHaveLength(3));
    expect(pedidos[2]?.query).toBe("cartucho");
  });

  it("mostra o que foi procurado, até onde o PNCP foi lido, a proximidade, o órgão com o município e o link da compra", async () => {
    comItens(TONER);
    comSugestoes();
    comReferencia();
    comBuscaPorTexto(() =>
      similares([
        similar(1, { proximity: "CITY", buyerCity: "Vitória" }),
        similar(2),
        similar(3, { proximity: "REGION", buyerUf: "MG", buyerCity: "Belo Horizonte" }),
        similar(4, { proximity: "COUNTRY", buyerUf: "RS", buyerCity: "Porto Alegre", publicLink: "http://sem-https" }),
      ]),
    );
    await buscarPorTexto();

    expect(await screen.findByText(/preços encontrados/)).toHaveTextContent(
      "Texto Toner para impressora · 4 preços encontrados. Compras lidas do PNCP até 21/12/2026.",
    );
    const daCidade = await linhaDoPreco("R$ 301,00");
    expect(daCidade.getByText("Mesmo município")).toBeInTheDocument();
    expect(daCidade.getByText(/MUNICIPIO 1 \(Vitória\/ES\) · resultado em 10\/11\/2026 · FORNECEDOR DE TESTE/)).toBeInTheDocument();
    expect(daCidade.getByText("TONER PARA IMPRESSORA LASER, PRETO")).toBeInTheDocument();
    const link = daCidade.getByRole("link", { name: "Ver a compra de MUNICIPIO 1 (Vitória/ES) (abre em outra aba)" });
    expect(link).toHaveAttribute("href", "https://pncp.gov.br/app/editais/27142058000126/2026/321");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");

    expect((await linhaDoPreco("R$ 302,00")).getByText("Mesma UF")).toBeInTheDocument();
    expect((await linhaDoPreco("R$ 303,00")).getByText("Mesma região")).toBeInTheDocument();
    const doPais = await linhaDoPreco("R$ 304,00");
    expect(doPais.queryByText(/^Mesm/)).not.toBeInTheDocument();
    expect(doPais.queryByRole("link")).not.toBeInTheDocument();
    // Com todas as palavras, a tela não fala em palavras.
    expect(screen.queryByText(/palavras da busca/)).not.toBeInTheDocument();
    expect(screen.queryByText(/de 2 palavras/)).not.toBeInTheDocument();
  });

  it("diz quando a busca aceitou parte das palavras, e marca quem tem menos", async () => {
    comItens(TONER);
    comSugestoes();
    comReferencia();
    comBuscaPorTexto(() =>
      similares([similar(1, { matchedTerms: 3 }), similar(2, { matchedTerms: 2 })], {
        terms: ["toner", "impressor", "laser"],
        termsRequired: 2,
      }),
    );
    await buscarPorTexto();

    expect(
      await screen.findByText(
        "Poucos preços têm as 3 palavras da busca. Vieram também os que têm 2 delas: confira a descrição de cada um.",
      ),
    ).toBeInTheDocument();
    expect((await linhaDoPreco("R$ 301,00")).queryByText(/de 3 palavras/)).not.toBeInTheDocument();
    expect((await linhaDoPreco("R$ 302,00")).getByText("2 de 3 palavras")).toBeInTheDocument();
  });

  it("com mais candidatos do que a tela traz, diz quantos há e como restringir", async () => {
    comItens(TONER);
    comSugestoes();
    comReferencia();
    comBuscaPorTexto(() => similares([similar(1), similar(2)], { totalCandidates: 1389, index: { state: "READY" } }));
    await buscarPorTexto();

    expect(await screen.findByText(/preços encontrados/)).toHaveTextContent(
      "Texto Toner para impressora · 1.389 preços encontrados. A tela traz os 2 primeiros: restrinja por UF, esfera ou período.",
    );
    expect(screen.queryByText(/Compras lidas do PNCP/)).not.toBeInTheDocument();
  });

  it("o índice sem carga mostra a frase do servidor, ou a da tela, e não a lista nem o vazio", async () => {
    comItens(TONER);
    comSugestoes();
    comReferencia();
    let mensagem: string | undefined = "As compras do PNCP ainda não foram carregadas.";
    comBuscaPorTexto(() =>
      similares([], { terms: [], termsRequired: 0, index: { state: "EMPTY", ...(mensagem ? { message: mensagem } : {}) } }),
    );
    await buscarPorTexto();

    expect(await screen.findByText("As compras do PNCP ainda não foram carregadas.")).toBeInTheDocument();
    expect(screen.queryByText(/preços encontrados/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Nenhum preço/)).not.toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Preços Encontrados" })).not.toBeInTheDocument();

    mensagem = undefined;
    await userEvent.click(screen.getByRole("button", { name: "Buscar" }));
    expect(await screen.findByText(/As compras do PNCP ainda não foram carregadas nesta instalação/)).toBeInTheDocument();
  });

  /** A consulta direta ao PNCP, no estado que o índice não guarda (§210). */
  const aoVivo = (candidatos: object[], live: string, extras: Record<string, unknown> = {}) =>
    similares(candidatos, { live, otherStates: false, ...extras });

  it("enquanto o PNCP responde, espera sem afirmar nada; relê sozinha e guarda o que foi marcado", async () => {
    comItens(TONER);
    comSugestoes();
    comReferencia();
    const respostas = [
      aoVivo([], "PENDING"),
      aoVivo([similar(1)], "PENDING"),
      aoVivo([similar(1), similar(2)], "ANSWERED"),
    ];
    const pedidos = comBuscaPorTexto(() => respostas[Math.min(pedidos.length, 3) - 1]!);
    await buscarPorTexto();

    expect(await screen.findByText(/Consultando o PNCP/)).toBeInTheDocument();
    expect(screen.queryByText(/Nenhum preço|0 preços|Compras lidas/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Buscar" })).toBeEnabled();

    const primeira = await screen.findByText("R$ 301,00", {}, { timeout: 6000 });
    expect(primeira).toBeInTheDocument();
    await userEvent.click((await linhaDoPreco("R$ 301,00")).getByRole("checkbox"));

    await linhaDoPreco("R$ 301,00");
    expect(await screen.findByText("R$ 302,00", {}, { timeout: 6000 })).toBeInTheDocument();
    expect((await linhaDoPreco("R$ 301,00")).getByRole("checkbox")).toBeChecked();
    expect(screen.queryByText(/Consultando o PNCP/)).not.toBeInTheDocument();
    expect(pedidos).toHaveLength(3);
  }, 20_000);

  it("diz quando os preços são de outros estados, e não oferece o país que já foi consultado", async () => {
    comItens(TONER);
    comSugestoes();
    comReferencia();
    let resposta = aoVivo([similar(1, { buyerUf: "PR" })], "ANSWERED", { otherStates: true });
    comBuscaPorTexto(() => resposta);
    await abrirPorTexto();
    await escolherNo("UF do Órgão Comprador", "RS");
    await userEvent.click(screen.getByRole("button", { name: "Buscar" }));
    expect(await screen.findByText(/Não veio preço de RS com estas palavras. Estes são de outros estados/)).toBeInTheDocument();
    expect(screen.queryByText(/Compras lidas do PNCP/)).not.toBeInTheDocument();

    resposta = aoVivo([], "ANSWERED");
    await userEvent.click(screen.getByRole("button", { name: "Buscar" }));
    expect(await screen.findByText(/Nenhum preço com estas palavras/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Buscar em Todo o País" })).not.toBeInTheDocument();
  });

  it("o PNCP que não respondeu não vira erro nem falta de preço", async () => {
    comItens(TONER);
    comSugestoes();
    comReferencia();
    let resposta = aoVivo([], "UNAVAILABLE");
    comBuscaPorTexto(() => resposta);
    await buscarPorTexto();
    expect(await screen.findByText(/Os preços não vieram agora/)).toBeInTheDocument();
    expect(screen.queryByText(/Nenhum preço|0 preços/)).not.toBeInTheDocument();

    resposta = aoVivo([similar(1)], "UNAVAILABLE");
    await userEvent.click(screen.getByRole("button", { name: "Buscar" }));
    expect(await screen.findByText(/Pode haver mais preços no PNCP/)).toBeInTheDocument();
    expect(screen.getByText("R$ 301,00")).toBeInTheDocument();
  });

  it("sem preço com as palavras, diz o que trocar; a recusa do servidor aparece com a frase dele", async () => {
    comItens(TONER);
    comSugestoes();
    comReferencia();
    comBuscaPorTexto(() => similares([]));
    await buscarPorTexto();

    expect(
      await screen.findByText("Nenhum preço com estas palavras e estes filtros. Troque as palavras, o período ou a UF."),
    ).toBeInTheDocument();
    expect(screen.getByText(/preços encontrados/)).toHaveTextContent("0 preços encontrados.");

    servidor.use(
      http.get(`${DO_ITEM}/similar-purchases`, () =>
        HttpResponse.json(problema(400, "Escreva o que procurar com pelo menos uma palavra que descreva o item."), {
          status: 400,
        }),
      ),
    );
    await userEvent.click(screen.getByRole("button", { name: "Buscar" }));
    expect(
      await screen.findByText(
        "Não foi possível buscar os preços. Escreva o que procurar com pelo menos uma palavra que descreva o item.",
      ),
    ).toBeInTheDocument();
  });

  it("trocar de caminho tira o resultado da tela, e o caminho do código volta como era", async () => {
    comItens(PAPEL);
    comReferencia();
    comBuscaPorTexto(() => similares([similar(1)]));
    await buscarPorTexto();
    expect(await screen.findByText("R$ 301,00")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Pelo Código do Catálogo" }));

    expect(screen.queryByText("R$ 301,00")).not.toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Código do Catálogo" })).toHaveValue("461819");
    expect(screen.queryByRole("textbox", { name: "Texto da Busca" })).not.toBeInTheDocument();
    expect(screen.getByText(/Compras.gov.br, pelo código do catálogo/)).toBeInTheDocument();
  });

  describe("Atas vigentes e compras do órgão (§182)", () => {
    const CNPJS = `${urlDaApi}/price-search/own-buyers`;
    const FUNDO = { cnpj: "27142058000126", name: "FUNDO DE TESTE", sphere: "M", purchases: 40 };
    const ata = (numero: number) => ({
      ataControlNumber: `27142058000126-1-000321/2026-00000${numero}`,
      label: `${numero}/2026`,
      validFrom: "2026-01-11",
      validUntil: "2027-01-10",
      link: `https://pncp.gov.br/app/atas/27142058000126/2026/321/${numero}`,
    });
    const comAtas = (total: number, extras: Record<string, unknown> = {}) => ({
      registry: {
        total,
        firstEnd: "2027-01-10",
        lastEnd: "2027-06-30",
        adhesion: "NOT_INFORMED",
        registries: Array.from({ length: Math.min(total, 9) }, (_, i) => ata(i + 1)),
      },
      ...extras,
    });

    /** Os CNPJs do órgão: o que está gravado e as listas enviadas. */
    function comCnpjs(iniciais: object[] = [], maximo = 60) {
      const estado = { atuais: iniciais, listas: [] as string[][] };
      const resposta = () => HttpResponse.json({ buyers: estado.atuais, suggestions: [FUNDO], max: maximo });
      servidor.use(
        http.get(CNPJS, resposta),
        http.put(CNPJS, async ({ request }) => {
          const { cnpjs } = (await request.json()) as { cnpjs: string[] };
          estado.listas.push(cnpjs);
          estado.atuais = cnpjs.map((cnpj) => ({ cnpj, purchases: 1 }));
          return resposta();
        }),
      );
      return estado;
    }

    /** As alternativas que saíram de uma compra, e o que foi pedido para criar cada uma. */
    function comAlternativas(ataDepois: object | undefined = undefined) {
      const estado = { origens: [] as object[], pedidos: [] as object[] };
      servidor.use(
        http.get(`${urlDaApi}/procurement-processes/:id/alternative-sources`, () => HttpResponse.json(estado.origens)),
        http.post(`${DO_ITEM}/similar-purchases/alternative`, async ({ request }) => {
          const pedido = (await request.json()) as { recordId: string; ataControlNumber?: string };
          estado.pedidos.push(pedido);
          const origem = {
            alternativeId: "alt-1",
            kind: "ADHESION",
            purchaseControlNumber: "27142058000126-1-000321/2026",
            buyerName: "MUNICIPIO 1",
            purchaseLink: "https://pncp.gov.br/app/editais/27142058000126/2026/321",
            checkStatus: "CONFIRMED",
            checkedAt: "2026-12-23T12:00:00Z",
            items: [
              {
                itemId: TONER.id,
                recordId: pedido.recordId,
                description: "TONER",
                unitPrice: 301,
                ...(pedido.ataControlNumber || ataDepois ? { ata: { ...ata(1), status: "IN_FORCE", ...ataDepois } } : {}),
              },
            ],
            notices: [],
          };
          estado.origens = [origem];
          return HttpResponse.json(origem, { status: 201 });
        }),
      );
      return estado;
    }

    it("Com Ata Vigente esconde o período e não o envia; as etiquetas dizem o que o PNCP diz", async () => {
      comItens(TONER);
      comSugestoes();
      const pedidos = comBuscaPorTexto(() =>
        similares(
          [
            similar(1, comAtas(1)),
            similar(2, comAtas(3, { ownPurchase: true })),
          ],
          { scope: "REGISTRY", registriesSince: "2026-10-01", registriesThrough: "2026-12-22" },
        ),
      );
      await abrirPorTexto();
      await escolherNo("Período", "Últimos 3 meses");
      await escolherNo("UF do Órgão Comprador", "ES");
      await escolherNo("Compras Pesquisadas", "Com Ata Vigente");
      expect(screen.queryByRole("button", { name: "Período" })).not.toBeInTheDocument();
      await userEvent.click(screen.getByRole("button", { name: "Buscar" }));

      const primeira = await linhaDoPreco("R$ 301,00");
      expect(pedidos.slice(1)).toEqual([{ query: "Toner para impressora", scope: "REGISTRY", uf: "ES", size: "500" }]);
      expect(primeira.getByText("Ata vigente até 10/01/2027")).toBeInTheDocument();
      expect(primeira.getByText("Adesão não informada")).toBeInTheDocument();
      expect(primeira.getByRole("link", { name: "Ver a Ata 1/2026 (abre em outra aba)" })).toHaveAttribute(
        "href",
        "https://pncp.gov.br/app/atas/27142058000126/2026/321/1",
      );
      const propria = await linhaDoPreco("R$ 302,00");
      expect(propria.getByText("Do seu órgão")).toBeInTheDocument();
      expect(propria.getByText("3 Atas vigentes, até 10/01/2027")).toBeInTheDocument();
      expect(propria.queryByText("Adesão não informada")).not.toBeInTheDocument();
      expect(propria.queryByRole("link", { name: /Ver a Ata/ })).not.toBeInTheDocument();
      expect(screen.getByText(/Atas lidas do PNCP de 01\/10\/2026 a 22\/12\/2026\./)).toBeInTheDocument();
    });

    it("sem Ata com estas palavras, diz o que trocar e que a leitura ainda corre", async () => {
      comItens(TONER);
      comSugestoes();
      comBuscaPorTexto(() => similares([], { scope: "REGISTRY" }));
      await abrirPorTexto();
      await escolherNo("Compras Pesquisadas", "Com Ata Vigente");
      await userEvent.click(screen.getByRole("button", { name: "Buscar" }));

      expect(
        await screen.findByText("Nenhuma Ata vigente com estas palavras. Troque as palavras ou a UF."),
      ).toBeInTheDocument();
      expect(screen.getByText(/As Atas do PNCP ainda estão sendo lidas\. Pode faltar alguma\./)).toBeInTheDocument();
      // Trocar de recorte tira o resultado do anterior.
      await escolherNo("Compras Pesquisadas", "Todas");
      expect(screen.queryByText(/Nenhuma Ata vigente/)).not.toBeInTheDocument();
    });

    it("Do Meu Órgão pede os CNPJs, confere os números, aceita a sugestão e busca só neles", async () => {
      comItens(TONER);
      comSugestoes();
      const cnpjs = comCnpjs();
      const pedidos = comBuscaPorTexto(() => similares([], { scope: "OWN" }));
      await abrirPorTexto();
      await escolherNo("Esfera", "Federal");
      await escolherNo("Compras Pesquisadas", "Do Meu Órgão");

      for (const campo of ["UF do Órgão Comprador", "Esfera"]) {
        expect(screen.queryByRole("button", { name: campo })).not.toBeInTheDocument();
      }
      expect(screen.queryByText(/Vitória/)).not.toBeInTheDocument();
      await userEvent.click(await screen.findByRole("button", { name: "Informar CNPJs" }));
      expect(screen.getByRole("button", { name: "Buscar" })).toBeDisabled();
      expect(screen.getByRole("button", { name: "Buscar" })).toHaveAccessibleDescription(
        "Informe os CNPJs do órgão para ver as compras dele.",
      );
      expect(screen.getByRole("checkbox", { name: /27\.142\.058\/0001-26/ })).not.toBeChecked();

      const campo = screen.getByRole("textbox", { name: "CNPJ do Órgão" });
      await userEvent.type(campo, "11.320.964/0001-34{Enter}");
      expect(screen.getByRole("button", { name: "Adicionar" })).toHaveAccessibleDescription(
        "CNPJ inválido: confira os 14 números.",
      );
      await userEvent.clear(campo);
      await userEvent.type(campo, "11.320.964/0001-33{Enter}");
      expect(screen.getByRole("checkbox", { name: /11\.320\.964\/0001-33/ })).toBeChecked();
      expect(campo).toHaveValue("");
      await userEvent.type(campo, "27142058000126");
      await userEvent.click(screen.getByRole("button", { name: "Adicionar" }));
      expect(screen.queryByText(/Sugestões do município/)).not.toBeInTheDocument();
      expect(screen.getByRole("checkbox", { name: /FUNDO DE TESTE · 40 compras/ })).toBeChecked();
      await userEvent.click(screen.getByRole("button", { name: "Salvar CNPJs" }));

      expect(await screen.findByText("A busca é nas compras de 2 CNPJs do órgão.")).toBeInTheDocument();
      expect(cnpjs.listas).toEqual([["11320964000133", "27142058000126"]]);
      await userEvent.click(screen.getByRole("button", { name: "Buscar" }));
      expect(await screen.findByText(/^Nenhuma compra do órgão com estas palavras neste período/)).toBeInTheDocument();
      expect(pedidos.slice(1)).toEqual([{ query: "Toner para impressora", scope: "OWN", size: "500" }]);
    });

    it("Salvar CNPJs leva o que foi digitado sem Adicionar, e não grava com o campo incompleto", async () => {
      comItens(TONER);
      comSugestoes();
      const cnpjs = comCnpjs();
      await abrirPorTexto();
      await escolherNo("Compras Pesquisadas", "Do Meu Órgão");
      await userEvent.click(await screen.findByRole("button", { name: "Informar CNPJs" }));
      const campo = screen.getByRole("textbox", { name: "CNPJ do Órgão" });
      const salvar = screen.getByRole("button", { name: "Salvar CNPJs" });
      await userEvent.type(campo, "11.320.964/0001-3");
      expect(salvar).toBeDisabled();
      expect(salvar).toHaveAccessibleDescription("Complete ou apague o CNPJ digitado.");
      expect(screen.getByText("Informe os 14 números do CNPJ.")).toBeInTheDocument();
      await userEvent.type(campo, "3");
      await userEvent.click(salvar);

      expect(await screen.findByText("A busca é nas compras de 1 CNPJ do órgão.")).toBeInTheDocument();
      expect(cnpjs.listas).toEqual([["11320964000133"]]);

      // O que já está marcado na lista não impede de salvar, nem entra duas vezes.
      await userEvent.click(screen.getByRole("button", { name: "Alterar CNPJs" }));
      await userEvent.type(screen.getByRole("textbox", { name: "CNPJ do Órgão" }), "11.320.964/0001-33");
      await userEvent.click(screen.getByRole("button", { name: "Salvar CNPJs" }));
      await waitFor(() => expect(cnpjs.listas).toEqual([["11320964000133"], ["11320964000133"]]));
    });

    it("sem CNPJ, a busca vazia não afirma que o órgão não comprou", async () => {
      comItens(TONER);
      comSugestoes();
      comCnpjs([{ cnpj: "11320964000133", name: "MUNICIPIO DE TESTE", purchases: 1 }]);
      comBuscaPorTexto(() => similares([], { scope: "OWN" }));
      await abrirPorTexto();
      await escolherNo("Compras Pesquisadas", "Do Meu Órgão");
      await waitFor(() => expect(screen.getByRole("button", { name: "Buscar" })).toBeEnabled());
      await userEvent.click(screen.getByRole("button", { name: "Buscar" }));
      expect(await screen.findByText(/^Nenhuma compra do órgão/)).toBeInTheDocument();

      await userEvent.click(screen.getByRole("button", { name: "Alterar CNPJs" }));
      await userEvent.click(screen.getByRole("checkbox", { name: /MUNICIPIO DE TESTE/ }));
      await userEvent.click(screen.getByRole("button", { name: "Salvar CNPJs" }));
      await screen.findByRole("button", { name: "Informar CNPJs" });
      expect(screen.queryByText(/^Nenhuma compra do órgão/)).not.toBeInTheDocument();
    });

    it("os CNPJs podem ser retirados; acima do máximo o botão diz o limite, e a recusa do servidor aparece", async () => {
      comItens(TONER);
      comSugestoes();
      comCnpjs([{ cnpj: "11320964000133", name: "MUNICIPIO DE TESTE", purchases: 1 }], 1);
      await abrirPorTexto();
      await escolherNo("Compras Pesquisadas", "Do Meu Órgão");
      await userEvent.click(await screen.findByRole("button", { name: "Alterar CNPJs" }));
      await userEvent.click(screen.getByRole("checkbox", { name: /FUNDO DE TESTE/ }));
      const salvar = screen.getByRole("button", { name: "Salvar CNPJs" });
      expect(salvar).toBeDisabled();
      expect(salvar).toHaveAccessibleDescription("Informe até 1 CNPJs.");

      await userEvent.click(screen.getByRole("checkbox", { name: /MUNICIPIO DE TESTE/ }));
      servidor.use(
        http.put(CNPJS, () => HttpResponse.json(problema(400, "CNPJ inválido: confira os 14 números."), { status: 400 })),
      );
      await userEvent.click(salvar);
      expect(await screen.findByText("CNPJ inválido: confira os 14 números.")).toBeInTheDocument();
      await userEvent.click(screen.getByRole("button", { name: "Cancelar" }));
      expect(screen.getByText("A busca é nas compras de 1 CNPJ do órgão.")).toBeInTheDocument();
    });

    it("sem conseguir ler os CNPJs, a tela diz e a busca não trava", async () => {
      comItens(TONER);
      comSugestoes();
      servidor.use(http.get(CNPJS, () => HttpResponse.json(problema(500, "Erro interno."), { status: 500 })));
      await abrirPorTexto();
      await escolherNo("Compras Pesquisadas", "Do Meu Órgão");
      const buscar = screen.getByRole("button", { name: "Buscar" });
      expect(buscar).toBeDisabled();
      expect(buscar).toHaveAccessibleDescription("Carregando os CNPJs do órgão...");
      expect(await screen.findByText(/^Não foi possível ler os CNPJs do órgão/, {}, { timeout: 5000 })).toBeInTheDocument();
      expect(buscar).toBeEnabled();
      comBuscaPorTexto(() => similares([], { scope: "OWN" }));
      await userEvent.click(buscar);
      expect(await screen.findByText(/^Não deu para confirmar os CNPJs do órgão/)).toBeInTheDocument();
      expect(screen.queryByText(/^Nenhuma compra do órgão/)).not.toBeInTheDocument();
    });

    it("com uma Ata, vai para as alternativas num clique e passa a dizer que já é", async () => {
      comItens(TONER);
      comSugestoes();
      const estado = comAlternativas({});
      comBuscaPorTexto(() => similares([similar(1, comAtas(1)), similar(2)]));
      await buscarPorTexto();
      const linha = await linhaDoPreco("R$ 301,00");
      expect((await linhaDoPreco("R$ 302,00")).queryByRole("button")).not.toBeInTheDocument();

      await userEvent.click(linha.getByRole("button", { name: /^Usar como Alternativa a compra de MUNICIPIO 1/ }));

      expect(await screen.findByText("Já é Alternativa")).toBeInTheDocument();
      expect(screen.getByText("A compra está nas Alternativas Pesquisadas do ETP.")).toBeInTheDocument();
      expect(estado.pedidos).toEqual([{ recordId: "27142058000126-1-000321/2026#1#1" }]);
      expect(screen.queryByRole("button", { name: /Usar como Alternativa|Informar a Ata/ })).not.toBeInTheDocument();
    });

    it("com várias, pergunta qual; 'Ainda não sei' vale, e a Ata pode ser informada depois", async () => {
      comItens(TONER);
      comSugestoes();
      const estado = comAlternativas();
      comBuscaPorTexto(() => similares([similar(1, comAtas(40))]));
      await buscarPorTexto();
      await userEvent.click(await screen.findByRole("button", { name: /^Usar como Alternativa/ }));
      expect(screen.getByText('Aqui estão 9 das 40. Se a do item não está, escolha "Outra, pelo número".')).toBeInTheDocument();
      await userEvent.click(screen.getByRole("button", { name: "Cancelar" }));
      await userEvent.click(screen.getByRole("button", { name: /^Usar como Alternativa/ }));
      expect(screen.getByRole("button", { name: "Qual Ata?" })).toHaveTextContent("Ainda não sei");
      await userEvent.click(screen.getByRole("button", { name: "Confirmar" }));

      await userEvent.click(await screen.findByRole("button", { name: /^Informar a Ata/ }));
      await escolherNo("Qual Ata?", "Ata 2/2026, até 10/01/2027");
      expect(screen.getByRole("link", { name: /Ver a Ata 2\/2026/ })).toBeInTheDocument();
      await userEvent.click(screen.getByRole("button", { name: "Confirmar" }));

      await waitFor(() => expect(screen.queryByRole("button", { name: /Informar a Ata|Confirmar/ })).not.toBeInTheDocument());
      expect(screen.getByText("Já é Alternativa")).toBeInTheDocument();
      const recordId = "27142058000126-1-000321/2026#1#1";
      expect(estado.pedidos).toEqual([{ recordId }, { recordId, ataControlNumber: "27142058000126-1-000321/2026-000002" }]);
    });

    it("a Ata que não veio na lista é informada pelo número, com o link para conferir", async () => {
      comItens(TONER);
      comSugestoes();
      const estado = comAlternativas();
      comBuscaPorTexto(() => similares([similar(1, comAtas(40))]));
      await buscarPorTexto();
      await userEvent.click(await screen.findByRole("button", { name: /^Usar como Alternativa/ }));
      await escolherNo("Qual Ata?", "Outra, pelo número");
      const confirmar = screen.getByRole("button", { name: "Confirmar" });
      expect(confirmar).toBeDisabled();
      expect(confirmar).toHaveAccessibleDescription("Informe o número da Ata na compra.");
      await userEvent.type(screen.getByRole("textbox", { name: "Número da Ata na Compra" }), "25");
      expect(screen.getByRole("link", { name: /Ver a Ata 000025/ })).toHaveAttribute(
        "href",
        "https://pncp.gov.br/app/atas/27142058000126/2026/321/25",
      );
      await userEvent.click(confirmar);

      expect(await screen.findByText("Já é Alternativa")).toBeInTheDocument();
      expect(estado.pedidos).toEqual([
        { recordId: "27142058000126-1-000321/2026#1#1", ataControlNumber: "27142058000126-1-000321/2026-000025" },
      ]);
    });

    it("a recusa do servidor aparece com a frase dele", async () => {
      comItens(TONER);
      comSugestoes();
      servidor.use(
        http.post(`${DO_ITEM}/similar-purchases/alternative`, () =>
          HttpResponse.json(problema(400, "Esta Ata não é desta compra."), { status: 400 }),
        ),
      );
      comBuscaPorTexto(() => similares([similar(1, { ownPurchase: true })]));
      await buscarPorTexto();
      await userEvent.click(await screen.findByRole("button", { name: /^Usar como Alternativa/ }));
      expect(await screen.findByText("Esta Ata não é desta compra.")).toBeInTheDocument();
    });

    it("processo sem ETP não oferece alternativa nem pergunta por ela", async () => {
      comItens(TONER);
      comSugestoes();
      let perguntou = false;
      servidor.use(
        http.get(`${urlDaApi}/procurement-processes/:id`, () => HttpResponse.json({ ...processoApi, documents: ["TR"] })),
        http.get(`${urlDaApi}/procurement-processes/:id/alternative-sources`, () => {
          perguntou = true;
          return HttpResponse.json([]);
        }),
      );
      comBuscaPorTexto(() => similares([similar(1, comAtas(1))]));
      await buscarPorTexto();
      expect((await linhaDoPreco("R$ 301,00")).getByText("Ata vigente até 10/01/2027")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /Usar como Alternativa/ })).not.toBeInTheDocument();
      expect(perguntou).toBe(false);
    });

    it("no ETP a busca abre nas Atas, sem os outros caminhos", async () => {
      comItens(TONER);
      const pedidos = comBuscaPorTexto(() => similares([similar(1, comAtas(1))], { scope: "REGISTRY" }));
      render(
        <Providers>
          <BuscaDePrecos processoId={PROCESSO} fixo="ATAS_E_PROPRIAS" onFechar={() => {}} />
        </Providers>,
      );
      expect(await screen.findByRole("region", { name: "Buscar Compras Parecidas" })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Pelo Código do Catálogo" })).not.toBeInTheDocument();
      await userEvent.click(screen.getByRole("button", { name: "Compras Pesquisadas" }));
      expect(screen.getAllByRole("option").map((opcao) => opcao.textContent)).toEqual(["Com Ata Vigente", "Do Meu Órgão"]);
      await userEvent.click(screen.getByRole("option", { name: "Com Ata Vigente" }));
      await waitFor(() => expect(screen.getByRole("button", { name: "Buscar" })).toBeEnabled());
      await userEvent.click(screen.getByRole("button", { name: "Buscar" }));
      await linhaDoPreco("R$ 301,00");
      expect(pedidos[0]).toMatchObject({ scope: "REGISTRY" });
    });
  });

  describe("a busca com poucos cliques (§218)", () => {
    const ordemDosPrecos = async () => {
      const lista = await screen.findByRole("list", { name: "Preços Encontrados" });
      return within(lista)
        .getAllByRole("listitem")
        .map((linha) => /R\$ 30\d/.exec(linha.textContent)?.[0]);
    };

    it("escolher o item já pesquisa pelo texto dele, uma vez, com os filtros guardados em Mais Opções", async () => {
      comReferencia();
      comItens(TONER, PAPEL);
      const pedidos = comBuscaPorTexto(() => similares([similar(1)]));
      renderizarBusca();
      expect(await screen.findByText("Escolha o item a pesquisar.")).toBeInTheDocument();
      for (const guardado of ["Pelo Código do Catálogo", "UF do Órgão Comprador", "Tipo do Item"]) {
        expect(screen.queryByRole("button", { name: guardado })).not.toBeInTheDocument();
      }
      expect(pedidos).toEqual([]);

      await escolherNo("Item Pesquisado", "Papel A4 · RESMA");
      await linhaDoPreco("R$ 301,00");
      expect(pedidos).toEqual([{ query: "Papel A4", size: "500" }]);
    });

    it("fechado, Mais Opções diz quantos filtros estão em uso", async () => {
      comReferencia();
      comItens(TONER);
      comBuscaPorTexto(() => similares([]));
      renderizarBusca();
      await abrirMaisOpcoes();
      await escolherNo("UF do Órgão Comprador", "ES");
      await escolherNo("Esfera", "Municipal");
      await userEvent.click(screen.getByRole("button", { name: "Menos Opções" }));

      expect(screen.getByRole("button", { name: "Mais Opções da Busca (2 em uso)" })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Esfera" })).not.toBeInTheDocument();
    });

    it("dentro do item, não pede o item de novo", async () => {
      comReferencia();
      comItens(TONER, PAPEL);
      const pedidos = comBuscaPorTexto(() => similares([similar(1)]));
      render(
        <Providers>
          <BuscaDePrecos processoId={PROCESSO} itemInicial={PAPEL.id} doItem onFechar={() => {}} />
        </Providers>,
      );
      await linhaDoPreco("R$ 301,00");
      expect(pedidos).toHaveLength(1);
      expect(screen.queryByRole("button", { name: "Item Pesquisado" })).not.toBeInTheDocument();
    });

    it("os compatíveis vêm primeiro e os incompatíveis por último; marcar um preço não muda a ordem", async () => {
      comReferencia();
      comItens(TONER);
      comBuscaPorTexto(() =>
        similares([
          similar(1, { triage: { verdict: "INCOMPATIBLE", reason: "OTHER_OBJECT" } }),
          similar(2),
          similar(3, { triage: { verdict: "COMPATIBLE", reason: "SAME_OBJECT" } }),
        ]),
      );
      renderizarBusca();
      expect(await ordemDosPrecos()).toEqual(["R$ 303", "R$ 302", "R$ 301"]);

      await userEvent.click((await linhaDoPreco("R$ 302,00")).getByRole("checkbox"));
      expect(await ordemDosPrecos()).toEqual(["R$ 303", "R$ 302", "R$ 301"]);
      expect((await linhaDoPreco("R$ 302,00")).getByRole("checkbox")).toBeChecked();
    });
  });

  it("trocar de item troca o texto proposto", async () => {
    comItens(TONER, PAPEL);
    comSugestoes();
    comReferencia();
    renderizarBusca();

    expect(await screen.findByRole("textbox", { name: "Texto da Busca" })).toBeDisabled();
    expect(await screen.findByText("Escolha o item a pesquisar.")).toBeInTheDocument();

    await escolherNo("Item Pesquisado", "Toner para impressora · UNIDADE");
    const campo = screen.getByRole("textbox", { name: "Texto da Busca" });
    expect(campo).toHaveValue("Toner para impressora");
    await userEvent.type(campo, " laser");

    await escolherNo("Item Pesquisado", "Papel A4 · RESMA");
    expect(screen.getByRole("textbox", { name: "Texto da Busca" })).toHaveValue("Papel A4");
  });

  it("importa do índice sem consulta, com a declaração de unidade, e mostra a recusa do PNCP", async () => {
    comItens(TONER);
    comSugestoes();
    comReferencia();
    const outraUnidade = similar(2, { sourceUnit: "Caixa", marks: ["UNIT_DIFFERS_FROM_ITEM"] });
    const buscas = comBuscaPorTexto(() => similares([similar(1), outraUnidade, similar(3)]));
    const corpos: Record<string, unknown>[] = [];
    servidor.use(
      http.post(`${DO_ITEM}/similar-purchases/import`, async ({ request }) => {
        const corpo = (await request.json()) as { candidates: { recordId: string }[] };
        corpos.push(corpo);
        const [primeiro, ...demais] = corpo.candidates;
        return HttpResponse.json({
          imported: demais.map((c) => ({ id: c.recordId })),
          refused: [
            { recordId: primeiro?.recordId, reason: "SOURCE_CHANGED", message: "O preço mudou no PNCP depois da carga." },
          ],
        });
      }),
    );
    await buscarPorTexto();

    await userEvent.click(await screen.findByRole("checkbox", { name: "Marcar todos os preços à vista" }));
    expect(screen.getByText("Declare a equivalência das unidades para importar.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("checkbox", { name: "Declarar a equivalência das unidades" }));
    await userEvent.click(screen.getByRole("button", { name: "Importar 3 Preços" }));

    const resumo = await screen.findAllByText("2 preços importados. 1 recusado.");
    expect(resumo.length).toBeGreaterThan(0);
    expect(screen.getByText(/O preço mudou no PNCP depois da carga\./)).toHaveTextContent(
      "Registro 27142058000126-1-000321/2026#1#1:",
    );
    expect(corpos).toEqual([
      {
        candidates: [
          { recordId: "27142058000126-1-000321/2026#1#1", unitEquivalenceDeclared: false },
          { recordId: "27142058000126-1-000321/2026#2#1", unitEquivalenceDeclared: true },
          { recordId: "27142058000126-1-000321/2026#3#1", unitEquivalenceDeclared: false },
        ],
      },
    ]);
    await waitFor(() => expect(buscas).toHaveLength(2));
  });

  it("pede as marcas da IA dos registros do índice, e a IA que não responde não trava", async () => {
    comItens(TONER);
    comSugestoes();
    comReferencia();
    comBuscaPorTexto(() =>
      similares([similar(1, { triage: { verdict: "COMPATIBLE", reason: "SAME_OBJECT" } }), similar(2), similar(3)], {
        triageAvailable: true,
      }),
    );
    const pedidos: unknown[] = [];
    servidor.use(
      http.post(`${DO_ITEM}/similar-purchases/triage`, async ({ request }) => {
        pedidos.push(await request.json());
        return HttpResponse.json({
          state: "BUDGET_EXHAUSTED",
          message: "O limite mensal de IA da entidade acabou. A busca segue sem as marcas.",
          verdicts: [
            { recordId: "27142058000126-1-000321/2026#2#1", verdict: "DOUBTFUL", reason: "DIFFERENT_SPECIFICATION" },
          ],
        });
      }),
    );
    await buscarPorTexto();

    expect((await linhaDoPreco("R$ 301,00")).getByText("IA: compatível")).toBeInTheDocument();
    expect(await (await linhaDoPreco("R$ 302,00")).findByText("IA: duvidoso, outra especificação")).toBeInTheDocument();
    expect(
      await screen.findByText("O limite mensal de IA da entidade acabou. A busca segue sem as marcas."),
    ).toBeInTheDocument();
    expect(pedidos).toEqual([
      { recordIds: ["27142058000126-1-000321/2026#2#1", "27142058000126-1-000321/2026#3#1"] },
    ]);
    expect((await linhaDoPreco("R$ 303,00")).getByRole("checkbox")).toBeEnabled();
  });

  describe("município de referência", () => {
    function comMunicipios(itens: object[] = [VITORIA, { code: 2933307, name: "Vitória da Conquista", uf: "BA" }]) {
      const procurados: string[] = [];
      servidor.use(
        http.get(`${urlDaApi}/price-search/municipalities`, ({ request }) => {
          procurados.push(new URL(request.url).searchParams.get("query") ?? "");
          return HttpResponse.json({ items: itens });
        }),
      );
      return procurados;
    }

    it("sem município informado, convida a informar; a busca funciona igual", async () => {
      comItens(TONER);
      comSugestoes();
      comReferencia(null);
      comBuscaPorTexto(() => similares([similar(1, { proximity: undefined })], { near: undefined }));
      await abrirPorTexto();

      expect(
        await screen.findByText("Informe o município da entidade para ver primeiro as compras mais próximas."),
      ).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Informar Município" })).toBeInTheDocument();

      await userEvent.click(screen.getByRole("button", { name: "Buscar" }));
      expect((await linhaDoPreco("R$ 301,00")).queryByText(/^Mesm/)).not.toBeInTheDocument();
    });

    it("quem está buscando informa o município: procura, escolhe, e a busca em tela é relida", async () => {
      comItens(TONER);
      comSugestoes();
      const referencia = comReferencia(null);
      const procurados = comMunicipios([VILA_VELHA, { code: 4321, name: "Vila Velha do Sul", uf: "RS" }]);
      const buscas = comBuscaPorTexto(() => similares([similar(1)]));
      await buscarPorTexto();
      await screen.findByText("R$ 301,00");

      await userEvent.click(screen.getByRole("button", { name: "Informar Município" }));
      const campo = screen.getByRole("textbox", { name: "Procurar Município" });
      expect(screen.getByRole("button", { name: "Procurar" })).toBeDisabled();
      expect(screen.getByRole("button", { name: "Procurar" })).toHaveAccessibleDescription(
        "Escreva ao menos duas letras do nome do município.",
      );
      await userEvent.type(campo, "v{Enter}");
      expect(procurados).toEqual([]);

      await userEvent.type(campo, "ila velha");
      await userEvent.click(screen.getByRole("button", { name: "Procurar" }));
      const lista = await screen.findByRole("list", { name: "Municípios" });
      expect(within(lista).getAllByRole("listitem")).toHaveLength(2);
      expect(procurados).toEqual(["vila velha"]);

      await userEvent.click(within(lista).getByRole("button", { name: "Usar Vila Velha (ES)" }));

      expect(await screen.findByText("Vila Velha (ES)")).toBeInTheDocument();
      expect(screen.getByText(/As compras mais próximas de/)).toBeInTheDocument();
      expect(screen.getByText("Município de referência atualizado.")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Trocar Município" })).toBeInTheDocument();
      expect(screen.queryByRole("textbox", { name: "Procurar Município" })).not.toBeInTheDocument();
      expect(referencia.trocas).toEqual([VILA_VELHA.code]);
      await waitFor(() => expect(buscas).toHaveLength(2));
    });

    it("com município informado, mostra qual é e deixa trocar; Enter procura e Cancelar fecha", async () => {
      comItens(TONER);
      comSugestoes();
      comReferencia();
      const procurados = comMunicipios([]);
      await abrirPorTexto();

      expect(await screen.findByText("Vitória (ES)")).toBeInTheDocument();
      await userEvent.click(screen.getByRole("button", { name: "Trocar Município" }));
      expect(screen.queryByRole("button", { name: "Trocar Município" })).not.toBeInTheDocument();

      await userEvent.type(screen.getByRole("textbox", { name: "Procurar Município" }), "xyz{Enter}");
      expect(await screen.findByText("Nenhum município com este nome.")).toBeInTheDocument();
      expect(procurados).toEqual(["xyz"]);

      await userEvent.click(screen.getByRole("button", { name: "Cancelar" }));
      expect(screen.queryByRole("textbox", { name: "Procurar Município" })).not.toBeInTheDocument();
      // Aberto de novo, começa em branco.
      await userEvent.click(screen.getByRole("button", { name: "Trocar Município" }));
      expect(screen.getByRole("textbox", { name: "Procurar Município" })).toHaveValue("");
      expect(screen.queryByText("Nenhum município com este nome.")).not.toBeInTheDocument();
    });

    it("a leitura, a procura e a troca que falham dizem o que houve, e a busca segue", async () => {
      comItens(TONER);
      comSugestoes();
      servidor.use(
        http.get(REFERENCIA, () => HttpResponse.json(problema(500, "Erro interno."), { status: 500 })),
        http.put(REFERENCIA, () =>
          HttpResponse.json(problema(400, "Escolha um município da lista do IBGE."), { status: 400 }),
        ),
        http.get(`${urlDaApi}/price-search/municipalities`, ({ request }) =>
          new URL(request.url).searchParams.get("query") === "erro"
            ? HttpResponse.json(problema(500, "Erro interno."), { status: 500 })
            : HttpResponse.json({ items: [VITORIA] }),
        ),
      );
      const buscas = comBuscaPorTexto(() => similares([similar(1)], { near: undefined }));
      await abrirPorTexto();

      expect(
        await screen.findByText(
          "Não foi possível ler o município de referência. A busca segue sem a ordem por proximidade.",
          {},
          { timeout: 5000 },
        ),
      ).toBeInTheDocument();
      await userEvent.click(screen.getByRole("button", { name: "Buscar" }));
      await waitFor(() => expect(buscas).toHaveLength(2));

      await userEvent.click(screen.getByRole("button", { name: "Informar Município" }));
      const campo = screen.getByRole("textbox", { name: "Procurar Município" });
      await userEvent.type(campo, "erro{Enter}");
      expect(await screen.findByText(/^Não foi possível procurar os municípios\./)).toBeInTheDocument();

      await userEvent.clear(campo);
      await userEvent.type(campo, "vitoria{Enter}");
      await userEvent.click(await screen.findByRole("button", { name: "Usar Vitória (ES)" }));
      expect(await screen.findByText("Escolha um município da lista do IBGE.")).toBeInTheDocument();
      // A caixa segue aberta para escolher outro.
      expect(screen.getByRole("textbox", { name: "Procurar Município" })).toBeInTheDocument();
    });
  });
});

/** O Banco de Preços em Saúde (§176; ADR-161 do back-end): a busca por código em outra base, só de material. */
describe("Banco de Preços em Saúde", () => {
  const LOSARTANA = { ...TONER, id: "item-losartana", description: "Losartana 50 mg", unit: "COMPRIMIDO", catalogCode: "268861" };
  const doBps = (registro: string, extras: Record<string, unknown> = {}) =>
    candidato(registro, { base: "HEALTH_PRICE_BANK", purchaseId: undefined, unitPrice: 0.0749, sourceUnit: "COMPRIMIDO", ...extras });

  async function abrirOBps() {
    renderizarBusca();
    await abrirMaisOpcoes();
    await userEvent.click(screen.getByRole("button", { name: "Banco de Preços em Saúde" }));
  }

  it("pede a base e o CATMAT, mostra a fração de centavo, a data da compra e a compra judicial, e importa", async () => {
    comItens(LOSARTANA);
    const pedidos = comBusca(() => busca([doBps("1"), doBps("2", { unitPrice: 0.12, marks: ["JUDICIAL_PURCHASE"] })]));
    const importacoes: unknown[] = [];
    servidor.use(
      http.post(`${DO_ITEM}/public-prices/import`, async ({ request }) => {
        importacoes.push(await request.json());
        return HttpResponse.json({ imported: [{}], refusals: [] });
      }),
    );
    await abrirOBps();

    expect(await screen.findByLabelText("Código do Catálogo")).toHaveValue("268861");
    expect(screen.queryByRole("button", { name: "Tipo do Código" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Buscar" }));

    const linha = await linhaDoPreco("R$ 0,0749");
    expect(pedidos).toEqual([{ base: "HEALTH_PRICE_BANK", catalogCode: "268861", catalogKind: "MATERIAL", size: "500" }]);
    expect(linha.getByText(/PREFEITURA 1 \(ES\) · compra em 10\/11\/2026/)).toBeInTheDocument();
    expect((await linhaDoPreco("R$ 0,12")).getByText("Compra por ordem judicial")).toBeInTheDocument();

    await userEvent.click(linha.getByRole("checkbox", { name: "Marcar o preço de R$ 0,0749 de PREFEITURA 1 (ES)" }));
    await userEvent.click(screen.getByRole("button", { name: "Importar 1 Preço" }));
    await waitFor(() => expect(importacoes).toHaveLength(1));
    expect(importacoes[0]).toMatchObject({ queryId: CONSULTA, candidates: [{ recordId: "1" }] });
  });

  it("sugere só material, sem a contagem do Compras.gov.br", async () => {
    comItens(TONER);
    comSugestoes([...SUGESTOES, { kind: "SERVICE", code: "999999", name: "RECARGA DE TONER", active: true, matched: 1, priceRecords: 4 }]);
    await renderizarPeloCodigo();
    // No Compras.gov.br o serviço e a contagem seguem à vista.
    expect(await screen.findByRole("button", { name: "Usar o Código 999999" })).toBeInTheDocument();
    expect(screen.getByText(/130 preços em 12 meses/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Banco de Preços em Saúde" }));

    expect(await screen.findByRole("button", { name: "Usar o Código 484848" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Usar o Código 999999" })).not.toBeInTheDocument();
    expect(screen.queryByText(/em 12 meses/)).not.toBeInTheDocument();
  });

  it("o código de serviço de um preço já importado não é proposto aqui", async () => {
    comItens(TONER);
    comSugestoes();
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/price-quotes`, () =>
        HttpResponse.json([
          {
            id: "c1", itemId: TONER.id, item: TONER.description, unit: "UNIDADE", source: "Compras.gov.br", unitPrice: 9,
            collectedAt: "2026-12-20T12:00:00Z", registeredAt: "2026-12-20T12:00:00Z", sourceKind: "OFFICIAL_SYSTEM",
            origin: {
              base: "COMPRAS_GOV_PRICE_SEARCH", recordId: "1", resultDate: "2026-11-10", publicLink: "https://x.gov.br",
              checkStatus: "CONFIRMED", verified: true, priceMatchesOrigin: true, catalogCode: "24279", catalogKind: "SERVICE",
            },
          },
        ]),
      ),
    );
    await renderizarPeloCodigo();
    await waitFor(() => expect(screen.getByLabelText("Código do Catálogo")).toHaveValue("24279"));

    await userEvent.click(screen.getByRole("button", { name: "Banco de Preços em Saúde" }));

    expect(screen.getByLabelText("Código do Catálogo")).toHaveValue("");
    expect(screen.getByRole("button", { name: "Buscar" })).toBeDisabled();
  });

  it("trocar de base tira o resultado da outra da tela", async () => {
    comItens(LOSARTANA);
    comBusca(() => busca([doBps("1")]));
    await abrirOBps();
    await userEvent.click(await screen.findByRole("button", { name: "Buscar" }));
    await linhaDoPreco("R$ 0,0749");

    await userEvent.click(screen.getByRole("button", { name: "Pelo Código do Catálogo" }));

    expect(screen.queryByText("R$ 0,0749")).not.toBeInTheDocument();
  });

  it("a base fora do ar avisa, e o preço digitado segue valendo", async () => {
    comItens(LOSARTANA);
    comBusca(() =>
      busca([], {
        queryId: undefined,
        sources: [{ base: "HEALTH_PRICE_BANK", state: "UNAVAILABLE", fromCopy: false, totalAtSource: 0, read: 0, duplicates: 0, discarded: [], candidates: 0 }],
      }),
    );
    await abrirOBps();
    await userEvent.click(await screen.findByRole("button", { name: "Buscar" }));

    expect(await screen.findByText(/A base pública não respondeu/)).toBeInTheDocument();
    expect(screen.queryByText(/Nenhum preço para este código/)).not.toBeInTheDocument();
  });
});
