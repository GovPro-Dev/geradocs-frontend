"use client"

import { useState } from "react"

import { Button, FormField, InfoBanner, Tag, Textarea } from "@/components/ui"
import { LinhaDeAtencao } from "@/components/shared/linha-de-atencao"
import { useToast } from "@/components/shared/providers"
import { useJustificarDesvio, useJustificarModelo } from "@/lib/api/hooks"
import { focoNaRolagem } from "@/lib/navegador/foco-na-rolagem"
import { RascunhoRecuperado } from "@/components/shared/rascunho-recuperado"
import { useSomenteLeitura } from "@/components/shared/somente-leitura"
import { temRascunho, useRascunhoLocal } from "@/lib/navegador/rascunho-local"
import type { SecaoDocumento, TipoDocumento } from "@/lib/types"

const FUNDAMENTO = "Art. 19, § 2º, Lei 14.133/21"

/**
 * Campo de justificativa, com Salvar: o texto salvo aparece no lugar do campo
 * até a pessoa pedir para editar.
 */
export function CampoDeJustificativa({
  chave,
  rotulo,
  salvo,
  pendente,
  sugestoes = [],
  onSalvar,
}: {
  /** Onde o digitado fica guardado na aba (§150). */
  chave: string
  rotulo: string
  salvo?: string
  pendente: boolean
  /** Motivos prontos, que enchem o campo e podem ser completados. */
  sugestoes?: readonly string[]
  onSalvar: (texto: string, aoSalvar: () => void) => void
}) {
  // Com rascunho na aba, a justificativa já salva abre em edição, com o digitado.
  const somenteLeitura = useSomenteLeitura()
  const [emEdicao, setEditando] = useState(() => !salvo || temRascunho(chave))
  const editando = emEdicao && !somenteLeitura
  const [texto, setTexto] = useState(salvo ?? "")
  const local = useRascunhoLocal(editando ? chave : null, { texto }, { texto: salvo ?? "" }, (valores) =>
    setTexto(valores.texto),
  )

  if (!editando) {
    return (
      <div className="flex flex-col gap-1.5 text-sm">
        <span className="font-semibold text-text-2">{rotulo}</span>
        <span className="whitespace-pre-line text-text-3">{salvo || "Sem justificativa registrada."}</span>
        {!somenteLeitura && (
          <span>
            <Button size="sm" variant="ghost" onClick={() => setEditando(true)}>
              Editar Justificativa
            </Button>
          </span>
        )}
      </div>
    )
  }
  return (
    <div className="flex flex-col gap-2">
      {local.recuperado && <RascunhoRecuperado recuperado={local.recuperado} onDescartar={local.descartar} />}
      <FormField label={rotulo}>
        <Textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={3} />
      </FormField>
      {sugestoes.length > 0 && (
        <span className="flex flex-wrap gap-1.5" role="group" aria-label="Motivos prontos">
          {sugestoes.map((motivo) => (
            <Button key={motivo} size="sm" variant="secondary" onClick={() => setTexto(motivo)}>
              {motivo}
            </Button>
          ))}
        </span>
      )}
      <span className="flex gap-2">
        <Button
          size="sm"
          onClick={() =>
            !pendente &&
            onSalvar(texto, () => {
              local.concluir()
              setEditando(texto.trim() === "")
            })
          }
        >
          {pendente ? "Salvando..." : "Salvar Justificativa"}
        </Button>
        {salvo && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              local.concluir()
              setTexto(salvo)
              setEditando(false)
            }}
          >
            Cancelar
          </Button>
        )}
      </span>
    </div>
  )
}

/**
 * A seção que deixa de fora cláusulas obrigatórias da minuta pede a
 * justificativa da alteração (§88; ADR-055 do back-end). Orienta, não trava: o
 * documento se conclui sem ela.
 *
 * <p>É uma linha de atenção (§115): o que falta e o fundamento numa linha só;
 * a lista das cláusulas e o campo da justificativa abrem a pedido. Era um
 * cartão com aviso, lista aberta, campo grande e botão, acima do texto da
 * seção. Justificada, a linha fica verde e recolhida.
 */
export function JustificativaDoDesvio({
  processoId,
  tipo,
  secao,
}: {
  processoId: string
  tipo: TipoDocumento
  secao: SecaoDocumento
}) {
  const justificar = useJustificarDesvio(processoId, tipo)
  const showToast = useToast()
  const somenteLeitura = useSomenteLeitura()
  const desvio = secao.desvioDaMinuta
  if (!desvio) return null
  const justificada = Boolean(secao.justificativaDoDesvio)
  const faltam = desvio.faltam.length
  const chave = `desvio:${processoId}:${tipo}:${secao.id}`

  return (
    <LinhaDeAtencao
      tom={justificada ? "resolvido" : "atencao"}
      detalhe={{
        rotulo: justificada || somenteLeitura ? "Ver" : "Justificar",
        // O digitado e não salvo volta com a linha aberta (§150).
        abertoAoMontar: !somenteLeitura && temRascunho(chave),
        conteudo: (
          <>
            <div>
              <div className="text-xs font-semibold text-text-2">
                {faltam === 1 ? "Cláusula fora do texto" : "Cláusulas fora do texto"} ({faltam} de {desvio.clausulas}{" "}
                {desvio.clausulas === 1 ? "obrigatória" : "obrigatórias"})
              </div>
              <ul ref={focoNaRolagem} className="m-0 mt-1 flex max-h-40 list-disc flex-col gap-1 overflow-y-auto pl-4 text-xs text-text-3">
                {desvio.faltam.map((clausula) => (
                  <li key={clausula}>{clausula}</li>
                ))}
              </ul>
            </div>
            <CampoDeJustificativa
              key={secao.id}
              chave={chave}
              rotulo="Justificativa da Alteração"
              salvo={secao.justificativaDoDesvio}
              pendente={justificar.isPending}
              onSalvar={(texto, aoSalvar) =>
                justificar.mutate(
                  { secaoId: secao.id, texto },
                  {
                    onSuccess: () => {
                      aoSalvar()
                      showToast(texto.trim() ? "Justificativa salva." : "Justificativa retirada.")
                    },
                    onError: (erro) =>
                      showToast(erro instanceof Error ? erro.message : "Não foi possível salvar a justificativa."),
                  },
                )
              }
            />
          </>
        ),
      }}
    >
      {justificada
        ? `Alteração da minuta justificada: ${faltam} ${faltam === 1 ? "cláusula" : "cláusulas"} fora do texto.`
        : `${faltam} ${faltam === 1 ? "cláusula obrigatória" : "cláusulas obrigatórias"} da minuta fora do texto (${FUNDAMENTO}).`}
    </LinhaDeAtencao>
  )
}

/**
 * Na etapa final: a justificativa do documento que não segue a minuta da AGU
 * e o resumo das seções alteradas (§88).
 */
export function AlteracoesDaMinuta({
  processoId,
  tipo,
  secoes,
  justificativa,
  onAbrirSecao,
}: {
  processoId: string
  tipo: TipoDocumento
  secoes: SecaoDocumento[]
  justificativa: { pedida: boolean; texto?: string; doModelo?: string }
  onAbrirSecao: (id: string) => void
}) {
  const justificar = useJustificarModelo(processoId, tipo)
  const showToast = useToast()
  const somenteLeitura = useSomenteLeitura()
  const alteradas = secoes.filter((secao) => secao.desvioDaMinuta)
  if (!justificativa.pedida && alteradas.length === 0 && !justificativa.doModelo) return null

  return (
    <section className="flex flex-col gap-3 rounded-card border border-border bg-surface p-4">
      <h3 className="m-0 font-display text-md font-bold text-text-1">Minuta da AGU</h3>

      {justificativa.doModelo && (
        <p className="m-0 text-sm text-text-3">
          Modelo do órgão. Justificativa registrada: {justificativa.doModelo}
        </p>
      )}

      {justificativa.pedida && (
        <>
          {!justificativa.texto && (
            <InfoBanner tone="warning">
              Há minuta da AGU para este documento, e ele não a segue.
              {!somenteLeitura && ` Justifique (${FUNDAMENTO}) ou troque o modelo.`}
            </InfoBanner>
          )}
          <CampoDeJustificativa
            chave={`minuta:${processoId}:${tipo}`}
            rotulo="Justificativa de Não Utilização da Minuta"
            salvo={justificativa.texto}
            pendente={justificar.isPending}
            onSalvar={(texto, aoSalvar) =>
              justificar.mutate(texto, {
                onSuccess: () => {
                  aoSalvar()
                  showToast(texto.trim() ? "Justificativa salva." : "Justificativa retirada.")
                },
                onError: (erro) =>
                  showToast(erro instanceof Error ? erro.message : "Não foi possível salvar a justificativa."),
              })
            }
          />
        </>
      )}

      {alteradas.length > 0 && (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {alteradas.map((secao) => (
            <li key={secao.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="flex flex-wrap items-center gap-2 text-text-2">
                {secao.titulo}
                <Tag tone={secao.justificativaDoDesvio ? "success" : "warning"}>
                  {secao.justificativaDoDesvio ? "Alteração Justificada" : "Alteração sem Justificativa"}
                </Tag>
              </span>
              <Button size="sm" variant="ghost" onClick={() => onAbrirSecao(secao.id)}>
                Abrir Seção
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
