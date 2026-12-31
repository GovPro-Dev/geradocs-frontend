"use client"

import { useState } from "react"

import {
  Button,
  FileUpload,
  FormField,
  InfoBanner,
  SectionBlock,
} from "@/components/ui"
import { IconFileText } from "@/components/ui/icons"
import { CaminhosDaSecao, dadosDoProcesso } from "@/components/documentos/caminhos-da-secao"
import { CampoDaSecao } from "@/components/documentos/campo-da-secao"
import { InlineSpinner } from "@/components/shared/estados"
import { LeiturasDaAtaGuardadas } from "@/components/documentos/leitura-da-ata-na-alternativa"
import { RevisaoDaAta } from "@/components/documentos/revisao-da-ata"
import { ValorPreliminar } from "@/components/shared/valor-preliminar"
import { useToast } from "@/components/shared/providers"
import { useSomenteLeitura } from "@/components/shared/somente-leitura"
import { AvisoDaMemoria, EstimativaDoProcesso } from "@/components/documentos/estimativa-do-processo"
import { Th } from "@/components/shared/tabela"
import {
  usePrecoDeReferencia,
  useAlternativasDeMercado,
  useColetasDoProcesso,
  useConsolidacaoDaDemanda,
  useDfdsDoProcesso,
  useOrcamentoSigiloso,
  useProcesso,
  useSecoes,
} from "@/lib/api/hooks"
import type { DfdAnexado, ItemConsolidado, ItemDoDfd } from "@/lib/api/procurement-client"
import { conversaoDaSolucao, cotadosDaSolucao, type ItemDaCompra, itensDaCompra } from "@/lib/dominio/itens-da-solucao"
import { metodoCitado } from "@/lib/dominio/estimativa"
import { fonteDeclarada, fontesDaPesquisa, fundamentoDaFonte, PREFIXO_DA_FONTE } from "@/lib/dominio/fontes-de-preco"
import {
  chaveDoItem,
  fraseDoErro,
  PENDENCIA_DO_ITEM,
  ROTULO_DO_METODO,
  SEM_ITENS_NOS_DFDS,
  type MetodoDeApuracao,
} from "@/lib/dominio/pesquisa-de-precos"
import { documentoSemOrcamento, TEXTO_DO_ORCAMENTO_SIGILOSO } from "@/lib/dominio/orcamento-sigiloso"
import { tabelaEmTexto } from "@/lib/dominio/tabela"
import { rotuloDaUnidade } from "@/lib/dominio/unidades"
import { formatBRL, formatNumeroBR, formatPrecoUnitario, parseValorBR, SEM_VALOR } from "@/lib/format"
import type { PainelSecao, Processo, SecaoDocumento, TipoDocumento } from "@/lib/types"

/**
 * Painéis especiais do editor de documentos.
 *
 * Uma seção declara qual painel usa em `SecaoDocumento.painel` (ver
 * `lib/documentos/secoes.ts`); o editor genérico só olha esse metadado, e não
 * o título da seção.
 */

interface PainelProps {
  secao: SecaoDocumento
  /** Os painéis leem o que o processo já registrou — itens, DFDs, valor. */
  processoId: string
  /** Conteúdo em edição da seção — os painéis alimentam a memória de cálculo. */
  rascunho: string
  setRascunho: (v: string) => void
  /**
   * A geração por IA da seção.
   *
   * <p>Vem de cima porque é o editor que sabe pedir e receber. O rascunho da
   * plataforma **não substitui** a IA: os dois ficam lado a lado, e o texto já
   * escrito é o que o modelo recebe como base.
   */
  gerando: boolean
  onGerarComIa: () => void
  /** O documento aberto: o TR, o edital e o aviso não levam o orçamento sigiloso (§175). */
  tipo?: TipoDocumento
}

/** Renderiza o painel da seção, quando ela tiver um. */
export function PainelDaSecao(props: PainelProps) {
  const painel: PainelSecao | undefined = props.secao.painel
  if (painel === "necessidade") return <PainelNecessidade {...props} />
  if (painel === "quantidades") return <PainelQuantidades {...props} />
  if (painel === "valor") return <PainelValor {...props} />
  return null
}

/**
 * A necessidade pública — ETP, Art. 18, § 1º, I; TR, Art. 6º, XXIII, 'b'.
 *
 * <p>Serve os dois: a fundamentação do TR referencia o ETP e demonstra a mesma
 * necessidade. O painel se rotula pela seção que o hospeda, e por isso cita o
 * fundamento certo em cada documento.
 *
 * <p>A seção pede o <b>problema</b> sob a perspectiva do interesse público, e
 * não a solução pretendida. Nada disso a plataforma sabe: ela sabe o objeto que
 * o processo declarou, quais secretarias formalizaram a demanda e o que cada
 * uma pediu — e é com isso que monta o parágrafo de abertura, deixando entre
 * colchetes exatamente o que só quem conduz o processo pode escrever.
 *
 * <p>Rascunho, e dito como rascunho. Escrever a necessidade por inferência e
 * apresentá-la como pronta seria a plataforma assinando no lugar de quem
 * responde pelo documento.
 */
function PainelNecessidade({
  secao,
  processoId,
  rascunho,
  setRascunho,
  gerando,
  onGerarComIa,
}: PainelProps) {
  const processo = useProcesso(processoId)
  const dfds = useDfdsDoProcesso(processoId)
  const showToast = useToast()

  const registrados = dfds.data ?? []
  const temBase = processo.data != null && registrados.length > 0

  return (
    <SectionBlock title={secao.titulo} hint={secao.hint ?? ""}>
      <div className="flex flex-col gap-3">
        <FormField label="Descrição da Necessidade" required>
          <CampoDaSecao
            texto={rascunho}
            onChange={setRascunho}
            rows={10}
            placeholder="Descreva o problema a ser resolvido, e não a solução pretendida..."
          />
        </FormField>

        <CaminhosDaSecao
          gerando={gerando}
          onGerarComIa={onGerarComIa}
          texto={rascunho}
          setTexto={setRascunho}
          preenchimentos={
            temBase
              ? [
                  dadosDoProcesso("monta o parágrafo a partir do objeto e dos DFDs.", () => {
                    const texto = rascunhoDaNecessidade(processo.data!, registrados)
                    showToast("Rascunho escrito a partir do processo. Revise antes de salvar.")
                    return texto
                  }),
                ]
              : []
          }
        />
      </div>
    </SectionBlock>
  )
}

/**
 * O rascunho da necessidade a partir do que o processo já registrou.
 *
 * <p>Afirma só o que está registrado — objeto, secretarias requisitantes, itens
 * — e marca entre colchetes o que é juízo: o problema, a consequência de não
 * contratar e o alinhamento com o planejamento da unidade.
 */
export function rascunhoDaNecessidade(processo: Processo, dfds: DfdAnexado[]): string {
  const secretarias = [...new Set(dfds.map((dfd) => dfd.secretaria))]
  const origem =
    secretarias.length === 1
      ? `pela ${secretarias[0]}`
      : `pelas seguintes secretarias requisitantes: ${secretarias.join(", ")}`
  const partes = [
    `A presente contratação tem por objeto ${processo.objetoDemanda ?? processo.objeto}, `
      + `demanda formalizada ${origem} por meio dos respectivos Documentos de Formalização de `
      + "Demanda juntados a este processo.",
    "[Descrever o problema a ser resolvido sob a perspectiva do interesse público: a situação "
      + "atual, o que ela impede ou compromete no serviço prestado, e a consequência de a "
      + "contratação não se realizar.]",
  ]
  const itens = dfds.flatMap((dfd) => dfd.itens.map((item) => item.descricao))
  if (itens.length > 0) {
    partes.push(
      `A necessidade compreende ${itens.length === 1 ? "o item" : "os itens"}: `
        + `${[...new Set(itens)].join("; ")}.`,
    )
  }
  partes.push(
    "[Indicar o alinhamento da contratação com o planejamento da unidade e com os instrumentos "
      + "de planejamento do órgão.]",
  )
  return partes.join("\n")
}

/**
 * As quantidades — ETP, Art. 18, § 1º, IV; TR, Art. 6º, XXIII, 'a'.
 *
 * <p>Serve os dois: o objeto do TR se define "com natureza, quantitativos e
 * unidades de medida", que é a mesma consolidação dos DFDs.
 *
 * <p>Os números vêm dos itens que as secretarias pediram nos DFDs, somados pelo
 * servidor. Antes eram três campos com valores fixos do protótipo — 150,00,
 * "Unidade", "12 meses" — que ninguém digitava e nada salvava: a tela exibia
 * quantidade inventada numa peça que vai ao controle.
 *
 * <p>O que a lei pede aqui é a <b>memória de cálculo</b>, e é ela que a seção
 * guarda. A plataforma escreve o rascunho a partir da consolidação — item,
 * quantidade e secretaria de origem —, e quem assina revisa. Sem itens
 * informados, não há o que rascunhar, e a tela diz onde informá-los.
 */
function PainelQuantidades({
  secao,
  processoId,
  rascunho,
  setRascunho,
  gerando,
  onGerarComIa,
}: PainelProps) {
  const consolidacao = useConsolidacaoDaDemanda(processoId)
  const showToast = useToast()

  const itens = consolidacao.data?.itens ?? []
  // A solução que compra outra coisa entra na memória com tudo o que se compra e a conta que a liga aos DFDs (§181).
  const alternativas = useAlternativasDeMercado(processoId)
  const escolhida = alternativas.isSuccess
    ? alternativas.data.find((alternativa) => alternativa.selecionada && alternativa.itens.length > 0)
    : undefined
  const solucao = escolhida && {
    nome: escolhida.nome,
    compra: itensDaCompra(escolhida.itens, consolidacao.data?.itensCotados ?? []),
  }
  // Em erro ou em releitura não se sabe o que se compra agora, e a memória gravaria a quantidade errada.
  const sabeOQueSeCompra =
    consolidacao.isSuccess && !consolidacao.isFetching && alternativas.isSuccess && !alternativas.isFetching

  return (
    <SectionBlock title={secao.titulo} hint={secao.hint ?? ""}>
      {consolidacao.isPending ? (
        <InlineSpinner label="Somando o que as secretarias pediram..." />
      ) : consolidacao.isError ? (
        <InfoBanner tone="warning">
          Não foi possível carregar a demanda consolidada.
        </InfoBanner>
      ) : itens.length === 0 ? (
        <InfoBanner tone="warning">{SEM_ITENS_NOS_DFDS}</InfoBanner>
      ) : (
        <div className="flex flex-col gap-3">
          <TabelaDeQuantidades itens={itens} />
          {solucao && (
            <InfoBanner tone="info">
              {`Na solução escolhida (${solucao.nome}), cota-se: ${solucao.compra
                .map((item) =>
                  item.quantidade === null
                    ? `${item.descricao}, quantidade não somável`
                    : `${item.descricao}, ${formatNumeroBR(item.quantidade)} ${rotuloDaUnidade(item.unidade)}`,
                )
                .join("; ")}.`}
            </InfoBanner>
          )}
          {alternativas.isError && (
            <InfoBanner tone="warning">
              Não foi possível carregar a solução escolhida, e a memória depende dela. Recarregue a página.
            </InfoBanner>
          )}
        </div>
      )}

      <div className="mt-4">
        <FormField label="Memória de Cálculo" required>
          <CampoDaSecao
            texto={rascunho}
            onChange={setRascunho}
            rows={8}
            placeholder="Ex: Quantidade estimada com base no levantamento realizado junto às 30 unidades escolares da rede municipal. Média de 5 equipamentos por unidade, considerando substituição de equipamentos com mais de 8 anos de uso..."
          />
        </FormField>
      </div>

      <div className="mt-3">
        <CaminhosDaSecao
          gerando={gerando}
          onGerarComIa={onGerarComIa}
          texto={rascunho}
          setTexto={setRascunho}
          preenchimentos={
            itens.length > 0 && sabeOQueSeCompra
              ? [
                  dadosDoProcesso("escreve a memória a partir das quantidades dos DFDs.", () => {
                    const texto = memoriaDasQuantidades(itens, solucao)
                    showToast("Memória de cálculo preenchida a partir dos DFDs. Revise antes de salvar.")
                    return texto
                  }),
                ]
              : []
          }
        />
      </div>
    </SectionBlock>
  )
}

/** O que cada secretaria pediu e o total por item. */
function TabelaDeQuantidades({ itens }: { itens: ItemConsolidado[] }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-border">
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="bg-ice">
            <Th>Item</Th>
            <Th>Unidade</Th>
            <Th>Origem</Th>
            <Th>Total</Th>
          </tr>
        </thead>
        <tbody>
          {itens.map((item) => (
            <tr key={item.descricao} className="border-t border-border-soft">
              <td className="px-2.5 py-2 font-medium text-text-1">
                {item.descricao}
                {item.codigoCatalogo && (
                  <span className="block font-mono text-2xs font-normal text-text-muted">
                    CATMAT/CATSER {item.codigoCatalogo}
                  </span>
                )}
              </td>
              <td className="px-2.5 py-2 text-xs text-text-3">{rotuloDaUnidade(item.unidade)}</td>
              <td className="px-2.5 py-2 text-xs text-text-3">
                {item.porSecretaria
                  .map((o) => `${o.secretaria}: ${formatNumeroBR(o.quantidade)}`)
                  .join(" · ")}
              </td>
              <td className="px-2.5 py-2 font-mono text-xs font-semibold text-text-1">
                {/*
                  Unidades divergentes não somam: mostrar um total ali seria a
                  plataforma afirmando um número que ninguém pode usar.
                */}
                {item.somavel ? formatNumeroBR(item.total) : SEM_VALOR}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/**
 * O rascunho da memória de cálculo a partir da consolidação.
 *
 * <p>Diz de onde veio cada quantidade — é isso que a lei chama de memória — e
 * deixa entre colchetes o que só quem conduz o processo sabe: o critério que
 * levou àquela quantidade.
 */
export function memoriaDasQuantidades(
  itens: ItemConsolidado[],
  solucao?: { nome: string; compra: ItemDaCompra[] },
): string {
  // Em tabela (§100): uma linha por pedido de secretaria e, quando mais de uma
  // pediu o mesmo item, a linha do total dele. Unidades divergentes não somam,
  // e a linha do total diz isso em vez de afirmar um número.
  // A coluna do CATMAT/CATSER só entra quando algum item o tem (ADR-063 do back-end).
  const comCodigo = itens.some((item) => item.codigoCatalogo)
  const codigo = (item: ItemConsolidado) => (comCodigo ? [item.codigoCatalogo ?? ""] : [])
  const linhas = itens.flatMap((item) => [
    ...item.porSecretaria.map((o) => [
      item.descricao,
      ...codigo(item),
      o.secretaria,
      formatNumeroBR(o.quantidade),
      o.unidade,
    ]),
    ...(item.porSecretaria.length > 1
      ? [
          item.somavel
            ? [`Total de ${item.descricao}`, ...(comCodigo ? [""] : []), "", formatNumeroBR(item.total), item.unidade]
            : [
                `Total de ${item.descricao}`,
                ...(comCodigo ? [""] : []),
                "não somável: as secretarias usaram unidades diferentes",
                "",
                "",
              ],
        ]
      : []),
  ])
  return [
    "As quantidades abaixo resultam da consolidação dos Documentos de Formalização de Demanda "
      + "apresentados pelas secretarias requisitantes:",
    tabelaEmTexto([["Item", ...(comCodigo ? ["CATMAT/CATSER"] : []), "Secretaria", "Quantidade", "Unidade"], ...linhas]),
    ...(solucao ? [conversaoDaSolucao(solucao.nome, solucao.compra)] : []),
    "[Descrever o critério que fundamenta as quantidades (histórico de consumo, demanda "
      + "projetada, número de unidades atendidas) e os documentos que lhe dão suporte.]",
  ].join("\n")
}

/**
 * O valor estimado — ETP, Art. 18, § 1º, VI; TR, Art. 6º, XXIII, 'i'; e o
 * preço de referência da Cotação, Art. 23, caput.
 *
 * <p>Serve os três: é sempre o mesmo total, apurado dos mesmos itens, com a
 * mesma memória de cálculo e a mesma fonte de pesquisa de preços. Ter o painel
 * só no ETP obrigava a redigitar à mão, no TR e na Cotação, número que a
 * plataforma já tinha — e dois números digitados duas vezes divergem.
 *
 * <p>Antes eram três campos fixos do protótipo — 150,00 × R$ 3.233,33 =
 * R$ 484.999,50 — que não vinham do processo, não iam para lugar nenhum e
 * apareciam idênticos em toda contratação. Agora o total é calculado dos itens
 * que as secretarias pediram, item a item, e comparado com o valor que o
 * processo declarou na abertura: a diferença entre os dois é informação, e
 * escondê-la seria deixar a estimativa se contradizer em silêncio.
 *
 * <p>Item sem preço informado não vira zero — entra como pendência, porque zero
 * é um preço e "ninguém estimou" é outra coisa.
 */
function PainelValor({
  secao,
  processoId,
  rascunho,
  setRascunho,
  gerando,
  onGerarComIa,
  tipo,
}: PainelProps) {
  const sigilo = useOrcamentoSigiloso(processoId)
  // Com o orçamento sigiloso, este documento cita o art. 24 no lugar da memória de cálculo (§175).
  const semOrcamento = documentoSemOrcamento(tipo, sigilo.data?.sigiloso)
  const dfds = useDfdsDoProcesso(processoId)
  const consolidacao = useConsolidacaoDaDemanda(processoId)
  const processo = useProcesso(processoId)
  /*
    A forma de cálculo e a fonte são do processo (ADR-051 do back-end): ETP, TR
    e Cotação apuram pela mesma escolha. Antes o ETP seguia o método que a
    Cotação escreveu no texto dela, e a fonte vivia numa linha da memória —
    escrita à mão, a memória não a tinha, e a escolha se perdia ao salvar.
  */
  const estimativa = processo.data?.estimativa
  const fonte = estimativa?.fonte ?? ""
  // Só para trazer ao processo a escolha antiga, que vivia no texto da Cotação.
  const temCotacao = processo.data?.documentos.includes("Cotação") ?? false
  const secoesDaCotacao = useSecoes(temCotacao ? processoId : "", "Cotação")
  const memoriaDaCotacao =
    (secoesDaCotacao.data ?? []).find((secao) => secao.painel === "referencia")?.conteudo ?? ""
  const showToast = useToast()

  /*
    O preço vem da pesquisa quando ela existe.

    Antes vinha sempre do `unitPrice` que a secretaria digitou no DFD. Esse
    número é exigido — Decreto 10.947/2022, Art. 8º, IV —, mas a própria norma o
    chama de estimativa **preliminar**, obtida por **procedimento simplificado**,
    e ele serve ao PCA. O valor da contratação é o do Art. 23 e sai da pesquisa
    de preços (§74). Enquanto não houver coleta, a preliminar segue valendo — e a
    tela diz qual das duas está usando, em vez de apresentar as duas como a mesma
    coisa.
  */
  /*
    O preço apurado e o total da pesquisa vêm calculados do servidor da API (§166): é o mesmo número
    da Cotação e da capa do processo. Antes esta tela fazia a própria conta, e os três divergiam.
  */
  const referencia = usePrecoDeReferencia(processoId)
  /*
    Com a consulta em erro, o que ficou de uma leitura anterior não é o preço de agora: a tela mostra
    o erro, fica na estimativa preliminar e não afirma nada sobre a pesquisa.
  */
  const dadosDaReferencia = referencia.isError ? undefined : referencia.data
  const itensDaReferencia = dadosDaReferencia?.itens ?? []
  /*
    A forma de cálculo que rotula os números da pesquisa é a da própria resposta do servidor: o
    rótulo e o número saem do mesmo cálculo. Lida do processo, ela podia estar um passo atrás ou à
    frente do preço, e a memória diria "estimativa preliminar" de um preço apurado. Sem forma
    declarada não há preço apurado: a tela fica na preliminar e pede a declaração (§166).

    A forma que esta versão da tela não conhece (servidor da API mais novo) está declarada: os preços e
    o total do servidor valem, a tela não nomeia a forma e não pede a declaração.
  */
  const metodoDaPesquisa = dadosDaReferencia?.metodo ?? null
  const formaDeclarada = metodoDaPesquisa != null || dadosDaReferencia?.formaDesconhecida === true
  const apuradoDe = (chave: string) =>
    itensDaReferencia.find((i) => i.subtotal != null && chaveDoItem(i.descricao) === chave)
  // Só conta o preço de item da demanda: o do item que saiu dela não entra na estimativa, com ou sem forma declarada.
  const pesquisaSemMetodo =
    !formaDeclarada
    && itensDaReferencia.some((i) => i.pendencia !== "fora-da-demanda" && i.considerados > 0)

  /*
    A solução escolhida pode comprar outra coisa (§181): o item do DFD que ela substitui sai da conta, e o
    dela entra, com a quantidade dela e sem preço preliminar. O item que está nos dois é o dela.
  */
  const pedidos = new Set((consolidacao.data?.itens ?? []).map((item) => chaveDoItem(item.descricao)))
  const daSolucao = consolidacao.data ? cotadosDaSolucao(consolidacao.data) : []
  const continuam = new Set(
    (consolidacao.data?.itensCotados ?? [])
      .filter((item) => !daSolucao.includes(item))
      .map((item) => chaveDoItem(item.descricao)),
  )
  const linhasCotadas = [
    ...(dfds.data ?? []).map((dfd) => ({
      nomeDoArquivo: dfd.nomeDoArquivo,
      secretaria: dfd.secretaria,
      itens: dfd.itens.filter((item) => {
        const chave = chaveDoItem(item.descricao)
        return !pedidos.has(chave) || continuam.has(chave)
      }),
    })),
    {
      nomeDoArquivo: "",
      secretaria: "",
      itens: daSolucao.map((item): ItemDoDfd => ({
        descricao: item.descricao,
        unidade: item.unidade,
        quantidade: formatNumeroBR(item.total),
        ...(item.codigoCatalogo ? { codigoCatalogo: item.codigoCatalogo } : {}),
      })),
    },
  ]
  const itens = linhasCotadas.flatMap((dfd) =>
    dfd.itens.map((item) => {
      const chave = chaveDoItem(item.descricao)
      const apurado = apuradoDe(chave)
      return {
        ...item,
        /** A chave do item na demanda consolidada: a mesma para as secretarias que o pediram. */
        chave,
        dfd: dfd.nomeDoArquivo,
        secretaria: dfd.secretaria,
        /** O item da pesquisa que apurou o preço deste, quando há. */
        apurado: apurado ?? null,
        /** O preço que vale para este item, e de onde ele veio. */
        precoApurado: apurado?.precoUnitario ?? null,
      }
    }),
  )
  const precificados = itens.filter((item) => item.precoApurado != null || item.valorUnitario)
  const daPesquisa = itens.filter((item) => item.precoApurado != null)
  // O total da pesquisa é o do servidor; o que ainda não tem preço apurado entra pela preliminar do DFD.
  const preliminarDoResto = precificados
    .filter((item) => item.precoApurado == null)
    .reduce((soma, item) => soma + parseValorBR(item.quantidade) * parseValorBR(item.valorUnitario ?? "0"), 0)
  const total = (daPesquisa.length > 0 ? (dadosDaReferencia?.total ?? 0) : 0) + preliminarDoResto
  const valorDeclarado = processo.data?.valorEstimado ?? 0
  // A Cotação concluída já diz de onde vieram os preços: o ETP e o TR não perguntam de novo (§199.4).
  const coletas = useColetasDoProcesso(processoId)
  const fontesDaCotacao = coletas.isSuccess && !coletas.isFetching ? fontesDaPesquisa(coletas.data) : null
  const cotacaoConcluida = dadosDaReferencia?.completo === true && !dadosDaReferencia.preliminar
  const somenteLeitura = useSomenteLeitura()

  /*
    A contagem é por item consolidado, como na capa do processo e no servidor da API: o mesmo item
    pedido por duas secretarias é um item só. A soma acima segue por linha de DFD, porque cada
    secretaria estimou o seu preço preliminar.
  */
  const consolidados = itens
    .filter((item, posicao) => itens.findIndex((outro) => outro.chave === item.chave) === posicao)
    .map((primeiro) => ({
      chave: primeiro.chave,
      descricao: primeiro.descricao,
      apurado: primeiro.apurado,
      linhas: itens.filter((item) => item.chave === primeiro.chave),
    }))
  const apurados = consolidados.filter((item) => item.apurado != null)
  // Entra no total pela preliminar o item sem preço apurado que algum DFD precificou.
  const naPreliminar = consolidados.filter(
    (item) => item.apurado == null && item.linhas.some((linha) => linha.valorUnitario),
  )
  /*
    Sem preço unitário: o item sem preço apurado que algum DFD não precificou. Quando outro DFD o
    precificou, ele entra no total por esse preço, e a tela diz de qual secretaria falta.
  */
  const semPreco = consolidados.flatMap((item) => {
    if (item.apurado != null) return []
    const faltam = item.linhas.filter((linha) => !linha.valorUnitario)
    if (faltam.length === 0) return []
    if (faltam.length === item.linhas.length) return [item.descricao]
    return [`${item.descricao} (${[...new Set(faltam.map((linha) => linha.secretaria))].join(", ")})`]
  })
  /*
    O item da demanda com preço coletado na Cotação e sem preço apurado, com o que falta nele: dizer
    "sem pesquisa" desse item seria falso. O item sem nenhum preço coletado é só contado. A forma de
    cálculo não declarada fica fora da lista, porque o aviso de declará-la já a diz.
  */
  const comPendencia = itensDaReferencia.flatMap((item) =>
    item.coletados > 0
    && item.pendencia != null
    && item.pendencia !== "fora-da-demanda"
    && item.pendencia !== "sem-metodo"
      ? [{ itemId: item.itemId, descricao: item.descricao, motivo: PENDENCIA_DO_ITEM[item.pendencia] }]
      : [],
  )
  /*
    A memória só é escrita com a demanda e o preço de referência lidos: antes disso o total é provisório.
    A releitura em voo conta como não lido: o número em cache pode ser o de antes de um preço
    desconsiderado na Cotação, e a memória o gravaria no documento. O total segue na tela e troca
    quando a resposta chega; o "Preencher" volta com ela.
  */
  const erroDosItens = dfds.error ?? consolidacao.error
  const comOsNumeros = dfds.isSuccess && consolidacao.isSuccess && !consolidacao.isFetching && referencia.isSuccess && !referencia.isFetching && !sigilo.isPending

  /*
    As linhas da memória. O item com preço apurado entra uma vez, com a quantidade consolidada, o
    preço e o valor total do servidor: duas secretarias que pedem o mesmo item são uma linha só, e o
    valor dela é o da Cotação, centavo a centavo. Refeita aqui, a conta de 1.250,50 m a R$ 4,85 dava
    R$ 6.064,92 na linha e R$ 6.064,93 no total. O item ainda na preliminar entra como cada DFD o pediu.
  */
  const linhasDaMemoria = () => {
    const escritos = new Set<string>()
    return precificados.flatMap((item): LinhaDaMemoriaDoValor[] => {
      const apurado = item.apurado
      if (apurado == null) {
        return [
          {
            descricao: item.descricao,
            unidade: item.unidade,
            quantidade: item.quantidade,
            valorUnitario: item.valorUnitario,
            ...(item.codigoCatalogo ? { codigoCatalogo: item.codigoCatalogo } : {}),
          },
        ]
      }
      if (escritos.has(apurado.itemId)) return []
      escritos.add(apurado.itemId)
      // O código do catálogo é o do primeiro DFD que o informou, como na consolidação.
      const codigoCatalogo = itens.find(
        (outro) => outro.apurado?.itemId === apurado.itemId && outro.codigoCatalogo,
      )?.codigoCatalogo
      return [
        {
          descricao: item.descricao,
          unidade: item.unidade,
          quantidade: apurado.quantidade == null ? item.quantidade : formatNumeroBR(apurado.quantidade),
          precoApurado: apurado.precoUnitario,
          subtotalApurado: apurado.subtotal,
          precosColetados: apurado.considerados,
          ...(codigoCatalogo ? { codigoCatalogo } : {}),
        },
      ]
    })
  }

  return (
    <SectionBlock title={secao.titulo} hint={secao.hint ?? ""}>
      {erroDosItens ? (
        // A consulta em erro não é demanda vazia: a tela não diz que o processo não tem itens.
        <InfoBanner tone="warning">
          {fraseDoErro("Não foi possível carregar os itens dos DFDs.", erroDosItens)}
        </InfoBanner>
      ) : dfds.isPending || consolidacao.isPending || referencia.isPending || processo.isPending ? (
        <InlineSpinner label="Somando os itens precificados..." />
      ) : itens.length === 0 ? (
        <InfoBanner tone="warning">{SEM_ITENS_NOS_DFDS}</InfoBanner>
      ) : (
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <ValorApurado
              rotulo="Total dos itens precificados"
              valor={total}
              preliminar={dadosDaReferencia?.preliminar === true && daPesquisa.length > 0}
              detalhe={
                apurados.length > 0 && formaDeclarada
                  ? `${apurados.length} de ${consolidados.length} ${consolidados.length === 1 ? "item" : "itens"} com preço apurado na pesquisa${metodoDaPesquisa == null ? "" : ` (${ROTULO_DO_METODO[metodoDaPesquisa].toLowerCase()})`}`
                  : `${apurados.length + naPreliminar.length} de ${consolidados.length} ${consolidados.length === 1 ? "item" : "itens"} com preço informado`
              }
            />
            <ValorApurado
              rotulo="Valor declarado no processo"
              valor={valorDeclarado}
              detalhe={
                total === 0 || valorDeclarado === 0
                  ? "Sem base de comparação"
                  : Math.abs(valorDeclarado - total) < 0.01
                    ? "Igual ao total dos itens"
                    : `Diferença de ${formatBRL(Math.abs(valorDeclarado - total))} (${total > valorDeclarado ? "acima" : "abaixo"} do declarado)`
              }
            />
          </div>

          {referencia.isError && (
            // A mesma frase do painel da Cotação, com a mensagem do erro quando houver.
            <InfoBanner tone="warning">
              {fraseDoErro("Não foi possível calcular o preço de referência.", referencia.error)}
            </InfoBanner>
          )}

          {pesquisaSemMetodo && (
            <InfoBanner tone="warning">
              Há preços coletados na Cotação. Declare a forma de cálculo abaixo para usá-los na estimativa.
            </InfoBanner>
          )}

          {!pesquisaSemMetodo && naPreliminar.length > 0 && (
            <InfoBanner tone="info">
              {referencia.isError
                ? "Total com o preço preliminar dos DFDs."
                : apurados.length === 0
                  ? "Total com o preço preliminar dos DFDs, sem preço apurado na Cotação."
                  : `${naPreliminar.length} item(ns) com o preço preliminar do DFD, sem preço apurado na Cotação.`}
            </InfoBanner>
          )}

          {comPendencia.length > 0 && (
            <InfoBanner tone="warning">
              <p className="m-0">Com preço coletado na Cotação e sem preço apurado:</p>
              <ul className="m-0 mt-1 flex list-disc flex-col gap-0.5 pl-4">
                {comPendencia.map((item) => (
                  <li key={item.itemId}>{`${item.descricao}: ${item.motivo}`}</li>
                ))}
              </ul>
            </InfoBanner>
          )}

          {semPreco.length > 0 && (
            <InfoBanner tone="warning">
              Sem preço unitário: {semPreco.join(", ")}.
            </InfoBanner>
          )}

        </div>
      )}

      <div className="mt-4">
        <EstimativaDoProcesso
          processoId={processoId}
          legado={{
            metodo: metodoCitado(memoriaDaCotacao) ?? metodoCitado(rascunho),
            fonte: fonteDeclarada(rascunho) ?? (cotacaoConcluida && !somenteLeitura ? fontesDaCotacao : null),
          }}
          fontesDaCotacao={fontesDaCotacao}
        />
      </div>

      <div className="mt-4">
        <FormField label="Memória de Cálculo" required>
          <CampoDaSecao
            texto={rascunho}
            onChange={setRascunho}
            rows={8}
            placeholder="Ex: Valor de referência apurado pela mediana de 5 preços coletados no PNCP entre 01/06 e 15/06, desconsiderado 1 preço, com o motivo..."
          />
        </FormField>
      </div>

      {!semOrcamento && (
        <AvisoDaMemoria
          rascunho={rascunho}
          setRascunho={setRascunho}
          estimativa={estimativa}
          comPesquisa={daPesquisa.length > 0}
        />
      )}

      {!semOrcamento && comOsNumeros && precificados.length > 0 && fonte.trim() === "" && (
        <p className="mt-4 m-0 text-xs text-text-muted">
          Escolha a fonte para escrever a memória a partir dos itens.
        </p>
      )}

      {!semOrcamento && referencia.isError && precificados.length > 0 && (
        <p className="mt-4 m-0 text-xs text-text-muted">
          A memória a partir dos itens depende do preço de referência. Recarregue a página.
        </p>
      )}

      <div className="mt-3">
        <CaminhosDaSecao
          gerando={gerando}
          onGerarComIa={onGerarComIa}
          texto={rascunho}
          setTexto={setRascunho}
          preenchimentos={
            /*
              Sem a fonte não há rascunho a montar: o parágrafo afirma de onde
              saiu o preço, e escrevê-lo sem isso deixaria a lacuna que o
              Art. 23, § 1º não admite. Sem o preço de referência lido também não:
              a memória chamaria de preliminar um preço que a pesquisa pode ter apurado.
            */
            semOrcamento
              ? [
                  dadosDoProcesso("cita o art. 24 no lugar do valor.", () => {
                    showToast("Texto do orçamento sigiloso preenchido. Revise antes de salvar.")
                    return TEXTO_DO_ORCAMENTO_SIGILOSO
                  }),
                ]
              : comOsNumeros && precificados.length > 0 && fonte.trim() !== ""
              ? [
                  dadosDoProcesso("escreve a memória a partir dos itens precificados.", () => {
                    const texto = memoriaDoValor(
                      linhasDaMemoria(),
                      total,
                      valorDeclarado,
                      fonte,
                      metodoDaPesquisa,
                      pesquisaSemMetodo,
                      daSolucao.length > 0,
                    )
                    showToast("Memória de cálculo preenchida a partir dos itens. Revise antes de salvar.")
                    return texto
                  }),
                ]
              : []
          }
        />
      </div>
    </SectionBlock>
  )
}


/** Um número apurado, com a conta que o produziu logo abaixo. */
function ValorApurado({
  rotulo,
  valor,
  detalhe,
  preliminar = false,
}: {
  rotulo: string
  valor: number
  detalhe: string
  /** Tem preço da pesquisa, e falta concluir a Cotação com ele (§199). */
  preliminar?: boolean
}) {
  return (
    <div className="rounded-xl border border-border bg-ice px-4 py-3.5">
      <div className="text-2xs font-semibold tracking-caps text-text-muted uppercase">{rotulo}</div>
      <div className="mt-1 font-mono text-lg font-bold text-petroleum">{formatBRL(valor)}</div>
      <div className="mt-0.5 text-xs text-text-3">{detalhe}</div>
      {preliminar && <ValorPreliminar />}
    </div>
  )
}

/** Uma linha da memória do valor: o item, a quantidade e o preço que vale para ele. */
interface LinhaDaMemoriaDoValor {
  descricao: string
  unidade: string
  quantidade: string
  valorUnitario?: string
  precoApurado?: number | null
  /** O valor total do item apurado, como o servidor da API o calculou: a memória não refaz a conta (§166). */
  subtotalApurado?: number | null
  precosColetados?: number
  codigoCatalogo?: string
}

/**
 * O rascunho da memória de cálculo a partir dos itens precificados.
 *
 * <p>Cada linha diz **de onde veio o preço**: da pesquisa, com quantos preços e
 * por qual método (Art. 6º da IN SEGES/ME nº 65/2021), ou da estimativa
 * preliminar do DFD, que o Decreto 10.947/2022, Art. 8º, IV obtém por
 * procedimento simplificado. Apresentá-las como a mesma coisa faria a memória
 * afirmar uma pesquisa que não houve.
 */
export function memoriaDoValor(
  itens: LinhaDaMemoriaDoValor[],
  total: number,
  declarado: number,
  fonte: string,
  /**
   * `null` enquanto a forma de cálculo não foi declarada (§138), e também quando ela está declarada e
   * esta versão da tela não sabe nomeá-la: aí o item traz o preço apurado, e a origem não cita a forma.
   */
  metodo: MetodoDeApuracao | null = null,
  /** Há preços coletados, mas a forma de cálculo não foi declarada: a pesquisa ainda não entra (§166). */
  pesquisaSemMetodo = false,
  /** A solução escolhida compra item que não é o dos DFDs (§181). */
  comSolucao = false,
): string {
  const quantidades = comSolucao
    ? "quantidades dos Documentos de Formalização de Demanda e da solução escolhida:"
    : "quantidades consolidadas dos Documentos de Formalização de Demanda:"
  // Em tabela (§100). A origem de cada preço fica na linha dele, com a frase
  // do método por extenso: é ela que a estimativa relê (metodoCitado) e troca
  // quando o método do processo muda (memoriaEmDia).
  const comCodigo = itens.some((item) => item.codigoCatalogo)
  const linhas = itens.map((item) => {
    const unitario = item.precoApurado ?? parseValorBR(item.valorUnitario ?? "0")
    const subtotal =
      item.precoApurado != null && item.subtotalApurado != null
        ? item.subtotalApurado
        : parseValorBR(item.quantidade) * unitario
    // Sem forma de cálculo declarada não há preço apurado: nenhuma média é assumida (§166). O preço
    // apurado sem o nome da forma é o da forma que a tela não conhece: a origem são os preços considerados.
    const origem =
      item.precoApurado == null
        ? "estimativa preliminar do DFD"
        : metodo == null
          ? `preço apurado de ${item.precosColetados} preço(s) considerado(s)`
          : `${ROTULO_DO_METODO[metodo].toLowerCase()} de ${item.precosColetados} preço(s) considerado(s)`
    return [
      item.descricao,
      ...(comCodigo ? [item.codigoCatalogo ?? ""] : []),
      item.quantidade,
      item.unidade,
      formatPrecoUnitario(unitario),
      origem,
      formatBRL(subtotal),
    ]
  })
  const daPesquisa = itens.filter((item) => item.precoApurado != null).length
  const partes = [
    daPesquisa === itens.length
      ? "O valor estimado da contratação resulta dos preços unitários apurados na pesquisa de"
        + ` preços, aplicados às ${quantidades}`
      : "O valor estimado da contratação resulta dos preços unitários referenciais aplicados às "
        + quantidades,
    tabelaEmTexto([
      [
        "Item",
        ...(comCodigo ? ["CATMAT/CATSER"] : []),
        "Quantidade",
        "Unidade",
        "Preço unitário",
        "Origem do preço",
        "Valor total",
      ],
      ...linhas,
      ["Total", ...(comCodigo ? [""] : []), "", "", "", "", formatBRL(total)],
    ]),
    `Valor total estimado: ${formatBRL(total)}.`,
    ...(pesquisaSemMetodo
      ? [
          "[Declarar a forma de cálculo da estimativa (média, mediana ou menor preço) para usar os preços"
            + " coletados na pesquisa: até lá, o valor acima é o da estimativa preliminar do DFD.]",
        ]
      : []),
    ...(daPesquisa < itens.length
      ? [
          "[Concluir a pesquisa de preços dos itens ainda apoiados na estimativa preliminar do"
            + " DFD: o Art. 8º, IV do Decreto 10.947/2022 a obtém por procedimento simplificado,"
            + " para o plano de contratações, e o valor da contratação é o do Art. 23 da"
            + " Lei 14.133/21.]",
        ]
      : []),
  ]
  // O fundamento vai junto quando a fonte é um dos parâmetros da lei: é o que o
  // controle procura, e citá-lo por extenso é o padrão do documento.
  const fundamento = fundamentoDaFonte(fonte)
  partes.push(
    `${PREFIXO_DA_FONTE} ${fonte}${fundamento ? ` (${fundamento})` : ""}.`,
  )
  if (declarado > 0 && Math.abs(declarado - total) >= 0.01) {
    // A divergência é dito, e não escondida: o valor declarado consta do
    // processo, e quem lê depois vai comparar os dois de qualquer forma.
    partes.push(
      `O valor declarado no processo é de ${formatBRL(declarado)}. `
        + "[Justificar a diferença entre a estimativa apurada e o valor declarado.]",
    )
  }
  // O vocabulário é o da Cotação: o preço é desconsiderado no cálculo, com o motivo (§166).
  partes.push(
    "[Anexar os documentos de suporte da pesquisa de preços e registrar os preços desconsiderados,"
      + " com o motivo.]",
  )
  return partes.join("\n")
}

/**
 * Adesão a Ata de Registro de Preços — acompanha o Levantamento de Mercado
 * (Art. 18, § 1º, V), onde a adesão é avaliada como alternativa de solução.
 */
export function PainelATA({ processoId }: { processoId: string }) {
  const [aberto, setAberto] = useState(false)
  const [ataFile, setATAFile] = useState<string | null>(null)
  const [ataArquivo, setATAArquivo] = useState<File | null>(null)

  return (
    <div className="mt-5">
      <div className="on-dark flex flex-wrap items-start gap-4 rounded-card px-5 py-4.5 gradient-panel">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-on-dark-electric-chip text-electric">
          <IconFileText size={18} />
        </span>
        <div className="flex-1">
          <div className="mb-1 font-display text-md font-bold text-on-dark">A solução proposta é Adesão de ATA?</div>
          <p className="m-0 text-base text-on-dark-65">
            Anexe a ATA para a IA ler e apontar o que ela diz. Para procurar uma, use Buscar Atas e Compras Anteriores,
            abaixo. A escolha é sua.
          </p>
        </div>
        <Button size="sm" onClick={() => setAberto(!aberto)}>
          {aberto ? "Fechar" : "Anexar ATA"}
        </Button>
      </div>

      {aberto && (
        <div className="mt-2.5 rounded-card border border-border bg-surface px-5.5 py-5">
          <h4 className="m-0 mb-1 font-display text-md font-bold text-text-1">Leitura da Ata de Registro de Preços</h4>
          <FormField label="Anexar ATA" required>
            <div>
              <FileUpload
                file={ataFile}
                onChange={setATAFile}
                onArquivo={setATAArquivo}
                placeholder="Clique para selecionar a ATA (PDF ou DOCX)"
                accept=".pdf,.docx"
              />
              <RevisaoDaAta processoId={processoId} arquivo={ataArquivo} />
            </div>
          </FormField>
        </div>
      )}
      <LeiturasDaAtaGuardadas processoId={processoId} />
    </div>
  )
}
