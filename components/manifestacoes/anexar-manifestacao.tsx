"use client"

import { useState } from "react"

import { Button, FileUpload, ValidationMsg } from "@/components/ui"
import { IconUpload } from "@/components/ui/icons"
import { useToast } from "@/components/shared/providers"
import { RascunhoRecuperado } from "@/components/shared/rascunho-recuperado"
import { CamposDaManifestacao } from "@/components/manifestacoes/campos-da-manifestacao"
import { chaveDoArquivo, RecorteDoPdf } from "@/components/manifestacoes/recorte-do-pdf"
import { useAnexarManifestacao } from "@/lib/api/hooks"
import {
  DADOS_DA_MANIFESTACAO_VAZIOS,
  precisaDeRecorte,
  recortavel,
  problemaNoEnvioDoArquivo,
  problemaNosDadosDaManifestacao,
} from "@/lib/dominio"
import { formatarBytes } from "@/lib/format"
import { useRascunhoLocal } from "@/lib/navegador/rascunho-local"
import type { DadosDaManifestacao, Manifestacao } from "@/lib/types"

/** Onde os dados da manifestação por anexar ficam na aba (§150). */
export const chaveDaManifestacaoNova = (processoId: string) => `manifestacao-nova:${processoId}`

/**
 * Anexa o parecer, despacho ou outra manifestação que o processo recebeu. O
 * arquivo é obrigatório: é nele que o trecho de cada apontamento é conferido.
 * O PDF pode ser recortado no navegador, e acima de 20 MB só sobe recortado
 * (ADR-128 do back-end): vai o recorte, e a íntegra fica no computador.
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
  const [recorte, setRecorte] = useState<File | null>(null)
  const [dados, setDados] = useState<DadosDaManifestacao>(DADOS_DA_MANIFESTACAO_VAZIOS)
  // Os dados digitados voltam depois de atualizar; o arquivo não, e é escolhido de novo (§150).
  const local = useRascunhoLocal(chaveDaManifestacaoNova(processoId), dados, DADOS_DA_MANIFESTACAO_VAZIOS, setDados)
  const enviado = recorte ?? arquivo
  const problemaNoArquivo = arquivo ? problemaNoEnvioDoArquivo(arquivo, recorte) : "Escolha o arquivo da manifestação."
  const problemaNosDados = problemaNosDadosDaManifestacao(dados)
  const problema = problemaNoArquivo ?? problemaNosDados

  const escolher = (escolhido: File | null) => {
    setArquivo(escolhido)
    setRecorte(null)
  }

  const enviar = () => {
    if (!enviado || problema) return
    anexar.mutate(
      { arquivo: enviado, dados },
      {
        onSuccess: (manifestacao) => {
          local.concluir()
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
      {local.recuperado && (
        <RascunhoRecuperado recuperado={local.recuperado} onDescartar={local.descartar} />
      )}
      <div className="flex flex-col gap-1.5">
        <FileUpload
          file={arquivo?.name ?? null}
          onChange={() => undefined}
          onArquivo={escolher}
          placeholder="Clique para selecionar o parecer ou despacho (PDF ou DOCX)"
        />
        {arquivo && recortavel(arquivo) && (
          <RecorteDoPdf key={chaveDoArquivo(arquivo)} arquivo={arquivo} onRecorte={setRecorte} />
        )}
        {arquivo &&
          !recorte &&
          (problemaNoArquivo ? (
            !precisaDeRecorte(arquivo) && <ValidationMsg type="error" msg={problemaNoArquivo} />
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
        <Button
          variant="ghost"
          disabled={anexar.isPending}
          onClick={() => {
            local.concluir()
            onCancelar()
          }}
        >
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
