"use client"

import Link from "next/link"

import { CampoDeJustificativa } from "@/components/documentos/justificativa-da-minuta"
import { LinhaDeAtencao } from "@/components/shared/linha-de-atencao"
import { useToast } from "@/components/shared/providers"
import { ErrorState } from "@/components/shared/estados"
import { useSomenteLeitura } from "@/components/shared/somente-leitura"
import { Button } from "@/components/ui"
import { useConferenciaDoProcesso, useJustificarDivergencia } from "@/lib/api/hooks"
import { CATALOGO } from "@/lib/documentos/catalogo"
import { rotaDaSecao } from "@/lib/documentos/rotas"
import { emLista } from "@/lib/implantacao/prontidao"
import { temRascunho } from "@/lib/navegador/rascunho-local"
import type { DivergenciaDoProcesso, LadoDaDivergencia, TipoDocumento } from "@/lib/types"

/** Motivos que servem a qualquer assunto: enchem o campo e podem ser completados. */
const MOTIVOS = [
  "O prazo ou o valor muda de um item para outro, e o texto diz qual vale em cada caso.",
  "O documento cita uma alternativa que não foi a escolhida.",
] as const

/**
 * A Conferência do Processo (§179): onde os documentos não dizem a mesma coisa sobre valor, quantidade, prazo,
 * vigência, garantia, critério, objeto, modalidade ou dotação.
 *
 * <p>Cada linha mostra o que cada um diz, com a frase e o atalho para a seção. Corrige-se o texto, e a linha some, ou
 * se justifica. Nada trava.
 *
 * @param tipo só as divergências de que este documento participa; ausente na capa, que mostra todas
 * @param onIrParaSecao abre a seção no editor em que a pessoa já está
 * @param comTexto há documento escrito: sem divergência, a capa diz que está tudo de acordo
 */
export function ConferenciaDoProcesso({
  processoId,
  tipo,
  comTexto = false,
  semTitulo = false,
  onIrParaSecao,
}: {
  processoId: string
  /** Dentro da lista única da etapa final, que já tem o título (§216). */
  semTitulo?: boolean
  tipo?: TipoDocumento
  onIrParaSecao?: (codigo: string) => void
  comTexto?: boolean
}) {
  const somenteLeitura = useSomenteLeitura()
  const conferencia = useConferenciaDoProcesso(processoId)

  if (conferencia.isError) {
    return (
      <ErrorState message={conferencia.error.message} onRetry={() => void conferencia.refetch()} />
    )
  }
  const divergencias = (conferencia.data ?? []).filter(
    (divergencia) => !tipo || divergencia.lados.some((lado) => lado.documento === tipo),
  )
  if (divergencias.length === 0) {
    return conferencia.isSuccess && comTexto && !tipo ? (
      <LinhaDeAtencao tom="resolvido">
        <strong>Conferência do Processo</strong>: os documentos e o cadastro dizem a mesma coisa.
      </LinhaDeAtencao>
    ) : null
  }
  const abertas = divergencias.filter((divergencia) => !divergencia.justificativa).length

  return (
    <section aria-label="Conferência do Processo" className="flex flex-col gap-2">
      {!semTitulo && (
        <div>
          <h3 className="m-0 font-display text-base font-bold text-text-1">
            Conferência do Processo ({abertas === 1 ? "1 divergência aberta" : `${abertas} divergências abertas`})
          </h3>
          {!somenteLeitura && (
            <p className="m-0 text-sm text-text-3">Corrija o texto ou justifique. Nenhuma trava o processo.</p>
          )}
        </div>
      )}
      {divergencias.map((divergencia) => (
        <Divergencia
          key={divergencia.chave}
          processoId={processoId}
          divergencia={divergencia}
          noEditor={tipo && onIrParaSecao ? { tipo, onIrParaSecao } : undefined}
        />
      ))}
    </section>
  )
}

function AtalhoDaSecao({
  processoId,
  lado,
  documento,
  noEditor,
}: {
  processoId: string
  lado: LadoDaDivergencia
  documento: TipoDocumento
  noEditor?: { tipo: TipoDocumento; onIrParaSecao: (codigo: string) => void }
}) {
  const { secao } = lado
  const nome = `${lado.titulo ?? CATALOGO[documento].titulo} (${documento})`
  if (secao && noEditor?.tipo === documento) {
    return (
      <Button size="sm" variant="ghost" onClick={() => noEditor.onIrParaSecao(secao)}>
        Ir para a Seção
      </Button>
    )
  }
  return (
    <Link
      href={rotaDaSecao(processoId, documento, secao)}
      className="ml-2 font-semibold text-royal"
      aria-label={`Abrir ${nome}`}
    >
      {secao ? "Abrir a Seção" : "Abrir o Documento"}
    </Link>
  )
}

/** "ETP e Edital: 12 meses · TR: 24 meses": cada valor uma vez, com quem diz (§222). */
function resumo(divergencia: DivergenciaDoProcesso): string {
  const porValor = new Map<string, Set<string>>()
  for (const lado of divergencia.lados) {
    porValor.set(lado.valor, (porValor.get(lado.valor) ?? new Set()).add(lado.documento ?? "Processo"))
  }
  return [...porValor].map(([valor, nomes]) => `${emLista([...nomes])}: ${valor}`).join(" · ")
}

function Divergencia({
  processoId,
  divergencia,
  noEditor,
}: {
  processoId: string
  divergencia: DivergenciaDoProcesso
  /** O documento que já está na tela: o atalho dele troca de seção, sem sair do editor. */
  noEditor?: { tipo: TipoDocumento; onIrParaSecao: (codigo: string) => void }
}) {
  const somenteLeitura = useSomenteLeitura()
  const justificar = useJustificarDivergencia(processoId)
  const showToast = useToast()
  const chave = `divergencia:${processoId}:${divergencia.chave}`
  const assunto = `${divergencia.assunto.charAt(0).toUpperCase()}${divergencia.assunto.slice(1)}`
  const objeto = divergencia.assunto === "objeto"

  return (
    <LinhaDeAtencao
      fraseLonga
      tom={divergencia.justificativa ? "resolvido" : "atencao"}
      detalhe={{
        rotulo: divergencia.justificativa || somenteLeitura ? "Ver" : "Ver e Resolver",
        rotuloAberto: "Fechar",
        abertoAoMontar: !somenteLeitura && temRascunho(chave),
        conteudo: (
          <div className="flex flex-col gap-3 text-text-2">
            <ul className="m-0 flex list-none flex-col gap-2 p-0">
              {divergencia.lados.map((lado, posicao) => (
                <li key={posicao} className="min-w-0 border-l-2 border-border pl-3 text-sm">
                  <span className="font-semibold">
                    {lado.documento ? CATALOGO[lado.documento].titulo : "Cadastro do Processo"}
                    {lado.titulo ? `, ${lado.titulo}` : ""}
                  </span>
                  {lado.documento && (
                    <AtalhoDaSecao processoId={processoId} lado={lado} documento={lado.documento} noEditor={noEditor} />
                  )}
                  <div className="break-words text-text-3">{lado.documento ? `“${lado.frase}”` : lado.valor}</div>
                </li>
              ))}
            </ul>
            <CampoDeJustificativa
              chave={chave}
              rotulo="Justificativa"
              salvo={divergencia.justificativa?.texto}
              pendente={justificar.isPending}
              sugestoes={MOTIVOS}
              onSalvar={(texto, aoSalvar) =>
                justificar.mutate(
                  { chave: divergencia.chave, texto },
                  {
                    onSuccess: () => {
                      aoSalvar()
                      showToast(texto.trim() ? "Justificativa salva." : "Justificativa retirada.")
                    },
                    onError: (erro) => showToast(erro.message),
                  },
                )
              }
            />
          </div>
        ),
      }}
    >
      <strong>
        {assunto}
        {divergencia.item ? ` · ${divergencia.item}` : ""}
      </strong>
      {divergencia.justificativa
        ? ": diferença justificada."
        : objeto
          ? ": o texto não fala do objeto do processo."
          : `: ${resumo(divergencia)}.`}
    </LinhaDeAtencao>
  )
}
