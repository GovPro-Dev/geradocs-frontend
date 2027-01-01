"use client"

import { useState } from "react"

import { Button } from "@/components/ui"
import { IconClipboard, IconPlus } from "@/components/ui/icons"
import { SecaoDaPagina } from "@/components/configuracoes/secao-da-pagina"
import { Lista } from "@/components/shared/lista"
import { EmptyState, ErrorState, LoadingState } from "@/components/shared/estados"
import { useToast } from "@/components/shared/providers"
import { CartaoDeModelo } from "@/components/modelos/cartao-de-modelo"
import { CHAVE_DO_MODELO_NOVO, chaveDoModelo, EditorDeModelo } from "@/components/modelos/editor-de-modelo"
import { useModelosDoOrgao, usePerfil } from "@/lib/api/hooks"
import type { ModeloDoOrgao } from "@/lib/api/modelos-client"
import { esquecerRascunho, useAbrirComRascunho, useAbrirOQueTemRascunho } from "@/lib/navegador/rascunho-local"

/**
 * Modelos do Órgão (§88; ADR-056 do back-end): a minuta da AGU com o texto que
 * o órgão adotou e a justificativa do Art. 19, § 2º, escrita uma vez.
 *
 * <p>Todo servidor consulta; só o coordenador publica, cria versão e desativa.
 * O modelo ativo aparece na escolha da minuta, ao lado das da AGU.
 *
 * É uma seção dos Padrões do Órgão (§163), depois das normas.
 */
export function ModelosDoOrgao() {
  const coordenador = usePerfil() === "coordenador"
  const showToast = useToast()
  const { modelos, publicar, publicarVersao, desativar } = useModelosDoOrgao()
  const [editando, setEditando] = useState<"novo" | ModeloDoOrgao | null>(null)
  // O modelo em edição volta aberto, com o digitado, depois de atualizar (§150).
  useAbrirComRascunho(coordenador ? CHAVE_DO_MODELO_NOVO : null, () => setEditando("novo"))
  useAbrirOQueTemRascunho(
    coordenador ? modelos.data?.doOrgao : null,
    (modelo) => chaveDoModelo(modelo, modelo.codigoDaBase),
    setEditando,
  )
  const publicado = (base: string, mensagem: string) => {
    esquecerRascunho(CHAVE_DO_MODELO_NOVO)
    esquecerRascunho(chaveDoModelo(editando === "novo" || editando === null ? undefined : editando, base))
    setEditando(null)
    showToast(mensagem)
  }

  const aoFalhar = (erro: unknown) =>
    showToast(erro instanceof Error ? erro.message : "Não foi possível publicar o modelo.")

  return (
    <SecaoDaPagina
      id="modelos"
      recolhida
      abrir={editando !== null}
      titulo="Modelos"
      descricao="Minutas da AGU com o texto-padrão do órgão."
      acoes={
        coordenador &&
        editando == null && (
          <Button size="sm" icon={<IconPlus size={13} strokeWidth={2.5} />} onClick={() => setEditando("novo")}>
            Novo Modelo
          </Button>
        )
      }
    >

      {editando != null && modelos.data && (
        <div className="mb-5 rounded-card border border-border bg-surface p-5">
          <h3 className="m-0 mb-4 font-display text-lg font-bold text-text-1">
            {editando === "novo" ? "Novo Modelo" : `Nova Versão · ${editando.titulo}`}
          </h3>
          <EditorDeModelo
            minutas={modelos.data.agu}
            {...(editando === "novo" ? {} : { modelo: editando })}
            pendente={publicar.isPending || publicarVersao.isPending}
            onPublicar={(base, dados) =>
              editando === "novo"
                ? publicar.mutate(
                    { base, dados },
                    {
                      onSuccess: () => publicado(base, "Modelo publicado."),
                      onError: aoFalhar,
                    },
                  )
                : publicarVersao.mutate(
                    { codigo: base, dados },
                    {
                      onSuccess: () => publicado(base, "Nova versão publicada."),
                      onError: aoFalhar,
                    },
                  )
            }
            onCancelar={() => setEditando(null)}
          />
        </div>
      )}

      {modelos.isPending ? (
        <LoadingState label="Carregando modelos..." />
      ) : modelos.isError ? (
        <div className="rounded-card border border-border bg-surface">
          <ErrorState message={modelos.error?.message} onRetry={() => void modelos.refetch()} />
        </div>
      ) : modelos.data.doOrgao.length === 0 ? (
        <div className="rounded-card border border-border bg-surface">
          <EmptyState
            icon={<IconClipboard size={40} strokeWidth={1.5} />}
            message={
              coordenador
                ? "Nenhum modelo do órgão. Os documentos seguem as minutas da AGU."
                : "Nenhum modelo do órgão. Quem publica é o coordenador."
            }
          />
        </div>
      ) : (
        <Lista como="div">
          {modelos.data.doOrgao.map((modelo) => (
            <CartaoDeModelo
              key={modelo.codigo}
              modelo={modelo}
              base={modelos.data.agu.find((minuta) => minuta.codigo === modelo.codigoDaBase)}
              coordenador={coordenador}
              desativando={desativar.isPending}
              onNovaVersao={() => setEditando(modelo)}
              onDesativar={() =>
                desativar.mutate(modelo.codigo, {
                  onSuccess: () => showToast("Modelo desativado."),
                  onError: (erro) =>
                    showToast(erro instanceof Error ? erro.message : "Não foi possível desativar o modelo."),
                })
              }
            />
          ))}
        </Lista>
      )}
    </SecaoDaPagina>
  )
}
