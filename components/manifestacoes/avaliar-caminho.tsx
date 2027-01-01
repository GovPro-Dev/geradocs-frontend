"use client"

import { useId, useState } from "react"

import { Button, Checkbox, FormField, InfoBanner, Tag, Textarea, ValidationMsg } from "@/components/ui"
import { IconSparkles } from "@/components/ui/icons"
import { MenuDeOpcoes } from "@/components/shared/menu-de-opcoes"
import { ErrorState, InlineSpinner, LoadingState } from "@/components/shared/estados"
import { useToast } from "@/components/shared/providers"
import { RascunhoRecuperado } from "@/components/shared/rascunho-recuperado"
import { ApiError } from "@/lib/api/auth-client"
import { useAvaliacaoDoCaminho, useAvaliarCaminho, useEscolherCaminho, useEstadoDaIa } from "@/lib/api/hooks"
import { ehLimiteDaIa } from "@/lib/api/limite-da-ia"
import { formatContagemBR, formatDataHora } from "@/lib/format"
import { useAbrirComRascunho, useRascunhoLocal } from "@/lib/navegador/rascunho-local"
import type { ApontamentoLigado, AvaliacaoDoCaminho, CaminhoDoProcesso } from "@/lib/types"

/** A nota da escolha, como o servidor limita. */
export const NOTA_MAXIMA = 2000

function plural(n: number, um: string, varios: string): string {
  return n === 1 ? `1 ${um}` : `${formatContagemBR(n)} ${varios}`
}

/**
 * A recusa da resposta (`AI_GENERATED_DRAFT_REJECTED`) quer dizer que nada do
 * que a IA devolveu passou na conferência; a mensagem do servidor fala em
 * "rascunho", que aqui não diz nada.
 */
function mensagemDoErro(erro: Error): string {
  if (erro instanceof ApiError && erro.code === "AI_GENERATED_DRAFT_REJECTED") {
    return "A IA não devolveu uma sugestão conferida. Os caminhos continuam abaixo: escolha pelos fatos do quadro ou avalie de novo."
  }
  return erro.message
}

function Ligados({ apontamentos }: { apontamentos: ApontamentoLigado[] }) {
  if (apontamentos.length === 0) return null
  return (
    <span className="mt-0.5 block text-xs text-text-3">
      {apontamentos.map((item) => item.rotulo).join("; ")}
    </span>
  )
}

/**
 * "Avaliar caminho" (ADR-122 do back-end): os caminhos lado a lado, com o
 * que cada um exige montado pelo servidor; a sugestão da IA, quando pedida,
 * com os motivos ligados aos apontamentos; e a escolha, que é do servidor.
 * Trocar a sugestão pede a nota, que fica nos autos.
 */
export function AvaliarCaminho({ processoId, somenteLeitura }: { processoId: string; somenteLeitura: boolean }) {
  const tituloId = useId()
  const avaliacao = useAvaliacaoDoCaminho(processoId)

  return (
    <section aria-labelledby={tituloId} className="flex flex-col gap-4 rounded-card border border-border bg-surface p-5">
      <div className="min-w-0">
        <h2 id={tituloId} className="m-0 font-display text-md font-bold text-text-1">
          Avaliar Caminho
        </h2>
        <p className="m-0 mt-0.5 text-sm text-text-3">
          Retificar, responder ou recomeçar: o que cada caminho exige. A IA sugere; quem escolhe é você.
        </p>
      </div>
      {avaliacao.isPending ? (
        <LoadingState label="Montando os caminhos..." />
      ) : avaliacao.isError ? (
        <ErrorState message={avaliacao.error.message} onRetry={() => void avaliacao.refetch()} />
      ) : (
        <Painel processoId={processoId} dados={avaliacao.data} somenteLeitura={somenteLeitura} />
      )}
    </section>
  )
}

function Painel({
  processoId,
  dados,
  somenteLeitura,
}: {
  processoId: string
  dados: AvaliacaoDoCaminho
  somenteLeitura: boolean
}) {
  const [escolhendo, setEscolhendo] = useState<CaminhoDoProcesso | null>(null)
  const [verRecomecar, setVerRecomecar] = useState(false)
  const { avaliacao, escolha } = dados
  // A escolha digitada e não confirmada volta aberta depois de atualizar a página (decisão 150).
  useAbrirComRascunho(somenteLeitura ? null : `caminho:${processoId}:retificar`, () => setEscolhendo("retificar"))
  useAbrirComRascunho(somenteLeitura ? null : `caminho:${processoId}:responder`, () => setEscolhendo("responder"))
  useAbrirComRascunho(somenteLeitura ? null : `caminho:${processoId}:recomecar`, () => setEscolhendo("recomecar"))

  /*
    Recomeçar desfaz o processo e é o caminho raro: fica em Mais Opções até ser
    pedido, sugerido pela IA ou escolhido (§219).
  */
  const comRecomecar =
    verRecomecar ||
    escolhendo === "recomecar" ||
    avaliacao?.sugerido === "recomecar" ||
    escolha?.caminho === "recomecar"
  const opcoes = dados.opcoes.filter((opcao) => opcao.caminho !== "recomecar" || comRecomecar)

  return (
    <>
      {!somenteLeitura && <PedirAvaliacao processoId={processoId} abertos={dados.abertos} />}
      {avaliacao && <Sugestao avaliacao={avaliacao} />}
      {escolha && <EscolhaVigente dados={dados} />}

      <ul aria-label="Caminhos" className={`m-0 grid list-none grid-cols-1 gap-3 p-0 ${opcoes.length > 2 ? "lg:grid-cols-3" : "lg:grid-cols-2"}`}
      >
        {opcoes.map((opcao) => {
          const sugerido = avaliacao?.sugerido === opcao.caminho
          const escolhido = escolha?.caminho === opcao.caminho
          const observacoes = avaliacao?.observacoes.filter((nota) => nota.caminho === opcao.caminho) ?? []
          return (
            <li
              key={opcao.caminho}
              aria-label={opcao.rotulo}
              className={`flex min-w-0 flex-col gap-2 rounded-md border p-3.5 ${
                sugerido ? "border-royal" : "border-border-soft"
              }`}
            >
              <div className="flex flex-wrap items-center gap-1.5">
                <h3 className="m-0 text-base font-bold text-text-1">{opcao.rotulo}</h3>
                {sugerido && <Tag tone="violet">Sugerido pela IA</Tag>}
                {escolhido && <Tag tone="success">Escolhido</Tag>}
              </div>
              {opcao.exige.length === 0 ? (
                <p className="m-0 text-sm text-text-3">Nada a fazer neste caminho: não há item aberto.</p>
              ) : (
                <ul aria-label={`O que ${opcao.rotulo} exige`} className="m-0 list-disc pl-5 text-sm text-text-2">
                  {opcao.exige.map((item, indice) => (
                    <li key={`${indice}-${item}`}>{item}</li>
                  ))}
                </ul>
              )}
              {observacoes.length > 0 && (
                <div className="rounded-md bg-ice px-2.5 py-2 text-sm text-text-2">
                  <span className="text-xs font-semibold text-text-1">Neste processo, pela IA</span>
                  <ul aria-label={`Observações da IA sobre ${opcao.rotulo}`} className="m-0 mt-1 list-disc pl-5">
                    {observacoes.map((nota, indice) => (
                      <li key={`${indice}-${nota.texto}`}>
                        {nota.texto}
                        <Ligados apontamentos={nota.apontamentos} />
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {!somenteLeitura && escolhendo !== opcao.caminho && (
                <div className="mt-auto pt-1">
                  <Button size="sm" variant="secondary" onClick={() => setEscolhendo(opcao.caminho)}>
                    Escolher {opcao.rotulo}
                  </Button>
                </div>
              )}
              {!somenteLeitura && escolhendo === opcao.caminho && (
                <Escolher
                  processoId={processoId}
                  dados={dados}
                  caminho={opcao.caminho}
                  rotulo={opcao.rotulo}
                  onFechar={() => setEscolhendo(null)}
                />
              )}
            </li>
          )
        })}
      </ul>
      {opcoes.length < dados.opcoes.length && (
        <MenuDeOpcoes
          rotulo="Mais Opções"
          de="de caminho"
          opcoes={[
            {
              chave: "recomecar",
              rotulo: "Recomeçar",
              descricao: "Arquivar este processo e abrir outro. Veja o que isso exige.",
              onEscolher: () => setVerRecomecar(true),
            },
          ]}
        />
      )}
    </>
  )
}

function PedirAvaliacao({ processoId, abertos }: { processoId: string; abertos: number }) {
  const id = useId()
  const showToast = useToast()
  const estadoDaIa = useEstadoDaIa()
  const avaliar = useAvaliarCaminho(processoId)
  const [pedindo, setPedindo] = useState(false)
  const [ciencia, setCiencia] = useState(false)

  const motivo =
    abertos === 0
      ? "Não há apontamento de terceiro aberto: não há caminho a avaliar."
      : estadoDaIa === "verificando"
        ? "Verificando a IA..."
        : estadoDaIa === "sem-modelo"
          ? "Nenhum modelo de IA configurado nesta instalação. Os caminhos e o quadro continuam aqui."
          : estadoDaIa === "sem-teto"
            ? "A IA não está liberada para esta entidade. Fale com o administrador da plataforma."
            : "A IA lê o quadro e os apontamentos abertos e sugere um caminho, com os motivos."
  // O limite do plano abre o aviso próprio (ADR 109): repetir aqui seria dizer a mesma coisa duas vezes.
  const erro = avaliar.isError && !ehLimiteDaIa(avaliar.error) ? avaliar.error : null

  const enviar = () =>
    avaliar.mutate(undefined, {
      onSuccess: () => {
        setPedindo(false)
        setCiencia(false)
        showToast("Sugestão da IA registrada.")
      },
    })

  if (!pedindo) {
    return (
      <div className="flex flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="secondary"
            icon={<IconSparkles size={14} />}
            disabled={estadoDaIa !== "disponivel" || abertos === 0}
            ariaDescribedBy={`${id}-motivo`}
            onClick={() => {
              avaliar.reset()
              setPedindo(true)
            }}
          >
            Avaliar com IA
          </Button>
        </div>
        <p id={`${id}-motivo`} className="m-0 text-sm text-text-3">
          {motivo}
        </p>
      </div>
    )
  }

  return (
    <section aria-label="Avaliar com IA" className="flex flex-col gap-2.5 rounded-md border border-border bg-ice p-3.5">
      <p className="m-0 text-sm text-text-2">
        Vão à IA o quadro do caminho, os dados do processo e até 15 dos{" "}
        {plural(abertos, "apontamento aberto", "apontamentos abertos")}, com o trecho de cada um. Passando do limite,
        vão primeiro os que condicionam o seguimento e os que atingem a base econômica.
      </p>
      <label htmlFor={`${id}-ciencia`} className="flex cursor-pointer items-start gap-2 text-sm text-text-2">
        <Checkbox
          checked={ciencia}
          onChange={setCiencia}
          id={`${id}-ciencia`}
          className="mt-0.5"
        />
        <span>
          Estou ciente de que os apontamentos, o quadro e os dados do processo vão para a IA de um terceiro. CPF,
          RG, matrícula, conta bancária, e-mail, telefone e OAB saem mascarados; nomes de pessoas não são reconhecidos e vão como estão.
        </span>
      </label>
      {erro && <ValidationMsg type="error" msg={mensagemDoErro(erro)} />}
      <div className="flex flex-wrap items-center justify-end gap-2">
        {avaliar.isPending && <InlineSpinner label="Avaliando... aguarde." />}
        <Button size="sm" variant="ghost" disabled={avaliar.isPending} onClick={() => setPedindo(false)}>
          Cancelar
        </Button>
        <Button size="sm" icon={<IconSparkles size={14} />} disabled={!ciencia || avaliar.isPending} onClick={enviar}>
          {avaliar.isPending ? "Avaliando... aguarde." : "Enviar à IA"}
        </Button>
      </div>
    </section>
  )
}

function Sugestao({ avaliacao }: { avaliacao: NonNullable<AvaliacaoDoCaminho["avaliacao"]> }) {
  return (
    <section
      aria-label="Sugestão da IA"
      className="flex flex-col gap-2 rounded-md border border-border-soft px-3.5 py-3 text-sm text-text-2"
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold text-text-1">Sugestão da IA: {avaliacao.rotuloSugerido}</span>
        <Tag tone="violet">Sugestão</Tag>
      </div>
      {avaliacao.anteriorAosAutos && (
        <InfoBanner tone="warning">
          Os apontamentos abertos mudaram depois desta avaliação. Avalie de novo para a IA ler os autos atuais.
        </InfoBanner>
      )}
      <ol aria-label="Motivos da sugestão" className="m-0 list-decimal pl-5">
        {avaliacao.motivos.map((motivo, indice) => (
          <li key={`${indice}-${motivo.texto}`} className="break-words">
            {motivo.texto}
            <Ligados apontamentos={motivo.apontamentos} />
          </li>
        ))}
      </ol>
      {avaliacao.enviados < avaliacao.abertos && (
        <p className="m-0 text-text-3">
          Foram à IA {formatContagemBR(avaliacao.enviados)} de {formatContagemBR(avaliacao.abertos)} apontamentos
          abertos; os demais ficaram de fora pelo limite do envio.
        </p>
      )}
      <p className="m-0 text-xs text-text-muted">
        Avaliada por {avaliacao.avaliadaPor} em {formatDataHora(avaliacao.avaliadaEm)}. É sugestão: a decisão é da
        autoridade.
      </p>
    </section>
  )
}

function EscolhaVigente({ dados }: { dados: AvaliacaoDoCaminho }) {
  const escolha = dados.escolha!
  const sobre =
    escolha.seguiuASugestao === null
      ? "sem avaliação da IA"
      : escolha.seguiuASugestao
        ? "seguiu a sugestão da IA"
        : "trocou a sugestão da IA"
  const anterior =
    escolha.avaliacaoId !== null && dados.avaliacao !== null && escolha.avaliacaoId !== dados.avaliacao.id
  return (
    <section
      aria-label="Caminho escolhido"
      className="rounded-md border border-tint-success-border bg-tint-success-bg px-3.5 py-3"
    >
      <p className="m-0 text-sm font-semibold text-tint-success-fg">
        Caminho escolhido: {escolha.rotulo}, {sobre}.
      </p>
      {escolha.nota && <p className="m-0 mt-1 text-sm break-words text-text-2">Nota: {escolha.nota}</p>}
      {anterior && (
        <p className="m-0 mt-1 text-sm text-text-2">Escolhido sobre uma avaliação anterior à última.</p>
      )}
      <p className="m-0 mt-1 text-xs text-text-muted">
        Por {escolha.escolhidaPor} em {formatDataHora(escolha.escolhidaEm)}.
      </p>
    </section>
  )
}

function Escolher({
  processoId,
  dados,
  caminho,
  rotulo,
  onFechar,
}: {
  processoId: string
  dados: AvaliacaoDoCaminho
  caminho: CaminhoDoProcesso
  rotulo: string
  onFechar: () => void
}) {
  const id = useId()
  const showToast = useToast()
  const escolher = useEscolherCaminho(processoId)
  const [nota, setNota] = useState("")
  const local = useRascunhoLocal(`caminho:${processoId}:${caminho}`, { nota }, { nota: "" }, (valores) =>
    setNota(valores.nota),
  )
  const avaliacao = dados.avaliacao
  const troca = avaliacao !== null && avaliacao.sugerido !== caminho
  const limpa = nota.trim()
  const escolha = dados.escolha
  const igual =
    escolha !== null &&
    escolha.caminho === caminho &&
    escolha.avaliacaoId === (avaliacao?.id ?? null) &&
    (escolha.nota ?? "") === limpa
  const problema =
    troca && limpa === ""
      ? "Diga por que troca a sugestão da IA: a nota fica nos autos."
      : limpa.length > NOTA_MAXIMA
        ? `A nota tem no máximo ${formatContagemBR(NOTA_MAXIMA)} caracteres.`
        : igual
          ? "Este já é o caminho escolhido, com esta nota."
          : null

  const confirmar = () =>
    escolher.mutate(
      { caminho, avaliacaoId: avaliacao?.id ?? null, nota: limpa === "" ? null : limpa },
      {
        onSuccess: () => {
          local.concluir()
          showToast(`Caminho escolhido: ${rotulo}.`)
          onFechar()
        },
      },
    )

  return (
    <div role="group" aria-label={`Escolher ${rotulo}`} className="flex flex-col gap-2 border-t border-border-soft pt-2.5">
      <RascunhoRecuperado recuperado={local.recuperado} onDescartar={local.descartar} />
      <FormField label={troca ? "Por que troca a sugestão da IA" : "Nota (opcional)"} htmlFor={`${id}-nota`}>
        <Textarea id={`${id}-nota`} rows={3} value={nota} onChange={(e) => setNota(e.target.value)} />
      </FormField>
      {problema && (
        <span id={`${id}-motivo`} className="text-sm text-text-3">
          {problema}
        </span>
      )}
      {escolher.isError && <ValidationMsg type="error" msg={escolher.error.message} />}
      <div className="flex flex-wrap justify-end gap-2">
        <Button
          size="sm"
          variant="ghost"
          disabled={escolher.isPending}
          onClick={() => {
            local.concluir()
            onFechar()
          }}
        >
          Cancelar
        </Button>
        <Button
          size="sm"
          disabled={escolher.isPending || problema !== null}
          ariaDescribedBy={problema ? `${id}-motivo` : undefined}
          onClick={confirmar}
        >
          {escolher.isPending ? "Salvando..." : "Confirmar Escolha"}
        </Button>
      </div>
    </div>
  )
}
