"use client"

import { useId, useMemo, useState } from "react"

import { Button, Dropdown, InfoBanner, Tag, ValidationMsg, type DropdownOption } from "@/components/ui"
import { ApiError } from "@/lib/api/auth-client"
import { useConfirmarDivisao } from "@/lib/api/hooks"
import {
  ancoraPadrao,
  blocosDaProposta,
  destinoInicial,
  problemaNaDivisao,
  secoesSubstituidas,
  tituloComparavel,
  type BlocoDaDivisao,
} from "@/lib/dominio"
import type { DocumentoEmElaboracao } from "@/lib/api/authoring-client"
import type { DestinoDoBloco, MotivoSemLugar, PropostaDeDivisao, SecaoDeDestino } from "@/lib/types"

/**
 * A conferência da divisão do documento feito fora (ADR-108 do back-end):
 * cada bloco do original ao lado do destino. Confirmar escreve o texto no
 * rascunho e registra para onde foi cada trecho.
 */

const MOTIVOS: Record<MotivoSemLugar, string> = {
  preambulo: "Texto antes do primeiro título",
  "sem-secao": "Sem seção na estrutura",
  "secao-ocupada": "A seção já recebeu outro bloco",
  divergente: "Fundamento e título apontam seções diferentes",
  empate: "Mais de uma seção possível",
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
}: {
  processoId: string
  proposta: PropostaDeDivisao
  /** A minuta escolhida para o documento em branco, quando havia mais de uma. */
  codigoDoModelo?: string
  onConfirmada: (documento: DocumentoEmElaboracao) => void
  /** A divisão mudou por baixo (outra pessoa escreveu): lê a proposta de novo. */
  onRecarregar: () => void
}) {
  const id = useId()
  const confirmar = useConfirmarDivisao(processoId, proposta.tipo, proposta.revisao)
  const blocos = useMemo(() => blocosDaProposta(proposta), [proposta])
  const [destinos, setDestinos] = useState<ReadonlyMap<number, DestinoDoBloco>>(() => {
    const iniciais = new Map<number, DestinoDoBloco>()
    for (const bloco of blocos) {
      const destino = destinoInicial(bloco, proposta.secoes)
      if (destino) iniciais.set(bloco.numero, destino)
    }
    return iniciais
  })
  const [substituir, setSubstituir] = useState(false)

  const ancoras = proposta.secoes.filter((secao) => secao.ancora)
  const problema = problemaNaDivisao(blocos, destinos, proposta.secoes)
  const substituidas = secoesSubstituidas(blocos, destinos, proposta.secoes)
  const semDestino = blocos.filter((bloco) => !destinos.has(bloco.numero)).length
  const carimbos = blocos.reduce((total, bloco) => total + bloco.carimbos, 0)

  const escolher = (bloco: BlocoDaDivisao, valor: string) => {
    if (confirmar.isError) confirmar.reset()
    setDestinos((atuais) => {
      const novos = new Map(atuais)
      if (valor === FORA) novos.set(bloco.numero, { tipo: "fora" })
      else if (valor.startsWith(SECAO)) novos.set(bloco.numero, { tipo: "secao", secao: valor.slice(SECAO.length) })
      else {
        const ancora = ancoraPadrao(blocos, atuais, bloco.numero, proposta.secoes)
        if (ancora) novos.set(bloco.numero, { tipo: "nova", ancora })
      }
      return novos
    })
  }

  const mudarAncora = (bloco: BlocoDaDivisao, valor: string) => {
    if (confirmar.isError) confirmar.reset()
    setDestinos((atuais) => new Map(atuais).set(bloco.numero, { tipo: "nova", ancora: valor }))
  }

  const enviar = () => {
    confirmar.mutate(
      {
        ...(codigoDoModelo ? { codigoDoModelo } : {}),
        substituir: substituidas.length > 0 && substituir,
        destinos: blocos.flatMap((bloco) => {
          const destino = destinos.get(bloco.numero)
          return destino ? [{ bloco: bloco.numero, destino }] : []
        }),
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

  const bloqueada = problema !== null || (substituidas.length > 0 && !substituir) || confirmar.isPending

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

      <ol className="m-0 flex list-none flex-col gap-3 p-0">
        {blocos.map((bloco) => {
          const destino = destinos.get(bloco.numero)
          const rotulo = bloco.titulo ?? "Texto antes do primeiro título"
          const motivo = proposta.trechos.find((t) => t.bloco === bloco.numero && t.motivo)?.motivo
          const efeito = efeitoNoTitulo(bloco, destino, proposta.secoes)
          return (
            <li
              key={bloco.numero}
              aria-label={rotulo}
              className={`grid grid-cols-1 gap-3 rounded-card border p-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] ${
                destino ? "border-border bg-surface" : "border-tint-warning-border bg-surface"
              }`}
            >
              <div className="min-w-0">
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <span className="font-display text-base font-bold break-words text-text-1">{rotulo}</span>
                  {bloco.secaoProposta ? (
                    <Tag tone="success">Achado em {tituloDa(proposta.secoes, bloco.secaoProposta)}</Tag>
                  ) : (
                    motivo && <Tag tone="neutral">{MOTIVOS[motivo]}</Tag>
                  )}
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
                  <p className="m-0 text-sm text-text-3">Fica no registro da versão 0, fora do rascunho.</p>
                )}
                {efeito && <p className="m-0 text-sm text-text-3">{efeito}</p>}
              </div>
            </li>
          )
        })}
      </ol>

      {substituidas.length > 0 && (
        <InfoBanner tone="warning">
          <span className="block">
            {substituidas.length === 1 ? "Esta seção já tem texto:" : "Estas seções já têm texto:"}{" "}
            {substituidas.map((secao) => secao.titulo).join("; ")}. O texto atual não vai para versão nenhuma.
          </span>
          <label htmlFor={`${id}-substituir`} className="mt-2 flex cursor-pointer items-center gap-2 font-semibold">
            <input
              id={`${id}-substituir`}
              type="checkbox"
              className="size-4 accent-royal"
              checked={substituir}
              onChange={(e) => setSubstituir(e.target.checked)}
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
          {confirmar.isPending ? "Confirmando..." : "Confirmar Divisão"}
        </Button>
      </div>
    </div>
  )
}
