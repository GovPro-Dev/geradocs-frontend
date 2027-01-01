"use client";

import { coletaAntiga, dataQueConta, problemaDaColeta } from "@/lib/dominio/coleta-de-preco";
import Link from "next/link";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";

import {
  Button,
  DateInput,
  DateTimeInput,
  Dropdown,
  FormField,
  InfoBanner,
  Input,
  MoneyInput,
  SectionBlock,
  Tag,
  Textarea,
} from "@/components/ui";
import { IconPlus, IconSearch } from "@/components/ui/icons";
import { BuscaDePrecos } from "@/components/documentos/busca-de-precos";
import { useChegada, useDestinoDaPesquisa, useIrAoPedido } from "@/components/documentos/atalhos-da-pesquisa";
import { BuscasRealizadas } from "@/components/documentos/buscas-realizadas";
import { CopiaDoRegistro } from "@/components/documentos/copia-do-registro";
import { RetiradaDoPreco } from "@/components/documentos/retirada-do-preco";
import { AchadosDaPesquisa, NormaDoProcesso } from "@/components/documentos/conferencia-da-pesquisa";
import { CaminhosDaSecao, dadosDoProcesso } from "@/components/documentos/caminhos-da-secao";
import { CampoDaSecao } from "@/components/documentos/campo-da-secao";
import { CamposDaFontePublicada } from "@/components/documentos/fonte-publicada";
import { TetoDaCmed } from "@/components/documentos/teto-da-cmed";
import { DocumentoDaColeta } from "@/components/documentos/documento-da-coleta";
import { PesquisaDireta } from "@/components/documentos/pesquisa-direta";
import { AvisoDaMemoria, EstimativaDoProcesso } from "@/components/documentos/estimativa-do-processo";
import { Lista } from "@/components/shared/lista";
import { BuscaNaLista, useListaCurta, VerTodos } from "@/components/shared/lista-curta";
import { LinhaRecolhivel, MUITOS_ITENS } from "@/components/shared/linha-recolhivel";
import { MenuDeOpcoes } from "@/components/shared/menu-de-opcoes";
import { CampoDeFonteDePreco } from "@/components/shared/campo-de-fonte-de-preco";
import { InlineSpinner } from "@/components/shared/estados";
import { MAXIMO_DO_MOTIVO } from "@/components/shared/motivo-opcional";
import { ValorPreliminar } from "@/components/shared/valor-preliminar";
import { useToast } from "@/components/shared/providers";
import { RascunhoRecuperado } from "@/components/shared/rascunho-recuperado";
import { useSomenteLeitura } from "@/components/shared/somente-leitura";
import { AvisoDoProcessoEncerrado } from "@/components/processos/aviso-do-processo-encerrado";
import {
  useAtualizarColeta,
  useColetasDoProcesso,
  useConferenciaDaPesquisa,
  useConsolidacaoDaDemanda,
  useDeclararIndiceDeAtualizacao,
  useDesconsiderarColeta,
  usePedidosDeCotacao,
  usePrecoDeReferencia,
  useReconferirOrigem,
  useReconsiderarColeta,
  useRegistrarColeta,
  useProcesso,
} from "@/lib/api/hooks";
import {
  INDICES_DE_ATUALIZACAO,
  type AtualizacaoDaReferencia,
  type ColetaDePreco,
  type DadosDaColeta,
  type IndiceDeAtualizacao,
  type OrigemDaColeta,
  type PrecoDeReferencia,
  type TipoDaFonte,
} from "@/lib/api/procurement-client";
import {
  REGRAS_DA_ANALISE,
  REGRAS_DAS_COLETAS,
  REGRAS_DAS_FONTES,
  REGRAS_DO_PRECO_DE_REFERENCIA,
} from "@/lib/dominio/conferencia-da-pesquisa";
import {
  ajusteDaUnidade,
  avisoDoAjusteDaUnidade,
  ehPrioritaria,
  fontesConsultadas,
  fornecedoresIdentificados,
  fraseDaAtualizacao,
  fraseDoErro,
  INCISO_DO_TIPO,
  metodoDeclarado,
  PENDENCIA_DO_ITEM,
  porItem,
  ROTULO_DO_METODO,
  SEM_ITENS_NOS_DFDS,
  SUBSTITUIDO_NA_SOLUCAO,
  textoDaAnaliseCritica,
  textoDasFontes,
  textoDaSerie,
  textoDoPrecoDeReferencia,
  usouFontePrioritaria,
} from "@/lib/dominio/pesquisa-de-precos";
import {
  itensDaLista,
  type ItemDaLista,
  pendentesPrimeiro,
  resumoDoItem,
  situacaoDoItem,
  type SituacaoDoItem,
} from "@/lib/dominio/itens-da-pesquisa";
import { itensSubstituidos } from "@/lib/dominio/itens-da-solucao";
import {
  FONTE_EM_BRANCO,
  type FormularioDaFonte,
  fonteDaLista,
  fonteDoFormulario,
  formularioDaFonte,
  problemaDaFontePublicada,
  tiposDaFonte,
  valeAHoraDoAcesso,
} from "@/lib/dominio/fonte-publicada";
import { problemaNaDataDigitada, problemaNaDataHoraDigitada } from "@/lib/calendario";
import {
  dataBrasiliaISO,
  dataHoraBrasiliaISO,
  deCampoDataHora,
  formatBRL,
  formatData,
  formatDataHora,
  formatNumeroBR,
  formatPercentualBR,
  formatPrecoUnitario,
  paraCampoDataHora,
  parseValorBR,
  SEM_VALOR,
} from "@/lib/format";
import type { Reconferencia } from "@/lib/api/busca-de-precos-client";
import { useDevolverOFoco } from "@/lib/navegador/devolver-o-foco";
import { focoNaRolagem } from "@/lib/navegador/foco-na-rolagem";
import { useAbrirComRascunho, useAbrirOQueTemRascunho, useRascunhoLocal } from "@/lib/navegador/rascunho-local";
import { ANCORA_DA_DEMANDA, rotaDoBlocoDoProcesso } from "@/lib/documentos/rotas";
import type { Processo, SecaoDocumento } from "@/lib/types";

/** A etiqueta do parâmetro da fonte: o tipo vem classificado do servidor da API (§166). */
function etiquetaDoTipo(tipo: TipoDaFonte): { tom: "success" | "info"; rotulo: string } {
  const inciso = INCISO_DO_TIPO[tipo];
  if (inciso == null) return { tom: "info", rotulo: "Outra fonte" };
  return ehPrioritaria(tipo)
    ? { tom: "success", rotulo: `Parâmetro prioritário · Art. 23, § 1º, ${inciso}` }
    : { tom: "info", rotulo: `Art. 23, § 1º, ${inciso}` };
}

/** As duas consultas da Cotação em erro: a frase de cada uma, com a mensagem do erro em seguida (`fraseDoErro`). */
const PRECOS_NAO_LISTADOS = "Não foi possível listar os preços coletados.";
const CALCULO_NAO_FEITO = "Não foi possível calcular o preço de referência.";

interface PropsDoPainel {
  secao: SecaoDocumento;
  processoId: string;
  rascunho: string;
  setRascunho: (v: string) => void;
  gerando: boolean;
  onGerarComIa: () => void;
}

/**
 * Fornecedores e Fontes Consultadas — Cotação, Art. 23, § 1º.
 *
 * <p>A seção era folha em branco enquanto a pesquisa não tinha onde existir.
 * Agora ela lê a série coletada e diz quais fontes foram efetivamente usadas —
 * e avisa quando nenhuma delas é um dos parâmetros prioritários: a justificativa vale para o órgão
 * cujo regulamento os preferir, porque o Art. 5º, § 1º da IN, que a pede, é federal.
 */
export function PainelDasFontes(props: PropsDoPainel) {
  const coletas = useColetasDoProcesso(props.processoId);
  // A conferência do servidor (§172): com ela, a justificativa é pedida item a item, pela norma do processo.
  const conferencia = useConferenciaDaPesquisa(props.processoId);
  // Lida ao desenhar, e não só no clique: é o que faz o painel redesenhar quando uma justificativa é gravada.
  const conferida = conferencia.isSuccess ? conferencia.data : undefined;
  const processo = useProcesso(props.processoId);
  // Os pedidos de cotação (§174): os enviados entram no texto das fontes.
  const pedidos = usePedidosDeCotacao(props.processoId);

  if (coletas.isPending) {
    return (
      <SectionBlock hint={props.secao.hint ?? ""}>
        <InlineSpinner label="Consultando os preços coletados..." />
      </SectionBlock>
    );
  }

  // A consulta em erro não é pesquisa vazia: a seção diz o erro, e não manda registrar preço.
  const serie = coletas.isError ? [] : coletas.data;
  const fontes = fontesConsultadas(serie);
  const fornecedores = fornecedoresIdentificados(serie);
  const usouPrioritaria = usouFontePrioritaria(serie);
  const tipoDe = (fonte: string) => serie.find((c) => c.fonte.trim() === fonte)?.tipoDaFonte ?? "outra";

  return (
    <SectionBlock hint={props.secao.hint ?? ""}>
      <div className="flex flex-col gap-3.5">
        {/* Antes da lista: com dezenas de preços ela empurraria o quadro para longe. */}
        <PesquisaDireta processoId={props.processoId} somenteLeitura={processo.data?.encerradoEm != null} />
        {coletas.isError ? (
          <p className="m-0 text-sm text-danger">{fraseDoErro(PRECOS_NAO_LISTADOS, coletas.error)}</p>
        ) : serie.length === 0 ? (
          <InfoBanner tone="info">
            Nenhum preço coletado. Registre-os em <strong>Preços Coletados</strong>.
          </InfoBanner>
        ) : (
          <>
            <Lista dentro>
              {fontes.map((fonte) => {
                const etiqueta = etiquetaDoTipo(tipoDe(fonte));
                return (
                  <li
                    key={fonte}
                    className="flex flex-wrap items-center gap-2 text-sm"
                  >
                    <span className="min-w-0 flex-1 text-text-1">{fonte}</span>
                    <Tag tone={etiqueta.tom}>{etiqueta.rotulo}</Tag>
                    <span className="text-xs text-text-muted">
                      {serie.filter((c) => c.fonte.trim() === fonte).length} preço(s)
                    </span>
                  </li>
                );
              })}
            </Lista>
            {conferida ? (
              <AchadosDaPesquisa
                processoId={props.processoId}
                regras={REGRAS_DAS_FONTES}
                somenteLeitura={processo.data?.encerradoEm != null}
              />
            ) : (
              !usouPrioritaria && (
                <InfoBanner tone="warning">
                  Nenhuma fonte dos incisos I e II do Art. 23, § 1º, Lei 14.133/21 foi usada (sistemas oficiais de
                  preços e contratações similares). Se o regulamento do órgão as preferir, justifique nesta seção.
                </InfoBanner>
              )
            )}
            {fornecedores.length > 0 && (
              <p className="m-0 text-sm text-text-3">Fornecedores identificados: {fornecedores.join("; ")}.</p>
            )}
          </>
        )}

        <CampoDaSecao
          texto={props.rascunho}
          onChange={props.setRascunho}
          rows={6}
          ariaLabel={props.secao.titulo}
          placeholder="Preencha o conteúdo desta seção..."
        />
        <CaminhosDaSecao
          gerando={props.gerando}
          onGerarComIa={props.onGerarComIa}
          texto={props.rascunho}
          setTexto={props.setRascunho}
          preenchimentos={
            // Com a conferência ou os pedidos em voo, ou sem os pedidos, o texto sairia incompleto: não é oferecido.
            serie.length > 0 && !conferencia.isFetching && pedidos.isSuccess && !pedidos.isFetching
              ? [
                  dadosDoProcesso("escreve a partir das fontes da pesquisa de preços.", () =>
                    textoDasFontes(serie, usouPrioritaria, conferida, pedidos.data),
                  ),
                ]
              : []
          }
        />
      </div>
    </SectionBlock>
  );
}

/**
 * Preços Coletados: Cotação, Art. 23, § 1º.
 *
 * <p>É aqui que a pesquisa acontece: uma linha por preço obtido, que é o que o
 * Art. 3º da IN chama de "série de preços coletados". As demais seções da
 * Cotação — fontes, análise crítica e preço de referência — leem desta série,
 * em vez de pedir que alguém redigite o mesmo número três vezes.
 *
 * <p>Com o processo encerrado a pesquisa não muda (§166): os botões saem, e o
 * aviso diz o caminho, que é reabrir quando o processo reabre.
 *
 * <p>A série curta e o preço que destoa da mediana são os que o servidor da API apontou no preço
 * de referência (§166): a tela não refaz a conta. Enquanto o cálculo carrega as etiquetas não
 * aparecem, e com ele em erro a seção diz que não pôde conferi-las.
 */
export function PainelDasColetas(props: PropsDoPainel) {
  const coletas = useColetasDoProcesso(props.processoId);
  const referencia = usePrecoDeReferencia(props.processoId);
  const conferencia = useConferenciaDaPesquisa(props.processoId);
  const consolidacao = useConsolidacaoDaDemanda(props.processoId);
  const irAoPedido = useIrAoPedido();
  const processo = useProcesso(props.processoId).data;
  const encerrado = processo?.encerradoEm != null;
  // O editor já diz no topo que o processo está encerrado (§183).
  const avisado = useSomenteLeitura();
  const [registrando, setRegistrando] = useState(false);
  // "Buscar em Todo o País" abre a busca com o item (§199). Fechada, ela não reabre sozinha.
  const atalho = useDestinoDaPesquisa("busca");
  const [buscando, setBuscando] = useState(atalho !== null);
  const [itemDaBusca, setItemDaBusca] = useState(atalho ? (atalho.itemId ?? "") : undefined);
  const [editando, setEditando] = useState<string | null>(null);
  const [pendentes, setPendentes] = useState<ReadonlySet<string> | null>(null);
  // O preço digitado e não gravado volta com o formulário aberto (§150).
  useAbrirComRascunho(chaveDaColeta(props.processoId), () => setRegistrando(true));
  useAbrirOQueTemRascunho(
    coletas.data,
    (coleta) => chaveDaColeta(props.processoId, coleta.id),
    (coleta) => setEditando(coleta.id),
  );

  if (coletas.isPending) {
    return (
      <SectionBlock hint={props.secao.hint ?? ""}>
        <InlineSpinner label="Consultando os preços coletados..." />
      </SectionBlock>
    );
  }
  if (coletas.isError) {
    return (
      <SectionBlock hint={props.secao.hint ?? ""}>
        <p className="m-0 text-sm text-danger">{PRECOS_NAO_LISTADOS}</p>
      </SectionBlock>
    );
  }

  const serie = coletas.data;
  // A releitura que falhou deixa o cálculo antigo no cache: a tela não o usa, diz o erro.
  const itens = porItem(serie, referencia.isSuccess ? referencia.data : undefined);
  const lista = itensDaLista(itens, consolidacao.data?.itensCotados ?? []);
  const muitos = lista.length > MUITOS_ITENS;
  // Sem o cálculo do servidor a tela não diz que o item está pronto.
  const conferido = referencia.isSuccess && !conferencia.isPending;
  const situacaoDe = (item: ItemDaLista) =>
    conferido || item.pesquisado === null ? situacaoDoItem(item, REGRAS_DAS_COLETAS, conferencia.data) : null;
  // A ordem é a de quando a tela abriu: o item que se resolve não sai do lugar.
  if (pendentes === null && (conferido || referencia.isError) && !consolidacao.isPending) {
    setPendentes(new Set(lista.filter((item) => situacaoDe(item)?.pendente).map(({ itemId }) => itemId)));
  }
  const quantosPendentes = lista.filter((item) => situacaoDe(item)?.pendente).length;
  const emOrdem = muitos && pendentes ? pendentesPrimeiro(lista, pendentes) : lista;

  return (
    <SectionBlock hint={props.secao.hint ?? ""}>
      <div className="flex flex-col gap-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm text-text-3">
            {serie.length} preço(s) obtido(s) em {itens.length} item(ns).
            {muitos && quantosPendentes > 0 && ` ${quantosPendentes} de ${lista.length} itens pendentes.`}
          </span>
          {!encerrado && (!registrando || !buscando) && (
            <div className="flex flex-wrap items-center gap-2">
              {/* A busca em base pública (§170): o preço entra sem ser digitado. Encerrado, a pesquisa não muda. */}
              {!buscando && (
                <Button
                  size="sm"
                  icon={<IconSearch size={13} />}
                  onClick={() => setBuscando(true)}
                >
                  Buscar Preços
                </Button>
              )}
              {!registrando && (
                <MenuDeOpcoes
                  rotulo="Mais Opções"
                  largo={false}
                  icone={<IconPlus size={13} strokeWidth={2.5} />}
                  lado="baixo"
                  alinhar="direita"
                  opcoes={[
                    {
                      chave: "registrar",
                      rotulo: "Registrar Preço",
                      descricao: "O que você já tem: proposta, site ou tabela",
                      onEscolher: () => setRegistrando(true),
                    },
                    ...(irAoPedido
                      ? [
                          {
                            chave: "pedido",
                            rotulo: "Pedir a Fornecedores",
                            descricao: "Prepara o pedido de cotação",
                            onEscolher: irAoPedido,
                          },
                        ]
                      : []),
                  ]}
                />
              )}
            </div>
          )}
        </div>

        {processo && encerrado && !avisado && (
          <AvisoDoProcessoEncerrado processo={processo} oQue="alterar a pesquisa de preços" />
        )}

        <AchadosDaPesquisa
          processoId={props.processoId}
          regras={REGRAS_DAS_COLETAS}
          somenteLeitura={encerrado}
          foraDe={muitos ? new Set(lista.map(({ itemId }) => itemId)) : undefined}
        />

        {referencia.isError && serie.length > 0 && (
          <p className="m-0 text-sm text-danger">
            {fraseDoErro("Não foi possível conferir a série curta e os preços destoantes.", referencia.error)}
          </p>
        )}

        {buscando && !encerrado && (
          <BuscaDePrecos
            processoId={props.processoId}
            itemInicial={itemDaBusca}
            onFechar={() => {
              setBuscando(false);
              setItemDaBusca(undefined);
            }}
          />
        )}

        {registrando && !encerrado && (
          <FormularioDaColeta
            processoId={props.processoId}
            onPronto={() => setRegistrando(false)}
            onCancelar={() => setRegistrando(false)}
          />
        )}

        {/* O vazio aparece sempre que o formulário não está na tela: encerrado, o rascunho não o abre. */}
        {serie.length === 0 && !(registrando && !encerrado) && (
          <p className="m-0 rounded-lg border border-dashed border-border bg-surface px-3.5 py-3 text-sm text-text-muted">
            Nenhum preço coletado.
          </p>
        )}
        {(() => {
          const linha = (item: ItemDaLista) => (
            <ItemDaPesquisa
              key={item.itemId}
              processoId={props.processoId}
              item={item}
              situacao={situacaoDe(item)}
              emLinha={muitos}
              encerrado={encerrado}
              editando={editando}
              onEditar={setEditando}
              comBusca={lista.length > 1}
            />
          );
          return muitos ? <Lista dentro rotulo="Itens da pesquisa">{emOrdem.map(linha)}</Lista> : emOrdem.map(linha);
        })()}

        <BuscasRealizadas processoId={props.processoId} />

        <CampoDaSecao
          texto={props.rascunho}
          onChange={props.setRascunho}
          rows={6}
          ariaLabel={props.secao.titulo}
          placeholder="Preencha o conteúdo desta seção..."
        />
        <CaminhosDaSecao
          gerando={props.gerando}
          onGerarComIa={props.onGerarComIa}
          texto={props.rascunho}
          setTexto={props.setRascunho}
          preenchimentos={
            serie.length > 0
              ? [dadosDoProcesso("escreve a partir da série de preços coletada.", () => textoDaSerie(itens))]
              : []
          }
        />
      </div>
    </SectionBlock>
  );
}

/**
 * Os preços de um item: é aonde o atalho do achado da conferência leva (§199).
 *
 * <p>Com poucos itens, tudo fica à vista. Com muitos, o item é uma linha com a situação dele, que abre ao clicar (§218):
 * o que ainda não tem preço já abre buscando.
 */
function ItemDaPesquisa({
  processoId,
  item: { itemId, item, pesquisado },
  situacao,
  emLinha,
  encerrado,
  editando,
  onEditar,
  comBusca,
}: {
  processoId: string;
  item: ItemDaLista;
  situacao: SituacaoDoItem | null;
  emLinha: boolean;
  encerrado: boolean;
  editando: string | null;
  onEditar: (coletaId: string | null) => void;
  /** Com um item só, o botão do topo já é o dele. */
  comBusca: boolean;
}) {
  const destino = useDestinoDaPesquisa("precos");
  const chegou = destino?.itemId === itemId;
  const quadro = useChegada<HTMLDivElement>(chegou ? destino : null);
  // Nulo enquanto ninguém mexeu: na linha, o item sem preço já abre buscando.
  const [buscou, setBuscou] = useState<boolean | null>(null);
  const buscando = !encerrado && (buscou ?? (emLinha && pesquisado === null));
  const coletas = pesquisado?.coletas ?? [];
  const etiqueta = situacao && (emLinha || situacao.pendente) && (
    <Tag tone={situacao.pendente ? "warning" : "success"}>{situacao.rotulo}</Tag>
  );

  const conteudo = (
    <>
      {emLinha && (
        <AchadosDaPesquisa processoId={processoId} regras={REGRAS_DAS_COLETAS} somenteLeitura={encerrado} doItem={itemId} />
      )}
      {comBusca && !encerrado && !buscando && (
        <div>
          <Button size="sm" variant="secondary" icon={<IconSearch size={13} />} onClick={() => setBuscou(true)}>
            Buscar Preços <span className="sr-only">de {item}</span>
          </Button>
        </div>
      )}
      {buscando && <BuscaDePrecos processoId={processoId} itemInicial={itemId} doItem onFechar={() => setBuscou(false)} />}
      {coletas.length > 0 && (
        <Lista dentro>
          {coletas.map((coleta) =>
            editando === coleta.id && !encerrado ? (
              <li key={coleta.id}>
                <FormularioDaColeta
                  processoId={processoId}
                  coleta={coleta}
                  onPronto={() => onEditar(null)}
                  onCancelar={() => onEditar(null)}
                />
              </li>
            ) : (
              <LinhaDaColeta
                key={coleta.id}
                processoId={processoId}
                coleta={coleta}
                paraExame={pesquisado?.paraExame.includes(coleta) === true}
                encerrado={encerrado}
                onEditar={() => onEditar(coleta.id)}
              />
            ),
          )}
        </Lista>
      )}
    </>
  );

  if (!emLinha) {
    return (
      <div ref={quadro} tabIndex={-1} role="group" aria-label={`Preços de ${item}`} className="flex flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <h4 className="m-0 font-display text-sm font-bold text-text-1">{item}</h4>
          {etiqueta}
        </div>
        {conteudo}
      </div>
    );
  }
  return (
    <li>
      <div ref={quadro} tabIndex={-1} role="group" aria-label={`Preços de ${item}`}>
        <LinhaRecolhivel
          titulo={item}
          resumo={resumoDoItem({ itemId, item, pesquisado })}
          etiqueta={etiqueta}
          abrir={chegou || (!encerrado && coletas.some(({ id }) => id === editando))}
        >
          <div className="flex flex-col gap-2.5">{conteudo}</div>
        </LinhaRecolhivel>
      </div>
    </li>
  );
}

const NOME_DA_BASE: Readonly<Record<string, string>> = {
  COMPRAS_GOV_PRICE_SEARCH: "Compras.gov.br",
  PNCP_INDEX: "PNCP",
  HEALTH_PRICE_BANK: "Banco de Preços em Saúde",
};

/**
 * De onde veio o preço importado de base pública (§169): a base, o órgão comprador, a data do resultado, o
 * link da compra e o estado da conferência que o servidor da API fez.
 */
function OrigemDoPreco({ origem }: { origem: OrigemDaColeta }) {
  const base = Object.hasOwn(NOME_DA_BASE, origem.base) ? NOME_DA_BASE[origem.base] : "Base pública";
  // O Banco de Preços em Saúde guarda a data da compra, e o endereço dele abre o registro, e não a contratação.
  const deSaude = origem.base === "HEALTH_PRICE_BANK";
  const orgao = origem.orgao ? `${origem.orgao}${origem.uf ? ` (${origem.uf})` : ""}` : null;
  return (
    <p className="m-0 mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-text-3">
      <span>
        {base}
        {orgao ? ` · ${orgao}` : ""}
        {` · ${deSaude ? "compra" : "resultado"} em ${formatData(origem.dataDoResultado)}`}
      </span>
      {origem.link && (
        <a
          className="font-semibold underline"
          href={origem.link}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`${deSaude ? "Ver o registro" : "Ver a compra"} (abre em outra aba)`}
        >
          {deSaude ? "Ver o registro" : "Ver a compra"}
        </a>
      )}
      {origem.conferencia === "CANCELLED" ? (
        <Tag tone="warning">{origem.situacao ?? "Resultado cancelado na fonte"}</Tag>
      ) : origem.conferida ? (
        <Tag tone="info">Conferida</Tag>
      ) : (
        <Tag tone="neutral">Não conferida</Tag>
      )}
      {origem.semSituacao && <span>Resultado confirmado. O PNCP não informou se a compra ainda vale: reconfira.</span>}
      {origem.ataEmVigor && <Tag tone="info">Ata em vigor na importação</Tag>}
      {!origem.precoConfere && <Tag tone="warning">Preço alterado depois da importação</Tag>}
    </p>
  );
}

/** O que dizer depois de Reconferir (§199). */
function avisoDaReconferencia({ semResposta, conferidaEm }: Reconferencia, antes: string | undefined): string {
  if (semResposta) return "A base não respondeu agora. Tente mais tarde.";
  // Com a data de antes, o servidor manteve a última resposta: a base não respondeu, e o preço segue sem valer.
  return conferidaEm !== null && conferidaEm === antes
    ? "A base não respondeu agora. Vale a última resposta dela."
    : "Conferência refeita.";
}

/** Onde o preço por registrar, ou a correção de um registrado, fica na aba (§150). */
const chaveDaColeta = (processoId: string, coletaId?: string) => `coleta:${processoId}:${coletaId ?? "nova"}`;

/**
 * Uma coleta na lista, com a marcação de exame quando ela destoa das demais.
 *
 * <p>O preço que não deve contar é <b>desconsiderado com o motivo</b>, e não apagado (§166):
 * o critério fica descrito no processo, como pede o Art. 6º, § 3º da IN SEGES/ME nº 65/2021 (federal), e apagar
 * levaria junto a prova de que o preço foi coletado. "Retirar" fica para o preço registrado
 * por engano.
 */
function LinhaDaColeta({
  processoId,
  coleta,
  paraExame,
  encerrado,
  onEditar,
}: {
  processoId: string;
  coleta: ColetaDePreco;
  paraExame: boolean;
  encerrado: boolean;
  onEditar: () => void;
}) {
  const [retirando, setRetirando] = useState(false);
  const [desconsiderando, setDesconsiderando] = useState(false);
  const [motivo, setMotivo] = useState("");
  const desconsiderar = useDesconsiderarColeta(processoId);
  const reconsiderar = useReconsiderarColeta(processoId);
  const reconferir = useReconferirOrigem(processoId);
  const showToast = useToast();
  const fora = coleta.desconsiderada;
  const preco = formatPrecoUnitario(parseValorBR(coleta.valorUnitario));
  // A conferência que a fonte não respondeu pode ser refeita (§170), e a da compra suspensa, que pode voltar a valer
  // (§183). O cancelado e o conferido não.
  const podeReconferir =
    coleta.origem !== undefined &&
    !coleta.origem.conferida &&
    (coleta.origem.conferencia !== "CANCELLED" || coleta.origem.situacao === "Compra suspensa");
  const aoFalhar = (padrao: string) => (erro: unknown) => showToast(erro instanceof Error ? erro.message : padrao);
  // O que falta para desconsiderar, lido pelo botão travado (guardrail 7).
  const faltaOMotivo = motivo.trim() === "";
  const oQueFalta = useId();
  /*
    O foco de quem usa o teclado: abrir o motivo tira o menu da linha, e fechar desmonta o
    campo. Sem conduzir, o foco caía no corpo da página nas duas vezes. Ao abrir ele vai ao campo do
    motivo; ao gravar ou cancelar, volta ao menu. Só volta se ficou sem dono: quem já saiu da linha
    enquanto o servidor gravava não é puxado de volta.
  */
  const campoDoMotivo = useRef<HTMLTextAreaElement>(null);
  const menuDaLinha = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (desconsiderando) campoDoMotivo.current?.focus();
  }, [desconsiderando]);
  useDevolverOFoco(desconsiderando || retirando, menuDaLinha);

  return (
    <li className="flex flex-col gap-2.5">
      <div>
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
            <span
              className={`font-mono text-sm font-semibold ${fora ? "text-text-muted line-through" : "text-petroleum"}`}
            >
              {preco}
            </span>
            <span className="text-sm text-text-1">{coleta.fonte}</span>
            {fora && <Tag tone="neutral">Desconsiderado no cálculo</Tag>}
            {!fora && paraExame && <Tag tone="warning">Destoa da mediana, examine</Tag>}
            {/* A Ata em vigor é contratação em execução: o prazo de um ano não conta (§182). */}
            {!coleta.origem?.ataEmVigor && coletaAntiga(dataQueConta(coleta)) && (
              <Tag tone="warning">{coleta.origem ? "Resultado há mais de um ano" : "Coletado há mais de um ano"}</Tag>
            )}
          </div>
          {!encerrado && !desconsiderando && !retirando && (
            // O invólucro não tem caixa (contents): só marca o botão que recebe o foco de volta.
            <span ref={menuDaLinha} className="contents">
              <MenuDeOpcoes
                rotulo={reconsiderar.isPending ? "Reconsiderando..." : "Opções"}
                de={`do preço de ${preco}, ${coleta.fonte}`}
                largo={false}
                lado="baixo"
                alinhar="direita"
                disabled={reconsiderar.isPending || reconferir.isPending}
                opcoes={[
                  // O preço importado é o do registro copiado da base: sai do cálculo ou da pesquisa, e não é corrigido.
                  ...(coleta.origem
                    ? []
                    : [{ chave: "corrigir", rotulo: "Corrigir", descricao: "Muda o que foi digitado", onEscolher: onEditar }]),
                  fora
                    ? {
                        chave: "reconsiderar",
                        rotulo: "Reconsiderar",
                        descricao: "O preço volta ao cálculo",
                        onEscolher: () =>
                          reconsiderar.mutate(coleta.id, {
                            onSuccess: () => showToast("Preço de volta ao cálculo."),
                            onError: aoFalhar("Não foi possível reconsiderar o preço."),
                          }),
                      }
                    : {
                        chave: "desconsiderar",
                        rotulo: "Desconsiderar",
                        descricao: "Fica na pesquisa, fora do cálculo, com o motivo",
                        onEscolher: () => setDesconsiderando(true),
                      },
                  {
                    chave: "retirar",
                    rotulo: "Retirar",
                    descricao: "Para o preço registrado por engano",
                    onEscolher: () => setRetirando(true),
                  },
                ]}
              />
            </span>
          )}
        </div>
        <p className="m-0 mt-0.5 text-xs text-text-3">
          {valeAHoraDoAcesso(coleta.referencia) ? formatDataHora(coleta.coletadoEm) : formatData(coleta.coletadoEm)}
          {coleta.fornecedor ? ` · ${coleta.fornecedor}` : ""}
          {coleta.documentoDoFornecedor ? ` (${coleta.documentoDoFornecedor})` : ""}
          {coleta.validaAte ? ` · válida até ${formatData(coleta.validaAte)}` : ""}
          {coleta.referencia?.endereco && (
            <>
              {" · "}
              <a
                className="font-semibold underline"
                href={coleta.referencia.endereco}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Abrir a página da fonte ${coleta.fonte} (abre em outra aba)`}
              >
                Abrir a página
              </a>
            </>
          )}
        </p>
        {coleta.origem && <OrigemDoPreco origem={coleta.origem} />}
        {/* Fica à vista: é o próximo passo de quem tem um preço que a base não confirmou. */}
        {podeReconferir && !encerrado && !desconsiderando && !retirando && (
          <div className="mt-1.5">
            <Button
              size="sm"
              variant="ghost"
              disabled={reconferir.isPending}
              onClick={() =>
                reconferir.mutate(coleta.id, {
                  onSuccess: (conferencia) => showToast(avisoDaReconferencia(conferencia, coleta.origem?.conferidaEm)),
                  onError: aoFalhar("Não foi possível reconferir o preço."),
                })
              }
            >
              {reconferir.isPending ? "Reconferindo..." : "Reconferir"}
            </Button>
          </div>
        )}
        {coleta.origem?.resumoDoRegistro && <CopiaDoRegistro processoId={processoId} coletaId={coleta.id} />}
        {coleta.atualizacao && (
          <p className="m-0 mt-1 text-xs font-semibold text-text-1">{fraseDaAtualizacao(coleta.atualizacao)}</p>
        )}
        {fora && <p className="m-0 mt-1 text-xs text-text-3">Motivo: {fora.motivo}</p>}
        {/*
          O lastro do preço: a IN exige os "documentos que lhe dão suporte", e o
          preço de sítio eletrônico só se comprova pela captura da página com
          data e hora visíveis (Art. 5º, III).
        */}
        <div className="mt-2">
          <DocumentoDaColeta processoId={processoId} coleta={coleta} somenteLeitura={encerrado} />
        </div>
      </div>
      {retirando && !encerrado && (
        <RetiradaDoPreco processoId={processoId} coletaId={coleta.id} onFechar={() => setRetirando(false)} />
      )}
      {desconsiderando && !encerrado && (
        <div className="flex flex-col gap-2 rounded-lg border border-border bg-ice p-3">
          <FormField
            label="Motivo de Desconsiderar"
            required
            hint="O preço segue na pesquisa, fora do cálculo, com este motivo."
          >
            <Textarea
              ref={campoDoMotivo}
              value={motivo}
              onChange={(e) => setMotivo(e.target.value.slice(0, MAXIMO_DO_MOTIVO))}
              rows={2}
              ariaLabel="Motivo de Desconsiderar"
              placeholder="Ex: preço inexequível, muito abaixo dos demais"
            />
          </FormField>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              disabled={faltaOMotivo || desconsiderar.isPending}
              ariaDescribedBy={oQueFalta}
              onClick={() =>
                desconsiderar.mutate(
                  { coletaId: coleta.id, motivo },
                  {
                    onSuccess: () => {
                      setDesconsiderando(false);
                      setMotivo("");
                      showToast("Preço desconsiderado no cálculo.");
                    },
                    onError: aoFalhar("Não foi possível desconsiderar o preço."),
                  },
                )
              }
            >
              {desconsiderar.isPending ? "Gravando..." : "Desconsiderar Preço"}
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setDesconsiderando(false)}>
              Cancelar
            </Button>
            <p id={oQueFalta} className={faltaOMotivo ? "m-0 text-xs text-text-muted" : "sr-only"}>
              {faltaOMotivo ? "Informe o motivo de desconsiderar o preço." : "Tudo certo para gravar."}
            </p>
          </div>
        </div>
      )}
    </li>
  );
}

/**
 * Registrar ou corrigir uma coleta.
 *
 * <p>Data <b>e hora</b>: o Art. 5º, III da IN exige a hora de acesso quando o
 * preço vem de mídia especializada ou de sítio eletrônico. CNPJ e validade da
 * proposta ficam opcionais porque dependem da fonte — o Painel de Preços não tem
 * CNPJ de fornecedor, e exigir de todas obrigaria a inventar dado.
 */
/**
 * O valor do campo da hora da coleta. O instante que veio do servidor ("...Z")
 * aparece na hora de Brasília; o que a pessoa digitou volta como está, mesmo
 * pela metade, para a validação apontar o que falta.
 */
function paraOCampoDaColeta(valor: string): string {
  return /^\d{4}-\d{2}-\d{2}T/.test(valor) ? paraCampoDataHora(valor) : valor;
}

function FormularioDaColeta({
  processoId,
  coleta,
  onPronto,
  onCancelar,
}: {
  processoId: string;
  coleta?: ColetaDePreco;
  onPronto: () => void;
  onCancelar: () => void;
}) {
  const consolidacao = useConsolidacaoDaDemanda(processoId);
  const registrar = useRegistrarColeta(processoId);
  const atualizar = useAtualizarColeta(processoId);
  const showToast = useToast();

  const [inicial] = useState<DadosDaColeta>(() =>
    coleta
      ? // A fonte publicada reabre na opção da lista a que pertence, com os campos dela preenchidos (§176).
        { ...coleta, ...(coleta.referencia ? { fonte: fonteDaLista(coleta.referencia.tipo) } : {}) }
      : {
          itemId: "",
          item: "",
          unidade: "",
          fonte: "",
          valorUnitario: "",
          coletadoEm: paraCampoDataHora(dataHoraBrasiliaISO()),
        },
  );
  const [dados, setDados] = useState<DadosDaColeta>(inicial);
  const [publicadaInicial] = useState<FormularioDaFonte>(() => formularioDaFonte(coleta?.referencia));
  const [publicada, setPublicada] = useState<FormularioDaFonte>(publicadaInicial);
  /*
    O digitado volta depois de atualizar (§150). A hora da coleta só entra no
    rascunho quando a pessoa a muda: a sugerida é a de agora, e muda a cada
    abertura, o que faria o rascunho parecer outro sem ninguém ter digitado.
  */
  const local = useRascunhoLocal(
    chaveDaColeta(processoId, coleta?.id),
    { ...dados, coletadoEm: dados.coletadoEm === inicial.coletadoEm ? "" : dados.coletadoEm, publicada },
    { ...inicial, coletadoEm: "", publicada: publicadaInicial },
    ({ publicada: digitada, ...valores }) => {
      setDados({ ...valores, coletadoEm: valores.coletadoEm || inicial.coletadoEm });
      // O rascunho guardado antes do registro guiado não tem a fonte publicada.
      setPublicada(digitada ?? publicadaInicial);
    },
  );
  const cancelar = () => {
    local.concluir();
    onCancelar();
  };
  const trocar = (campo: keyof DadosDaColeta, valor: string) => setDados((atual) => ({ ...atual, [campo]: valor }));

  const itensDaDemanda = consolidacao.data?.itensCotados ?? [];
  // O DFD gravado depois pode ter tirado o item ou trocado o id dele: a escolha guardada é pedida de novo (§199).
  const itemId =
    coleta || !consolidacao.isSuccess || itensDaDemanda.some((item) => item.id === dados.itemId) ? dados.itemId : "";
  const pendente = registrar.isPending || atualizar.isPending;
  /*
    O preço sem unidade, ou em unidade diferente da do item, deixa o item sem preço de referência. A
    correção dele vai sem unidade, e o servidor da API grava a do item da demanda: a tela avisa a troca
    e quem corrige confere o valor, porque nada é convertido. O preço na unidade do item, o de item
    que saiu da demanda e o de item que as secretarias pediram em unidades diferentes (não somável, sem
    unidade a emprestar) reenviam a unidade que têm.
  */
  const ajuste = coleta
    ? ajusteDaUnidade(
        coleta.unidade,
        itensDaDemanda.find((item) => item.id === coleta.itemId),
      )
    : null;
  // O preço novo vale pelo item de agora: o rascunho pode ser de antes de o DFD mudar a descrição ou a unidade (§199).
  const itemAtual = coleta ? undefined : itensDaDemanda.find((item) => item.id === itemId);
  const trocaDaUnidade = dados.unidade === "" ? null : ajusteDaUnidade(dados.unidade, itemAtual);
  // Sem item na demanda não há a que ligar o preço: a tela diz onde cadastrar, em vez de um campo morto (§166).
  // Só vale com a resposta do servidor: a consulta que falhou não prova que o processo está sem itens.
  const semItens = !coleta && consolidacao.isSuccess && itensDaDemanda.length === 0;
  // Sem a lista de itens o campo do item fica desabilitado: o botão diz a causa, e não pede a escolha.
  const faltaOItem = consolidacao.isError
    ? "Não foi possível carregar os itens do processo. Recarregue a página."
    : consolidacao.isLoading
      ? "Carregando os itens do processo..."
      : "Informe a que item este preço se refere.";
  const impedimento = semItens
    ? "O processo ainda não tem itens na Demanda Consolidada."
    : itemId.trim() === ""
      ? faltaOItem
      : dados.fonte.trim() === ""
        ? "Escolha a fonte consultada."
        : parseValorBR(dados.valorUnitario) <= 0
          ? "Informe o preço obtido."
          : dados.coletadoEm.trim() === ""
            ? "Informe a data e a hora da coleta."
            : (problemaNaDataHoraDigitada(dados.coletadoEm) ??
              problemaNaDataDigitada(dados.validaAte ?? "") ??
              problemaDaColeta({
                valor: parseValorBR(dados.valorUnitario),
                coletadoEm: deCampoDataHora(dados.coletadoEm),
                documentoDoFornecedor: dados.documentoDoFornecedor,
                validaAte: dados.validaAte,
              }));
  // Tabela, sítio e mídia pedem de onde saiu o preço. A coleta antiga, sem isso, segue podendo ser corrigida.
  const guiada = tiposDaFonte(dados.fonte).length > 0;
  const semFonteAntes = coleta !== undefined && coleta.referencia === undefined;
  const faltaNaFonte =
    impedimento === null && guiada && !(semFonteAntes && publicada.tipo === "")
      ? problemaDaFontePublicada(publicada, dataBrasiliaISO(new Date(deCampoDataHora(dados.coletadoEm))))
      : null;
  const oQueFalta = impedimento ?? faltaNaFonte;
  const motivo = `motivo-coleta-${coleta?.id ?? "nova"}`;

  const gravar = () => {
    const corpo = {
      ...dados,
      item: itemAtual?.descricao ?? dados.item,
      unidade: ajuste ? "" : (itemAtual?.unidade ?? dados.unidade),
      coletadoEm: deCampoDataHora(dados.coletadoEm),
      referencia: guiada ? fonteDoFormulario(publicada) : undefined,
    };
    const aoFalhar = (erro: unknown) =>
      showToast(erro instanceof Error ? erro.message : "Não foi possível gravar o preço.");
    if (coleta) {
      atualizar.mutate(
        { coletaId: coleta.id, dados: corpo },
        {
          onSuccess: () => {
            local.concluir();
            showToast("Preço corrigido.");
            onPronto();
          },
          onError: aoFalhar,
        },
      );
      return;
    }
    registrar.mutate(corpo, {
      onSuccess: () => {
        local.concluir();
        showToast("Preço registrado na pesquisa.");
        onPronto();
      },
      onError: aoFalhar,
    });
  };

  return (
    <div className={coleta ? "" : "rounded-lg border border-royal bg-surface p-4"}>
      {local.recuperado && (
        <RascunhoRecuperado className="mb-3.5" recuperado={local.recuperado} onDescartar={local.descartar} />
      )}
      {semItens && (
        <div className="mb-3.5">
          <InfoBanner tone="warning">
            O processo ainda não tem itens. Cadastre-os na <strong>Demanda Consolidada</strong> e volte para
            registrar os preços.{" "}
            <Link className="font-semibold underline" href={rotaDoBlocoDoProcesso(processoId, ANCORA_DA_DEMANDA)}>
              Abrir a Demanda Consolidada
            </Link>
          </InfoBanner>
        </div>
      )}
      {ajuste && (
        <div className="mb-3.5">
          <InfoBanner tone="warning">{avisoDoAjusteDaUnidade(ajuste)}</InfoBanner>
        </div>
      )}
      {trocaDaUnidade && (
        <div className="mb-3.5">
          <InfoBanner tone="warning">
            O item passou de {trocaDaUnidade.de} para {trocaDaUnidade.para} na demanda: confira o valor.
          </InfoBanner>
        </div>
      )}
      <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2">
        {/* Sem item na demanda o campo não tem o que oferecer: o aviso acima fica no lugar dele. */}
        {!semItens && (
          <div className="min-w-0">
            <FormField label="Item Pesquisado" required>
              {itensDaDemanda.length > 0 && !coleta ? (
                <Dropdown
                  value={itemId}
                  onChange={(valor) => {
                    const item = itensDaDemanda.find((candidate) => candidate.id === valor);
                    setDados((atual) => ({
                      ...atual,
                      itemId: valor,
                      item: item?.descricao ?? "",
                      unidade: item?.unidade ?? "",
                    }));
                  }}
                  ariaLabel="Item Pesquisado"
                  options={[
                    { value: "", label: "Selecione o item..." },
                    ...itensDaDemanda.map((i) => ({ value: i.id, label: `${i.descricao} · ${i.unidade}` })),
                  ]}
                />
              ) : (
                <Input
                  value={dados.item}
                  disabled
                  ariaLabel="Item Pesquisado"
                  placeholder={
                    consolidacao.isLoading
                      ? "Carregando os itens do processo..."
                      : consolidacao.isError
                        ? "Não foi possível carregar os itens do processo."
                        : "Ex: Papel A4 75 g/m²"
                  }
                />
              )}
            </FormField>
          </div>
        )}
        <div className="min-w-0">
          <FormField label="Fonte Consultada" required hint="Art. 23, § 1º.">
            <CampoDeFonteDePreco
              value={dados.fonte}
              onChange={(fonte) => {
                // Os campos da fonte publicada são os da opção escolhida: trocar de opção recomeça.
                if (!tiposDaFonte(fonte).some((opcao) => opcao.value === publicada.tipo)) setPublicada(FONTE_EM_BRANCO);
                trocar("fonte", fonte);
              }}
              ariaLabel="Fonte Consultada"
            />
          </FormField>
        </div>
        {guiada && (
          <CamposDaFontePublicada fonte={dados.fonte} formulario={publicada} onChange={setPublicada} />
        )}
        <div className="min-w-0">
          <FormField label="Preço Obtido" required>
            <MoneyInput unitario value={dados.valorUnitario} onChange={(valor) => trocar("valorUnitario", valor)} />
          </FormField>
        </div>
        <div className="min-w-0">
          <FormField label="Data e Hora da Coleta" required hint="A hora importa para mídia e sítio eletrônico.">
            <DateTimeInput
              value={paraOCampoDaColeta(dados.coletadoEm)}
              onChange={(valor) => trocar("coletadoEm", valor)}
              max={dataBrasiliaISO()}
              ariaLabel="Data e Hora da Coleta"
            />
          </FormField>
        </div>
        <div className="min-w-0">
          <FormField label="Fornecedor ou Origem">
            <Input
              value={dados.fornecedor ?? ""}
              onChange={(e) => trocar("fornecedor", e.target.value)}
              ariaLabel="Fornecedor ou Origem"
              placeholder="Ex: Papelaria Central Ltda."
            />
          </FormField>
        </div>
        <div className="min-w-0">
          <FormField label="CNPJ ou CPF" hint="Informe na pesquisa direta com fornecedores.">
            <Input
              value={dados.documentoDoFornecedor ?? ""}
              onChange={(e) => trocar("documentoDoFornecedor", e.target.value)}
              ariaLabel="CNPJ ou CPF"
              placeholder="Ex: 12.345.678/0001-90"
            />
          </FormField>
        </div>
        <div className="min-w-0">
          <FormField label="Proposta Válida Até" hint="Na pesquisa direta.">
            <DateInput
              value={dados.validaAte ?? ""}
              onChange={(valor) => trocar("validaAte", valor)}
              ariaLabel="Proposta Válida Até"
            />
          </FormField>
        </div>
        <div className="min-w-0">
          <FormField label="Observação">
            <Input
              value={dados.observacao ?? ""}
              onChange={(e) => trocar("observacao", e.target.value)}
              ariaLabel="Observação"
              placeholder="Ex: frete incluído"
            />
          </FormField>
        </div>
      </div>

      <div className="mt-3.5 flex flex-wrap items-center gap-2.5">
        <Button size="sm" disabled={oQueFalta !== null || pendente} ariaDescribedBy={motivo} onClick={gravar}>
          {pendente ? "Gravando..." : coleta ? "Salvar Correção" : "Registrar Preço"}
        </Button>
        <Button size="sm" variant="secondary" onClick={cancelar}>
          Cancelar
        </Button>
        <p id={motivo} className={oQueFalta ? "m-0 text-xs text-text-muted" : "sr-only"}>
          {oQueFalta ?? "Tudo certo para gravar."}
        </p>
      </div>
    </div>
  );
}

/**
 * Análise Crítica dos Preços Obtidos — Cotação, Art. 6º da IN SEGES 65/2021.
 *
 * <p>O § 4º torna a análise crítica <b>obrigatória</b>. A plataforma faz o
 * retrato — quantos preços, qual a variação, quais destoam — e <b>não decide o
 * descarte</b>: o § 3º exige critério "fundamentado e descrito no processo", e
 * quem o fundamenta é quem responde pelos autos. Sumir com um preço sozinha
 * seria a plataforma assinando no lugar do servidor.
 *
 * <p>Os números da tabela, a série curta e o preço destoante são os do preço de referência do
 * servidor da API (§166), os mesmos da seção 5, do ETP, do TR e da capa: a tela agrupa as coletas e
 * não calcula. Com o cálculo em erro a seção diz isso no lugar da tabela, e o texto segue editável.
 */
export function PainelDaAnaliseCritica(props: PropsDoPainel) {
  const coletas = useColetasDoProcesso(props.processoId);
  const referencia = usePrecoDeReferencia(props.processoId);
  // A conferência do servidor (§172): o mínimo de preços é o da norma do processo, e a justificativa é gravada.
  const conferencia = useConferenciaDaPesquisa(props.processoId);
  // Lida ao desenhar, e não só no clique: é o que faz o painel redesenhar quando uma justificativa é gravada.
  const conferida = conferencia.isSuccess ? conferencia.data : undefined;
  const processo = useProcesso(props.processoId);

  if (coletas.isPending) {
    return (
      <SectionBlock hint={props.secao.hint ?? ""}>
        <InlineSpinner label="Consultando os preços coletados..." />
      </SectionBlock>
    );
  }

  // A consulta em erro não é pesquisa vazia: a seção diz o erro, e não manda registrar preço.
  const serie = coletas.isError ? [] : coletas.data;
  // A releitura que falhou deixa o cálculo antigo no cache: a tela não o usa, diz o erro.
  const calculo = referencia.isSuccess ? referencia.data : undefined;
  const itens = porItem(serie, calculo);

  return (
    <SectionBlock hint={props.secao.hint ?? ""}>
      <div className="flex flex-col gap-3.5">
        {coletas.isError ? (
          <p className="m-0 text-sm text-danger">{fraseDoErro(PRECOS_NAO_LISTADOS, coletas.error)}</p>
        ) : itens.length === 0 ? (
          <InfoBanner tone="info">
            Nenhum preço coletado. Registre-os em <strong>Preços Coletados</strong>.
          </InfoBanner>
        ) : referencia.isPending ? (
          <InlineSpinner label="Calculando o preço de referência..." />
        ) : referencia.isError ? (
          <p className="m-0 text-sm text-danger">{fraseDoErro(CALCULO_NAO_FEITO, referencia.error)}</p>
        ) : (
          <>
            <LinhasCurtas itens={itens} textoDe={(item) => item.item} pendente={(item) => item.serie === null || item.serieCurta || item.paraExame.length > 0}>
              {(visiveis) => (
                <div ref={focoNaRolagem} className="overflow-x-auto">
                  <table className="w-full border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-border text-left text-xs text-text-muted uppercase">
                        <th className="py-2 pr-3 font-semibold">Item</th>
                        <th className="py-2 pr-3 text-right font-semibold">Considerados</th>
                        <th className="py-2 pr-3 text-right font-semibold">Menor</th>
                        <th className="py-2 pr-3 text-right font-semibold">Média</th>
                        <th className="py-2 pr-3 text-right font-semibold">Mediana</th>
                        <th className="py-2 pr-3 text-right font-semibold">Maior</th>
                        <th className="py-2 text-right font-semibold">Coef. de Variação</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visiveis.map((item) => {
                        // Sem preço considerado o servidor não manda série: não há número a mostrar.
                        const valor = (v: number | undefined) => (v === undefined ? SEM_VALOR : formatPrecoUnitario(v));
                        return (
                          <tr key={item.itemId} className="border-b border-border-soft">
                            <td className="py-2 pr-3 text-text-1">
                              {item.item}
                              {item.desconsideradas.length > 0 && (
                                <span className="ml-2 text-xs text-text-muted">
                                  {item.desconsideradas.length} desconsiderado(s)
                                </span>
                              )}
                            </td>
                            <td className="py-2 pr-3 text-right font-mono whitespace-nowrap text-text-3">{item.serie?.precos ?? 0}</td>
                            <td className="py-2 pr-3 text-right font-mono whitespace-nowrap text-text-3">{valor(item.serie?.menor)}</td>
                            <td className="py-2 pr-3 text-right font-mono whitespace-nowrap text-text-3">{valor(item.serie?.media)}</td>
                            <td className="py-2 pr-3 text-right font-mono whitespace-nowrap text-text-3">{valor(item.serie?.mediana)}</td>
                            <td className="py-2 pr-3 text-right font-mono whitespace-nowrap text-text-3">{valor(item.serie?.maior)}</td>
                            <td className="py-2 text-right font-mono whitespace-nowrap text-text-3">
                              {item.serie?.coeficienteDeVariacao === undefined
                                ? SEM_VALOR
                                : formatPercentualBR(item.serie.coeficienteDeVariacao)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </LinhasCurtas>
            {conferida ? (
              <AchadosDaPesquisa
                processoId={props.processoId}
                regras={REGRAS_DA_ANALISE}
                somenteLeitura={processo.data?.encerradoEm != null}
              />
            ) : (
              <>
                {itens.some((i) => i.serieCurta) && (
                  <InfoBanner tone="warning">
                    Item com menos de três preços: justifique a série curta nesta seção.
                  </InfoBanner>
                )}
                {itens.some((i) => i.paraExame.length > 0) && (
                  <InfoBanner tone="info">
                    Há preços que destoam da mediana. Mantenha-os, justificando nesta seção, ou desconsidere-os com o
                    motivo em <strong>Preços Coletados</strong>.
                  </InfoBanner>
                )}
              </>
            )}
          </>
        )}

        <CampoDaSecao
          texto={props.rascunho}
          onChange={props.setRascunho}
          rows={6}
          ariaLabel={props.secao.titulo}
          placeholder="Preencha o conteúdo desta seção..."
        />
        <CaminhosDaSecao
          gerando={props.gerando}
          onGerarComIa={props.onGerarComIa}
          texto={props.rascunho}
          setTexto={props.setRascunho}
          preenchimentos={
            // O texto escreve os números do servidor: sem eles, ou com a releitura em voo, não é oferecido.
            itens.length > 0 && calculo !== undefined && !referencia.isFetching && !conferencia.isFetching
              ? [
                  dadosDoProcesso("escreve a análise a partir da série de preços.", () =>
                    textoDaAnaliseCritica(itens, conferida),
                  ),
                ]
              : []
          }
        />
      </div>
    </SectionBlock>
  );
}

/** A tabela com muitos itens: os pendentes primeiro, dez à vista, com busca e Ver Todos (§218). A curta não muda. */
function LinhasCurtas<T>({
  itens,
  textoDe,
  pendente,
  children,
}: {
  itens: readonly T[];
  textoDe: (item: T) => string;
  pendente: (item: T) => boolean;
  children: (visiveis: readonly T[]) => ReactNode;
}) {
  const lista = useListaCurta([...itens.filter(pendente), ...itens.filter((item) => !pendente(item))], textoDe);
  return (
    <div>
      <BuscaNaLista lista={lista} rotulo="Buscar item" />
      {children(lista.longa ? lista.visiveis : itens)}
      <VerTodos lista={lista} />
    </div>
  );
}

/**
 * O pedido da forma de cálculo, quando declará-la apura algum preço.
 *
 * <p>O campo da forma fica na Estimativa do Processo, logo abaixo, e só existe com o processo lido e
 * em andamento. Encerrado, a declaração é recusada pelo servidor da API: o aviso do encerrado fica
 * no lugar do pedido, com o caminho de reabrir quando o processo reabre. Enquanto o processo não
 * chegou, ou quando a consulta dele falhou, a tela diz o que falta sem apontar um campo que não está lá.
 */
function PedidoDaFormaDeCalculo({ processo }: { processo: Processo | undefined }) {
  const avisado = useSomenteLeitura();
  if (processo?.encerradoEm != null && !avisado) {
    return <AvisoDoProcessoEncerrado processo={processo} oQue="declarar a forma de cálculo" />;
  }
  return (
    <InfoBanner tone="warning">
      {processo && processo.status !== "concluido"
        ? "Declare a forma de cálculo abaixo para apurar o preço de referência."
        : "A forma de cálculo não foi declarada. Sem ela não há preço de referência."}
    </InfoBanner>
  );
}

/** O item com preço que saiu da demanda vem marcado pelo servidor da API; os demais são os da demanda. */
const semItemNaDemanda = (dados: PrecoDeReferencia) =>
  dados.itens.every((item) => item.pendencia === "fora-da-demanda");

/** Há preço coletado, de qualquer item, considerado ou não. */
const comPrecoColetado = (dados: PrecoDeReferencia) => dados.itens.some((item) => item.coletados > 0);

const NENHUM: ReadonlySet<string> = new Set();

const MarcaDoSubstituido = () => <span className="ml-2 text-xs text-text-muted">{SUBSTITUIDO_NA_SOLUCAO}</span>;

/**
 * Os números da seção 5, como o servidor da API os calculou.
 *
 * <p>Sem item na demanda não há o que apurar: nem total, nem parcial, só onde cadastrar os itens.
 * Sem forma declarada, a tela mostra as três formas e só pede a declaração quando ela apura algum
 * preço, isto é, quando algum item da demanda tem preço considerado. É a regra do painel de valor e
 * da capa: só com preço de item que saiu da demanda, ou com todos os preços do item desconsiderados,
 * declarar não muda nada.
 *
 * <p>O item que a solução escolhida substituiu está na demanda e não se compra (§181): a tela o identifica
 * assim.
 */
function NumerosDoPrecoDeReferencia({
  dados,
  processo,
  substituidos,
}: {
  dados: PrecoDeReferencia;
  processo: Processo | undefined;
  substituidos: ReadonlySet<string>;
}) {
  if (semItemNaDemanda(dados)) return <InfoBanner tone="warning">{SEM_ITENS_NOS_DFDS}</InfoBanner>;
  if (!comPrecoColetado(dados)) {
    return (
      <InfoBanner tone="info">
        Nenhum preço coletado. Registre-os em <strong>Preços Coletados</strong>.
      </InfoBanner>
    );
  }
  if (dados.metodo == null && !dados.formaDesconhecida) {
    const declararApura = dados.itens.some((item) => item.pendencia !== "fora-da-demanda" && item.considerados > 0);
    return (
      <>
        {declararApura && <PedidoDaFormaDeCalculo processo={processo} />}
        <LinhasCurtas itens={dados.itens} textoDe={(item) => item.descricao} pendente={(item) => item.considerados === 0}>
          {(visiveis) => (
            <div ref={focoNaRolagem} className="overflow-x-auto">
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs text-text-muted uppercase">
                    <th className="py-2 pr-3 font-semibold">Item</th>
                    <th className="py-2 pr-3 text-right font-semibold">Considerados</th>
                    <th className="py-2 pr-3 text-right font-semibold">Média</th>
                    <th className="py-2 pr-3 text-right font-semibold">Mediana</th>
                    <th className="py-2 text-right font-semibold">Menor Preço</th>
                  </tr>
                </thead>
                <tbody>
                  {visiveis.map((item) => (
                    <tr key={item.itemId} className="border-b border-border-soft">
                      <td className="py-2 pr-3 text-text-1">
                        {item.descricao}
                        {substituidos.has(item.itemId) && <MarcaDoSubstituido />}
                      </td>
                      <td className="py-2 pr-3 text-right font-mono whitespace-nowrap text-text-3">{item.considerados}</td>
                      <td className="py-2 pr-3 text-right font-mono whitespace-nowrap text-text-3">
                        {item.serie ? formatPrecoUnitario(item.serie.media) : SEM_VALOR}
                      </td>
                      <td className="py-2 pr-3 text-right font-mono whitespace-nowrap text-text-3">
                        {item.serie ? formatPrecoUnitario(item.serie.mediana) : SEM_VALOR}
                      </td>
                      <td className="py-2 text-right font-mono whitespace-nowrap text-text-3">
                        {item.serie ? formatPrecoUnitario(item.serie.menor) : SEM_VALOR}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </LinhasCurtas>
      </>
    );
  }
  return (
    <>
      <LinhasCurtas itens={dados.itens} textoDe={(item) => item.descricao} pendente={(item) => Boolean(item.pendencia) && !substituidos.has(item.itemId)}>
        {(visiveis) => (
          <div ref={focoNaRolagem} className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs text-text-muted uppercase">
                  <th className="py-2 pr-3 font-semibold">Item</th>
                  <th className="py-2 pr-3 text-right font-semibold">Preço Apurado</th>
                  <th className="py-2 pr-3 text-right font-semibold">Quantidade</th>
                  <th className="py-2 text-right font-semibold">Total</th>
                </tr>
              </thead>
              <tbody>
                {visiveis.map((item) => (
                  <tr key={item.itemId} className="border-b border-border-soft">
                    <td className="py-2 pr-3 text-text-1">
                      {item.descricao}
                      {substituidos.has(item.itemId) ? (
                        <MarcaDoSubstituido />
                      ) : (
                        item.pendencia && (
                          <span className="ml-2 text-xs text-tint-warning-fg">{PENDENCIA_DO_ITEM[item.pendencia]}</span>
                        )
                      )}
                    </td>
                    <td className="py-2 pr-3 text-right font-mono whitespace-nowrap text-text-3">
                      {item.precoUnitario == null ? SEM_VALOR : formatPrecoUnitario(item.precoUnitario)}
                    </td>
                    <td className="py-2 pr-3 text-right font-mono whitespace-nowrap text-text-3">
                      {item.quantidade == null ? SEM_VALOR : formatNumeroBR(item.quantidade)}
                    </td>
                    <td className="py-2 text-right font-mono font-semibold text-petroleum">
                      {item.subtotal == null ? SEM_VALOR : formatBRL(item.subtotal)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </LinhasCurtas>
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-ice px-3.5 py-3">
        <span className="text-sm text-text-3">
          Preço de referência total{" "}
          <strong className="font-mono text-base text-petroleum">{formatBRL(dados.total)}</strong>
          {dados.metodo != null && (
            <span className="ml-2 text-xs text-text-muted">{ROTULO_DO_METODO[dados.metodo]}</span>
          )}
          {dados.preliminar && <ValorPreliminar />}
        </span>
        {/*
          Uma regra só: completo, no servidor da API, é todo item da demanda com subtotal (ADR-145 do
          back-end). A divergência da demanda que não impede a soma não o derruba.
        */}
        <Tag tone={dados.completo ? "info" : "warning"}>
          {dados.completo
            ? "É este valor que embasa a estimativa do ETP e do TR"
            : "Parcial: há item da demanda sem preço de referência"}
        </Tag>
      </div>
    </>
  );
}

const ROTULO_DO_INDICE: Record<IndiceDeAtualizacao, string> = {
  IPCA_E: "IPCA-E (padrão)",
  IPCA: "IPCA",
  INPC: "INPC",
  NONE: "Sem atualização",
};

/**
 * O índice que atualiza os preços de base pública do processo (§173; ADR-158 do back-end).
 *
 * <p>Só aparece quando há preço de mês anterior ao da pesquisa: sem ele a escolha não muda número nenhum.
 * A troca vale na hora, vai à trilha, e a dispensa pede a justificativa logo abaixo, nos achados da seção.
 */
function IndiceDeAtualizacaoDoProcesso({
  processoId,
  atualizacao,
  somenteLeitura,
}: {
  processoId: string;
  atualizacao: AtualizacaoDaReferencia;
  somenteLeitura: boolean;
}) {
  const showToast = useToast();
  const declarar = useDeclararIndiceDeAtualizacao(processoId);
  if (atualizacao.elegiveis === 0) return null;
  const quantos =
    atualizacao.elegiveis === 1
      ? "1 preço de base pública é de mês anterior ao da pesquisa."
      : `${atualizacao.elegiveis} preços de base pública são de mês anterior ao da pesquisa.`;
  return (
    <div className="rounded-xl border border-border bg-ice px-3.5 py-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="text-base text-text-1">Índice de Atualização</span>
        {somenteLeitura || atualizacao.indice === null ? (
          <strong className="text-base text-text-1">{atualizacao.rotulo}</strong>
        ) : (
          <Dropdown
            className="w-56"
            value={atualizacao.indice}
            ariaLabel="Índice de atualização dos preços"
            options={INDICES_DE_ATUALIZACAO.map((indice) => ({ value: indice, label: ROTULO_DO_INDICE[indice] }))}
            onChange={(valor) => {
              const escolhido = INDICES_DE_ATUALIZACAO.find((indice) => indice === valor);
              if (escolhido === undefined || escolhido === atualizacao.indice) return;
              declarar.mutate(escolhido, {
                onError: (erro) =>
                  showToast(erro instanceof Error ? erro.message : "Não foi possível trocar o índice."),
              });
            }}
          />
        )}
      </div>
      <p className="m-0 mt-1 text-sm text-text-3">
        {quantos}{" "}
        {atualizacao.indice === "NONE"
          ? "Sem atualização, eles entram no cálculo como vieram da fonte."
          : "O valor atualizado é o que entra no cálculo (Art. 23, § 1º, I e II, Lei 14.133/21)."}
      </p>
    </div>
  );
}

/**
 * Metodologia e Preço de Referência — Cotação, Art. 23, caput.
 *
 * <p>O método é escolha do servidor entre os três que o Art. 6º admite — média,
 * mediana ou menor valor. O preço de cada item e o total vêm calculados do
 * servidor da API (§166): é o mesmo número que o ETP, o TR e a capa do processo
 * mostram. Sem forma de cálculo declarada não há preço de referência: a tela
 * mostra as três formas, e não assume a média.
 *
 * <p>A forma que esta versão da tela não conhece (servidor da API mais novo) está
 * declarada: os preços, os subtotais e o total aparecem como vieram, sem o nome da
 * forma e sem o pedido de declarar.
 *
 * <p>Com o cálculo em erro, a frase do erro fica no lugar dos números e o resto da seção segue: a
 * Estimativa do Processo, o texto, as tabelas e a IA não dependem dele. Só a memória do "Preencher"
 * sai, porque escreve os números, e também não é oferecida enquanto uma releitura está em voo: o
 * número em cache pode ser o de antes da última alteração da pesquisa.
 */
export function PainelDoPrecoDeReferencia(props: PropsDoPainel) {
  const referencia = usePrecoDeReferencia(props.processoId);

  // O método é do processo (ADR-051 do back-end): o ETP e o TR apuram por ele.
  const processo = useProcesso(props.processoId);
  const estimativa = processo.data?.estimativa;
  // A memória escreve a atualização de cada preço e a justificativa da dispensa (§173): lidas na
  // renderização, para o texto pedido logo depois de uma gravação já sair com ela.
  const coletas = useColetasDoProcesso(props.processoId);
  const conferencia = useConferenciaDaPesquisa(props.processoId);
  const conferida = conferencia.isSuccess ? conferencia.data : undefined;
  /*
    O servidor da API dá a mesma pendência ao item que saiu da compra e ao que a solução escolhida substituiu
    (§181). A demanda os separa, e só com item assim a seção depende dela.
  */
  const consolidacao = useConsolidacaoDaDemanda(props.processoId);
  const comItemFora = referencia.data?.itens.some((item) => item.pendencia === "fora-da-demanda") === true;
  const substituidos = consolidacao.isSuccess ? itensSubstituidos(consolidacao.data) : NENHUM;
  const sabeOQueSaiu = !comItemFora || (consolidacao.isSuccess && !consolidacao.isFetching);

  if (referencia.isPending) {
    return (
      <SectionBlock hint={props.secao.hint ?? ""}>
        <InlineSpinner label="Calculando o preço de referência..." />
      </SectionBlock>
    );
  }

  // A releitura que falhou deixa o cálculo antigo no cache: a tela não o usa, diz o erro.
  const dados = referencia.isError ? undefined : referencia.data;
  // O preço do item substituído não embasa a compra: só com ele não há memória a escrever.
  const comPesquisa =
    dados !== undefined
    && comPrecoColetado({ ...dados, itens: dados.itens.filter((item) => !substituidos.has(item.itemId)) });

  return (
    <SectionBlock hint={props.secao.hint ?? ""}>
      <div className="flex flex-col gap-3.5">
        {referencia.isError ? (
          <p className="m-0 text-sm text-danger">{fraseDoErro(CALCULO_NAO_FEITO, referencia.error)}</p>
        ) : (
          <NumerosDoPrecoDeReferencia
            dados={referencia.data}
            processo={processo.data}
            substituidos={substituidos}
          />
        )}
        {comItemFora && consolidacao.isError && (
          <p className="m-0 text-sm text-danger">
            {fraseDoErro("Não foi possível conferir os itens fora do cálculo.", consolidacao.error)}
          </p>
        )}

        <NormaDoProcesso processoId={props.processoId} somenteLeitura={processo.data?.encerradoEm != null} />
        {dados?.atualizacao && (
          <IndiceDeAtualizacaoDoProcesso
            processoId={props.processoId}
            atualizacao={dados.atualizacao}
            somenteLeitura={processo.data?.encerradoEm != null}
          />
        )}
        {dados && (
          <TetoDaCmed
            processoId={props.processoId}
            itensDaReferencia={dados.itens}
            substituidos={substituidos}
            somenteLeitura={processo.data?.encerradoEm != null}
          />
        )}
        <AchadosDaPesquisa
          processoId={props.processoId}
          regras={REGRAS_DO_PRECO_DE_REFERENCIA}
          comDesconhecidas
          somenteLeitura={processo.data?.encerradoEm != null}
        />

        <EstimativaDoProcesso
          processoId={props.processoId}
          comFonte={false}
          legado={{ metodo: metodoDeclarado(props.rascunho) }}
        />

        <CampoDaSecao
          texto={props.rascunho}
          onChange={props.setRascunho}
          rows={6}
          ariaLabel={props.secao.titulo}
          placeholder="Preencha o conteúdo desta seção..."
        />
        <AvisoDaMemoria
          rascunho={props.rascunho}
          setRascunho={props.setRascunho}
          estimativa={estimativa}
          comPesquisa={comPesquisa}
        />
        <CaminhosDaSecao
          gerando={props.gerando}
          onGerarComIa={props.onGerarComIa}
          texto={props.rascunho}
          setTexto={props.setRascunho}
          preenchimentos={
            // Sem item na demanda a memória só teria o total zero: o preenchimento não é oferecido.
            dados !== undefined && comPesquisa && sabeOQueSaiu && !semItemNaDemanda(dados) && !referencia.isFetching
              ? [
                  dadosDoProcesso("escreve a memória de cálculo a partir da série de preços.", () =>
                    textoDoPrecoDeReferencia(dados, {
                      coletas: coletas.data,
                      conferencia: conferida,
                      substituidos,
                    }),
                  ),
                ]
              : []
          }
        />
      </div>
    </SectionBlock>
  );
}
