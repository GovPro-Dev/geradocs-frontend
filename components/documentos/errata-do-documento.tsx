"use client"

import { useState } from "react"

import { TextoComTabelas } from "@/components/documentos/texto-com-tabelas"
import { Button, Dropdown, InfoBanner } from "@/components/ui"
import { Lista } from "@/components/shared/lista"
import { BLOCOS_DEPOIS_DAS_SECOES } from "@/lib/api/authoring-client"
import { useComparacaoDeVersoes, useVersaoZero, useVersoesComTexto } from "@/lib/api/hooks"
import type { TipoDocumento } from "@/lib/types"

/**
 * A errata de uma retificação: "onde se lê / leia-se".
 *
 * **Facultativa**, por decisão da equipe. Nem toda retificação vira errata
 * publicada, e obrigar a gerar uma transformaria correção de digitação em ato
 * administrativo. A plataforma oferece; quem assina decide.
 *
 * O recorte é do servidor: ele cita o período inteiro em que a mudança está,
 * porque a errata precisa localizar o trecho no documento — «onde se lê: 30 /
 * leia-se: 45» não localiza nada.
 *
 * Com a divisão da versão 0 feita fora conferida, a errata também parte dela
 * (ADR-109 do back-end) e cita a peça e a página do original; o DOCX não tem
 * página fixa, e a errata cita a seção.
 */
export function ErrataDoDocumento({
  processoId,
  tipo,
}: {
  processoId: string
  tipo: TipoDocumento
}) {
  const versoes = useVersoesComTexto(processoId, tipo)
  const situacao = useVersaoZero(processoId, tipo)
  const [de, setDe] = useState<number | null>(null)
  const [para, setPara] = useState<number | null>(null)
  const comparacao = useComparacaoDeVersoes(processoId, tipo, de, para)

  const disponiveis = versoes.data ?? []
  const versaoZero = situacao.data?.errataDisponivel ? situacao.data : undefined
  if (disponiveis.length + (versaoZero ? 1 : 0) < 2) {
    return (
      <div className="rounded-xl border border-dashed border-border bg-surface px-4 py-3.5 text-sm text-text-muted">
        A errata compara duas versões, e este documento ainda tem só uma.
      </div>
    )
  }

  const opcoes = [
    ...(versaoZero
      ? [{ value: "0", label: `v0 · Versão 0 feita fora (revisão ${versaoZero.revisao})` }]
      : []),
    ...disponiveis.map((versao) => ({
      value: String(versao.versao),
      label: `v${versao.versao} · ${versao.nota}`,
    })),
  ]
  const original = comparacao.isSuccess ? comparacao.data.original : undefined
  const semPagina = original !== undefined && situacao.data?.paginasDisponiveis === false

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <div>
          <label className="mb-1 block text-sm font-semibold text-text-2">Onde se lê (versão)</label>
          <Dropdown
            value={de === null ? "" : String(de)}
            onChange={(v) => setDe(v === "" ? null : Number(v))}
            ariaLabel="Versão de origem da errata"
            options={[{ value: "", label: "Selecione..." }, ...opcoes]}
          />
        </div>
        <div>
          <label className="mb-1 block text-sm font-semibold text-text-2">Leia-se (versão)</label>
          <Dropdown
            value={para === null ? "" : String(para)}
            onChange={(v) => setPara(v === "" ? null : Number(v))}
            ariaLabel="Versão de destino da errata"
            options={[{ value: "", label: "Selecione..." }, ...opcoes]}
          />
        </div>
      </div>

      {comparacao.isSuccess && comparacao.data.errata.length === 0 && (
        <InfoBanner tone="info">
          Sem diferenças entre as versões.
        </InfoBanner>
      )}

      {original && comparacao.data && comparacao.data.errata.length > 0 && (
        <p className="m-0 text-sm text-text-3">
          Onde se lê, na versão 0 feita fora: revisão {original.revisao}
          {original.peca ? (
            <>
              , peça nº <span className="font-mono">{original.peca}</span>
            </>
          ) : null}
          .{semPagina && " Sem página do original: a errata cita a seção."}
        </p>
      )}

      {comparacao.isSuccess && comparacao.data.errata.length > 0 && (
        <Lista como="ol" dentro>
          {comparacao.data.errata.map((entrada) => (
            <li key={entrada.id}>
              <div className="text-base font-semibold text-text-1">
                {/* O anexo não tem número: o código dele não é para ler. */}
                {!BLOCOS_DEPOIS_DAS_SECOES.includes(entrada.id) && (
                  <span className="mr-1.5 font-mono text-xs text-text-muted">{entrada.id}.</span>
                )}
                {entrada.titulo}
                {entrada.paginaDoOriginal !== undefined && (
                  <span className="ml-2 text-sm font-normal text-text-muted">
                    página {entrada.paginaDoOriginal} do original
                  </span>
                )}
              </div>
              <dl className="m-0 mt-2 flex flex-col gap-2">
                <div>
                  <dt className="text-2xs font-semibold tracking-caps text-text-muted uppercase">
                    Onde se lê
                  </dt>
                  <dd className="m-0 mt-0.5 text-sm text-text-3">
                    <TextoComTabelas texto={entrada.ondeSeLe ?? "(seção acrescentada nesta versão)"} />
                  </dd>
                </div>
                <div>
                  <dt className="text-2xs font-semibold tracking-caps text-text-muted uppercase">
                    Leia-se
                  </dt>
                  <dd className="m-0 mt-0.5 text-sm text-text-1">
                    <TextoComTabelas texto={entrada.leiaSe ?? "(seção suprimida nesta versão)"} />
                  </dd>
                </div>
              </dl>
            </li>
          ))}
        </Lista>
      )}

      {comparacao.isError && (
        <div className="text-sm text-danger">Não foi possível comparar as versões.</div>
      )}

      {de !== null && para !== null && comparacao.isPending && (
        <div className="text-sm text-text-muted">Comparando...</div>
      )}

      {(de === null || para === null) && (
        <p className="m-0 text-sm text-text-muted">
          Escolha as duas versões para comparar.
        </p>
      )}

      {comparacao.isSuccess && comparacao.data.errata.length > 0 && (
        <div>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              setDe(null)
              setPara(null)
            }}
          >
            Limpar comparação
          </Button>
        </div>
      )}
    </div>
  )
}
