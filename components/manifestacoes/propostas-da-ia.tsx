"use client"

import { useId } from "react"

import { Button, InfoBanner, Tag } from "@/components/ui"
import { CamposDaManifestacao } from "@/components/manifestacoes/campos-da-manifestacao"
import { CamposDoApontamento } from "@/components/manifestacoes/campos-do-apontamento"
import { CATALOGO } from "@/lib/documentos/catalogo"
import { formatContagemBR } from "@/lib/format"
import type { ApontamentoInput, DadosDaManifestacao, PropostaDaLeitura, TipoDocumento } from "@/lib/types"

/**
 * O que as leituras pela IA mostram depois da resposta (ADR-112 e ADR-127 do
 * back-end): a homologação achada no mesmo arquivo e as propostas, que o
 * servidor confere, edita e marca antes de gravar.
 */

export interface PropostaEmRevisao {
  proposta: PropostaDaLeitura
  marcada: boolean
  editando: boolean
  valor: ApontamentoInput
}

export function plural(total: number, um: string, varios: string): string {
  return total === 1 ? `1 ${um}` : `${formatContagemBR(total)} ${varios}`
}

export function emRevisao(proposta: PropostaDaLeitura): PropostaEmRevisao {
  return {
    proposta,
    // O que já está registrado vem desmarcado: registrar de novo duplicaria o item.
    marcada: proposta.itemJaRegistrado === undefined,
    editando: false,
    valor: {
      resumo: proposta.resumo,
      trecho: proposta.trecho,
      pagina: proposta.pagina ?? null,
      documentoAlvo: proposta.documentoAlvo ?? null,
      secaoAlvo: proposta.secaoAlvo?.codigo ?? null,
      condicionaSeguimento: proposta.condicionaSeguimento,
    },
  }
}

export const HOMOLOGACAO_EM_BRANCO: DadosDaManifestacao = {
  tipo: "AUTHORITY_DECISION",
  emissor: "",
  numeroDoEmissor: "",
  protocolo: "",
  emitidaEm: "",
  peca: "",
}

/** A homologação que veio no mesmo arquivo: onde começa e, se o servidor marcar, os dados dela. */
export function HomologacaoNoArquivo({
  pagina,
  abertura,
  registrar,
  onRegistrar,
  dados,
  onDados,
}: {
  pagina?: number | undefined
  abertura: string
  registrar: boolean
  onRegistrar: (registrar: boolean) => void
  dados: DadosDaManifestacao
  onDados: (dados: DadosDaManifestacao) => void
}) {
  const id = useId()
  return (
    <div className="flex flex-col gap-3 rounded-md border border-border bg-tint-violet-bg px-3.5 py-3">
      <div>
        <p className="m-0 text-sm font-semibold text-text-2">
          Homologação no mesmo arquivo{pagina ? `, página ${pagina}` : ""}
        </p>
        <p className="m-0 text-base break-words text-text-1">{abertura}</p>
      </div>
      <label htmlFor={`${id}-homologacao`} className="flex cursor-pointer items-start gap-2 text-sm text-text-2">
        <input
          id={`${id}-homologacao`}
          type="checkbox"
          className="mt-0.5 size-4 accent-royal"
          checked={registrar}
          onChange={(e) => onRegistrar(e.target.checked)}
        />
        <span>
          Registrar a homologação como manifestação própria, ligada a este arquivo, sem anexar de novo. Os
          apontamentos dela ficam nela.
        </span>
      </label>
      {registrar && <CamposDaManifestacao valor={dados} onChange={onDados} tipoFixo />}
    </div>
  )
}

/** As propostas, cada uma marcável e editável; a do trecho da homologação sem a homologação fica travada. */
export function ListaDePropostas({
  processoId,
  documentos,
  texto,
  propostas,
  semLugar,
  onMudar,
  vazio,
}: {
  processoId: string
  documentos: TipoDocumento[]
  /** O texto em que cada trecho é conferido. */
  texto: string
  propostas: PropostaEmRevisao[]
  semLugar: (proposta: PropostaEmRevisao) => boolean
  onMudar: (indice: number, mudanca: Partial<PropostaEmRevisao>) => void
  /** O que dizer quando a IA não propôs nada. */
  vazio: string
}) {
  const id = useId()
  return propostas.length === 0 ? (
    <InfoBanner tone="info">{vazio}</InfoBanner>
  ) : (
    <ol aria-label="Propostas" className="m-0 flex list-none flex-col gap-2 p-0">
      {propostas.map((p) => {
        const numero = p.proposta.indice + 1
        const bloqueada = semLugar(p)
        return (
          <li
            key={p.proposta.indice}
            className="flex flex-col gap-2 rounded-md border border-border-soft px-3 py-2.5"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <label className="flex min-w-0 cursor-pointer items-start gap-2">
                <input
                  type="checkbox"
                  className="mt-0.5 size-4 accent-royal"
                  checked={p.marcada && !bloqueada}
                  disabled={bloqueada}
                  aria-describedby={bloqueada ? `${id}-sem-lugar-${numero}` : undefined}
                  aria-label={`Registrar a proposta ${numero}`}
                  onChange={(e) => onMudar(p.proposta.indice, { marcada: e.target.checked })}
                />
                <span className="flex min-w-0 flex-col gap-1">
                  <span className="text-sm font-semibold break-words text-text-1">
                    {numero}. {p.valor.resumo}
                  </span>
                  <span className="flex flex-wrap gap-1.5">
                    <Tag tone="neutral">
                      {p.valor.documentoAlvo ? CATALOGO[p.valor.documentoAlvo].titulo : "Processo"}
                      {p.valor.pagina ? ` · pág. ${p.valor.pagina}` : ""}
                    </Tag>
                    {p.proposta.itemJaRegistrado !== undefined && (
                      <Tag tone="success">Já registrado: item {p.proposta.itemJaRegistrado}</Tag>
                    )}
                    {p.proposta.naHomologacao && <Tag tone="violet">Na homologação</Tag>}
                    {p.valor.condicionaSeguimento && <Tag tone="warning">Condiciona o seguimento</Tag>}
                    {p.proposta.citadoPelaHomologacao && <Tag tone="violet">Citado pela homologação</Tag>}
                  </span>
                </span>
              </label>
              {!bloqueada && (
                <Button size="sm" variant="ghost" onClick={() => onMudar(p.proposta.indice, { editando: !p.editando })}>
                  {p.editando ? "Fechar Edição" : "Editar"}
                </Button>
              )}
            </div>
            {bloqueada && (
              <p id={`${id}-sem-lugar-${numero}`} className="m-0 text-sm text-text-3">
                O trecho é da homologação. Marque o registro da homologação para gravá-lo.
              </p>
            )}
            {p.editando && !bloqueada ? (
              <div className="flex flex-col gap-3">
                <CamposDoApontamento
                  processoId={processoId}
                  documentos={documentos}
                  texto={texto}
                  valor={p.valor}
                  onChange={(valor) => onMudar(p.proposta.indice, { valor })}
                />
              </div>
            ) : (
              <blockquote className="m-0 border-l-2 border-border pl-3 text-sm break-words whitespace-pre-line text-text-2">
                {p.valor.trecho}
              </blockquote>
            )}
          </li>
        )
      })}
    </ol>
  )
}
