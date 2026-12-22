"use client"

import { useState } from "react"

import { IconDownload } from "@/components/ui/icons"
import { ErrorState, LoadingState } from "@/components/shared/estados"
import { useToast } from "@/components/shared/providers"
import { Dica } from "@/components/shared/suspenso"
import { baixarTextoDaNormaGeral, semBaseGeral, type NormaGeral } from "@/lib/api/general-regulation-client"
import { useNormasGerais } from "@/lib/api/hooks"
import { formatData } from "@/lib/format"
import { mudancaDaNorma } from "@/lib/normas/norma-geral"
import { salvarArquivo } from "@/lib/navegador/salvar-arquivo"

/**
 * As normas gerais que vêm com a plataforma (ADR-098), numa dica (§163).
 *
 * <p>Que a Lei 14.133 já está no sistema é o esperado: não ocupa a tela. Quem
 * for cadastrá-la, ou quiser o texto que a IA lê e o que vai mudar nele
 * (ADR-099), abre a dica.
 */
export function NormasGerais() {
  const normas = useNormasGerais()
  if (normas.isError && semBaseGeral(normas.error)) return null

  return (
    <Dica rotulo="Lei 14.133 já incluída">
      <p className="m-0 mb-3 text-sm text-text-2">
        Estas normas já vêm com o GeraDocs e se atualizam sozinhas. Não precisa cadastrá-las.
      </p>
      {normas.isPending ? (
        <LoadingState label="Carregando normas gerais..." />
      ) : normas.isError ? (
        <ErrorState message={normas.error?.message} onRetry={() => void normas.refetch()} />
      ) : (
        <div className="flex flex-col divide-y divide-border-soft border-t border-border-soft">
          {normas.data.map((norma) => (
            <LinhaDaNormaGeral key={norma.codigo} norma={norma} />
          ))}
        </div>
      )}
    </Dica>
  )
}

function LinhaDaNormaGeral({ norma }: { norma: NormaGeral }) {
  const showToast = useToast()
  const [baixando, setBaixando] = useState(false)
  const nome = `${norma.codigo}-compilada-v${norma.versao}.txt`
  const mudou =
    norma.vigenteDesde &&
    mudancaDaNorma(`Mudou em ${formatData(norma.vigenteDesde)}`, norma.alteradaPor, norma.dispositivosAlterados)
  const vaiMudar =
    norma.proxima &&
    mudancaDaNorma(
      `Muda em ${formatData(norma.proxima.vigenteDesde)}`,
      norma.proxima.alteradaPor,
      norma.proxima.dispositivosAlterados,
    )

  const baixar = async () => {
    setBaixando(true)
    try {
      const { conteudo, nomeSugerido } = await baixarTextoDaNormaGeral(norma.codigo)
      salvarArquivo(conteudo, nomeSugerido ?? nome)
    } catch (erro) {
      showToast(erro instanceof Error ? erro.message : "Não foi possível baixar o texto.")
    } finally {
      setBaixando(false)
    }
  }

  return (
    <article aria-label={norma.citacao} className="flex items-start gap-3 py-3 last:pb-0">
      <div className="min-w-0 flex-1">
        <h3 className="m-0 text-sm font-semibold text-text-1">{norma.citacao}</h3>
        <p className="m-0 mt-0.5 text-xs text-text-3">Texto vigente, lido no Planalto em {formatData(norma.compiladaEm)}.</p>
        {mudou && <p className="m-0 mt-0.5 text-xs break-words text-text-3">{mudou}.</p>}
        {vaiMudar && (
          <p className="m-0 mt-0.5 text-xs break-words text-text-3">
            {vaiMudar}. O GeraDocs troca o texto nessa data.
          </p>
        )}
      </div>
      <button
        type="button"
        disabled={baixando}
        aria-label={`Baixar o texto da ${norma.citacao}`}
        onClick={() => void baixar()}
        className="flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-sm border border-border bg-surface px-2.5 text-xs font-semibold text-royal disabled:opacity-60"
      >
        <IconDownload size={13} strokeWidth={2.5} />
        {baixando ? "Baixando..." : "Baixar"}
      </button>
    </article>
  )
}
