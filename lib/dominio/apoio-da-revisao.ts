import type { SecaoDocumento, TipoDocumento } from "@/lib/types"

/**
 * As outras seções do documento que a IA leu para sugerir o texto de uma (§188). Se uma delas muda antes de a sugestão
 * ser aceita, a sugestão pode repetir o que o documento já não diz.
 *
 * <p>É a mesma regra do servidor da API: as seções escritas, na ordem do documento, até 1.500 caracteres de cada uma e
 * 12 mil no total, parando na primeira que não cabe. O Mapa de Riscos lê mais de cada seção: nele valem todas inteiras.
 */
const POR_SECAO = 1_500
const NO_TOTAL = 12_000

export type ApoioDaSugestao = ReadonlyMap<string, string>

type Secao = Pick<SecaoDocumento, "id" | "titulo" | "conteudo">

const normal = (texto: string) => texto.replace(/\s+/g, " ").trim()

const lido = (texto: string, tipo: TipoDocumento) => {
  const limpo = texto.trim()
  return tipo === "Mapa" ? limpo : limpo.slice(0, POR_SECAO)
}

/** O que a IA lê das outras seções ao escrever esta. */
export function apoioDaSugestao(secoes: readonly Secao[], secaoId: string, tipo: TipoDocumento): ApoioDaSugestao {
  const apoio = new Map<string, string>()
  let total = 0
  for (const secao of secoes) {
    const texto = secao.id === secaoId ? "" : lido(secao.conteudo, tipo)
    if (texto === "") continue
    total += texto.length
    if (tipo !== "Mapa" && total > NO_TOTAL) break
    apoio.set(secao.id, normal(texto))
  }
  return apoio
}

/** Por que a sugestão ficou desatualizada, numa frase. Nulo quando nada do que a IA leu mudou. */
export function motivoDaDesatualizada(
  sugestao: { secaoId: string; atual: string; apoio: ApoioDaSugestao },
  secoes: readonly Secao[],
  tipo: TipoDocumento,
): string | null {
  const propria = secoes.find(({ id }) => id === sugestao.secaoId)
  if (propria && normal(propria.conteudo) !== normal(sugestao.atual)) return "O texto desta seção mudou depois do pedido."
  const mudaram = secoes.filter(({ id, conteudo }) => {
    const antes = sugestao.apoio.get(id)
    return antes !== undefined && antes !== normal(lido(conteudo, tipo))
  })
  if (mudaram.length === 0) return null
  const [primeira, segunda, ...outras] = mudaram.map(({ titulo }) => titulo)
  const quais = !segunda ? primeira : outras.length === 0 ? `${primeira} e ${segunda}` : `${primeira}, ${segunda} e mais ${outras.length}`
  return `A IA leu ${quais} antes da mudança.`
}
