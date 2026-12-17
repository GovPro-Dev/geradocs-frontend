"use client"

import {
  type DefaultError,
  type UseMutationOptions,
  type UseMutationResult,
  useMutation as useMutacaoDoTanstack,
} from "@tanstack/react-query"
import { useCallback, useRef } from "react"

/** As opções da mutação, com a trava do envio repetido. */
export type OpcoesDoEnvioUnico<TData, TError, TVariables, TOnMutateResult> = UseMutationOptions<
  TData,
  TError,
  TVariables,
  TOnMutateResult
> & {
  /**
   * O envio que deu certo também não sai de novo, igual, desta tela. Para o que
   * termina saindo dela (criar o processo, abrir o processo novo): o segundo
   * clique pode chegar depois da resposta e antes da navegação.
   */
  umaVezSo?: boolean
}

/**
 * A mutação que não manda o mesmo envio duas vezes.
 *
 * O `isPending` do TanStack só chega à tela no render seguinte. O duplo clique
 * chamava o segundo `mutate` antes de o botão ficar desligado, e o servidor
 * gravava dois processos ou dois apontamentos iguais (auditoria do plano de
 * processos externos). Aqui o envio igual a um que ainda está em curso, na
 * mesma tela, não sai. Envio diferente segue: excluir dois itens da lista, um
 * atrás do outro, continua valendo. Sem rede, o envio em espera também conta
 * como em curso, e o clique repetido não enfileira um segundo.
 *
 * Só o `mutate` tem a trava. O `mutateAsync` fica com quem espera a resposta
 * de cada chamada, em sequência.
 */
export function useMutation<
  TData = unknown,
  TError = DefaultError,
  TVariables = void,
  TOnMutateResult = unknown,
>(
  opcoes: OpcoesDoEnvioUnico<TData, TError, TVariables, TOnMutateResult>,
): UseMutationResult<TData, TError, TVariables, TOnMutateResult> {
  const { umaVezSo = false, ...daMutacao } = opcoes
  const emCurso = useRef<TVariables[]>([])
  const mutacao = useMutacaoDoTanstack<TData, TError, TVariables, TOnMutateResult>({
    ...daMutacao,
    onSettled: (data, erro, variaveis, resultadoDoOnMutate, contexto) => {
      if (erro !== null || !umaVezSo) {
        emCurso.current = emCurso.current.filter((enviado) => enviado !== variaveis)
      }
      return daMutacao.onSettled?.(data, erro, variaveis, resultadoDoOnMutate, contexto)
    },
  })
  const { mutate: mutateDoTanstack } = mutacao
  const mutate = useCallback<typeof mutateDoTanstack>(
    (variaveis, porChamada) => {
      if (emCurso.current.some((enviado) => mesmoEnvio(enviado, variaveis))) return
      emCurso.current = [...emCurso.current, variaveis]
      mutateDoTanstack(variaveis, porChamada)
    },
    [mutateDoTanstack],
  )
  return { ...mutacao, mutate }
}

/**
 * Os dois envios são o mesmo: valores iguais, objetos e listas com o mesmo
 * conteúdo. Arquivo e outro objeto que não é simples só pela mesma referência:
 * o duplo clique manda o mesmo arquivo do estado da tela.
 */
export function mesmoEnvio(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((item, i) => mesmoEnvio(item, b[i]))
  }
  if (!simples(a) || !simples(b)) return false
  const chaves = Object.keys(a)
  return (
    chaves.length === Object.keys(b).length &&
    chaves.every((chave) => Object.hasOwn(b, chave) && mesmoEnvio(a[chave], b[chave]))
  )
}

function simples(valor: unknown): valor is Record<string, unknown> {
  if (typeof valor !== "object" || valor === null || Array.isArray(valor)) return false
  const prototipo: unknown = Object.getPrototypeOf(valor)
  return prototipo === Object.prototype || prototipo === null
}
