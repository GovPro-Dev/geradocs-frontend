"use client"

import { useState } from "react"

import { Button } from "@/components/ui"
import { IconPlus, IconScale } from "@/components/ui/icons"
import { SecaoDaPagina } from "@/components/configuracoes/secao-da-pagina"
import { EmptyState, ErrorState, LoadingState } from "@/components/shared/estados"
import { useToast } from "@/components/shared/providers"
import { CartaoDeNorma } from "@/components/normas/cartao-de-norma"
import { FormularioDeNorma } from "@/components/normas/formulario-de-norma"
import { NormasGerais } from "@/components/normas/normas-gerais"
import { useNormas, usePerfil } from "@/lib/api/hooks"
import { esquecerRascunho, useAbrirComRascunho } from "@/lib/navegador/rascunho-local"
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

  const vigentes = (normas.data ?? []).filter((n) => n.vigente).length

  return (
    <SecaoDaPagina
      id="normas"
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
        <div className="rounded-card border border-border bg-surface">
          <EmptyState
            icon={<IconScale size={40} strokeWidth={1.5} />}
            message={
              coordenador
                ? "Nenhuma norma cadastrada. Comece pelo decreto que regulamenta a Lei 14.133/21 no município."
                : "Nenhuma norma cadastrada ainda. Quem cadastra é o coordenador do órgão."
            }
          />
        </div>
      ) : (
        <>
          <p className="m-0 mb-3 text-sm text-text-3">
            {normas.data.length} {normas.data.length === 1 ? "norma" : "normas"} · {vigentes}{" "}
            {vigentes === 1 ? "vigente" : "vigentes"}
          </p>
          <div className="flex flex-col gap-3">
            {normas.data.map((norma) => (
              <CartaoDeNorma key={norma.id} norma={norma} coordenador={coordenador} />
            ))}
          </div>
        </>
      )}

      <NormasGerais />
    </SecaoDaPagina>
  )
}
