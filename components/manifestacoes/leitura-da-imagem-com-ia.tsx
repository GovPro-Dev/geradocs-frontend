"use client"

import { useId, useState } from "react"

import { Button, Checkbox, FormField, InfoBanner, Input, Textarea, ValidationMsg } from "@/components/ui"
import { IconSparkles } from "@/components/ui/icons"
import { InlineSpinner } from "@/components/shared/estados"
import { useToast } from "@/components/shared/providers"
import {
  emRevisao,
  HOMOLOGACAO_EM_BRANCO,
  HomologacaoNoArquivo,
  ListaDePropostas,
  PedidosSemProposta,
  plural,
  propostaDoPedido,
  type PropostaEmRevisao,
} from "@/components/manifestacoes/propostas-da-ia"
import { RascunhoRecuperado } from "@/components/shared/rascunho-recuperado"
import {
  useArquivoDaManifestacaoNaTela,
  useConfirmarLeituraDaImagem,
  useEstadoDaIa,
  useLerImagemComIa,
  usePreviaDaLeituraDaImagem,
} from "@/lib/api/hooks"
import { ehLimiteDaIa } from "@/lib/api/limite-da-ia"
import { juntarPaginas, problemaNaConfirmacaoDaImagem, problemaNoIntervaloDaImagem } from "@/lib/dominio"
import { formatarBytes } from "@/lib/format"
import { useRascunhoLocal } from "@/lib/navegador/rascunho-local"
import type {
  DadosDaManifestacao,
  LeituraDaImagem,
  Manifestacao,
  PaginaTranscrita,
  PedidoSemProposta,
  PreviaDaLeituraDaImagem,
  TipoDocumento,
} from "@/lib/types"

/** O intervalo digitado; em branco, o servidor lê desde a primeira ou até a última página. */
interface Pedido {
  paginaInicial: string
  paginaFinal: string
}

const SEM_INTERVALO: Pedido = { paginaInicial: "", paginaFinal: "" }

function mensagem(erro: unknown, reserva: string): string {
  return erro instanceof Error ? erro.message : reserva
}

function paraPagina(digitado: string): number | null {
  return digitado === "" ? null : Number(digitado)
}

/** "a página 3" ou "as páginas 3 a 7". */
function asPaginas(de: number, ate: number): string {
  return de === ate ? `a página ${de}` : `as páginas ${de} a ${ate}`
}

/** "Transcrição gravada, 2 apontamentos registrados e homologação registrada." */
function frase(partes: string[]): string {
  const juntas = partes.length > 1 ? `${partes.slice(0, -1).join(", ")} e ${partes.at(-1)}` : partes.join("")
  return `${juntas.charAt(0).toUpperCase()}${juntas.slice(1)}.`
}

/**
 * A leitura do PDF sem texto pela IA (ADR-127 do back-end). A prévia diz quais
 * páginas vão, o tamanho e as chamadas, avisa que vão como estão, sem
 * mascaramento, e pede a ciência. A IA devolve a transcrição de cada página e
 * as propostas; o servidor confere tudo ao lado do arquivo, e nada é gravado
 * até ele confirmar.
 */
export function LeituraDaImagemComIa({
  processoId,
  manifestacao,
  documentos,
}: {
  processoId: string
  manifestacao: Manifestacao
  /** Os documentos previstos no processo: só eles podem ser alvo. */
  documentos: TipoDocumento[]
}) {
  const id = useId()
  const estadoDaIa = useEstadoDaIa()
  const previa = usePreviaDaLeituraDaImagem(processoId, manifestacao.id)
  const ler = useLerImagemComIa(processoId, manifestacao.id)
  const [aberta, setAberta] = useState<PreviaDaLeituraDaImagem | null>(null)
  const [pedido, setPedido] = useState<Pedido>(SEM_INTERVALO)
  const [ciencia, setCiencia] = useState(false)
  const [leitura, setLeitura] = useState<{ dados: LeituraDaImagem; versao: number } | null>(null)
  // A leitura paga não se perde ao atualizar a página: fica na aba até confirmar ou descartar (decisão 150).
  useRascunhoLocal(
    `leitura-imagem:${manifestacao.id}`,
    { leitura },
    { leitura: null as { dados: LeituraDaImagem; versao: number } | null },
    (valores) => setLeitura(valores.leitura),
  )

  const motivoDaIa =
    estadoDaIa === "verificando"
      ? "Verificando a IA..."
      : estadoDaIa === "sem-modelo"
        ? "Nenhum modelo de IA configurado nesta instalação. Cole a transcrição."
        : estadoDaIa === "sem-teto"
          ? "A IA não está liberada para esta entidade. Fale com o administrador da plataforma."
          : "A IA lê as páginas digitalizadas e devolve a transcrição e os apontamentos. Nada é gravado até você conferir."

  const abrir = (novo: Pedido) => {
    ler.reset()
    previa.mutate(
      { paginaInicial: paraPagina(novo.paginaInicial), paginaFinal: paraPagina(novo.paginaFinal) },
      {
        // Só a prévia que chegou muda o pedido: o envio vai sempre com o intervalo da prévia na tela.
        onSuccess: (dados) => {
          setPedido(novo)
          setAberta(dados)
          setCiencia(false)
        },
      },
    )
  }

  const enviar = (dados: PreviaDaLeituraDaImagem) =>
    ler.mutate(
      {
        revisao: dados.revisao,
        paginaInicial: paraPagina(pedido.paginaInicial),
        paginaFinal: paraPagina(pedido.paginaFinal),
        ciencia,
      },
      {
        onSuccess: (resultado) => {
          setAberta(null)
          // A versão de agora: a mudança na manifestação até a confirmação é recusada pelo servidor.
          setLeitura({ dados: resultado, versao: manifestacao.versao })
        },
      },
    )

  // O limite do plano abre o aviso próprio (ADR 109): repetir aqui seria dizer a mesma coisa duas vezes.
  const erroDaPrevia = previa.isError ? previa.error : null
  const erroDoEnvio = ler.isError && !ehLimiteDaIa(ler.error) ? ler.error : null

  if (leitura) {
    return (
      <TranscricaoDaImagem
        processoId={processoId}
        manifestacaoId={manifestacao.id}
        documentos={documentos}
        leitura={leitura.dados}
        versao={leitura.versao}
        onFechar={() => setLeitura(null)}
      />
    )
  }

  return (
    <section
      aria-label="Leitura da imagem pela IA"
      className="flex flex-col gap-2.5 rounded-card border border-border bg-surface p-4"
    >
      {!aberta && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="secondary"
              icon={<IconSparkles size={14} />}
              disabled={estadoDaIa !== "disponivel" || previa.isPending}
              ariaDescribedBy={`${id}-motivo`}
              onClick={() => abrir(SEM_INTERVALO)}
            >
              Ler a Imagem com IA
            </Button>
            {previa.isPending && <InlineSpinner label="Contando as páginas... aguarde." />}
          </div>
          <p id={`${id}-motivo`} className="m-0 text-sm text-text-3">
            {motivoDaIa}
          </p>
          {erroDaPrevia && <ValidationMsg type="error" msg={erroDaPrevia.message} />}
        </>
      )}

      {aberta && (
        <PreviaDaImagem
          previa={aberta}
          pedido={pedido}
          ciencia={ciencia}
          atualizando={previa.isPending}
          pendente={ler.isPending}
          erro={erroDoEnvio ?? erroDaPrevia}
          onPedido={abrir}
          onCiencia={setCiencia}
          onEnviar={() => enviar(aberta)}
          onCancelar={() => setAberta(null)}
        />
      )}
    </section>
  )
}

function PreviaDaImagem({
  previa,
  pedido,
  ciencia,
  atualizando,
  pendente,
  erro,
  onPedido,
  onCiencia,
  onEnviar,
  onCancelar,
}: {
  previa: PreviaDaLeituraDaImagem
  pedido: Pedido
  ciencia: boolean
  atualizando: boolean
  pendente: boolean
  erro: Error | null
  onPedido: (pedido: Pedido) => void
  onCiencia: (ciencia: boolean) => void
  onEnviar: () => void
  onCancelar: () => void
}) {
  const id = useId()
  const [inicial, setInicial] = useState(pedido.paginaInicial)
  const [final, setFinal] = useState(pedido.paginaFinal)
  const problemaNoIntervalo = problemaNoIntervaloDaImagem(inicial, final, previa.paginas, previa.maxPaginas)
  const intervaloMudou = inicial !== pedido.paginaInicial || final !== pedido.paginaFinal
  // O arquivo longo só vai pelo intervalo escolhido: as primeiras páginas da prévia são só o exemplo.
  const semIntervalo = previa.intervaloObrigatorio && pedido.paginaInicial === "" && pedido.paginaFinal === ""
  const quantas = previa.paginaFinal - previa.paginaInicial + 1

  return (
    <>
      {previa.homologacaoJaLigada && (
        <InfoBanner tone="info">
          A homologação deste arquivo já foi registrada. A IA não aponta outra, e o item novo dela vai para a registrada.
        </InfoBanner>
      )}

      <p className="m-0 text-sm text-text-2">
        O arquivo tem {plural(previa.paginas, "página", "páginas")}, {formatarBytes(previa.tamanho)}. Cada leitura vai
        até {previa.maxPaginas} páginas, em chamadas de até {previa.maxPaginasPorChamada}, e só as páginas escolhidas
        saem do servidor.
      </p>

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
          disabled={!intervaloMudou || problemaNoIntervalo !== null || atualizando}
          ariaDescribedBy={problemaNoIntervalo ? `${id}-intervalo` : undefined}
          onClick={() => onPedido({ paginaInicial: inicial, paginaFinal: final })}
        >
          {atualizando ? "Atualizando..." : "Atualizar Prévia"}
        </Button>
        {problemaNoIntervalo && (
          <span id={`${id}-intervalo`} className="text-sm text-danger">
            {problemaNoIntervalo}
          </span>
        )}
      </div>

      {semIntervalo ? (
        <InfoBanner tone="warning">
          O arquivo passa de {previa.maxPaginas} páginas. Escolha o intervalo das páginas da manifestação e atualize a
          prévia.
        </InfoBanner>
      ) : (
        <p className="m-0 text-sm text-text-3">
          {quantas === 1 ? "Vai" : "Vão"} {asPaginas(previa.paginaInicial, previa.paginaFinal)} do arquivo,{" "}
          {formatarBytes(previa.bytesEnviados)}, em {plural(previa.chamadas, "chamada", "chamadas")}. A IA transcreve
          cada página e propõe até {previa.maxApontamentos} apontamentos.
        </p>
      )}

      <InfoBanner tone="warning">
        As páginas vão como estão, sem mascaramento: nomes, CPF, assinaturas e outros dados pessoais que estiverem nelas
        chegam à IA. Envie só as páginas da manifestação.
      </InfoBanner>

      <label htmlFor={`${id}-ciencia`} className="flex cursor-pointer items-start gap-2 text-sm text-text-2">
        <Checkbox
          checked={ciencia}
          onChange={onCiencia}
          id={`${id}-ciencia`}
          className="mt-0.5"
        />
        <span>
          Estou ciente de que as páginas escolhidas vão como estão para a IA de um terceiro, com os dados pessoais que
          tiverem.
        </span>
      </label>

      {erro && <ValidationMsg type="error" msg={erro.message} />}

      <p id={`${id}-envio`} className="sr-only">
        {semIntervalo ? "Escolha o intervalo das páginas." : ciencia ? "" : "Marque a ciência do envio."}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          icon={<IconSparkles size={14} />}
          disabled={!ciencia || semIntervalo || pendente || atualizando}
          ariaDescribedBy={`${id}-envio`}
          onClick={onEnviar}
        >
          {pendente ? "Lendo..." : "Enviar à IA"}
        </Button>
        <Button size="sm" variant="secondary" disabled={pendente} onClick={onCancelar}>
          Cancelar
        </Button>
        {pendente && <InlineSpinner label="A IA está lendo as páginas... aguarde." />}
      </div>
    </>
  )
}

function TranscricaoDaImagem({
  processoId,
  manifestacaoId,
  documentos,
  leitura,
  versao,
  onFechar,
}: {
  processoId: string
  manifestacaoId: string
  documentos: TipoDocumento[]
  leitura: LeituraDaImagem
  versao: number
  onFechar: () => void
}) {
  const id = useId()
  const showToast = useToast()
  const confirmar = useConfirmarLeituraDaImagem(processoId, manifestacaoId)
  const arquivo = useArquivoDaManifestacaoNaTela(processoId, manifestacaoId, leitura.revisao)
  const [paginas, setPaginas] = useState<PaginaTranscrita[]>(leitura.paginas)
  const [vista, setVista] = useState(leitura.paginaInicial)
  const [propostas, setPropostas] = useState<PropostaEmRevisao[]>(() => leitura.propostas.map(emRevisao))
  const [pedidos, setPedidos] = useState(leitura.semProposta ?? [])
  const [registrarHomologacao, setRegistrarHomologacao] = useState(leitura.homologacao !== undefined)
  const [homologacao, setHomologacao] = useState<DadosDaManifestacao>(HOMOLOGACAO_EM_BRANCO)
  const local = useRascunhoLocal(
    `leitura-imagem:revisao:${manifestacaoId}`,
    { paginas, propostas, pedidos, registrarHomologacao, homologacao },
    {
      paginas: leitura.paginas,
      propostas: leitura.propostas.map(emRevisao),
      pedidos: leitura.semProposta ?? [],
      registrarHomologacao: leitura.homologacao !== undefined,
      homologacao: HOMOLOGACAO_EM_BRANCO,
    },
    (valores) => {
      setPaginas(valores.paginas)
      setPropostas(valores.propostas)
      setPedidos(valores.pedidos ?? [])
      setRegistrarHomologacao(valores.registrarHomologacao)
      setHomologacao(valores.homologacao)
    },
  )

  // Cada trecho é conferido na transcrição como ela vai ficar gravada, com as correções do servidor.
  const transcricao = juntarPaginas(paginas)
  // Sem homologação nesta confirmação nem registrada antes, o item dela não tem onde ficar.
  const semLugar = (p: PropostaEmRevisao) =>
    p.proposta.naHomologacao && !leitura.homologacaoJaLigada && !registrarHomologacao
  const vao = propostas.filter((p) => p.marcada && !semLugar(p))
  const abertura = registrarHomologacao ? leitura.homologacao?.abertura : undefined
  const homologacaoQueVai = abertura === undefined ? null : { abertura, dados: homologacao }
  const problema = problemaNaConfirmacaoDaImagem(
    paginas,
    vao.map((p) => ({ numero: p.proposta.indice + 1, apontamento: p.valor, naHomologacao: p.proposta.naHomologacao })),
    homologacaoQueVai,
  )

  const mudar = (indice: number, mudanca: Partial<PropostaEmRevisao>) =>
    setPropostas((atuais) => atuais.map((p) => (p.proposta.indice === indice ? { ...p, ...mudanca } : p)))

  const declararEmBranco = (pagina: number) =>
    setPaginas((atuais) =>
      atuais.map((p) => (p.pagina === pagina ? { pagina: p.pagina, texto: p.texto } : p)),
    )

  const corrigir = (pagina: number, texto: string) =>
    setPaginas((atuais) => atuais.map((p) => (p.pagina === pagina ? { ...p, texto } : p)))

  const tirarPedido = (pedido: PedidoSemProposta) =>
    setPedidos((atuais) => atuais.filter((p) => p.paragrafo !== pedido.paragrafo))

  const gravar = () =>
    confirmar.mutate(
      {
        revisao: leitura.revisao,
        versao,
        paginas,
        itens: vao.map((p) => ({ apontamento: p.valor, naHomologacao: p.proposta.naHomologacao })),
        homologacao: homologacaoQueVai,
      },
      {
        onSuccess: (resultado) => {
          showToast(
            frase(
              [
                "transcrição gravada",
                resultado.apontamentos.length > 0
                  ? plural(resultado.apontamentos.length, "apontamento registrado", "apontamentos registrados")
                  : null,
                resultado.homologacao ? "homologação registrada" : null,
              ].filter((parte): parte is string => parte !== null),
            ),
          )
          local.concluir()
          onFechar()
        },
      },
    )

  return (
    <section
      aria-label="Transcrição da IA"
      className="flex flex-col gap-3 rounded-card border border-border bg-surface p-4"
    >
      <RascunhoRecuperado recuperado={local.recuperado} onDescartar={local.descartar} />
      <div>
        <h3 className="m-0 font-display text-md font-bold text-text-1">Transcrição e Propostas da IA</h3>
        <p className="m-0 mt-0.5 text-sm text-text-3">
          {leitura.paginaInicial === leitura.paginaFinal
            ? `Página ${leitura.paginaInicial} lida`
            : `Páginas ${leitura.paginaInicial} a ${leitura.paginaFinal} lidas`}{" "}
          em {plural(leitura.chamadas, "chamada", "chamadas")}, {formatarBytes(leitura.bytesEnviados)} enviados.
          Confira cada página com o arquivo, corrija o que a IA leu errado e desmarque o que não for apontamento. Nada
          foi gravado.
        </p>
      </div>

      {leitura.processo.diverge && (
        <InfoBanner tone="warning">
          A transcrição cita {leitura.processo.citados.length === 1 ? "o processo" : "os processos"}{" "}
          {leitura.processo.citados.join(", ")}, e este é o {leitura.processo.esperado}. Confira se o arquivo é deste
          processo antes de gravar.
        </InfoBanner>
      )}
      {leitura.maisApontamentos && (
        <InfoBanner tone="warning">
          A IA achou mais apontamentos do que cabem numa leitura. Depois de gravar a transcrição, leia o texto com a IA
          para ver o que falta.
        </InfoBanner>
      )}

      {leitura.interrompida && (
        <InfoBanner tone="warning">
          A IA falhou antes de ler todo o texto transcrito. Depois de gravar a transcrição, leia o texto com a IA para
          ver o que falta.
        </InfoBanner>
      )}

      <div className="grid gap-3 lg:grid-cols-2">
        <div className="flex flex-col gap-1.5 lg:sticky lg:top-4 lg:self-start">
          <p className="m-0 text-sm font-semibold text-text-2">Arquivo · página {vista}</p>
          {arquivo.url ? (
            // A chave refaz o quadro: o visualizador do navegador só abre na página pedida ao carregar.
            <iframe
              key={vista}
              title={`Página ${vista} do arquivo`}
              src={`${arquivo.url}#page=${vista}`}
              className="h-96 w-full rounded-md border border-border lg:h-[calc(100svh-8rem)]"
            />
          ) : arquivo.falhou ? (
            <InfoBanner tone="warning">
              Não foi possível abrir o arquivo aqui. Baixe-o no painel da manifestação para conferir as páginas.
            </InfoBanner>
          ) : (
            <InlineSpinner label="Abrindo o arquivo... aguarde." />
          )}
        </div>

        <ol aria-label="Páginas transcritas" className="m-0 flex list-none flex-col gap-3 p-0">
          {paginas.map((p) => (
            <li key={p.pagina} className="flex flex-col gap-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label htmlFor={`${id}-pagina-${p.pagina}`} className="text-sm font-semibold text-text-2">
                  Página {p.pagina}
                </label>
                <Button size="sm" variant="ghost" onClick={() => setVista(p.pagina)}>
                  {`Ver a Página ${p.pagina}`}
                </Button>
              </div>
              <Textarea
                id={`${id}-pagina-${p.pagina}`}
                rows={8}
                value={p.texto}
                onChange={(e) => corrigir(p.pagina, e.target.value)}
                placeholder={p.naoLida ? "A IA não leu esta página. Transcreva-a." : "Página sem texto."}
              />
              {p.naoLida && p.texto.trim() === "" && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm text-danger">A IA não leu esta página.</span>
                  <Button size="sm" variant="secondary" onClick={() => declararEmBranco(p.pagina)}>
                    {`A Página ${p.pagina} Está em Branco`}
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ol>
      </div>

      {leitura.homologacao && (
        <HomologacaoNoArquivo
          pagina={leitura.homologacao.pagina}
          abertura={leitura.homologacao.abertura}
          registrar={registrarHomologacao}
          onRegistrar={setRegistrarHomologacao}
          dados={homologacao}
          onDados={setHomologacao}
        />
      )}

      <ListaDePropostas
        processoId={processoId}
        documentos={documentos}
        texto={transcricao}
        propostas={propostas}
        semLugar={semLugar}
        onMudar={mudar}
        vazio="A IA não achou apontamento nas páginas lidas. Grave a transcrição para seguir pelo texto."
      />

      <PedidosSemProposta
        pedidos={pedidos}
        onRegistrar={(pedido) => {
          setPropostas((atuais) => [...atuais, propostaDoPedido(pedido, atuais)])
          tirarPedido(pedido)
        }}
        onDescartar={tirarPedido}
      />

      {confirmar.isError && <ValidationMsg type="error" msg={mensagem(confirmar.error, "Não foi possível gravar.")} />}

      <div className="flex flex-wrap items-center justify-end gap-2">
        {problema && (
          <span id={`${id}-motivo`} className="mr-auto text-sm text-text-3">
            {problema}
          </span>
        )}
        <Button
          size="sm"
          variant="ghost"
          disabled={confirmar.isPending}
          onClick={() => {
            local.concluir()
            onFechar()
          }}
        >
          Descartar
        </Button>
        <Button
          size="sm"
          disabled={problema !== null || confirmar.isPending}
          ariaDescribedBy={problema ? `${id}-motivo` : undefined}
          onClick={gravar}
        >
          {confirmar.isPending
            ? "Gravando..."
            : vao.length === 0
              ? "Gravar a Transcrição"
              : `Gravar a Transcrição e ${plural(vao.length, "Apontamento", "Apontamentos")}`}
        </Button>
      </div>
    </section>
  )
}
