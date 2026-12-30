"use client"

import { useCallback, useEffect, useRef, useState } from "react"

import { Button, Dropdown, FormField, InfoBanner } from "@/components/ui"
import { LinhaDeAtencao } from "@/components/shared/linha-de-atencao"
import { MotivoOpcional } from "@/components/shared/motivo-opcional"
import { CampoDeFonteDePreco } from "@/components/shared/campo-de-fonte-de-preco"
import { useToast } from "@/components/shared/providers"
import { useSomenteLeitura } from "@/components/shared/somente-leitura"
import {
  useDeclararEstimativa,
  useDocumentos,
  usePrecoDeReferencia,
  useProcesso,
} from "@/lib/api/hooks"
import {
  divergenciasDaMemoria,
  documentosDaEstimativa,
  enumerar,
  memoriaEmDia,
  resumoDaEstimativa,
} from "@/lib/dominio/estimativa"
import { ehFonteCanonica } from "@/lib/dominio/fontes-de-preco"
import { useDevolverOFoco } from "@/lib/navegador/devolver-o-foco"
import { useSegurarSaida } from "@/lib/navegador/rascunho-local"
import { ROTULO_DO_METODO } from "@/lib/dominio/pesquisa-de-precos"
import type { MetodoDaEstimativa } from "@/lib/types"

/** Os motivos mais comuns de trocar a forma de cálculo, de um toque (§199). */
const MOTIVOS_DA_TROCA = [
  "Há preço muito acima ou abaixo dos outros.",
  "Os preços da pesquisa são parecidos.",
  "É a forma que a norma do órgão pede.",
] as const

/** O tempo sem digitar depois do qual a fonte digitada à mão é gravada. */
const ESPERA_DA_FONTE_LIVRE_MS = 800

/**
 * A fonte digitada à mão que ainda não está no processo, ou `null`: vazia,
 * igual à gravada ou da lista (essa grava na hora) não espera nada.
 */
function fontePorGravar(digitada: string, gravada: string | undefined, aberto: boolean) {
  const texto = digitada.trim()
  return aberto && texto !== "" && texto !== gravada && !ehFonteCanonica(texto) ? texto : null
}

/**
 * A forma de cálculo e a fonte da estimativa de valor — do **processo**
 * (ADR-051 do back-end).
 *
 * <p>Aparece nas seções que estimam o valor (ETP, TR e Cotação) e grava ao
 * escolher: antes a escolha só existia como uma linha da memória de cálculo, e
 * se perdia quando a memória era escrita à mão. Trocar aqui troca nos três
 * documentos — e a tela diz isso, para ninguém achar que mexeu só neste.
 *
 * <p>Documento já gerado não muda: cada versão é um retrato. Antes de trocar o
 * método com documento gerado, a tela avisa que ele pede retificação.
 *
 * <p>A forma que esta versão da tela não conhece (servidor da API mais novo) está
 * declarada: o seletor diz isso e que recarregar a página atualiza, não pede a
 * escolha de novo e não a troca sozinho. Escolher outra forma segue possível.
 *
 * @param legado o que as memórias já escritas declaram — gravado no processo na
 *               primeira abertura, para a escolha antiga não se perder
 */
export function EstimativaDoProcesso({
  processoId,
  comFonte = true,
  legado,
  fontesDaCotacao,
}: {
  processoId: string
  comFonte?: boolean
  /** As fontes que a pesquisa usou, para o campo da fonte as oferecer juntas (§199.4). */
  fontesDaCotacao?: string | null
  legado?: { metodo?: MetodoDaEstimativa | null; fonte?: string | null }
}) {
  const processo = useProcesso(processoId)
  const documentos = useDocumentos()
  const declarar = useDeclararEstimativa()
  const { mutate } = declarar
  /** A troca confirmada no quadro: só ela o fecha, e não a fonte gravada enquanto isso. */
  const trocar = useDeclararEstimativa()
  const showToast = useToast()

  const estimativa = processo.data?.estimativa
  /** Há forma declarada no processo, e esta versão da tela não sabe o nome dela. */
  const formaDesconhecida = estimativa?.formaDesconhecida === true
  const aberto = processo.data != null && processo.data.status !== "concluido"
  const [fonte, setFonte] = useState(estimativa?.fonte ?? "")
  const [fonteSincronizada, setFonteSincronizada] = useState(estimativa?.fonte)
  if (estimativa?.fonte !== fonteSincronizada) {
    setFonteSincronizada(estimativa?.fonte)
    // O campo acompanha o processo só se a pessoa não mexeu nele desde a última
    // vez: a resposta de uma gravação anterior não apaga o que foi digitado
    // depois, nem o espaço do fim antes da palavra seguinte.
    if (fonte === (fonteSincronizada ?? "")) setFonte(estimativa?.fonte ?? "")
  }
  /** O método escolhido que espera a confirmação: há documento gerado, ou cabe dizer o motivo da troca. */
  const [metodoPendente, setMetodoPendente] = useState<MetodoDaEstimativa | null>(null)
  const [motivo, setMotivo] = useState("")
  // Trocar a forma com preço na pesquisa muda o valor apurado: a tela oferece dizer por quê (§199).
  const jaTemForma = estimativa?.metodo !== undefined || formaDesconhecida
  const referencia = usePrecoDeReferencia(processoId, aberto && jaTemForma)
  const pedeMotivo = jaTemForma && (referencia.data?.itens.some((item) => item.coletados > 0) ?? false)

  // Fechar o quadro desmonta o botão clicado: o foco volta ao campo da forma.
  const campoDaForma = useRef<HTMLDivElement>(null)
  useDevolverOFoco(metodoPendente !== null, campoDaForma)

  const porGravar = fontePorGravar(fonte, estimativa?.fonte, aberto)

  const gravar = (mudanca: { metodo?: MetodoDaEstimativa | null; fonte?: string }) => {
    mutate(
      { processoId, ...mudanca },
      {
        onError: (erro) =>
          showToast(erro instanceof Error ? erro.message : "Não foi possível gravar a estimativa."),
      },
    )
  }

  // A fonte digitada à mão grava quando a pessoa para de digitar (gravar a
  // cada tecla encheria a trilha de fontes pela metade), quando sai do campo e
  // quando a tela sai: trocar de seção no meio da espera não a perde mais.
  const porGravarAgora = useRef<string | null>(null)
  useEffect(() => {
    porGravarAgora.current = porGravar
  }, [porGravar])

  const gravarFonteDigitada = useCallback(() => {
    const digitada = porGravarAgora.current
    if (digitada === null) return
    mutate(
      { processoId, fonte: digitada },
      {
        onError: (erro) =>
          showToast(erro instanceof Error ? erro.message : "Não foi possível gravar a fonte de preço."),
      },
    )
  }, [processoId, mutate, showToast])

  useEffect(() => {
    if (porGravar === null) return
    const espera = setTimeout(gravarFonteDigitada, ESPERA_DA_FONTE_LIVRE_MS)
    return () => clearTimeout(espera)
  }, [porGravar, gravarFonteDigitada])

  useEffect(() => () => gravarFonteDigitada(), [gravarFonteDigitada])

  // Fechar ou atualizar a aba antes de a fonte chegar ao processo pede confirmação.
  useSegurarSaida(`estimativa:${processoId}`, porGravar !== null)

  // A escolha antiga, que só existia no texto, vai para o processo uma vez.
  const migrou = useRef(false)
  useEffect(() => {
    if (migrou.current || !aberto) return
    // A forma declarada que a tela não sabe nomear também é do processo: a do texto não a sobrescreve.
    const metodo = estimativa?.metodo || formaDesconhecida ? undefined : (legado?.metodo ?? undefined)
    const fonteAntiga = estimativa?.fonte ? undefined : (legado?.fonte ?? undefined)
    if (!metodo && !fonteAntiga) return
    migrou.current = true
    mutate({ processoId, metodo, fonte: fonteAntiga })
  }, [
    aberto,
    estimativa?.metodo,
    estimativa?.fonte,
    formaDesconhecida,
    legado?.metodo,
    legado?.fonte,
    processoId,
    mutate,
  ])

  if (processo.isPending || !processo.data) return null

  const alcancados = documentosDaEstimativa(processo.data.documentos)
  const gerados = documentosDaEstimativa(
    (documentos.data ?? [])
      .filter((documento) => documento.processoId === processoId)
      .map((documento) => documento.tipo),
  )

  if (!aberto) {
    return (
      <div className="rounded-lg border border-border bg-ice px-4 py-3 text-sm text-text-3">
        <strong className="text-text-1">Estimativa do processo:</strong>{" "}
        {resumoDaEstimativa(estimativa) ?? "não declarada"}.
      </div>
    )
  }

  const fecharTroca = () => setMetodoPendente(null)

  // Recusada, a troca segue no quadro, com a escolha e o motivo, para tentar de novo.
  const confirmarTroca = (metodo: MetodoDaEstimativa) =>
    trocar.mutate(
      { processoId, metodo, ...(motivo.trim() ? { motivo } : {}) },
      {
        // Outra forma escolhida enquanto esta gravava segue esperando a confirmação.
        onSuccess: () => setMetodoPendente((atual) => (atual === metodo ? null : atual)),
        onError: (erro) =>
          showToast(erro instanceof Error ? erro.message : "Não foi possível trocar a forma de cálculo."),
      },
    )

  const escolherMetodo = (escolha: string) => {
    const metodo = escolha === "" ? null : (escolha as MetodoDaEstimativa)
    if (metodo === (estimativa?.metodo ?? null)) {
      fecharTroca()
      return
    }
    if (metodo && (gerados.length > 0 || pedeMotivo)) {
      if (metodoPendente === null) setMotivo("")
      setMetodoPendente(metodo)
      return
    }
    gravar({ metodo })
  }

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border bg-ice px-4 py-3.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <span className="text-sm font-semibold text-text-1">Estimativa do Processo</span>
        <span className="text-xs text-text-muted">
          {declarar.isPending || trocar.isPending
            ? "Gravando..."
            : `Vale para ${alcancados.length > 0 ? enumerar(alcancados) : "todo o processo"}`}
        </span>
      </div>
      <div className={`grid grid-cols-1 gap-3 ${comFonte ? "md:grid-cols-2" : ""}`}>
        <FormField
          label="Forma de Cálculo"
          required
          hint="Art. 23, Lei 14.133/21."
        >
          {/* O invólucro não tem caixa (contents): só marca o campo que recebe o foco de volta. */}
          <div ref={campoDaForma} className="contents">
            <Dropdown
              value={metodoPendente ?? estimativa?.metodo ?? ""}
              onChange={escolherMetodo}
              ariaLabel="Forma de Cálculo"
              // Com a forma que a tela não conhece, o campo diz que há declaração, em vez de pedir a escolha.
              placeholder="Forma declarada no processo"
              options={[
                // Nenhuma forma é assumida (§166): enquanto não há declaração, o campo pede a escolha.
                ...((metodoPendente ?? estimativa?.metodo) || formaDesconhecida
                  ? []
                  : [{ value: "", label: "Selecione a forma de cálculo..." }]),
                ...(Object.keys(ROTULO_DO_METODO) as MetodoDaEstimativa[]).map((metodo) => ({
                  value: metodo,
                  label: ROTULO_DO_METODO[metodo],
                })),
              ]}
            />
          </div>
        </FormField>
        {comFonte && (
          <FormField
            label="Fonte de Pesquisa de Preços"
            required
            hint="Art. 23, § 1º, Lei 14.133/21."
          >
            <CampoDeFonteDePreco
              value={fonte}
              daPesquisa={fontesDaCotacao}
              onChange={(escolhida) => {
                setFonte(escolhida)
                // Da lista grava na hora; a digitada espera a pessoa parar ou sair do campo.
                if (ehFonteCanonica(escolhida)) gravar({ fonte: escolhida })
              }}
              onSairDoCampoLivre={gravarFonteDigitada}
            />
          </FormField>
        )}
      </div>

      {formaDesconhecida && (
        <p className="m-0 text-xs text-text-muted">
          Esta versão da tela não conhece a forma de cálculo declarada no processo. Recarregue a página para
          atualizar.
        </p>
      )}

      {metodoPendente && (
        <InfoBanner tone={gerados.length > 0 ? "warning" : "info"}>
          <div role="group" aria-label="Trocar a Forma de Cálculo" className="flex flex-col gap-2">
            {gerados.length > 0 && (
              <span>
                {enumerar(gerados)} {gerados.length === 1 ? "já foi gerado" : "já foram gerados"} e não
                muda{gerados.length === 1 ? "" : "m"} sozinho{gerados.length === 1 ? "" : "s"}: retifique
                depois da troca.
              </span>
            )}
            {pedeMotivo && <MotivoOpcional prontos={MOTIVOS_DA_TROCA} valor={motivo} onChange={setMotivo} />}
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                quebraLinha
                disabled={trocar.isPending}
                onClick={() => confirmarTroca(metodoPendente)}
              >
                {trocar.isPending ? "Gravando..." : "Trocar a Forma de Cálculo"}
              </Button>
              <Button size="sm" variant="ghost" disabled={trocar.isPending} onClick={fecharTroca}>
                Manter a Atual
              </Button>
            </div>
          </div>
        </InfoBanner>
      )}

    </div>
  )
}

/**
 * O aviso de que a memória de cálculo ficou para trás da estimativa do processo.
 *
 * <p>A memória é o texto que o documento imprime, e a pessoa pode tê-la escrito
 * à mão. Quando ela cita outra fonte ou outro método — ou não cita —, a tela
 * avisa e oferece pôr em dia só essas linhas. Reescrever sozinha apagaria o que
 * a pessoa escreveu.
 */
export function AvisoDaMemoria({
  rascunho,
  setRascunho,
  estimativa,
  comPesquisa,
}: {
  rascunho: string
  setRascunho: (texto: string) => void
  estimativa: { metodo?: MetodoDaEstimativa; fonte?: string } | undefined
  comPesquisa: boolean
}) {
  const showToast = useToast()
  const somenteLeitura = useSomenteLeitura()
  const divergencias = divergenciasDaMemoria(rascunho, estimativa, comPesquisa)
  if (somenteLeitura || !estimativa || (!divergencias.fonte && !divergencias.metodo)) return null

  const avisos: string[] = []
  if (divergencias.metodo === "diferente") {
    avisos.push("cita outra forma de cálculo")
  }
  if (divergencias.metodo === "ausente") avisos.push("não cita a forma de cálculo")
  if (divergencias.fonte === "diferente") avisos.push("cita outra fonte")
  if (divergencias.fonte === "ausente") avisos.push("não cita a fonte")
  const soAcrescenta = divergencias.metodo !== "diferente" && divergencias.fonte !== "diferente"

  // Linha de atenção (§115): o que diverge e a correção, num clique.
  return (
    <div className="mt-4">
      <LinhaDeAtencao
        acoes={
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setRascunho(memoriaEmDia(rascunho, estimativa, divergencias))
              showToast("Memória atualizada. Revise e salve a seção.")
            }}
          >
            {soAcrescenta ? "Incluir na Memória" : "Atualizar a Memória"}
          </Button>
        }
      >
        A memória de cálculo {enumerar(avisos)}.
      </LinhaDeAtencao>
    </div>
  )
}
