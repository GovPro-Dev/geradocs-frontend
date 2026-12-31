"use client"

import { useId, useState } from "react"

import { Button, Input, Tag } from "@/components/ui"
import { ESTADO_DA_SECAO_LABEL, origensDaReabertura } from "@/lib/dominio"
import type { EstadoDaSecao, SecaoDocumento, VerificacaoDaSecao } from "@/lib/types"

const TOM: Record<EstadoDaSecao, "success" | "warning" | "neutral"> = {
  NOT_STARTED: "neutral",
  DRAFT: "neutral",
  PENDING_ORGANIZATION_DATA: "warning",
  PENDING_TECHNICAL_VALIDATION: "warning",
  REOPENED: "warning",
  VALIDATED: "success",
  JUSTIFIED_ABSENCE: "success",
}

/**
 * O estado da seção do ETP e o que falta para aprová-la (decisão 200; ADR-191 do back-end).
 *
 * <p>Nada aqui impede de seguir: com pendência, a seção fica como está e "Avançar sem Aprovar" leva à próxima. O que
 * muda é a saída do documento, que é minuta enquanto houver pendência.
 */
export function EstadoDaSecaoDoEtp({
  secao,
  verificacao,
  secoes,
  alterado,
  pendente,
  onLocalizar,
  onValidacaoTecnica,
}: {
  secao: SecaoDocumento
  verificacao: VerificacaoDaSecao
  /** Todas as seções, para dizer pelo nome qual mudou. */
  secoes: SecaoDocumento[]
  /** Há texto por salvar: os motivos abaixo são os do texto salvo. */
  alterado: boolean
  pendente: boolean
  onLocalizar: (trecho: string) => void
  /** Pede a validação técnica, com quem e o quê; em branco retira o pedido. */
  onValidacaoTecnica: (pedido: string) => void
}) {
  const id = useId()
  const [pedindo, setPedindo] = useState(false)
  const [pedido, setPedido] = useState("")
  const { estado, validacaoTecnica } = verificacao
  // O trecho da IA já está marcado no texto, com a conferência logo acima dele: aqui, só a contagem (§216).
  const motivos = verificacao.motivos.filter((motivo) => !motivo.sugestaoDaIa)
  const porConferir = verificacao.motivos.length - motivos.length
  const origens = origensDaReabertura(verificacao, secoes)
  const temTexto = secao.conteudo.trim() !== ""

  return (
    <section
      aria-label="Estado da seção"
      className="mb-3 flex flex-col gap-2 rounded-card border border-border bg-surface px-4 py-3"
    >
      <div className="flex flex-wrap items-center gap-2">
        <Tag tone={TOM[estado]}>{ESTADO_DA_SECAO_LABEL[estado]}</Tag>
        {alterado && <span className="text-xs text-text-muted">Conferência do texto salvo.</span>}
        {temTexto && !validacaoTecnica && !pedindo && (
          <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setPedindo(true)}>
            Pedir Validação Técnica
          </Button>
        )}
      </div>

      {origens.length > 0 && (
        <p className="m-0 text-sm text-text-2">
          Mudou depois da sua aprovação: <strong>{origens.join(", ")}</strong>. Confira se o texto continua valendo e
          aprove de novo.
        </p>
      )}

      {motivos.length > 0 && (
        <>
          <p className="m-0 text-xs text-text-3">Resolva para poder aprovar:</p>
          <ul className="m-0 flex list-none flex-col divide-y divide-border rounded-md border border-border p-0">
            {motivos.map((motivo, indice) => (
              <li key={`${motivo.mensagem}-${motivo.trecho ?? ""}`} className="flex flex-wrap items-center gap-2 px-3 py-2">
                <span id={`${id}-${indice}`} className="min-w-0 flex-1 text-sm text-text-2 [overflow-wrap:anywhere]">
                  {motivo.mensagem}
                  {motivo.trecho && <span className="block text-xs text-text-muted">&ldquo;{motivo.trecho}&rdquo;</span>}
                </span>
                {motivo.trecho && (
                  <Button
                    size="sm"
                    variant="secondary"
                    ariaDescribedBy={`${id}-${indice}`}
                    onClick={() => onLocalizar(motivo.trecho ?? "")}
                  >
                    Localizar
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </>
      )}

      {porConferir > 0 && (
        <p className="m-0 text-sm text-text-2">
          Para aprovar, confira {porConferir === 1 ? "o trecho da IA marcado" : `os ${porConferir} trechos da IA marcados`} no
          texto.
        </p>
      )}

      {validacaoTecnica && (
        <div className="flex flex-wrap items-center gap-2 text-sm text-text-2">
          <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
            Falta validar: <strong>{validacaoTecnica}</strong>. Aprovar a seção encerra o pedido.
          </span>
          <Button size="sm" variant="ghost" disabled={pendente} onClick={() => onValidacaoTecnica("")}>
            Retirar Pedido
          </Button>
        </div>
      )}

      {pedindo && !validacaoTecnica && (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(evento) => {
            evento.preventDefault()
            if (!pedido.trim()) return
            onValidacaoTecnica(pedido.trim())
            setPedindo(false)
            setPedido("")
          }}
        >
          <label htmlFor={`${id}-pedido`} className="flex min-w-0 flex-[1_1_260px] flex-col gap-1 text-xs text-text-3">
            Quem valida e o quê
            <Input
              id={`${id}-pedido`}
              value={pedido}
              onChange={(evento) => setPedido(evento.target.value.slice(0, 300))}
              placeholder="Setor de TI: configuração mínima dos equipamentos"
            />
          </label>
          <Button size="sm" type="submit" disabled={pendente || !pedido.trim()} ariaDescribedBy={`${id}-ajuda`}>
            Registrar
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setPedindo(false)}>
            Cancelar
          </Button>
          <p id={`${id}-ajuda`} className="m-0 w-full text-xs text-text-muted">
            Diga quem valida e o quê. A seção fica aguardando, e o ETP sai como minuta até você aprová-la.
          </p>
        </form>
      )}
    </section>
  )
}
