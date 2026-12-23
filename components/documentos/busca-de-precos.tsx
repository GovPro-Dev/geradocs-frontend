"use client";

import { useEffect, useId, useRef, useState } from "react";

import { Button, Checkbox, Dropdown, FormField, InfoBanner, Input, Tag } from "@/components/ui";
import { IconSearch } from "@/components/ui/icons";
import { InlineSpinner } from "@/components/shared/estados";
import { Lista } from "@/components/shared/lista";
import { useToast } from "@/components/shared/providers";
import {
  LOTE_DA_TRIAGEM,
  type BuscaDePrecos as Busca,
  type CandidatoDePreco,
  type EsferaDoOrgao,
  type FiltrosDaBusca,
  type MarcaDaIa,
  type ResultadoDaImportacao,
  type TipoDoCatalogo,
} from "@/lib/api/busca-de-precos-client";
import {
  useBuscaDePrecos,
  useColetasDoProcesso,
  useConsolidacaoDaDemanda,
  useImportarPrecos,
  useSugestoesDeCodigo,
  useTriarPrecos,
} from "@/lib/api/hooks";
import {
  codigoInicial,
  codigoValido,
  ESFERAS_DA_BUSCA,
  etiquetaDaIa,
  contagemDaBusca,
  impedimentoDaImportacao,
  impedimentosDoCandidato,
  janelaDoPeriodo,
  marcasDoCandidato,
  pedeEquivalencia,
  pendentesDeTriagem,
  PERIODOS_DA_BUSCA,
  resumoDaImportacao,
  selecionavel,
  TIPOS_DO_CATALOGO,
  UFS_DA_BUSCA,
  unidadesADeclarar,
  usoDoCodigo,
} from "@/lib/dominio/busca-de-precos";
import { fraseDoErro } from "@/lib/dominio/pesquisa-de-precos";
import { dataBrasiliaISO, formatBRL, formatData } from "@/lib/format";

/** Quantos candidatos entram na tela por vez: é também o lote que vai à IA. */
const PASSO = LOTE_DA_TRIAGEM;
/** Quantas sugestões de código aparecem antes de "Mostrar todas". */
const SUGESTOES_A_VISTA = 5;

const IA_SEM_RESPOSTA = "A IA não respondeu agora. A busca segue sem as marcas.";

/**
 * A busca de preços em base pública, dentro de Preços Coletados (§170).
 *
 * <p>O servidor escolhe o item, o código do catálogo e os filtros, vê os candidatos com as marcas do
 * servidor da API e da IA e importa os que marcar, sem digitar preço. O código não é gravado no item: a
 * cotação não altera a demanda. A marca da IA é sugestão e nunca impede a importação; sem IA, ou com o
 * limite da entidade esgotado, a busca segue sem as marcas.
 */
export function BuscaDePrecos({ processoId, onFechar }: { processoId: string; onFechar: () => void }) {
  const consolidacao = useConsolidacaoDaDemanda(processoId);
  const coletas = useColetasDoProcesso(processoId);
  const itens = consolidacao.data?.itens ?? [];

  const [itemEscolhido, setItemEscolhido] = useState("");
  // Com um item só não há o que escolher.
  const itemId = itemEscolhido || (itens.length === 1 ? (itens[0]?.id ?? "") : "");
  const item = itens.find((candidato) => candidato.id === itemId);
  const proposto = item ? codigoInicial(item, coletas.data ?? []) : null;

  // Nulo enquanto ninguém mexeu: vale o código proposto para o item.
  const [codigoDigitado, setCodigoDigitado] = useState<string | null>(null);
  const [tipoEscolhido, setTipoEscolhido] = useState<TipoDoCatalogo | "" | null>(null);
  const codigo = codigoDigitado ?? proposto?.codigo ?? "";
  const tipo = tipoEscolhido ?? proposto?.tipo ?? "";

  const [abriuSugestoes, setAbriuSugestoes] = useState(false);
  const [textoDigitado, setTextoDigitado] = useState("");
  const [textoProcurado, setTextoProcurado] = useState("");
  // Sem código proposto as sugestões já vêm; com ele, só quando a pessoa pede para trocar.
  const comSugestoes = item !== undefined && (abriuSugestoes || (proposto === null && codigoDigitado === null));
  const sugestoes = useSugestoesDeCodigo(processoId, itemId, textoProcurado, comSugestoes);
  const [todasAsSugestoes, setTodasAsSugestoes] = useState(false);

  const [uf, setUf] = useState("");
  const [periodo, setPeriodo] = useState("12");
  const [esfera, setEsfera] = useState("");

  const [pedido, setPedido] = useState<{ itemId: string; filtros: FiltrosDaBusca; vez: number } | null>(null);
  const busca = useBuscaDePrecos(processoId, pedido?.itemId ?? "", pedido?.filtros ?? null, pedido?.vez ?? 0);

  const oQueFalta = useId();
  const impedimento = consolidacao.isError
    ? "Não foi possível carregar os itens do processo. Recarregue a página."
    : consolidacao.isLoading
      ? "Carregando os itens do processo..."
      : itens.length === 0
        ? "O processo ainda não tem itens na Demanda Consolidada."
        : !item
          ? "Escolha o item a pesquisar."
          : !codigoValido(codigo)
            ? "Informe o código do catálogo, ou escolha uma das sugestões."
            : null;

  const trocarDeItem = (id: string) => {
    setItemEscolhido(id);
    setCodigoDigitado(null);
    setTipoEscolhido(null);
    setAbriuSugestoes(false);
    setTextoDigitado("");
    setTextoProcurado("");
    setTodasAsSugestoes(false);
    setPedido(null);
  };

  const buscar = () => {
    setPedido((anterior) => ({
      itemId,
      filtros: {
        codigo: codigo.trim(),
        ...(tipo ? { tipo } : {}),
        ...janelaDoPeriodo(periodo, dataBrasiliaISO()),
        ...(uf ? { uf } : {}),
        ...(esfera ? { esfera: esfera as EsferaDoOrgao } : {}),
      },
      vez: (anterior?.vez ?? 0) + 1,
    }));
  };

  const listadas = sugestoes.data?.itens ?? [];
  const sugestoesAVista = todasAsSugestoes ? listadas : listadas.slice(0, SUGESTOES_A_VISTA);

  return (
    <section
      aria-label="Buscar Preços em Base Pública"
      className="flex flex-col gap-3.5 rounded-lg border border-royal bg-surface p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h4 className="m-0 font-display text-sm font-bold text-text-1">Buscar Preços em Base Pública</h4>
          <p className="m-0 mt-0.5 text-xs text-text-3">
            Compras.gov.br, pelo código do catálogo. O preço entra com a origem e a cópia do registro.
          </p>
        </div>
        <Button size="sm" variant="secondary" onClick={onFechar}>
          Fechar
        </Button>
      </div>

      <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2">
        <FormField label="Item Pesquisado" required>
          <Dropdown
            value={itemId}
            onChange={trocarDeItem}
            ariaLabel="Item Pesquisado"
            placeholder="Selecione o item..."
            options={itens.map((i) => ({ value: i.id, label: `${i.descricao} · ${i.unidade}` }))}
          />
        </FormField>
        <div className="grid grid-cols-2 items-start gap-3">
          <FormField label="Código do Catálogo" required hint="CATMAT ou CATSER, só dígitos.">
            <Input
              value={codigo}
              onChange={(e) => setCodigoDigitado(e.target.value.replace(/\D/g, "").slice(0, 9))}
              inputMode="numeric"
              placeholder="Ex: 461819"
              ariaLabel="Código do Catálogo"
              disabled={!item}
            />
          </FormField>
          <FormField label="Tipo do Código">
            <Dropdown
              value={tipo}
              onChange={(valor) => setTipoEscolhido(valor as TipoDoCatalogo | "")}
              ariaLabel="Tipo do Código"
              options={[{ value: "", label: "Material ou serviço" }, ...TIPOS_DO_CATALOGO]}
            />
          </FormField>
        </div>
      </div>

      {item && !comSugestoes && (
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
              {sugestoes.data.usoPendente && (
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
                        {sugestao.tipo === "SERVICE" ? "Serviço" : "Material"} · {usoDoCodigo(sugestao.precos)}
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

      <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-3">
        <FormField label="UF do Órgão Comprador">
          <Dropdown value={uf} onChange={setUf} ariaLabel="UF do Órgão Comprador" options={UFS_DA_BUSCA} />
        </FormField>
        <FormField label="Período">
          <Dropdown value={periodo} onChange={setPeriodo} ariaLabel="Período" options={[...PERIODOS_DA_BUSCA]} />
        </FormField>
        <FormField label="Esfera">
          <Dropdown value={esfera} onChange={setEsfera} ariaLabel="Esfera" options={[...ESFERAS_DA_BUSCA]} />
        </FormField>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          icon={<IconSearch size={13} />}
          disabled={impedimento !== null || busca.isFetching}
          ariaDescribedBy={oQueFalta}
          onClick={buscar}
        >
          {busca.isFetching ? "Buscando..." : "Buscar"}
        </Button>
        <p id={oQueFalta} className={impedimento ? "m-0 text-xs text-text-muted" : "sr-only"}>
          {impedimento ?? "Tudo certo para buscar."}
        </p>
      </div>

      {pedido && busca.isPending && <InlineSpinner label="Consultando a base pública..." />}
      {pedido && busca.isError && (
        <p className="m-0 text-sm text-danger">{fraseDoErro("Não foi possível buscar os preços.", busca.error)}</p>
      )}
      {pedido && busca.isSuccess && (
        <ResultadoDaBusca key={pedido.vez} processoId={processoId} itemId={pedido.itemId} busca={busca.data} />
      )}
    </section>
  );
}

/**
 * Os candidatos de uma busca: as marcas, a escolha e a importação.
 *
 * <p>Cada busca monta este painel de novo (a chave é a vez da busca): a escolha, as marcas da IA e o
 * resultado da importação são daquela busca, e não passam para a seguinte.
 */
function ResultadoDaBusca({ processoId, itemId, busca }: { processoId: string; itemId: string; busca: Busca }) {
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

  const candidatos = busca.candidatos.slice(0, aVista);
  const { consulta, triagemDisponivel } = busca;

  /*
    As marcas da IA vêm depois dos candidatos, um lote por vez: a busca nunca espera a IA. A IA que não
    responde, ou o limite da entidade esgotado, para os pedidos desta busca e deixa a frase na tela.
  */
  useEffect(() => {
    if (!consulta || !triagemDisponivel || triando || parada.current) return;
    const registros = pendentesDeTriagem(candidatos, vereditos, pedidos.current, LOTE_DA_TRIAGEM);
    if (registros.length === 0) return;
    registros.forEach((registro) => pedidos.current.add(registro));
    // A resposta vem pela promessa, e não pelo observador da tela (ver `useTriarPrecos`).
    void triar({ itemId, consulta, registros }).then(
      (triagem) => {
        setVereditos((atuais) => ({ ...atuais, ...triagem.vereditos }));
        if (triagem.estado !== "DONE") {
          parada.current = true;
          setAvisoDaIa(triagem.mensagem ?? IA_SEM_RESPOSTA);
        }
      },
      () => {
        parada.current = true;
        setAvisoDaIa(IA_SEM_RESPOSTA);
      },
    );
    // `candidatos` é o recorte de `busca.candidatos` até `aVista`: as duas dependências o cobrem.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [consulta, triagemDisponivel, triando, busca.candidatos, aVista, vereditos, itemId, triar]);

  const escolhidos = busca.candidatos.filter((candidato) => marcados.has(candidato.registro));
  const unidades = unidadesADeclarar(escolhidos);
  const impedimento = consulta ? impedimentoDaImportacao(escolhidos, declarou) : "Busque de novo para importar.";
  const oQueFalta = useId();
  const marcaveis = candidatos.filter(selecionavel);
  const todosMarcados = marcaveis.length > 0 && marcaveis.every((candidato) => marcados.has(candidato.registro));

  const marcar = (registro: string, marcado: boolean) =>
    setMarcados((atuais) => {
      const novos = new Set(atuais);
      if (marcado) novos.add(registro);
      else novos.delete(registro);
      return novos;
    });

  const importarOsMarcados = () => {
    if (!consulta) return;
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

  const contagem = contagemDaBusca(
    busca.total,
    busca.fontes.map((fonte) => fonte.estado),
  );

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

      <p className="m-0 text-sm text-text-3">
        Código <span className="font-mono font-semibold text-text-1">{busca.catalogo.codigo}</span>
        {busca.catalogo.nome ? ` · ${busca.catalogo.nome}` : ""}
        {contagem ? ` · ${contagem}` : "."}
        {busca.total > busca.candidatos.length &&
          ` A tela traz os ${busca.candidatos.length} mais recentes: restrinja por UF, esfera ou período.`}
      </p>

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
        busca.fontes.every((fonte) => fonte.estado === "ANSWERED") && (
          <p className="m-0 rounded-lg border border-dashed border-border bg-surface px-3.5 py-3 text-sm text-text-muted">
            Nenhum preço para este código com estes filtros. Troque o código, o período ou a UF.
          </p>
        )
      ) : (
        <>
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

          <Lista dentro rotulo="Preços Encontrados">
            {candidatos.map((candidato) => (
              <LinhaDoCandidato
                key={candidato.registro}
                candidato={candidato}
                ia={candidato.ia ?? vereditos[candidato.registro] ?? null}
                marcado={marcados.has(candidato.registro)}
                onMarcar={(marcado) => marcar(candidato.registro, marcado)}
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

          {unidades.length > 0 && (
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
        </>
      )}
    </div>
  );
}

function LinhaDoCandidato({
  candidato,
  ia,
  marcado,
  onMarcar,
}: {
  candidato: CandidatoDePreco;
  ia: MarcaDaIa | null;
  marcado: boolean;
  onMarcar: (marcado: boolean) => void;
}) {
  const preco = formatBRL(candidato.precoUnitario);
  const orgao = candidato.orgao ? `${candidato.orgao}${candidato.uf ? ` (${candidato.uf})` : ""}` : "Órgão não informado";
  const etiqueta = ia ? etiquetaDaIa(ia) : null;
  const impedimentos = impedimentosDoCandidato(candidato);
  return (
    <li className="flex items-start gap-3">
      <Checkbox
        checked={marcado}
        disabled={!selecionavel(candidato)}
        onChange={onMarcar}
        className="mt-0.5"
        ariaLabel={`Marcar o preço de ${preco} de ${orgao}`}
      />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-sm font-semibold text-petroleum">{preco}</span>
          <span className="text-sm text-text-1">por {candidato.unidadeDaFonte ?? "unidade não informada"}</span>
          {etiqueta && <Tag tone={etiqueta.tom}>{etiqueta.texto}</Tag>}
          {impedimentos.map((impedimento) => (
            <Tag key={impedimento} tone="neutral">
              {impedimento}
            </Tag>
          ))}
          {marcasDoCandidato(candidato).map((marca) => (
            <Tag key={marca} tone="warning">
              {marca}
            </Tag>
          ))}
        </div>
        <p className="m-0 mt-0.5 text-xs text-text-3">
          {orgao} · resultado em {formatData(candidato.dataDoResultado)}
          {candidato.fornecedor ? ` · ${candidato.fornecedor}` : ""}
          {candidato.marca ? ` · marca ${candidato.marca}` : ""}
        </p>
        {(candidato.detalhe ?? candidato.descricao) && (
          <p className="m-0 mt-0.5 line-clamp-2 text-xs text-text-muted">{candidato.detalhe ?? candidato.descricao}</p>
        )}
        {ia?.nota && <p className="m-0 mt-0.5 text-xs text-text-3">IA: {ia.nota}</p>}
      </div>
    </li>
  );
}
