import type { SecaoLida } from "@/lib/api/authoring-client"
import type { SecaoDocumento, TipoDocumento } from "@/lib/types"

/**
 * As outras seções do documento que a IA leu para sugerir o texto de uma (§199). Se uma delas muda antes de a sugestão
 * ser aceita, a sugestão pode repetir o que o documento já não diz. Quais foram lidas é o servidor que informa.
 */
export type ApoioDaSugestao = ReadonlyMap<string, string>

type Secao = Pick<SecaoDocumento, "id" | "titulo" | "conteudo">

const normal = (texto: string) => texto.replace(/\s+/g, " ").trim()

/** O texto, na hora do pedido, das seções deste documento que a IA leu. */
export function apoioDaSugestao(
  noPedido: readonly Secao[],
  tipo: TipoDocumento,
  lidas: readonly SecaoLida[] = [],
): ApoioDaSugestao {
  const daqui = new Set(lidas.flatMap((lida) => (lida.tipo === tipo ? [lida.secaoId] : [])))
  return new Map(noPedido.filter(({ id }) => daqui.has(id)).map(({ id, conteudo }) => [id, normal(conteudo)]))
}

/** As seções lidas, como a tela as nomeia: "ETP: Estimativa das Quantidades". */
export function nomesDasLidas(lidas: readonly SecaoLida[] = []): string[] {
  return lidas.map(({ tipo, titulo, parcial }) => `${tipo}: ${titulo}${parcial ? " (em parte)" : ""}`)
}

/** Por que a sugestão ficou desatualizada, numa frase. Nulo quando nada do que a IA leu mudou. */
export function motivoDaDesatualizada(
  sugestao: { secaoId: string; atual: string; apoio: ApoioDaSugestao },
  secoes: readonly Secao[],
): string | null {
  const propria = secoes.find(({ id }) => id === sugestao.secaoId)
  if (propria && normal(propria.conteudo) !== normal(sugestao.atual)) return "O texto desta seção mudou depois do pedido."
  const mudaram = secoes.filter(({ id, conteudo }) => {
    const antes = sugestao.apoio.get(id)
    return antes !== undefined && antes !== normal(conteudo)
  })
  if (mudaram.length === 0) return null
  const [primeira, segunda, ...outras] = mudaram.map(({ titulo }) => titulo)
  const quais = !segunda ? primeira : outras.length === 0 ? `${primeira} e ${segunda}` : `${primeira}, ${segunda} e mais ${outras.length}`
  return `A IA leu ${quais} antes da mudança.`
}
