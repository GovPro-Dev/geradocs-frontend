"use client"

import { useState } from "react"

import { Button, FileButton, Tag } from "@/components/ui"
import { IconDownload, IconUpload } from "@/components/ui/icons"
import { useToast } from "@/components/shared/providers"
import { useAnexarDocumentoDaColeta } from "@/lib/api/hooks"
import { baixarDocumentoDaColeta, type ColetaDePreco } from "@/lib/api/procurement-client"
import { formatarBytes } from "@/lib/format"

/** Comprovante de preço: documento, planilha ou a captura da página. */
export const FORMATOS_DO_SUPORTE =
  "application/pdf,.pdf,.docx,.xlsx,.xls,.csv,image/png,image/jpeg,.png,.jpg,.jpeg"

/**
 * O documento que dá suporte a um preço coletado.
 *
 * <p>O <b>Art. 3º da IN SEGES/ME nº 65/2021</b> exige que a pesquisa contenha a
 * memória de cálculo "e os documentos que lhe dão suporte". Registrar o preço e
 * não guardar de onde ele saiu deixa a pesquisa sem o lastro que o controle vai
 * pedir — e o preço obtido em sítio eletrônico, que o Art. 5º, III admite, só se
 * comprova pela captura da página com data e hora visíveis.
 *
 * <p>A coleta nasce sem: o preço é anotado na hora da consulta, e o comprovante
 * às vezes chega depois. Trocar é permitido, e a trilha nomeia o documento
 * substituído.
 */
export function DocumentoDaColeta({
  processoId,
  coleta,
  somenteLeitura = false,
}: {
  processoId: string
  coleta: ColetaDePreco
  /** Com o processo encerrado o documento só é baixado: anexar e substituir saem (§166). */
  somenteLeitura?: boolean
}) {
  const anexar = useAnexarDocumentoDaColeta(processoId)
  const showToast = useToast()
  const [baixando, setBaixando] = useState(false)
  const rotuloDoCampo = `Documento de suporte de ${coleta.item} · ${coleta.fonte}`

  const enviar = (arquivo: File) => {
    anexar.mutate(
      { coletaId: coleta.id, arquivo },
      {
        onSuccess: () => showToast(`${arquivo.name} anexado ao preço coletado.`),
        onError: (erro) =>
          showToast(
            erro instanceof Error ? erro.message : "Não foi possível anexar o documento.",
          ),
      },
    )
  }

  const baixar = async () => {
    setBaixando(true)
    try {
      const { conteudo, nomeSugerido } = await baixarDocumentoDaColeta(processoId, coleta.id)
      const endereco = URL.createObjectURL(conteudo)
      const ancora = document.createElement("a")
      ancora.href = endereco
      ancora.download = nomeSugerido ?? coleta.documento?.nome ?? "documento"
      ancora.click()
      // Sem revogar, cada download deixa o arquivo inteiro preso em memória.
      URL.revokeObjectURL(endereco)
    } catch (erro) {
      showToast(erro instanceof Error ? erro.message : "Não foi possível baixar o documento.")
    } finally {
      setBaixando(false)
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {coleta.documento ? (
        <>
          <Tag tone="success">Com documento de suporte</Tag>
          <span className="max-w-[16rem] truncate text-xs text-text-3">
            {coleta.documento.nome} · {formatarBytes(coleta.documento.bytes)}
          </span>
          <Button
            size="sm"
            variant="secondary"
            icon={<IconDownload size={13} />}
            disabled={baixando}
            onClick={() => void baixar()}
          >
            {baixando ? "Baixando..." : "Baixar"}
          </Button>
          {!somenteLeitura && (
            <FileButton
              accept={FORMATOS_DO_SUPORTE}
              ariaLabel={rotuloDoCampo}
              onArquivo={enviar}
              icon={null}
              disabled={anexar.isPending}
            >
              {anexar.isPending ? "Anexando..." : "Substituir"}
            </FileButton>
          )}
        </>
      ) : (
        <>
          {/* A cópia do registro guardada na importação já é a prova do preço (§199). */}
          {!coleta.origem?.resumoDoRegistro && <Tag tone="warning">Sem documento de suporte</Tag>}
          {!somenteLeitura && (
            <FileButton
              accept={FORMATOS_DO_SUPORTE}
              ariaLabel={rotuloDoCampo}
              onArquivo={enviar}
              icon={<IconUpload size={13} />}
              disabled={anexar.isPending}
            >
              {anexar.isPending ? "Anexando..." : "Anexar comprovante"}
            </FileButton>
          )}
        </>
      )}
    </div>
  )
}
