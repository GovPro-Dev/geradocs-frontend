"use client"

import { useState } from "react"

import { Button, Tag } from "@/components/ui"
import { IconDownload } from "@/components/ui/icons"
import { useToast } from "@/components/shared/providers"
import { baixarMinuta } from "@/lib/api/client"
import type { FormatoArquivo } from "@/lib/api/generation-client"
import { ESTADO_DA_SECAO_LABEL, pendenciasDaVerificacao } from "@/lib/dominio"
import type { SecaoDocumento, VerificacaoDoDocumento } from "@/lib/types"

/**
 * O que falta para concluir o ETP, e a saída enquanto falta: a minuta (decisão 200; ADR-191 do back-end).
 *
 * <p>A minuta sai identificada em todas as páginas e com esta mesma lista. Ela não cria versão nem entra no acervo.
 */
export function PendenciasDoEtp({
  processoId,
  secoes,
  verificacao,
  onAbrirSecao,
}: {
  processoId: string
  secoes: SecaoDocumento[]
  verificacao: VerificacaoDoDocumento
  onAbrirSecao: (secaoId: string) => void
}) {
  const showToast = useToast()
  const [baixando, setBaixando] = useState<FormatoArquivo | null>(null)
  if (verificacao.completo) return null
  const pendencias = pendenciasDaVerificacao(secoes)
  const temTexto = secoes.some((secao) => secao.conteudo.trim() !== "")

  const baixar = async (formato: FormatoArquivo) => {
    setBaixando(formato)
    try {
      const { conteudo, nomeSugerido } = await baixarMinuta(processoId, "ETP", formato)
      const endereco = URL.createObjectURL(conteudo)
      const ancora = document.createElement("a")
      ancora.href = endereco
      ancora.download = nomeSugerido ?? `ETP-minuta.${formato.toLowerCase()}`
      ancora.click()
      URL.revokeObjectURL(endereco)
    } catch (erro) {
      showToast(erro instanceof Error ? erro.message : "Não foi possível baixar a minuta.")
    } finally {
      setBaixando(null)
    }
  }

  return (
    <section
      aria-label="Pendências do ETP"
      className="flex flex-col gap-3 rounded-card border border-tint-warning-border bg-surface px-4 py-3.5"
    >
      <div>
        <h3 className="m-0 font-display text-base font-bold text-text-1">Pendências para Concluir o ETP</h3>
        <p id="pendencias-do-etp" className="m-0 text-sm text-text-3">
          O ETP é concluído quando todas as seções estão aprovadas ou dispensadas com justificativa. Até lá, ele sai como
          minuta, identificada e com esta lista.
        </p>
      </div>
      <ul className="m-0 flex list-none flex-col divide-y divide-border rounded-md border border-border p-0">
        {verificacao.objeto && (
          <li className="px-3 py-2 text-sm text-text-2">
            <strong>Objeto:</strong> {verificacao.objeto}
          </li>
        )}
        {pendencias.map((pendencia) => (
          <li key={pendencia.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
            <span className="min-w-0 flex-1 text-sm text-text-2 [overflow-wrap:anywhere]">
              <button
                type="button"
                onClick={() => onAbrirSecao(pendencia.id)}
                className="cursor-pointer border-none bg-transparent p-0 text-left font-semibold text-royal"
              >
                {pendencia.titulo}
              </button>
              <span className="block text-xs text-text-3">{pendencia.motivos.join(" ")}</span>
            </span>
            <Tag tone={pendencia.estado === "DRAFT" || pendencia.estado === "NOT_STARTED" ? "neutral" : "warning"}>
              {ESTADO_DA_SECAO_LABEL[pendencia.estado]}
            </Tag>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-2">
        {(["DOCX", "PDF"] as const).map((formato) => (
          <Button
            key={formato}
            size="sm"
            variant="secondary"
            icon={<IconDownload size={13} strokeWidth={2.5} />}
            disabled={baixando !== null || !temTexto}
            ariaDescribedBy={temTexto ? "pendencias-do-etp" : "minuta-sem-texto"}
            onClick={() => void baixar(formato)}
          >
            {baixando === formato ? "Preparando..." : `Baixar Minuta em ${formato}`}
          </Button>
        ))}
        {!temTexto && (
          <p id="minuta-sem-texto" className="m-0 text-xs text-text-muted">
            Escreva ao menos uma seção para baixar a minuta.
          </p>
        )}
      </div>
    </section>
  )
}
