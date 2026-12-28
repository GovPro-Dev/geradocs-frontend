import type { SecaoDocumento, TipoDocumento } from "@/lib/types"

/**
 * As outras seções do documento que a IA leu para sugerir o texto de uma (§199). Se uma delas muda antes de a sugestão
 * ser aceita, a sugestão pode repetir o que o documento já não diz.
 *
 * <p>É a mesma conta do servidor da API: as seções escritas, na ordem do documento, até 1.500 caracteres de cada uma e
 * 12 mil no total, parando na primeira que não cabe. O corte leva " [...]", que entra no total. No Mapa de Riscos, a
 * identificação dos riscos, de que as outras seções partem, vai até 6 mil.
 */
const POR_SECAO = 1_500
const DA_IDENTIFICACAO_DOS_RISCOS = 6_000
const NO_TOTAL = 12_000

export type ApoioDaSugestao = ReadonlyMap<string, string>

type Secao = Pick<SecaoDocumento, "id" | "titulo" | "conteudo">

const normal = (texto: string) => texto.replace(/\s+/g, " ").trim()

const lido = ({ id, conteudo }: Pick<Secao, "id" | "conteudo">, tipo: TipoDocumento) => {
  const limpo = conteudo.trim()
  const limite = tipo === "Mapa" && id === "1" ? DA_IDENTIFICACAO_DOS_RISCOS : POR_SECAO
  return limpo.length <= limite ? limpo : `${limpo.slice(0, limite).trim()} [...]`
}

/** O que a IA lê das outras seções ao escrever esta. */
export function apoioDaSugestao(secoes: readonly Secao[], secaoId: string, tipo: TipoDocumento): ApoioDaSugestao {
  const apoio = new Map<string, string>()
  let total = 0
  for (const secao of secoes) {
    const texto = secao.id === secaoId ? "" : lido(secao, tipo)
    if (texto === "") continue
    total += texto.length
    if (total > NO_TOTAL) break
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
  const mudaram = secoes.filter((secao) => {
    const antes = sugestao.apoio.get(secao.id)
    return antes !== undefined && antes !== normal(lido(secao, tipo))
  })
  if (mudaram.length === 0) return null
  const [primeira, segunda, ...outras] = mudaram.map(({ titulo }) => titulo)
  const quais = !segunda ? primeira : outras.length === 0 ? `${primeira} e ${segunda}` : `${primeira}, ${segunda} e mais ${outras.length}`
  return `A IA leu ${quais} antes da mudança.`
}
