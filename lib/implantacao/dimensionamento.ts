/**
 * As faixas do servidor para os dados do órgão (ADR-097 do back-end), para
 * dizer o que está fora antes de enviar.
 */

export const MAX_SERVIDORES = 100_000
export const MAX_PROCESSOS_POR_MES = 10_000

/** Só dígitos: "1.200" e "1200" valem o mesmo; vazio ou outra coisa, nulo. */
export function inteiroDigitado(valor: string): number | null {
  const limpo = valor.replace(/\./g, "").trim()
  return /^\d+$/.test(limpo) ? Number(limpo) : null
}

export function errosDoDimensionamento(
  servidores: string,
  processosPorMes: string,
): Partial<Record<"servidores" | "processosPorMes", string>> {
  const erros: Partial<Record<"servidores" | "processosPorMes", string>> = {}
  const s = inteiroDigitado(servidores)
  const p = inteiroDigitado(processosPorMes)
  if (s === null || s < 1 || s > MAX_SERVIDORES) erros.servidores = "O número de servidores vai de 1 a 100.000."
  if (p === null || p > MAX_PROCESSOS_POR_MES) erros.processosPorMes = "A média de processos por mês vai de 0 a 10.000."
  return erros
}
