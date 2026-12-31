"use client"

import { useId, useState, type ReactNode } from "react"

import {
  Button,
  Checkbox,
  DateInput,
  Dropdown,
  FileUpload,
  FormField,
  InfoBanner,
  Input,
  MoneyInput,
  Tag,
  Textarea,
} from "@/components/ui"
import { IconDownload, IconPlus, IconSearch, IconTrash } from "@/components/ui/icons"
import { useChegada, useDestinoDaPesquisa } from "@/components/documentos/atalhos-da-pesquisa"
import { AchadosDaPesquisa } from "@/components/documentos/conferencia-da-pesquisa"
import { FORMATOS_DO_SUPORTE } from "@/components/documentos/documento-da-coleta"
import { InlineSpinner } from "@/components/shared/estados"
import { Lista } from "@/components/shared/lista"
import { useToast } from "@/components/shared/providers"
import { RascunhoRecuperado } from "@/components/shared/rascunho-recuperado"
import {
  useCondicoesDaCompra,
  useConsolidacaoDaDemanda,
  useFornecedoresSugeridos,
  useGravarPedidoDeCotacao,
  usePedidosDeCotacao,
} from "@/lib/api/hooks"
import {
  baixarOficioDoPedido,
  type CanalDoEnvio,
  type DadosDoPedido,
  type FormatoDoOficio,
  type FornecedorSugerido,
  type GravacaoDoPedido,
  type MotivoDaEscolha,
  type PedidoDeCotacao,
} from "@/lib/api/pesquisa-direta-client"
import { etiquetaDaProximidade } from "@/lib/dominio/busca-de-precos"
import { REGRAS_DA_PESQUISA_DIRETA } from "@/lib/dominio/conferencia-da-pesquisa"
import {
  andamentoDoPedido,
  CANAIS_DO_ENVIO,
  cnpjFormatado,
  dadosDoPedido,
  etiquetaDoPedido,
  MOTIVOS_DA_ESCOLHA,
  pedidoNovo,
  prazoVencido,
  precosDaProposta,
  problemaDaData,
  problemaDaProposta,
  problemaDoPedido,
  propostaNova,
  type CampoDaCondicao,
  type CondicaoDaCompra,
  type FormularioDaProposta,
} from "@/lib/dominio/pesquisa-direta"
import { dataBrasiliaISO, formatContagemBR, formatData, formatNumeroBR } from "@/lib/format"
import { useAbrirComRascunho, useAbrirOQueTemRascunho, useRascunhoLocal } from "@/lib/navegador/rascunho-local"
import { salvarArquivo } from "@/lib/navegador/salvar-arquivo"

/**
 * Os itens do pedido que ainda se cotam: o que saiu da demanda não pode ir no ofício. No pedido novo, a saída de um
 * item diz que a compra mudou, e o que entrou no lugar dele não pode ficar de fora: vão todos.
 */
function itensQueSeCotam(itens: string[], demanda: { id: string }[], corrigindo: boolean): string[] {
  const seguem = itens.filter((id) => demanda.some((item) => item.id === id))
  if (seguem.length === itens.length) return itens
  return corrigindo && seguem.length > 0 ? seguem : demanda.map((item) => item.id)
}

/**
 * A pesquisa direta com fornecedores, na seção das fontes da Cotação (§174; ADR-159 do back-end).
 *
 * <p>Um pedido de cotação por fornecedor. A plataforma gera o ofício; quem envia é o servidor, pelo e-mail ou
 * protocolo do órgão, e aqui ele registra o envio e o desfecho. Nada espera o fornecedor: "não respondeu" se
 * marca quando o servidor quiser, e a pesquisa segue.
 */

const chaveDoPedido = (processoId: string, pedidoId?: string) => `pedido-de-cotacao:${processoId}:${pedidoId ?? "novo"}`
const chaveDaProposta = (processoId: string, pedidoId: string) => `proposta-do-fornecedor:${processoId}:${pedidoId}`

const mensagemDe = (erro: unknown, padrao: string) => (erro instanceof Error ? erro.message : padrao)

export function PesquisaDireta({ processoId, somenteLeitura }: { processoId: string; somenteLeitura: boolean }) {
  const pedidos = usePedidosDeCotacao(processoId)
  const [criando, setCriando] = useState(false)
  useAbrirComRascunho(somenteLeitura ? null : chaveDoPedido(processoId), () => setCriando(true))
  const tituloId = useId()
  // "Pedir a Fornecedores" traz até aqui (§199).
  const quadro = useChegada(useDestinoDaPesquisa("pedido"))

  return (
    <section
      ref={quadro}
      tabIndex={-1}
      aria-labelledby={tituloId}
      className="rounded-xl border border-border bg-surface px-3.5 py-3"
    >
      <div className="flex flex-wrap items-start justify-between gap-2.5">
        <div className="min-w-0 flex-1">
          <h4 id={tituloId} className="m-0 text-base font-semibold text-text-1">
            Pesquisa Direta com Fornecedores
          </h4>
          {/* Com o processo encerrado não há o que gerar nem registrar. */}
          {!somenteLeitura ? (
            <p className="m-0 mt-0.5 text-sm text-text-3">
              Gere o ofício, envie pelo e-mail ou protocolo do órgão e registre aqui. Consulte pelo menos 3 (Art. 23,
              § 1º, IV).
            </p>
          ) : (
            pedidos.data?.length === 0 && (
              <p className="m-0 mt-0.5 text-sm text-text-3">Nenhum pedido de cotação neste processo.</p>
            )
          )}
        </div>
        {!somenteLeitura && !criando && pedidos.isSuccess && (
          <Button size="sm" variant="secondary" icon={<IconPlus size={13} />} onClick={() => setCriando(true)}>
            Novo Pedido
          </Button>
        )}
      </div>

      <div className="mt-3 flex flex-col gap-3 empty:hidden">
        {pedidos.isPending ? (
          <InlineSpinner label="Consultando os pedidos de cotação..." />
        ) : pedidos.isError ? (
          <p className="m-0 text-sm text-tint-danger-fg">
            {mensagemDe(pedidos.error, "Não foi possível listar os pedidos de cotação.")}
          </p>
        ) : (
          <>
            {criando && !somenteLeitura && (
              <FormularioDoPedido
                processoId={processoId}
                pedidos={pedidos.data}
                onPronto={() => setCriando(false)}
              />
            )}
            <Pedidos processoId={processoId} pedidos={pedidos.data} somenteLeitura={somenteLeitura} />
          </>
        )}
        <AchadosDaPesquisa
          processoId={processoId}
          regras={REGRAS_DA_PESQUISA_DIRETA}
          somenteLeitura={somenteLeitura}
        />
      </div>
    </section>
  )
}

type Aberto = "corrigir" | "envio" | "resposta" | "sem-resposta" | "excluir" | null

function Pedidos({
  processoId,
  pedidos,
  somenteLeitura,
}: {
  processoId: string
  pedidos: PedidoDeCotacao[]
  somenteLeitura: boolean
}) {
  const [aberto, setAberto] = useState<{ pedidoId: string; painel: Aberto }>({ pedidoId: "", painel: null })
  // O que estava sendo digitado e não foi gravado volta aberto (§150).
  useAbrirOQueTemRascunho(
    somenteLeitura ? null : pedidos,
    (pedido) => chaveDoPedido(processoId, pedido.id),
    (pedido) => setAberto({ pedidoId: pedido.id, painel: "corrigir" }),
  )
  useAbrirOQueTemRascunho(
    somenteLeitura ? null : pedidos,
    (pedido) => chaveDaProposta(processoId, pedido.id),
    (pedido) => setAberto({ pedidoId: pedido.id, painel: "resposta" }),
  )
  if (pedidos.length === 0) return null
  return (
    <Lista dentro rotulo="Pedidos de cotação">
      {pedidos.map((pedido) => (
        <Pedido
          key={pedido.id}
          processoId={processoId}
          pedido={pedido}
          pedidos={pedidos}
          somenteLeitura={somenteLeitura}
          painel={somenteLeitura || aberto.pedidoId !== pedido.id ? null : aberto.painel}
          onPainel={(painel) => setAberto({ pedidoId: pedido.id, painel })}
        />
      ))}
    </Lista>
  )
}

function Pedido({
  processoId,
  pedido,
  pedidos,
  somenteLeitura,
  painel,
  onPainel,
}: {
  processoId: string
  pedido: PedidoDeCotacao
  pedidos: PedidoDeCotacao[]
  somenteLeitura: boolean
  painel: Aberto
  onPainel: (painel: Aberto) => void
}) {
  const showToast = useToast()
  const gravar = useGravarPedidoDeCotacao(processoId)
  const [baixando, setBaixando] = useState<FormatoDoOficio | null>(null)
  const etiqueta = etiquetaDoPedido(pedido)
  const nome = `pedido nº ${pedido.numero}`
  const fechar = () => onPainel(null)

  const baixar = async (formato: FormatoDoOficio) => {
    setBaixando(formato)
    try {
      const { conteudo, nomeSugerido } = await baixarOficioDoPedido(processoId, pedido.id, formato)
      salvarArquivo(conteudo, nomeSugerido ?? `pedido-de-cotacao-${pedido.numero}.${formato.toLowerCase()}`)
    } catch (erro) {
      showToast(mensagemDe(erro, "Não foi possível baixar o ofício."))
    } finally {
      setBaixando(null)
    }
  }

  const registrar = (gravacao: GravacaoDoPedido, feito: string) =>
    gravar.mutate(gravacao, {
      onSuccess: () => {
        showToast(feito)
        fechar()
      },
      onError: (erro) => showToast(mensagemDe(erro, "Não foi possível gravar o pedido de cotação.")),
    })

  const acao = (rotulo: string, aoClicar: () => void, principal = false) => (
    <Button
      size="sm"
      variant={principal ? "primary" : "secondary"}
      disabled={gravar.isPending}
      onClick={aoClicar}
    >
      {rotulo}
    </Button>
  )

  return (
    <li className="flex flex-col gap-2.5">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="min-w-0 flex-1 text-sm font-semibold break-words text-text-1">
            Nº {pedido.numero} · {pedido.fornecedor}
          </span>
          {prazoVencido(pedido, dataBrasiliaISO()) && <Tag tone="warning">Prazo Vencido</Tag>}
          <Tag tone={etiqueta.tom}>{etiqueta.rotulo}</Tag>
        </div>
        <p className="m-0 mt-1 text-sm text-text-3">
          {andamentoDoPedido(pedido)}{" "}
          {pedido.itens.length === 1 ? "1 item" : `${formatContagemBR(pedido.itens.length)} itens`}.
        </p>
        <p className="m-0 mt-0.5 text-sm break-words text-text-3">Escolha: {pedido.escolha}</p>
        {[pedido.envio?.observacao, pedido.desfecho?.observacao].filter(Boolean).map((observacao) => (
          <p key={observacao} className="m-0 mt-0.5 text-sm break-words whitespace-pre-wrap text-text-3">
            {observacao}
          </p>
        ))}
      </div>

      {painel === null && (
        <div role="group" aria-label={`Ações do ${nome}`} className="flex flex-wrap items-center gap-2">
          {(["PDF", "DOCX"] as const).map((formato) => (
            <Button
              key={formato}
              size="sm"
              variant="secondary"
              icon={<IconDownload size={13} />}
              disabled={baixando !== null}
              onClick={() => void baixar(formato)}
            >
              {baixando === formato ? "Baixando..." : `Ofício ${formato}`}
            </Button>
          ))}
          {!somenteLeitura && pedido.situacao === "NOT_SENT" && (
            <>
              {acao("Registrar Envio", () => onPainel("envio"), true)}
              {acao("Corrigir", () => onPainel("corrigir"))}
              <Button
                size="sm"
                variant="secondary"
                icon={<IconTrash size={13} />}
                onClick={() => onPainel("excluir")}
              >
                Excluir
              </Button>
            </>
          )}
          {!somenteLeitura && pedido.situacao === "WAITING" && (
            <>
              {acao("Registrar Resposta", () => onPainel("resposta"), true)}
              {acao("Não Respondeu", () => onPainel("sem-resposta"))}
              {acao("Desfazer Envio", () =>
                registrar({ acao: "desfazer-envio", pedidoId: pedido.id }, "Registro do envio desfeito."),
              )}
            </>
          )}
          {!somenteLeitura && (pedido.situacao === "NO_ANSWER" || pedido.situacao === "DECLINED") && (
            <>
              {acao("Registrar Resposta", () => onPainel("resposta"))}
              {acao("Desfazer", () =>
                registrar({ acao: "desfazer-desfecho", pedidoId: pedido.id }, "O pedido voltou a aguardar resposta."),
              )}
            </>
          )}
          {!somenteLeitura && pedido.situacao === "ANSWERED" && pedido.coletas.length === 0 && (
            acao("Desfazer Resposta", () =>
              registrar({ acao: "desfazer-desfecho", pedidoId: pedido.id }, "O pedido voltou a aguardar resposta."),
            )
          )}
        </div>
      )}
      {painel === null && !somenteLeitura && pedido.situacao === "ANSWERED" && pedido.coletas.length > 0 && (
        <p className="m-0 text-xs text-text-muted">
          {pedido.coletas.length === 1 ? "1 preço está" : `${formatContagemBR(pedido.coletas.length)} preços estão`} em
          Preços Coletados. Para refazer a resposta, retire-os de lá antes.
        </p>
      )}

      {painel === "corrigir" && (
        <FormularioDoPedido processoId={processoId} pedidos={pedidos} pedido={pedido} onPronto={fechar} />
      )}
      {painel === "envio" && (
        <RegistroDoEnvio
          pedido={pedido}
          gravando={gravar.isPending}
          onCancelar={fechar}
          onGravar={(envio) => registrar({ acao: "enviar", pedidoId: pedido.id, envio }, "Envio registrado.")}
        />
      )}
      {painel === "sem-resposta" && (
        <RegistroSemResposta
          pedido={pedido}
          gravando={gravar.isPending}
          onCancelar={fechar}
          onGravar={(desfecho) =>
            registrar({ acao: "sem-resposta", pedidoId: pedido.id, desfecho }, "Desfecho registrado.")
          }
        />
      )}
      {painel === "resposta" && (
        <RegistroDaProposta processoId={processoId} pedido={pedido} onPronto={fechar} />
      )}
      {painel === "excluir" && (
        <Quadro rotulo={`Excluir o ${nome}`}>
          <p className="m-0 text-sm text-text-1">Excluir o {nome} e o ofício dele?</p>
          <div className="mt-2.5 flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="danger-soft"
              disabled={gravar.isPending}
              onClick={() => registrar({ acao: "excluir", pedidoId: pedido.id }, "Pedido excluído.")}
            >
              {gravar.isPending ? "Excluindo..." : "Excluir Pedido"}
            </Button>
            <Button size="sm" variant="secondary" onClick={fechar}>
              Cancelar
            </Button>
          </div>
        </Quadro>
      )}
    </li>
  )
}

function Quadro({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={rotulo} className="rounded-lg border border-royal bg-surface p-4">
      {children}
    </div>
  )
}

/** Gravar e cancelar, com o motivo do que falta ao lado do botão. */
function Rodape({
  rotulo,
  problema,
  gravando,
  onGravar,
  onCancelar,
}: {
  rotulo: string
  problema: string | null
  gravando: boolean
  onGravar: () => void
  onCancelar: () => void
}) {
  const motivoId = useId()
  return (
    <div className="mt-3.5 flex flex-wrap items-center gap-2.5">
      <Button size="sm" disabled={problema !== null || gravando} ariaDescribedBy={motivoId} onClick={onGravar}>
        {gravando ? "Gravando..." : rotulo}
      </Button>
      <Button size="sm" variant="secondary" onClick={onCancelar}>
        Cancelar
      </Button>
      <p id={motivoId} className={problema ? "m-0 text-xs text-text-muted" : "sr-only"}>
        {problema ?? "Tudo certo para gravar."}
      </p>
    </div>
  )
}

const GRADE = "grid grid-cols-1 items-start gap-4 sm:grid-cols-2"

function FormularioDoPedido(props: {
  processoId: string
  pedidos: PedidoDeCotacao[]
  pedido?: PedidoDeCotacao
  onPronto: () => void
}) {
  const consolidacao = useConsolidacaoDaDemanda(props.processoId)
  // O segundo pedido repete as condições do primeiro, e a correção abre com as gravadas (§180).
  const condicoes = useCondicoesDaCompra(props.processoId, !props.pedido && props.pedidos.length === 0)
  // Os itens nascem marcados: o formulário só abre com a demanda na mão. Sem as condições, ele abre em branco.
  if (consolidacao.isPending || condicoes.isLoading) return <InlineSpinner label="Carregando os itens do processo..." />
  if (consolidacao.isError || consolidacao.data.itensCotados.length === 0) {
    return (
      <InfoBanner tone="warning">
        {consolidacao.isError
          ? "Não foi possível carregar os itens do processo. Recarregue a página."
          : "O processo ainda não tem itens. Cadastre-os na Demanda Consolidada e volte para gerar o pedido."}{" "}
        <Button size="sm" variant="ghost" onClick={props.onPronto}>
          Fechar
        </Button>
      </InfoBanner>
    )
  }
  return <CamposDoPedido {...props} demanda={consolidacao.data.itensCotados} condicoes={condicoes.data ?? []} />
}

function CamposDoPedido({
  processoId,
  pedidos,
  pedido,
  demanda,
  condicoes,
  onPronto,
}: {
  processoId: string
  pedidos: PedidoDeCotacao[]
  pedido?: PedidoDeCotacao
  demanda: { id: string; descricao: string; unidade: string }[]
  condicoes: CondicaoDaCompra[]
  onPronto: () => void
}) {
  const showToast = useToast()
  const gravar = useGravarPedidoDeCotacao(processoId)
  const [inicial] = useState<DadosDoPedido>(() => {
    const dados = pedido ? dadosDoPedido(pedido) : pedidoNovo(pedidos, dataBrasiliaISO(), condicoes)
    // Sem nenhum item marcado, vão todos.
    const itens = dados.itens.length === 0 ? demanda.map((item) => item.id) : dados.itens
    return { ...dados, itens: itensQueSeCotam(itens, demanda, pedido !== undefined) }
  })
  const [preenchido, setDados] = useState(inicial)
  // O rascunho que volta da aba e a demanda que muda com o quadro aberto podem trazer item que já não se cota (§199).
  const dados = { ...preenchido, itens: itensQueSeCotam(preenchido.itens, demanda, pedido !== undefined) }
  const [sugerindo, setSugerindo] = useState(false)
  const local = useRascunhoLocal(chaveDoPedido(processoId, pedido?.id), dados, inicial, setDados)
  const trocar = (mudanca: Partial<DadosDoPedido>) => setDados((atual) => ({ ...atual, ...mudanca }))
  const problema = problemaDoPedido(dados, dataBrasiliaISO())

  const fechar = () => {
    local.concluir()
    onPronto()
  }
  const enviar = () =>
    gravar.mutate(pedido ? { acao: "corrigir", pedidoId: pedido.id, dados } : { acao: "gerar", dados }, {
      onSuccess: () => {
        showToast(pedido ? "Pedido corrigido. O ofício foi gerado de novo." : "Pedido gerado. Baixe o ofício e envie.")
        fechar()
      },
      onError: (erro) => showToast(mensagemDe(erro, "Não foi possível gerar o pedido de cotação.")),
    })

  const marcarMotivo = (motivo: MotivoDaEscolha, marcado: boolean) =>
    trocar({ motivos: marcado ? [...dados.motivos, motivo] : dados.motivos.filter((m) => m !== motivo) })
  const marcarItem = (id: string, marcado: boolean) =>
    // Na ordem da demanda, que é a do ofício.
    trocar({
      itens: demanda.map((item) => item.id).filter((item) => (item === id ? marcado : dados.itens.includes(item))),
    })
  const usarSugestao = (fornecedor: FornecedorSugerido) => {
    trocar({
      fornecedor: fornecedor.nome,
      documento: cnpjFormatado(fornecedor.documento),
      email: "",
      telefone: "",
      motivos: ["PRIOR_SUPPLIER"],
      motivoLivre: "",
    })
    setSugerindo(false)
  }
  const texto = (campo: "fornecedor" | "documento" | "email" | "telefone" | "responderPara", rotulo: string,
    exemplo: string, obrigatorio = false) => (
    <div className="min-w-0">
      <FormField label={rotulo} required={obrigatorio}>
        <Input
          value={dados[campo]}
          onChange={(e) => trocar({ [campo]: e.target.value })}
          ariaLabel={rotulo}
          placeholder={exemplo}
        />
      </FormField>
    </div>
  )
  // A condição pode ser a frase inteira do TR: ocupa a largura toda, para ser lida antes de gerar (§180).
  const condicao = (campo: CampoDaCondicao | "outrasCondicoes", rotulo: string, exemplo: string,
    obrigatorio = false) => {
    // De onde o texto veio, enquanto ele é o do documento.
    const trazida = condicoes.find((dita) => dita.campo === campo && dita.texto === dados[campo])
    return (
      <div className="min-w-0 sm:col-span-2">
        <FormField label={rotulo} required={obrigatorio} {...(trazida ? { hint: trazida.origem } : {})}>
          <Textarea
            rows={2}
            value={dados[campo]}
            // No ofício, cada condição é uma linha só.
            onChange={(e) => trocar({ [campo]: e.target.value.replace(/\s*\n\s*/g, " ") })}
            ariaLabel={rotulo}
            placeholder={exemplo}
          />
        </FormField>
      </div>
    )
  }

  return (
    <Quadro rotulo={pedido ? `Corrigir o pedido nº ${pedido.numero}` : "Novo pedido de cotação"}>
      {local.recuperado && (
        <RascunhoRecuperado className="mb-3.5" recuperado={local.recuperado} onDescartar={local.descartar} />
      )}
      <div className="mb-3.5">
        <Button
          size="sm"
          variant="secondary"
          icon={<IconSearch size={13} />}
          ariaExpanded={sugerindo}
          onClick={() => setSugerindo((atual) => !atual)}
        >
          Sugerir Fornecedores
        </Button>
        {sugerindo && (
          <Sugestoes processoId={processoId} demanda={demanda} marcados={dados.itens} onUsar={usarSugestao} />
        )}
      </div>

      <div className={GRADE}>
        {texto("fornecedor", "Fornecedor", "Ex: Papelaria Central Ltda.", true)}
        {texto("documento", "CNPJ ou CPF", "Se já souber")}
        {texto("email", "E-mail do Fornecedor", "Opcional")}
        {texto("telefone", "Telefone", "Opcional")}
      </div>

      <fieldset className="m-0 mt-4 border-0 p-0">
        <legend className="mb-1.5 p-0 text-sm font-semibold text-text-1">Motivo da Escolha *</legend>
        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
          {MOTIVOS_DA_ESCOLHA.map((motivo) => (
            <label key={motivo.valor} className="flex items-start gap-2 text-sm text-text-1">
              <Checkbox
                className="mt-0.5"
                checked={dados.motivos.includes(motivo.valor)}
                onChange={(marcado) => marcarMotivo(motivo.valor, marcado)}
              />
              {motivo.rotulo}
            </label>
          ))}
        </div>
        <Input
          className="mt-2"
          value={dados.motivoLivre}
          onChange={(e) => trocar({ motivoLivre: e.target.value })}
          ariaLabel="Outro motivo da escolha"
          placeholder="Outro motivo, se houver"
        />
      </fieldset>

      <fieldset className="m-0 mt-4 border-0 p-0">
        <legend className="mb-1.5 p-0 text-sm font-semibold text-text-1">
          Itens do Pedido * ({dados.itens.length} de {demanda.length})
        </legend>
        <div className="flex max-h-56 flex-col gap-1.5 overflow-y-auto rounded-lg border border-border p-2.5">
          {demanda.map((item) => (
            <label key={item.id} className="flex items-start gap-2 text-sm text-text-1">
              <Checkbox
                className="mt-0.5"
                checked={dados.itens.includes(item.id)}
                onChange={(marcado) => marcarItem(item.id, marcado)}
              />
              <span className="min-w-0 break-words">
                {item.descricao} · {item.unidade}
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className={`mt-4 ${GRADE}`}>
        <div className="min-w-0">
          <FormField label="Resposta Até" required>
            <DateInput
              value={dados.prazoDeResposta}
              onChange={(prazoDeResposta) => trocar({ prazoDeResposta })}
              min={dataBrasiliaISO()}
              ariaLabel="Resposta Até"
            />
          </FormField>
        </div>
        {texto("responderPara", "Por Onde Responder", "Ex: compras@municipio.gov.br", true)}
        {condicao("localDeEntrega", "Local de Entrega ou Execução", "Ex: Almoxarifado Central", true)}
        {condicao("prazoDeEntrega", "Prazo de Entrega ou Execução", "Ex: 10 dias após a ordem", true)}
        {condicao("pagamento", "Pagamento", "Ex: até 30 dias após o aceite", true)}
        {condicao("garantia", "Garantia", "Opcional")}
        {condicao("outrasCondicoes", "Outras Condições", "Ex: frete incluído")}
      </div>

      <Rodape
        rotulo={pedido ? "Salvar e Gerar Ofício" : "Gerar Ofício"}
        problema={problema}
        gravando={gravar.isPending}
        onGravar={enviar}
        onCancelar={fechar}
      />
    </Quadro>
  )
}

/** Quem venceu compras parecidas no PNCP. A lista ajuda a achar; a escolha e o motivo são do servidor. */
function Sugestoes({
  processoId,
  demanda,
  marcados,
  onUsar,
}: {
  processoId: string
  demanda: { id: string; descricao: string }[]
  marcados: string[]
  onUsar: (fornecedor: FornecedorSugerido) => void
}) {
  const [itemId, setItemId] = useState(marcados[0] ?? demanda[0]!.id)
  const sugestoes = useFornecedoresSugeridos(processoId, itemId, true)
  return (
    <div role="group" aria-label="Fornecedores sugeridos" className="mt-2.5 rounded-lg border border-border bg-ice p-3">
      {demanda.length > 1 && (
        <div className="mb-2.5">
          <Dropdown
            value={itemId}
            onChange={setItemId}
            ariaLabel="Item da sugestão"
            options={demanda.map((item) => ({ value: item.id, label: item.descricao }))}
          />
        </div>
      )}
      {sugestoes.isPending || (sugestoes.data?.pendente && !sugestoes.isError && sugestoes.data.fornecedores.length === 0) ? (
        <InlineSpinner label="Procurando vencedores de compras parecidas no PNCP..." />
      ) : !sugestoes.data ? (
        <p className="m-0 text-sm text-tint-danger-fg">
          {mensagemDe(sugestoes.error, "Não foi possível sugerir fornecedores.")}
        </p>
      ) : sugestoes.data.fornecedores.length === 0 ? (
        <p className="m-0 text-sm text-text-3">
          {sugestoes.data.indiceVazio
            ? "As compras do PNCP ainda não foram carregadas. Informe o fornecedor abaixo."
            : "Não vieram vencedores de compras parecidas dos últimos 12 meses. Informe o fornecedor abaixo."}
        </p>
      ) : (
        <>
          <p className="m-0 mb-2 text-sm text-text-3">
            Venceram compras parecidas no PNCP nos últimos 12 meses
            {sugestoes.data.perto ? `, os mais próximos de ${sugestoes.data.perto} primeiro` : ""}.
          </p>
          <Lista dentro rotulo="Fornecedores sugeridos">
            {sugestoes.data.fornecedores.map((fornecedor) => {
              const proximidade = etiquetaDaProximidade(fornecedor.proximidade)
              return (
                <li key={fornecedor.documento} className="flex flex-wrap items-center gap-2">
                  <div className="min-w-0 flex-1 basis-60">
                    <p className="m-0 text-sm font-semibold break-words text-text-1">{fornecedor.nome}</p>
                    <p className="m-0 text-xs break-words text-text-3">
                      {cnpjFormatado(fornecedor.documento)} ·{" "}
                      {fornecedor.vitorias === 1 ? "1 vitória" : `${formatContagemBR(fornecedor.vitorias)} vitórias`},
                      a última em {formatData(fornecedor.ultimaVitoria)} · {fornecedor.orgao}
                      {fornecedor.local ? ` · ${fornecedor.local}` : ""}
                    </p>
                  </div>
                  {proximidade && <Tag tone="info">{proximidade}</Tag>}
                  {/* As duas marcas valem pela raiz do CNPJ: a filial é a mesma empresa (§199). */}
                  {fornecedor.jaPedido && <Tag tone="neutral">Já Consultado</Tag>}
                  {fornecedor.jaDeuPreco && <Tag tone="neutral">Já Deu Preço</Tag>}
                  {!fornecedor.jaPedido && !fornecedor.jaDeuPreco && (
                    <Button size="sm" variant="secondary" onClick={() => onUsar(fornecedor)}>
                      Usar
                    </Button>
                  )}
                </li>
              )
            })}
          </Lista>
        </>
      )}
    </div>
  )
}

function RegistroDoEnvio({
  pedido,
  gravando,
  onGravar,
  onCancelar,
}: {
  pedido: PedidoDeCotacao
  gravando: boolean
  onGravar: (envio: { em: string; canal: CanalDoEnvio; observacao: string }) => void
  onCancelar: () => void
}) {
  const hoje = dataBrasiliaISO()
  const [em, setEm] = useState(hoje)
  const [canal, setCanal] = useState<CanalDoEnvio>("EMAIL")
  const [observacao, setObservacao] = useState("")
  return (
    <Quadro rotulo={`Registrar o envio do pedido nº ${pedido.numero}`}>
      <p className="m-0 mb-3 text-sm text-text-3">A plataforma não envia o ofício: registre o envio que você fez.</p>
      <div className={GRADE}>
        <FormField label="Enviado Em" required>
          <DateInput value={em} onChange={setEm} min={pedido.emitidoEm} max={hoje} ariaLabel="Enviado Em" />
        </FormField>
        <FormField label="Por Onde" required>
          <Dropdown
            value={canal}
            onChange={(valor) => setCanal(valor as CanalDoEnvio)}
            options={CANAIS_DO_ENVIO}
            ariaLabel="Por Onde"
          />
        </FormField>
        <FormField label="Observação">
          <Input
            value={observacao}
            onChange={(e) => setObservacao(e.target.value)}
            ariaLabel="Observação do envio"
            placeholder="Ex: protocolo nº 1234/2026"
          />
        </FormField>
      </div>
      <Rodape
        rotulo="Registrar Envio"
        problema={
          problemaDaData(em, pedido.emitidoEm, hoje)
          ?? (observacao.trim().length > 500 ? "Observação: use até 500 caracteres." : null)
        }
        gravando={gravando}
        onGravar={() => onGravar({ em, canal, observacao })}
        onCancelar={onCancelar}
      />
    </Quadro>
  )
}

function RegistroSemResposta({
  pedido,
  gravando,
  onGravar,
  onCancelar,
}: {
  pedido: PedidoDeCotacao
  gravando: boolean
  onGravar: (desfecho: { tipo: "NO_ANSWER" | "DECLINED"; em: string; observacao: string }) => void
  onCancelar: () => void
}) {
  const hoje = dataBrasiliaISO()
  const [tipo, setTipo] = useState<"NO_ANSWER" | "DECLINED">("NO_ANSWER")
  const [em, setEm] = useState(hoje)
  const [observacao, setObservacao] = useState("")
  const enviadoEm = pedido.envio?.em ?? pedido.emitidoEm
  return (
    <Quadro rotulo={`Registrar que não houve proposta no pedido nº ${pedido.numero}`}>
      {pedido.prazoDeResposta >= hoje && (
        <p className="m-0 mb-3 text-sm text-text-3">
          O prazo vai até {formatData(pedido.prazoDeResposta)}. Você pode registrar agora e seguir: a resposta que
          chegar depois ainda entra.
        </p>
      )}
      <div className={GRADE}>
        <FormField label="O Que Houve" required>
          <Dropdown
            value={tipo}
            onChange={(valor) => setTipo(valor as "NO_ANSWER" | "DECLINED")}
            options={[
              { value: "NO_ANSWER", label: "Não respondeu" },
              { value: "DECLINED", label: "Declinou de cotar" },
            ]}
            ariaLabel="O Que Houve"
          />
        </FormField>
        <FormField label="Data" required>
          <DateInput value={em} onChange={setEm} min={enviadoEm} max={hoje} ariaLabel="Data do desfecho" />
        </FormField>
        <FormField label="Observação">
          <Input
            value={observacao}
            onChange={(e) => setObservacao(e.target.value)}
            ariaLabel="Observação do desfecho"
            placeholder="Ex: cobrado por telefone"
          />
        </FormField>
      </div>
      <Rodape
        rotulo="Registrar"
        problema={
          problemaDaData(em, enviadoEm, hoje)
          ?? (observacao.trim().length > 1000 ? "Observação: use até 1.000 caracteres." : null)
        }
        gravando={gravando}
        onGravar={() => onGravar({ tipo, em, observacao })}
        onCancelar={onCancelar}
      />
    </Quadro>
  )
}

function RegistroDaProposta({
  processoId,
  pedido,
  onPronto,
}: {
  processoId: string
  pedido: PedidoDeCotacao
  onPronto: () => void
}) {
  const showToast = useToast()
  const gravar = useGravarPedidoDeCotacao(processoId)
  const [inicial] = useState(() => propostaNova(pedido))
  const [proposta, setProposta] = useState<FormularioDaProposta>(inicial)
  const [arquivo, setArquivo] = useState<File | null>(null)
  const local = useRascunhoLocal(chaveDaProposta(processoId, pedido.id), proposta, inicial, setProposta)
  const trocar = (mudanca: Partial<FormularioDaProposta>) => setProposta((atual) => ({ ...atual, ...mudanca }))
  const hoje = dataBrasiliaISO()
  const fechar = () => {
    local.concluir()
    onPronto()
  }
  const enviar = () => {
    if (!arquivo) return
    const precos = precosDaProposta(pedido, proposta)
    gravar.mutate(
      { acao: "responder", pedidoId: pedido.id, proposta: { ...proposta, precos, arquivo } },
      {
        onSuccess: () => {
          showToast(
            precos.length === 1
              ? "Proposta registrada, com 1 preço em Preços Coletados."
              : `Proposta registrada, com ${formatContagemBR(precos.length)} preços em Preços Coletados.`,
          )
          fechar()
        },
        onError: (erro) => showToast(mensagemDe(erro, "Não foi possível registrar a proposta.")),
      },
    )
  }

  return (
    <Quadro rotulo={`Registrar a proposta do pedido nº ${pedido.numero}`}>
      {local.recuperado && (
        <RascunhoRecuperado className="mb-3.5" recuperado={local.recuperado} onDescartar={local.descartar} />
      )}
      <p className="m-0 mb-2 text-sm font-semibold text-text-1">Preço Unitário *</p>
      <p className="m-0 mb-2 text-xs text-text-muted">Deixe em branco o item que o fornecedor não cotou.</p>
      <ul className="m-0 flex max-h-80 list-none flex-col gap-2 overflow-y-auto rounded-lg border border-border p-2.5">
        {pedido.itens.map((item) => (
          <li key={item.itemId} className="flex flex-wrap items-center gap-2">
            <span className="min-w-0 flex-1 basis-52 text-sm break-words text-text-1">
              {item.descricao}
              <span className="text-text-3">
                {" "}
                · {formatNumeroBR(item.quantidade)}
                {item.unidade ? ` ${item.unidade}` : ""}
              </span>
            </span>
            <span className="w-40">
              <MoneyInput
                unitario
                value={proposta.precos[item.itemId] ?? ""}
                onChange={(valor) => trocar({ precos: { ...proposta.precos, [item.itemId]: valor } })}
                ariaLabel={`Preço de ${item.descricao}`}
              />
            </span>
          </li>
        ))}
      </ul>
      <div className={`mt-4 ${GRADE}`}>
        <FormField label="Data da Proposta" required>
          <DateInput
            value={proposta.emitidaEm}
            onChange={(emitidaEm) => trocar({ emitidaEm })}
            min={pedido.envio?.em ?? pedido.emitidoEm}
            max={hoje}
            ariaLabel="Data da Proposta"
          />
        </FormField>
        <FormField label="Válida Até">
          <DateInput
            value={proposta.validaAte}
            onChange={(validaAte) => trocar({ validaAte })}
            ariaLabel="Válida Até"
          />
        </FormField>
        <FormField label="Quem Assina" required>
          <Input
            value={proposta.assina}
            onChange={(e) => trocar({ assina: e.target.value })}
            ariaLabel="Quem Assina"
            placeholder="Nome de quem responde pela proposta"
          />
        </FormField>
        <FormField label="CNPJ ou CPF da Proposta" required>
          <Input
            value={proposta.documento}
            onChange={(e) => trocar({ documento: e.target.value })}
            ariaLabel="CNPJ ou CPF da Proposta"
            placeholder="Ex: 12.345.678/0001-90"
          />
        </FormField>
      </div>
      <div className="mt-4">
        <FormField label="Arquivo da Proposta" required>
          <FileUpload
            file={arquivo?.name ?? null}
            onChange={(nome) => {
              if (nome === null) setArquivo(null)
            }}
            onArquivo={setArquivo}
            accept={FORMATOS_DO_SUPORTE}
            ariaLabel="Arquivo da Proposta"
          />
        </FormField>
      </div>
      <div className="mt-4">
        <FormField label="Observação">
          <Textarea
            rows={2}
            value={proposta.observacao}
            onChange={(e) => trocar({ observacao: e.target.value })}
            ariaLabel="Observação da proposta"
          />
        </FormField>
      </div>
      <Rodape
        rotulo="Registrar Proposta"
        problema={problemaDaProposta(pedido, proposta, arquivo !== null, hoje)}
        gravando={gravar.isPending}
        onGravar={enviar}
        onCancelar={fechar}
      />
    </Quadro>
  )
}
