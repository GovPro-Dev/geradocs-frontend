"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";

import { Button, Checkbox, Dropdown, FilterTabs, FormField, InfoBanner, Input, Tag } from "@/components/ui";
import { IconSearch } from "@/components/ui/icons";
import { PedirAFornecedores, useChegada } from "@/components/documentos/atalhos-da-pesquisa";
import { CnpjsDoOrgao } from "@/components/documentos/cnpjs-do-orgao";
import { InlineSpinner } from "@/components/shared/estados";
import { Lista } from "@/components/shared/lista";
import { useToast } from "@/components/shared/providers";
import {
  LOTE_DA_TRIAGEM,
  type AtasDaCompra,
  type AtaVigente,
  type BuscaDePrecos as Busca,
  type CandidatoDePreco,
  type EscopoDaBusca,
  type EsferaDoOrgao,
  type FiltrosDaBusca,
  type FiltrosDaBuscaPorTexto,
  type MarcaDaIa,
  type ResultadoDaImportacao,
  type TipoDoCatalogo,
} from "@/lib/api/busca-de-precos-client";
import {
  useBuscaDePrecos,
  useCnpjsDoOrgao,
  useColetasDoProcesso,
  useConsolidacaoDaDemanda,
  useImportarPrecos,
  useMunicipioDeReferencia,
  useMunicipios,
  useOrigensDasAlternativas,
  useProcesso,
  useSugestoesDeCodigo,
  useTriarPrecos,
  useTrocarMunicipioDeReferencia,
  useUsarComoAlternativa,
} from "@/lib/api/hooks";
import {
  alcanceDasAtas,
  ataPeloNumero,
  comoRestringir,
  comprasPesquisadas,
  etiquetasDasAtas,
  fraseDosCnpjs,
  opcoesDeAta,
  OUTRA_ATA,
  podeVirarAlternativa,
  situacaoDaAlternativa,
  semRespostaDoPncp,
  vazioDaBusca,
} from "@/lib/dominio/atas";
import {
  avisoDeAfrouxamento,
  compativeisPrimeiro,
  casamentoParcial,
  codigoInicial,
  codigoValido,
  ESFERAS_DA_BUSCA,
  etiquetaDaIa,
  origemDaMarca,
  etiquetaDaProximidade,
  contagemDaBusca,
  impedimentoDaImportacao,
  impedimentosDoCandidato,
  janelaDoPeriodo,
  marcasDoCandidato,
  MAXIMO_DO_TEXTO_DA_BUSCA,
  MODOS_DA_BUSCA,
  municipioProcuravel,
  nomeDoMunicipio,
  orgaoDoCandidato,
  pedeEquivalencia,
  pendentesDeTriagem,
  PERIODOS_DA_BUSCA,
  resumoDaImportacao,
  selecionavel,
  textoInicial,
  TIPOS_DO_CATALOGO,
  type ModoDaBusca,
  UFS_DA_BUSCA,
  unidadesADeclarar,
  usoDoCodigo,
} from "@/lib/dominio/busca-de-precos";
import { fraseDoErro } from "@/lib/dominio/pesquisa-de-precos";
import { dataBrasiliaISO, formatData, formatPrecoUnitario } from "@/lib/format";

/** Quantos candidatos entram na tela por vez. */
const PASSO = 50;
/** Quantas sugestões de código aparecem antes de "Mostrar todas". */
const SUGESTOES_A_VISTA = 5;

const IA_SEM_RESPOSTA = "A IA não respondeu agora. A busca segue sem as marcas.";
const INDICE_SEM_CARGA =
  "As compras do PNCP ainda não foram carregadas nesta instalação. A busca pelo código, em Mais Opções, e o preço digitado seguem funcionando.";

/** A busca que liga contratações a uma alternativa do estudo de mercado, em vez de importar preços (§199). */
export interface LigacaoDaBusca {
  /** Com o orçamento sigiloso nenhum preço aparece na busca. */
  sigilo: boolean;
  alternativaId: string;
  /** O que se pesquisa: o que se cota, a demanda e os itens da própria alternativa. */
  itens: { id: string; descricao: string; unidade: string }[];
  ligada: (itemId: string, registro: string) => boolean;
  isPending: boolean;
  onLigar: (itemId: string, registro: string, aoTerminar: () => void) => void;
}

/**
 * A busca de preços em base pública, dentro de Preços Coletados (§170).
 *
 * <p>O servidor escolhe o item, o código do catálogo e os filtros, vê os candidatos com as marcas do
 * servidor da API e da IA e importa os que marcar, sem digitar preço. O código não é gravado no item: a
 * cotação não altera a demanda. A marca da IA é sugestão e nunca impede a importação; sem IA, ou com o
 * limite da entidade esgotado, a busca segue sem as marcas.
 *
 * <p>São dois caminhos na mesma tela (§171): pelo texto, nas compras de qualquer ente publicadas no PNCP, com as mais
 * próximas da entidade primeiro, e pelo código do catálogo, no Compras.gov.br. A pesquisa abre pelo texto do item e já
 * busca; o código, os filtros e o Banco de Preços em Saúde ficam em Mais Opções (§218).
 *
 * <p>Pelo texto dá para olhar só as compras com Ata vigente ou só as do próprio órgão (§182). No levantamento de
 * mercado do ETP a busca é essa, sem os outros caminhos.
 *
 * <p>Com `ligar`, a mesma busca pelo texto serve à alternativa de mercado (§199): cada contratação é ligada, nenhum
 * preço entra na pesquisa e a IA não é chamada. A busca não fica nas da pesquisa de preços, que saem no anexo da
 * Cotação.
 */
export function BuscaDePrecos({
  processoId,
  onFechar,
  fixo,
  itemInicial,
  doItem: soDoItem = false,
  ligar,
}: {
  processoId: string;
  onFechar: () => void;
  /** O item do atalho que abriu a busca (§199), ou vazio sem item: a busca recebe o foco, já com ele escolhido. */
  itemInicial?: string | undefined;
  /** A busca está dentro do item: não há item a escolher. */
  doItem?: boolean;
  /** Só as Atas vigentes e as compras do próprio órgão, para o ETP. */
  fixo?: "ATAS_E_PROPRIAS";
  ligar?: LigacaoDaBusca;
}) {
  const soAtasEProprias = fixo === "ATAS_E_PROPRIAS";
  const soPeloTexto = soAtasEProprias || ligar !== undefined;
  const titulo = ligar
    ? "Buscar Contratações para Ligar"
    : soAtasEProprias
      ? "Buscar Compras Parecidas"
      : "Buscar Preços em Base Pública";
  const consolidacao = useConsolidacaoDaDemanda(processoId);
  const coletas = useColetasDoProcesso(processoId);
  const itens: { id: string; descricao: string; unidade: string; codigoCatalogo?: string }[] =
    ligar?.itens ?? consolidacao.data?.itensCotados ?? [];

  const [modo, setModo] = useState<ModoDaBusca>("TEXTO");
  const porTexto = modo === "TEXTO";
  // O Banco de Preços em Saúde (§176): a mesma busca por código, em outra base e só de material.
  const deSaude = modo === "SAUDE";

  const [itemEscolhido, setItemEscolhido] = useState(itemInicial ?? "");
  const quadro = useChegada(itemInicial !== undefined);
  // Com um item só não há o que escolher.
  const itemId = itemEscolhido || (itens.length === 1 ? (itens[0]?.id ?? "") : "");
  const item = itens.find((candidato) => candidato.id === itemId);
  const codigoDoItem = item ? codigoInicial(item, coletas.data ?? []) : null;
  const proposto = deSaude && codigoDoItem?.tipo === "SERVICE" ? null : codigoDoItem;

  // Nulo enquanto ninguém mexeu: vale o código proposto para o item.
  const [codigoDigitado, setCodigoDigitado] = useState<string | null>(null);
  const [tipoEscolhido, setTipoEscolhido] = useState<TipoDoCatalogo | "" | null>(null);
  const codigo = codigoDigitado ?? proposto?.codigo ?? "";
  // O tipo proposto vem com o código: na busca por texto, sem escolha, valem material e serviço.
  const tipo = tipoEscolhido ?? (porTexto ? undefined : proposto?.tipo) ?? "";
  // Nulo enquanto ninguém mexeu: vale a descrição do item.
  const [textoDaBusca, setTextoDaBusca] = useState<string | null>(null);
  const texto = textoDaBusca ?? (item ? textoInicial(item.descricao) : "");

  const [abriuSugestoes, setAbriuSugestoes] = useState(false);
  const [textoDigitado, setTextoDigitado] = useState("");
  const [textoProcurado, setTextoProcurado] = useState("");
  // Sem código proposto as sugestões já vêm; com ele, só quando a pessoa pede para trocar.
  const comSugestoes =
    !porTexto && item !== undefined && (abriuSugestoes || (proposto === null && codigoDigitado === null));
  const sugestoes = useSugestoesDeCodigo(processoId, itemId, textoProcurado, comSugestoes);
  const [todasAsSugestoes, setTodasAsSugestoes] = useState(false);

  const [uf, setUf] = useState("");
  const [periodo, setPeriodo] = useState("12");
  const [esfera, setEsfera] = useState("");
  const [recorte, setRecorte] = useState<EscopoDaBusca | "">(soAtasEProprias ? "REGISTRY" : "");
  const escopo = porTexto && recorte ? recorte : undefined;
  const nasDoOrgao = escopo === "OWN";
  const cnpjs = useCnpjsDoOrgao(nasDoOrgao);

  const [pedido, setPedido] = useState<{
    itemId: string;
    filtros: FiltrosDaBusca | FiltrosDaBuscaPorTexto;
    vez: number;
  } | null>(null);
  const busca = useBuscaDePrecos(processoId, pedido?.itemId ?? "", pedido?.filtros ?? null, pedido?.vez ?? 0);

  // Enquanto o PNCP ainda responde, a tela relê sozinha: dá para trocar as palavras e buscar outra coisa.
  const buscando = busca.isFetching && busca.data?.texto?.aoVivo !== "PENDING";

  const oQueFalta = useId();
  const impedimento = consolidacao.isError
    ? "Não foi possível carregar os itens do processo. Recarregue a página."
    : consolidacao.isLoading
      ? "Carregando os itens do processo..."
      : itens.length === 0
        ? "O processo ainda não tem itens na Demanda Consolidada."
        : !item
          ? "Escolha o item a pesquisar."
          : !porTexto && !codigoValido(codigo)
            ? "Informe o código do catálogo, ou escolha uma das sugestões."
            : cnpjs.isLoading
              ? "Carregando os CNPJs do órgão..."
              : nasDoOrgao && cnpjs.data?.informados.length === 0
                ? fraseDosCnpjs(0)
                : null;

  // O resultado em tela é do caminho em que foi buscado: trocar de caminho o tira.
  const trocarDeModo = (novo: string) => {
    setModo(novo as ModoDaBusca);
    setPedido(null);
  };

  const trocarDeRecorte = (novo: string) => {
    setRecorte(novo as EscopoDaBusca | "");
    setPedido(null);
  };

  const trocarDeItem = (id: string) => {
    setItemEscolhido(id);
    setCodigoDigitado(null);
    setTipoEscolhido(null);
    setAbriuSugestoes(false);
    setTextoDigitado("");
    setTextoProcurado("");
    setTodasAsSugestoes(false);
    setTextoDaBusca(null);
    setPedido(null);
  };

  const buscar = () => {
    const palavras = texto.trim();
    const comuns = {
      ...(deSaude ? { tipo: "MATERIAL" as const } : tipo ? { tipo } : {}),
      // Só vai o filtro que o recorte mostra: o que ficou escolhido e saiu da tela não vale.
      ...(escopo === "REGISTRY" ? {} : janelaDoPeriodo(periodo, dataBrasiliaISO())),
      ...(uf && !nasDoOrgao ? { uf } : {}),
      ...(esfera && !nasDoOrgao ? { esfera: esfera as EsferaDoOrgao } : {}),
    };
    setPedido((anterior) => ({
      itemId,
      filtros: porTexto
        ? { ...(ligar ? { alternativaId: ligar.alternativaId } : {}), ...(escopo ? { escopo } : {}), ...(palavras ? { texto: palavras } : {}), ...comuns }
        : { codigo: codigo.trim(), ...(deSaude ? { base: "HEALTH_PRICE_BANK" as const } : {}), ...comuns },
      vez: (anterior?.vez ?? 0) + 1,
    }));
  };

  // Com o item conhecido a pesquisa já começa: o clique que a abriu é o pedido. No ETP e na ligação, quem busca clica.
  const [buscadoSozinho, setBuscadoSozinho] = useState<string | null>(null);
  if (!soPeloTexto && porTexto && impedimento === null && buscadoSozinho !== itemId) {
    setBuscadoSozinho(itemId);
    buscar();
  }

  const [maisOpcoes, setMaisOpcoes] = useState(false);
  // Sem os CNPJs do órgão não há busca: o campo deles não pode ficar escondido.
  const comOpcoes = soPeloTexto || maisOpcoes || nasDoOrgao;
  const emUso = [
    !porTexto,
    Boolean(tipoEscolhido),
    Boolean(recorte),
    uf !== "",
    esfera !== "",
    periodo !== "12",
  ].filter(Boolean).length;
  const opcoesId = useId();

  /** A mesma busca que veio vazia, sem a UF: o que mudou nos campos depois dela não entra. */
  const buscarNoPais = () => {
    setUf("");
    setPedido((anterior) => {
      if (!anterior) return anterior;
      const filtros = { ...anterior.filtros };
      delete filtros.uf;
      return { ...anterior, filtros, vez: anterior.vez + 1 };
    });
    // O resultado vazio sai da tela com o botão clicado.
    quadro.current?.focus();
  };

  const listadas = (sugestoes.data?.itens ?? []).filter((sugestao) => !deSaude || sugestao.tipo === "MATERIAL");
  const sugestoesAVista = todasAsSugestoes ? listadas : listadas.slice(0, SUGESTOES_A_VISTA);

  return (
    <section
      ref={quadro}
      tabIndex={-1}
      aria-label={titulo}
      className="flex flex-col gap-3.5 rounded-lg border border-royal bg-surface p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h4 className="m-0 font-display text-sm font-bold text-text-1">{titulo}</h4>
          <p className="m-0 mt-0.5 text-xs text-text-3">
            {ligar
              ? `Compras publicadas no PNCP. ${
                  ligar.sigilo
                    ? "Orçamento sigiloso: os preços não aparecem aqui."
                    : "A ligada entra na faixa de preço da alternativa."
                }`
              : porTexto
                ? "Compras publicadas no PNCP, pelo texto. O preço é conferido no PNCP ao importar."
                : deSaude
                  ? "Medicamentos e materiais de saúde, no banco do Ministério da Saúde, pelo código do catálogo. O preço é conferido ao importar."
                  : "Compras.gov.br, pelo código do catálogo. O preço entra com a origem e a cópia do registro."}
          </p>
        </div>
        <Button size="sm" variant="secondary" onClick={onFechar}>
          Fechar
        </Button>
      </div>

      <div className="grid grid-cols-1 items-start gap-4 empty:hidden sm:grid-cols-2">
        {!soDoItem && <FormField label="Item Pesquisado" required>
          <Dropdown
            value={itemId}
            onChange={trocarDeItem}
            ariaLabel="Item Pesquisado"
            placeholder="Selecione o item..."
            options={itens.map((i) => ({ value: i.id, label: `${i.descricao} · ${i.unidade}` }))}
          />
        </FormField>}
        {porTexto ? (
          soPeloTexto && <TipoDoItem value={tipo} onChange={setTipoEscolhido} />
        ) : (
          <div className={`grid items-start gap-3 ${deSaude ? "grid-cols-1" : "grid-cols-2"}`}>
            <FormField
              label="Código do Catálogo"
              required
              hint={deSaude ? "O do material (CATMAT), só dígitos." : "O do material (CATMAT) ou do serviço (CATSER), só dígitos."}
            >
              <Input
                value={codigo}
                onChange={(e) => setCodigoDigitado(e.target.value.replace(/\D/g, "").slice(0, 9))}
                inputMode="numeric"
                placeholder="Ex: 461819"
                ariaLabel="Código do Catálogo"
                disabled={!item}
              />
            </FormField>
            {!deSaude && (
              <FormField label="Tipo do Código">
                <Dropdown
                  value={tipo}
                  onChange={(valor) => setTipoEscolhido(valor as TipoDoCatalogo | "")}
                  ariaLabel="Tipo do Código"
                  options={[{ value: "", label: "Material ou serviço" }, ...TIPOS_DO_CATALOGO]}
                />
              </FormField>
            )}
          </div>
        )}
      </div>

      {porTexto && (
        <FormField label="Texto da Busca" hint="As palavras que descrevem o item. Sem texto, vale a descrição do item.">
          <Input
            value={texto}
            onChange={(e) => setTextoDaBusca(e.target.value.slice(0, MAXIMO_DO_TEXTO_DA_BUSCA))}
            onKeyDown={(e) => {
              if (e.key === "Enter" && impedimento === null && !busca.isFetching) buscar();
            }}
            placeholder="Ex: papel sulfite a4 75g"
            ariaLabel="Texto da Busca"
            disabled={!item}
          />
        </FormField>
      )}

      {!porTexto && item && !comSugestoes && (
        <div>
          <Button size="sm" variant="secondary" onClick={() => setAbriuSugestoes(true)}>
            Ver Sugestões de Código
          </Button>
        </div>
      )}

      {comSugestoes && (
        <div className="flex flex-col gap-2 rounded-lg border border-border bg-ice p-3">
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-0 flex-1">
              <FormField label="Procurar no Catálogo" hint="Sem texto, vale a descrição do item.">
                <Input
                  value={textoDigitado}
                  onChange={(e) => setTextoDigitado(e.target.value.slice(0, 200))}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") setTextoProcurado(textoDigitado.trim());
                  }}
                  placeholder="Ex: papel sulfite a4 75g"
                  ariaLabel="Procurar no Catálogo"
                />
              </FormField>
            </div>
            <Button size="sm" variant="secondary" onClick={() => setTextoProcurado(textoDigitado.trim())}>
              Procurar
            </Button>
          </div>
          {sugestoes.isPending ? (
            <InlineSpinner label="Procurando os códigos e contando os preços de cada um..." />
          ) : sugestoes.isError ? (
            <p className="m-0 text-sm text-danger">
              {fraseDoErro("Não foi possível sugerir os códigos. Informe o código no campo acima.", sugestoes.error)}
            </p>
          ) : !sugestoes.data.catalogoCarregado ? (
            <p className="m-0 text-sm text-text-muted">
              O catálogo ainda não foi carregado nesta instalação. Informe o código no campo acima.
            </p>
          ) : listadas.length === 0 ? (
            <p className="m-0 text-sm text-text-muted">
              Nenhum código casa com este texto. Procure com outras palavras ou informe o código.
            </p>
          ) : (
            <>
              {!deSaude && sugestoes.data.usoPendente && (
                <p role="status" className="m-0 text-sm text-text-muted">
                  A base pública ainda está respondendo. As contagens chegam em instantes, sem recarregar a tela.
                </p>
              )}
              <Lista dentro rotulo="Sugestões de Código">
                {sugestoesAVista.map((sugestao) => (
                  <li
                    key={`${sugestao.tipo}:${sugestao.codigo}`}
                    className="flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="m-0 text-sm text-text-1">
                        <span className="font-mono font-semibold">{sugestao.codigo}</span> · {sugestao.nome}
                        {!sugestao.ativo && " (inativo)"}
                      </p>
                      <p className="m-0 mt-0.5 text-xs text-text-3">
                        {sugestao.tipo === "SERVICE" ? "Serviço" : "Material"}
                        {/* A contagem é a do Compras.gov.br: no Banco de Preços em Saúde ela não diz nada. */}
                        {!deSaude && ` · ${usoDoCodigo(sugestao.precos)}`}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setCodigoDigitado(sugestao.codigo);
                        setTipoEscolhido(sugestao.tipo);
                        setAbriuSugestoes(false);
                      }}
                    >
                      Usar o Código {sugestao.codigo}
                    </Button>
                  </li>
                ))}
              </Lista>
              {!todasAsSugestoes && listadas.length > SUGESTOES_A_VISTA && (
                <div>
                  <Button size="sm" variant="secondary" onClick={() => setTodasAsSugestoes(true)}>
                    Mostrar Todas ({listadas.length})
                  </Button>
                </div>
              )}
            </>
          )}
        </div>
      )}

      <div id={opcoesId} hidden={!comOpcoes} className="flex flex-col gap-3.5">
      {!soPeloTexto && (
        <div>
          <FilterTabs options={MODOS_DA_BUSCA} active={modo} onChange={trocarDeModo} />
        </div>
      )}
      <div className={`grid grid-cols-1 items-start gap-4 ${porTexto ? "sm:grid-cols-2" : "sm:grid-cols-3"}`}>
        {porTexto && !soPeloTexto && <TipoDoItem value={tipo} onChange={setTipoEscolhido} />}
        {porTexto && (
          <FormField label="Compras Pesquisadas">
            <Dropdown
              value={recorte}
              onChange={trocarDeRecorte}
              ariaLabel="Compras Pesquisadas"
              options={comprasPesquisadas(soAtasEProprias)}
            />
          </FormField>
        )}
        {!nasDoOrgao && (
          <FormField label="UF do Órgão Comprador">
            <Dropdown value={uf} onChange={setUf} ariaLabel="UF do Órgão Comprador" options={UFS_DA_BUSCA} />
          </FormField>
        )}
        {escopo !== "REGISTRY" && (
          <FormField label="Período">
            <Dropdown value={periodo} onChange={setPeriodo} ariaLabel="Período" options={[...PERIODOS_DA_BUSCA]} />
          </FormField>
        )}
        {!nasDoOrgao && (
          <FormField label="Esfera">
            <Dropdown value={esfera} onChange={setEsfera} ariaLabel="Esfera" options={[...ESFERAS_DA_BUSCA]} />
          </FormField>
        )}
      </div>

      {nasDoOrgao ? <CnpjsDoOrgao /> : porTexto && comOpcoes && <MunicipioDeReferencia />}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          icon={<IconSearch size={13} />}
          disabled={impedimento !== null || buscando}
          ariaDescribedBy={oQueFalta}
          onClick={buscar}
        >
          {buscando ? "Buscando..." : "Buscar"}
        </Button>
        {!soPeloTexto && !nasDoOrgao && (
          <Button
            size="sm"
            variant="ghost"
            ariaExpanded={maisOpcoes}
            ariaControls={opcoesId}
            onClick={() => setMaisOpcoes(!maisOpcoes)}
          >
            {maisOpcoes ? "Menos Opções" : `Mais Opções da Busca${emUso > 0 ? ` (${emUso} em uso)` : ""}`}
          </Button>
        )}
        <p id={oQueFalta} className={impedimento ? "m-0 text-xs text-text-muted" : "sr-only"}>
          {impedimento ?? "Tudo certo para buscar."}
        </p>
      </div>

      {pedido && busca.isPending && (
        <InlineSpinner label={porTexto ? "Procurando nas compras do PNCP..." : "Consultando a base pública..."} />
      )}
      {pedido && busca.isError && !busca.data && (
        <p className="m-0 text-sm text-danger">{fraseDoErro("Não foi possível buscar os preços.", busca.error)}</p>
      )}
      {pedido && busca.data && (
        <ResultadoDaBusca
          key={pedido.vez}
          processoId={processoId}
          itemId={pedido.itemId}
          busca={busca.data}
          uf={pedido.filtros.uf}
          relendo={!busca.isError}
          deSaude={deSaude}
          cnpjs={cnpjs.data?.informados.length}
          ligar={ligar}
          atalhos={
            <>
              {pedido.filtros.uf && busca.data.texto?.aoVivo !== "ANSWERED" && (
                <Button size="sm" variant="secondary" onClick={buscarNoPais}>
                  Buscar em Todo o País
                </Button>
              )}
              {!ligar && <PedirAFornecedores />}
            </>
          }
        />
      )}
    </section>
  );
}

function TipoDoItem({ value, onChange }: { value: string; onChange: (tipo: TipoDoCatalogo | "") => void }) {
  return (
    <FormField label="Tipo do Item">
      <Dropdown
        value={value}
        onChange={(valor) => onChange(valor as TipoDoCatalogo | "")}
        ariaLabel="Tipo do Item"
        options={[{ value: "", label: "Material ou serviço" }, ...TIPOS_DO_CATALOGO]}
      />
    </FormField>
  );
}

/**
 * O município de onde a entidade mede a proximidade das compras (§171).
 *
 * <p>Qualquer servidor da entidade informa e troca, sem esperar ninguém: ele só ordena a busca, não filtra
 * nem muda preço. Sem ele a busca funciona igual, só não traz as compras mais próximas primeiro.
 */
function MunicipioDeReferencia() {
  const referencia = useMunicipioDeReferencia(true);
  const trocar = useTrocarMunicipioDeReferencia();
  const showToast = useToast();

  const [aberto, setAberto] = useState(false);
  const [digitado, setDigitado] = useState("");
  const [procurado, setProcurado] = useState("");
  const municipios = useMunicipios(procurado);
  const atual = referencia.data ?? null;
  const oQueFalta = useId();
  const procuravel = municipioProcuravel(digitado);

  const fechar = () => {
    setAberto(false);
    setDigitado("");
    setProcurado("");
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <p className="m-0 text-sm text-text-3">
          {referencia.isPending ? (
            "Carregando o município de referência..."
          ) : referencia.isError ? (
            "Não foi possível ler o município de referência. A busca segue sem a ordem por proximidade."
          ) : atual ? (
            <>
              As compras mais próximas de <span className="font-semibold text-text-1">{nomeDoMunicipio(atual)}</span>{" "}
              vêm primeiro.
            </>
          ) : (
            "Informe o município da entidade para ver primeiro as compras mais próximas."
          )}
        </p>
        {!aberto && !referencia.isPending && (
          <Button size="sm" variant="secondary" onClick={() => setAberto(true)}>
            {atual ? "Trocar Município" : "Informar Município"}
          </Button>
        )}
      </div>

      {aberto && (
        <div className="flex flex-col gap-2 rounded-lg border border-border bg-ice p-3">
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-0 flex-1">
              <FormField label="Procurar Município">
                <Input
                  value={digitado}
                  onChange={(e) => setDigitado(e.target.value.slice(0, 60))}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") setProcurado(digitado.trim());
                  }}
                  placeholder="Ex: Vitória"
                  ariaLabel="Procurar Município"
                />
              </FormField>
            </div>
            <Button
              size="sm"
              variant="secondary"
              disabled={!procuravel}
              ariaDescribedBy={oQueFalta}
              onClick={() => setProcurado(digitado.trim())}
            >
              Procurar
            </Button>
            <Button size="sm" variant="secondary" onClick={fechar}>
              Cancelar
            </Button>
          </div>
          <p id={oQueFalta} className={procuravel ? "sr-only" : "m-0 text-xs text-text-muted"}>
            {procuravel ? "Tudo certo para procurar." : "Escreva ao menos duas letras do nome do município."}
          </p>
          {!municipioProcuravel(procurado) ? null : municipios.isPending ? (
            <InlineSpinner label="Procurando os municípios..." />
          ) : municipios.isError ? (
            <p className="m-0 text-sm text-danger">
              {fraseDoErro("Não foi possível procurar os municípios.", municipios.error)}
            </p>
          ) : municipios.data.length === 0 ? (
            <p className="m-0 text-sm text-text-muted">Nenhum município com este nome.</p>
          ) : (
            <Lista dentro rotulo="Municípios">
              {municipios.data.map((municipio) => (
                <li key={municipio.codigo} className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm text-text-1">{nomeDoMunicipio(municipio)}</span>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={trocar.isPending}
                    onClick={() =>
                      trocar.mutate(municipio.codigo, {
                        onSuccess: () => {
                          fechar();
                          showToast("Município de referência atualizado.");
                        },
                        onError: (erro) =>
                          showToast(erro instanceof Error ? erro.message : "Não foi possível trocar o município."),
                      })
                    }
                  >
                    Usar {nomeDoMunicipio(municipio)}
                  </Button>
                </li>
              ))}
            </Lista>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Os candidatos de uma busca: as marcas, a escolha e a importação.
 *
 * <p>Cada busca monta este painel de novo (a chave é a vez da busca): a escolha, as marcas da IA e o
 * resultado da importação são daquela busca, e não passam para a seguinte.
 */
function ResultadoDaBusca({
  processoId,
  itemId,
  busca,
  uf,
  relendo,
  deSaude,
  cnpjs,
  ligar,
  atalhos,
}: {
  processoId: string;
  itemId: string;
  busca: Busca;
  uf: string | undefined;
  /** A tela ainda relê a busca que o PNCP não terminou de responder. */
  relendo: boolean;
  /** O resultado é do Banco de Preços em Saúde, que diz a data da compra, e não a do resultado. */
  deSaude: boolean;
  /** Quantos CNPJs do órgão estão informados. Indefinido quando não se sabe. */
  cnpjs: number | undefined;
  ligar: LigacaoDaBusca | undefined;
  /** Os próximos passos de quem não achou preço (§199). */
  atalhos: ReactNode;
}) {
  const importar = useImportarPrecos(processoId);
  const { triar, triando } = useTriarPrecos(processoId);
  const showToast = useToast();

  const [aVista, setAVista] = useState(PASSO);
  const [marcados, setMarcados] = useState<ReadonlySet<string>>(new Set());
  const [declarou, setDeclarou] = useState(false);
  const [resultado, setResultado] = useState<ResultadoDaImportacao | null>(null);

  const [vereditos, setVereditos] = useState<Readonly<Record<string, MarcaDaIa>>>({});
  const [avisoDaIa, setAvisoDaIa] = useState<string | null>(null);
  // O que já foi à IA nesta busca, e se ela parou: nenhum dos dois muda o que a tela desenha.
  const pedidos = useRef(new Set<string>());
  const parada = useRef(false);
  // Um pedido por vez: o "em curso" da fila só chega no próximo desenho, e o efeito pode rodar de novo antes dele.
  const pedindo = useRef(false);

  const comEtp = useProcesso(processoId).data?.documentos.includes("ETP") === true && !ligar;
  // Sem Ata nem compra do órgão na lista não há alternativa a oferecer, e nada é perguntado ao servidor da API.
  const origens = useOrigensDasAlternativas(processoId, comEtp && busca.candidatos.some(podeVirarAlternativa));
  const usar = useUsarComoAlternativa(processoId);
  const usarNoEtp = (registro: string, ata: string | null, aoTerminar?: () => void) =>
    usar.mutate(
      { itemId, registro, ata },
      {
        onSuccess: () => {
          aoTerminar?.();
          showToast("A compra está nas Alternativas Pesquisadas do ETP.");
        },
        onError: (erro) =>
          showToast(erro instanceof Error ? erro.message : "Não foi possível usar a compra como alternativa."),
      },
    );

  const candidatos = busca.candidatos.slice(0, aVista);
  // A lista que a pessoa já está marcando não troca de ordem debaixo do clique.
  const [ordemFixa, setOrdemFixa] = useState<readonly string[] | null>(null);
  const emOrdem = compativeisPrimeiro(candidatos, vereditos, ordemFixa);
  const fixarAOrdem = () => setOrdemFixa((fixa) => fixa ?? emOrdem.map(({ registro }) => registro));
  const { consulta, texto } = busca;
  const triagemDisponivel = busca.triagemDisponivel && !ligar;
  // Na busca por código a importação e a triagem recortam da consulta guardada; na por texto, do índice.
  const temRecorte = texto !== null || consulta !== null;
  const palavras = texto ? texto.palavras.length : null;
  const afrouxou = texto ? avisoDeAfrouxamento(texto) : null;

  /*
    As marcas da IA vêm depois dos candidatos, um lote por vez: a busca nunca espera a IA. A IA que não
    responde, ou o limite da entidade esgotado, para os pedidos desta busca e deixa a frase na tela.
  */
  useEffect(() => {
    if (!temRecorte || !triagemDisponivel || triando || pedindo.current || parada.current) return;
    const registros = pendentesDeTriagem(candidatos, vereditos, pedidos.current, LOTE_DA_TRIAGEM);
    if (registros.length === 0) return;
    registros.forEach((registro) => pedidos.current.add(registro));
    pedindo.current = true;
    // A resposta vem pela promessa, e não pelo observador da tela (ver `useTriarPrecos`).
    void triar({ itemId, consulta, registros }).then(
      (triagem) => {
        pedindo.current = false;
        setVereditos((atuais) => ({ ...atuais, ...triagem.vereditos }));
        if (triagem.estado !== "DONE") {
          parada.current = true;
          setAvisoDaIa(triagem.mensagem ?? IA_SEM_RESPOSTA);
        }
      },
      () => {
        pedindo.current = false;
        parada.current = true;
        setAvisoDaIa(IA_SEM_RESPOSTA);
      },
    );
    // `candidatos` é o recorte de `busca.candidatos` até `aVista`: as duas dependências o cobrem.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [temRecorte, consulta, triagemDisponivel, triando, busca.candidatos, aVista, vereditos, itemId, triar]);

  const escolhidos = busca.candidatos.filter((candidato) => marcados.has(candidato.registro));
  const unidades = unidadesADeclarar(escolhidos);
  const impedimento = temRecorte ? impedimentoDaImportacao(escolhidos, declarou) : "Busque de novo para importar.";
  const oQueFalta = useId();
  const marcaveis = candidatos.filter(selecionavel);
  const todosMarcados = marcaveis.length > 0 && marcaveis.every((candidato) => marcados.has(candidato.registro));

  const marcar = (registro: string, marcado: boolean) => {
    fixarAOrdem();
    setMarcados((atuais) => {
      const novos = new Set(atuais);
      if (marcado) novos.add(registro);
      else novos.delete(registro);
      return novos;
    });
  };

  const importarOsMarcados = () => {
    if (!temRecorte) return;
    importar.mutate(
      {
        itemId,
        consulta,
        escolhidos: escolhidos.map((candidato) => ({
          registro: candidato.registro,
          equivalenciaDeclarada: declarou && pedeEquivalencia(candidato),
        })),
      },
      {
        onSuccess: (feito) => {
          setResultado(feito);
          setMarcados(new Set());
          setDeclarou(false);
          showToast(resumoDaImportacao(feito));
        },
        onError: (erro) => showToast(erro instanceof Error ? erro.message : "Não foi possível importar os preços."),
      },
    );
  };

  const consultando = texto?.aoVivo === "PENDING" && relendo;
  const semResposta = texto?.aoVivo === "UNAVAILABLE" || (texto?.aoVivo === "PENDING" && !relendo);
  const contagem = contagemDaBusca(busca.total, [
    ...busca.fontes.map((fonte) => fonte.estado),
    ...(texto?.aoVivo ? [texto.aoVivo] : []),
  ]);

  return (
    <div className="flex flex-col gap-3">
      {busca.fontes
        .filter((fonte) => fonte.estado !== "ANSWERED")
        .map((fonte, indice) => (
          <InfoBanner key={indice} tone="warning">
            {fonte.mensagem ??
              (fonte.estado === "PARTIAL"
                ? "A base respondeu só uma parte da consulta."
                : "A base pública não respondeu. O preço digitado segue funcionando.")}
          </InfoBanner>
        ))}

      {texto && !texto.indicePronto && <InfoBanner tone="info">{texto.mensagem ?? INDICE_SEM_CARGA}</InfoBanner>}

      {busca.catalogo && (
        <p className="m-0 text-sm text-text-3">
          Código <span className="font-mono font-semibold text-text-1">{busca.catalogo.codigo}</span>
          {busca.catalogo.nome ? ` · ${busca.catalogo.nome}` : ""}
          {contagem ? ` · ${contagem}` : "."}
          {busca.total > busca.candidatos.length &&
            ` A tela traz os ${busca.candidatos.length} mais recentes: restrinja por UF, esfera ou período.`}
        </p>
      )}

      {texto?.indicePronto && (
        <p className="m-0 text-sm text-text-3">
          Texto <span className="font-semibold text-text-1">{texto.procurado}</span>
          {contagem ? ` · ${contagem}` : "."}
          {busca.total > busca.candidatos.length &&
            ` A tela traz os ${busca.candidatos.length} primeiros: ${comoRestringir(texto.escopo)}.`}
          {!texto.aoVivo && texto.carregadoAte && ` Compras lidas do PNCP até ${formatData(texto.carregadoAte)}.`}
          {!texto.aoVivo && texto.escopo === "REGISTRY" && ` ${alcanceDasAtas(texto.atasLidas)}`}
        </p>
      )}

      {consultando && <InlineSpinner label="Consultando o PNCP. Os preços aparecem aqui assim que chegarem." />}
      {semResposta && busca.candidatos.length > 0 && (
        <p className="m-0 text-sm text-text-3">{semRespostaDoPncp(busca.candidatos.length)}</p>
      )}
      {texto?.deOutrosEstados && busca.candidatos.length > 0 && (
        <InfoBanner tone="info">
          Não veio preço {uf ? `de ${uf}` : "do estado"} com estas palavras. Estes são de outros estados.
        </InfoBanner>
      )}

      {afrouxou && busca.candidatos.length > 0 && <InfoBanner tone="warning">{afrouxou}</InfoBanner>}

      {triagemDisponivel && (triando || avisoDaIa) && (
        <p role="status" className="m-0 text-xs text-text-3">
          {triando ? "A IA está marcando os candidatos..." : avisoDaIa}
        </p>
      )}

      {resultado && (
        <div role="status" className="flex flex-col gap-1 rounded-lg border border-border bg-ice p-3">
          <p className="m-0 text-sm font-semibold text-text-1">{resumoDaImportacao(resultado)}</p>
          {resultado.recusas.length > 0 && (
            <ul className="m-0 list-disc pl-5 text-xs text-text-3">
              {resultado.recusas.map((recusa) => (
                <li key={recusa.registro}>
                  Registro <span className="font-mono">{recusa.registro}</span>: {recusa.mensagem}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {busca.candidatos.length === 0 ? (
        busca.fontes.every((fonte) => fonte.estado === "ANSWERED") &&
        (!texto || texto.indicePronto) &&
        !consultando && (
          <div className="flex flex-col gap-2.5 rounded-lg border border-dashed border-border bg-surface px-3.5 py-3">
            <p className="m-0 text-sm text-text-muted">
              {semResposta
                ? semRespostaDoPncp(0)
                : texto
                  ? vazioDaBusca(texto.escopo, cnpjs)
                  : "Nenhum preço para este código com estes filtros. Troque o código, o período ou a UF."}
            </p>
            <div className="flex flex-wrap items-center gap-2 empty:hidden">{atalhos}</div>
          </div>
        )
      ) : (
        <>
          {!ligar && (
            <label className="flex items-center gap-2 text-sm text-text-1">
              <Checkbox
                checked={todosMarcados}
                disabled={marcaveis.length === 0}
                onChange={(marcado) =>
                  setMarcados((atuais) => {
                    const novos = new Set(atuais);
                    marcaveis.forEach((candidato) =>
                      marcado ? novos.add(candidato.registro) : novos.delete(candidato.registro),
                    );
                    return novos;
                  })
                }
                ariaLabel="Marcar todos os preços à vista"
              />
              Marcar todos os {candidatos.length} à vista
            </label>
          )}

          <Lista dentro rotulo={ligar ? "Contratações Encontradas" : "Preços Encontrados"}>
            {emOrdem.map((candidato) => (
              <LinhaDoCandidato
                key={candidato.registro}
                candidato={candidato}
                ia={ligar ? null : candidato.ia ?? vereditos[candidato.registro] ?? null}
                palavras={palavras}
                deSaude={deSaude}
                marcado={marcados.has(candidato.registro)}
                onMarcar={(marcado) => marcar(candidato.registro, marcado)}
                ligacao={
                  ligar && {
                    sigilo: ligar.sigilo,
                    ligada: ligar.ligada(itemId, candidato.registro),
                    isPending: ligar.isPending,
                    onLigar: (aoTerminar) => ligar.onLigar(itemId, candidato.registro, aoTerminar),
                  }
                }
                noEtp={
                  comEtp && podeVirarAlternativa(candidato)
                    ? {
                        ...situacaoDaAlternativa(origens.data ?? [], candidato, itemId),
                        isPending: usar.isPending,
                        onUsar: (ata, aoTerminar) => usarNoEtp(candidato.registro, ata, aoTerminar),
                      }
                    : null
                }
              />
            ))}
          </Lista>

          {busca.candidatos.length > aVista && (
            <div>
              <Button size="sm" variant="secondary" onClick={() => setAVista((atual) => atual + PASSO)}>
                Mostrar Mais {Math.min(PASSO, busca.candidatos.length - aVista)}
              </Button>
            </div>
          )}

          {!ligar && unidades.length > 0 && (
            <label className="flex items-start gap-2 text-sm text-text-1">
              <Checkbox
                checked={declarou}
                onChange={setDeclarou}
                className="mt-0.5"
                ariaLabel="Declarar a equivalência das unidades"
              />
              <span>
                Declaro que a unidade da fonte ({unidades.join(", ")}) equivale à unidade do item
                {busca.unidadeDoItem ? ` (${busca.unidadeDoItem})` : ""}. A plataforma não converte o preço.
              </span>
            </label>
          )}

          {!ligar && (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                disabled={impedimento !== null || importar.isPending}
                ariaDescribedBy={oQueFalta}
                onClick={importarOsMarcados}
              >
                {importar.isPending
                  ? "Importando e conferindo..."
                  : escolhidos.length === 1
                    ? "Importar 1 Preço"
                    : `Importar ${escolhidos.length} Preços`}
              </Button>
              <p id={oQueFalta} className={impedimento ? "m-0 text-xs text-text-muted" : "sr-only"}>
                {impedimento ?? "Tudo certo para importar."}
              </p>
            </div>
          )}
        </>
      )}
    </div>
  );
}

interface NoEtp {
  jaE: boolean;
  faltaAAta: boolean;
  isPending: boolean;
  onUsar: (ata: string | null, aoTerminar?: () => void) => void;
}

function LinhaDoCandidato({
  candidato,
  ia,
  palavras,
  deSaude,
  marcado,
  onMarcar,
  noEtp,
  ligacao,
}: {
  candidato: CandidatoDePreco;
  ia: MarcaDaIa | null;
  /** Quantas palavras a busca por texto procurou. Nulo na busca por código. */
  palavras: number | null;
  deSaude: boolean;
  marcado: boolean;
  onMarcar: (marcado: boolean) => void;
  /** O que dá para fazer com a compra no ETP. Nulo quando ela não vira alternativa ou o processo não tem ETP. */
  noEtp: NoEtp | null;
  /** Na busca que liga contratações a uma alternativa (§199), no lugar da caixa de importar. */
  ligacao: { sigilo: boolean; ligada: boolean; isPending: boolean; onLigar: (aoTerminar: () => void) => void } | undefined;
}) {
  const linha = useRef<HTMLLIElement>(null);
  // Nulo com o orçamento sigiloso, na busca que liga contratações.
  const preco = ligacao?.sigilo ? null : formatPrecoUnitario(candidato.precoUnitario);
  const orgao = orgaoDoCandidato(candidato, palavras !== null);
  const etiqueta = ia ? etiquetaDaIa(ia) : null;
  // O que impede a importação não impede a ligação, e a faixa é por unidade: nenhum dos dois é dito ali.
  const impedimentos = ligacao ? [] : impedimentosDoCandidato(candidato);
  const marcas = ligacao ? candidato.marcas.filter((marca) => marca !== "UNIT_DIFFERS_FROM_ITEM") : candidato.marcas;
  const proximidade = etiquetaDaProximidade(candidato.proximidade);
  const parcial = palavras === null ? null : casamentoParcial(candidato, palavras);
  const aUnica = candidato.atas?.total === 1 ? candidato.atas.lista[0] : undefined;
  return (
    <li
      ref={linha}
      tabIndex={ligacao ? -1 : undefined}
      className={ligacao ? "flex flex-wrap items-start gap-3" : "flex items-start gap-3"}
    >
      {!ligacao && (
        <Checkbox
          checked={marcado}
          disabled={!selecionavel(candidato)}
          onChange={onMarcar}
          className="mt-0.5"
          ariaLabel={`Marcar o preço de ${preco} de ${orgao}`}
        />
      )}
      <div className={ligacao ? "min-w-0 flex-1 basis-64" : "min-w-0 flex-1"}>
        <div className="flex flex-wrap items-center gap-2">
          {preco && <span className="font-mono text-sm font-semibold text-petroleum">{preco}</span>}
          <span className="text-sm text-text-1">por {candidato.unidadeDaFonte ?? "unidade não informada"}</span>
          {etiquetasDasAtas(candidato).map((etiqueta) => (
            <Tag key={etiqueta} tone="info">
              {etiqueta}
            </Tag>
          ))}
          {noEtp?.jaE && <Tag tone="success">Já é Alternativa</Tag>}
          {proximidade && <Tag tone="info">{proximidade}</Tag>}
          {parcial && <Tag tone="neutral">{parcial}</Tag>}
          {etiqueta && <Tag tone={etiqueta.tom}>{etiqueta.texto}</Tag>}
          {impedimentos.map((impedimento) => (
            <Tag key={impedimento} tone="neutral">
              {impedimento}
            </Tag>
          ))}
          {marcasDoCandidato({ marcas }).map((marca) => (
            <Tag key={marca} tone="warning">
              {marca}
            </Tag>
          ))}
        </div>
        <p className="m-0 mt-0.5 text-xs text-text-3">
          {orgao} · {deSaude ? "compra" : "resultado"} em {formatData(candidato.dataDoResultado)}
          {candidato.fornecedor ? ` · ${candidato.fornecedor}` : ""}
          {candidato.marca ? ` · marca ${candidato.marca}` : ""}
          {/* Só quando o resultado se afasta dele: nos demais o número não ajuda a decidir. */}
          {preco && candidato.estimado !== undefined && candidato.marcas.includes("PRICE_FAR_FROM_ESTIMATE")
            ? ` · estimado na compra: ${formatPrecoUnitario(candidato.estimado)}`
            : ""}
          {candidato.link && (
            <>
              {" · "}
              <a
                className="font-semibold underline"
                href={candidato.link}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Ver a compra de ${orgao} (abre em outra aba)`}
              >
                Ver a compra
              </a>
            </>
          )}
          {aUnica?.link && (
            <>
              {" · "}
              <LinkDaAta ata={aUnica} />
            </>
          )}
        </p>
        {(candidato.detalhe ?? candidato.descricao) && (
          <p className="m-0 mt-0.5 line-clamp-2 text-xs text-text-muted">{candidato.detalhe ?? candidato.descricao}</p>
        )}
        {ia?.nota && <p className="m-0 mt-0.5 text-xs text-text-3">{origemDaMarca(ia)}: {ia.nota}</p>}
        {ia?.falta && <p className="m-0 mt-0.5 text-xs text-text-3">Falta: {ia.falta}</p>}
        {noEtp && (!noEtp.jaE || noEtp.faltaAAta) && (
          <AlternativaDaCompra orgao={orgao} compra={candidato.compra} atas={candidato.atas} noEtp={noEtp} />
        )}
      </div>
      {ligacao &&
        (ligacao.ligada ? (
          <Tag tone="success">Já Ligada</Tag>
        ) : (
          <Button
            size="sm"
            variant="secondary"
            disabled={ligacao.isPending}
            // O botão dá lugar à etiqueta: o foco fica na linha.
            onClick={() => ligacao.onLigar(() => linha.current?.focus())}
          >
            Ligar{" "}
            <span className="sr-only">
              {/* Sem o preço, a descrição separa duas compras do mesmo órgão. */}
              {preco ? `a contratação de ${preco} de ${orgao}` : `a contratação de ${orgao}: ${candidato.descricao}`}
            </span>
          </Button>
        ))}
    </li>
  );
}

function LinkDaAta({ ata }: { ata: Pick<AtaVigente, "rotulo" | "link"> }) {
  if (!ata.link) return null;
  return (
    <a
      className="text-xs font-semibold underline"
      href={ata.link}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`Ver a Ata ${ata.rotulo} (abre em outra aba)`}
    >
      Ver a Ata
    </a>
  );
}

/**
 * A compra que vai para as alternativas do ETP (§182). O PNCP não diz em qual Ata está o item: com mais de uma, a
 * tela pergunta, e "Ainda não sei" também vale. A que não veio na lista é informada pelo número.
 */
function AlternativaDaCompra({
  orgao,
  compra,
  atas,
  noEtp,
}: {
  orgao: string;
  compra: string | null;
  atas: AtasDaCompra | undefined;
  noEtp: NoEtp;
}) {
  const [perguntando, setPerguntando] = useState(false);
  const [escolhida, setEscolhida] = useState("");
  const [numero, setNumero] = useState("");
  const oQueFalta = useId();
  const peloNumero = escolhida === OUTRA_ATA;
  const ata = peloNumero ? ataPeloNumero(compra, numero) : atas?.lista.find((uma) => uma.controle === escolhida);
  const semNumero = peloNumero && !ata;

  if (atas && perguntando) {
    return (
      <div className="mt-2 flex flex-col gap-2 rounded-lg bg-ice p-3">
        <FormField
          label="Qual Ata?"
          hint={
            atas.total > atas.lista.length
              ? `Aqui estão ${atas.lista.length} das ${atas.total}. Se a do item não está, escolha "Outra, pelo número".`
              : "A que tem o item. Confira no PNCP."
          }
        >
          <Dropdown value={escolhida} onChange={setEscolhida} ariaLabel="Qual Ata?" options={opcoesDeAta(atas)} />
        </FormField>
        {peloNumero && (
          <FormField label="Número da Ata na Compra" hint="Os últimos números do código da Ata no PNCP. Confira no link.">
            <Input
              value={numero}
              onChange={(e) => setNumero(e.target.value.replace(/\D/g, "").slice(0, 6))}
              inputMode="numeric"
              placeholder="Ex: 25"
              ariaLabel="Número da Ata na Compra"
            />
          </FormField>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            disabled={noEtp.isPending || semNumero}
            ariaDescribedBy={oQueFalta}
            onClick={() => noEtp.onUsar(ata?.controle ?? null, () => setPerguntando(false))}
          >
            {noEtp.isPending ? "Conferindo no PNCP..." : "Confirmar"}
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setPerguntando(false)}>
            Cancelar
          </Button>
          {ata && <LinkDaAta ata={ata} />}
          <p id={oQueFalta} className={semNumero ? "m-0 text-xs text-text-muted" : "sr-only"}>
            {semNumero ? "Informe o número da Ata na compra." : "Tudo certo para confirmar."}
          </p>
        </div>
      </div>
    );
  }
  const pergunta = atas !== undefined && (atas.total > 1 || noEtp.jaE);
  return (
    <div className="mt-2">
      <Button
        size="sm"
        variant="secondary"
        disabled={noEtp.isPending}
        onClick={() => (pergunta ? setPerguntando(true) : noEtp.onUsar(null))}
      >
        {noEtp.jaE ? "Informar a Ata" : "Usar como Alternativa"} <span className="sr-only">a compra de {orgao}</span>
      </Button>
    </div>
  );
}
