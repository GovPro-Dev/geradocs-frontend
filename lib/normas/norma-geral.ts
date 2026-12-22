/**
 * Como a tela diz o que mudou, ou vai mudar, numa norma geral (ADR-099 do
 * back-end). Sem o número da versão: ele conta as redações guardadas pelo
 * GeraDocs, não existe na lei e fazia o sistema parecer desatualizado (§163).
 */

/** Quantos dispositivos aparecem antes do "e mais N", como no e-mail de ciência. */
export const DISPOSITIVOS_VISIVEIS = 6

/** "Lei nº 15.001, de 2027; Lei nº 15.002, de 2027" vira "Lei nº 15.001, de 2027 e Lei nº 15.002, de 2027". */
export function normasQueAlteraram(alteradaPor: string): string {
  const normas = alteradaPor.split("; ")
  const ultima = normas.splice(-1).join("")
  return normas.length === 0 ? ultima : `${normas.join(", ")} e ${ultima}`
}

/** "art. 75, II; art. 90, § 8º", com "e mais N" depois dos seis primeiros. */
export function dispositivosQueMudaram(dispositivos: string[]): string {
  const visiveis = dispositivos.slice(0, DISPOSITIVOS_VISIVEIS).join("; ")
  const resto = dispositivos.length - DISPOSITIVOS_VISIVEIS
  return resto > 0 ? `${visiveis} e mais ${resto}` : visiveis
}

/**
 * "Muda em 09/01/2027: art. 75, II, pela Lei nº 15.299, de 2026". Nulo sem
 * norma que tenha alterado: só as anotações do Planalto mudaram, e isso não
 * muda nada para o órgão.
 */
export function mudancaDaNorma(quando: string, alteradaPor: string | null, dispositivos: string[]): string | null {
  if (!alteradaPor) return null
  const oQue = dispositivos.length > 0 ? `: ${dispositivosQueMudaram(dispositivos)}` : ""
  return `${quando}${oQue}, pela ${normasQueAlteraram(alteradaPor)}`
}
