/**
 * O que gravar antes de encerrar a sessão (§163).
 *
 * O editor salva o texto ao sair dele, mas "Sair da conta" derruba a sessão
 * antes de a tela fechar, e a gravação chegaria sem quem a assinasse. Quem tem
 * texto por salvar se registra aqui, e o logout espera por ele.
 */
type Salvamento = () => Promise<unknown>

const salvamentos = new Set<Salvamento>()

/** Quanto o logout espera: com o servidor lento, sair não pode ficar preso. */
export const ESPERA_MAXIMA = 5000

/** Registra o que gravar antes de sair; devolve como cancelar o registro. */
export function registrarSalvamento(salvamento: Salvamento): () => void {
  salvamentos.add(salvamento)
  return () => {
    salvamentos.delete(salvamento)
  }
}

/** Grava o que está pendente. Falha ou demora não impede a pessoa de sair. */
export async function salvarPendencias(): Promise<void> {
  if (salvamentos.size === 0) return
  let prazo: ReturnType<typeof setTimeout> | undefined
  const esgotou = new Promise<void>((resolve) => {
    prazo = setTimeout(resolve, ESPERA_MAXIMA)
  })
  await Promise.race([Promise.allSettled([...salvamentos].map((salvar) => salvar())), esgotou])
  clearTimeout(prazo)
}
