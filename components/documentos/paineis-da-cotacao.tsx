"use client";

import { coletaAntiga, problemaDaColeta } from "@/lib/dominio/coleta-de-preco";
import { useState } from "react";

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
import { IconPlus, IconTrash } from "@/components/ui/icons";
import { CaminhosDaSecao, dadosDoProcesso } from "@/components/documentos/caminhos-da-secao";
import { DocumentoDaColeta } from "@/components/documentos/documento-da-coleta";
import { AvisoDaMemoria, EstimativaDoProcesso } from "@/components/documentos/estimativa-do-processo";
import { CampoDeFonteDePreco } from "@/components/shared/campo-de-fonte-de-preco";
import { InlineSpinner } from "@/components/shared/estados";
import { useToast } from "@/components/shared/providers";
import { RascunhoRecuperado } from "@/components/shared/rascunho-recuperado";
import {
  useAtualizarColeta,
  useColetasDoProcesso,
  useConsolidacaoDaDemanda,
  useRegistrarColeta,
  useRemoverColeta,
  useProcesso,
} from "@/lib/api/hooks";
import type { ColetaDePreco, DadosDaColeta } from "@/lib/api/procurement-client";
import { canonica, ehFonteCanonica, FONTES_DE_PRECO } from "@/lib/dominio/fontes-de-preco";
import {
  apurar,
  fontesConsultadas,
  fornecedoresIdentificados,
  metodoDeclarado,
  porItem,
  textoDaAnaliseCritica,
  textoDasFontes,
  textoDaSerie,
  textoDoPrecoDeReferencia,
  type MetodoDeApuracao,
} from "@/lib/dominio/pesquisa-de-precos";
import { problemaNaDataDigitada, problemaNaDataHoraDigitada } from "@/lib/calendario";
import {
  dataBrasiliaISO,
  dataHoraBrasiliaISO,
  deCampoDataHora,
  formatBRL,
  formatData,
  formatNumeroBR,
  paraCampoDataHora,
  parseValorBR,
  SEM_VALOR,
} from "@/lib/format";
import { useAbrirComRascunho, useAbrirOQueTemRascunho, useRascunhoLocal } from "@/lib/navegador/rascunho-local";
import type { SecaoDocumento } from "@/lib/types";
import { TabelasDaSecao } from "@/components/documentos/tabelas-da-secao";

/**
 * Os parâmetros prioritários do Art. 23, § 1º — incisos I e II.
 *
 * <p>O Art. 5º, § 1º da IN SEGES/ME nº 65/2021 manda priorizá-los e justificar
 * quando não for possível usá-los. São os quatro primeiros da lista canônica:
 * sistemas oficiais de preços e contratações similares da Administração.
 */
const PRIORITARIAS = new Set(
  FONTES_DE_PRECO.filter((f) => f.fundamento.includes("§ 1º, I") || f.fundamento.includes("§ 1º, II")).map(
    (f) => f.rotulo,
  ),
);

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
 * e avisa quando nenhuma delas é um dos parâmetros prioritários, que é o que o
 * Art. 5º, § 1º da IN manda justificar.
 */
export function PainelDasFontes(props: PropsDoPainel) {
  const coletas = useColetasDoProcesso(props.processoId);

  if (coletas.isPending) {
    return (
      <SectionBlock title={props.secao.titulo} hint={props.secao.hint ?? ""}>
        <InlineSpinner label="Consultando os preços coletados..." />
      </SectionBlock>
    );
  }

  const serie = coletas.data ?? [];
  const fontes = fontesConsultadas(serie);
  const fornecedores = fornecedoresIdentificados(serie);
  const usouPrioritaria = fontes.some((f) => PRIORITARIAS.has(canonica(f)));

  return (
    <SectionBlock title={props.secao.titulo} hint={props.secao.hint ?? ""}>
      <div className="flex flex-col gap-3.5">
        {serie.length === 0 ? (
          <InfoBanner tone="info">
            Nenhum preço coletado. Registre-os em <strong>Preços Coletados</strong>.
          </InfoBanner>
        ) : (
          <>
            <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
              {fontes.map((fonte) => (
                <li
                  key={fonte}
                  className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-surface px-3.5 py-2.5 text-sm"
                >
                  <span className="min-w-0 flex-1 text-text-1">{fonte}</span>
                  <Tag tone={PRIORITARIAS.has(canonica(fonte)) ? "success" : "info"}>
                    {PRIORITARIAS.has(canonica(fonte))
                      ? "Parâmetro prioritário"
                      : ehFonteCanonica(fonte)
                        ? "Parâmetro do Art. 23, § 1º"
                        : "Outra fonte"}
                  </Tag>
                  <span className="text-xs text-text-muted">
                    {serie.filter((c) => c.fonte === fonte).length} preço(s)
                  </span>
                </li>
              ))}
            </ul>
            {!usouPrioritaria && (
              <InfoBanner tone="warning">
                Nenhuma fonte dos incisos I e II do Art. 23, § 1º, Lei 14.133/21 foi usada (sistemas oficiais de preços
                e contratações similares). Se o regulamento do órgão as preferir, justifique nesta seção.
              </InfoBanner>
            )}
            {fornecedores.length > 0 && (
              <p className="m-0 text-sm text-text-3">Fornecedores identificados: {fornecedores.join("; ")}.</p>
            )}
          </>
        )}

        <Textarea
          value={props.rascunho}
          onChange={(e) => props.setRascunho(e.target.value)}
          rows={6}
          ariaLabel={props.secao.titulo}
          placeholder="Preencha o conteúdo desta seção..."
        />
        <TabelasDaSecao texto={props.rascunho} onChange={props.setRascunho} />
        <CaminhosDaSecao
          gerando={props.gerando}
          onGerarComIa={props.onGerarComIa}
          texto={props.rascunho}
          setTexto={props.setRascunho}
          preenchimentos={
            serie.length > 0
              ? [
                  dadosDoProcesso("escreve a partir das fontes da pesquisa de preços.", () =>
                    textoDasFontes(serie, usouPrioritaria),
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
 * Preços Coletados — Cotação, Art. 23, § 2º.
 *
 * <p>É aqui que a pesquisa acontece: uma linha por preço obtido, que é o que o
 * Art. 3º da IN chama de "série de preços coletados". As demais seções da
 * Cotação — fontes, análise crítica e preço de referência — leem desta série,
 * em vez de pedir que alguém redigite o mesmo número três vezes.
 */
export function PainelDasColetas(props: PropsDoPainel) {
  const coletas = useColetasDoProcesso(props.processoId);
  const [registrando, setRegistrando] = useState(false);
  const [editando, setEditando] = useState<string | null>(null);
  // O preço digitado e não gravado volta com o formulário aberto (§150).
  useAbrirComRascunho(chaveDaColeta(props.processoId), () => setRegistrando(true));
  useAbrirOQueTemRascunho(
    coletas.data,
    (coleta) => chaveDaColeta(props.processoId, coleta.id),
    (coleta) => setEditando(coleta.id),
  );

  if (coletas.isPending) {
    return (
      <SectionBlock title={props.secao.titulo} hint={props.secao.hint ?? ""}>
        <InlineSpinner label="Consultando os preços coletados..." />
      </SectionBlock>
    );
  }
  if (coletas.isError) {
    return (
      <SectionBlock title={props.secao.titulo} hint={props.secao.hint ?? ""}>
        <p className="m-0 text-sm text-danger">Não foi possível listar os preços coletados.</p>
      </SectionBlock>
    );
  }

  const serie = coletas.data;
  const itens = porItem(serie);

  return (
    <SectionBlock title={props.secao.titulo} hint={props.secao.hint ?? ""}>
      <div className="flex flex-col gap-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm text-text-3">
            {serie.length} preço(s) obtido(s) em {itens.length} item(ns).
          </span>
          {!registrando && (
            <Button
              size="sm"
              variant="secondary"
              icon={<IconPlus size={13} strokeWidth={2.5} />}
              onClick={() => setRegistrando(true)}
            >
              Registrar Preço
            </Button>
          )}
        </div>

        {registrando && (
          <FormularioDaColeta
            processoId={props.processoId}
            onPronto={() => setRegistrando(false)}
            onCancelar={() => setRegistrando(false)}
          />
        )}

        {serie.length === 0
          ? !registrando && (
              <p className="m-0 rounded-lg border border-dashed border-border bg-surface px-3.5 py-3 text-sm text-text-muted">
                Nenhum preço coletado.
              </p>
            )
          : itens.map((item) => (
              <div key={item.item} className="flex flex-col gap-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="m-0 font-display text-sm font-bold text-text-1">{item.item}</h4>
                  {item.serieCurta && <Tag tone="warning">Menos de três preços: justifique</Tag>}
                </div>
                <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
                  {item.coletas.map((coleta) =>
                    editando === coleta.id ? (
                      <li key={coleta.id}>
                        <FormularioDaColeta
                          processoId={props.processoId}
                          coleta={coleta}
                          onPronto={() => setEditando(null)}
                          onCancelar={() => setEditando(null)}
                        />
                      </li>
                    ) : (
                      <LinhaDaColeta
                        key={coleta.id}
                        processoId={props.processoId}
                        coleta={coleta}
                        paraExame={item.paraExame.includes(coleta)}
                        onEditar={() => setEditando(coleta.id)}
                      />
                    ),
                  )}
                </ul>
              </div>
            ))}

        <Textarea
          value={props.rascunho}
          onChange={(e) => props.setRascunho(e.target.value)}
          rows={6}
          ariaLabel={props.secao.titulo}
          placeholder="Preencha o conteúdo desta seção..."
        />
        <TabelasDaSecao texto={props.rascunho} onChange={props.setRascunho} />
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

/** Onde o preço por registrar, ou a correção de um registrado, fica na aba (§150). */
const chaveDaColeta = (processoId: string, coletaId?: string) => `coleta:${processoId}:${coletaId ?? "nova"}`;

/** Uma coleta na lista, com a marcação de exame quando ela destoa das demais. */
function LinhaDaColeta({
  processoId,
  coleta,
  paraExame,
  onEditar,
}: {
  processoId: string;
  coleta: ColetaDePreco;
  paraExame: boolean;
  onEditar: () => void;
}) {
  const [confirmando, setConfirmando] = useState(false);
  const remover = useRemoverColeta(processoId);
  const showToast = useToast();

  return (
    <li className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-border bg-surface px-3.5 py-2.5">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-sm font-semibold text-petroleum">
            {formatBRL(parseValorBR(coleta.valorUnitario))}
          </span>
          <span className="text-sm text-text-1">{coleta.fonte}</span>
          {paraExame && <Tag tone="warning">Destoa da mediana, examine</Tag>}
          {coletaAntiga(coleta.coletadoEm) && <Tag tone="warning">Coletado há mais de um ano</Tag>}
        </div>
        <p className="m-0 mt-0.5 text-xs text-text-3">
          {formatData(coleta.coletadoEm)}
          {coleta.fornecedor ? ` · ${coleta.fornecedor}` : ""}
          {coleta.documentoDoFornecedor ? ` (${coleta.documentoDoFornecedor})` : ""}
          {coleta.validaAte ? ` · válida até ${formatData(coleta.validaAte)}` : ""}
        </p>
        {/*
          O lastro do preço: o Art. 3º da IN exige os "documentos que lhe dão
          suporte", e o preço de sítio eletrônico só se comprova pela captura da
          página com data e hora visíveis (Art. 5º, III).
        */}
        <div className="mt-2">
          <DocumentoDaColeta processoId={processoId} coleta={coleta} />
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {confirmando ? (
          <>
            <span className="text-xs text-text-muted">Retirar da pesquisa?</span>
            <Button
              size="sm"
              variant="danger-soft"
              disabled={remover.isPending}
              onClick={() =>
                remover.mutate(coleta.id, {
                  onSuccess: () => showToast("Preço retirado da pesquisa."),
                  onError: (erro) =>
                    showToast(erro instanceof Error ? erro.message : "Não foi possível retirar o preço."),
                })
              }
            >
              {remover.isPending ? "Retirando..." : "Confirmar"}
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setConfirmando(false)}>
              Cancelar
            </Button>
          </>
        ) : (
          <>
            <Button size="sm" variant="secondary" onClick={onEditar}>
              Corrigir
            </Button>
            <Button size="sm" variant="secondary" icon={<IconTrash size={13} />} onClick={() => setConfirmando(true)}>
              Retirar
            </Button>
          </>
        )}
      </div>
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
      ? { ...coleta }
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
  /*
    O digitado volta depois de atualizar (§150). A hora da coleta só entra no
    rascunho quando a pessoa a muda: a sugerida é a de agora, e muda a cada
    abertura, o que faria o rascunho parecer outro sem ninguém ter digitado.
  */
  const local = useRascunhoLocal(
    chaveDaColeta(processoId, coleta?.id),
    { ...dados, coletadoEm: dados.coletadoEm === inicial.coletadoEm ? "" : dados.coletadoEm },
    { ...inicial, coletadoEm: "" },
    (valores) => setDados({ ...valores, coletadoEm: valores.coletadoEm || inicial.coletadoEm }),
  );
  const cancelar = () => {
    local.concluir();
    onCancelar();
  };
  const trocar = (campo: keyof DadosDaColeta, valor: string) => setDados((atual) => ({ ...atual, [campo]: valor }));

  const itensDaDemanda = consolidacao.data?.itens ?? [];
  const pendente = registrar.isPending || atualizar.isPending;
  const impedimento =
    dados.itemId.trim() === ""
      ? "Informe a que item este preço se refere."
      : dados.fonte.trim() === ""
        ? "Escolha a fonte consultada. O Art. 3º da IN exige a caracterização das fontes."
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
  const motivo = `motivo-coleta-${coleta?.id ?? "nova"}`;

  const gravar = () => {
    const corpo = { ...dados, coletadoEm: deCampoDataHora(dados.coletadoEm) };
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
    <div className="rounded-lg border border-royal bg-surface p-4">
      {local.recuperado && (
        <RascunhoRecuperado className="mb-3.5" recuperado={local.recuperado} onDescartar={local.descartar} />
      )}
      <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2">
        <div className="min-w-0">
          <FormField label="Item Pesquisado" required>
            {itensDaDemanda.length > 0 && !coleta ? (
              <Dropdown
                value={dados.itemId}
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
                placeholder={consolidacao.isLoading ? "Carregando os itens do processo..." : "Ex: Papel A4 75 g/m²"}
              />
            )}
          </FormField>
        </div>
        <div className="min-w-0">
          <FormField label="Fonte Consultada" required hint="Art. 23, § 1º.">
            <CampoDeFonteDePreco
              value={dados.fonte}
              onChange={(fonte) => trocar("fonte", fonte)}
              ariaLabel="Fonte Consultada"
            />
          </FormField>
        </div>
        <div className="min-w-0">
          <FormField label="Preço Obtido" required>
            <MoneyInput value={dados.valorUnitario} onChange={(valor) => trocar("valorUnitario", valor)} />
          </FormField>
        </div>
        <div className="min-w-0">
          <FormField label="Data e Hora da Coleta" required hint="Hora exigida para mídia e sítio eletrônico.">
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
          <FormField label="CNPJ ou CPF" hint="Exigido na pesquisa direta.">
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
        <Button size="sm" disabled={impedimento !== null || pendente} ariaDescribedBy={motivo} onClick={gravar}>
          {pendente ? "Gravando..." : coleta ? "Salvar Correção" : "Registrar Preço"}
        </Button>
        <Button size="sm" variant="secondary" onClick={cancelar}>
          Cancelar
        </Button>
        <p id={motivo} className={impedimento ? "m-0 text-xs text-text-muted" : "sr-only"}>
          {impedimento ?? "Tudo certo para gravar."}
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
 */
export function PainelDaAnaliseCritica(props: PropsDoPainel) {
  const coletas = useColetasDoProcesso(props.processoId);

  if (coletas.isPending) {
    return (
      <SectionBlock title={props.secao.titulo} hint={props.secao.hint ?? ""}>
        <InlineSpinner label="Consultando os preços coletados..." />
      </SectionBlock>
    );
  }

  const serie = coletas.data ?? [];
  const itens = porItem(serie);

  return (
    <SectionBlock title={props.secao.titulo} hint={props.secao.hint ?? ""}>
      <div className="flex flex-col gap-3.5">
        {itens.length === 0 ? (
          <InfoBanner tone="info">
            Nenhum preço coletado. Registre-os em <strong>Preços Coletados</strong>.
          </InfoBanner>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs text-text-muted uppercase">
                    <th className="py-2 pr-3 font-semibold">Item</th>
                    <th className="py-2 pr-3 text-right font-semibold">Preços</th>
                    <th className="py-2 pr-3 text-right font-semibold">Menor</th>
                    <th className="py-2 pr-3 text-right font-semibold">Média</th>
                    <th className="py-2 pr-3 text-right font-semibold">Mediana</th>
                    <th className="py-2 text-right font-semibold">Maior</th>
                  </tr>
                </thead>
                <tbody>
                  {itens.map((item) => (
                    <tr key={item.item} className="border-b border-border-soft">
                      <td className="py-2 pr-3 text-text-1">{item.item}</td>
                      <td className="py-2 pr-3 text-right font-mono text-text-3">{item.precos.length}</td>
                      <td className="py-2 pr-3 text-right font-mono text-text-3">{formatBRL(item.menor)}</td>
                      <td className="py-2 pr-3 text-right font-mono text-text-3">{formatBRL(item.media)}</td>
                      <td className="py-2 pr-3 text-right font-mono text-text-3">{formatBRL(item.mediana)}</td>
                      <td className="py-2 text-right font-mono text-text-3">{formatBRL(item.maior)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {itens.some((i) => i.serieCurta) && (
              <InfoBanner tone="warning">
                Item com menos de três preços: justifique a série curta nesta seção.
              </InfoBanner>
            )}
            {itens.some((i) => i.paraExame.length > 0) && (
              <InfoBanner tone="info">
                Há preços que destoam da mediana. Mantenha-os ou desconsidere-os, justificando nesta seção.
              </InfoBanner>
            )}
          </>
        )}

        <Textarea
          value={props.rascunho}
          onChange={(e) => props.setRascunho(e.target.value)}
          rows={6}
          ariaLabel={props.secao.titulo}
          placeholder="Preencha o conteúdo desta seção..."
        />
        <TabelasDaSecao texto={props.rascunho} onChange={props.setRascunho} />
        <CaminhosDaSecao
          gerando={props.gerando}
          onGerarComIa={props.onGerarComIa}
          texto={props.rascunho}
          setTexto={props.setRascunho}
          preenchimentos={
            itens.length > 0
              ? [dadosDoProcesso("escreve a análise a partir da série de preços.", () => textoDaAnaliseCritica(itens))]
              : []
          }
        />
      </div>
    </SectionBlock>
  );
}

/**
 * Metodologia e Preço de Referência — Cotação, Art. 23, caput.
 *
 * <p>O método é escolha do servidor entre os três que o Art. 6º admite — média,
 * mediana ou menor valor. A plataforma calcula os três e grava o escolhido na
 * memória de cálculo, que é o que o Art. 3º exige que conste da pesquisa.
 */
export function PainelDoPrecoDeReferencia(props: PropsDoPainel) {
  const coletas = useColetasDoProcesso(props.processoId);
  const consolidacao = useConsolidacaoDaDemanda(props.processoId);

  // O método é do processo (ADR-051 do back-end): o ETP e o TR apuram por ele.
  const processo = useProcesso(props.processoId);
  const estimativa = processo.data?.estimativa;
  // Sem forma declarada, a tela mostra a média só como referência, e o texto não a declara (§138).
  const metodoDeclaradoNoProcesso: MetodoDeApuracao | null = estimativa?.metodo ?? null;
  const metodo: MetodoDeApuracao = metodoDeclaradoNoProcesso ?? "media";

  if (coletas.isPending) {
    return (
      <SectionBlock title={props.secao.titulo} hint={props.secao.hint ?? ""}>
        <InlineSpinner label="Consultando os preços coletados..." />
      </SectionBlock>
    );
  }

  const itens = porItem(coletas.data ?? []);
  const quantidadePor = (item: string) =>
    (consolidacao.data?.itens ?? []).find((i) => i.descricao.trim().toLowerCase() === item.trim().toLowerCase())?.total;
  const total = itens.reduce((soma, item) => {
    const quantidade = quantidadePor(item.item);
    return quantidade == null ? soma : soma + apurar(item, metodo) * quantidade;
  }, 0);

  return (
    <SectionBlock title={props.secao.titulo} hint={props.secao.hint ?? ""}>
      <div className="flex flex-col gap-3.5">
        {itens.length === 0 ? (
          <InfoBanner tone="info">
            Nenhum preço coletado. Registre-os em <strong>Preços Coletados</strong>.
          </InfoBanner>
        ) : (
          <>
            <div className="overflow-x-auto">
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
                  {itens.map((item) => {
                    const unitario = apurar(item, metodo);
                    const quantidade = quantidadePor(item.item);
                    return (
                      <tr key={item.item} className="border-b border-border-soft">
                        <td className="py-2 pr-3 text-text-1">{item.item}</td>
                        <td className="py-2 pr-3 text-right font-mono text-text-3">{formatBRL(unitario)}</td>
                        <td className="py-2 pr-3 text-right font-mono text-text-3">
                          {quantidade == null ? SEM_VALOR : formatNumeroBR(quantidade)}
                        </td>
                        <td className="py-2 text-right font-mono font-semibold text-petroleum">
                          {quantidade == null ? SEM_VALOR : formatBRL(unitario * quantidade)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-ice px-3.5 py-3">
              <span className="text-sm text-text-3">
                Preço de referência total{" "}
                <strong className="font-mono text-base text-petroleum">{formatBRL(total)}</strong>
              </span>
              <Tag tone="info">É este valor que embasa a estimativa do ETP e do TR</Tag>
            </div>
          </>
        )}

        <EstimativaDoProcesso
          processoId={props.processoId}
          comFonte={false}
          legado={{ metodo: metodoDeclarado(props.rascunho) }}
        />

        <Textarea
          value={props.rascunho}
          onChange={(e) => props.setRascunho(e.target.value)}
          rows={6}
          ariaLabel={props.secao.titulo}
          placeholder="Preencha o conteúdo desta seção..."
        />
        <TabelasDaSecao texto={props.rascunho} onChange={props.setRascunho} />
        <AvisoDaMemoria
          rascunho={props.rascunho}
          setRascunho={props.setRascunho}
          estimativa={estimativa}
          comPesquisa={itens.length > 0}
        />
        <CaminhosDaSecao
          gerando={props.gerando}
          onGerarComIa={props.onGerarComIa}
          texto={props.rascunho}
          setTexto={props.setRascunho}
          preenchimentos={
            itens.length > 0
              ? [
                  dadosDoProcesso("escreve a memória de cálculo a partir da série de preços.", () =>
                    textoDoPrecoDeReferencia(itens, metodoDeclaradoNoProcesso, quantidadePor),
                  ),
                ]
              : []
          }
        />
      </div>
    </SectionBlock>
  );
}
