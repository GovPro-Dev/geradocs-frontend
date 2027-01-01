"use client"

import Link from "next/link"

import { InfoBanner, SectionBlock, Tag } from "@/components/ui"
import { CaminhosDaSecao, dadosDoProcesso } from "@/components/documentos/caminhos-da-secao"
import { CampoDaSecao } from "@/components/documentos/campo-da-secao"
import { InlineSpinner } from "@/components/shared/estados"
import { ContratacaoPreliminar } from "@/components/shared/valor-preliminar"
import { useSomenteLeitura } from "@/components/shared/somente-leitura"
import {
  useDotacoesDoProcesso,
  useOrcamentoSigiloso,
  usePrevisaoNoPca,
  useProcesso,
  useValorDaContratacao,
} from "@/lib/api/hooks"
import type { DotacaoOrcamentaria } from "@/lib/api/procurement-client"
import { documentoSemOrcamento } from "@/lib/dominio/orcamento-sigiloso"
import { tabelaEmTexto } from "@/lib/dominio/tabela"
import { formatBRL, parseValorBR } from "@/lib/format"
import { focoNaRolagem } from "@/lib/navegador/foco-na-rolagem"
import type { SecaoDocumento, TipoDocumento } from "@/lib/types"

/**
 * A dotação orçamentária, na seção que a pede.
 *
 * <p>Um painel, três seções: a Adequação Orçamentária do TR (Art. 6º, XXIII,
 * 'j'), a Dotação Orçamentária do Edital (Art. 150) e a cláusula do contrato
 * (Art. 92, VIII). É o mesmo crédito nas três, e escrevê-lo à mão em cada uma é
 * como duas delas passam a discordar.
 *
 * <p>O crédito não é declarado aqui: é declarado no processo, uma vez. Esta tela
 * o mostra, confronta o total com o valor estimado — que é o que a palavra
 * "adequação" significa — e monta o parágrafo.
 *
 * <p><b>No TR a seção tem duas metades.</b> A alínea 'j' pede a dotação
 * <i>e</i> a previsão no PCA vigente; o Art. 150 e o Art. 92, VIII pedem só o
 * crédito. Por isso a verificação do PCA aparece no TR e não no Edital nem no
 * Contrato — mostrar metade da seção e chamá-la de pronta seria pior do que não
 * ajudar.
 */
export function PainelDotacao({
  secao,
  processoId,
  rascunho,
  setRascunho,
  gerando,
  onGerarComIa,
  comPrevisaoNoPca = false,
  tipo,
}: {
  secao: SecaoDocumento
  processoId: string
  rascunho: string
  setRascunho: (v: string) => void
  gerando: boolean
  onGerarComIa: () => void
  /** Só o TR: a alínea 'j' pede a dotação **e** a previsão no PCA vigente. */
  comPrevisaoNoPca?: boolean
  /** O documento aberto: o TR, o edital e o aviso não levam o orçamento sigiloso (§175). */
  tipo?: TipoDocumento
}) {
  const somenteLeitura = useSomenteLeitura()
  const dotacoes = useDotacoesDoProcesso(processoId)
  const processo = useProcesso(processoId)
  const { verificacao } = usePrevisaoNoPca(comPrevisaoNoPca ? processoId : "")
  // O valor é o mesmo da capa e dos outros documentos (§175): o da pesquisa completa, ou o declarado.
  const valor = useValorDaContratacao(processoId)
  const sigilo = useOrcamentoSigiloso(processoId)
  const semOrcamento = documentoSemOrcamento(tipo, sigilo.data?.sigiloso)

  if (dotacoes.isPending || processo.isPending || valor.isPending || sigilo.isPending) {
    return (
      <SectionBlock hint={secao.hint ?? ""}>
        <InlineSpinner label="Consultando a dotação orçamentária do processo..." />
      </SectionBlock>
    )
  }

  const creditos = dotacoes.data ?? []
  const total = creditos.reduce((soma, d) => soma + parseValorBR(d.valor), 0)
  const estimado = valor.data?.valor ?? processo.data?.valorEstimado ?? 0
  const falta = estimado - total
  const pca = comPrevisaoNoPca ? (verificacao.data ?? null) : null
  const previstos = pca?.achados.filter((a) => a.previsto).length ?? 0

  return (
    <SectionBlock hint={secao.hint ?? ""}>
      <div className="flex flex-col gap-3.5">
        {creditos.length === 0 ? (
          <InfoBanner tone="warning">
            Nenhuma dotação declarada (Art. 150, Lei 14.133/21).
            {!somenteLeitura && (
              <>
                {" "}
                <Link
                  href={`/processos/detalhe?id=${encodeURIComponent(processoId)}`}
                  className="font-semibold underline"
                >
                  Declare no processo
                </Link>
                .
              </>
            )}
          </InfoBanner>
        ) : (
          <>
            <TabelaDeCreditos creditos={creditos} />
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-ice px-3.5 py-3">
              <span className="text-sm text-text-3">
                Total dos créditos{" "}
                <strong className="font-mono text-base text-petroleum">{formatBRL(total)}</strong> ·
                valor estimado{" "}
                <strong className="font-mono text-base text-petroleum">
                  {formatBRL(estimado)}
                </strong>
                <ContratacaoPreliminar processoId={processoId} />
              </span>
              {falta > 0 ? (
                <Tag tone="warning">Faltam {formatBRL(falta)} para cobrir a despesa</Tag>
              ) : (
                <Tag tone="success">A despesa está coberta</Tag>
              )}
            </div>
          </>
        )}

        {pca && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface px-3.5 py-3">
            <span className="text-sm text-text-3">
              Previsão no PCA {pca.exercicio}:{" "}
              <strong className="text-text-1">
                {previstos} de {pca.achados.length}
              </strong>{" "}
              {pca.achados.length === 1 ? "demanda prevista" : "demandas previstas"}
            </span>
            {pca.previsto ? (
              // O que só o servidor informou não foi encontrado no plano, e a tela não diz que foi.
              pca.achados.every((a) => a.noPlano) ? (
                <Tag tone="success">A contratação consta do plano</Tag>
              ) : (
                <Tag tone="info">Previsão informada por você, não conferida no plano</Tag>
              )
            ) : (
              <Tag tone="warning">Há demanda sem previsão: justifique na seção</Tag>
            )}
          </div>
        )}

        <CampoDaSecao
          texto={rascunho}
          onChange={setRascunho}
          rows={6}
          ariaLabel={secao.titulo}
          placeholder="Preencha o conteúdo desta seção..."
        />

        <CaminhosDaSecao
          gerando={gerando}
          onGerarComIa={onGerarComIa}
          texto={rascunho}
          setTexto={setRascunho}
          preenchimentos={
            creditos.length > 0
              ? [
                  dadosDoProcesso("escreve a partir dos créditos orçamentários declarados.", () =>
                    semOrcamento
                      ? textoDaDotacaoSemValor(creditos, pca?.citacao)
                      : textoDaDotacao(creditos, total, estimado, pca?.citacao),
                  ),
                ]
              : []
          }
        />
      </div>
    </SectionBlock>
  )
}

function TabelaDeCreditos({ creditos }: { creditos: DotacaoOrcamentaria[] }) {
  return (
    <div ref={focoNaRolagem} className="overflow-x-auto">
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-b border-border text-left text-xs text-text-muted uppercase">
            <th className="py-2 pr-3 font-semibold">Programa de Trabalho</th>
            <th className="py-2 pr-3 font-semibold">Natureza da Despesa</th>
            <th className="py-2 pr-3 font-semibold">Fonte</th>
            <th className="py-2 pr-3 font-semibold">Exercício</th>
            <th className="py-2 text-right font-semibold">Valor</th>
          </tr>
        </thead>
        <tbody>
          {creditos.map((credito) => (
            <tr key={credito.id} className="border-b border-border-soft">
              <td className="py-2 pr-3 font-mono text-text-1">{credito.programaDeTrabalho}</td>
              <td className="py-2 pr-3 text-text-3">{credito.naturezaDaDespesa}</td>
              <td className="py-2 pr-3 text-text-3">{credito.fonteDeRecurso}</td>
              <td className="py-2 pr-3 font-mono text-text-3">{credito.exercicio}</td>
              <td className="py-2 text-right font-mono font-semibold text-petroleum">
                {formatBRL(parseValorBR(credito.valor))}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/**
 * O parágrafo da seção, montado dos créditos declarados.
 *
 * <p>Cita cada crédito com a classificação funcional programática e a natureza
 * da despesa, que é o que o Art. 92, VIII exige nome por nome. E quando os
 * créditos não cobrem o valor estimado, deixa a lacuna em colchetes em vez de
 * afirmar adequação que os números não sustentam.
 */
export function textoDaDotacao(
  creditos: DotacaoOrcamentaria[],
  total: number,
  estimado: number,
  /** A citação do PCA, só no TR: a alínea 'j' pede as duas metades. */
  previsaoNoPca?: string,
): string {
  // Em tabela (§100): cada crédito com a classificação que o Art. 92, VIII
  // pede. A coluna da ficha só entra quando algum crédito a tem.
  const comFicha = creditos.some((c) => c.ficha)
  const tabela = tabelaEmTexto([
    [
      "Unidade orçamentária",
      "Programa de trabalho",
      "Natureza da despesa",
      "Fonte",
      ...(comFicha ? ["Ficha"] : []),
      "Exercício",
      "Valor",
    ],
    ...creditos.map((c) => [
      c.unidadeOrcamentaria,
      c.programaDeTrabalho,
      c.naturezaDaDespesa,
      c.fonteDeRecurso,
      ...(comFicha ? [c.ficha ?? ""] : []),
      String(c.exercicio),
      formatBRL(parseValorBR(c.valor)),
    ]),
    ...(creditos.length > 1 ? [["Total", "", "", "", ...(comFicha ? [""] : []), "", formatBRL(total)]] : []),
  ])
  const falta = estimado - total
  return [
    "A despesa decorrente desta contratação correrá à conta dos seguintes créditos"
      + " orçamentários, na forma do Art. 92, VIII, da Lei 14.133/21:",
    tabela,
    `Total dos créditos indicados: ${formatBRL(total)}.`
      + ` Valor estimado da contratação: ${formatBRL(estimado)}.`,
    falta > 0
      ? `[Justificar a diferença de ${formatBRL(falta)} entre os créditos indicados e o valor`
        + " estimado, ou declarar os créditos restantes: o Art. 150 da Lei 14.133/21 exige a"
        + " indicação dos créditos para pagamento das parcelas contratuais vincendas no"
        + " exercício.]"
      : "Os créditos indicados suportam integralmente a despesa estimada no exercício.",
    // A outra metade da alínea 'j'. Vazia nos demais documentos, que não a pedem.
    ...(previsaoNoPca ? [previsaoNoPca] : []),
  ].join("\n")
}

/**
 * O parágrafo da dotação no documento que o fornecedor lê, com o orçamento sigiloso (§175): os créditos saem
 * identificados, sem o montante, que deixaria deduzir o valor estimado.
 */
export function textoDaDotacaoSemValor(creditos: DotacaoOrcamentaria[], previsaoNoPca?: string): string {
  const comFicha = creditos.some((c) => c.ficha)
  return [
    "A despesa decorrente desta contratação correrá à conta dos seguintes créditos"
      + " orçamentários, na forma do Art. 92, VIII, da Lei 14.133/21:",
    tabelaEmTexto([
      [
        "Unidade orçamentária",
        "Programa de trabalho",
        "Natureza da despesa",
        "Fonte",
        ...(comFicha ? ["Ficha"] : []),
        "Exercício",
      ],
      ...creditos.map((c) => [
        c.unidadeOrcamentaria,
        c.programaDeTrabalho,
        c.naturezaDaDespesa,
        c.fonteDeRecurso,
        ...(comFicha ? [c.ficha ?? ""] : []),
        String(c.exercicio),
      ]),
    ]),
    "O montante dos créditos não é divulgado: o orçamento estimado é sigiloso, nos termos do art. 24 da"
      + " Lei nº 14.133/2021.",
    ...(previsaoNoPca ? [previsaoNoPca] : []),
  ].join("\n")
}
