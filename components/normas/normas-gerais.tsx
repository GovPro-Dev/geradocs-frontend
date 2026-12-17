"use client"

import { useState } from "react"

import { InfoBanner, Tag } from "@/components/ui"
import { IconDownload } from "@/components/ui/icons"
import { ErrorState, LoadingState } from "@/components/shared/estados"
import { useToast } from "@/components/shared/providers"
import { baixarTextoDaNormaGeral, semBaseGeral, type NormaGeral } from "@/lib/api/general-regulation-client"
import { useNormasGerais } from "@/lib/api/hooks"
import { formatData } from "@/lib/format"
import { alteracaoDaVersao } from "@/lib/normas/norma-geral"
import { salvarArquivo } from "@/lib/navegador/salvar-arquivo"

/**
 * As normas gerais que vêm com a plataforma (ADR-098): só leitura.
 *
 * <p>Ficam ao lado do acervo para o órgão ver que a lei já está ali e não
 * cadastrá-la de novo, e para saber de quando é o texto que a IA lê, o que
 * mudou na última atualização e o que ainda vai mudar (ADR-099).
 */
export function NormasGerais() {
  const normas = useNormasGerais()
  if (normas.isError && semBaseGeral(normas.error)) return null

  return (
    <section aria-labelledby="titulo-normas-gerais" className="mt-8">
      <h2 id="titulo-normas-gerais" className="m-0 font-display text-lg font-bold text-text-1">
        Normas gerais
      </h2>
      <p className="m-0 mt-1 mb-3 max-w-3xl text-sm text-text-3">
        Vêm com a plataforma, para todos os órgãos, e a IA as lê depois das normas do órgão. Não precisam ser
        cadastradas.
      </p>
      {normas.isPending ? (
        <LoadingState label="Carregando normas gerais..." />
      ) : normas.isError ? (
        <div className="rounded-card border border-border bg-surface">
          <ErrorState message={normas.error?.message} onRetry={() => void normas.refetch()} />
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {normas.data.map((norma) => (
            <CartaoDeNormaGeral key={norma.codigo} norma={norma} />
          ))}
        </div>
      )}
    </section>
  )
}

function CartaoDeNormaGeral({ norma }: { norma: NormaGeral }) {
  const showToast = useToast()
  const [baixando, setBaixando] = useState(false)
  const nome = `${norma.codigo}-compilada-v${norma.versao}.txt`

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
    <article aria-label={norma.citacao} className="rounded-card border border-border bg-surface p-5">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="m-0 font-display text-md font-bold text-text-1">{norma.citacao}</h3>
        <Tag tone="info">Norma geral</Tag>
      </div>
      <p className="m-0 mt-1.5 text-base break-words text-text-2">{norma.ementa}</p>
      <div className="mt-3 flex flex-wrap items-center gap-2.5 rounded-md border border-border bg-ice px-3.5 py-2.5">
        <span className="min-w-0 flex-1 text-sm text-text-2">
          Texto compilado do Planalto em {formatData(norma.compiladaEm)}, versão {norma.versao}
          {norma.vigenteDesde ? `, vigente desde ${formatData(norma.vigenteDesde)}` : ""}
        </span>
        <button
          type="button"
          disabled={baixando}
          aria-label={`Baixar o texto da ${norma.citacao}`}
          onClick={() => void baixar()}
          className="flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-sm border border-border bg-surface px-2.5 text-xs font-semibold text-royal disabled:opacity-60"
        >
          <IconDownload size={13} strokeWidth={2.5} />
          {baixando ? "Baixando..." : "Baixar texto"}
        </button>
      </div>
      <OQueMudou norma={norma} />
      {norma.proxima && (
        <InfoBanner className="mt-3">
          A versão {norma.proxima.versao} entra em vigor em {formatData(norma.proxima.vigenteDesde)},{" "}
          {alteracaoDaVersao(norma.proxima.alteradaPor, norma.proxima.dispositivosAlterados) ??
            "só com anotações novas do Planalto"}
          . Até lá vale a versão {norma.versao}.
        </InfoBanner>
      )}
    </article>
  )
}

/** A última atualização da versão que vale hoje: quem alterou e o quê, ou só as anotações do Planalto. */
function OQueMudou({ norma }: { norma: NormaGeral }) {
  const alteracao = alteracaoDaVersao(norma.alteradaPor, norma.dispositivosAlterados)
  if (alteracao) {
    return (
      <p className="m-0 mt-2 text-sm break-words text-text-2">
        Versão {norma.versao} {alteracao}.
      </p>
    )
  }
  if (norma.soAnotacoes) {
    return (
      <p className="m-0 mt-2 text-sm text-text-3">Na versão {norma.versao}, só as anotações do Planalto mudaram.</p>
    )
  }
  return null
}
