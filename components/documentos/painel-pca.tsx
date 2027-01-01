"use client"

import Link from "next/link"
import { useId, useState } from "react"

import { Button, FormField, InfoBanner, Input, SectionBlock, Textarea, ValidationMsg } from "@/components/ui"
import { Lista } from "@/components/shared/lista"
import { LinhaDeAtencao } from "@/components/shared/linha-de-atencao"
import { IconSparkles } from "@/components/ui/icons"
import { CaminhosDaSecao, dadosDoProcesso } from "@/components/documentos/caminhos-da-secao"
import { CampoDaSecao } from "@/components/documentos/campo-da-secao"
import { InlineSpinner } from "@/components/shared/estados"
import { useToast } from "@/components/shared/providers"
import { RascunhoRecuperado } from "@/components/shared/rascunho-recuperado"
import { ContratacaoPreliminar } from "@/components/shared/valor-preliminar"
import { useSomenteLeitura } from "@/components/shared/somente-leitura"
import {
  FORMA_DA_PREVISAO,
  type AchadoDoPca,
  type CandidatoDoPca,
  type ComparacaoComOPca,
  type SugestaoDoPca,
} from "@/lib/api/pca-client"
import { useEstadoDaIa, usePerfil, usePrevisaoNoPca, useSugerirItensDoPca } from "@/lib/api/hooks"
import { ehLimiteDaIa } from "@/lib/api/limite-da-ia"
import { formatBRL, formatNumeroBR, formatPercentualBR } from "@/lib/format"
import { useAbrirOQueTemRascunho, useRascunhoLocal } from "@/lib/navegador/rascunho-local"
import type { SecaoDocumento } from "@/lib/types"

/**
 * Demonstração da Previsão no PCA — Art. 18, § 1º, II, Lei 14.133/21.
 *
 * O inciso pede **demonstração**, e demonstrar é apontar o item. Por isso o
 * painel não se contenta com um "sim, está previsto": ou a plataforma encontrou
 * o item no plano anexado, ou o servidor informa qual é.
 *
 * Item fora do plano **não trava**. Contratação fora do PCA existe e exige
 * justificativa, não bloqueio — e travar transformaria orientação em obstáculo,
 * que é o que fez o fluxo de aprovação sair do produto (§24).
 *
 * A tela distingue "encontrado" de "informado por você". Fundir os dois faria a
 * plataforma parecer ter conferido algo que ninguém conferiu (ADR-019).
 */
export function PainelPca({
  secao,
  processoId,
  rascunho,
  setRascunho,
  gerando,
  onGerarComIa,
}: {
  secao: SecaoDocumento
  processoId: string
  /** O texto da seção em edição — é ele que "Citar na seção" preenche. */
  rascunho: string
  setRascunho: (v: string) => void
  gerando: boolean
  onGerarComIa: () => void
}) {
  const { verificacao, marcar } = usePrevisaoNoPca(processoId)
  const sugerir = useSugerirItensDoPca(processoId)
  const estadoDaIa = useEstadoDaIa()
  const showToast = useToast()
  const somenteLeitura = useSomenteLeitura()
  const coordenador = usePerfil() === "coordenador"
  // A demanda que está sendo informada; nula quando não há formulário aberto.
  // Era um formulário só por processo, e a declaração valia para qualquer item
  // não encontrado — com todos encontrados, ela não se ligava a nada (ADR-038).
  const [informando, setInformando] = useState<string | null>(null)
  const [codigo, setCodigo] = useState("")
  const [nota, setNota] = useState("")

  /*
    O item digitado e não registrado volta depois de atualizar (§150), com o
    formulário da demanda aberto. A base é o que o formulário abre preenchido:
    o item já informado, ou vazio.
  */
  const chaveDaDemanda = (demanda: string) => `pca:${processoId}:${demanda}`
  const emEdicao = verificacao.data?.achados.find((achado) => achado.demanda === informando)
  const local = useRascunhoLocal(
    emEdicao ? chaveDaDemanda(emEdicao.demanda) : null,
    { codigo, nota },
    {
      codigo: emEdicao?.forma === "DECLARADA" ? (emEdicao.codigo ?? "") : "",
      nota: emEdicao?.notaDeclarada ?? "",
    },
    (valores) => {
      setCodigo(valores.codigo)
      setNota(valores.nota)
    },
  )
  useAbrirOQueTemRascunho(
    somenteLeitura ? null : verificacao.data?.achados,
    (achado) => chaveDaDemanda(achado.demanda),
    (achado) => setInformando(achado.demanda),
  )

  if (verificacao.isPending) {
    return (
      <SectionBlock hint={secao.hint ?? ""}>
        <InlineSpinner label="Consultando o Plano de Contratações Anual..." />
      </SectionBlock>
    )
  }
  if (verificacao.isError) {
    return (
      <SectionBlock hint={secao.hint ?? ""}>
        <InfoBanner tone="warning">
          Não foi possível consultar o PCA.
        </InfoBanner>
      </SectionBlock>
    )
  }

  const dados = verificacao.data
  const semPrevisao = dados.achados.filter((achado) => !achado.previsto)
  const podeSugerir =
    !somenteLeitura && estadoDaIa === "disponivel" && dados.plano !== null && semPrevisao.length > 0
  const erroDaIa = sugerir.isError && !ehLimiteDaIa(sugerir.error) ? sugerir.error : null
  const confirmar = (demanda: string, item: CandidatoDoPca, sugeridoPelaIa: boolean) =>
    marcar.mutate(
      { demanda, codigo: item.referencia, sugeridoPelaIa },
      {
        onSuccess: () => showToast(`${item.descricao}: item do PCA confirmado por você.`),
        onError: (erro) => showToast(erro.message || "Não foi possível confirmar o item."),
      },
    )

  return (
    <SectionBlock hint={secao.hint ?? ""}>
      <div className="flex flex-col gap-4">
        {dados.plano ? (
          <p className="m-0 text-sm text-text-muted">
            Conferido no <strong>PCA {dados.plano.ano}</strong> ({dados.plano.arquivo}).
          </p>
        ) : (
          /*
            O ano é dito porque é ele que resolve: o PCA de um exercício
            descreve o que o órgão pretende contratar naquele ano, e é contra o
            plano do exercício **deste processo** que a previsão se demonstra.
            "Nenhum PCA anexado" mandava procurar um plano que podia até existir,
            só que de outro ano.
          */
          <InfoBanner tone="info">
            Nenhum PCA de {dados.exercicio} anexado.
            {/* Só o coordenador importa o plano; o servidor segue pelo que ele mesmo pode fazer. */}
            {!somenteLeitura &&
              (coordenador ? (
                <>
                  {" "}
                  <Link href="/configuracoes/pca" className="underline">
                    Anexe no Painel PCA
                  </Link>{" "}
                  ou informe o item abaixo.
                </>
              ) : (
                " Informe o item abaixo."
              ))}
          </InfoBanner>
        )}

        {podeSugerir && (
          <div className="flex flex-col items-start gap-1.5">
            <Button
              size="sm"
              variant="secondary"
              icon={<IconSparkles size={14} />}
              disabled={sugerir.isPending || marcar.isPending}
              onClick={() => sugerir.mutate()}
            >
              {sugerir.isPending ? "Procurando no Plano..." : "Procurar no Plano com IA"}
            </Button>
            <p className="m-0 text-sm text-text-3">
              A IA compara os itens com o plano. Nada é registrado sem você confirmar.
            </p>
          </div>
        )}
        {erroDaIa && <ValidationMsg type="error" msg={erroDaIa.message || "Não foi possível procurar com a IA."} />}
        {sugerir.data?.avisos.map((aviso) => (
          <InfoBanner key={aviso} tone="warning">
            {aviso}
          </InfoBanner>
        ))}

        {dados.achados.length > 0 && (
          <Lista dentro>
            {dados.achados.map((achado) => (
              <li key={achado.demanda}>
                <ItemDoPca achado={achado} />
                {!achado.previsto && !somenteLeitura && informando !== achado.demanda && (
                  <ItensParecidos
                    achado={achado}
                    daIa={sugerir.data?.itens.filter((item) => item.demanda === achado.demanda)}
                    pendente={marcar.isPending}
                    onConfirmar={(item, sugeridoPelaIa) => confirmar(achado.demanda, item, sugeridoPelaIa)}
                  />
                )}
                {somenteLeitura ? null : informando === achado.demanda ? (
                  <FormularioDaPrevisao
                    recuperado={
                      local.recuperado && (
                        <RascunhoRecuperado recuperado={local.recuperado} onDescartar={local.descartar} />
                      )
                    }
                    codigo={codigo}
                    nota={nota}
                    pendente={marcar.isPending}
                    onCodigo={setCodigo}
                    onNota={setNota}
                    onCancelar={() => {
                      local.concluir()
                      setInformando(null)
                    }}
                    onRegistrar={() =>
                      marcar.mutate(
                        { demanda: achado.demanda, codigo: codigo.trim(), nota },
                        {
                          onSuccess: () => {
                            local.concluir()
                            setInformando(null)
                            showToast(`Previsão de ${achado.demanda} informada e registrada como sua.`)
                          },
                        },
                      )
                    }
                  />
                ) : (
                  <div className="mt-2">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setInformando(achado.demanda)
                        setCodigo(achado.forma === "DECLARADA" ? (achado.codigo ?? "") : "")
                        setNota(achado.notaDeclarada ?? "")
                      }}
                    >
                      {/*
                        Item já encontrado no plano não precisa de declaração: a
                        ação existe para corrigir o que a plataforma achou
                        errado, e para informar o que ela não achou.
                      */}
                      {achado.forma === "DECLARADA"
                        ? "Corrigir o item informado"
                        : achado.previsto
                          ? "Informar outro item do plano"
                          : "Informar o item do PCA"}
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </Lista>
        )}

        {semPrevisao.length > 0 && (
          // Uma linha só (§112, §115): o que falta e o que fazer, com o fundamento.
          <LinhaDeAtencao>
            {semPrevisao.length === 1 ? "1 item fora do PCA" : `${semPrevisao.length} itens fora do PCA`}
            {somenteLeitura ? " (Art. 18, § 1º, II)." : ": justifique no texto (Art. 18, § 1º, II)."}
          </LinhaDeAtencao>
        )}

        {dados.comparacao ? (
          <ValorNoPca processoId={processoId} comparacao={dados.comparacao} />
        ) : (
          dados.achados.some((achado) => achado.previsto && achado.forma !== "DECLARADA" && achado.valorEstimado == null) && (
            <p className="m-0 text-sm text-text-muted">O plano não traz o valor previsto: não há o que comparar.</p>
          )
        )}

        {/*
          O texto da seção, editável. A citação é rascunho: o parágrafo do
          inciso II sai pronto do que a plataforma conferiu, e quem assina
          revisa, ajusta e grava. Antes ela era escrita direto no documento —
          texto de processo administrativo entrando sem ninguém ler (ADR-039).
        */}
        <FormField label="O que vai para a seção" required>
          <CampoDaSecao
            texto={rascunho}
            onChange={setRascunho}
            rows={10}
            placeholder="Demonstre a previsão no PCA, ou justifique a contratação não prevista..."
          />
        </FormField>

        <CaminhosDaSecao
          gerando={gerando}
          onGerarComIa={onGerarComIa}
          texto={rascunho}
          setTexto={setRascunho}
          preenchimentos={
            dados.citacao
              ? [
                  dadosDoProcesso("cita o PCA conferido pela plataforma.", () => {
                    showToast("Citação preenchida. Revise antes de salvar.")
                    return dados.citacao!
                  }),
                ]
              : dados.registroDaBusca
                ? [
                    dadosDoProcesso("registra a busca que a plataforma fez no PCA.", () => {
                      showToast("Registro da busca preenchido. Informe o motivo da ausência.")
                      return dados.registroDaBusca!
                    }),
                  ]
                : []
          }
        />
        {/* Com item fora do PCA, o aviso acima já diz o mesmo (§112). */}
        {!somenteLeitura && !dados.citavel && semPrevisao.length === 0 && (
          <p className="m-0 text-xs text-text-muted">
            Sem item do plano a citar: justifique a contratação não prevista.
          </p>
        )}
      </div>
    </SectionBlock>
  )
}

/** O previsto no plano ao lado do valor da contratação (§175). Só informa: a diferença não trava nada. */
function ValorNoPca({ processoId, comparacao }: { processoId: string; comparacao: ComparacaoComOPca }) {
  const { previsto, contratacao, diferenca, percentual, parcial } = comparacao
  return (
    <div className="rounded-lg border border-border bg-ice px-3.5 py-3 text-sm text-text-2">
      <p className="m-0">
        Previsto no PCA <strong className="font-mono text-petroleum">{formatBRL(previsto)}</strong> · contratação{" "}
        <strong className="font-mono text-petroleum">{formatBRL(contratacao)}</strong> ·{" "}
        {diferenca === 0 ? (
          "sem diferença"
        ) : (
          <>
            <span className="whitespace-nowrap">{formatBRL(Math.abs(diferenca))}</span>
            {percentual == null ? "" : ` (${formatPercentualBR(Math.abs(percentual))})`}{" "}
            {diferenca > 0 ? "acima" : "abaixo"} do previsto
          </>
        )}
        .{parcial && " A soma do plano não cobre todos os itens da demanda."}
      </p>
      <ContratacaoPreliminar processoId={processoId} />
    </div>
  )
}

function ItemDoPca({ achado }: { achado: AchadoDoPca }) {
  if (!achado.previsto || !achado.forma) {
    return (
      <>
        <div className="font-semibold text-text-2">{achado.demanda}</div>
        <p className="m-0 mt-0.5 text-sm text-text-muted">Não encontrado no plano.</p>
      </>
    )
  }
  // O item que o servidor escolheu e que está no plano foi confirmado, e não só informado.
  const forma =
    achado.forma === "DECLARADA" && achado.noPlano
      ? { rotulo: "Confirmado por você", explicacao: "" }
      : FORMA_DA_PREVISAO[achado.forma]
  return (
    <>
      <div className="font-semibold text-text-2">{achado.demanda}</div>
      <p className="m-0 mt-0.5 text-sm text-text-2">
        <strong>{forma.rotulo}</strong>, <DescricaoDoItem item={achado} />
      </p>
      {forma.explicacao && <p className="m-0 mt-0.5 text-xs text-text-muted">{forma.explicacao}</p>}
      {achado.notaDeclarada && (
        <p className="m-0 mt-0.5 text-xs text-text-muted">
          Sua anotação: <em>{achado.notaDeclarada}</em>
        </p>
      )}
    </>
  )
}

/** O item do plano por extenso. O plano sem numeração não tem código a mostrar. */
function DescricaoDoItem({ item }: { item: Pick<AchadoDoPca, "codigo" | "descricao" | "unidade" | "quantidade" | "valorEstimado"> }) {
  return (
    <>
      {[item.codigo && `item ${item.codigo}`, item.descricao].filter(Boolean).join(": ")}
      {item.quantidade != null && ` · ${formatNumeroBR(item.quantidade)}${item.unidade ? ` ${item.unidade}` : ""}`}
      {item.valorEstimado != null && ` · ${formatBRL(item.valorEstimado)}`}
    </>
  )
}

/**
 * Os itens parecidos do plano, com outro nome (decisão 204), e o que a IA sugeriu (§199), com o motivo. A plataforma
 * não escolhe: cita só depois que o servidor confirma.
 */
function ItensParecidos({
  achado,
  daIa,
  pendente,
  onConfirmar,
}: {
  achado: AchadoDoPca
  /** Ausente antes do pedido; vazio quando a IA não achou. */
  daIa?: SugestaoDoPca[]
  pendente: boolean
  onConfirmar: (item: CandidatoDoPca, sugeridoPelaIa: boolean) => void
}) {
  // O mesmo item pelos dois caminhos aparece uma vez, com o motivo da IA.
  const daBusca = achado.candidatos.filter((item) => !daIa?.some(({ referencia }) => referencia === item.referencia))
  const itens = [
    ...(daIa ?? []).map((item) => ({ item, motivo: item.motivo })),
    ...daBusca.map((item) => ({ item, motivo: undefined })),
  ]
  return (
    <div className="mt-2">
      {daIa?.length === 0 && (
        <p className="m-0 mb-1 text-sm text-text-muted">A IA não achou no plano item que o abranja.</p>
      )}
      {itens.length > 0 && (
        <>
          <p className="m-0 text-sm text-text-2">Itens parecidos no plano. Algum é o desta contratação?</p>
          <ul className="m-0 mt-2 flex list-none flex-col gap-2 p-0" aria-label={`Itens parecidos com ${achado.demanda}`}>
            {itens.map(({ item, motivo }) => (
              <li key={item.referencia} className="flex flex-wrap items-center justify-between gap-2">
                <span className="min-w-0 flex-1 text-sm text-text-2">
                  <DescricaoDoItem item={item} />
                  {motivo && (
                    <span className="block text-xs text-text-muted">
                      <strong>Sugerido pela IA.</strong> {motivo}
                    </span>
                  )}
                </span>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={pendente}
                  onClick={() => onConfirmar(item, motivo !== undefined)}
                >
                  É Este Item
                  <span className="sr-only">: {item.descricao}</span>
                </Button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}

/** Informar o item do plano correspondente a uma demanda. */
function FormularioDaPrevisao({
  recuperado,
  codigo,
  nota,
  pendente,
  onCodigo,
  onNota,
  onRegistrar,
  onCancelar,
}: {
  /** O aviso do digitado que voltou (§150). */
  recuperado?: React.ReactNode
  codigo: string
  nota: string
  pendente: boolean
  onCodigo: (v: string) => void
  onNota: (v: string) => void
  onRegistrar: () => void
  onCancelar: () => void
}) {
  const codigoId = useId()
  const notaId = useId()
  const motivoId = useId()
  const vazio = codigo.trim() === ""

  return (
    <div className="mt-3 flex flex-col gap-3 border-t border-border-soft pt-3">
      {recuperado}
      <FormField label="Item do PCA" htmlFor={codigoId} required>
        <Input
          id={codigoId}
          value={codigo}
          onChange={(e) => onCodigo(e.target.value)}
          placeholder="2026-0142"
          autoFocus
        />
      </FormField>
      <FormField label="Onde você conferiu" htmlFor={notaId}>
        <Textarea
          id={notaId}
          value={nota}
          onChange={(e) => onNota(e.target.value)}
          placeholder="Ex.: consultado no portal da transparência do município."
          rows={2}
        />
      </FormField>
      <p id={motivoId} className="m-0 text-xs text-text-muted">
        {vazio
          ? "Informe o item do plano: só dizer que está no PCA não basta."
          : "Fica registrado que a previsão foi informada por você."}
      </p>
      <div className="flex flex-wrap gap-2.5">
        <Button size="sm" disabled={pendente || vazio} ariaDescribedBy={motivoId} onClick={onRegistrar}>
          {pendente ? "Registrando..." : "Registrar item informado"}
        </Button>
        <Button size="sm" variant="ghost" disabled={pendente} onClick={onCancelar}>
          Cancelar
        </Button>
      </div>
    </div>
  )
}
