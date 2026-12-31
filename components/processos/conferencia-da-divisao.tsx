"use client"

import { useId, useMemo, useState } from "react"

import { Button, Checkbox, Dropdown, InfoBanner, Tag, type DropdownOption, ValidationMsg } from "@/components/ui"
import { Lista } from "@/components/shared/lista"
import { ApiError } from "@/lib/api/auth-client"
import { useConfirmarDivisao } from "@/lib/api/hooks"
import { SugestaoDaIaNaDivisao } from "@/components/processos/sugestao-da-ia-na-divisao"
import {
  ancoraPadrao,
  blocosDaProposta,
  comSugestoes,
  destinoInicial,
  problemaNaDivisao,
  secoesSubstituidas,
  tituloComparavel,
  type BlocoDaDivisao,
} from "@/lib/dominio"
import type { DocumentoEmElaboracao } from "@/lib/api/authoring-client"
import type {
  CausaDoSemLugar,
  ConfirmacaoDaDivisao,
  DestinoDoBloco,
  MotivoSemLugar,
  PropostaDeDivisao,
  SecaoDeDestino,
  SugestoesDaIaNaDivisao,
} from "@/lib/types"

/**
 * A conferência da divisão do documento feito fora (ADR-129 do back-end):
 * cada bloco do original ao lado do destino. Confirmar escreve o texto no
 * rascunho e registra para onde foi cada trecho. A IA pode sugerir o destino
 * do que ficou sem lugar (ADR-110 do back-end); a sugestão só preenche a tela.
 */

/**
 * O retificado fora (ADR-117 do back-end): a conferência leva à comparação com
 * a versão vigente, e não à confirmação. Sem a sugestão da IA, que é da versão
 * 0, e sem o aviso de substituir: retificar é trocar o texto das seções.
 */
export interface ParaComparar {
  rotulo: string
  pendente: boolean
  onComparar: (destinos: ConfirmacaoDaDivisao["destinos"]) => void
  /** Um destino mudou: a comparação feita antes não vale mais. */
  onMudou: () => void
}

/** O estado da conferência que a sugestão da IA troca, e que desfazer devolve. */
interface Escolhas {
  destinos: ReadonlyMap<string, DestinoDoBloco>
  cortes: readonly number[]
}

/** O que a IA deixou: o motivo de cada sugestão e o que não foi. */
interface DaIa {
  antes: Escolhas
  motivos: ReadonlyMap<string, string>
  /** Por que cada trecho ficou para o servidor colocar. */
  causas: ReadonlyMap<string, CausaDoSemLugar>
  sugeridos: number
  foraDoEnvio: number
  cortados: number
}

const MOTIVOS: Record<MotivoSemLugar, string> = {
  preambulo: "Texto antes do primeiro título",
  "sem-secao": "Sem seção na estrutura",
  "secao-ocupada": "A seção já recebeu outro bloco",
  divergente: "Fundamento e título apontam seções diferentes",
  empate: "Mais de uma seção possível",
}

const CAUSAS: Record<CausaDoSemLugar, string> = {
  comeco_nao_achado: "A IA não disse onde este trecho começa.",
  secao_inexistente: "A IA sugeriu uma seção que não existe.",
  sem_sugestao: "A IA não sugeriu destino.",
  tem_conteudo: "A IA sugeriu deixar fora, mas o trecho tem conteúdo.",
  assunto_de_outra: "O título trata do assunto de outra seção.",
  nao_lido: "A IA não leu daqui em diante: o trecho passa do tamanho de uma chamada.",
}

const FORA = "fora"
const NOVA = "nova"
const SECAO = "secao:"

function valorDo(destino: DestinoDoBloco | undefined): string {
  if (!destino) return ""
  if (destino.tipo === "secao") return `${SECAO}${destino.secao}`
  return destino.tipo === "nova" ? NOVA : FORA
}

function opcoesDo(bloco: BlocoDaDivisao, secoes: SecaoDeDestino[]): DropdownOption[] {
  return [
    ...(bloco.numero === 0 ? [{ value: FORA, label: "Fora do documento, só no registro" }] : []),
    ...(bloco.titulo ? [{ value: NOVA, label: `Criar seção "${bloco.titulo}"` }] : []),
    ...secoes.map((secao) => ({ value: `${SECAO}${secao.codigo}`, label: `Juntar a ${secao.titulo}` })),
  ]
}

function tituloDa(secoes: SecaoDeDestino[], codigo: string | undefined): string {
  return secoes.find((secao) => secao.codigo === codigo)?.titulo ?? ""
}

/** O que acontece com o título do bloco no destino escolhido. */
function efeitoNoTitulo(bloco: BlocoDaDivisao, destino: DestinoDoBloco | undefined, secoes: SecaoDeDestino[]): string | null {
  if (!destino || !bloco.titulo) return null
  if (destino.tipo === "nova") return "O título vira o nome da seção."
  if (destino.tipo === "fora") return null
  const daNome =
    destino.secao === bloco.secaoProposta ||
    tituloComparavel(tituloDa(secoes, destino.secao)) === tituloComparavel(bloco.titulo)
  return daNome ? "A seção leva o texto sem a linha do título." : "O título fica como subtítulo na seção."
}

export function ConferenciaDaDivisao({
  processoId,
  proposta,
  codigoDoModelo,
  onConfirmada,
  onRecarregar,
  paraComparar,
}: {
  processoId: string
  proposta: PropostaDeDivisao
  /** A minuta escolhida para o documento em branco, quando havia mais de uma. */
  codigoDoModelo?: string
  onConfirmada: (documento: DocumentoEmElaboracao) => void
  /** A divisão mudou por baixo (outra pessoa escreveu): lê a proposta de novo. */
  onRecarregar: () => void
  /** Presente no retificado fora: o botão compara em vez de confirmar. */
  paraComparar?: ParaComparar
}) {
  const id = useId()
  const confirmar = useConfirmarDivisao(processoId, proposta.tipo, proposta.revisao)
  const [escolhas, setEscolhas] = useState<Escolhas>(() => {
    const iniciais = new Map<string, DestinoDoBloco>()
    for (const bloco of blocosDaProposta(proposta)) {
      const destino = destinoInicial(bloco, proposta.secoes)
      if (destino) iniciais.set(bloco.chave, destino)
    }
    return { destinos: iniciais, cortes: [] }
  })
  const { destinos, cortes } = escolhas
  const blocos = useMemo(() => blocosDaProposta(proposta, cortes), [proposta, cortes])
  const [daIa, setDaIa] = useState<DaIa | null>(null)
  const [substituir, setSubstituir] = useState(false)
  const partes = blocos.filter((bloco) => bloco.numero === 0).length

  const ancoras = proposta.secoes.filter((secao) => secao.ancora)
  const problema = problemaNaDivisao(blocos, destinos, proposta.secoes)
  const substituidas = paraComparar ? [] : secoesSubstituidas(blocos, destinos, proposta.secoes)
  const semDestino = blocos.filter((bloco) => !destinos.has(bloco.chave)).length
  const carimbos = blocos.reduce((total, bloco) => total + bloco.carimbos, 0)

  /** Toda mudança apaga o erro da tentativa anterior e, no retificado fora, a comparação feita. */
  const mudou = () => {
    if (confirmar.isError) confirmar.reset()
    paraComparar?.onMudou()
  }

  /** A escolha do servidor tira o selo da IA daquele bloco: o destino passa a ser dele. */
  const semMotivo = (chave: string) =>
    setDaIa((atual) => {
      if (!atual?.motivos.has(chave)) return atual
      const motivos = new Map(atual.motivos)
      motivos.delete(chave)
      return { ...atual, motivos }
    })

  const escolher = (bloco: BlocoDaDivisao, valor: string) => {
    mudou()
    semMotivo(bloco.chave)
    setEscolhas((atuais) => {
      const novos = new Map(atuais.destinos)
      if (valor === FORA) novos.set(bloco.chave, { tipo: "fora" })
      else if (valor.startsWith(SECAO)) novos.set(bloco.chave, { tipo: "secao", secao: valor.slice(SECAO.length) })
      else {
        const ancora = ancoraPadrao(blocos, atuais.destinos, bloco.chave, proposta.secoes)
        if (ancora) novos.set(bloco.chave, { tipo: "nova", ancora })
      }
      return { ...atuais, destinos: novos }
    })
  }

  const mudarAncora = (bloco: BlocoDaDivisao, valor: string) => {
    mudou()
    setEscolhas((atuais) => ({
      ...atuais,
      destinos: new Map(atuais.destinos).set(bloco.chave, { tipo: "nova", ancora: valor }),
    }))
  }

  /** Desfaz o corte: a parte volta para a de cima, com o destino dela. */
  const juntarComACima = (bloco: BlocoDaDivisao) => {
    mudou()
    semMotivo(bloco.chave)
    setEscolhas((atuais) => {
      const novos = new Map(atuais.destinos)
      novos.delete(bloco.chave)
      return { destinos: novos, cortes: atuais.cortes.filter((corte) => corte !== bloco.inicio) }
    })
  }

  const aplicarSugestoes = (resultado: SugestoesDaIaNaDivisao) => {
    mudou()
    const aplicado = comSugestoes(destinos, cortes, resultado.sugestoes, resultado.paraColocar)
    setDaIa({
      antes: daIa?.antes ?? escolhas,
      motivos: aplicado.motivos,
      causas: aplicado.causas,
      sugeridos: resultado.sugestoes.length,
      foraDoEnvio: resultado.foraDoEnvio.length,
      cortados: resultado.cortados.length,
    })
    setEscolhas({ destinos: aplicado.destinos, cortes: aplicado.cortes })
  }

  const desfazerSugestoes = (antes: Escolhas) => {
    mudou()
    setEscolhas(antes)
    setDaIa(null)
  }

  const destinosEnviados = (): ConfirmacaoDaDivisao["destinos"] =>
    blocos.flatMap((bloco) => {
      const destino = destinos.get(bloco.chave)
      return destino ? [{ bloco: bloco.numero, ...(bloco.inicio === undefined ? {} : { inicio: bloco.inicio }), destino }] : []
    })

  const enviar = () => {
    if (paraComparar) {
      paraComparar.onComparar(destinosEnviados())
      return
    }
    confirmar.mutate(
      {
        ...(codigoDoModelo ? { codigoDoModelo } : {}),
        substituir: substituidas.length > 0 && substituir,
        destinos: destinosEnviados(),
      },
      {
        onSuccess: onConfirmada,
        onError: (erro) => {
          // Alguém escreveu nas seções depois da leitura: a lista do aviso precisa ser a de agora.
          if (erro instanceof ApiError && erro.code === "SECTIONS_ALREADY_WRITTEN") onRecarregar()
        },
      },
    )
  }

  const pendente = paraComparar ? paraComparar.pendente : confirmar.isPending
  const bloqueada = problema !== null || (substituidas.length > 0 && !substituir) || pendente

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2 text-sm text-text-3">
        <span>
          Estrutura: <span className="font-semibold text-text-2">{proposta.estrutura}</span>
        </span>
        <span aria-hidden="true">·</span>
        <span>{blocos.length === 1 ? "1 bloco" : `${blocos.length} blocos`}</span>
        {carimbos > 0 && (
          <>
            <span aria-hidden="true">·</span>
            <span>{carimbos === 1 ? "1 carimbo do GPI fora do texto" : `${carimbos} carimbos do GPI fora do texto`}</span>
          </>
        )}
        {semDestino > 0 && (
          <Tag tone="warning">{semDestino === 1 ? "1 bloco sem destino" : `${semDestino} blocos sem destino`}</Tag>
        )}
      </div>

      {!paraComparar && (
        <SugestaoDaIaNaDivisao
          processoId={processoId}
          proposta={proposta}
          {...(codigoDoModelo ? { codigoDoModelo } : {})}
          onSugestoes={aplicarSugestoes}
        />
      )}

      {daIa && (
        <InfoBanner tone={daIa.sugeridos === 0 ? "warning" : "info"}>
          <span className="block">
            {daIa.sugeridos === 0
              ? "A IA não achou destino seguro para o texto sem lugar. Escolha à mão."
              : `A IA sugeriu ${daIa.sugeridos === 1 ? "1 destino" : `${daIa.sugeridos} destinos`}. Confira cada um antes de confirmar.`}
            {daIa.foraDoEnvio > 0 &&
              ` ${daIa.foraDoEnvio === 1 ? "1 trecho não coube no envio" : `${daIa.foraDoEnvio} trechos não couberam no envio`} e segue sem sugestão.`}
            {daIa.cortados > 0 &&
              ` ${daIa.cortados === 1 ? "1 trecho foi" : `${daIa.cortados} trechos foram`} só em parte, por ser maior que uma chamada.`}
          </span>
          <span className="mt-2 block">
            <Button size="sm" variant="secondary" onClick={() => desfazerSugestoes(daIa.antes)}>
              Desfazer Sugestões da IA
            </Button>
          </span>
        </InfoBanner>
      )}

      <Lista como="ol" dentro>
        {blocos.map((bloco, indice) => {
          const destino = destinos.get(bloco.chave)
          const parte = bloco.numero === 0 && partes > 1 ? indice + 1 : null
          const rotulo = `${bloco.titulo ?? "Texto antes do primeiro título"}${parte ? ` (parte ${parte})` : ""}`
          const motivo = proposta.trechos.find((t) => t.bloco === bloco.numero && t.motivo)?.motivo
          const efeito = efeitoNoTitulo(bloco, destino, proposta.secoes)
          const motivoDaIa = daIa?.motivos.get(bloco.chave)
          const causa = destino ? undefined : daIa?.causas.get(bloco.chave)
          return (
            <li
              key={bloco.chave}
              aria-label={rotulo}
              className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]"
            >
              <div className="min-w-0">
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <span className="font-display text-base font-bold break-words text-text-1">{rotulo}</span>
                  {bloco.secaoProposta ? (
                    <Tag tone="success">Achado em {tituloDa(proposta.secoes, bloco.secaoProposta)}</Tag>
                  ) : (
                    motivo && <Tag tone="neutral">{MOTIVOS[motivo]}</Tag>
                  )}
                  {motivoDaIa !== undefined && <Tag tone="info">Sugerido pela IA</Tag>}
                </div>
                <div
                  tabIndex={0}
                  aria-label={`Texto original: ${rotulo}`}
                  className="max-h-60 overflow-y-auto rounded-md border border-border-soft bg-ice px-3 py-2 text-sm whitespace-pre-wrap text-text-2"
                >
                  {bloco.texto.trim()}
                </div>
              </div>
              <div className="flex min-w-0 flex-col gap-2">
                <span className="text-xs font-semibold text-text-3">
                  Destino
                </span>
                <Dropdown
                  ariaLabel={`Destino de ${rotulo}`}
                  value={valorDo(destino)}
                  onChange={(valor) => escolher(bloco, valor)}
                  options={opcoesDo(bloco, proposta.secoes)}
                />
                {causa && <p className="m-0 text-sm text-text-2">{CAUSAS[causa]} Escolha o destino.</p>}
                {destino?.tipo === "nova" && (
                  <>
                    <span className="text-xs font-semibold text-text-3">Depois da seção</span>
                    <Dropdown
                      ariaLabel={`Posição da seção nova ${rotulo}`}
                      value={destino.ancora}
                      onChange={(valor) => mudarAncora(bloco, valor)}
                      options={ancoras.map((secao) => ({ value: secao.codigo, label: secao.titulo }))}
                    />
                  </>
                )}
                {destino?.tipo === "fora" && (
                  <p className="m-0 text-sm text-text-3">
                    {paraComparar
                      ? "Fica só no arquivo guardado, fora da versão nova."
                      : "Fica no registro da versão 0, fora do rascunho."}
                  </p>
                )}
                {efeito && <p className="m-0 text-sm text-text-3">{efeito}</p>}
                {motivoDaIa !== undefined && <p className="m-0 text-sm text-text-2">IA: {motivoDaIa}</p>}
                {bloco.inicio !== undefined && (
                  <div>
                    <Button size="sm" variant="ghost" onClick={() => juntarComACima(bloco)}>
                      Juntar com a Parte de Cima
                    </Button>
                  </div>
                )}
              </div>
            </li>
          )
        })}
      </Lista>

      {substituidas.length > 0 && (
        <InfoBanner tone="warning">
          <span className="block">
            {substituidas.length === 1 ? "Esta seção já tem texto:" : "Estas seções já têm texto:"}{" "}
            {substituidas.map((secao) => secao.titulo).join("; ")}. O texto atual não vai para versão nenhuma.
          </span>
          <label htmlFor={`${id}-substituir`} className="mt-2 flex cursor-pointer items-center gap-2 font-semibold">
            <Checkbox
              checked={substituir}
              onChange={setSubstituir}
              id={`${id}-substituir`}
            />
            Substituir o texto atual
          </label>
        </InfoBanner>
      )}

      {problema && <ValidationMsg type="error" msg={problema} />}
      {confirmar.isError && <ValidationMsg type="error" msg={confirmar.error.message} />}

      <p id={`${id}-motivo`} className="sr-only">
        {problema ?? (substituidas.length > 0 && !substituir ? "Marque que quer substituir o texto atual." : "")}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button disabled={bloqueada} ariaDescribedBy={`${id}-motivo`} onClick={enviar}>
          {paraComparar ? paraComparar.rotulo : confirmar.isPending ? "Confirmando..." : "Confirmar Divisão"}
        </Button>
      </div>
    </div>
  )
}
