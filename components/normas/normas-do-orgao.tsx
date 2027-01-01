"use client"

import { useState } from "react"

import { Button } from "@/components/ui"
import { IconPlus } from "@/components/ui/icons"
import { SecaoDaPagina } from "@/components/configuracoes/secao-da-pagina"
import { Lista } from "@/components/shared/lista"
import { ErrorState, LoadingState } from "@/components/shared/estados"
import { useToast } from "@/components/shared/providers"
import { CartaoDeNorma } from "@/components/normas/cartao-de-norma"
import { FormularioDeNorma } from "@/components/normas/formulario-de-norma"
import { NormaDaPesquisaDePrecos } from "@/components/normas/norma-da-pesquisa"
import { NormasGerais } from "@/components/normas/normas-gerais"
import { useNormas, usePerfil } from "@/lib/api/hooks"
import { esquecerRascunho, useAbrirComRascunho, useAbrirOQueTemRascunho } from "@/lib/navegador/rascunho-local"
import { DADOS_VAZIOS } from "@/lib/normas/norma"

const NORMA_NOVA = "norma-nova"

/**
 * Normas do Órgão: o acervo de regulamentação própria da entidade.
 *
 * <p>A Lei 14.133/21 é a regra geral; o município regulamenta o resto — o
 * decreto do fluxo interno, a portaria que designa o agente de contratação, a
 * instrução que padroniza o ETP. Todo servidor consulta e baixa; só o
 * coordenador cadastra, porque é este acervo que vai dizer à IA o que o órgão
 * regulamentou.
 *
 * É uma seção dos Padrões do Órgão (§163), antes dos modelos.
 */
export function NormasDoOrgao() {
  const perfil = usePerfil()
  const coordenador = perfil === "coordenador"
  const showToast = useToast()
  const { normas, cadastrar } = useNormas()
  const [cadastrando, setCadastrando] = useState(false)
  // A norma digitada e não cadastrada volta com o formulário aberto (§150).
  useAbrirComRascunho(coordenador ? NORMA_NOVA : null, () => setCadastrando(true))

  const acervo = normas.data ?? []
  const emVigor = acervo.filter((n) => n.vigente)
  const revogadas = acervo.filter((n) => !n.vigente)
  // As revogadas são histórico: ficam atrás de um clique, para a lista ser a do que vale (§163).
  const [mostrarRevogadas, setMostrarRevogadas] = useState(false)
  // Com texto não salvo numa delas, a lista já volta aberta (§150).
  useAbrirOQueTemRascunho(
    coordenador && normas.data ? revogadas.flatMap((n) => [`norma:${n.id}:corrigir`, `norma:${n.id}:excluir`]) : null,
    (chave) => chave,
    () => setMostrarRevogadas(true),
  )

  return (
    <SecaoDaPagina
      id="normas"
      recolhida
      abrir={cadastrando || mostrarRevogadas}
      titulo="Normas"
      descricao="Decretos, portarias e instruções do órgão que regulamentam a Lei nº 14.133/2021."
      acoes={
        coordenador &&
        !cadastrando && (
          <Button size="sm" icon={<IconPlus size={13} strokeWidth={2.5} />} onClick={() => setCadastrando(true)}>
            Nova Norma
          </Button>
        )
      }
    >
      {/* A norma da pesquisa de preços fica no alto: é ela que a Cotação segue ao conferir (§172). */}
      <NormaDaPesquisaDePrecos coordenador={coordenador} />

      {/* O título separa o acervo do órgão da norma que já vem com o sistema (§227). */}
      <h3 className="m-0 mb-1 font-display text-lg font-bold text-text-1">Normas do Órgão</h3>
      <div className="relative mb-3 flex flex-wrap items-center gap-x-4 gap-y-1">
        {acervo.length > 0 && (
          <p className="m-0 text-sm text-text-3">
            {acervo.length} {acervo.length === 1 ? "norma" : "normas"} · {emVigor.length}{" "}
            {emVigor.length === 1 ? "vigente" : "vigentes"}
          </p>
        )}
        <NormasGerais />
      </div>

      {cadastrando && (
        <div className="mb-5 rounded-card border border-border bg-surface p-5">
          <h3 className="m-0 mb-4 font-display text-lg font-bold text-text-1">Nova Norma</h3>
          <FormularioDeNorma
            chave={NORMA_NOVA}
            modo="cadastro"
            inicial={DADOS_VAZIOS}
            pendente={cadastrar.isPending}
            substituiveis={(normas.data ?? []).filter((n) => n.vigente)}
            onEnviar={(dados, arquivo, substitui) => {
              if (!arquivo) return
              cadastrar.mutate(
                { dados, arquivo, ...(substitui ? { substitui } : {}) },
                {
                  onSuccess: (norma) => {
                    esquecerRascunho(NORMA_NOVA)
                    setCadastrando(false)
                    const substituida = substitui ? " A norma substituída foi revogada." : ""
                    showToast(
                      norma.arquivo.textoDisponivel
                        ? `Norma cadastrada.${substituida}`
                        : `Norma cadastrada, mas sem texto legível: a IA não vai conseguir lê-la.${substituida}`,
                    )
                  },
                  onError: (erro) =>
                    showToast(erro instanceof Error ? erro.message : "Não foi possível cadastrar a norma."),
                },
              )
            }}
            onCancelar={() => setCadastrando(false)}
          />
        </div>
      )}

      {normas.isPending ? (
        <LoadingState label="Carregando normas..." />
      ) : normas.isError ? (
        <div className="rounded-card border border-border bg-surface">
          <ErrorState message={normas.error?.message} onRetry={() => void normas.refetch()} />
        </div>
      ) : normas.data.length === 0 ? (
        <p className="m-0 rounded-card border border-border bg-surface p-5 text-base text-text-2">
          {coordenador
            ? "Nenhuma norma própria cadastrada. Comece pelo decreto que regulamenta a Lei 14.133/21 no município."
            : "Nenhuma norma própria cadastrada. Quem cadastra é o coordenador do órgão."}
        </p>
      ) : (
        <Lista como="div">
          {emVigor.map((norma) => (
            <CartaoDeNorma key={norma.id} norma={norma} coordenador={coordenador} />
          ))}
          {emVigor.length > 0 && revogadas.length > 0 && (
            <button
              type="button"
              aria-expanded={mostrarRevogadas}
              onClick={() => setMostrarRevogadas(!mostrarRevogadas)}
              className="block w-full cursor-pointer bg-transparent text-left text-sm font-semibold text-royal"
            >
              {mostrarRevogadas ? "Ocultar" : "Mostrar"}{" "}
              {revogadas.length === 1 ? "1 revogada" : `${revogadas.length} revogadas`}
            </button>
          )}
          {(mostrarRevogadas || emVigor.length === 0) &&
            revogadas.map((norma) => <CartaoDeNorma key={norma.id} norma={norma} coordenador={coordenador} />)}
        </Lista>
      )}
    </SecaoDaPagina>
  )
}
