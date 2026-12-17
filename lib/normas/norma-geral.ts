/**
 * Como a tela de Normas diz o que mudou numa versão da norma geral (ADR-099
 * do back-end): quem alterou e os dispositivos com texto novo.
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

/** "alterada pela Lei nº 15.299, de 2026: art. 75, II", ou nulo sem norma. */
export function alteracaoDaVersao(alteradaPor: string | null, dispositivos: string[]): string | null {
  if (!alteradaPor) return null
  const normas = `alterada pela ${normasQueAlteraram(alteradaPor)}`
  return dispositivos.length > 0 ? `${normas}: ${dispositivosQueMudaram(dispositivos)}` : normas
}
