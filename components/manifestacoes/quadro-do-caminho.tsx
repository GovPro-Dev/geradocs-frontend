"use client"

import { type ReactNode, useId, useState } from "react"

import { Button, DateInput, FormField, InfoBanner, Tag, ValidationMsg } from "@/components/ui"
import { ErrorState, LoadingState } from "@/components/shared/estados"
import { useToast } from "@/components/shared/providers"
import { RascunhoRecuperado } from "@/components/shared/rascunho-recuperado"
import { ContratacaoPreliminar } from "@/components/shared/valor-preliminar"
import { useDeclararPublicacaoDoEdital, useQuadroDoCaminho } from "@/lib/api/hooks"
import { problemaNaDataDigitada } from "@/lib/calendario"
import { dataBrasiliaISO, formatBRL, formatContagemBR, formatData } from "@/lib/format"
import { useRascunhoLocal } from "@/lib/navegador/rascunho-local"
import type { QuadroDoCaminho as Quadro } from "@/lib/types"

/** A mensagem do servidor, ou a de reserva. */
function mensagem(erro: unknown, reserva: string): string {
  return erro instanceof Error ? erro.message : reserva
}

function plural(n: number, um: string, varios: string): string {
  return n === 1 ? `1 ${um}` : `${formatContagemBR(n)} ${varios}`
}

/**
 * O quadro do caminho (ADR-121 do back-end): o que pesa, nos autos, entre
 * retificar, responder ou recomeçar. Montado pelo servidor sem IA, sempre
 * visível; não sugere caminho. Só a publicação do edital é declarada aqui.
 */
export function QuadroDoCaminho({ processoId, somenteLeitura }: { processoId: string; somenteLeitura: boolean }) {
  const tituloId = useId()
  const quadro = useQuadroDoCaminho(processoId)

  return (
    <section aria-labelledby={tituloId} className="flex flex-col gap-4 rounded-card border border-border bg-surface p-5">
      <div className="min-w-0">
        <h2 id={tituloId} className="m-0 font-display text-md font-bold text-text-1">
          Quadro do Caminho
        </h2>
        <p className="m-0 mt-0.5 text-sm text-text-3">O que pesa nos autos, sem IA. A decisão é da autoridade.</p>
      </div>
      {quadro.isPending ? (
        <LoadingState label="Montando o quadro..." />
      ) : quadro.isError ? (
        <ErrorState message={quadro.error.message} onRetry={() => void quadro.refetch()} />
      ) : (
        <Linhas processoId={processoId} quadro={quadro.data} somenteLeitura={somenteLeitura} />
      )}
    </section>
  )
}

/**
 * Só a publicação do edital, para o processo que ainda não recebeu manifestação
 * (§219): é o que dá para dizer antes dela. O resto do quadro vem com a primeira.
 */
export function PublicacaoNoProcesso({ processoId, somenteLeitura }: { processoId: string; somenteLeitura: boolean }) {
  const tituloId = useId()
  const quadro = useQuadroDoCaminho(processoId)
  return (
    <section aria-labelledby={tituloId} className="flex flex-col gap-3 rounded-card border border-border bg-surface p-5">
      <h2 id={tituloId} className="m-0 font-display text-md font-bold text-text-1">
        Publicação do Edital
      </h2>
      {quadro.isPending ? (
        <LoadingState label="Carregando a publicação..." />
      ) : quadro.isError ? (
        <ErrorState message={quadro.error.message} onRetry={() => void quadro.refetch()} />
      ) : (
        <div className="text-base text-text-1">
          <FaseDoEdital processoId={processoId} fase={quadro.data.fase} somenteLeitura={somenteLeitura} />
        </div>
      )}
    </section>
  )
}

/** Se o edital saiu, por que se sabe, e a data declarada pelo servidor. */
function FaseDoEdital({
  processoId,
  fase,
  somenteLeitura,
}: {
  processoId: string
  fase: Quadro["fase"]
  somenteLeitura: boolean
}) {
  return (
    <>
      <p className="m-0">
        {fase.editalPublicadoEm
          ? `Edital publicado em ${formatData(fase.editalPublicadoEm)}.`
          : fase.sinais.length > 0
            ? "Edital publicado, pelos autos."
            : "Edital não publicado."}
      </p>
      {fase.sinais.length > 0 && (
        <ul aria-label="Sinais de publicação" className="m-0 mt-1 list-disc pl-5 text-sm text-text-3">
          {fase.sinais.map((sinal, indice) => (
            <li key={`${indice}-${sinal}`}>{sinal}</li>
          ))}
        </ul>
      )}
      {fase.haLicitantes && (
        <InfoBanner tone="warning" className="mt-2">
          Há licitantes: desfazer o certame pede a prévia manifestação dos interessados (art. 71, § 3º, da Lei
          14.133/2021).
        </InfoBanner>
      )}
      {!somenteLeitura && <PublicacaoDoEdital processoId={processoId} publicadoEm={fase.editalPublicadoEm} />}
    </>
  )
}

function Linhas({ processoId, quadro, somenteLeitura }: { processoId: string; quadro: Quadro; somenteLeitura: boolean }) {
  const { fase, tempo, rodadas, alcance, valores } = quadro
  return (
    <dl className="m-0 grid grid-cols-1 gap-x-5 gap-y-4 sm:grid-cols-[9rem_minmax(0,1fr)]">
      <Linha titulo="Fase">
        <FaseDoEdital processoId={processoId} fase={fase} somenteLeitura={somenteLeitura} />
      </Linha>

      <Linha titulo="Tempo">
        <p className="m-0">
          {tempo.idadeEmDias < 0
            ? `Abre em ${formatData(tempo.abertoEm)}, daqui a ${plural(-tempo.idadeEmDias, "dia", "dias")}.`
            : `Aberto em ${formatData(tempo.abertoEm)}, há ${plural(tempo.idadeEmDias, "dia", "dias")}.`}
        </p>
        {tempo.atravessouOExercicio && (
          <span className="mt-1 inline-block">
            <Tag tone="warning">Atravessou o exercício</Tag>
          </span>
        )}
      </Linha>

      <Linha titulo="Rodadas">
        <p className="m-0">
          {rodadas.manifestacoes.length === 0
            ? "Nenhuma manifestação de terceiro."
            : plural(rodadas.manifestacoes.length, "manifestação", "manifestações") + "."}
        </p>
        {rodadas.manifestacoes.length > 0 && (
          <ol aria-label="Manifestações em ordem" className="m-0 mt-1 list-decimal pl-5 text-sm text-text-3">
            {rodadas.manifestacoes.map((rodada) => (
              <li key={rodada.manifestacaoId}>
                {rodada.rotulo}
                {rodada.emitidaEm ? `, ${formatData(rodada.emitidaEm)}` : ""}:{" "}
                {plural(rodada.total, "item", "itens")}, {plural(rodada.abertos, "aberto", "abertos")}
              </li>
            ))}
          </ol>
        )}
        {rodadas.voltaram.length > 0 && (
          <div className="mt-2">
            <Tag tone="danger">{plural(rodadas.voltaram.length, "item voltou", "itens voltaram")} ao mesmo ponto</Tag>
            <ul aria-label="Itens que voltaram" className="m-0 mt-1 list-disc pl-5 text-sm text-text-2">
              {rodadas.voltaram.map((ponto) => (
                <li key={ponto.apontamentoId}>
                  {ponto.rotulo}: {ponto.documento}, {ponto.secao}. {ponto.naoAcolhido ? "Não acolhido" : "Já atendido"} em{" "}
                  {ponto.rotuloAnterior}.
                </li>
              ))}
            </ul>
          </div>
        )}
        {rodadas.modalidade.length > 0 && (
          <div className="mt-2">
            <Tag tone="violet">Modalidade já questionada</Tag>
            <ul aria-label="Itens sobre a modalidade" className="m-0 mt-1 list-disc pl-5 text-sm text-text-2">
              {rodadas.modalidade.map((item) => (
                <li key={item.apontamentoId}>
                  {item.rotulo}: {item.resumo} ({item.aberto ? "aberto" : "resolvido"})
                </li>
              ))}
            </ul>
          </div>
        )}
      </Linha>

      <Linha titulo="Alcance">
        <p className="m-0">
          {alcance.abertos === 0
            ? "Nenhum apontamento de terceiro aberto."
            : `${plural(alcance.abertos, "apontamento aberto", "apontamentos abertos")}, ${formatContagemBR(
                alcance.condicionam,
              )} condiciona${alcance.condicionam === 1 ? "" : "m"} o seguimento.`}
        </p>
        {alcance.assuntos.length > 0 && (
          <p className="m-0 mt-1 text-sm font-semibold text-tint-warning-fg">
            Base econômica atingida, pelo título da seção: {alcance.assuntos.join(", ")}.
          </p>
        )}
        {alcance.pontos.length > 0 && (
          <ul aria-label="Pontos atingidos" className="m-0 mt-1 list-disc pl-5 text-sm text-text-3">
            {alcance.pontos.map((ponto) => (
              <li key={`${ponto.documento ?? ""}|${ponto.secao ?? ""}`}>
                {ponto.documento === null ? "Processo" : ponto.documento}
                {ponto.documento !== null && `, ${ponto.secao ?? "documento todo"}`}:{" "}
                {plural(ponto.abertos, "aberto", "abertos")}
                {ponto.condicionam > 0 && `, ${formatContagemBR(ponto.condicionam)} condiciona${ponto.condicionam === 1 ? "" : "m"}`}
                {ponto.assuntos.length > 0 && ` (${ponto.assuntos.join(", ")})`}
              </li>
            ))}
          </ul>
        )}
      </Linha>

      <Linha titulo="Valor">
        <p className="m-0">
          Valor da contratação:{" "}
          {valores.cadastro > 0 ? <span className="font-mono">{formatBRL(valores.cadastro)}</span> : "não informado"}.
        </p>
        <ContratacaoPreliminar processoId={processoId} />
        {valores.citados.length > 0 && (
          <ul aria-label="Valores citados" className="m-0 mt-1 list-disc pl-5 text-sm text-text-3">
            {valores.citados.map((citado) => (
              <li key={`${citado.documento}|${citado.secao}`}>
                {citado.documento}, {citado.secao}: <span className="font-mono">{formatBRL(citado.valor)}</span>
              </li>
            ))}
          </ul>
        )}
        {valores.citados.length > 0 && (
          <p className="m-0 mt-1 text-xs text-text-3">Em cada seção de estimativa, o total ou, sem ele, o maior valor citado.</p>
        )}
        {valores.divergem && (
          <span className="mt-1 inline-block">
            <Tag tone="danger">Valores divergentes</Tag>
          </span>
        )}
      </Linha>
    </dl>
  )
}

function Linha({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-sm font-bold text-text-2">{titulo}</dt>
      <dd className="m-0 min-w-0 text-base text-text-1">{children}</dd>
    </>
  )
}

/**
 * A data de publicação do edital: a plataforma não publica edital, então o
 * servidor declara. Desfazer apaga a declaração; a data futura e a anterior à
 * abertura do processo são recusadas pelo servidor.
 */
function PublicacaoDoEdital({ processoId, publicadoEm }: { processoId: string; publicadoEm: string | null }) {
  const campoId = useId()
  const showToast = useToast()
  const declarar = useDeclararPublicacaoDoEdital(processoId)
  const [data, setData] = useState(publicadoEm ?? "")
  const [erro, setErro] = useState<string | null>(null)
  // A data escolhida e não salva volta depois de atualizar (§150). Salva, ela
  // vira a base do quadro e sai da aba sozinha.
  const local = useRascunhoLocal(`edital:${processoId}`, { data }, { data: publicadoEm ?? "" }, (v) => setData(v.data))
  const problema =
    data === ""
      ? "Escolha a data da publicação."
      : (problemaNaDataDigitada(data) ?? (data === publicadoEm ? "Esta já é a data salva." : null))

  const enviar = (valor: string | null) => {
    setErro(null)
    declarar.mutate(valor, {
      onSuccess: () => {
        setData(valor ?? "")
        showToast(valor === null ? "Publicação do edital desfeita." : "Publicação do edital salva.")
      },
      onError: (falha) => setErro(mensagem(falha, "Não foi possível salvar a publicação do edital.")),
    })
  }

  return (
    <div className="mt-3 flex flex-wrap items-end gap-2">
      <RascunhoRecuperado recuperado={local.recuperado} onDescartar={local.descartar} className="basis-full" />
      <div className="w-48">
        <FormField label="Edital Publicado em" htmlFor={campoId}>
          <DateInput id={campoId} value={data} onChange={setData} max={dataBrasiliaISO()} />
        </FormField>
      </div>
      <Button
        size="sm"
        disabled={declarar.isPending || problema !== null}
        ariaDescribedBy={problema ? `${campoId}-motivo` : undefined}
        onClick={() => enviar(data)}
      >
        {declarar.isPending ? "Salvando..." : "Salvar"}
      </Button>
      {publicadoEm !== null && (
        <Button size="sm" variant="secondary" disabled={declarar.isPending} onClick={() => enviar(null)}>
          Limpar
        </Button>
      )}
      {problema && (
        <span id={`${campoId}-motivo`} className="basis-full text-sm text-text-3">
          {problema}
        </span>
      )}
      {erro && (
        <div className="basis-full">
          <ValidationMsg type="error" msg={erro} />
        </div>
      )}
    </div>
  )
}
