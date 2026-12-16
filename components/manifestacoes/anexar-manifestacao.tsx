"use client"

import { useState } from "react"

import { Button, FileUpload, ValidationMsg } from "@/components/ui"
import { IconUpload } from "@/components/ui/icons"
import { useToast } from "@/components/shared/providers"
import { CamposDaManifestacao } from "@/components/manifestacoes/campos-da-manifestacao"
import { useAnexarManifestacao } from "@/lib/api/hooks"
import { DADOS_DA_MANIFESTACAO_VAZIOS, problemaNoArquivoExterno, problemaNosDadosDaManifestacao } from "@/lib/dominio"
import { formatarBytes } from "@/lib/format"
import type { DadosDaManifestacao, Manifestacao } from "@/lib/types"

/**
 * Anexa o parecer, despacho ou outra manifestação que o processo recebeu. O
 * arquivo é obrigatório: é nele que o trecho de cada apontamento é conferido.
 */
export function AnexarManifestacao({
  processoId,
  onAnexada,
  onCancelar,
}: {
  processoId: string
  onAnexada: (manifestacao: Manifestacao) => void
  onCancelar: () => void
}) {
  const showToast = useToast()
  const anexar = useAnexarManifestacao(processoId)
  const [arquivo, setArquivo] = useState<File | null>(null)
  const [dados, setDados] = useState<DadosDaManifestacao>(DADOS_DA_MANIFESTACAO_VAZIOS)
  const problemaNoArquivo = arquivo ? problemaNoArquivoExterno(arquivo) : "Escolha o arquivo da manifestação."
  const problemaNosDados = problemaNosDadosDaManifestacao(dados)
  const problema = problemaNoArquivo ?? problemaNosDados

  const enviar = () => {
    if (!arquivo || problema) return
    anexar.mutate(
      { arquivo, dados },
      {
        onSuccess: (manifestacao) => {
          showToast(
            manifestacao.arquivoVigente.temTexto
              ? "Manifestação anexada. Registre os apontamentos dela."
              : "Manifestação anexada. O arquivo não tem texto: cole a transcrição antes dos apontamentos.",
          )
          onAnexada(manifestacao)
        },
        onError: (erro) => showToast(erro instanceof Error ? erro.message : "Não foi possível anexar a manifestação."),
      },
    )
  }

  return (
    <div className="flex flex-col gap-4 rounded-card border border-border bg-surface p-5">
      <h2 className="m-0 font-display text-md font-bold text-text-1">Anexar Manifestação</h2>
      <div className="flex flex-col gap-1.5">
        <FileUpload
          file={arquivo?.name ?? null}
          onChange={() => undefined}
          onArquivo={setArquivo}
          placeholder="Clique para selecionar o parecer ou despacho (PDF ou DOCX)"
        />
        {arquivo &&
          (problemaNoArquivo ? (
            <ValidationMsg type="error" msg={problemaNoArquivo} />
          ) : (
            <p className="m-0 text-sm text-text-3">{formatarBytes(arquivo.size)}</p>
          ))}
      </div>
      <CamposDaManifestacao valor={dados} onChange={setDados} />
      <div className="flex flex-wrap items-center justify-end gap-2">
        {problema && (
          <span id="motivo-anexar-manifestacao" className="mr-auto text-sm text-text-3">
            {problema}
          </span>
        )}
        <Button variant="ghost" disabled={anexar.isPending} onClick={onCancelar}>
          Cancelar
        </Button>
        <Button
          icon={<IconUpload size={14} />}
          disabled={anexar.isPending || problema !== null}
          ariaDescribedBy={problema ? "motivo-anexar-manifestacao" : undefined}
          onClick={enviar}
        >
          {anexar.isPending ? "Anexando..." : "Anexar"}
        </Button>
      </div>
    </div>
  )
}
