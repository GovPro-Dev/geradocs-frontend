"use client"

import Link from "next/link"
import { useId, useState } from "react"

import { Button, InfoBanner, Tag, Textarea } from "@/components/ui"
import { AtalhosDoMinimo, PedirAFornecedores, VerOsPrecos } from "@/components/documentos/atalhos-da-pesquisa"
import { Lista } from "@/components/shared/lista"
import { LinhaRecolhivel, MUITOS_ITENS } from "@/components/shared/linha-recolhivel"
import { useToast } from "@/components/shared/providers"
import { useSomenteLeitura } from "@/components/shared/somente-leitura"
import type { AchadoDaPesquisa, ConferenciaDaPesquisa } from "@/lib/api/conferencia-da-pesquisa-client"
import {
  useConferenciaDaPesquisa,
  useJustificarRegraDaPesquisa,
  useResponderRecursoDaUniao,
} from "@/lib/api/hooks"
import {
  achadosDasRegras,
  achadosDeRegraDesconhecida,
  fraseDoMotivo,
  fraseDosParametros,
  linhaDoAchado,
  MAXIMO_DA_JUSTIFICATIVA,
  pendenciasDaVersaoFinal,
} from "@/lib/dominio/conferencia-da-pesquisa"
import { pendentesPrimeiro } from "@/lib/dominio/itens-da-pesquisa"
import { ROTULO_DO_METODO } from "@/lib/dominio/pesquisa-de-precos"
import { ANCORA_DOS_DADOS, rotaDoBlocoDoProcesso } from "@/lib/documentos/rotas"
import { formatDataHora } from "@/lib/format"

/**
 * A conferência da pesquisa de preços dentro da Cotação (§172; ADR-157 do back-end).
 *
 * <p>O servidor da API diz o que trava, o que pede justificativa e o que só avisa. Cada seção mostra os
 * achados das regras dela, e a justificativa é gravada na hora: nada espera outra pessoa. Sem a conferência
 * (carregando, ou em erro) as seções seguem como eram, e a versão final é conferida pelo servidor.
 */

const DOS_PRECOS_DO_ITEM = ["ORIGIN_NOT_VALID", "ORIGIN_NOT_CHECKED", "SUPPLIER_NOT_IDENTIFIED"]

/** O atalho para onde o achado se resolve (§199). A regra que se resolve no próprio lugar não tem. */
function AtalhoDoAchado({
  processoId,
  achado,
  dentroDoItem,
}: {
  processoId: string
  achado: AchadoDaPesquisa
  /** Os preços do item já estão logo abaixo. */
  dentroDoItem: boolean
}) {
  const { regra, itemId, item } = achado
  if (regra === "BELOW_MINIMUM") return <AtalhosDoMinimo itemId={itemId} item={item} />
  const atalho =
    !dentroDoItem && itemId !== null && DOS_PRECOS_DO_ITEM.includes(regra) ? (
      <VerOsPrecos itemId={itemId} item={item} />
    ) : regra === "SAME_COMPANY_SUPPLIERS" ? (
      <PedirAFornecedores />
    ) : regra === "SOLE_SOURCE_COMPETITION" ? (
      <Link className="text-sm font-semibold underline" href={rotaDoBlocoDoProcesso(processoId, ANCORA_DOS_DADOS)}>
        Conferir a Modalidade
      </Link>
    ) : null
  return atalho && <div className="mt-2 empty:hidden">{atalho}</div>
}

/**
 * Os achados das regras de uma seção. Com o processo encerrado a justificativa só é lida.
 *
 * <p>Com muitos itens apontados, cada item é uma linha que abre ao clicar (§218). `doItem` e `foraDe` servem à lista que
 * já mostra os achados dentro de cada item.
 */
export function AchadosDaPesquisa({
  processoId,
  regras,
  comDesconhecidas = false,
  somenteLeitura = false,
  doItem,
  foraDe,
}: {
  processoId: string
  regras: readonly string[]
  /** Mostra também o achado de regra que esta versão da tela não conhece. */
  comDesconhecidas?: boolean
  somenteLeitura?: boolean
  /** Só os deste item. */
  doItem?: string
  /** Menos os destes itens. */
  foraDe?: ReadonlySet<string>
}) {
  const conferencia = useConferenciaDaPesquisa(processoId)
  if (!conferencia.isSuccess) return null
  const dados = conferencia.data
  const achados = [
    ...achadosDasRegras(dados, regras),
    ...(comDesconhecidas ? achadosDeRegraDesconhecida(dados) : []),
  ].filter(
    ({ itemId }) => (doItem === undefined || itemId === doItem) && (itemId === null || foraDe?.has(itemId) !== true),
  )
  if (achados.length === 0) return null
  const comItem = achados.filter(({ itemId }) => itemId !== null)
  const emLinhas = doItem === undefined && new Set(comItem.map(({ itemId }) => itemId)).size > MUITOS_ITENS
  const props = { processoId, somenteLeitura, dentroDoItem: doItem !== undefined }
  if (!emLinhas) return <Achados achados={achados} {...props} />
  const gerais = achados.filter(({ itemId }) => itemId === null)
  return (
    <div className="flex flex-col gap-2.5">
      {gerais.length > 0 && <Achados achados={gerais} {...props} />}
      <AchadosPorItem achados={comItem} {...props} />
    </div>
  )
}

/** Um item por linha, com os que estão em aberto primeiro. */
function AchadosPorItem({
  achados,
  ...props
}: {
  achados: readonly AchadoDaPesquisa[]
  processoId: string
  somenteLeitura: boolean
  dentroDoItem: boolean
}) {
  const porItem = [...new Set(achados.map(({ itemId }) => itemId))].map((itemId) => ({
    itemId,
    doItem: achados.filter((achado) => achado.itemId === itemId),
  }))
  const aberto = (doItem: readonly AchadoDaPesquisa[]) => doItem.some((achado) => achado.emAberto)
  // A ordem é a de quando a tela abriu: justificar um item não o tira do lugar.
  const [pendentes] = useState(
    () => new Set(porItem.filter(({ doItem }) => aberto(doItem)).map(({ itemId }) => String(itemId))),
  )
  return (
    <Lista dentro rotulo="Itens a conferir">
      {pendentesPrimeiro(porItem, pendentes).map(({ itemId, doItem }) => (
        <li key={itemId}>
          <LinhaRecolhivel
            titulo={doItem[0]?.item ?? "Item"}
            resumo={doItem.map((achado) => achado.mensagem).join(" ")}
            etiqueta={
              aberto(doItem) ? (
                <Tag tone="warning">Pendente</Tag>
              ) : doItem.some((achado) => achado.justificativa) ? (
                <Tag tone="success">Justificado</Tag>
              ) : (
                <Tag tone="neutral">Aviso</Tag>
              )
            }
          >
            <Achados achados={doItem} {...props} />
          </LinhaRecolhivel>
        </li>
      ))}
    </Lista>
  )
}

function Achados({
  achados,
  processoId,
  somenteLeitura,
  dentroDoItem,
}: {
  achados: readonly AchadoDaPesquisa[]
  processoId: string
  somenteLeitura: boolean
  dentroDoItem: boolean
}) {
  return (
    <div className="flex flex-col gap-2.5">
      {achados.map((achado) =>
        achado.nivel === "JUSTIFY" ? (
          <JustificativaDoAchado
            // A chave leva o texto gravado: depois de salvar, o campo recomeça do que o servidor guardou.
            key={`${achado.regra}:${achado.itemId ?? ""}:${achado.justificativa?.em ?? ""}`}
            processoId={processoId}
            achado={achado}
            somenteLeitura={somenteLeitura}
            dentroDoItem={dentroDoItem}
          />
        ) : (
          <InfoBanner key={`${achado.regra}:${achado.itemId ?? ""}`} tone={achado.nivel === "BLOCK" ? "danger" : "warning"}>
            {linhaDoAchado(achado)} <span className="text-sm opacity-80">({achado.baseLegal})</span>
            {!somenteLeitura && <AtalhoDoAchado processoId={processoId} achado={achado} dentroDoItem={dentroDoItem} />}
          </InfoBanner>
        ),
      )}
    </div>
  )
}

function JustificativaDoAchado({
  processoId,
  achado,
  somenteLeitura,
  dentroDoItem,
}: {
  processoId: string
  achado: AchadoDaPesquisa
  somenteLeitura: boolean
  dentroDoItem: boolean
}) {
  const showToast = useToast()
  const justificar = useJustificarRegraDaPesquisa(processoId)
  const gravado = achado.justificativa?.texto ?? ""
  const [texto, setTexto] = useState(gravado)
  const motivoId = useId()
  const campoId = useId()

  const aparado = texto.trim()
  const longo = aparado.length > MAXIMO_DA_JUSTIFICATIVA
  const motivo =
    aparado === ""
      ? "Escreva a justificativa para salvar."
      : longo
        ? "A justificativa passa de 2.000 caracteres."
        : aparado === gravado
          ? "A justificativa já está salva."
          : null

  const gravar = (novo: string, feito: string) =>
    justificar.mutate(
      { regra: achado.regra, itemId: achado.itemId, texto: novo },
      {
        onSuccess: () => showToast(feito),
        onError: (erro) =>
          showToast(erro instanceof Error ? erro.message : "Não foi possível gravar a justificativa."),
      },
    )

  return (
    <div className="rounded-xl border border-tint-warning-border bg-tint-warning-bg px-3.5 py-3">
      <p className="m-0 text-base text-tint-warning-fg">
        {linhaDoAchado(achado)} <span className="text-sm opacity-80">({achado.baseLegal})</span>
      </p>
      {somenteLeitura ? (
        <p className="m-0 mt-2 text-sm whitespace-pre-wrap text-text-1">
          {gravado === "" ? "Sem justificativa gravada." : gravado}
        </p>
      ) : (
        <>
          <AtalhoDoAchado processoId={processoId} achado={achado} dentroDoItem={dentroDoItem} />
          <label htmlFor={campoId} className="mt-2 mb-1 block text-sm font-semibold text-text-1">
            Justificativa
          </label>
          <Textarea
            id={campoId}
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            rows={3}
            placeholder="Escreva a justificativa. Ela vai para a Cotação e para a trilha do processo."
          />
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              disabled={motivo !== null || justificar.isPending}
              ariaDescribedBy={motivoId}
              onClick={() => gravar(aparado, "Justificativa salva.")}
            >
              Salvar Justificativa
            </Button>
            {gravado !== "" && (
              <Button
                size="sm"
                variant="ghost"
                disabled={justificar.isPending}
                ariaDescribedBy={motivoId}
                onClick={() => gravar("", "Justificativa retirada.")}
              >
                Retirar
              </Button>
            )}
            <span id={motivoId} className={`text-sm ${longo ? "text-tint-danger-fg" : "text-text-3"}`}>
              {justificar.isPending ? "Gravando..." : (motivo ?? "")}
            </span>
          </div>
        </>
      )}
      {achado.justificativa && (
        <p className="m-0 mt-2 text-xs text-text-3">
          Justificado{achado.justificativa.autor ? ` por ${achado.justificativa.autor}` : ""} em{" "}
          {formatDataHora(achado.justificativa.em)}.
        </p>
      )}
    </div>
  )
}

/**
 * A norma que vale na pesquisa do processo, a pergunta do recurso da União e a forma de cálculo que a
 * dispersão dos preços indica. Fica na seção do preço de referência, acima da forma de cálculo.
 */
export function NormaDoProcesso({ processoId, somenteLeitura }: { processoId: string; somenteLeitura: boolean }) {
  const showToast = useToast()
  const conferencia = useConferenciaDaPesquisa(processoId)
  const responder = useResponderRecursoDaUniao(processoId)
  const motivoId = useId()

  if (conferencia.isPending) return null
  if (conferencia.isError) {
    return (
      <p className="m-0 text-sm text-tint-danger-fg">
        Não foi possível conferir a pesquisa de preços. A versão final é conferida pelo servidor.
      </p>
    )
  }

  const dados: ConferenciaDaPesquisa = conferencia.data
  const motivo = fraseDoMotivo(dados.norma)
  const resposta = dados.recursoDaUniao
  const marcar = (valor: boolean) =>
    // Marcar de novo a resposta atual volta a "não respondido".
    responder.mutate(resposta === valor ? null : valor, {
      onError: (erro) => showToast(erro instanceof Error ? erro.message : "Não foi possível gravar a resposta."),
    })

  return (
    <div className="rounded-xl border border-border bg-ice px-3.5 py-3">
      <p className="m-0 text-base text-text-1">
        Norma da pesquisa: <strong>{dados.norma.rotulo}</strong>
      </p>
      <p className="m-0 mt-0.5 text-sm text-text-3">{fraseDosParametros(dados.norma.parametros)}</p>
      {motivo && <p className="m-0 mt-1 text-sm text-text-3">{motivo}</p>}
      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        <span className="text-sm text-text-1">Recurso da União por transferência voluntária?</span>
        <Button
          size="sm"
          variant={resposta === true ? "primary" : "secondary"}
          disabled={somenteLeitura || responder.isPending}
          ariaDescribedBy={motivoId}
          onClick={() => marcar(true)}
        >
          Sim
        </Button>
        <Button
          size="sm"
          variant={resposta === false ? "primary" : "secondary"}
          disabled={somenteLeitura || responder.isPending}
          ariaDescribedBy={motivoId}
          onClick={() => marcar(false)}
        >
          Não
        </Button>
        <span id={motivoId} className="text-sm text-text-3">
          {somenteLeitura
            ? "Processo encerrado."
            : resposta === null
              ? "Sem resposta, vale a norma do órgão."
              : resposta
                ? "Respondido: sim."
                : "Respondido: não."}
        </span>
      </div>
      {dados.metodoSugerido && (
        <p className="m-0 mt-2 text-sm text-text-3">
          Forma de cálculo sugerida pela dispersão dos preços: <strong>{ROTULO_DO_METODO[dados.metodoSugerido]}</strong>.
        </p>
      )}
    </div>
  )
}

/**
 * Os oito elementos da pesquisa de preços (IN 65/2021, art. 3º) na etapa final da Cotação, com o que ainda
 * impede a versão final. Quem confere é o servidor da API; aqui a pessoa lê antes de clicar.
 */
export function ElementosDaPesquisa({ conferencia }: { conferencia: ConferenciaDaPesquisa }) {
  const tituloId = useId()
  const somenteLeitura = useSomenteLeitura()
  const pendencias = pendenciasDaVersaoFinal(conferencia)
  return (
    <section aria-labelledby={tituloId} className="rounded-card border border-border bg-surface p-5">
      <h3 id={tituloId} className="m-0 font-display text-lg font-bold text-text-1">
        Conferência da Pesquisa de Preços
      </h3>
      <p className="m-0 mt-1 text-sm text-text-3">
        {conferencia.norma.rotulo} · {fraseDosParametros(conferencia.norma.parametros)}
      </p>
      <ul className="m-0 mt-3 flex list-none flex-col gap-1.5 p-0">
        {conferencia.elementos.map((elemento) => (
          <li key={elemento.numero} className="flex flex-wrap items-center gap-2 text-sm text-text-1">
            <Tag tone={!elemento.aplicavel ? "neutral" : elemento.pendente ? "danger" : "success"}>
              {!elemento.aplicavel ? "Não se aplica" : elemento.pendente ? "Pendente" : "Conferido"}
            </Tag>
            <span>
              {elemento.numero}. {elemento.titulo}
            </span>
          </li>
        ))}
      </ul>
      {pendencias.length > 0 && (
        <InfoBanner tone="danger" className="mt-3">
          <strong>
            {somenteLeitura ? "O que ficou pendente:" : "Para gerar a versão final, resolva nas seções da Cotação:"}
          </strong>
          <ul className="m-0 mt-1 flex list-disc flex-col gap-1 pl-4">
            {pendencias.map((pendencia) => (
              <li key={pendencia}>{pendencia}</li>
            ))}
          </ul>
        </InfoBanner>
      )}
      {conferencia.linhaDeAcordo && (
        <p className="m-0 mt-3 text-sm text-text-3">
          A norma pede a aprovação da autoridade para o item abaixo do mínimo: a Análise Crítica sai com a linha
          &quot;De acordo&quot; para a assinatura, e a geração não espera por ela.
        </p>
      )}
    </section>
  )
}
