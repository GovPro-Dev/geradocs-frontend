"use client"

import { useId, useState } from "react"

import { Button, Checkbox, InfoBanner, Tag, ValidationMsg } from "@/components/ui"
import { IconSparkles } from "@/components/ui/icons"
import { Lista } from "@/components/shared/lista"
import { InlineSpinner } from "@/components/shared/estados"
import { useToast } from "@/components/shared/providers"
import { useConferirComIa, useEstadoDaIa, usePreviaDaConferencia } from "@/lib/api/hooks"
import { ehLimiteDaIa } from "@/lib/api/limite-da-ia"
import {
  fraseDaDivergencia,
  frasesDosFatos,
  MAX_ITENS_DA_CONFERENCIA,
  ROTULO_DA_CONFERENCIA,
  TOM_DA_CONFERENCIA,
} from "@/lib/dominio"
import { formatContagemBR, formatDataHora } from "@/lib/format"
import type {
  ConferenciaDoItem as Conferencia,
  ConferenciaDosApontamentos,
  PreviaDaConferencia,
} from "@/lib/types"
import { ROTULO_DO_DADO } from "@/lib/dominio/dado-mascarado"

function plural(total: number, um: string, varios: string): string {
  return total === 1 ? `1 ${um}` : `${formatContagemBR(total)} ${varios}`
}

/** O que a última conferência fez: quantos itens, em quantas chamadas, e o que ficou de fora. */
function resumoDoEnvio(resultado: ConferenciaDosApontamentos): string {
  const partes = [
    resultado.chamadas === 0
      ? "Nenhum item foi à IA."
      : `${plural(resultado.conferidos.length, "item conferido", "itens conferidos")} em ${plural(resultado.chamadas, "chamada", "chamadas")}.`,
  ]
  if (resultado.naoConferidos.length > 0) {
    partes.push(
      `${plural(resultado.naoConferidos.length, "item ficou", "itens ficaram")} de fora do envio: confira de novo para eles.`,
    )
  }
  return partes.join(" ")
}

/**
 * A conferência dos apontamentos abertos com a IA (ADR-113 do back-end). A
 * prévia mostra os dados do processo e os itens como vão, já mascarados, com
 * as normas achadas para cada um; deixa tirar itens e pede a ciência. O item
 * sem norma no acervo não vai: fica indeterminado, e a tela diz por quê.
 */
export function ConferenciaComIa({
  processoId,
  manifestacaoId,
  abertos,
}: {
  processoId: string
  manifestacaoId: string
  /** Quantos apontamentos abertos a manifestação tem. */
  abertos: number
}) {
  const id = useId()
  const showToast = useToast()
  const estadoDaIa = useEstadoDaIa()
  const previa = usePreviaDaConferencia(processoId, manifestacaoId)
  const conferir = useConferirComIa(processoId, manifestacaoId)
  /** A primeira prévia, com todos os itens: a tela mostra todos, marcados ou não. */
  const [todos, setTodos] = useState<PreviaDaConferencia | null>(null)
  /** A prévia do que vai, menos os tirados: diz o que cabe e quantas chamadas. */
  const [vai, setVai] = useState<PreviaDaConferencia | null>(null)
  const [tirados, setTirados] = useState<ReadonlySet<string>>(new Set())
  const [ciencia, setCiencia] = useState(false)
  const [resultado, setResultado] = useState<ConferenciaDosApontamentos | null>(null)

  const motivoDaIa =
    estadoDaIa === "verificando"
      ? "Verificando a IA..."
      : estadoDaIa === "sem-modelo"
        ? "Nenhum modelo de IA configurado nesta instalação. Os fatos dos autos continuam em cada item."
        : estadoDaIa === "sem-teto"
          ? "A IA não está liberada para esta entidade. Fale com o administrador da plataforma."
          : "A IA confere cada pedido aberto com as normas do acervo. Quem decide é você."

  const abrir = () => {
    conferir.reset()
    setResultado(null)
    previa.mutate([], {
      onSuccess: (dados) => {
        setTodos(dados)
        setVai(dados)
        setTirados(new Set())
        setCiencia(false)
      },
    })
  }

  const alternar = (apontamentoId: string, enviar: boolean) => {
    const novos = new Set(tirados)
    if (enviar) novos.delete(apontamentoId)
    else novos.add(apontamentoId)
    setTirados(novos)
    previa.mutate([...novos], { onSuccess: setVai })
  }

  const enviar = () =>
    conferir.mutate(
      { tirados: [...tirados], ciencia },
      {
        onSuccess: (feita) => {
          setTodos(null)
          setVai(null)
          setResultado(feita)
          showToast("Conferência registrada.")
        },
      },
    )

  // O limite do plano abre o aviso próprio (ADR 109): repetir aqui seria dizer a mesma coisa duas vezes.
  const erroDaPrevia = previa.isError ? previa.error : null
  const erroDoEnvio = conferir.isError && !ehLimiteDaIa(conferir.error) ? conferir.error : null

  return (
    <section
      aria-label="Conferência com IA"
      className="flex flex-col gap-2.5 rounded-card border border-border bg-surface p-4"
    >
      {!todos && (
        <>
          {resultado && <InfoBanner tone="success">{resumoDoEnvio(resultado)}</InfoBanner>}
          {resultado?.aviso && <InfoBanner tone="warning">{resultado.aviso}</InfoBanner>}
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="secondary"
              icon={<IconSparkles size={14} />}
              disabled={estadoDaIa !== "disponivel" || previa.isPending || abertos === 0}
              ariaDescribedBy={`${id}-motivo`}
              onClick={abrir}
            >
              Conferir com IA
            </Button>
            {previa.isPending && <InlineSpinner label="Buscando as normas... aguarde." />}
          </div>
          <p id={`${id}-motivo`} className="m-0 text-sm text-text-3">
            {abertos === 0 ? "Não há apontamento aberto a conferir." : motivoDaIa}
          </p>
          {erroDaPrevia && <ValidationMsg type="error" msg={erroDaPrevia.message} />}
        </>
      )}

      {todos && vai && (
        <Previa
          todos={todos}
          vai={vai}
          tirados={tirados}
          ciencia={ciencia}
          atualizando={previa.isPending}
          pendente={conferir.isPending}
          erro={erroDoEnvio ?? erroDaPrevia}
          onAlternar={alternar}
          onCiencia={setCiencia}
          onEnviar={enviar}
          onCancelar={() => {
            setTodos(null)
            setVai(null)
          }}
        />
      )}
    </section>
  )
}

function Previa({
  todos,
  vai,
  tirados,
  ciencia,
  atualizando,
  pendente,
  erro,
  onAlternar,
  onCiencia,
  onEnviar,
  onCancelar,
}: {
  todos: PreviaDaConferencia
  vai: PreviaDaConferencia
  tirados: ReadonlySet<string>
  ciencia: boolean
  atualizando: boolean
  pendente: boolean
  erro: Error | null
  onAlternar: (apontamentoId: string, enviar: boolean) => void
  onCiencia: (ciencia: boolean) => void
  onEnviar: () => void
  onCancelar: () => void
}) {
  const id = useId()
  const situacao = new Map(vai.itens.map((item) => [item.apontamentoId, item]))
  const marcados = todos.itens.filter((item) => !tirados.has(item.apontamentoId))
  const semNorma = marcados.filter((item) => situacao.get(item.apontamentoId)?.semNorma === true).length
  const foraDoEnvio = marcados.filter((item) => {
    const atual = situacao.get(item.apontamentoId)
    return atual !== undefined && !atual.semNorma && !atual.cabe
  }).length
  const comIa = marcados.length - semNorma - foraDoEnvio
  const processo = todos.processo

  return (
    <>
      <p className="m-0 text-sm text-text-2">
        Vão à IA os itens marcados, com os dados pessoais trocados por marcadores, e os dados do processo abaixo. Para
        cada item vão até 3 artigos das normas do órgão e 3 das normas gerais.
      </p>
      <dl className="m-0 grid grid-cols-1 gap-x-4 gap-y-1 rounded-md bg-ice px-3 py-2 text-sm sm:grid-cols-2">
        <Dado rotulo="Objeto" valor={processo.objeto} />
        <Dado rotulo="Modalidade" valor={processo.modalidade} />
        {processo.natureza && <Dado rotulo="Natureza" valor={processo.natureza} />}
        <Dado rotulo="Fundamento" valor={processo.fundamento ?? "Não informado"} />
        <Dado rotulo="Valor Estimado" valor={processo.valor} mono />
        <Dado rotulo="Dotação" valor={processo.dotacao ? "Informada" : "Não informada"} />
        <Dado
          rotulo="Documentos"
          valor={processo.documentos.length === 0 ? "Nenhum no processo" : processo.documentos.join("; ")}
        />
        {processo.contextos.length > 0 && <Dado rotulo="Contextos" valor={processo.contextos.join("; ")} />}
        {processo.urgente && <Dado rotulo="Urgência" valor="Declarada" />}
      </dl>
      {vai.aviso && <InfoBanner tone="warning">{vai.aviso}</InfoBanner>}

      <Lista dentro rotulo="Itens da conferência">
        {todos.itens.map((item) => {
          const marcado = !tirados.has(item.apontamentoId)
          const atual = situacao.get(item.apontamentoId)
          return (
            <li key={item.apontamentoId}>
              <label className="flex cursor-pointer items-start gap-2">
                <Checkbox
                  checked={marcado}
                  onChange={(marcou) => onAlternar(item.apontamentoId, marcou)}
                  className="mt-0.5"
                  disabled={atualizando || pendente}
                  ariaLabel={`Conferir o item ${item.ordem}`}
                />
                <span className="flex min-w-0 flex-col gap-1">
                  <span className="text-sm font-medium break-words text-text-1">
                    Item {item.ordem} · {item.resumo}
                  </span>
                  <span className="line-clamp-2 text-sm break-words text-text-2 italic">“{item.trecho}”</span>
                  {item.semNorma ? (
                    <span className="text-xs text-text-3">
                      Não há norma cadastrada que trate deste ponto: não vai à IA e fica indeterminado.
                    </span>
                  ) : (
                    <span className="text-xs text-text-3">Normas: {item.normas.join("; ")}</span>
                  )}
                  {!item.semNorma && item.secoes.length > 0 && (
                    <span className="text-xs text-text-3">Seções: {item.secoes.join("; ")}</span>
                  )}
                  {!item.semNorma && item.autos.length > 0 && (
                    <span className="line-clamp-2 text-xs break-words text-text-3">Dos autos: {item.autos.join(" ")}</span>
                  )}
                  <span className="flex flex-wrap gap-1.5">
                    {item.dadosMascarados.map((dado, indice) => (
                      <Tag key={indice} tone="neutral">
                        {ROTULO_DO_DADO[dado]} mascarado
                      </Tag>
                    ))}
                    {marcado && atual && !atual.semNorma && !atual.cabe && (
                      <Tag tone="warning">Não cabe no envio</Tag>
                    )}
                  </span>
                </span>
              </label>
            </li>
          )
        })}
      </Lista>

      <p className="m-0 text-sm text-text-3" aria-live="polite">
        {marcados.length === 0
          ? "Nenhum item marcado."
          : `${plural(comIa, "item vai", "itens vão")} em ${plural(vai.chamadas, "chamada", "chamadas")}.`}
        {semNorma > 0 && ` ${plural(semNorma, "fica indeterminado", "ficam indeterminados")} sem norma cadastrada.`}
      </p>
      {semNorma > 0 && (
        <InfoBanner tone="info">
          Sem a norma no acervo, a IA não aponta divergência. Cadastre a norma do órgão em Normas para conferir com ela.
        </InfoBanner>
      )}
      {foraDoEnvio > 0 && (
        <InfoBanner tone="warning">
          O envio leva até {MAX_ITENS_DA_CONFERENCIA} itens, em até {vai.maxChamadas} chamadas de{" "}
          {plural(vai.tamanhoDaChamada, "caractere", "caracteres")}.{" "}
          {plural(foraDoEnvio, "item fica", "itens ficam")} de fora: tire outros e confira de novo depois.
        </InfoBanner>
      )}

      <label htmlFor={`${id}-ciencia`} className="flex cursor-pointer items-start gap-2 text-sm text-text-2">
        <Checkbox
          checked={ciencia}
          onChange={onCiencia}
          id={`${id}-ciencia`}
          className="mt-0.5"
        />
        <span>
          Estou ciente de que os itens marcados e os dados do processo vão para a IA de um terceiro. CPF, RG, matrícula, conta bancária, e-mail, telefone
          e OAB saem mascarados; nomes de pessoas não são reconhecidos e vão como estão.
        </span>
      </label>

      {erro && <ValidationMsg type="error" msg={erro.message} />}

      <div className="flex flex-wrap justify-end gap-2">
        <Button size="sm" variant="ghost" disabled={pendente} onClick={onCancelar}>
          Cancelar
        </Button>
        <Button
          size="sm"
          icon={<IconSparkles size={14} />}
          disabled={!ciencia || marcados.length === 0 || pendente || atualizando}
          onClick={onEnviar}
        >
          {pendente ? "Conferindo... aguarde." : "Enviar à IA"}
        </Button>
      </div>
    </>
  )
}

function Dado({ rotulo, valor, mono }: { rotulo: string; valor: string; mono?: boolean }) {
  return (
    <div className="flex min-w-0 gap-1.5">
      <dt className="shrink-0 font-semibold text-text-2">{rotulo}:</dt>
      <dd className={`m-0 min-w-0 break-words text-text-1 ${mono ? "font-mono" : ""}`}>{valor}</dd>
    </div>
  )
}

/**
 * Os fatos dos autos, sempre, e a última conferência do item, se houve. A
 * possível divergência mostra os dois trechos conferidos; quem decide é o
 * servidor, ao registrar o atendimento com a nota dele.
 */
export function ConferenciaDoItem({ conferencia }: { conferencia: Conferencia }) {
  const fatos = frasesDosFatos(conferencia.fatos)
  const ultima = conferencia.ultima
  const aberto = conferencia.situacao === "aberto"
  if (fatos.length === 0 && !ultima) return null

  return (
    <div aria-label={`Conferência do item ${conferencia.ordem}`} className="flex flex-col gap-2">
      {fatos.length > 0 && (
        <div className="rounded-md border border-border-soft px-3 py-2 text-sm text-text-2">
          <span className="font-semibold text-text-1">Nos autos</span>
          <ul className="m-0 mt-1 flex list-none flex-col gap-0.5 p-0">
            {fatos.map((frase) => (
              <li key={frase}>{frase}</li>
            ))}
          </ul>
        </div>
      )}

      {ultima && (
        <div className="flex flex-col gap-1.5 rounded-md border border-border-soft px-3 py-2 text-sm text-text-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-text-1">Conferência com IA</span>
            <Tag tone={TOM_DA_CONFERENCIA[ultima.situacao]}>{ROTULO_DA_CONFERENCIA[ultima.situacao]}</Tag>
          </div>
          {ultima.desatualizada && (
            <InfoBanner tone="warning">O item mudou depois desta conferência. Confira de novo.</InfoBanner>
          )}
          {ultima.situacao === "possivel_divergencia" && ultima.norma && (
            <p className="m-0 font-medium text-text-1">{fraseDaDivergencia(ultima.norma)}</p>
          )}
          <p className="m-0 break-words">{ultima.explicacao}</p>
          {ultima.trechoDoPedido && (
            <blockquote className="m-0 border-l-2 border-border py-0.5 pl-3 break-words italic">
              <span className="text-xs text-text-muted not-italic">Do pedido: </span>“{ultima.trechoDoPedido}”
            </blockquote>
          )}
          {ultima.daSecao && (
            <blockquote className="m-0 border-l-2 border-royal py-0.5 pl-3 break-words italic">
              <span className="text-xs text-text-muted not-italic">{ultima.daSecao.origem}: </span>“{ultima.daSecao.trecho}”
            </blockquote>
          )}
          {ultima.norma?.trecho && (
            <blockquote className="m-0 border-l-2 border-royal py-0.5 pl-3 break-words italic">
              <span className="text-xs text-text-muted not-italic">
                {ultima.norma.citacao}
                {ultima.norma.dispositivo ? `, ${ultima.norma.dispositivo}` : ""}
                {ultima.norma.doOrgao ? " (norma do órgão)" : ""}:{" "}
              </span>
              “{ultima.norma.trecho}”
            </blockquote>
          )}
          {ultima.situacao === "possivel_divergencia" && aberto && (
            <p className="m-0 text-text-3">
              Quem decide é você: registre o atendimento e diga na nota o que fica de fora e por quê.
            </p>
          )}
          <p className="m-0 text-xs text-text-muted">
            Conferida por {ultima.conferidaPor} em {formatDataHora(ultima.conferidaEm)}
          </p>
        </div>
      )}
    </div>
  )
}
