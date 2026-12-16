"use client"

import { useId, useState } from "react"

import { Button, FormField, InfoBanner, Input, Tag, ValidationMsg } from "@/components/ui"
import { IconSparkles } from "@/components/ui/icons"
import { InlineSpinner } from "@/components/shared/estados"
import { useToast } from "@/components/shared/providers"
import { CamposDaManifestacao } from "@/components/manifestacoes/campos-da-manifestacao"
import { CamposDoApontamento } from "@/components/manifestacoes/campos-do-apontamento"
import { useConfirmarLeitura, useEstadoDaIa, useLerComIa, usePreviaDaLeitura } from "@/lib/api/hooks"
import { ehLimiteDaIa } from "@/lib/api/limite-da-ia"
import { CATALOGO } from "@/lib/documentos/catalogo"
import { chamadasDaLeitura, problemaNaConfirmacaoDaLeitura } from "@/lib/dominio"
import { formatContagemBR } from "@/lib/format"
import type {
  ApontamentoInput,
  DadoMascarado,
  DadosDaManifestacao,
  LeituraDaIa,
  Manifestacao,
  PreviaDaLeitura,
  PropostaDaLeitura,
  TipoDocumento,
} from "@/lib/types"

const ROTULO_DO_DADO: Record<DadoMascarado["tipo"], string> = {
  cpf: "CPF",
  email: "E-mail",
  telefone: "Telefone",
  oab: "OAB",
}

/** Onde a leitura parou: o que ainda falta ler. */
type Sobra = NonNullable<LeituraDaIa["sobra"]>

/** O que reabre a prévia: o intervalo de páginas e os parágrafos que não vão. */
interface Pedido {
  paginaInicial: string
  paginaFinal: string
  tirarAntesDe?: number
}

interface PropostaEmRevisao {
  proposta: PropostaDaLeitura
  marcada: boolean
  editando: boolean
  valor: ApontamentoInput
}

function plural(total: number, um: string, varios: string): string {
  return total === 1 ? `1 ${um}` : `${formatContagemBR(total)} ${varios}`
}

function mensagem(erro: unknown, reserva: string): string {
  return erro instanceof Error ? erro.message : reserva
}

function paraPagina(digitado: string): number | null {
  return digitado === "" ? null : Number(digitado)
}

function emRevisao(proposta: PropostaDaLeitura): PropostaEmRevisao {
  return {
    proposta,
    // O que já está registrado vem desmarcado: registrar de novo duplicaria o item.
    marcada: proposta.itemJaRegistrado === undefined,
    editando: false,
    valor: {
      resumo: proposta.resumo,
      trecho: proposta.trecho,
      pagina: proposta.pagina ?? null,
      documentoAlvo: proposta.documentoAlvo ?? null,
      secaoAlvo: proposta.secaoAlvo?.codigo ?? null,
      condicionaSeguimento: proposta.condicionaSeguimento,
    },
  }
}

const HOMOLOGACAO_EM_BRANCO: DadosDaManifestacao = {
  tipo: "AUTHORITY_DECISION",
  emissor: "",
  numeroDoEmissor: "",
  protocolo: "",
  emitidaEm: "",
  peca: "",
}

/** "a partir da página 7" ou "a partir do parágrafo 41", quando não há páginas. */
function ondeParou(sobra: Sobra): string {
  return sobra.pagina ? `a partir da página ${sobra.pagina}` : `a partir do parágrafo ${sobra.paragrafo + 1}`
}

/**
 * A leitura da manifestação pela IA (ADR-112 do back-end). A prévia mostra os
 * parágrafos como iriam, já mascarados, deixa tirar o que não deve ir e pede a
 * ciência. A IA propõe os apontamentos e, se o arquivo traz a homologação, onde
 * ela começa. Nada é gravado até o servidor conferir e confirmar.
 */
export function LeituraComIa({
  processoId,
  manifestacao,
  documentos,
  texto,
}: {
  processoId: string
  manifestacao: Manifestacao
  /** Os documentos previstos no processo: só eles podem ser alvo. */
  documentos: TipoDocumento[]
  /** O texto da revisão vigente, em que cada trecho é conferido. */
  texto: string
}) {
  const id = useId()
  const estadoDaIa = useEstadoDaIa()
  const previa = usePreviaDaLeitura(processoId, manifestacao.id)
  const ler = useLerComIa(processoId, manifestacao.id)
  const [aberta, setAberta] = useState<PreviaDaLeitura | null>(null)
  const [pedido, setPedido] = useState<Pedido>({ paginaInicial: "", paginaFinal: "" })
  const [tirados, setTirados] = useState<ReadonlySet<number>>(new Set())
  const [ciencia, setCiencia] = useState(false)
  const [leitura, setLeitura] = useState<LeituraDaIa | null>(null)
  const [restante, setRestante] = useState<{ sobra?: Sobra; mais: boolean } | null>(null)

  const motivoDaIa =
    estadoDaIa === "verificando"
      ? "Verificando a IA..."
      : estadoDaIa === "sem-modelo"
        ? "Nenhum modelo de IA configurado nesta instalação. Registre os apontamentos à mão."
        : estadoDaIa === "sem-teto"
          ? "A IA não está liberada para esta entidade. Fale com o administrador da plataforma."
          : "A IA propõe os apontamentos com o trecho de cada um. Nada é gravado até você confirmar."

  const abrir = (novo: Pedido) => {
    ler.reset()
    previa.mutate(
      { paginaInicial: paraPagina(novo.paginaInicial), paginaFinal: paraPagina(novo.paginaFinal) },
      {
        // Só a prévia que chegou muda o pedido: o envio vai sempre com o intervalo da prévia na tela.
        onSuccess: (dados) => {
          setPedido(novo)
          setAberta(dados)
          const corte = novo.tirarAntesDe
          setTirados(
            new Set(corte === undefined ? [] : dados.paragrafos.filter((p) => p.indice < corte).map((p) => p.indice)),
          )
          setCiencia(false)
          setRestante(null)
        },
      },
    )
  }

  const alternar = (indice: number, enviar: boolean) =>
    setTirados((atuais) => {
      const novos = new Set(atuais)
      if (enviar) novos.delete(indice)
      else novos.add(indice)
      return novos
    })

  const enviar = (dados: PreviaDaLeitura) =>
    ler.mutate(
      {
        revisao: dados.revisao,
        tirados: [...tirados],
        paginaInicial: paraPagina(pedido.paginaInicial),
        paginaFinal: paraPagina(pedido.paginaFinal),
        ciencia,
      },
      {
        onSuccess: (resultado) => {
          setAberta(null)
          setLeitura(resultado)
        },
      },
    )

  // O limite do plano abre o aviso próprio (ADR 109): repetir aqui seria dizer a mesma coisa duas vezes.
  const erroDaPrevia = previa.isError ? previa.error : null
  const erroDoEnvio = ler.isError && !ehLimiteDaIa(ler.error) ? ler.error : null

  if (leitura) {
    return (
      <PropostasDaLeitura
        processoId={processoId}
        manifestacaoId={manifestacao.id}
        documentos={documentos}
        texto={texto}
        leitura={leitura}
        onFechar={(gravou) => {
          setLeitura(null)
          if (gravou && (leitura.sobra || leitura.maisApontamentos)) {
            setRestante({ ...(leitura.sobra ? { sobra: leitura.sobra } : {}), mais: leitura.maisApontamentos })
          }
        }}
      />
    )
  }

  return (
    <section aria-label="Leitura pela IA" className="flex flex-col gap-2.5 rounded-card border border-border bg-surface p-4">
      {!aberta && (
        <>
          {restante && (
            <InfoBanner tone="warning">
              {restante.mais && "A IA achou mais apontamentos do que cabem numa leitura. "}
              {restante.sobra
                ? `O texto ${ondeParou(restante.sobra)} não foi lido. Leia o resto para ver o que falta.`
                : "Leia de novo para ver o que falta."}
            </InfoBanner>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="secondary"
              icon={<IconSparkles size={14} />}
              disabled={estadoDaIa !== "disponivel" || previa.isPending}
              ariaDescribedBy={`${id}-motivo`}
              onClick={() =>
                abrir(
                  restante?.sobra
                    ? {
                        paginaInicial: restante.sobra.pagina ? String(restante.sobra.pagina) : "",
                        paginaFinal: "",
                        tirarAntesDe: restante.sobra.paragrafo,
                      }
                    : { paginaInicial: "", paginaFinal: "" },
                )
              }
            >
              {restante?.sobra ? "Ler o Resto com IA" : "Ler com IA"}
            </Button>
            {previa.isPending && <InlineSpinner label="Separando os parágrafos... aguarde." />}
          </div>
          <p id={`${id}-motivo`} className="m-0 text-sm text-text-3">
            {motivoDaIa}
          </p>
          {erroDaPrevia && <ValidationMsg type="error" msg={erroDaPrevia.message} />}
        </>
      )}

      {aberta && (
        <Previa
          previa={aberta}
          pedido={pedido}
          tirados={tirados}
          ciencia={ciencia}
          atualizando={previa.isPending}
          pendente={ler.isPending}
          erro={erroDoEnvio ?? erroDaPrevia}
          onPedido={abrir}
          onAlternar={alternar}
          onCiencia={setCiencia}
          onEnviar={() => enviar(aberta)}
          onCancelar={() => setAberta(null)}
        />
      )}
    </section>
  )
}

function Previa({
  previa,
  pedido,
  tirados,
  ciencia,
  atualizando,
  pendente,
  erro,
  onPedido,
  onAlternar,
  onCiencia,
  onEnviar,
  onCancelar,
}: {
  previa: PreviaDaLeitura
  pedido: Pedido
  tirados: ReadonlySet<number>
  ciencia: boolean
  atualizando: boolean
  pendente: boolean
  erro: Error | null
  onPedido: (pedido: Pedido) => void
  onAlternar: (indice: number, enviar: boolean) => void
  onCiencia: (ciencia: boolean) => void
  onEnviar: () => void
  onCancelar: () => void
}) {
  const id = useId()
  const [inicial, setInicial] = useState(pedido.paginaInicial)
  const [final, setFinal] = useState(pedido.paginaFinal)
  const vao = previa.paragrafos.filter((p) => !tirados.has(p.indice))
  const plano = chamadasDaLeitura(vao, previa.tamanhoDaChamada, previa.maxChamadas)
  const naoCabem = new Set(plano.foraDoEnvio)
  const intervaloInvalido = inicial !== "" && final !== "" && Number(final) < Number(inicial)
  const intervaloMudou = inicial !== pedido.paginaInicial || final !== pedido.paginaFinal

  return (
    <>
      {previa.processo.diverge && (
        <InfoBanner tone="warning">
          A manifestação cita {previa.processo.citados.length === 1 ? "o processo" : "os processos"}{" "}
          {previa.processo.citados.join(", ")}, e este é o {previa.processo.esperado}. Confira se o arquivo é deste
          processo antes de enviar.
        </InfoBanner>
      )}
      {previa.homologacaoJaLigada && (
        <InfoBanner tone="info">
          A homologação deste arquivo já foi registrada. A IA não aponta outra, e o item novo dela vai para a registrada.
        </InfoBanner>
      )}

      {previa.paginas !== undefined && (
        <div className="flex flex-wrap items-end gap-2">
          <FormField label="Da Página" htmlFor={`${id}-de`}>
            <Input
              id={`${id}-de`}
              inputMode="numeric"
              value={inicial}
              onChange={(e) => setInicial(e.target.value.replace(/\D/g, ""))}
              placeholder="1"
            />
          </FormField>
          <FormField label="Até a Página" htmlFor={`${id}-ate`}>
            <Input
              id={`${id}-ate`}
              inputMode="numeric"
              value={final}
              onChange={(e) => setFinal(e.target.value.replace(/\D/g, ""))}
              placeholder={String(previa.paginas)}
            />
          </FormField>
          <Button
            size="sm"
            variant="secondary"
            disabled={!intervaloMudou || intervaloInvalido || atualizando}
            ariaDescribedBy={intervaloInvalido ? `${id}-intervalo` : undefined}
            onClick={() => onPedido({ paginaInicial: inicial, paginaFinal: final })}
          >
            {atualizando ? "Atualizando..." : "Atualizar Prévia"}
          </Button>
          {intervaloInvalido && (
            <span id={`${id}-intervalo`} className="text-sm text-danger">
              A página final vem depois da inicial.
            </span>
          )}
        </div>
      )}

      {previa.paragrafos.length === 0 ? (
        <InfoBanner tone="info">Não há texto nessas páginas. Escolha outro intervalo.</InfoBanner>
      ) : (
        <>
          <p className="m-0 text-sm text-text-2">
            {previa.paginas !== undefined ? `O arquivo tem ${plural(previa.paginas, "página", "páginas")}. ` : ""}
            Vão à IA os parágrafos marcados, com os dados pessoais trocados por marcadores. Tire o que não deve ir.
          </p>
          <ul aria-label="Parágrafos" className="m-0 flex max-h-96 list-none flex-col gap-1.5 overflow-y-auto p-0">
            {previa.paragrafos.map((paragrafo) => {
              const rotulo = `parágrafo ${paragrafo.indice + 1}`
              return (
                <li key={paragrafo.indice} className="rounded-md border border-border-soft px-3 py-2">
                  <label className="flex cursor-pointer items-start gap-2">
                    <input
                      type="checkbox"
                      className="mt-0.5 size-4 accent-royal"
                      checked={!tirados.has(paragrafo.indice)}
                      aria-label={`Enviar o ${rotulo}`}
                      onChange={(e) => onAlternar(paragrafo.indice, e.target.checked)}
                    />
                    <span className="flex min-w-0 flex-col gap-1">
                      <span className="text-xs text-text-3">
                        {paragrafo.pagina ? `Página ${paragrafo.pagina} · ` : ""}
                        {plural(paragrafo.texto.length, "caractere", "caracteres")}
                        {naoCabem.has(paragrafo.indice) && " · não cabe no envio"}
                      </span>
                      <span className="line-clamp-3 text-sm break-words whitespace-pre-line text-text-1">
                        {paragrafo.texto}
                      </span>
                      {paragrafo.dadosMascarados.length > 0 && (
                        <span className="flex flex-wrap gap-1.5">
                          {paragrafo.dadosMascarados.map((dado, indice) => (
                            <Tag key={indice} tone="neutral">
                              {ROTULO_DO_DADO[dado]} mascarado
                            </Tag>
                          ))}
                        </span>
                      )}
                    </span>
                  </label>
                </li>
              )
            })}
          </ul>

          <p className="m-0 text-sm text-text-3">
            {vao.length === 0
              ? "Nenhum parágrafo marcado."
              : `${plural(vao.length - naoCabem.size, "parágrafo vai", "parágrafos vão")} em ${plural(plano.chamadas, "chamada", "chamadas")}. A IA propõe até ${previa.maxApontamentos} apontamentos.`}
          </p>
          {naoCabem.size > 0 && (
            <InfoBanner tone="warning">
              O texto passa de {previa.maxChamadas} chamadas de{" "}
              {plural(previa.tamanhoDaChamada, "caractere", "caracteres")}.{" "}
              {plural(naoCabem.size, "parágrafo não vai", "parágrafos não vão")}: leia depois pelo intervalo de páginas.
            </InfoBanner>
          )}

          <label htmlFor={`${id}-ciencia`} className="flex cursor-pointer items-start gap-2 text-sm text-text-2">
            <input
              id={`${id}-ciencia`}
              type="checkbox"
              className="mt-0.5 size-4 accent-royal"
              checked={ciencia}
              onChange={(e) => onCiencia(e.target.checked)}
            />
            <span>
              Estou ciente de que os parágrafos marcados vão para a IA de um terceiro. CPF, e-mail, telefone e OAB saem
              mascarados; nomes de pessoas não são reconhecidos e vão como estão.
            </span>
          </label>
        </>
      )}

      {erro && <ValidationMsg type="error" msg={erro.message} />}

      <p id={`${id}-envio`} className="sr-only">
        {vao.length === 0 ? "Marque ao menos um parágrafo." : ciencia ? "" : "Marque a ciência do envio."}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        {previa.paragrafos.length > 0 && (
          <Button
            size="sm"
            icon={<IconSparkles size={14} />}
            disabled={!ciencia || vao.length === 0 || pendente || atualizando}
            ariaDescribedBy={`${id}-envio`}
            onClick={onEnviar}
          >
            {pendente ? "Lendo..." : "Enviar à IA"}
          </Button>
        )}
        <Button size="sm" variant="secondary" disabled={pendente} onClick={onCancelar}>
          Cancelar
        </Button>
        {pendente && <InlineSpinner label="A IA está lendo a manifestação... aguarde." />}
      </div>
    </>
  )
}

function PropostasDaLeitura({
  processoId,
  manifestacaoId,
  documentos,
  texto,
  leitura,
  onFechar,
}: {
  processoId: string
  manifestacaoId: string
  documentos: TipoDocumento[]
  texto: string
  leitura: LeituraDaIa
  onFechar: (gravou: boolean) => void
}) {
  const id = useId()
  const showToast = useToast()
  const confirmar = useConfirmarLeitura(processoId, manifestacaoId)
  const [propostas, setPropostas] = useState<PropostaEmRevisao[]>(() => leitura.propostas.map(emRevisao))
  const [registrarHomologacao, setRegistrarHomologacao] = useState(leitura.homologacao !== undefined)
  const [homologacao, setHomologacao] = useState<DadosDaManifestacao>(HOMOLOGACAO_EM_BRANCO)

  // Sem homologação nesta confirmação nem registrada antes, o item dela não tem onde ficar.
  const semLugar = (p: PropostaEmRevisao) =>
    p.proposta.naHomologacao && !leitura.homologacaoJaLigada && !registrarHomologacao
  const vao = propostas.filter((p) => p.marcada && !semLugar(p))
  const inicioDaHomologacao = registrarHomologacao ? leitura.homologacao?.inicio : undefined
  const problema = problemaNaConfirmacaoDaLeitura(
    vao.map((p) => ({ numero: p.proposta.indice + 1, apontamento: p.valor })),
    inicioDaHomologacao === undefined ? null : homologacao,
    texto,
  )

  const mudar = (indice: number, mudanca: Partial<PropostaEmRevisao>) =>
    setPropostas((atuais) => atuais.map((p) => (p.proposta.indice === indice ? { ...p, ...mudanca } : p)))

  const gravar = () =>
    confirmar.mutate(
      {
        revisao: leitura.revisao,
        itens: vao.map((p) => ({ apontamento: p.valor, naHomologacao: p.proposta.naHomologacao })),
        homologacao: inicioDaHomologacao === undefined ? null : { inicio: inicioDaHomologacao, dados: homologacao },
      },
      {
        onSuccess: (resultado) => {
          const partes = [
            resultado.apontamentos.length > 0
              ? plural(resultado.apontamentos.length, "apontamento registrado", "apontamentos registrados")
              : null,
            resultado.homologacao ? "homologação registrada" : null,
          ].filter((parte): parte is string => parte !== null)
          const frase = partes.join(" e ")
          showToast(`${frase.charAt(0).toUpperCase()}${frase.slice(1)}.`)
          onFechar(true)
        },
      },
    )

  return (
    <section aria-label="Propostas da IA" className="flex flex-col gap-3 rounded-card border border-border bg-surface p-4">
      <div>
        <h3 className="m-0 font-display text-md font-bold text-text-1">Propostas da IA</h3>
        <p className="m-0 mt-0.5 text-sm text-text-3">
          {plural(leitura.paragrafosEnviados, "parágrafo lido", "parágrafos lidos")} em{" "}
          {plural(leitura.chamadas, "chamada", "chamadas")}. Confira cada trecho no arquivo, edite o que precisar e
          desmarque o que não for apontamento. Nada foi gravado.
        </p>
      </div>

      {(leitura.maisApontamentos || leitura.sobra) && (
        <InfoBanner tone="warning">
          {leitura.maisApontamentos && "A IA achou mais apontamentos do que cabem numa leitura. "}
          {leitura.sobra
            ? `O texto ${ondeParou(leitura.sobra)} não foi lido. Depois de confirmar, leia o resto.`
            : "Depois de confirmar, leia de novo para ver o que falta."}
        </InfoBanner>
      )}

      {leitura.homologacao && (
        <div className="flex flex-col gap-3 rounded-md border border-border bg-tint-violet-bg px-3.5 py-3">
          <div>
            <p className="m-0 text-sm font-semibold text-text-2">
              Homologação no mesmo arquivo{leitura.homologacao.pagina ? `, página ${leitura.homologacao.pagina}` : ""}
            </p>
            <p className="m-0 text-base break-words text-text-1">{leitura.homologacao.abertura}</p>
          </div>
          <label htmlFor={`${id}-homologacao`} className="flex cursor-pointer items-start gap-2 text-sm text-text-2">
            <input
              id={`${id}-homologacao`}
              type="checkbox"
              className="mt-0.5 size-4 accent-royal"
              checked={registrarHomologacao}
              onChange={(e) => setRegistrarHomologacao(e.target.checked)}
            />
            <span>
              Registrar a homologação como manifestação própria, ligada a este arquivo, sem anexar de novo. Os
              apontamentos dela ficam nela.
            </span>
          </label>
          {registrarHomologacao && <CamposDaManifestacao valor={homologacao} onChange={setHomologacao} tipoFixo />}
        </div>
      )}

      {propostas.length === 0 ? (
        <InfoBanner tone="info">A IA não achou apontamento nos parágrafos enviados.</InfoBanner>
      ) : (
        <ol aria-label="Propostas" className="m-0 flex list-none flex-col gap-2 p-0">
          {propostas.map((p) => {
            const numero = p.proposta.indice + 1
            const bloqueada = semLugar(p)
            return (
              <li
                key={p.proposta.indice}
                className="flex flex-col gap-2 rounded-md border border-border-soft px-3 py-2.5"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <label className="flex min-w-0 cursor-pointer items-start gap-2">
                    <input
                      type="checkbox"
                      className="mt-0.5 size-4 accent-royal"
                      checked={p.marcada && !bloqueada}
                      disabled={bloqueada}
                      aria-describedby={bloqueada ? `${id}-sem-lugar-${numero}` : undefined}
                      aria-label={`Registrar a proposta ${numero}`}
                      onChange={(e) => mudar(p.proposta.indice, { marcada: e.target.checked })}
                    />
                    <span className="flex min-w-0 flex-col gap-1">
                      <span className="text-sm font-semibold break-words text-text-1">
                        {numero}. {p.valor.resumo}
                      </span>
                      <span className="flex flex-wrap gap-1.5">
                        <Tag tone="neutral">
                          {p.valor.documentoAlvo ? CATALOGO[p.valor.documentoAlvo].titulo : "Processo"}
                          {p.valor.pagina ? ` · pág. ${p.valor.pagina}` : ""}
                        </Tag>
                        {p.proposta.itemJaRegistrado !== undefined && (
                          <Tag tone="success">Já registrado: item {p.proposta.itemJaRegistrado}</Tag>
                        )}
                        {p.proposta.naHomologacao && <Tag tone="violet">Na homologação</Tag>}
                        {p.valor.condicionaSeguimento && <Tag tone="warning">Condiciona o seguimento</Tag>}
                        {p.proposta.citadoPelaHomologacao && <Tag tone="violet">Citado pela homologação</Tag>}
                      </span>
                    </span>
                  </label>
                  {!bloqueada && (
                    <Button size="sm" variant="ghost" onClick={() => mudar(p.proposta.indice, { editando: !p.editando })}>
                      {p.editando ? "Fechar Edição" : "Editar"}
                    </Button>
                  )}
                </div>
                {bloqueada && (
                  <p id={`${id}-sem-lugar-${numero}`} className="m-0 text-sm text-text-3">
                    O trecho é da homologação. Marque o registro da homologação para gravá-lo.
                  </p>
                )}
                {p.editando && !bloqueada ? (
                  <div className="flex flex-col gap-3">
                    <CamposDoApontamento
                      processoId={processoId}
                      documentos={documentos}
                      texto={texto}
                      valor={p.valor}
                      onChange={(valor) => mudar(p.proposta.indice, { valor })}
                    />
                  </div>
                ) : (
                  <blockquote className="m-0 border-l-2 border-border pl-3 text-sm break-words whitespace-pre-line text-text-2">
                    {p.valor.trecho}
                  </blockquote>
                )}
              </li>
            )
          })}
        </ol>
      )}

      {confirmar.isError && <ValidationMsg type="error" msg={mensagem(confirmar.error, "Não foi possível registrar.")} />}

      <div className="flex flex-wrap items-center justify-end gap-2">
        {problema && (
          <span id={`${id}-motivo`} className="mr-auto text-sm text-text-3">
            {problema}
          </span>
        )}
        <Button size="sm" variant="ghost" disabled={confirmar.isPending} onClick={() => onFechar(false)}>
          Descartar
        </Button>
        <Button
          size="sm"
          disabled={problema !== null || confirmar.isPending}
          ariaDescribedBy={problema ? `${id}-motivo` : undefined}
          onClick={gravar}
        >
          {confirmar.isPending
            ? "Registrando..."
            : vao.length === 0
              ? "Registrar a Homologação"
              : `Registrar ${plural(vao.length, "Apontamento", "Apontamentos")}`}
        </Button>
      </div>
    </section>
  )
}
