import { type FocusEvent, useState } from "react"

/**
 * O erro de um campo só aparece depois que a pessoa sai dele (decisão 212). Antes, o formulário em branco já abria em
 * vermelho, e o que ela ainda digitava era apontado como errado.
 *
 * <p>O valor que chegou sem digitação, lido de um arquivo ou recuperado, é conferido na hora: ninguém vai sair dele.
 */
export function useErrosDepoisDoCampo() {
  const [visitados, setVisitados] = useState<ReadonlySet<string>>(new Set())
  const [emFoco, setEmFoco] = useState<string | null>(null)
  return {
    /** Vai no elemento que envolve o campo. */
    campo: (nome: string) => ({
      onFocus: () => setEmFoco(nome),
      onBlur: (evento: FocusEvent<HTMLElement>) => {
        // Do botão da lista para a opção dela, a pessoa continua no mesmo campo.
        if (evento.currentTarget.contains(evento.relatedTarget)) return
        setEmFoco(null)
        setVisitados((antes) => new Set(antes).add(nome))
      },
    }),
    mostra: (nome: string, preenchido: boolean) => visitados.has(nome) || (preenchido && emFoco !== nome),
  }
}
