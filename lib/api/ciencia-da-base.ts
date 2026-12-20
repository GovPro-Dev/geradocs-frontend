import { ApiError } from "@/lib/api/auth-client"

/**
 * A ciência da base documental (ADR-143 do back-end). A redação que consultaria documentos incorporados sem ciência
 * volta com 409; este módulo pede a ciência à tela e, dada, refaz o mesmo pedido uma vez. Não desenha nada: quem
 * pergunta é o diálogo registrado (components/documentos/ciencia-da-base-documental). Sem diálogo registrado (testes,
 * telas fora do aplicativo), o erro segue para quem chamou.
 */

export const CIENCIA_PENDENTE = "DOCUMENTARY_BASE_ACKNOWLEDGEMENT_REQUIRED"
export const LISTA_MUDOU = "DOCUMENTARY_BASE_CHANGED"
export const CIENCIA_RECUSADA = "DOCUMENTARY_BASE_ACKNOWLEDGEMENT_DECLINED"

/** Pergunta e devolve `true` quando a ciência foi dada e gravada. */
export type PedidoDeCiencia = (processoId: string) => Promise<boolean>

let pedidoAtual: PedidoDeCiencia | null = null
const emAberto = new Map<string, Promise<boolean>>()

/** O servidor recusou a redação por falta de ciência. */
export function ehPedidoDeCiencia(erro: unknown): boolean {
  return erro instanceof ApiError && erro.code === CIENCIA_PENDENTE
}

/**
 * Registra quem pergunta. Devolve quem o retira; ao retirar, as perguntas em aberto deixam de valer, e o pedido
 * seguinte pergunta de novo a quem estiver registrado (quem sai responde as suas como "sem ciência").
 */
export function registrarPedidoDeCiencia(pedido: PedidoDeCiencia): () => void {
  pedidoAtual = pedido
  return () => {
    if (pedidoAtual !== pedido) return
    pedidoAtual = null
    emAberto.clear()
  }
}

/**
 * Faz o `trabalho`; se o servidor pedir a ciência, pergunta uma vez por processo (pedidos ao mesmo tempo esperam a
 * mesma resposta) e, com ela, refaz o trabalho. Sem ela, a redação para com o motivo.
 */
export async function comCienciaDaBase<T>(processoId: string, trabalho: () => Promise<T>): Promise<T> {
  try {
    return await trabalho()
  } catch (erro) {
    const pedido = pedidoAtual
    if (!ehPedidoDeCiencia(erro) || !pedido) throw erro
    let resposta = emAberto.get(processoId)
    if (!resposta) {
      resposta = pedido(processoId).finally(() => emAberto.delete(processoId))
      emAberto.set(processoId, resposta)
    }
    if (!(await resposta)) {
      throw new ApiError(
        "Sem a ciência dos documentos incorporados, a IA não redige esta seção.",
        409,
        CIENCIA_RECUSADA,
      )
    }
    return trabalho()
  }
}
