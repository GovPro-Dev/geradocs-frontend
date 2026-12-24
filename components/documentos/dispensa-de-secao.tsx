"use client"

import { useId, useState } from "react"

import { Button, Textarea } from "@/components/ui"
import { LinhaDeAtencao } from "@/components/shared/linha-de-atencao"
import { RascunhoRecuperado } from "@/components/shared/rascunho-recuperado"
import { useSomenteLeitura } from "@/components/shared/somente-leitura"
import { useAbrirComRascunho, useRascunhoLocal } from "@/lib/navegador/rascunho-local"
import type { SecaoDocumento, TipoDocumento } from "@/lib/types"

/**
 * Dispensar uma seção dispensável.
 *
 * O Art. 18, § 2º admite deixar de detalhar incisos **mediante justificativa**.
 * Sem registrá-la, a seção em branco simplesmente não entra no documento — e
 * quem lê depois não distingue o inciso que não se aplica daquele que ninguém
 * preencheu. A justificativa vira um parágrafo no lugar da seção, citando o
 * fundamento. Fora do ETP o Art. 18, § 2º não vale: a seção sai como não
 * aplicável, com o fundamento dela.
 *
 * Só aparece em seção dispensável e em branco: dispensar o que é indispensável
 * não é opção do § 2º, e dispensar o que já está escrito seria contradizer o
 * próprio documento.
 */
export function DispensaDeSecao({
  processoId,
  secao,
  tipo = "ETP",
  pendente,
  onDispensar,
  onDesfazer,
}: {
  /** Sem ele, a justificativa digitada não é guardada na aba (§150). */
  processoId?: string
  secao: SecaoDocumento
  /** O documento: só o ETP cita o Art. 18, § 2º. */
  tipo?: TipoDocumento
  pendente: boolean
  onDispensar: (justificativa: string) => void
  onDesfazer: () => void
}) {
  const somenteLeitura = useSomenteLeitura()
  const jaDispensada = (secao.justificativaDispensa ?? "").trim() !== ""
  const [aberto, setAberto] = useState(false)
  const [justificativa, setJustificativa] = useState(secao.justificativaDispensa ?? "")
  const campoId = useId()
  const motivoId = useId()
  const vazia = justificativa.trim() === ""
  /*
    A justificativa digitada sobrevive à atualização da página (§150): o campo
    volta aberto. Registrada, ela vira a salva e sai da aba; cancelar também a
    tira.
  */
  const chave = processoId && !somenteLeitura ? `dispensa:${processoId}:${tipo}:${secao.id}` : null
  const local = useRascunhoLocal(
    chave,
    { justificativa },
    { justificativa: secao.justificativaDispensa ?? "" },
    (valores) => setJustificativa(valores.justificativa),
  )
  useAbrirComRascunho(chave, () => setAberto(true))

  if (somenteLeitura && !jaDispensada) return null

  // Dispensada, é uma linha de atenção neutra (§115): o registro e as ações,
  // com a justificativa inteira na dica e na leitura de tela.
  if (jaDispensada && (!aberto || somenteLeitura)) {
    return (
      <LinhaDeAtencao
        tom="neutro"
        acoes={
          !somenteLeitura && (
            <>
              <Button size="sm" variant="ghost" disabled={pendente} onClick={() => setAberto(true)}>
                Editar
              </Button>
              <Button size="sm" variant="ghost" disabled={pendente} onClick={onDesfazer}>
                Desfazer dispensa
              </Button>
            </>
          )
        }
      >
        <span className="block truncate" title={secao.justificativaDispensa}>
          <span className="font-semibold">Seção dispensada:</span> {secao.justificativaDispensa}
        </span>
      </LinhaDeAtencao>
    )
  }

  if (!aberto) {
    return (
      <div className="flex flex-wrap items-center gap-3">
        <Button size="sm" variant="secondary" disabled={pendente} onClick={() => setAberto(true)}>
          Dispensar esta seção
        </Button>
        <span className="text-sm text-text-muted">
          {tipo === "ETP"
            ? "Dispensável mediante justificativa (Art. 18, § 2º)."
            : "Dispensável mediante justificativa: sai no documento como não aplicável."}
        </span>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-2">
      {local.recuperado && <RascunhoRecuperado recuperado={local.recuperado} onDescartar={local.descartar} />}
      <label htmlFor={campoId} className="text-sm font-semibold text-text-2">
        Por que esta seção é dispensada
      </label>
      <Textarea
        id={campoId}
        value={justificativa}
        onChange={(e) => setJustificativa(e.target.value)}
        rows={3}
        placeholder="Ex: contratação de item único, sem métrica de resultado aplicável."
      />
      <p id={motivoId} className="m-0 text-xs text-text-muted">
        A justificativa entra no documento, citando {secao.fundamentoLegal}.
      </p>
      <div className="flex flex-wrap gap-2.5">
        <Button
          size="sm"
          disabled={pendente || vazia}
          ariaDescribedBy={vazia ? motivoId : undefined}
          onClick={() => {
            onDispensar(justificativa.trim())
            setAberto(false)
          }}
        >
          {pendente ? "Salvando..." : "Registrar dispensa"}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          disabled={pendente}
          onClick={() => {
            local.concluir()
            setAberto(false)
          }}
        >
          Cancelar
        </Button>
      </div>
    </div>
  )
}
