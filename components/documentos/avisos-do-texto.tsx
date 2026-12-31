"use client"

import Link from "next/link"
import { useState } from "react"

import { Button, Tag } from "@/components/ui"
import { LinhaDeAtencao } from "@/components/shared/linha-de-atencao"
import { useToast } from "@/components/shared/providers"
import { useSomenteLeitura } from "@/components/shared/somente-leitura"
import { useCienteDaCoerencia, useCienteDoAviso, useLevarAvisoAoPainel } from "@/lib/api/hooks"
import { rotaDoEditor } from "@/lib/documentos/rotas"
import type { AvisoDaPesquisa, AvisoDeCoerencia, AvisoDeEscolha, AvisoDoTexto, TipoDocumento } from "@/lib/types"

function mensagem(erro: unknown, reserva: string): string {
  return erro instanceof Error ? erro.message : reserva
}

function ondeEsta(secao: AvisoDoTexto["secao"]): string {
  return secao ? ` · ${secao.titulo ?? `Seção ${secao.codigo}`}` : ""
}

/**
 * Os avisos sem IA do texto (ADR-115 do back-end): pendência, marcador não
 * preenchido, lei ou norma revogada, outro processo, acórdão fora do acervo e
 * texto de chatbot. Nenhum trava. "Ciente" tira o aviso daquele trecho; a
 * pendência e o marcador também vão ao painel, no grupo "Pendências internas".
 *
 * <p>A resposta aparece na hora, sem esperar a releitura: na conferência da
 * divisão a proposta não é relida, para não perder as escolhas feitas.
 */
export function AvisosDoTexto({
  processoId,
  tipo,
  avisos,
  semTitulo = false,
  onIrParaSecao,
}: {
  processoId: string
  tipo: TipoDocumento
  avisos: AvisoDoTexto[]
  /** Dentro da lista única da etapa final, que já tem o título (§216). */
  semTitulo?: boolean
  /** Abre no editor a seção do aviso; sem ele, o botão não aparece. */
  onIrParaSecao?: (codigo: string) => void
}) {
  const showToast = useToast()
  const podeMudar = !useSomenteLeitura()
  const ciente = useCienteDoAviso(processoId, tipo)
  const levar = useLevarAvisoAoPainel(processoId, tipo)
  const [cientes, setCientes] = useState<ReadonlySet<string>>(new Set())
  const [levados, setLevados] = useState<ReadonlyMap<string, string>>(new Map())
  const visiveis = avisos.filter((aviso) => !cientes.has(aviso.chave))
  if (visiveis.length === 0) return null

  return (
    <section aria-label="Avisos do texto" className="flex flex-col gap-2">
      {!semTitulo && (
        <div>
          <h3 className="m-0 font-display text-base font-bold text-text-1">Avisos do Texto ({visiveis.length})</h3>
          <p className="m-0 text-sm text-text-3">
            Conferência sem IA.
            {podeMudar && " Nenhum aviso trava: dê ciência do que está certo ou leve a pendência ao painel."}
          </p>
        </div>
      )}
      {visiveis.map((aviso) => {
        const { secao } = aviso
        const noPainel = aviso.apontamentoId ?? levados.get(aviso.chave)
        return (
          <LinhaDeAtencao
            key={aviso.chave}
            fraseLonga
            acoes={
              <>
                {onIrParaSecao && secao && (
                  <Button size="sm" variant="ghost" onClick={() => onIrParaSecao(secao.codigo)}>
                    Ir para a Seção
                  </Button>
                )}
                {noPainel ? (
                  <Tag tone="success">No Painel</Tag>
                ) : (
                  podeMudar &&
                  aviso.vaiAoPainel && (
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={ciente.isPending || levar.isPending}
                      onClick={() =>
                        levar.mutate(aviso.chave, {
                          onSuccess: (apontamento) => {
                            setLevados((antes) => new Map(antes).set(aviso.chave, apontamento.id))
                            showToast("Levado ao painel, em Pendências internas.")
                          },
                          onError: (erro) => showToast(mensagem(erro, "Não foi possível levar o aviso ao painel.")),
                        })
                      }
                    >
                      {levar.isPending && levar.variables === aviso.chave ? "Levando..." : "Levar ao Painel"}
                    </Button>
                  )
                )}
                {podeMudar && (
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={ciente.isPending || levar.isPending}
                    onClick={() =>
                      ciente.mutate(aviso.chave, {
                        onSuccess: () => {
                          setCientes((antes) => new Set(antes).add(aviso.chave))
                          showToast("Ciência registrada na trilha do processo.")
                        },
                        onError: (erro) => showToast(mensagem(erro, "Não foi possível registrar a ciência.")),
                      })
                    }
                  >
                    {ciente.isPending && ciente.variables === aviso.chave ? "Registrando..." : "Ciente"}
                  </Button>
                )}
              </>
            }
          >
            <strong>{aviso.tipoRotulo}</strong>
            {ondeEsta(aviso.secao)}: “{aviso.frase}”
          </LinhaDeAtencao>
        )
      })}
    </section>
  )
}

/**
 * "Modalidade mudou nos dados do processo: era “Pregão Eletrônico”, agora “Concorrência”."
 * ou "Lote saiu do ETP na versão 2: era “lote 3”."
 */
export function fraseDaCoerencia(aviso: AvisoDeCoerencia): string {
  const dado = aviso.dadoRotulo.charAt(0).toUpperCase() + aviso.dadoRotulo.slice(1)
  const onde =
    aviso.origem.tipo === "cadastro"
      ? aviso.depois
        ? "mudou nos dados do processo"
        : "saiu dos dados do processo"
      : `saiu do ${aviso.origem.documento} na versão ${aviso.origem.versao}`
  return `${dado} ${onde}: era “${aviso.antes}”${aviso.depois ? `, agora “${aviso.depois}”` : ""}.`
}

/**
 * Os avisos de coerência (ADR-115 do back-end): o dado que mudou no cadastro ou
 * saiu de outro documento e ainda aparece neste texto. Somem quando o texto
 * deixa de ter o dado ou com "Ciente".
 */
export function AvisosDeCoerencia({
  processoId,
  tipo,
  avisos,
  comSecao = false,
  semTitulo = false,
  onIrParaSecao,
}: {
  processoId: string
  tipo: TipoDocumento
  avisos: AvisoDeCoerencia[]
  /** Na etapa final a lista é do documento inteiro: cada aviso diz a seção. */
  comSecao?: boolean
  semTitulo?: boolean
  /** Abre a seção do aviso no editor; sem ele, o botão não aparece. */
  onIrParaSecao?: (codigo: string) => void
}) {
  const showToast = useToast()
  const podeMudar = !useSomenteLeitura()
  const ciente = useCienteDaCoerencia(processoId, tipo)
  if (avisos.length === 0) return null

  return (
    <section aria-label="Avisos de coerência" className="flex flex-col gap-2">
      {comSecao && !semTitulo && (
        <div>
          <h3 className="m-0 font-display text-base font-bold text-text-1">Avisos de Coerência ({avisos.length})</h3>
          <p className="m-0 text-sm text-text-3">
            Dados que mudaram no processo ou saíram de outro documento e ainda aparecem neste texto.
          </p>
        </div>
      )}
      {avisos.map((aviso) => {
        const { secao } = aviso
        return (
          <LinhaDeAtencao
            key={aviso.id}
            fraseLonga
            acoes={
              <>
                {onIrParaSecao && secao && (
                  <Button size="sm" variant="ghost" onClick={() => onIrParaSecao(secao.codigo)}>
                    Ir para a Seção
                  </Button>
                )}
                {podeMudar && (
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={ciente.isPending}
                    onClick={() =>
                      ciente.mutate(aviso.id, {
                        onSuccess: () => showToast("Ciência registrada na trilha do processo."),
                        onError: (erro) => showToast(mensagem(erro, "Não foi possível registrar a ciência.")),
                      })
                    }
                  >
                    {ciente.isPending && ciente.variables === aviso.id ? "Registrando..." : "Ciente"}
                  </Button>
                )}
              </>
            }
          >
            <strong>Dado que mudou</strong>
            {comSecao ? ondeEsta(aviso.secao) : ""}: {fraseDaCoerencia(aviso)} No texto: “{aviso.frase}”
          </LinhaDeAtencao>
        )
      })}
    </section>
  )
}

/**
 * O texto que contraria o que o processo decidiu (§213): a escolha do edital, o plano anual ou o contexto retirado.
 * Não há "Ciente": some quando o texto ou a escolha mudam.
 */
export function AvisosDasEscolhas({
  avisos,
  semTitulo = false,
  onIrParaSecao,
}: {
  avisos: AvisoDeEscolha[]
  semTitulo?: boolean
  onIrParaSecao?: (codigo: string) => void
}) {
  if (avisos.length === 0) return null
  return (
    <section aria-label="Texto diferente das escolhas do processo" className="flex flex-col gap-2">
      {!semTitulo && (
        <h3 className="m-0 font-display text-base font-bold text-text-1">
          Texto Diferente das Escolhas do Processo ({avisos.length})
        </h3>
      )}
      {avisos.map(({ codigo, mensagem, secao }) => (
        <LinhaDeAtencao
          key={`${codigo}:${secao?.codigo ?? ""}`}
          fraseLonga
          acoes={
            secao &&
            onIrParaSecao && (
              <Button size="sm" variant="ghost" onClick={() => onIrParaSecao(secao.codigo)}>
                Ir para a Seção
              </Button>
            )
          }
        >
          {secao?.titulo && <strong>{secao.titulo}: </strong>}
          {mensagem}
        </LinhaDeAtencao>
      ))}
    </section>
  )
}

/**
 * Os avisos da pesquisa de preços (§199): o preço que venceu, no edital e no
 * aviso, e a estimativa que a Cotação ainda não confirmou, no TR. Saem da
 * pesquisa, e não do texto: não há "Ciente", e somem quando a Cotação é
 * renovada ou a publicação é declarada.
 */
export function AvisosDaPesquisa({ processoId, avisos }: { processoId: string; avisos: AvisoDaPesquisa[] }) {
  const podeMudar = !useSomenteLeitura()
  if (avisos.length === 0) return null

  return (
    <section aria-label="Avisos da pesquisa de preços" className="flex flex-col gap-2">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h3 className="m-0 font-display text-base font-bold text-text-1">
          Avisos da Pesquisa de Preços ({avisos.length})
        </h3>
        {podeMudar && (
          <Link href={rotaDoEditor(processoId, "Cotação")} className="text-sm font-semibold text-royal">
            Abrir a Cotação
          </Link>
        )}
      </div>
      {avisos.map((aviso) => (
        <LinhaDeAtencao key={aviso.codigo} fraseLonga>
          {aviso.mensagem} <span className="text-xs">{aviso.fundamento}</span>
        </LinhaDeAtencao>
      ))}
    </section>
  )
}
